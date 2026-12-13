import { randomBytes, pbkdf2Sync } from 'node:crypto';
import { copyFile, mkdir, constants } from 'node:fs/promises';
import { dirname } from 'node:path';
import { leer, atomico } from './archivos.mjs';

import { excludedPatterns, retiredPatterns } from '../../server/media-policy.mjs';

function hash(password, anterior = '') {
    const sal = anterior.match(/@ByteArray\(([A-Za-z0-9+/=]+):/)?.[1] || randomBytes(16).toString('base64');
    const firma = pbkdf2Sync(password, Buffer.from(sal, 'base64'), 100000, 64, 'sha512');
    return '"@ByteArray(' + sal + ':' + firma.toString('base64') + ')"';
}

export function editarIni(texto, env) {
    const salto = texto.includes('\r\n') ? '\r\n' : '\n';
    const lineas = texto ? texto.split(/\r?\n/) : [];
    function seccion(nombre, opciones) {
        let inicio = lineas.findIndex(l => l.trim() === '[' + nombre + ']');
        if (inicio < 0) inicio = lineas.push('[' + nombre + ']') - 1;
        let i = inicio + 1;
        for (; i < lineas.length && !lineas[i].startsWith('['); i++) {
            const pos = lineas[i].indexOf('=');
            if (pos < 0) continue;
            const k = lineas[i].slice(0, pos).trim();
            if (!Object.hasOwn(opciones, k)) continue;
            const v = opciones[k];
            lineas[i] = k + '=' + (typeof v === 'function' ? v(lineas[i].slice(pos + 1)) : v);
            delete opciones[k];
        }
        lineas.splice(i, 0, ...Object.entries(opciones).map(([k, v]) => k + '=' + (typeof v === 'function' ? v('') : v)));
    }
    seccion('Preferences', {
        'WebUI\\Enabled': true, 'WebUI\\Address': '127.0.0.1', 'WebUI\\Port': 8080,
        'WebUI\\HTTPS\\Enabled': false, 'WebUI\\LocalHostAuth': true,
        'WebUI\\AuthSubnetWhitelistEnabled': false, 'WebUI\\UseUPnP': false,
        'WebUI\\Username': env.QBITTORRENT_USER,
        'WebUI\\Password_PBKDF2': previo => hash(env.QBITTORRENT_PASSWORD, previo),
    });
    const destino = env.MEDIA_DOWNLOADS.replaceAll('\\', '/');
    seccion('BitTorrent', {
        'Session\\DefaultSavePath': /[;,]/.test(destino) ? '"' + destino + '"' : destino,
        ExcludedFileNamesEnabled: true,
        'Session\\ExcludedFileNames': previo => [...new Set([
            ...previo.split(/,\s*/).filter(x => x && x !== '@Invalid()' && !retiredPatterns.includes(x)), ...excludedPatterns,
        ])].join(', '),
    });
    return lineas.join(salto);
}

export async function prepararCliente(pc, env, guardar) {
    const credenciales = {
        QBITTORRENT_USER: env.QBITTORRENT_USER || 'casita',
        QBITTORRENT_PASSWORD: env.QBITTORRENT_PASSWORD || randomBytes(32).toString('base64url'),
    };
    const editar = texto => editarIni(texto, { ...env, ...credenciales });
    let texto = await leer(pc.ini);
    if (await pc.abierto()) {
        if (editar(texto) === texto) return;
        pc.log('Cierra qBittorrent desde su icono junto al reloj con la opción Salir. Esperando hasta dos minutos…');
        const fin = pc.ahora() + 120000;
        while (await pc.abierto()) {
            if (pc.ahora() >= fin) throw Error();
            await pc.pausa(2000);
        }
        texto = await leer(pc.ini);
    }
    const nuevo = editar(texto);
    if (nuevo !== texto) {
        await mkdir(dirname(pc.ini), { recursive: true });
        try { await copyFile(pc.ini, pc.ini + '.bak', constants.COPYFILE_EXCL); }
        catch (e) { if (!['EEXIST', 'ENOENT'].includes(e.code)) throw e; }
        await guardar(credenciales);
        await atomico(pc.ini, nuevo);
    }
    await pc.abrirCliente();
}
