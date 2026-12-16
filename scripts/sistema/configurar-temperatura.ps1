# Deja LibreHardwareMonitor listo para que Casita lea la temperatura del procesador (Estado › Servidor).
# - Activa su servidor web solo en 127.0.0.1:8085 (server/sistema.mjs lee http://127.0.0.1:8085/data.json).
# - Hace que arranque minimizado en la bandeja, sin ventana.
# - Crea la tarea «Casita - Temperatura»: lo abre al iniciar sesión con privilegios altos (sin ellos no lee los sensores).
# - Lo abre ahora y comprueba que responda.
# Uso: powershell -File scripts\sistema\configurar-temperatura.ps1
#      Pide permiso de administrador (aviso de Windows) y deja el resultado en .logs\temperatura.log.
#      Para quitarlo: Unregister-ScheduledTask -TaskName 'Casita - Temperatura'
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$logs = Join-Path $root '.logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$log = Join-Path $logs 'temperatura.log'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    # Se vuelve a abrir como administrador, espera a que termine y muestra lo que pasó.
    Remove-Item $log -ErrorAction SilentlyContinue
    try { $p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"" }
    catch { 'No se aceptó el permiso de administrador. No se cambió nada.'; exit 1 }
    if (Test-Path $log) { Get-Content $log -Encoding UTF8 } else { 'No se generó el registro: revisa que la ventana de administrador haya terminado.' }
    exit $p.ExitCode
}

function Write-Log($text) { Add-Content -Path $log -Value $text -Encoding UTF8; $text }   # Tee-Object no tiene -Encoding en PowerShell 5.1
try {
    $pkg = Get-ChildItem "$env:ProgramFiles\WinGet\Packages" -Directory -ErrorAction SilentlyContinue | Where-Object Name -like 'LibreHardwareMonitor.LibreHardwareMonitor*' | Select-Object -First 1
    $exe = if ($pkg) { Get-ChildItem $pkg.FullName -Filter 'LibreHardwareMonitor.exe' -Recurse | Select-Object -First 1 }
    if (-not $exe) { throw 'No encontré LibreHardwareMonitor. Instálalo con: winget install LibreHardwareMonitor.LibreHardwareMonitor --scope machine' }
    Write-Log "LibreHardwareMonitor: $($exe.FullName)"

    # 1. Configuración (se conserva lo que ya hubiera y solo se cambian estas claves)
    Get-Process LibreHardwareMonitor -ErrorAction SilentlyContinue | Stop-Process -Force   # al cerrarse reescribe su configuración
    Start-Sleep -Seconds 1
    $config = Join-Path $exe.DirectoryName 'LibreHardwareMonitor.config'
    if (Test-Path $config) { [xml]$xml = Get-Content $config -Raw -Encoding UTF8 }
    else { [xml]$xml = '<?xml version="1.0" encoding="utf-8"?><configuration><appSettings /></configuration>' }
    $settings = $xml.SelectSingleNode('/configuration/appSettings')
    if (-not $settings) { $settings = $xml.DocumentElement.AppendChild($xml.CreateElement('appSettings')) }
    $wanted = [ordered]@{
        runWebServerMenuItem = 'true'; listenerIp = '127.0.0.1'; listenerPort = '8085'; authenticationEnabled = 'false'
        startMinMenuItem = 'true'; minTrayMenuItem = 'true'; minCloseMenuItem = 'true'
    }
    foreach ($key in $wanted.Keys) {
        $node = $settings.SelectSingleNode("add[@key='$key']")
        if (-not $node) { $node = $xml.CreateElement('add'); $node.SetAttribute('key', $key); [void]$settings.AppendChild($node) }
        $node.SetAttribute('value', $wanted[$key])
    }
    $xml.Save($config)
    Write-Log 'Configuración guardada: servidor web en 127.0.0.1:8085, minimizado en la bandeja.'

    # 2. Tarea al iniciar sesión, con privilegios altos
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $action = New-ScheduledTaskAction -Execute $exe.FullName -WorkingDirectory $exe.DirectoryName
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
    $taskSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName 'Casita - Temperatura' -Description 'Abre LibreHardwareMonitor al iniciar sesión para que Casita lea la temperatura.' -Action $action -Trigger $trigger -Principal $principal -Settings $taskSettings -Force | Out-Null
    Write-Log 'Tarea «Casita - Temperatura» creada: se abre sola al iniciar sesión.'

    # 3. Abrirlo ahora y comprobar
    Start-ScheduledTask -TaskName 'Casita - Temperatura'
    $ok = $false
    for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
        Start-Sleep -Seconds 1
        try { $ok = (Invoke-WebRequest 'http://127.0.0.1:8085/data.json' -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { }
    }
    if (-not $ok) { throw 'LibreHardwareMonitor abrió, pero su servidor web no responde en 127.0.0.1:8085.' }
    $abierto = Get-NetTCPConnection -LocalPort 8085 -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -notin '127.0.0.1', '::1' }
    if ($abierto) { Write-Log "Atención: el puerto 8085 también escucha en $($abierto.LocalAddress -join ', '). El firewall de Windows lo bloquea desde la red, pero conviene revisarlo." }
    Write-Log 'Listo: la temperatura ya responde. Abre Casita › Estado › Servidor.'
    exit 0
} catch {
    Write-Log "Error: $($_.Exception.Message)"
    exit 1
}
