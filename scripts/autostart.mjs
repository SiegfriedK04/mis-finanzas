// npm run autostart      → Casita arranca sola, oculta, al entrar a Windows, y un vigilante la reabre si se apaga
// npm run autostart:off  → quita las dos tareas
// Crea dos tareas programadas del usuario (sin permisos de administrador):
//   «Casita - Arranque»  al iniciar sesión          → wscript scripts\arrancar-oculto.vbs
//   «Casita - Vigilante» cada 5 minutos             → wscript scripts\arrancar-oculto.vbs vigilante
// El .vbs no hace nada si la app ya responde en el puerto 4300, así que nunca abre una segunda copia.
// También quita el «Mis Finanzas.cmd» viejo de la carpeta de Inicio, que abría una ventana de consola.
import { existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (process.platform !== 'win32' || !process.env.APPDATA) { console.log('Esto es solo para Windows.'); process.exit(1); }
const OLD = join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Mis Finanzas.cmd');
const VBS = join(ROOT, 'scripts', 'arrancar-oculto.vbs');
const TASKS = ['Casita - Arranque', 'Casita - Vigilante'];
const ps = script => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).toString();
const q = s => "'" + String(s).replace(/'/g, "''") + "'";

if (existsSync(OLD)) rmSync(OLD);

if (process.argv[2] === 'off') {
    ps(TASKS.map(t => `Unregister-ScheduledTask -TaskName ${q(t)} -Confirm:$false -ErrorAction SilentlyContinue`).join('; '));
    console.log('Listo: Casita ya no arranca sola y el vigilante quedó apagado.');
} else {
    ps(`
$ErrorActionPreference = 'Stop'
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
$arranque = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ${q(`"${VBS}"`)} -WorkingDirectory ${q(ROOT)}
Register-ScheduledTask -TaskName ${q(TASKS[0])} -Description 'Abre Casita Hub, oculta, al iniciar sesión.' -Action $arranque -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $user) -Principal $principal -Settings $settings -Force | Out-Null
$vigilante = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ${q(`"${VBS}" vigilante`)} -WorkingDirectory ${q(ROOT)}
$cada5 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName ${q(TASKS[1])} -Description 'Si Casita Hub no responde en el puerto 4300, la vuelve a abrir.' -Action $vigilante -Trigger $cada5 -Principal $principal -Settings $settings -Force | Out-Null
`);
    console.log('Listo: Casita arranca sola al entrar a Windows, sin ventana.');
    console.log('El vigilante revisa cada 5 minutos y la vuelve a abrir si se apagó (queda anotado en casita-hub.log).');
}
