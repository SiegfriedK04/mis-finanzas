import nativeOs from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { RANGOS, rangoValido, agrupar, resumen, patron } from './historial.mjs';

const exec = promisify(execFile);
export async function runProgram(file, args) {
    return (await exec(file, args, { windowsHide: true, timeout: 5000 })).stdout;
}

// Una cola por monitor («sistema», «red», «optimizar»…): las consultas de uno se serializan entre sí,
// pero una lenta no retrasa a los demás.
const colas = new Map();
export function powershell(run, script, cola = 'sistema') {
    const result = (colas.get(cola) ?? Promise.resolve()).then(async () => JSON.parse(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; " + script])));
    colas.set(cola, result.catch(() => {}));
    return result;
}

export const batteryScript = String.raw`
$b = Get-CimInstance Win32_Battery | Select-Object -First 1
$battery = if ($b) {
    $ac = (Get-CimInstance -Namespace root\wmi BatteryStatus | Select-Object -First 1).PowerOnline
    if ($null -eq $ac) {
        if ($b.BatteryStatus -in 1,4,5) { $ac=$false }
        elseif ($b.BatteryStatus -in 2,6,7,8,9,11) { $ac=$true }
    }
    @{ percent=$b.EstimatedChargeRemaining; plugged=$ac; minutes=$(if ($b.EstimatedRunTime -lt 71582788 -and !$ac) {$b.EstimatedRunTime}) }
}
`;

const script = batteryScript + String.raw`
$temps = @()
foreach ($ns in 'root\LibreHardwareMonitor','root\OpenHardwareMonitor') {
    $temps = @(Get-CimInstance -Namespace $ns -ClassName Sensor -Filter "SensorType='Temperature'" |
        Where-Object { $_.Identifier -match 'cpu' -and $_.Name -match 'Package|Core #?[0-9]+|Tctl|Tdie' -and $_.Value -gt 0 } |
        Select-Object Name,Value)
    if ($temps.Count) { break }
}
if (!$temps.Count) {
    $z = Get-CimInstance -Namespace root\wmi MSAcpi_ThermalZoneTemperature | Select-Object -First 1
    if ($z.CurrentTemperature -gt 2731) { $temps=@(@{Name='ACPI';Value=[math]::Round($z.CurrentTemperature/10-273.15,1)}) }
}
$disks = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3 AND DeviceID <> '$env:SystemDrive'" |
    ForEach-Object { @{drive=$_.DeviceID;free=$_.FreeSpace;total=$_.Size} })
$gpu = if (NEED_COUNTER) {
    $samples=(Get-Counter '\GPU Engine(*engtype_3D)\Utilization Percentage').CounterSamples
    if ($samples) { ($samples | Measure-Object CookedValue -Sum).Sum }
}
@{temps=$temps;disks=$disks;battery=$battery;gpu=$gpu;windows=(Get-CimInstance Win32_OperatingSystem).Caption} | ConvertTo-Json -Compress -Depth 5
`;

function totals(os) {
    const cpus = os.cpus();
    let idle = 0, total = 0;
    for (const { times } of cpus) {
        idle += times.idle;
        total += Object.values(times).reduce((a,b) => a+b, 0);
    }
    return { idle, total, model: cpus[0]?.model, cores: cpus.length, speed: cpus[0]?.speed };
}

async function nvidia(run) {
    try {
        const csv = await run('nvidia-smi', ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw', '--format=csv,noheader,nounits']);
        const [name, ...fields] = csv.trim().split(/\r?\n/)[0].split(/,\s*/);
        if (fields.length !== 5) return null;
        const [usage, used, total, temperature, watts] = fields.map(x => x && Number.isFinite(+x) ? +x : null);
        return { name, usage, used, total, temperature, watts };
    } catch { return null; }
}

// LibreHardwareMonitor 0.9.6 ya no publica por WMI: se lee su servidor web, configurado para escuchar solo en
// 127.0.0.1:8085 (sin abrir puertos a la red). De la rama del procesador salen las temperaturas «Package», «Core #n»…
export async function lhmTemps(fetchImpl = fetch, url = 'http://127.0.0.1:8085/data.json') {
    try {
        const res = await fetchImpl(url, { signal: AbortSignal.timeout(2000), redirect: 'error' });
        if (!res.ok) return [];
        const temps = [];
        (function walk(node, cpu = false) {
            const esCpu = cpu || /cpu\.png/i.test(node?.ImageURL || '');
            const value = /^(-?[\d.,]+)\s*°C$/.exec(String(node?.Value || '').trim());
            if (esCpu && value && !node.Children?.length && /package|core|tctl|tdie/i.test(node.Text || ''))
                temps.push({ Name: node.Text, Value: Number(value[1].replace(',', '.')) });
            for (const child of node?.Children || []) walk(child, esCpu);
        })(await res.json());
        return temps.filter(t => Number.isFinite(t.Value) && t.Value > 0);
    } catch { return []; }
}

const CAMPOS = ['cpu', 'memory', 'gpu', 'temp', 'gpu_temp', 'app_mb', 'disk_free', 'battery'];
// Memoria por programa: los procesos se agrupan por familia (los nombres son de Windows; el orden importa).
const FAMILIAS = [
    ['Casita y herramientas (Node)', /^node$/i], ['Ollama', /^ollama/i], ['Codex (app)', /^(chatgpt|codex)/i], ['Claude', /^claude/i],
    ['Entretenimiento (Sonarr, Radarr, Jellyfin…)', /^(sonarr|radarr|prowlarr|bazarr|jellyfin|qbittorrent|python)/i],
    ['AdGuard', /^adguard/i], ['Tailscale', /^tailscale/i], ['NVIDIA', /^(nv|nvidia)/i], ['Razer', /^(razer|gamemanagerservice)/i],
    ['Killer (red)', /^(killer|kaps|kndbwm|rivet)/i], ['Alienware / Dell', /^(awcc|occontrol|dell|serviceshell|supportassist)/i],
    ['Epic Games', /^(epic|eos)/i], ['Steam', /^steam/i], ['OneDrive', /^(onedrive|filecoauth)/i], ['Edge y WebView', /^msedge/i],
    ['Chrome', /^chrome$/i], ['Antivirus (Defender)', /^(msmpeng|nissrv|mpdefender|securityhealth|microsoftsecurityapp)/i],
    ['Compresión de memoria', /^memory compression$/i],
    ['Windows', /^(svchost|explorer|dwm|runtimebroker|csrss|lsass|services|wininit|winlogon|system|registry|secure system|smss|conhost|wmiprvse|searchindexer|searchhost|searchfilterhost|searchprotocolhost|sihost|ctfmon|dllhost|backgroundtaskhost|fontdrvhost|spoolsv|audiodg|lockapp|textinputhost|startmenuexperiencehost|shellexperiencehost|shellhost|applicationframehost|taskhostw|useroobebroker|widgets|widgetboard|crossdevice|phoneexperiencehost|smartscreen|sgrmbroker|wudfhost|dashost|powershell|cmd|openconsole|windowsterminal|appactions|lsaiso|memcompression|msedgewebview2)$/i],
];
export const familia = nombre => FAMILIAS.find(([, re]) => re.test(nombre))?.[0] ?? 'Otros';
const procesosScript = String.raw`
$p = @(Get-Process | Group-Object ProcessName | ForEach-Object { @{ n=$_.Name; c=$_.Count; m=[math]::Round(($_.Group | Measure-Object WorkingSet64 -Sum).Sum/1MB) } })
$k = Get-CimInstance Win32_PerfRawData_PerfOS_Memory
@{ p=$p; np=$k.PoolNonpagedBytes; pp=$k.PoolPagedBytes } | ConvertTo-Json -Compress -Depth 4
`;
export function agruparProcesos(info) {
    const total = new Map();
    for (const { n, c, m } of info?.p || []) {
        const f = familia(String(n));
        const t = total.get(f) ?? { nombre: f, mb: 0, n: 0 };
        t.mb += Number(m) || 0; t.n += Number(c) || 0;
        total.set(f, t);
    }
    if (info?.np != null) total.set('Drivers de Windows (memoria reservada)', { nombre: 'Drivers de Windows (memoria reservada)', mb: Math.round((Number(info.np) + Number(info.pp || 0)) / 1048576), n: 0 });
    return [...total.values()].sort((a, b) => b.mb - a.mb);
}
const DIA = 86400000;

export function createSistema({ run = runProgram, now = Date.now, os = nativeOs, monitors, onPower, fetchImpl = fetch, store = null } = {}) {
    // Una sola lectura de la tarjeta (nvidia-smi) para el monitor y para el modo juego: se comparte durante 5 s.
    let tarjetaCache, leyendoTarjeta;
    function tarjeta() {
        if (tarjetaCache && now() - tarjetaCache.ts < 5000) return Promise.resolve(tarjetaCache.valor);
        leyendoTarjeta ??= nvidia(run).then(valor => { tarjetaCache = { ts: now(), valor }; return valor; }).finally(() => { leyendoTarjeta = null; });
        return leyendoTarjeta;
    }
    let previous = totals(os), current, pending, timer, seen, registro, constante, regPrev = totals(os);
    const points = [];
    // Últimas 2 h: las lecturas en memoria y, antes de la primera (la app recién arrancó), las muestras guardadas cada 5 min.
    const history = () => {
        const vivas = points.filter(p => now() - p.ts < 7200000);
        if (!store) return vivas;
        const desde = now() - 7200000, hasta = vivas[0]?.ts ?? now();
        let guardadas = [];
        try {
            guardadas = store.db.prepare('SELECT ts,cpu,memory,gpu,temp FROM sys_sample WHERE ts >= ? AND ts < ? ORDER BY ts').all(desde, hasta)
                .map(f => ({ ts: f.ts, cpu: f.cpu, memory: f.memory, gpu: f.gpu, temperatura: f.temp }));
        } catch { /* sin base: solo las lecturas vivas */ }
        return [...guardadas, ...vivas];
    };
    async function sample() {
        const ts = now();
        const card = await tarjeta();
        const info = await powershell(run, script.replace('NEED_COUNTER', card ? '$false' : '$true')).catch(() => ({}));
        const { idle, total, ...cpu } = totals(os);
        const delta = total - previous.total;
        cpu.usage = delta > 0 ? Math.round(100 * (1 - (idle - previous.idle) / delta)) : null;
        previous = { idle, total };
        const gpu = card ?? { usage: info.gpu == null ? null : Math.min(100, Math.round(info.gpu)), temperature: null };
        const sensors = info.temps?.length ? info.temps : await lhmTemps(fetchImpl);
        const temperatura = (sensors.find(t => /package|tctl|tdie/i.test(t.Name)) ?? sensors[0])?.Value ?? null;
        const memory = { total: os.totalmem(), free: os.freemem() };
        memory.used = memory.total - memory.free;
        const uptime = os.uptime(), app = process.uptime();
        current = { ts, cpu, memory, gpu, temperatura, sensors,
            note: temperatura == null ? 'Abre LibreHardwareMonitor (con su servidor web en 127.0.0.1:8085) para ver la temperatura del procesador.' : '',
            battery: info.battery ? { ...info.battery, minutes: Number.isFinite(info.battery.minutes) ? info.battery.minutes : null } : null, disks: [monitors.disk(), ...(info.disks ?? [])],
            system: { name: os.hostname(), windows: info.windows || 'Windows', version: os.release(), uptime,
                boot: now() - uptime*1000, app, started: now() - app*1000, rss: process.memoryUsage().rss } };
        points.push({ ts, cpu: cpu.usage, memory: Math.round(100 * memory.used / memory.total), gpu: gpu.usage, temperatura });
        while (points.length > 240 || points[0]?.ts <= ts - 7200000) points.shift();
        onPower?.(info.battery?.plugged, ts);
        return current;
    }
    function refresh() {
        if (pending) return pending;
        if (current && now() - current.ts < 30000) return current;
        pending = sample().finally(() => { pending = null; });
        return pending;
    }
    // Cada 5 minutos, con la página abierta o no, se guarda una muestra para ver patrones (30 días).
    // El procesador se promedia sobre los 5 minutos completos, no sobre el último instante.
    async function grabar() {
        if (!store) return null;
        const info = await refresh();
        const { idle, total } = totals(os);
        const delta = total - regPrev.total;
        const cpu = delta > 0 ? Math.round(100 * (1 - (idle - regPrev.idle) / delta)) : info.cpu.usage;
        regPrev = { idle, total };
        const c = info.disks?.[0];
        const fila = { ts: now(), cpu, memory: Math.round(1000 * info.memory.used / info.memory.total) / 10, gpu: info.gpu?.usage ?? null,
            temp: info.temperatura, gpu_temp: info.gpu?.temperature ?? null, app_mb: Math.round(process.memoryUsage().rss / 1048576),
            disk_free: c?.free != null ? Math.round(c.free / 1e8) / 10 : null, battery: info.battery?.percent ?? null };
        store.db.prepare('INSERT OR REPLACE INTO sys_sample(ts,' + CAMPOS.join(',') + ') VALUES (?,' + CAMPOS.map(() => '?').join(',') + ')')
            .run(fila.ts, ...CAMPOS.map(k => fila[k]));
        store.db.prepare('DELETE FROM sys_sample WHERE ts < ?').run(now() - 30 * DIA);
        await grabarProcesos(fila.ts).catch(() => {});
        return fila;
    }
    async function grabarProcesos(ts = now()) {
        const grupos = agruparProcesos(await powershell(run, procesosScript));
        if (!grupos.length) return [];
        const ins = store.db.prepare('INSERT OR REPLACE INTO sys_proc(ts,nombre,mb,n) VALUES (?,?,?,?)');
        for (const g of grupos) ins.run(ts, g.nombre, g.mb, g.n);
        store.db.prepare('DELETE FROM sys_proc WHERE ts < ?').run(now() - 30 * DIA);
        return grupos;
    }
    // Memoria por programa: la última muestra y la evolución de los que más usan (más los drivers, que delatan fugas).
    async function procesos(valor, { fresco = false } = {}) {
        const rango = rangoValido(valor), { ms, paso } = RANGOS[rango], hasta = now();
        if (!store) return { rango, ts: null, ahora: [], series: [] };
        const ultimo = () => store.db.prepare('SELECT max(ts) AS ts FROM sys_proc').get()?.ts ?? null;
        let ts = ultimo();
        if (fresco || ts == null || hasta - ts > 6 * 60000) { await grabarProcesos(hasta).catch(() => {}); ts = ultimo(); }
        const ahora = ts == null ? [] : store.db.prepare('SELECT nombre, mb, n FROM sys_proc WHERE ts = ? ORDER BY mb DESC').all(ts);
        const elegidos = [...new Set([...ahora.filter(g => g.nombre !== 'Windows').slice(0, 8).map(g => g.nombre), 'Drivers de Windows (memoria reservada)'])];
        const filas = store.db.prepare('SELECT ts, nombre, mb FROM sys_proc WHERE ts >= ? ORDER BY ts').all(hasta - ms);
        const series = elegidos.map(nombre => {
            const propias = filas.filter(f => f.nombre === nombre);
            const puntos = paso > 5 * 60000 ? agrupar(propias, ['mb'], paso) : propias.map(f => ({ ts: f.ts, mb: f.mb }));
            return { nombre, puntos };
        });
        return { rango, desde: hasta - ms, hasta, paso, ts, ahora, series };
    }
    function historial(valor) {
        const rango = rangoValido(valor), { ms, paso } = RANGOS[rango], hasta = now();
        if (!store) return { rango, desde: hasta - ms, hasta, paso, puntos: [], resumen: {}, patron: null };
        const leer = desde => store.db.prepare('SELECT * FROM sys_sample WHERE ts >= ? ORDER BY ts').all(desde);
        const filas = leer(hasta - ms);
        const semanas = ms >= 14 * DIA ? filas : leer(hasta - 14 * DIA);
        return { rango, desde: hasta - ms, hasta, paso, muestras: filas.length,
            puntos: paso > 5 * 60000 ? agrupar(filas, CAMPOS, paso) : filas,
            resumen: Object.fromEntries(CAMPOS.map(k => [k, resumen(filas, k)])),
            patron: { cpu: patron(semanas, 'cpu'), memory: patron(semanas, 'memory'), temp: patron(semanas, 'temp') } };
    }
    // `stop` solo detiene las lecturas de 30 s (cuando nadie mira); la lectura de cada 2 minutos sigue.
    function stop() { clearInterval(timer); timer = null; seen = null; }
    // Una lectura ligera cada 2 minutos siempre (solo de esta PC): así la gráfica de 2 h no queda a trozos cuando nadie mira.
    // `refresh()` reutiliza la lectura en curso, así que nunca se solapan dos lecturas combinadas.
    function start() {
        if (!constante) {
            // refresh() devuelve la lectura guardada (no una promesa) si es reciente: por eso Promise.resolve
            constante = setInterval(() => { Promise.resolve().then(refresh).catch(() => {}); }, 120000);
            constante.unref();
        }
        if (store && !registro) {
            const tick = () => { void grabar().catch(() => {}); };
            setTimeout(tick, 60000).unref();
            registro = setInterval(tick, 5 * 60000);
            registro.unref();
        }
        if (timer) return;
        timer = setInterval(async () => {
            if (seen == null || now() - seen >= 120000) return stop();
            try { await refresh(); } catch { /* Reintentar en el siguiente ciclo. */ }
        }, 30000);
        timer.unref();
    }
    // ¿Se está usando la tarjeta gráfica (un juego, por ejemplo)? Así el asistente no carga su modelo encima.
    let gpuCache, midiendo, usoAnterior = false;
    async function memoriaJuegos() {
        try {
            const procesos = await run('tasklist.exe', ['/FO','CSV','/NH']);
            const juegos = new Set();
            // Además de la lista, cualquier juego de Unreal (`*-Win64-Shipping.exe`, `*-WinGDK-Shipping.exe` de Xbox/Store),
            // menos los ayudantes de Epic que usan el mismo sufijo.
            const unreal = /^(?!EOSOverlayRenderer|EpicWebHelper|CrashReportClient|UnrealCEFSubProcess)[\w.-]+-Win(?:64|GDK)-Shipping\.exe$/i;
            const conocido = /^(?:cs2|dota2|League of Legends|VALORANT-Win64-Shipping|FortniteClient-Win64-Shipping|GTA5(?:_Enhanced)?|RDR2|Overwatch|r5apex|cod|RocketLeague|Minecraft\.Windows|RobloxPlayerBeta|Cyberpunk2077|eldenring|ForzaHorizon5|TslGame|FC2[456])\.exe$/i;
            for (const [,nombre,pid] of procesos.matchAll(/^"([^"]+)","(\d+)"/gm))
                if (conocido.test(nombre) || unreal.test(nombre)) juegos.add(pid);
            if (!juegos.size) return 0;
            const csv = await run('nvidia-smi', ['--query-compute-apps=pid,used_memory','--format=csv,noheader,nounits']);
            let mb = 0;
            for (const linea of csv.trim().split(/\r?\n/)) {
                const [pid, memoria] = linea.trim().split(/,\s*/);
                if (juegos.has(pid) && Number.isFinite(+memoria)) mb += +memoria;
            }
            if (mb) return mb;
            // En Windows, WDDM puede dejar la memoria por proceso sin valor en nvidia-smi.
            const script = "Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory | ForEach-Object { if ($_.Name -match '^pid_([0-9]+)_') { Write-Output ($Matches[1] + ',' + $_.DedicatedUsage) } }";
            const filas = await run('powershell.exe', ['-NoProfile','-NonInteractive','-Command',script]);
            for (const fila of filas.trim().split('\n')) {
                const [pid, bytes] = fila.split(',');
                if (juegos.has(pid) && Number.isFinite(+bytes)) mb += +bytes / 1048576;
            }
            return Math.round(mb);
        } catch { return 0; }
    }
    async function medirGpu() {
        const card = await tarjeta();
        const otrosMB = card ? await memoriaJuegos() : 0;
        const alto = otrosMB > 0 && card?.usage >= 60;
        const razon = !card ? 'sin-tarjeta' : alto && usoAnterior ? 'uso' : otrosMB >= 3000 ? 'memoria' : 'libre';
        usoAnterior = alto;
        const valor = { ocupada:['uso','memoria'].includes(razon), razon, uso:card?.usage, otrosMB };
        gpuCache = { ts:now(), valor };
        return valor;
    }
    async function gpuOcupada() {
        const manual = store?.getSetting('asistente:modoJuego', 'auto');
        if (manual === 'on' || manual === 'off') return { ocupada:manual === 'on', razon:'manual' };
        if (gpuCache && now() - gpuCache.ts < 30000) return gpuCache.valor;
        midiendo ??= medirGpu().finally(() => { midiendo = null; });
        return midiendo;
    }

    async function snapshot() {
        if (!pending && current && now()-current.ts >= 120000) previous = totals(os);
        seen = now();
        start();
        return refresh();
    }
    const ultima = () => current ?? store?.db.prepare('SELECT cpu,memory,battery,disk_free FROM sys_sample ORDER BY ts DESC LIMIT 1').get();
    return { ultima, snapshot, history, historial, procesos, grabar, start, stop, gpuOcupada };
}
