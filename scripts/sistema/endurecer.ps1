# Cierra la entrada desde la red a node.exe (Casita Hub escucha solo en 127.0.0.1 y no la necesita).
# - Desactiva las reglas "Node.js JavaScript Runtime" de entrada del perfil Público (TCP y UDP) y la TCP del Privado.
# - Deja la UDP del perfil Privado: la búsqueda de la TV en la red local (SSDP) puede usarla.
# - No borra nada: solo desactiva. Antes guarda el estado en .logs\firewall-antes-<fecha>.json para deshacer.
# Uso:  powershell -File scripts\sistema\endurecer.ps1 -WhatIf   (muestra qué cambiaría, sin permisos de administrador)
#       powershell -File scripts\sistema\endurecer.ps1           (aplica; requiere administrador)
param([switch]$WhatIf)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$logs = Join-Path $root '.logs'
New-Item -ItemType Directory -Force $logs | Out-Null

$rules = Get-NetFirewallRule -Direction Inbound -Action Allow -Enabled True | Where-Object {
    ($_ | Get-NetFirewallApplicationFilter).Program -match '\\nodejs\\node\.exe$'
} | ForEach-Object {
    $proto = ($_ | Get-NetFirewallPortFilter).Protocol
    [pscustomobject]@{ Name = $_.Name; Profile = [string]$_.Profile; Protocol = $proto }
} | Where-Object { $_.Profile -match 'Public' -or $_.Protocol -eq 'TCP' }

if (-not $rules) { 'No hay reglas de entrada abiertas para node.exe: nada que cambiar.'; return }
'Reglas de node.exe que se desactivarían:'
$rules | Format-Table -AutoSize | Out-String
if ($WhatIf) { 'Modo -WhatIf: no se cambió nada.'; return }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw 'Hace falta abrir PowerShell como administrador.' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $logs "firewall-antes-$stamp.json"
$rules | ConvertTo-Json | Set-Content -Encoding utf8 $backup
foreach ($r in $rules) { Disable-NetFirewallRule -Name $r.Name }
"Listo. Estado anterior guardado en $backup"
"Para deshacer: powershell -File scripts\sistema\deshacer.ps1 -Archivo `"$backup`""
