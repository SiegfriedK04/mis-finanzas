import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, readdir, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseEnv } from 'node:util';
import { instalar } from '../scripts/entretenimiento/instalar.mjs';
import { api, local } from '../scripts/entretenimiento/http.mjs';

const leer = ruta => readFile(ruta, 'utf8');
const ini = '[Preferences]\nOtro=1\nWebUI\\Address=*\n[BitTorrent]\nSession\\ExcludedFileNames=*.otro\n';
async function equipo(t) {
    const dir = await mkdtemp(join(tmpdir(), 'casita-instalador-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    let tiempo = 0, abierto = false;
    const salida = [], acciones = [], peticiones = [], paquetes = [];
    const pc = {
        archivo: join(dir, '.secrets'), ini: join(dir, 'qBittorrent.ini'), programData: dir,
        salida, acciones, peticiones, paquetes, log: (...x) => salida.push(x.join(' ')),
        disco: () => 'D:', pregunta: () => '', crear: ruta => acciones.push(ruta),
        negarEjecucion: dir => acciones.push(['acl', dir]),
        bloquearASR: id => acciones.push(['asr', id]),
        preferencias: { add_stopped_enabled: false, excluded_file_names_enabled: false, excluded_file_names: '*.otro\n*.exe',
            autorun_enabled: true, autorun_on_torrent_added_enabled: true },
        proteger: () => acciones.push('permisos'), ahora: () => tiempo, pausa: ms => { tiempo += ms; },
        instalado: () => false, iniciar: nombre => acciones.push(nombre), soloLocal: async () => true,
        winget: (accion, id) => { paquetes.push([accion, id]); return accion === 'list'; },
        abierto: () => abierto, abrirCliente: () => { abierto = true; acciones.push('abrir'); },
        abrirJellyfin: () => acciones.push('navegador'), oculta: () => 'privada-jelly',
    };
    await writeFile(pc.archivo, "# prueba\r\nOTRA='dato-ficticio'\r\n");
    await writeFile(pc.ini, ini);
    for (const nombre of ['Sonarr', 'Radarr', 'Prowlarr', 'Bazarr']) {
        await mkdir(join(dir, nombre));
        if (nombre === 'Bazarr') await writeFile(join(dir, nombre, 'config.yaml'), 'auth:\n  apikey: privada-Bazarr\nsonarr:\n  apikey: equivocada');
        else await writeFile(join(dir, nombre, 'config.xml'), '<Config><ApiKey>privada-' + nombre + '</ApiKey></Config>');
    }
    const colecciones = new Map();
    const ajustes = { general: { ip: '127.0.0.1' }, sonarr: {}, radarr: {} };
    pc.perfiles = [{ name: 'Italiano', profileId: 4 }];
    pc.idiomas = ['it'];
    pc.fetch = async (url, opciones) => {
        const { port, pathname } = new URL(url);
        const ruta = pathname.replace(/^\/api\/v[13]\//, '');
        const datos = typeof opciones.body === 'string' ? JSON.parse(opciones.body) : opciones.body;
        peticiones.push({ port, ruta, datos, opciones });
        if (ruta === '/') {
            if (port === '8080' && !abierto) throw Error();
            return new Response('');
        }
        assert.equal(opciones.redirect, 'error');
        if (ruta === '/api/v2/auth/login') return new Response('Ok.', { headers: { 'set-cookie': 'SID=simulada' } });
        if (ruta.startsWith('/api/v2/app/')) {
            assert.equal(opciones.headers.Cookie, 'SID=simulada');
            if (datos) Object.assign(pc.preferencias, JSON.parse(datos.get('json')));
            return Response.json(pc.preferencias);
        }
        if (ruta.startsWith('config/downloadclient')) {
            if (datos) colecciones.set(port, datos);
            return Response.json(colecciones.get(port) || { id: 1, enableCompletedDownloadHandling: true, otro: 3 });
        }
        if (ruta === '/System/Info/Public') return Response.json({ StartupWizardCompleted: Boolean(pc.listo) });
        if (ruta === '/System/Info') return Response.json({ Version: '10' });
        if (ruta === '/System/Configuration/network') return Response.json({ LocalNetworkAddresses: ['127.0.0.1'] });
        if (ruta === 'config/host') return Response.json({ id: 1, bindAddress: '127.0.0.1' });
        if (ruta === 'qualityprofile') return Response.json([{ id: 2 }, ...(port === '8989' ? [{ name: 'HD-1080p', id: 5 }] : [])]);
        if (ruta.endsWith('/schema')) return Response.json(['QBittorrent', 'Sonarr', 'Radarr'].map(implementation => ({ implementation, fields: [] })));
        if (ruta === '/api/system/languages') return Response.json(pc.idiomas.map(code2 => ({ code2, enabled: true })));
        if (ruta === '/api/system/languages/profiles') return Response.json(pc.perfiles);
        if (ruta === '/api/system/settings') {
            if (datos) {
                pc.perfiles = JSON.parse(datos.get('languages-profiles'));
                pc.idiomas = datos.getAll('languages-enabled');
                for (const [k, v] of datos) {
                    const [, grupo, campo] = k.split('-');
                    if (k.startsWith('settings-')) ajustes[grupo][campo] = v;
                }
            }
            return Response.json(ajustes);
        }
        if (!['rootfolder', 'downloadclient', 'applications'].includes(ruta)) throw Error('Respuesta privada');
        const lista = colecciones.get(port + ruta) || [];
        if (datos) lista.push({ ...datos, id: lista.length + 1 });
        colecciones.set(port + ruta, lista);
        return Response.json(lista);
    };
    return pc;
}

test('detecta qBittorrent instalado, espera el cierre, conserva copia y aplica exclusiones y acceso local', async t => {
    const pc = await equipo(t);
    let intentos = 0;
    pc.abierto = () => ++intentos < 3;
    await instalar(['--solo=qbittorrent'], pc);
    assert.deepEqual(pc.paquetes, [['list', 'qBittorrent.qBittorrent']]);
    assert.equal(await leer(pc.ini + '.bak'), ini);
    const actual = await leer(pc.ini);
    for (const valor of ['Otro=1', 'WebUI\\Enabled=true', 'WebUI\\Address=127.0.0.1', 'WebUI\\Port=8080',
        'ExcludedFileNamesEnabled=true', 'Session\\DefaultSavePath=D:/Casita/Descargas', 'Password_PBKDF2="@ByteArray(',
        ...'otro exe scr bat cmd ps1 vbs js msi lnk zip rar 7z com pif jse wsf hta reg dll jar iso'.split(' ').map(x => '*.' + x)]) {
        assert.ok(actual.includes(valor), valor);
    }
    const env = parseEnv(await leer(pc.archivo));
    assert.ok(env.QBITTORRENT_PASSWORD.length >= 40);
    assert.ok(!actual.includes(env.QBITTORRENT_PASSWORD));
    assert.ok(!pc.salida.join('').includes(env.QBITTORRENT_PASSWORD));
    assert.equal(pc.preferencias.add_stopped_enabled, true);
    assert.equal(pc.acciones.filter(a => a[0] === 'asr').length, 2);
    assert.ok(pc.acciones.some(a => a[0] === 'acl' && a[1] === env.MEDIA_QUARANTINE));
    assert.equal(pc.ahora(), 2000);
    assert.ok(pc.acciones.includes('abrir'));
});

test('protege qBittorrent abierto sin reinstalar, sobrescribir reglas ni repetir cambios', async t => {
    const pc = await equipo(t);
    await instalar(['--solo=qbittorrent'], pc);
    pc.preferencias.excluded_file_names = '*.otro\n*.exe\n*.one.*\n*.run.*';
    pc.preferencias.autorun_enabled = true;
    pc.preferencias.autorun_on_torrent_added_enabled = true;
    pc.preferencias.excluded_file_names_enabled = false;
    pc.acciones.length = pc.peticiones.length = pc.paquetes.length = 0;
    const original = await leer(pc.ini);
    for (let round = 0; round < 2; round++) assert.equal(await instalar(['--proteger-descargas'], pc), true);
    assert.equal(pc.peticiones.filter(item => item.ruta.endsWith('/setPreferences')).length, 1);
    assert.equal(pc.paquetes.length + pc.acciones.length, 0);
    assert.equal(await leer(pc.ini), original);
    const prefs = pc.preferencias;
    assert.equal(prefs.excluded_file_names_enabled, true);
    assert.equal(prefs.autorun_enabled, false);
    assert.equal(prefs.autorun_on_torrent_added_enabled, false);
    const patterns = prefs.excluded_file_names.split('\n');
    assert.equal(patterns.length, new Set(patterns).size);
    for (const retired of ['*.one.*', '*.run.*', '*.exe.*']) assert.ok(!patterns.includes(retired), retired);
    for (const pattern of ['*.otro', '*.exe', '*.vhdx', '*.lnk', '*.url', '*.js', '*.zip', '*.msix', '*.scr']) {
        assert.ok(patterns.includes(pattern), pattern);
        assert.ok(original.split(/,\s*|\r?\n/).includes(pattern) || pattern === '*.otro');
    }
});

test('conecta los seis servicios, conserva secretos, perfiles e idiomas y no duplica cambios', async t => {
    const pc = await equipo(t);
    pc.listo = true;
    await instalar([], pc);
    const texto = await leer(pc.archivo);
    assert.ok(texto.startsWith("# prueba\r\nOTRA='dato-ficticio'\r\n"));
    const env = parseEnv(texto);
    assert.equal(env.SONARR_API_KEY, 'privada-Sonarr');
    assert.equal(env.BAZARR_API_KEY, 'privada-Bazarr');
    assert.equal(env.JELLYFIN_API_KEY, 'privada-jelly');
    assert.equal(env.SONARR_QUALITY_PROFILE, '5');
    assert.equal(env.RADARR_QUALITY_PROFILE, '2');
    assert.equal(env.MEDIA_LIBRARY, 'D:\\Casita\\Biblioteca');
    assert.equal(pc.perfiles[0].name, 'Italiano');
    assert.deepEqual(pc.perfiles[1].items.map(x => x.language), ['es', 'en']);
    assert.deepEqual(pc.idiomas, ['it', 'es', 'en']);
    const cambios = pc.peticiones.filter(x => x.datos);
    assert.deepEqual(cambios.filter(x => x.ruta === 'applications').map(x => x.datos.syncLevel), ['fullSync', 'fullSync']);
    assert.ok(!pc.peticiones.some(x => /indexer/i.test(x.ruta)));
    for (const [port, carpeta, campo, categoria] of [['8989', 'Series', 'tvCategory', 'series'], ['7878', 'Películas', 'movieCategory', 'peliculas']]) {
        const envio = ruta => cambios.find(x => x.port === port && x.ruta === ruta).datos;
        assert.equal(env[port === '8989' ? 'SONARR_ROOT_FOLDER' : 'RADARR_ROOT_FOLDER'], envio('rootfolder').path);
        assert.equal(envio('rootfolder').path, 'D:\\Casita\\Biblioteca\\' + carpeta);
        const campos = Object.fromEntries(envio('downloadclient').fields.map(x => [x.name, x.value]));
        assert.equal(campos.initialState, 2);
        assert.deepEqual(envio('config/downloadclient/1'), { id: 1, enableCompletedDownloadHandling: false, otro: 3 });
        assert.equal(campos.host, '127.0.0.1');
        assert.equal(campos.port, 8080);
        assert.equal(campos[campo], categoria);
        assert.equal(campos.password, env.QBITTORRENT_PASSWORD);
    }
    pc.peticiones.length = 0;
    pc.acciones.length = 0;
    await instalar([], pc);
    assert.equal(await leer(pc.archivo), texto);
    assert.ok(!pc.acciones.includes('abrir') && !pc.acciones.includes('permisos'));
    assert.deepEqual(pc.peticiones.filter(x => x.datos).map(x => x.ruta), ['/api/v2/auth/login']);
    assert.doesNotMatch(pc.salida.join('\n'), /privada-|dato-ficticio|equivocada|Error:| at /);
    assert.ok(!pc.salida.join('').includes(env.QBITTORRENT_PASSWORD));
    assert.equal(pc.salida.filter(x => /Sí\s+Sí\s+Sí\s+Sí/.test(x)).length, 12);
});

test('simular y revisar no escriben, instalan, abren ni envían formularios', async t => {
    const pc = await equipo(t);
    const antes = await readdir(pc.programData);
    for (const modo of ['--simular', '--revisar']) await instalar([modo], pc);
    assert.deepEqual(await readdir(pc.programData), antes);
    assert.deepEqual(pc.acciones, []);
    assert.equal(await leer(pc.ini), ini);
    assert.equal(await leer(pc.archivo), "# prueba\r\nOTRA='dato-ficticio'\r\n");
    assert.ok(pc.paquetes.every(([accion]) => accion === 'list'));
    assert.ok(!pc.peticiones.some(x => x.datos));
});

test('rechaza direcciones externas, credenciales y cambios de origen antes de enviar claves', async () => {
    for (const url of ['https://ejemplo.org', 'http://127.0.0.1.ejemplo.org:80', 'http://usuario@127.0.0.1:8080', 'http://192.168.1.1:80']) {
        assert.throws(() => local(url));
    }
    let llamadas = 0;
    const pedir = api({ fetch: () => llamadas++ }, 'http://127.0.0.1:8989', 'privada');
    await assert.rejects(pedir('//ejemplo.org'));
    assert.equal(llamadas, 0);
});

test('winget confirma antes de instalar, explica Bazarr y continúa hasta el asistente de Jellyfin', async t => {
    const pc = await equipo(t);
    const fetch = pc.fetch;
    pc.fetch = (url, o) => {
        if (['6767', '8096'].includes(new URL(url).port) && !pc.acciones.includes('Jellyfin')) throw Error();
        return fetch(url, o);
    };
    pc.winget = (accion, id) => {
        pc.paquetes.push([accion, id]);
        return accion !== 'list' && !id.includes('Bazarr');
    };
    await instalar([], pc);
    assert.deepEqual(pc.paquetes.filter(x => x[1] === 'Jellyfin.Server').map(x => x[0]), ['list', 'show', 'install']);
    assert.ok(!pc.paquetes.some(([a, id]) => a === 'install' && id.includes('Bazarr')));
    assert.match(pc.salida.join(''), /wiki.bazarr.media/);
    assert.ok(pc.acciones.includes('navegador'));
});

test('espera dos minutos como máximo y oculta errores con información privada', async t => {
    const pc = await equipo(t);
    pc.fetch = () => { throw Error('privada-Sonarr'); };
    await instalar(['--solo=sonarr'], pc);
    assert.equal(pc.ahora(), 120000);
    assert.match(pc.salida.join(''), /no responde/);
    assert.doesNotMatch(pc.salida.join(''), /privada-|Error:/);
});

test('solo Sonarr aísla los cambios y advierte si el puerto sigue expuesto', async t => {
    const pc = await equipo(t);
    pc.soloLocal = async () => false;
    pc.pregunta = () => 'E:\\Vídeos\\Series';
    await instalar(['--solo=Sonarr'], pc);
    const env = parseEnv(await leer(pc.archivo));
    assert.equal(env.SONARR_ROOT_FOLDER, 'E:\\Vídeos\\Series');
    assert.equal(env.RADARR_ROOT_FOLDER, undefined);
    assert.equal(env.MEDIA_DOWNLOADS, undefined);
    assert.ok(pc.peticiones.every(p => p.port === '8989'));
    assert.match(pc.salida.join(''), /escucha fuera de esta PC/);
});

test('una clave ausente no interrumpe los demás servicios ni se confunde con otra clave de Bazarr', async t => {
    const pc = await equipo(t);
    await writeFile(join(pc.programData, 'Bazarr', 'config.yaml'), 'sonarr:\n  apikey: equivocada\n');
    await instalar([], pc);
    const env = parseEnv(await leer(pc.archivo));
    assert.equal(env.BAZARR_API_KEY, undefined);
    assert.match(pc.salida.join(''), /Bazarr · no se pudo leer/);
    assert.ok(pc.acciones.includes('navegador'));
});

test('si .secrets no se puede reemplazar (permisos de npm run secreto), se escribe encima y queda completo', async t => {
    const { mkdtemp, writeFile: escribirArchivo, readFile: leerArchivo, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { atomico } = await import('../scripts/entretenimiento/archivos.mjs');
    const dir = await mkdtemp(join(tmpdir(), 'casita-secretos-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const archivo = join(dir, '.secrets');
    await escribirArchivo(archivo, "A='1'\n");
    const negado = async () => { const e = new Error('EPERM'); e.code = 'EPERM'; throw e; };
    await atomico(archivo, "A='1'\nB='2'\n", null, { renombrar: negado });
    assert.equal(await leerArchivo(archivo, 'utf8'), "A='1'\nB='2'\n");
    assert.deepEqual((await (await import('node:fs/promises')).readdir(dir)), ['.secrets']);   // sin temporales sueltos
});

test('qBittorrent 5.1 o más nuevo responde 204 sin texto al entrar, y eso cuenta como conectado', async () => {
    const { api } = await import('../scripts/entretenimiento/http.mjs');
    const pc = { fetch: async () => new Response(null, { status: 204 }) };
    const login = await api(pc, 'http://127.0.0.1:8080', 'http://127.0.0.1:8080/', 'Referer')('/api/v2/auth/login', new URLSearchParams({ username: 'u', password: 'p' }));
    assert.ok(['Ok.', ''].includes(login.trim()));
});

test('activa la pausa antigua y continúa si Windows no admite ASR o ACL', async t => {
    const pc = await equipo(t);
    pc.preferencias = { start_paused_enabled: false };
    pc.bloquearASR = pc.negarEjecucion = async () => { throw Error(); };
    await instalar(['--solo=qbittorrent'], pc);
    assert.equal(pc.preferencias.start_paused_enabled, true);
    assert.match(pc.salida.join(''), /Regla ASR/);
    assert.match(pc.salida.join(''), /ejecución en cuarentena/);
});
