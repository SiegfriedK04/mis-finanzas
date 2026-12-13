import { api, local } from './http.mjs';
import { win32 } from 'node:path';

const normal = ruta => win32.normalize(ruta).toLowerCase().replace(/\\$/, '');
const valor = (obj, nombre) => obj.fields.find(x => x.name === nombre)?.value;

async function integrar(llamar, recurso, tipo, nombre, campos, opciones, revisar) {
    const lista = await llamar(recurso);
    const anterior = lista.find(x => x.implementation.toLowerCase() === tipo.toLowerCase()
        && (x.name === nombre || (campos.host
            ? ['localhost', '127.0.0.1'].includes(valor(x, 'host')) && Number(valor(x, 'port')) === 8080
            : valor(x, 'baseUrl') === campos.baseUrl)));
    if (anterior && Object.entries(opciones).every(([k, v]) => anterior[k] === v)
        && Object.entries(campos).every(([k, v]) => {
            const actual = valor(anterior, k);
            return String(actual) === String(v) || (['apiKey', 'password'].includes(k) && /^\*+$/.test(actual));
        })) return true;
    if (revisar) return false;
    const plantilla = anterior || (await llamar(recurso + '/schema'))
        .find(x => x.implementation.toLowerCase() === tipo.toLowerCase());
    if (!plantilla) throw Error();
    const fields = plantilla.fields.map(x => Object.hasOwn(campos, x.name) ? { ...x, value: campos[x.name] } : x);
    for (const [name, value] of Object.entries(campos)) {
        if (!fields.some(x => x.name === name)) fields.push({ name, value });
    }
    const datos = { ...plantilla, ...opciones, name: anterior?.name || nombre, fields };
    if (anterior) await llamar(recurso + '/' + anterior.id, datos, 'PUT');
    else await llamar(recurso, datos);
    return true;
}

export async function configurarArr({ pc, nombre, base, env, guardar, revisar, pendiente }) {
    const k = nombre.toUpperCase();
    const prowlarr = nombre === 'Prowlarr';
    const pedir = api(pc, base, env[k + '_API_KEY']);
    const llamar = (ruta, ...args) => pedir((prowlarr ? '/api/v1/' : '/api/v3/') + ruta, ...args);
    let localListo = true;
    try {
        const host = await llamar('config/host');
        if (host.bindAddress !== '127.0.0.1') {
            localListo = false;
            if (!revisar) {
                await llamar('config/host/' + host.id, { ...host, bindAddress: '127.0.0.1' }, 'PUT');
                pendiente('Reinicia ' + nombre + ' para aplicar la dirección local y vuelve a revisar.');
            }
        }
    } catch {
        localListo = false;
        pendiente(nombre + ' → Ajustes → General → Dirección de escucha. Pon 127.0.0.1, guarda y reinicia el servicio.');
    }
    if (prowlarr) {
        let completo = true;
        for (const app of ['Sonarr', 'Radarr']) {
            const prefijo = app.toUpperCase();
            try {
                const apiKey = env[prefijo + '_API_KEY'];
                if (!apiKey) throw Error();
                const listo = await integrar(llamar, 'applications', app, app, {
                    prowlarrUrl: local(base), baseUrl: local(env[prefijo + '_URL']), apiKey,
                }, { syncLevel: 'fullSync' }, revisar);
                if (!listo) completo = false;
            } catch {
                completo = false;
                pendiente('Comprueba la clave y el acceso local de ' + app + ' y repite con --solo=prowlarr.');
            }
        }
        return completo && localListo;
    }

    const config = await llamar('config/downloadclient');
    if (config.enableCompletedDownloadHandling !== false) {
        if (!revisar && Number.isSafeInteger(config.id)) {
            await llamar('config/downloadclient/' + config.id, { ...config, enableCompletedDownloadHandling: false }, 'PUT');
        }
        if (revisar || (await llamar('config/downloadclient')).enableCompletedDownloadHandling !== false) {
            pendiente('Desactiva la importación automática de descargas en ' + nombre + ' antes de descargar.');
            return false;
        }
    }
    const ruta = env[k + '_ROOT_FOLDER'];
    if (!ruta) return false;
    const raices = await llamar('rootfolder');
    if (!raices.some(x => normal(x.path) === normal(ruta))) {
        if (revisar) return false;
        await llamar('rootfolder', { path: ruta });
    }
    const perfiles = await llamar('qualityprofile');
    const perfil = perfiles.find(x => x.name === 'HD-1080p') || perfiles[0];
    if (!Number.isSafeInteger(perfil?.id)) throw Error();
    if (!revisar) await guardar({ [k + '_QUALITY_PROFILE']: perfil.id });
    if (!env.QBITTORRENT_USER || !env.QBITTORRENT_PASSWORD) {
        pendiente('Configura qBittorrent y repite la conexión de ' + nombre + '.');
        return false;
    }
    const series = nombre === 'Sonarr';
    const conectado = await integrar(llamar, 'downloadclient', 'QBittorrent', 'qBittorrent', {
        host: '127.0.0.1', port: 8080, initialState: 2, useSsl: false, username: env.QBITTORRENT_USER,
        password: env.QBITTORRENT_PASSWORD, [series ? 'tvCategory' : 'movieCategory']: series ? 'series' : 'peliculas',
    }, { enable: true }, revisar);
    return conectado && localListo && Number(env[k + '_QUALITY_PROFILE']) === perfil.id;
}
