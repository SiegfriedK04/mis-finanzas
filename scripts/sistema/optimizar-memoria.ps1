# Libera RAM en la laptop de Casita sin desinstalar nada. Guarda un respaldo de todo lo que cambia.
#   Aplicar:  powershell -ExecutionPolicy Bypass -File scripts\sistema\optimizar-memoria.ps1
#   Deshacer: powershell -ExecutionPolicy Bypass -File scripts\sistema\optimizar-memoria.ps1 -Deshacer <respaldo.json>
# Requiere una consola de administrador (servicios). Los servicios quedan en «Manual»: arrancan si un programa los pide.
param([string]$Deshacer)
$ErrorActionPreference = 'Continue'
$approvedRun = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
$appx = 'HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData'

if ($Deshacer) {
    $r = Get-Content $Deshacer -Raw | ConvertFrom-Json
    foreach ($s in $r.servicios) {
        Set-Service -Name $s.nombre -StartupType $s.inicio -ErrorAction SilentlyContinue
        if ($s.corriendo) { Start-Service -Name $s.nombre -ErrorAction SilentlyContinue }
        "Servicio restaurado: $($s.nombre) ($($s.inicio))"
    }
    foreach ($a in $r.arranque) {
        if ($null -eq $a.valor) { Remove-ItemProperty -Path $approvedRun -Name $a.nombre -ErrorAction SilentlyContinue }
        else { Set-ItemProperty -Path $approvedRun -Name $a.nombre -Value ([byte[]]$a.valor) -Type Binary }
        "Arranque restaurado: $($a.nombre)"
    }
    foreach ($t in $r.tareas) { Set-ItemProperty -Path (Join-Path $appx $t.ruta) -Name State -Value $t.estado -Type DWord; "Tarea restaurada: $($t.ruta)" }
    'Listo. Reinicia la sesión de Windows para que vuelvan a abrirse los programas de inicio.'
    return
}

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw 'Abre PowerShell como administrador para cambiar los servicios.' }
$respaldo = @{ fecha = (Get-Date).ToString('s'); servicios = @(); arranque = @(); tareas = @() }
$dir = Join-Path $env:LOCALAPPDATA 'Casita'; New-Item -ItemType Directory -Force $dir | Out-Null
$archivo = Join-Path $dir ('optimizar-memoria-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.json')
function Guardar { $respaldo | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 $archivo }

# --- Fase 1 y 4: programas que arrancan solos con la sesión ---------------------------------------------------
$desactivado = [byte[]](3,0,0,0,0,0,0,0,0,0,0,0)
$run = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue
foreach ($nombre in @($run.PSObject.Properties.Name | Where-Object { $_ -match '^(MicrosoftEdgeAutoLaunch_|RazerAppEngine$|Microsoft\.Lists$)' })) {
    $actual = (Get-ItemProperty $approvedRun -ErrorAction SilentlyContinue).$nombre
    if ($actual -and $actual[0] -notin 2,6) { continue }
    $respaldo.arranque += @{ nombre = $nombre; valor = $actual }
    Set-ItemProperty -Path $approvedRun -Name $nombre -Value $desactivado -Type Binary
    "Ya no arranca solo: $nombre"
}
# apps de la Tienda: panel de Intel, noticias de Inicio y panel de Killer
foreach ($ruta in 'AppUp.IntelGraphicsExperience_8j3eq9eme6ctt\GCPStartupId', 'Microsoft.StartExperiencesApp_8wekyb3d8bbwe\MicrosoftStartFeedProvider',
    'RivetNetworks.KillerControlCenter_rh07ty8m5nkag\KillerControlCenterTask') {
    $p = Join-Path $appx $ruta
    $estado = (Get-ItemProperty $p -ErrorAction SilentlyContinue).State
    if ($estado -ne 2) { continue }
    $respaldo.tareas += @{ ruta = $ruta; estado = $estado }
    Set-ItemProperty -Path $p -Name State -Value 1 -Type DWord
    "Ya no arranca sola: $ruta"
}

