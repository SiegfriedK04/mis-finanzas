import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pausa } from 'node:timers/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

const ejecutar = promisify(execFile);
const opciones = { windowsHide: true, timeout: 30000 };
const ps = async (codigo, env) => (await ejecutar('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference='Stop';" + codigo],
    { ...opciones, env })).stdout.trim();

function rutaCliente() {
    return [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
        .filter(Boolean).map(dir => join(dir, 'qBittorrent', 'qbittorrent.exe')).find(x => existsSync(x));
}

export function windows() {
    let ocultar = false;
    const salida = new Writable({ write(datos, _formato, listo) {
        if (!ocultar) process.stdout.write(datos);
        listo();
    } });
    const terminal = createInterface({ input: process.stdin, output: salida,
        terminal: Boolean(process.stdin.isTTY), historySize: 0 });
    return {
        log: console.log, pausa, ahora: Date.now, fetch,
        archivo: fileURLToPath(new URL('../../.secrets', import.meta.url)),
        programData: process.env.ProgramData,
        ini: join(process.env.APPDATA, 'qBittorrent', 'qBittorrent.ini'),
        cerrar: () => terminal.close(),
        pregunta: texto => terminal.question(texto),
        async oculta() {
            if (!process.stdin.isTTY) throw Error();
            ocultar = true;
            process.stdout.write('Pega la clave de Jellyfin y pulsa Intro (oculta, vacío para omitir): ');
            try { return (await terminal.question('')).trim(); }
            finally { ocultar = false; process.stdout.write('\n'); }
        },
        async proteger(tmp) {
            await ps("$id=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value; icacls.exe $env:ARCHIVO_TEMP /inheritance:r /grant:r ('*'+$id+':(F)') | Out-Null; if ($LASTEXITCODE) {throw 'ACL'}",
                { ...process.env, ARCHIVO_TEMP: tmp });
        },
        async negarEjecucion(dir) {
            // Solo archivos descendientes. En una carpeta X también impide atravesarla.
            await ejecutar('icacls.exe', [dir, '/deny', '*S-1-1-0:(OI)(IO)(X)', '/L'], opciones);
        },
        async bloquearASR(id) {
            await ps(`
                $id = $env:REGLA_ASR
                function Test-Bloqueo {
                    $p = Get-MpPreference
                    $i = [array]::IndexOf([string[]]$p.AttackSurfaceReductionRules_Ids, $id)
                    return ($i -ge 0 -and $p.AttackSurfaceReductionRules_Actions[$i] -eq 1)
                }
                if (!(Test-Bloqueo)) {
                    Add-MpPreference -AttackSurfaceReductionRules_Ids $id -AttackSurfaceReductionRules_Actions Enabled
                    if (!(Test-Bloqueo)) { throw 'ASR' }
                }`, { ...process.env, REGLA_ASR: id });
        },
        async disco() {
            return await ps("Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Sort-Object FreeSpace -Descending | Select-Object -First 1 -ExpandProperty DeviceID")
                .catch(() => '') || process.env.SystemDrive || 'C:';
        },
        async winget(accion, id) {
            const args = [accion, '--id', id, '-e', '--source', 'winget', '--disable-interactivity'];
            if (accion === 'install') args.push('--accept-package-agreements', '--silent', '--no-upgrade');
            if (accion !== 'list') args.push('--accept-source-agreements');
            try {
                await ejecutar('winget.exe', args, { windowsHide: true, timeout: accion === 'install' ? 900000 : 60000 });
                return true;
            } catch { return false; }
        },
        async instalado(nombre) {
            if (nombre === 'qBittorrent') return Boolean(rutaCliente()) || this.abierto();
            return Boolean(await ps("Get-Service -Name '" + nombre + "*' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Name").catch(() => ''));
        },
        async iniciar(nombre) {
            await ps("Get-Service -Name '" + nombre + "*' | Where-Object Status -eq Stopped | Start-Service").catch(() => {});
        },
        async soloLocal(puerto) {
            const direcciones = await ps("Get-NetTCPConnection -State Listen -LocalPort " + puerto + " | Select-Object -ExpandProperty LocalAddress");
            return direcciones.split(/\s+/).every(ip => ip === '127.0.0.1' || ip === '::1');
        },
        async abierto() {
            return Boolean(await ps("Get-Process -Name qbittorrent -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id; exit 0"));
        },
        async abrirCliente() {
            const exe = rutaCliente();
            if (!exe) throw Error();
            const hijo = spawn(exe, [], { windowsHide: true, detached: true, stdio: 'ignore' });
            await new Promise((ok, fallo) => { hijo.once('spawn', ok); hijo.once('error', fallo); });
            hijo.unref();
        },
        abrirJellyfin: () => ps("Start-Process 'http://127.0.0.1:8096' -WindowStyle Hidden"),
    };
}
