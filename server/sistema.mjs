import nativeOs from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
export async function runProgram(file, args) {
    return (await exec(file, args, { windowsHide: true, timeout: 5000 })).stdout;
}

// También serializa las consultas del monitor de red.
let queue = Promise.resolve();
export function powershell(run, script) {
    const result = queue.then(async () => JSON.parse(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; " + script])));
    queue = result.catch(() => {});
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

export function createSistema({ run = runProgram, now = Date.now, os = nativeOs, monitors, onPower, fetchImpl = fetch } = {}) {
    let previous = totals(os), current, pending, timer, seen;
    const points = [];
    const history = () => points.filter(p => now() - p.ts < 7200000);
    async function sample() {
        const ts = now();
        const card = await nvidia(run);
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
    function stop() { clearInterval(timer); timer = null; seen = null; }
    function start() {
        if (timer) return;
        timer = setInterval(async () => {
            if (seen == null || now() - seen >= 120000) return stop();
            try { await refresh(); } catch { /* Reintentar en el siguiente ciclo. */ }
        }, 30000);
        timer.unref();
    }
    async function snapshot() {
        if (!pending && current && now()-current.ts >= 120000) previous = totals(os);
        seen = now();
        start();
        return refresh();
    }
    return { snapshot, history, start, stop };
}
