import { batteryScript, powershell, runProgram } from './sistema.mjs';
import { RANGOS, rangoValido, agrupar, resumen, patron } from './historial.mjs';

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

// 6 conexiones, 8 s por sentido sin contar los 2 primeros; topes de 400 MB de bajada y 200 MB de subida.
export const PRUEBA_COMPLETA = { conexiones: 6, ms: 8000, calentamiento: 2000, bajadaMax: 400e6, subidaMax: 200e6, trozo: 25e6, trozoSubida: 4e6 };

export function createRedMonitor({ store, ping = echo, fetchImpl = fetch, run = runProgram, now = Date.now, notifier, completaCfg = PRUEBA_COMPLETA }) {
    const { db } = store;
    const points = [], outages = new Map();
    let current = {}, failures = 0, slow = 0, firstFailure, routerFailures = 0, firstRouterFailure, lastPower = -1;
    let timer, automatic, polling = false, measuring = false, guardado = null;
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
            if (ts - current.ts > 90000) { failures = 0; slow = 0; routerFailures = 0; }
            const info = await powershell(run,connectionScript,'red').catch(() => null);
            power(info?.plugged,ts);
            if (typeof info?.connected === 'boolean') transition('adaptador_desconectado','adaptador_conectado',!info.connected,ts);
            const [router,internet] = await Promise.all([
                info?.gateway ? measure(ping,info.gateway) : null, measure(ping,'1.1.1.1')
            ]);
            const online = internet.mean != null || (await measure(ping,'8.8.8.8')).mean != null;
            // un ping perdido no es una caída: el router cuenta como caído al tercer minuto seguido sin respuesta
            if (router || info?.connected === false) {
                const sinRouter = router?.mean == null;
                if (sinRouter && !routerFailures) firstRouterFailure = ts;
                routerFailures = sinRouter ? routerFailures+1 : 0;
                if (!sinRouter || routerFailures === 3) transition('router_caido','router_vuelve',sinRouter,sinRouter ? firstRouterFailure : ts);
            }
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
            guardar(ts);
            if (Math.floor(ts/day) !== Math.floor((ts-minute)/day)) prune();
        } finally { polling = false; }
    }

    // Cada 5 minutos se guarda el resumen de los últimos pings (30 días) para ver patrones por hora.
    function guardar(ts) {
        if (guardado == null) { guardado = ts - minute; }
        if (ts - guardado < 5*minute) return;
        const tramo = points.filter(p => p.ts > guardado && p.ts <= ts);
        guardado = ts;
        if (!tramo.length) return;
        const media = k => { const v = tramo.map(p => p[k]).filter(x => x != null); return v.length ? round(v.reduce((a,b) => a+b,0)/v.length) : null; };
        const conDato = tramo.map(p => p.internet).filter(x => x != null);
        db.prepare('INSERT OR REPLACE INTO net_sample(ts,internet,router,internet_max,offline) VALUES (?,?,?,?,?)').run(ts, media('internet'), media('router'),
            conDato.length ? Math.max(...conDato) : null, Math.round(100*tramo.filter(p => !p.online).length/tramo.length));
        db.prepare('DELETE FROM net_sample WHERE ts < ?').run(ts - 30*day);
    }
    // Cortes por día (hora de Panamá), contando solo los que ya terminaron.
    function cortesPorDia(desde) {
        const dias = new Map();
        for (const e of db.prepare("SELECT ts,kind,duration_ms FROM net_event WHERE ts >= ? AND kind IN ('internet_vuelve','luz_vuelve') ORDER BY ts").all(desde)) {
            const fecha = new Date(e.ts - 5*3600000).toISOString().slice(0,10);
            const d = dias.get(fecha) ?? { fecha, internet:0, internetMin:0, luz:0, luzMin:0 };
            const k = e.kind === 'internet_vuelve' ? 'internet' : 'luz';
            d[k]++; d[k+'Min'] += Math.max(1, Math.round((e.duration_ms || 0)/minute));
            dias.set(fecha, d);
        }
        return [...dias.values()];
    }
    function historial(valor) {
        const rango = rangoValido(valor), { ms, paso } = RANGOS[rango], hasta = now();
        const leer = desde => db.prepare('SELECT * FROM net_sample WHERE ts >= ? ORDER BY ts').all(desde);
        const filas = leer(hasta - ms), campos = ['internet','router','offline'];
        const semanas = ms >= 14*day ? filas : leer(hasta - 14*day);
        return { rango, desde: hasta - ms, hasta, paso, muestras: filas.length,
            puntos: paso > 5*minute ? agrupar(filas, campos, paso) : filas,
            resumen: Object.fromEntries(campos.map(k => [k, resumen(filas, k)])),
            patron: { internet: patron(semanas, 'internet') }, cortes: cortesPorDia(hasta - ms), speeds: speeds() };
    }

    // Prueba completa (la de «Medir ahora»): como Ookla, varias conexiones a la vez durante unos segundos y sin contar
    // el arranque, porque una sola conexión corta no llega a la velocidad real. Tráfico de red, no se guarda nada en disco.
    async function rafaga(up, signal) {
        const { conexiones, ms, calentamiento, bajadaMax, subidaMax, trozo, trozoSubida } = completaCfg;
        const inicio = now(), fin = inicio + ms, desde = inicio + calentamiento, max = up ? subidaMax : bajadaMax;
        const corte = new AbortController(), sig = AbortSignal.any([signal, corte.signal]);
        let total = 0, util = 0, ultimo = desde;
        const sumar = n => {
            const t = now();
            total += n;
            if (t > desde) { util += n; ultimo = t; }
            if (total >= max || t >= fin) corte.abort();
        };
        async function hilo() {
            while (!corte.signal.aborted && now() < fin && total < max) {
                if (up) {
                    const res = await fetchImpl('https://speed.cloudflare.com/__up', { signal:sig, redirect:'error', cache:'no-store', method:'POST', body:new Uint8Array(trozoSubida) });
                    if (!res.ok) throw new Error('Medición no disponible');
                    await res.arrayBuffer?.().catch(() => {});
                    if (corte.signal.aborted) break;   // terminó después del cierre: no cuenta
                    sumar(trozoSubida);
                    continue;
                }
                const res = await fetchImpl('https://speed.cloudflare.com/__down?bytes='+trozo, { signal:sig, redirect:'error', cache:'no-store' });
                if (!res.ok) throw new Error('Medición no disponible');
                const lector = res.body?.getReader?.();
                if (!lector) { const n = (await res.arrayBuffer()).byteLength; if (!corte.signal.aborted) sumar(n); continue; }
                for (;;) { const { done, value } = await lector.read(); if (done || corte.signal.aborted) break; sumar(value.byteLength); }
            }
        }
        const hilos = await Promise.allSettled(Array.from({ length: conexiones }, hilo));
        corte.abort();
        if (signal.aborted) throw new Error('La medición tardó demasiado');
        if (!total) throw hilos.find(h => h.status === 'rejected')?.reason || new Error('Medición no disponible');
        const bytes = util || total, lapso = util ? Math.max(1, ultimo - desde) : Math.max(1, now() - inicio);
        return { rate: round(bytes*8/lapso/1000), bytes: total };
    }

    async function speed({ completa = false } = {}) {
        if (measuring) throw new Error('Medición en curso');
        measuring = true;
        try {
            const signal = AbortSignal.timeout(45000);
            if (completa) {
                const reposo = await measure(ping,'1.1.1.1');
                const [down, cargada] = await Promise.all([rafaga(false, signal), measure(ping,'1.1.1.1')]);
                const up = await rafaga(true, signal);
                const result = { ts:now(), down:down.rate, up:up.rate, latency:reposo.mean, latencyLoaded:cargada.mean,
                    completa:true, conexiones:completaCfg.conexiones, datosMB:Math.round((down.bytes+up.bytes)/1e6) };
                store.setSetting('red:velocidad',[result,...speeds()].slice(0,30));
                return result;
            }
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
            const result = { ts:now(), down:down.rate, up:up.rate, latency:latency.mean, completa:false };
            store.setSetting('red:velocidad',[result,...speeds()].slice(0,30));
            return result;
        } finally { measuring = false; }
    }
    let ultimoUso = -Infinity;
    function registrarUso() { ultimoUso = now(); }
    function puedeMedir() {
        return !measuring && now() - ultimoUso >= 3600000 && store.getSetting('red:velocidadAutomatica', true);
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
        automatic = setInterval(() => { if (puedeMedir()) void speed().catch(() => {}); },6*3600000);
        timer.unref();
        automatic.unref();
    }
    function stop() { clearInterval(timer); clearInterval(automatic); timer = null; }
    const snapshot = () => ({ ...current, history:points.slice(), events:events(), speeds:speeds(), measuring });
    return { start, stop, registrarUso, puedeMedir, tick, power, snapshot, events, historial, speed, busy:() => measuring };
}
