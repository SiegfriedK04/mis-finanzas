# Ajusta Sonarr, Radarr y Prowlarr después de instalarlos: los registra como servicio de Windows si su instalador
# no lo hizo, los deja escuchando solo en esta PC (127.0.0.1) y sin pantalla de inicio de sesión. Al estar solo en
# 127.0.0.1, nadie de la red puede entrar. Jellyfin no se toca: debe verse en la red para que la TV lo reproduzca.
# Se corre una vez como administrador: npm run entretenimiento:ajustar. Nunca muestra las claves.

$ErrorActionPreference = 'Stop'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Abre la terminal como administrador (acceso directo "Casita Hub (administrador)") y repite.'; exit 1 }

$servicios = @(
    @{ Nombre = 'Sonarr'; Puerto = 8989 },
    @{ Nombre = 'Radarr'; Puerto = 7878 },
    @{ Nombre = 'Prowlarr'; Puerto = 9696 }
)

function Set-Valor([xml]$xml, [string]$campo, [string]$valor) {
    $nodo = $xml.Config.SelectSingleNode($campo)
    if (-not $nodo) { $nodo = $xml.CreateElement($campo); [void]$xml.Config.AppendChild($nodo) }
    $nodo.InnerText = $valor
}

foreach ($s in $servicios) {
    $n = $s.Nombre; $dir = Join-Path $env:ProgramData $n; $cfg = Join-Path $dir 'config.xml'
    if (-not (Test-Path (Join-Path $dir 'bin'))) { Write-Host "$n · no está instalado, se omite."; continue }
    Write-Host "$n…"
    if (-not (Get-Service -Name $n -ErrorAction SilentlyContinue)) {
        Write-Host "  registrando el servicio de Windows"
        Start-Process -FilePath (Join-Path $dir 'bin\ServiceInstall.exe') -Wait -WindowStyle Hidden
        Start-Sleep -Seconds 3
    }
    $svc = Get-Service -Name $n -ErrorAction SilentlyContinue
    if (-not $svc) { Write-Host "  no se pudo registrar el servicio. Abre $n una vez desde el menú Inicio y repite."; continue }
    if ($svc.Status -ne 'Stopped') { Stop-Service -Name $n -Force; $svc.WaitForStatus('Stopped', '00:00:30') }

    if (-not (Test-Path $cfg)) { Set-Content -Path $cfg -Value '<Config></Config>' -Encoding UTF8 }
    Copy-Item $cfg "$cfg.bak" -Force
    [xml]$xml = Get-Content $cfg -Raw
    Set-Valor $xml 'BindAddress' '127.0.0.1'
    Set-Valor $xml 'Port' ([string]$s.Puerto)
    Set-Valor $xml 'AuthenticationMethod' 'External'
    Set-Valor $xml 'AuthenticationRequired' 'DisabledForLocalAddresses'
    $xml.Save($cfg)
    Set-Service -Name $n -StartupType Automatic
    Start-Sleep -Seconds 5   # deja terminar de cerrar la instancia anterior; si no, Sonarr cree que sigue abierta y se niega a arrancar
    Start-Service -Name $n

    # esperar a que responda y confirmar que solo escucha en esta PC
    $listo = $false
    for ($i = 0; $i -lt 60 -and -not $listo; $i++) {
        Start-Sleep -Seconds 2
        $listo = [bool](Get-NetTCPConnection -LocalPort $s.Puerto -State Listen -ErrorAction SilentlyContinue)
    }
    if (-not $listo) {   # un segundo intento, por si chocó con la instancia anterior
        Start-Service -Name $n -ErrorAction SilentlyContinue
        for ($i = 0; $i -lt 30 -and -not $listo; $i++) { Start-Sleep -Seconds 2; $listo = [bool](Get-NetTCPConnection -LocalPort $s.Puerto -State Listen -ErrorAction SilentlyContinue) }
    }
    $direcciones = (Get-NetTCPConnection -LocalPort $s.Puerto -State Listen -ErrorAction SilentlyContinue | ForEach-Object LocalAddress | Sort-Object -Unique) -join ', '
    $clave = [bool]([xml](Get-Content $cfg -Raw)).Config.ApiKey
    if (-not $listo) { Write-Host "  no arrancó en el puerto $($s.Puerto). Revisa $dir\logs." }
    elseif ($direcciones -eq '127.0.0.1') { Write-Host "  listo: solo en esta PC (127.0.0.1:$($s.Puerto)) · clave creada: $(if ($clave) {'sí'} else {'todavía no'})" }
    else { Write-Host "  sigue escuchando en: $direcciones. Avísale a Claude." }
}
Write-Host ''
Write-Host 'Ahora corre: npm run entretenimiento'
