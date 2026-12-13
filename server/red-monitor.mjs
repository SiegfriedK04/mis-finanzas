import { batteryScript, powershell, runProgram } from './sistema.mjs';

const minute = 60000, day = minute * 1440;
const connectionScript = batteryScript + String.raw`
try { $routes = Get-NetRoute -AddressFamily IPv4 -ErrorAction Stop } catch { $routes = $null }
$r = $routes | Where-Object { $_.DestinationPrefix -eq '0.0.0.0/0' -and $_.NextHop -ne '0.0.0.0' } |
    Sort-Object { $_.RouteMetric + $_.InterfaceMetric } | Select-Object -First 1
$a = if ($r) { Get-NetAdapter -InterfaceIndex $r.InterfaceIndex }
$wifi = $a.NdisPhysicalMedium -in 1,9 -or $a.PhysicalMediaType -match '802\.11' -or $a.Name -match 'Wi-?Fi'
if ($wifi) {
    foreach ($line in (netsh wlan show interfaces)) {
        if ($line -match '^\s*(Signal|Se.al)\s*:\s*(\d+)%') { $signal=[int]$Matches[2] }
        if ($line -match '^\s*Band[a]?\s*:\s*([\d.,]+)\s*GHz') { $band=$Matches[1]+' GHz' }
    }
}
@{ gateway=$r.NextHop; connected=$(if ($null -ne $routes) {[bool]$r}); adapter=$a.Name; link=$a.LinkSpeed; plugged=$battery.plugged
   type=$(if ($wifi) {'Wi-Fi'} elseif ($a) {'Cable'}); signal=$signal; band=$band } | ConvertTo-Json -Compress
`;

async function echo(host) {
    try {
        const out = await runProgram('ping.exe', ['-n','1','-w','1000',host]);
        const match = out.match(/([=<])\s*(\d+)\s*ms\s+TTL=/i);
        return match ? (match[1] === '<' ? 0.5 : +match[2]) : null;
    } catch { return null; }
}
const round = x => Math.round(x * 10) / 10;
async function measure(ping, host) {
    const times = [];
    for (let i=0; i<4; i++) {
        const ms = await Promise.resolve().then(() => ping(host)).catch(() => null);
        if (Number.isFinite(ms)) times.push(ms);
    }
    const n = times.length;
    const changes = times.slice(1).reduce((sum,x,i) => sum + Math.abs(x-times[i]), 0);
    return { mean: n ? round(times.reduce((a,b) => a+b,0)/n) : null,
        jitter: n > 1 ? round(changes/(n-1)) : null, loss: (4-n)*25 };
}
const clock = ts => new Date(ts-5*3600000).toISOString().slice(11,16);

