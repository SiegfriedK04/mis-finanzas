# Vuelve a activar las reglas que desactivó endurecer.ps1, a partir de su archivo .logs\firewall-antes-<fecha>.json.
# Requiere administrador.
param([Parameter(Mandatory = $true)][string]$Archivo)
$ErrorActionPreference = 'Stop'
$rules = Get-Content -Raw -Encoding utf8 $Archivo | ConvertFrom-Json
foreach ($r in @($rules)) { Enable-NetFirewallRule -Name $r.Name; "Activada: $($r.Profile) $($r.Protocol)" }
