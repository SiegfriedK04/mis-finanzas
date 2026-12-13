#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'

function Test-Bloqueo([string]$Ruta, [switch]$Archivo) {
    $reglas = (Get-Acl -LiteralPath $Ruta).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
    foreach ($r in $reglas) {
        if ($r.IdentityReference.Value -ne 'S-1-1-0' -or $r.AccessControlType -ne 'Deny' -or
            -not ($r.FileSystemRights -band [Security.AccessControl.FileSystemRights]::ExecuteFile)) { continue }
        if ($Archivo) { return $r.IsInherited }
        if ($r.InheritanceFlags -eq 3 -and $r.PropagationFlags -eq 'InheritOnly') { return $true }
    }
    return $false
}

try {
    # Evaluar los permisos de cada propietario sin iniciar sesión en su nombre.
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Security.Principal;
public static class PermisosCasita {
    [StructLayout(LayoutKind.Sequential)]
    struct Solicitud { public uint acceso; public IntPtr sid, tipos; public uint cantidad; public IntPtr datos; }
    [StructLayout(LayoutKind.Sequential)]
    struct Respuesta { public uint cantidad; public IntPtr acceso, auditoria, error; }
    [DllImport("authz.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern bool AuthzInitializeResourceManager(uint flags, IntPtr a, IntPtr b, IntPtr c, string nombre, out IntPtr rm);
    [DllImport("authz.dll")]
    static extern bool AuthzInitializeContextFromSid(uint flags, byte[] sid, IntPtr rm, IntPtr fin, long id, IntPtr args, out IntPtr ctx);
    [DllImport("authz.dll")]
    static extern bool AuthzAccessCheck(uint flags, IntPtr ctx, ref Solicitud req, IntPtr audit, byte[] sd,
        IntPtr otros, uint n, ref Respuesta res, IntPtr cache);
    [DllImport("authz.dll")] static extern bool AuthzFreeContext(IntPtr ctx);
    [DllImport("authz.dll")] static extern bool AuthzFreeResourceManager(IntPtr rm);
    public static bool Permite(string usuario, byte[] descriptor, uint derechos) {
        var sid = new SecurityIdentifier(usuario);
        var bytes = new byte[sid.BinaryLength];
        sid.GetBinaryForm(bytes, 0);
        IntPtr rm = IntPtr.Zero, ctx = IntPtr.Zero;
        var memoria = Marshal.AllocHGlobal(8);
        try {
            if (!AuthzInitializeResourceManager(1, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, "Casita", out rm)
                || !AuthzInitializeContextFromSid(0, bytes, rm, IntPtr.Zero, 0, IntPtr.Zero, out ctx)) return false;
            var req = new Solicitud { acceso = derechos };
            var res = new Respuesta { cantidad = 1, acceso = memoria, error = IntPtr.Add(memoria, 4) };
            return AuthzAccessCheck(0, ctx, ref req, IntPtr.Zero, descriptor, IntPtr.Zero, 0, ref res, IntPtr.Zero)
                && Marshal.ReadInt32(res.error) == 0 && (Marshal.ReadInt32(memoria) & derechos) == derechos;
        } finally {
            if (ctx != IntPtr.Zero) AuthzFreeContext(ctx);
            if (rm != IntPtr.Zero) AuthzFreeResourceManager(rm);
            Marshal.FreeHGlobal(memoria);
        }
    }
}
'@
    # Como servicio de Windows, Sonarr y Radarr corren como Sonarr.Console.exe y Radarr.Console.exe
    $cuentas = foreach ($grupo in @(@('qbittorrent.exe'), @('Sonarr.exe','Sonarr.Console.exe'), @('Radarr.exe','Radarr.Console.exe'))) {
        $procesos = @($grupo | ForEach-Object { Get-CimInstance Win32_Process -Filter "Name='$_'" })
        if (-not $procesos.Count) { Write-Host ("Inicia " + ($grupo[0] -replace '\.exe$', '') + " antes de comprobar sus permisos."); throw 'Servicio' }
        foreach ($proceso in $procesos) {
            $propietario = Invoke-CimMethod -InputObject $proceso -MethodName GetOwnerSid
            if ($propietario.ReturnValue -ne 0) { throw 'Cuenta' }
            $propietario.Sid
        }
    }
    $ruta = 'C:\Casita\Descargas'
    $config = Join-Path $PSScriptRoot '..\..\.secrets'
    if (Test-Path -LiteralPath $config) {
        foreach ($linea in [IO.File]::ReadLines($config)) {
            if ($linea -match '^\s*(?:export\s+)?MEDIA_DOWNLOADS\s*=\s*(.*)$') {
                $ruta = $Matches[1].Trim().Trim('"', "'")
            }
        }
    }
    if ($ruta -notmatch '^[A-Za-z]:\\[^\\]+\\[^\\]+' -or $ruta -match '[*?]|(^|\\)\.\.?(\\|$)') { throw 'Ruta' }
    $dir = Get-Item -LiteralPath $ruta -Force
    if (-not $dir.PSIsContainer) { throw 'Carpeta' }
    for ($nodo = $dir; $nodo; $nodo = $nodo.Parent) {
        if ($nodo.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Enlace' }
    }
    if (-not (Test-Bloqueo $ruta)) {
        & icacls.exe $ruta /deny '*S-1-1-0:(OI)(CI)(IO)(X)' /L *> $null
        if ($LASTEXITCODE) { throw 'Permisos' }
    }
    & icacls.exe $ruta /verify /L *> $null
    if ($LASTEXITCODE -or -not (Test-Bloqueo $ruta)) { throw 'Verificación' }

    # Verificar la herencia en una subcarpeta nueva, sin usar archivos descargados.
    $prueba = Join-Path $ruta ([guid]::NewGuid().ToString())
    $null = New-Item -ItemType Directory -Path $prueba
    $origen = Join-Path $prueba 'prueba.tmp'
    $destino = Join-Path $prueba 'movido.tmp'
    try {
        [IO.File]::Create($origen).Dispose()
        if (-not (Test-Bloqueo $origen -Archivo)) { throw 'Herencia' }
        foreach ($sid in $cuentas) {
            # Crear archivo en ambas carpetas. Leer, escribir y retirar el archivo para moverlo.
            foreach ($carpeta in $ruta, $prueba) {
                if (-not [PermisosCasita]::Permite($sid, (Get-Acl -LiteralPath $carpeta).GetSecurityDescriptorBinaryForm(), 2)) {
                    throw 'Creación'
                }
            }
            if (-not [PermisosCasita]::Permite($sid, (Get-Acl -LiteralPath $origen).GetSecurityDescriptorBinaryForm(), 0x10003)) {
                throw 'Traslado'
            }
        }
        [IO.File]::Move($origen, $destino)
        [IO.File]::Delete($destino)
    } finally {
        [IO.File]::Delete($origen)
        [IO.File]::Delete($destino)
        [IO.Directory]::Delete($prueba)
    }
    Write-Host 'Ejecución denegada. Herencia, escritura, traslado y borrado comprobados.'
} catch {
    Write-Error 'No se pudo verificar Descargas. Revisa la carpeta y los permisos.' -ErrorAction Continue
    exit 1
}
