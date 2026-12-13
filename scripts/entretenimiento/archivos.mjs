import { readFile, writeFile, rename, unlink, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';
import { win32 as ruta, join } from 'node:path';

export async function leer(archivo) {
    try { return await readFile(archivo, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
}

export async function atomico(archivo, texto, proteger, { renombrar = rename, escribir = writeFile } = {}) {
    const tmp = archivo + '.' + randomUUID() + '.tmp';
    await writeFile(tmp, '', { flag: 'wx', mode: 0o600 });
    try {
        if (proteger) await proteger(tmp);
        await writeFile(tmp, texto);
        try { await renombrar(tmp, archivo); }
        catch (error) {
            // npm run secreto deja .secrets solo con lectura y escritura para el usuario, sin permiso de borrar ni
            // reemplazar: entonces se escribe encima, conservando esos permisos, y se comprueba que quedó igual.
            if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
            await escribir(archivo, texto);
            if (await readFile(archivo, 'utf8') !== texto) throw Error('No se pudo escribir .secrets completo.');
        }
    } finally { await unlink(tmp).catch(() => {}); }
}

export async function secretos({ archivo, proteger }) {
    let original = await leer(archivo);
    const env = parseEnv(original);
    async function guardar(cambios) {
        const pendientes = new Map();
        for (const [nombre, valor] of Object.entries(cambios)) {
            const cadena = String(valor);
            if (env[nombre] === cadena) continue;
            const comilla = cadena.includes("'") ? '"' : "'";
            if (!cadena || /[\r\n\0]/.test(cadena) || cadena.includes(comilla)) throw Error();
            pendientes.set(nombre, nombre + '=' + comilla + cadena + comilla);
        }
        if (!pendientes.size) return;
        const fin = original.includes('\r\n') ? '\r\n' : '\n';
        let texto = original.replace(/^([ \t]*(?:export[ \t]+)?(\w+)[ \t]*=.*)(\r?\n|$)/gm,
            (linea, contenido, nombre, salto) => {
                if (!pendientes.has(nombre)) return linea;
                const nueva = pendientes.get(nombre);
                pendientes.set(nombre, null);
                return nueva ? nueva + salto : '';
            });
        for (const linea of pendientes.values()) {
            if (linea) texto += (texto && !texto.endsWith('\n') ? fin : '') + linea + fin;
        }
        const resultado = parseEnv(texto);
        const esperado = { ...env, ...cambios };
        if (Object.keys(esperado).some(k => resultado[k] !== String(esperado[k]))) throw Error();
        if (await leer(archivo) !== original) throw Error();
        await atomico(archivo, texto, proteger);
        original = texto;
        Object.assign(env, resultado);
    }
    return { env, guardar };
}

export async function clave(programData, nombre) {
    const dir = join(programData, nombre);
    if (nombre !== 'Bazarr') {
        return (await leer(join(dir, 'config.xml'))).match(/<ApiKey>\s*([^<\s]+)\s*<\/ApiKey>/i)?.[1];
    }
    // el instalador oficial de Bazarr usa C:\Bazarr y guarda la configuración en data\config
    let yaml = '';
    for (const raiz of [dir, join(process.env.SystemDrive || 'C:', '\\', 'Bazarr')])
        for (const sub of [['data', 'config'], ['config'], []]) yaml ||= await leer(join(raiz, ...sub, 'config.yaml'));
    const auth = yaml.match(/^auth:[ \t]*\r?\n((?:[ \t]+.*(?:\r?\n|$))*)/m)?.[1];
    return (auth ?? yaml.replace(/^[ \t]+.*$/gm, '')).match(/^[ \t]*apikey:[ \t]*['"]?([\w-]+)['"]?[ \t]*(?:#.*)?$/im)?.[1];
}

export async function carpetas(pc, env, simular, solo) {
    const disco = await pc.disco();
    pc.log('Disco sugerido por espacio disponible o unidad del sistema si no se pudo medir: ' + disco);
    const base = ruta.join(disco + '\\', 'Casita');
    const biblioteca = env.MEDIA_LIBRARY || ruta.join(base, 'Biblioteca');
    const cambios = {};
    const elegidas = [];
    for (const [k, nombre, padre] of [
        ['SONARR_ROOT_FOLDER', 'Series', biblioteca], ['RADARR_ROOT_FOLDER', 'Películas', biblioteca],
        ['MEDIA_DOWNLOADS', 'Descargas', base], ['MEDIA_QUARANTINE', 'Cuarentena', base],
    ]) {
        const sugerida = env[k] || ruta.join(padre, nombre);
        const necesaria = !solo || k.startsWith(solo.toUpperCase() + '_') || (solo === 'qbittorrent' && k.startsWith('MEDIA_'));
        const entrada = simular || !necesaria || env[k] ? '' : await pc.pregunta(nombre + ' [' + sugerida + ']: ');
        const valor = ruta.normalize(entrada.trim().replace(/^"(.*)"$/, '$1') || sugerida);
        if (!/^[a-z]:\\.+/i.test(valor) || /[<>:"|?*\x00-\x1f]/.test(valor.slice(2))) throw Error();
        cambios[k] = valor;
        elegidas.push(valor.toLowerCase().replace(/\\$/, '') + '\\');
    }
    const [series, peliculas, descargas, cuarentena] = elegidas;
    const padre = ruta.dirname(series);
    cambios.MEDIA_LIBRARY = env.MEDIA_LIBRARY || (padre === ruta.dirname(peliculas) && padre.length > 3
        && ![descargas, cuarentena].some(x => x.startsWith(padre + '\\')) ? ruta.dirname(cambios.SONARR_ROOT_FOLDER) : biblioteca);
    const lib = ruta.normalize(cambios.MEDIA_LIBRARY).toLowerCase().replace(/\\$/, '') + '\\';
    const solapan = (a, b) => a.startsWith(b) || b.startsWith(a);
    if (elegidas.some((a, i) => elegidas.slice(i + 1).some(b => solapan(a, b)))
        || [descargas, cuarentena].some(a => solapan(a, lib))) throw Error();
    if (solo) {
        for (const k of Object.keys(cambios)) {
            if (solo === 'qbittorrent' ? !k.startsWith('MEDIA_') : !k.startsWith(solo.toUpperCase() + '_')) delete cambios[k];
        }
    }
    if (!simular) for (const dir of Object.values(cambios)) await (pc.crear || mkdir)(dir, { recursive: true });
    return cambios;
}
