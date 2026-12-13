# Agrega o cambia un secreto en .secrets sin mostrarlo ni dejarlo en el historial.
# Uso:  npm run secreto            (te pregunta el nombre)
#       npm run secreto -- GROQ_API_KEY
# El valor se escribe oculto (***). Nunca va en la línea de comandos, así que no queda en el historial de PowerShell
# ni de la terminal. El archivo .secrets está en .gitignore y solo tu usuario de Windows puede leerlo.
param([string]$Nombre)
$ErrorActionPreference = 'Stop'

$raiz = Split-Path -Parent $PSScriptRoot
$archivo = Join-Path $raiz '.secrets'
$conocidos = @('GROQ_API_KEY', 'CEREBRAS_API_KEY', 'OPENROUTER_API_KEY', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI', 'SONARR_URL', 'SONARR_API_KEY', 'SONARR_ROOT_FOLDER', 'SONARR_QUALITY_PROFILE', 'RADARR_URL', 'RADARR_API_KEY', 'RADARR_ROOT_FOLDER', 'RADARR_QUALITY_PROFILE', 'PROWLARR_URL', 'PROWLARR_API_KEY', 'BAZARR_URL', 'BAZARR_API_KEY', 'JELLYFIN_URL', 'JELLYFIN_API_KEY', 'QBITTORRENT_URL', 'QBITTORRENT_USER', 'QBITTORRENT_PASSWORD', 'MEDIA_DOWNLOADS', 'MEDIA_LIBRARY', 'MEDIA_QUARANTINE')

if (-not $Nombre) {
    Write-Host ''
    Write-Host 'Secretos conocidos:'
    for ($i = 0; $i -lt $conocidos.Count; $i++) { Write-Host ("  {0}) {1}" -f ($i + 1), $conocidos[$i]) }
    $eleccion = Read-Host 'Escribe el número o un nombre nuevo (MAYUSCULAS_CON_GUION_BAJO)'
    if ($eleccion -match '^\d+$' -and [int]$eleccion -ge 1 -and [int]$eleccion -le $conocidos.Count) { $Nombre = $conocidos[[int]$eleccion - 1] }
    else { $Nombre = $eleccion.Trim() }
}
if ($Nombre -notmatch '^[A-Z][A-Z0-9_]{1,63}$') { throw 'El nombre debe usar MAYUSCULAS, números y guion bajo, por ejemplo GROQ_API_KEY.' }

$seguro = Read-Host "Pega el valor de $Nombre (se verá como ***)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
try {
    $valor = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim()
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
if (-not $valor) { throw 'No se pegó ningún valor. No se cambió nada.' }
if ($valor -match "[`r`n]") { throw 'El valor no puede tener saltos de línea. No se cambió nada.' }
# Ctrl+V en un campo oculto de PowerShell guarda un carácter de control en vez de pegar
if ($valor -match '[\x00-\x1F\x7F]') { throw 'El pegado no funcionó (se recibió un carácter de control). Pega con clic derecho o Ctrl+Shift+V. No se cambió nada.' }
Write-Host ("Se pegaron " + $valor.Length + " caracteres.")
if ($valor.Length -lt 8) { throw 'El valor es demasiado corto para ser una clave; probablemente el pegado no funcionó. Pega con clic derecho o Ctrl+Shift+V. No se cambió nada.' }
if ($valor.Contains("'")) {
    if ($valor.Contains('"')) { throw 'El valor tiene comillas simples y dobles a la vez; no se puede guardar de forma segura.' }
    $linea = "$Nombre=`"$valor`""
} else {
    $linea = "$Nombre='$valor'"
}

$lineas = @()
if (Test-Path $archivo) { $lineas = @([IO.File]::ReadAllLines($archivo) | Where-Object { $_ -notmatch "^\s*$Nombre\s*=" }) }
$existia = (Test-Path $archivo) -and ([IO.File]::ReadAllLines($archivo) | Where-Object { $_ -match "^\s*$Nombre\s*=" })
$lineas += $linea
[IO.File]::WriteAllLines($archivo, [string[]]$lineas, (New-Object Text.UTF8Encoding($false)))
$valor = $null; $linea = $null; $lineas = $null

# Solo el usuario actual puede leer o cambiar el archivo.
$usuario = [Security.Principal.WindowsIdentity]::GetCurrent().Name
icacls $archivo /inheritance:r /grant:r "${usuario}:(R,W)" | Out-Null

# Comprobación: git debe ignorarlo.
Push-Location $raiz
try { git check-ignore -q .secrets; $ignorado = ($LASTEXITCODE -eq 0) } catch { $ignorado = $true } finally { Pop-Location }

Write-Host ''
Write-Host ($(if ($existia) { "Listo: $Nombre se actualizó en .secrets." } else { "Listo: $Nombre se guardó en .secrets." })) -ForegroundColor Green
if (-not $ignorado) { Write-Host 'ATENCION: git no está ignorando .secrets. No hagas commit hasta revisarlo.' -ForegroundColor Red }
Write-Host 'Reinicia Casita Hub para que tome el cambio (o pídeselo a Claude).'
