import { api } from './http.mjs';

// Jellyfin 10.11 y más nuevos ya no aceptan X-Emby-Token: la clave va en Authorization
const token = clave => 'MediaBrowser Token="' + String(clave).replace(/["\r\n]/g, '') + '"';

export async function configurarJellyfin({ pc, base, env, guardar, revisar, pendiente }) {
    const info = await api(pc, base)('/System/Info/Public');
    if (info.StartupWizardCompleted === false) {
        pendiente('Jellyfin en ' + base + '\n1. Elige español y crea la cuenta de administrador.\n2. Agrega las bibliotecas de Series y Películas con las carpetas elegidas.\n3. Desactiva el acceso remoto y la apertura automática de puertos, termina y repite con --solo=jellyfin.');
        if (!revisar) await pc.abrirJellyfin();
        return false;
    }
    if (!info.StartupWizardCompleted) throw Error();
    const validar = async clave => {
        if (!clave) return false;
        try { return Boolean((await api(pc, base, token(clave), 'Authorization')('/System/Info')).Version); }
        catch { return false; }
    };
    let clave = env.JELLYFIN_API_KEY;
    if (!await validar(clave)) {
        const paso = 'Jellyfin → Panel de control → Claves de API → +. Crea una para Casita Hub.';
        if (revisar) { pendiente(paso); return false; }
        pc.log(paso);
        clave = await pc.oculta();
        if (!await validar(clave)) {
            pendiente('No se pudo comprobar la clave de Jellyfin. Repite con --solo=jellyfin.');
            return false;
        }
        await guardar({ JELLYFIN_API_KEY: clave });
    }
    // Jellyfin debe quedar visible en la red de la casa: la TV lo reproduce desde ahí. Solo se cuida que no abra
    // puertos del router hacia internet (UPnP).
    const pedir = api(pc, base, token(clave), 'Authorization');
    const ruta = '/System/Configuration/network';
    const red = await pedir(ruta);
    if (red.EnableUPnP) {
        if (revisar) { pendiente('Desactiva la asignación automática de puertos en Jellyfin → Panel → Redes.'); return false; }
        await pedir(ruta, { ...red, EnableUPnP: false });
    }
    return true;
}