export function createRedMonitor({ store, ping = echo, fetchImpl = fetch, run = runProgram, now = Date.now, notifier }) {
    const { db } = store;
    const points = [], outages = new Map();
    let current = {}, failures = 0, slow = 0, firstFailure, lastPower = -1;
    let timer, automatic, polling = false, measuring = false;
    const speeds = () => store.getSetting('red:velocidad', []);
    const prune = () => db.prepare('DELETE FROM net_event WHERE ts < ?').run(now()-90*day);
    const events = (days = 7) => db.prepare('SELECT * FROM net_event WHERE ts >= ? ORDER BY ts DESC,id DESC')
        .all(now()-Math.min(90, Math.max(1, Number(days) || 7))*day);
    function record(kind, ts, duration = null, detail = null) {
        db.prepare('INSERT INTO net_event(ts,kind,detail,duration_ms) VALUES (?,?,?,?)').run(ts,kind,detail,duration);
    }
    function transition(kind, back, down, ts, title) {
        if (down === outages.has(kind)) return;
        if (down) {
            outages.set(kind, ts);
            record(kind, ts);
            return;
        }
        const start = outages.get(kind), duration = ts-start;
        outages.delete(kind);
        record(back, ts, duration);
        if (title && notifier) {
            const body = title + ' a las ' + clock(start) + ' y volvió a las ' + clock(ts) +
                ' (' + Math.max(1,Math.round(duration/minute)) + ' min)';
            void Promise.resolve(notifier.notify('servicios', { profiles:['owner'], title: back === 'luz_vuelve' ? 'Volvió la luz' : 'Volvió el internet',
                body, url:'/#internet', tag:back+'-'+ts })).catch(() => {});
        }
    }
    let previousPower;
    function power(plugged, ts = now()) {
        if (typeof plugged !== 'boolean' || ts < lastPower) return;
        if (previousPower === true || outages.has('luz_bateria')) transition('luz_bateria','luz_vuelve',!plugged,ts,'Se fue la luz');
        previousPower = plugged;
        lastPower = ts;
    }

    async function tick() {
        if (polling) return;
        polling = true;
        try {
            const ts = now();
            if (ts - current.ts > 90000) { failures = 0; slow = 0; }
            const info = await powershell(run,connectionScript).catch(() => null);
            power(info?.plugged,ts);
            if (typeof info?.connected === 'boolean') transition('adaptador_desconectado','adaptador_conectado',!info.connected,ts);
            const [router,internet] = await Promise.all([
                info?.gateway ? measure(ping,info.gateway) : null, measure(ping,'1.1.1.1')
            ]);
            const online = internet.mean != null || (await measure(ping,'8.8.8.8')).mean != null;
            if (router || info?.connected === false) transition('router_caido','router_vuelve',router?.mean == null,ts);
            if (!online && !failures) firstFailure = ts;
            failures = online ? 0 : failures+1;
            if (online || failures === 3) transition('internet_caido','internet_vuelve',!online,online ? ts : firstFailure,'El internet se cayó');
            slow = internet.mean > 150 ? slow+1 : 0;
            if (slow === 5) record('latencia_alta',ts,null,internet.mean+' ms');
            const since = current.online === online ? current.since : outages.get('internet_caido') ?? ts;
            const { adapter, type, link, signal, band } = info ?? {};
            current = { ts, online, since, adapter, type, link, signal, band, router, internet };
            points.push({ ts, online, router:router?.mean ?? null, internet:internet.mean });
            while (points.length > 1440 || points[0]?.ts <= ts-day) points.shift();
            if (Math.floor(ts/day) !== Math.floor((ts-minute)/day)) prune();
        } finally { polling = false; }
    }

    async function speed() {
        if (measuring) throw new Error('Medición en curso');
        measuring = true;
        try {
            const signal = AbortSignal.timeout(45000);
            async function transfer(bytes, up = false) {
                const start = now();
                const response = await fetchImpl('https://speed.cloudflare.com/' + (up ? '__up' : '__down?bytes='+bytes),
                    { signal, redirect:'error', cache:'no-store', ...(up ? { method:'POST', body:new Uint8Array(bytes) } : {}) });
                if (!response.ok) throw new Error('Medición no disponible');
                const data = await response.arrayBuffer();
                const ms = Math.max(1,now()-start);
                return { ms, rate:round((up ? bytes : data.byteLength)*8/ms/1000) };
            }
            const probe = await transfer(250000);
            const bytes = Math.min(16750000, Math.max(250000, Math.round(250000*1500/probe.ms)));
            const [down, latency] = await Promise.all([transfer(bytes),measure(ping,'1.1.1.1')]);
            const up = await transfer(Math.min(8000000,bytes),true);
            const result = { ts:now(), down:down.rate, up:up.rate, latency:latency.mean };
            store.setSetting('red:velocidad',[result,...speeds()].slice(0,30));
            return result;
        } finally { measuring = false; }
    }
    function start() {
        if (timer) return;
        prune();
        for (const [kind, back] of [['internet_caido','internet_vuelve'],['router_caido','router_vuelve'],
            ['adaptador_desconectado','adaptador_conectado'],['luz_bateria','luz_vuelve']]) {
            const last = db.prepare('SELECT kind,ts FROM net_event WHERE kind IN (?,?) ORDER BY id DESC LIMIT 1').get(kind,back);
            if (last?.kind === kind) outages.set(kind,last.ts);
        }
        const last = store.getSetting('red:ultimo');
        record('servidor_arranca',now(),last == null ? null : Math.max(0,now()-last));
        function poll() {
            store.setSetting('red:ultimo',now());
            void tick().catch(() => {});
        }
        poll();
        timer = setInterval(poll,minute);
        automatic = setInterval(() => { if (!measuring) void speed().catch(() => {}); },6*3600000);
        timer.unref();
        automatic.unref();
    }
    function stop() { clearInterval(timer); clearInterval(automatic); timer = null; }
    const snapshot = () => ({ ...current, history:points.slice(), events:events(), speeds:speeds(), measuring });
    return { start, stop, tick, power, snapshot, events, speed, busy:() => measuring };
}