# --- Servicios que no necesita un servidor de casa (pasan a Manual) ----------------------------------------------
function Pasar-AManual([string[]]$patrones) {
    foreach ($s in Get-CimInstance Win32_Service | Where-Object { $n = $_.Name; $patrones | Where-Object { $n -like $_ } }) {
        if ($s.StartMode -ne 'Auto') { continue }
        $script:respaldo.servicios += @{ nombre = $s.Name; inicio = 'Automatic'; corriendo = ($s.State -eq 'Running') }
        Set-Service -Name $s.Name -StartupType Manual
        Stop-Service -Name $s.Name -Force -ErrorAction SilentlyContinue
        "Servicio en Manual y detenido: $($s.DisplayName)"
    }
    Guardar
}
Pasar-AManual @('Razer Chroma SDK Server', 'Razer Chroma SDK Service', 'Razer Chroma Stream Server', 'Razer Game Manager Service 3',
    'GooglePlayGamesServices-*', 'PlexUpdateService', 'AdobeUpdateService',
    # Alienware Command Center: su OCControl.Service (overclocking) crece sin parar, hasta 1,4 GB el 14-dic, sobre todo
    # cuando se abren muchos procesos; probable causa de la caída de esa madrugada. Sin él, la BIOS controla los ventiladores.
    'AWCCService')
Guardar

# --- Programas abiertos sin uso -----------------------------------------------------------------------------------
foreach ($n in 'RazerAppEngine', 'AWCC', 'AWCC.Background.Server', 'OCControl.Service', 'EpicGamesLauncher', 'EpicWebHelper', 'EOSOverlayRenderer-Win64-Shipping', 'EpicOnlineServicesUserHelper', 'ollama app') {
    $p = Get-Process -Name $n -ErrorAction SilentlyContinue
    if ($p) { $p | Stop-Process -Force -ErrorAction SilentlyContinue; "Cerrado: $n ($(@($p).Count))" }
}
# app de escritorio de Codex (su ejecutable se llama ChatGPT.exe); el servicio de su sandbox se queda
Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '*\OpenAI.Codex_*\app\*' -and $_.Name -ne 'codex-windows-sandbox-service.exe' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
'Cerrada: app de escritorio de Codex'

# --- Fase 2: servicios de Killer, con prueba de internet y vuelta atrás automática -----------------------------
function Hay-Internet {
    for ($i = 0; $i -lt 3; $i++) {
        try { $r = Invoke-WebRequest 'https://www.cloudflare.com/cdn-cgi/trace' -UseBasicParsing -TimeoutSec 6; if ($r.StatusCode -eq 200) { return $true } } catch {}
        Start-Sleep -Seconds 3
    }
    return $false
}
if (Hay-Internet) {
    $antes = $respaldo.servicios.Count
    Pasar-AManual @('Killer Network Service', 'Killer Analytics Service', 'Killer Provider Data Helper Service', 'KNDBWM', 'KAPSService')
    foreach ($n in 'KNDBWM', 'KAPSService') {   # ya estaban en Manual: solo se detienen, y se respaldan para poder arrancarlos de nuevo
        $s = Get-Service -Name $n -ErrorAction SilentlyContinue
        if ($s -and $s.Status -eq 'Running') { $respaldo.servicios += @{ nombre = $n; inicio = 'Manual'; corriendo = $true }; Stop-Service $n -Force -ErrorAction SilentlyContinue; "Detenido: $n" }
    }
    Guardar
    Start-Sleep -Seconds 15
    if (-not (Hay-Internet)) {
        'Sin internet después de detener Killer: se deshace ese cambio.'
        foreach ($s in $respaldo.servicios[$antes..($respaldo.servicios.Count - 1)]) {
            Set-Service -Name $s.nombre -StartupType $s.inicio; if ($s.corriendo) { Start-Service $s.nombre -ErrorAction SilentlyContinue }
        }
        $respaldo.servicios = @($respaldo.servicios[0..($antes - 1)] | Where-Object { $_ })
        Guardar
    } else { 'Internet sigue funcionando sin los servicios de Killer.' }
} else { 'No hay internet ahora: no se tocan los servicios de Killer.' }

Guardar
"Respaldo para deshacer: $archivo"
