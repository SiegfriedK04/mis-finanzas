#Requires -RunAsAdministrator
<#
Desventajas: qBittorrent queda sin ventana y se maneja desde la página.
Guarda las descargas manuales solo en C:\Casita\Descargas.
Habrá una cuenta local oculta más. Una cuenta estándar conserva los permisos
normales de Windows, incluido su perfil. No es un entorno aislado.
Ejecutar desde la cuenta de Gabriel. -Deshacer conserva perfiles y respaldos.
#>
param([switch]$Deshacer)
$ErrorActionPreference = 'Stop'
$nombre = 'casita-descargas'
$tarea = 'Casita - qBittorrent'
$registro = 'HKLM:\SOFTWARE\CasitaHub\Descargas'
$lista = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList'
$descargas = 'C:\Casita\Descargas'
$programa = Join-Path $env:ProgramFiles 'qBittorrent'
$exe = Join-Path $programa 'qbittorrent.exe'
$yo = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$web = 'http://127.0.0.1:8080'
$etapa = 'comprobar la instalación'

function Confirmar-Paso([string]$Texto) {
    if ((Read-Host "$Texto [S/N]") -ne 'S') { throw 'Cancelado' }
}
function Obtener-Cliente {
    Get-CimInstance Win32_Process -Filter "Name='qbittorrent.exe'" | ForEach-Object {
        $propietario = Invoke-CimMethod -InputObject $_ -MethodName GetOwnerSid
        if ($propietario.ReturnValue -ne 0) { throw 'Propietario' }
        [pscustomobject]@{ Id = $_.ProcessId; Sid = $propietario.Sid; Ruta = $_.ExecutablePath }
    }
}
function Comprobar-Carpeta([string]$Ruta) {
    $directorio = Get-Item -LiteralPath $Ruta -Force
    if (-not $directorio.PSIsContainer) { throw 'Carpeta' }
    for ($d = $directorio; $d; $d = $d.Parent) {
        if ($d.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Enlace' }
    }
}
function Copiar-Carpeta([string]$Origen, [string]$Destino) {
    Comprobar-Carpeta $Origen
    $null = New-Item -ItemType Directory -Path $Destino
    foreach ($elemento in Get-ChildItem -LiteralPath $Origen -Force) {
        if ($elemento.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Enlace' }
        $archivo = Join-Path $Destino $elemento.Name
        if ($elemento.PSIsContainer) { Copiar-Carpeta $elemento.FullName $archivo }
        else { [IO.File]::Copy($elemento.FullName, $archivo, $false) }
    }
}
function Guardar-Estado([string]$Campo, [string]$Valor) {
    $null = New-ItemProperty -LiteralPath $registro -Name $Campo -Value $Valor -PropertyType String -Force
}
function Cambiar-Permiso([string]$Ruta, [string]$Accion, [string]$Regla) {
    Comprobar-Carpeta $Ruta
    & icacls.exe $Ruta $Accion $Regla /L *> $null
    if ($LASTEXITCODE) { throw 'Permisos' }
}
# Las tareas que corren sin sesión abierta necesitan "Iniciar sesión como proceso por lotes" (SeBatchLogonRight).
# Windows Home no trae secpol.msc; secedit sí. Solo se toca esa línea: los demás derechos quedan igual.
function Cambiar-InicioPorLotes([string]$Sid, [switch]$Quitar) {
    $tmp = Join-Path $env:TEMP ('casita-derechos-' + [guid]::NewGuid())
    $null = New-Item -ItemType Directory -Path $tmp
    try {
        $cfg = Join-Path $tmp 'actual.inf'; $db = Join-Path $tmp 'derechos.sdb'; $inf = Join-Path $tmp 'nuevo.inf'
        & secedit.exe /export /cfg $cfg /areas USER_RIGHTS /quiet *> $null
        if ($LASTEXITCODE) { throw 'No se pudieron leer los derechos de Windows' }
        $linea = Get-Content -LiteralPath $cfg -Encoding Unicode | Where-Object { $_ -match '^SeBatchLogonRight\s*=' } | Select-Object -First 1
        $lista = @(if ($linea) { ($linea -split '=', 2)[1].Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ } })
        $lista = @($lista | Where-Object { $_ -ne "*$Sid" })
        if (-not $Quitar) { $lista += "*$Sid" }
        if (-not $lista.Count) { return }
        $texto = @('[Unicode]', 'Unicode=yes', '[Version]', 'signature="$CHICAGO$"', 'Revision=1', '[Privilege Rights]', ('SeBatchLogonRight = ' + ($lista -join ',')))
        Set-Content -LiteralPath $inf -Value $texto -Encoding Unicode
        & secedit.exe /configure /db $db /cfg $inf /areas USER_RIGHTS /quiet *> $null
        if ($LASTEXITCODE) { throw 'No se pudo cambiar el derecho de inicio por lotes' }
    } finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
function Obtener-Tarea {
    Get-ScheduledTask -TaskPath '\' | Where-Object TaskName -eq $tarea
}
function Deshacer-Cambios {
    $estado = Get-ItemProperty -LiteralPath $registro
    if ($estado.Gabriel -ne $yo -or $estado.Sid -notmatch '^S-1-5-21-(\d+-){3}\d+$') { throw 'Registro' }
    $sid = $estado.Sid
    $usuario = Get-LocalUser | Where-Object Name -eq $nombre
    if ($usuario -and $usuario.SID.Value -ne $sid) { throw 'Cuenta ajena' }
    $actual = Obtener-Tarea
    if ($actual) {
        if ($actual.Description -ne "Casita Hub $sid" -or $actual.Actions.Execute -ne $exe) { throw 'Tarea ajena' }
        Confirmar-Paso '¿Detener y borrar la tarea de qBittorrent?'
        Stop-ScheduledTask -InputObject $actual
        Unregister-ScheduledTask -InputObject $actual -Confirm:$false
    }
    if (Obtener-Cliente | Where-Object Sid -eq $sid) { throw 'Proceso activo' }
    Confirmar-Paso '¿Restaurar los accesos originales y los permisos?'
    foreach ($ruta in @(($estado.Paginas | ConvertFrom-Json) | ForEach-Object { $_ })) {
        if ((Test-Path -LiteralPath $ruta) -and ([IO.File]::ReadAllText($ruta).Trim() -eq "[InternetShortcut]`r`nURL=$web")) {
            Remove-Item -LiteralPath $ruta
        }
    }
    foreach ($ruta in @(($estado.Enlaces | ConvertFrom-Json) | ForEach-Object { $_ })) {
        if (Test-Path -LiteralPath "$ruta.casita-original") { [IO.File]::Move("$ruta.casita-original", $ruta) }
    }
    foreach ($ruta in @($programa, $descargas)) {
        if (Test-Path -LiteralPath $ruta) { Cambiar-Permiso $ruta '/remove:g' "*$sid" }
    }
    Confirmar-Paso '¿Eliminar la cuenta limitada y conservar sus archivos?'
    Cambiar-InicioPorLotes $sid -Quitar
    if ($usuario) { Remove-LocalUser -SID $usuario.SID }
    if ($null -ne (Get-ItemProperty -LiteralPath $lista -Name $nombre -ErrorAction SilentlyContinue)) {
        Remove-ItemProperty -LiteralPath $lista -Name $nombre
    }
    Remove-Item -LiteralPath $registro
    Write-Host 'Cambios deshechos. Los archivos copiados y el respaldo se conservan.'
}

try {
    if ($Deshacer) { $etapa = 'deshacer la migración'; Deshacer-Cambios; return }
    if ((Test-Path -LiteralPath $registro) -or (Obtener-Tarea) -or (Get-LocalUser | Where-Object Name -eq $nombre) -or
        (Get-ItemProperty -LiteralPath $lista -Name $nombre -ErrorAction SilentlyContinue)) { throw 'Ya existe' }
    Comprobar-Carpeta $descargas
    Comprobar-Carpeta $programa
    if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Instalación' }
    $fuentes = @{ Roaming = "$env:APPDATA\qBittorrent"; Local = "$env:LOCALAPPDATA\qBittorrent" }
    foreach ($ruta in $fuentes.Values) { Comprobar-Carpeta $ruta }
    $etapa = 'crear la cuenta estándar'
    Confirmar-Paso "¿Crear $nombre como usuario estándar solo en Usuarios?"
    $bytes = New-Object byte[] 36
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $clave = ConvertTo-SecureString ('A!7z' + [Convert]::ToBase64String($bytes)) -AsPlainText -Force
    [Array]::Clear($bytes, 0, $bytes.Length)
    $usuario = New-LocalUser -Name $nombre -Password $clave -PasswordNeverExpires -UserMayNotChangePassword -Description 'Descargas de Casita Hub'
    $sid = $usuario.SID.Value
    $null = New-Item -Path $registro -Force
    Guardar-Estado Sid $sid
    Guardar-Estado Gabriel $yo
    Guardar-Estado Paginas '[]'
    Guardar-Estado Enlaces '[]'
    $grupo = Get-LocalGroup -SID 'S-1-5-32-545'
    if (-not (Get-LocalGroupMember -Group $grupo | Where-Object SID -eq $usuario.SID)) {
        Add-LocalGroupMember -Group $grupo -Member $usuario
    }
    foreach ($g in Get-LocalGroup) {
        if ($g.SID.Value -ne $grupo.SID.Value -and (Get-LocalGroupMember -Group $g | Where-Object SID -eq $usuario.SID)) {
            throw 'Grupo adicional'
        }
    }
    $etapa = 'ocultar la cuenta del inicio de sesión'
    Confirmar-Paso '¿Ocultar la cuenta de la pantalla de inicio de sesión?'
    if (-not (Test-Path -LiteralPath $lista)) { $null = New-Item -Path $lista -Force }
    $null = New-ItemProperty -LiteralPath $lista -Name $nombre -PropertyType DWord -Value 0

    $etapa = 'asignar permisos'
    Confirmar-Paso '¿Conceder modificación en Descargas y lectura y ejecución en qBittorrent?'
    Cambiar-Permiso $descargas '/grant:r' ("*$sid" + ':(OI)(CI)(M)')
    Cambiar-Permiso $programa '/grant:r' ("*$sid" + ':(OI)(CI)(RX)')

    # Cerrar antes de copiar permite que se guarden los datos de reanudación.
    $etapa = 'cerrar qBittorrent'
    Confirmar-Paso '¿Cerrar qBittorrent de Gabriel para respaldar una copia consistente?'
    foreach ($cliente in Obtener-Cliente) {
        if ($cliente.Sid -ne $yo -or $cliente.Ruta -ne $exe) { throw 'Otra cuenta' }
        $proceso = Get-Process -Id $cliente.Id
        $null = $proceso.CloseMainWindow()
        if (-not $proceso.WaitForExit(5000)) {
            $null = Read-Host 'En el icono de qBittorrent, elige Salir y pulsa Intro'
            if (-not $proceso.WaitForExit(30000)) { throw 'Proceso activo' }
        }
    }
    if (Obtener-Cliente) { throw 'Proceso activo' }

    $etapa = 'respaldar y copiar el perfil'
    Confirmar-Paso '¿Respaldar la configuración y los torrents y copiarlos al perfil nuevo?'
    $respaldo = Join-Path $env:LOCALAPPDATA ('Casita-qBittorrent-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    $null = New-Item -ItemType Directory -Path $respaldo
    foreach ($tipo in $fuentes.Keys) { Copiar-Carpeta $fuentes[$tipo] (Join-Path $respaldo $tipo) }
    Add-Type -TypeDefinition @'
using System.Text;
using System.Runtime.InteropServices;
public static class PerfilCasita {
    [DllImport("userenv.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    public static extern int CreateProfile(string sid, string name, StringBuilder path, uint size);
}
'@
    $buffer = New-Object Text.StringBuilder 1024
    $hr = [PerfilCasita]::CreateProfile($sid, $nombre, $buffer, 1024)
    if ($hr -eq 0) { $perfil = $buffer.ToString() }
    else {
        # Si CreateProfile no puede, Windows crea el perfil al abrir un proceso con esa cuenta (sin ventana).
        Write-Host ('CreateProfile respondió 0x{0:X8}. Se crea el perfil abriendo un proceso con la cuenta nueva.' -f $hr)
        $cred = [PSCredential]::new("$env:COMPUTERNAME\$nombre", $clave)
        Start-Process -FilePath "$env:SystemRoot\System32\cmd.exe" -ArgumentList '/c', 'exit' -Credential $cred -LoadUserProfile `
            -WorkingDirectory "$env:SystemRoot\System32" -WindowStyle Hidden -Wait
        $cred = $null
        $perfil = (Get-CimInstance Win32_UserProfile -Filter "SID='$sid'").LocalPath
        if (-not $perfil -or -not (Test-Path -LiteralPath $perfil)) { throw 'No se pudo crear el perfil de la cuenta nueva' }
    }
    foreach ($tipo in $fuentes.Keys) {
        $base = Join-Path $perfil "AppData\$tipo"
        if (-not (Test-Path -LiteralPath $base)) { $null = New-Item -ItemType Directory -Path $base -Force }
        Comprobar-Carpeta $base
        Copiar-Carpeta (Join-Path $respaldo $tipo) (Join-Path $base 'qBittorrent')
    }

    $etapa = 'registrar la tarea al iniciar Windows'
    Confirmar-Paso '¿Crear y arrancar la tarea sin sesión interactiva al iniciar Windows?'
    Cambiar-InicioPorLotes $sid
    $accion = New-ScheduledTaskAction -Execute $exe -WorkingDirectory $programa
    $inicio = New-ScheduledTaskTrigger -AtStartup
    $opciones = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
    $cuenta = "$env:COMPUTERNAME\$nombre"
    $cred = [PSCredential]::new($cuenta, $clave)
    $null = Register-ScheduledTask -TaskName $tarea -TaskPath '\' -Action $accion -Trigger $inicio -Settings $opciones `
        -Description "Casita Hub $sid" -User $cuenta -Password ($cred.GetNetworkCredential().Password) -RunLevel Limited
    $cred = $null
    $clave.Dispose()
    $etapa = 'verificar el propietario y la página de qBittorrent'
    Start-ScheduledTask -TaskName $tarea -TaskPath '\'
    $listo = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 2
        $clientes = @(Obtener-Cliente)
        if ($clientes.Count -ne 1 -or $clientes[0].Sid -ne $sid -or $clientes[0].Ruta -ne $exe) { continue }
        $puertos = @(Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue)
        if (-not $puertos.Count) { continue }
        if ($puertos | Where-Object { $_.OwningProcess -ne $clientes[0].Id -or $_.LocalAddress -notin '127.0.0.1','::1' }) { throw 'Puerto' }
        try {
            $pagina = Invoke-WebRequest -Uri $web -UseBasicParsing -TimeoutSec 3 -MaximumRedirection 0
            if ($pagina.StatusCode -eq 200 -and $pagina.Content -match 'qBittorrent') { $listo = $true; break }
        } catch { continue }
    }
    if (-not $listo) {
        $info = Get-ScheduledTaskInfo -TaskName $tarea -TaskPath '\'
        throw ('qBittorrent no abrió su página. Resultado de la tarea: 0x{0:X8} (0x00041303 = no llegó a ejecutarse).' -f $info.LastTaskResult)
    }

    $etapa = 'cambiar los accesos directos'
    Confirmar-Paso '¿Reemplazar los accesos del escritorio y del menú Inicio por la página?'
    $shell = New-Object -ComObject WScript.Shell
    $enlaces = @()
    $paginas = @()
    foreach ($carpeta in 'DesktopDirectory','Programs','CommonDesktopDirectory','CommonPrograms') {
        $base = [Environment]::GetFolderPath($carpeta)
        if (-not $base -or -not (Test-Path -LiteralPath $base)) { continue }
        $dirs = @($base)
        if ($carpeta -like '*Programs') { $dirs += Join-Path $base 'qBittorrent' }
        foreach ($dir in $dirs) {
            if (-not (Test-Path -LiteralPath $dir)) { continue }
            Comprobar-Carpeta $dir
            foreach ($lnk in Get-ChildItem -LiteralPath $dir -Filter '*.lnk' -File) {
                if ($shell.CreateShortcut($lnk.FullName).TargetPath -ne $exe) { continue }
                if (Test-Path -LiteralPath ($lnk.FullName + '.casita-original')) { throw 'Respaldo existente' }
                $enlaces += $lnk.FullName
            }
        }
        if ($carpeta -notlike 'Common*') {
            $ruta = Join-Path $base 'qBittorrent (página).url'
            if (Test-Path -LiteralPath $ruta) { throw 'Acceso existente' }
            $paginas += $ruta
        }
    }
    Guardar-Estado Enlaces (ConvertTo-Json -InputObject $enlaces -Compress)
    Guardar-Estado Paginas (ConvertTo-Json -InputObject $paginas -Compress)
    foreach ($ruta in $enlaces) { [IO.File]::Move($ruta, "$ruta.casita-original") }
    foreach ($ruta in $paginas) {
        $f = [IO.File]::Open($ruta, 'CreateNew', 'Write')
        try {
            $texto = [Text.Encoding]::ASCII.GetBytes("[InternetShortcut]`r`nURL=$web`r`n")
            $f.Write($texto, 0, $texto.Length)
        } finally { $f.Dispose() }
    }
    Write-Host "Verificado. Solo $nombre ejecuta qBittorrent. Abre $web"
} catch {
    Write-Host "Se interrumpió el paso de $etapa."
    Write-Host ('Detalle: ' + $_.Exception.Message)
    if ($etapa -like 'verificar*') {
        Write-Host 'Si el cliente necesita una sesión gráfica, deshaz la migración y usa el cliente normal. No hay qbittorrent-nox para Windows. NSSM no viene instalado y no se instaló nada.'
    }
    if (Test-Path -LiteralPath $registro) { Write-Host 'Para revertir, ejecuta npm run entretenimiento:usuario-limitado -- -Deshacer' }
    exit 1
} finally {
    if ($clave) { $clave.Dispose() }
    $cred = $null
}
