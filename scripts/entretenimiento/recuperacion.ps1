#Requires -RunAsAdministrator
# Recuperación automática: si un servicio de Entretenimiento se cae, Windows lo vuelve a arrancar solo.
# Casita corre sin permisos de administrador y no puede reiniciarlos; esto se configura una vez y queda en Windows.
# Solo cambia las "acciones de recuperación" de estos servicios y la tarea de qBittorrent. -Deshacer lo revierte.
param([switch]$Deshacer)
$ErrorActionPreference = 'Stop'
$servicios = 'Sonarr', 'Radarr', 'Prowlarr', 'Bazarr', 'JellyfinServer'
$tarea = 'Casita - qBittorrent'

foreach ($nombre in $servicios) {
    if (-not (Get-Service -Name $nombre -ErrorAction SilentlyContinue)) { Write-Host "  $nombre · no está instalado, se omite"; continue }
    if ($Deshacer) {
        & sc.exe failure $nombre reset= 0 actions= '""' | Out-Null
        Write-Host "  $nombre · sin reinicio automático"
    } else {
        # 1.er y 2.º fallo: reinicia al minuto; 3.º: a los 5 minutos. El contador se limpia tras un día sin fallos.
        & sc.exe failure $nombre reset= 86400 actions= restart/60000/restart/60000/restart/300000 | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "No se pudo configurar $nombre (código $LASTEXITCODE)." }
        & sc.exe failureflag $nombre 1 | Out-Null
        Write-Host "  $nombre · se reinicia solo si se cae"
    }
}

# qBittorrent corre como tarea programada: si se cierra, la misma tarea lo vuelve a abrir cada 5 minutos.
# "IgnoreNew" evita una segunda copia mientras la primera sigue abierta.
$t = Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue
if (-not $t) { Write-Host "  qBittorrent · la tarea '$tarea' no existe, se omite" }
else {
    $arranque = $t.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskBootTrigger' } | Select-Object -First 1
    if ($Deshacer) {
        if ($arranque) { $arranque.Repetition = $null }
        Set-ScheduledTask -TaskName $tarea -Trigger $t.Triggers | Out-Null
        Write-Host "  qBittorrent · sin reapertura automática"
    } else {
        if (-not $arranque) { throw 'La tarea de qBittorrent no tiene el disparador de inicio de Windows.' }
        $rep = (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)).Repetition
        $arranque.Repetition = $rep
        $config = $t.Settings
        $config.MultipleInstances = 'IgnoreNew'
        Set-ScheduledTask -TaskName $tarea -Trigger $t.Triggers -Settings $config | Out-Null
        Write-Host "  qBittorrent · se vuelve a abrir en 5 minutos si se cierra"
    }
}
Write-Host ''
Write-Host $(if ($Deshacer) { 'Recuperación automática desactivada.' } else { 'Listo. Casita te avisa si un servicio sigue caído después de esto.' })
