import { pathToFileURL } from 'node:url';
import { windows } from './windows.mjs';
import { secretos, carpetas, clave } from './archivos.mjs';
import { createMediaServices } from '../../server/media-services.mjs';
import { esperar, responde } from './http.mjs';
import { prepararCliente } from './qbittorrent.mjs';
import { configurarArr } from './arr.mjs';
import { configurarBazarr } from './bazarr.mjs';
import { configurarJellyfin } from './jellyfin.mjs';

const servicios = [
    ['qBittorrent', 8080, 'qBittorrent.qBittorrent', 'https://www.qbittorrent.org/download'],
    ['Sonarr', 8989, 'TeamSonarr.Sonarr', 'https://sonarr.tv/#downloads'],
    ['Radarr', 7878, 'TeamRadarr.Radarr', 'https://radarr.video/#downloads'],
    ['Prowlarr', 9696, 'TeamProwlarr.Prowlarr', 'https://prowlarr.com/#downloads'],
    ['Bazarr', 6767, 'Morpheus.Bazarr', 'https://wiki.bazarr.media/Getting-Started/Installation/Windows/installer/'],
    ['Jellyfin', 8096, 'Jellyfin.Server', 'https://jellyfin.org/downloads/server'],
];

const tieneClave = (env, k) => Boolean(k === 'QBITTORRENT'
    ? env.QBITTORRENT_USER && env.QBITTORRENT_PASSWORD : env[k + '_API_KEY']);

async function servicio([nombre, puerto, id, enlace], estado, contexto) {
    const { pc, env, guardar, revisar, simular, pendiente } = contexto;
    const k = nombre.toUpperCase();
    const base = 'http://127.0.0.1:' + puerto;
    const cliente = nombre === 'qBittorrent';
    const repetir = 'Vuelve a ejecutar npm run entretenimiento -- --solo=' + nombre.toLowerCase() + '.';
    estado.responde = await responde(pc, base);
    estado.instalado = estado.responde || await pc.instalado(nombre) || await pc.winget('list', id);
    if (simular) {
        const paso = cliente ? 'respaldaría los ajustes, configuraría descargas, exclusiones y acceso local'
            : nombre === 'Jellyfin' ? 'comprobaría el asistente y la clave'
            : nombre === 'Bazarr' ? 'conectaría Sonarr y Radarr y configuraría los subtítulos'
            : nombre === 'Prowlarr' ? 'sincronizaría Sonarr y Radarr sin añadir indexadores'
            : 'configuraría la carpeta, la calidad y qBittorrent';
        pc.log(nombre + (estado.instalado ? ' ya está instalado. ' : ' · comprobaría e instalaría ' + id + '. ') + 'Luego ' + paso + '.');
        return;
    }
    if (!revisar) {
        if (!estado.instalado) {
            if (!await pc.winget('show', id) || !await pc.winget('install', id)) {
                const manual = nombre === 'Bazarr'
                    ? 'Pulsa «Bazarr installer», extrae el ZIP, ejecuta el instalador como administrador y deja el servicio iniciado.'
                    : 'Descarga el instalador de Windows, ejecútalo y abre ' + nombre + '.';
                pendiente('No se pudo instalar ' + nombre + ' con winget. Abre ' + enlace + ' ' + manual + ' ' + repetir);
                return;
            }
            estado.instalado = true;
        }
        await guardar({ [k + '_URL']: base });
        if (cliente) {
            try { await prepararCliente(pc, env, guardar); }
            catch {
                pendiente('No se pudo preparar qBittorrent. Ciérralo, comprueba los permisos de su carpeta y la instalación de Windows. ' + repetir);
                return;
            }
            estado.responde = false;
        } else if (!estado.responde) await pc.iniciar(nombre);
        if (!estado.responde) estado.responde = await esperar(pc, nombre, base);
        if (!cliente && nombre !== 'Jellyfin') {
            const valor = await clave(pc.programData, nombre).catch(() => null);
            if (valor) await guardar({ [k + '_API_KEY']: valor });
            else pc.log(nombre + ' · no se pudo leer la clave local. Se conservará cualquier clave guardada.');
        }
    }
    if (!estado.responde) {
        pendiente(nombre + ' no responde. Ábrelo y comprueba el puerto ' + puerto + '. ' + repetir);
        return;
    }
    if (revisar && env[k + '_URL'] !== base) {
        pendiente(nombre + ' necesita guardar la dirección local. ' + repetir);
        return;
    }
    if (nombre !== 'Jellyfin' && !tieneClave(env, k)) {
        pendiente(nombre + ' necesita credenciales. Revisa los permisos o usa npm run secreto. ' + repetir);
        return;
    }
    const datos = { ...contexto, base, nombre };
    if (cliente) {
        // En revisión no se crea una sesión ni se modifica el estado de qBittorrent.
        if (revisar) { estado.conectado = null; return; }
        const { qbittorrent } = createMediaServices({ env, fetchImpl: pc.fetch });
        await qbittorrent.protectDownloads();
        estado.conectado = true;
    } else if (nombre === 'Jellyfin') estado.conectado = await configurarJellyfin(datos);
    else if (nombre === 'Bazarr') estado.conectado = await configurarBazarr(datos);
    else estado.conectado = await configurarArr(datos);
}

export async function instalar(args, pc) {
    if (args.length === 1 && args[0] === '--proteger-descargas') {
        const { env } = await secretos(pc);
        if (env.QBITTORRENT_URL !== 'http://127.0.0.1:8080') {
            pc.log('Configura primero la conexión local con qBittorrent.');
            return false;
        }
        const { qbittorrent } = createMediaServices({ env, fetchImpl: pc.fetch });
        const count = await qbittorrent.protectDownloads();
        pc.log('qBittorrent confirmó ' + count + ' exclusiones, inicio detenido y ejecución de programas desactivada al agregar y completar.');
        return true;
    }
    const revisar = args.includes('--revisar');
    const simular = args.includes('--simular');
    const solo = args.find(x => x.startsWith('--solo='))?.slice(7).toLowerCase();
    const lista = servicios.filter(([nombre]) => solo === undefined || nombre.toLowerCase() === solo);
    if (!lista.length || args.some(x => !['--revisar', '--simular'].includes(x) && !x.startsWith('--solo='))
        || args.filter(x => x.startsWith('--solo=')).length > 1) {
        pc.log('Usa --revisar, --simular o --solo= con uno de estos nombres: ' + servicios.map(x => x[0]).join(', '));
        return false;
    }
    const { env, guardar } = await secretos(pc);
    const faltantes = new Set();
    const pendiente = texto => faltantes.add(texto);
    if (simular) pc.log('Simulación. No se cambiará nada.');
    if (!revisar && (!solo || ['sonarr', 'radarr', 'qbittorrent'].includes(solo))) {
        try {
            const rutas = await carpetas(pc, env, simular, solo);
            if (simular) pc.log('Propondría y crearía las carpetas necesarias para la selección.');
            else await guardar(rutas);
        } catch (error) {
            // la causa real ayuda a resolverlo; los errores de aquí nunca llevan valores de .secrets
            const causa = error?.code === 'EPERM' || error?.code === 'EACCES' ? ' Causa: Windows no dio permiso para escribir ' + (error.path || 'un archivo') + '.'
                : error?.code ? ' Causa: ' + error.code + (error.path ? ' en ' + error.path : '') + '.' : '';
            pc.log('Comprueba que las carpetas sean rutas locales separadas y que puedas escribir en ellas y guardar la configuración privada.' + causa);
            return false;
        }
    }
    if (!revisar && !simular && (!solo || solo === 'qbittorrent')) {
        try { await pc.negarEjecucion(env.MEDIA_QUARANTINE); }
        catch { pendiente('No se pudo bloquear la ejecución en cuarentena. Repite como administrador.'); }
        for (const [id, nombre] of [
            ['5beb7efe-fd9a-4556-801d-275e5ffc04cc', 'scripts ofuscados'],
            ['01443614-cd74-433a-b99e-2ecdc07bfc25', 'ejecutables de baja prevalencia'],
        ]) {
            try { await pc.bloquearASR(id); }
            catch { pendiente('Regla ASR de ' + nombre + ' no disponible o sin permisos. Revisa Defender como administrador.'); }
        }
    }
    const filas = [];
    for (const item of lista) {
        const nombre = item[0];
        const estado = { nombre, instalado: false, responde: false, conectado: simular ? null : false };
        if (!simular) pc.log('Comprobando ' + nombre + '…');
        try { await servicio(item, estado, { pc, env, guardar, revisar, simular, pendiente }); }
        catch (error) {
            // el detalle ayuda a resolverlo; se quitan claves por si una URL o respuesta las trajera
            const detalle = String(error?.message || error?.code || '').replace(/(apikey|api_key|token|password|pass)[=:]\s*[^\s&]+/gi, '$1=…').slice(0, 160);
            pendiente('No se pudo completar ' + nombre + '.' + (detalle ? ' Detalle: ' + detalle + '.' : '') + ' Repite con --solo=' + nombre.toLowerCase() + '.');
        }
        // Jellyfin debe verse en la red de la casa: la TV lo reproduce desde ahí
        if (estado.responde && !simular && nombre !== 'Jellyfin') {
            const privado = await pc.soloLocal(item[1]).catch(() => null);
            if (!privado) {
                estado.conectado = false;
                pendiente(nombre + (privado === false ? ' escucha fuera de esta PC.' : ' no pudo verificar su acceso privado.')
                    + ' Limita la escucha a 127.0.0.1, reinicia el servicio y ejecuta --revisar antes de usarlo.');
            }
        }
        estado.clave = tieneClave(env, nombre.toUpperCase());
        if (estado.clave && !simular) pc.log(nombre + ' · clave guardada ✓');
        filas.push(estado);
    }
    const marca = valor => valor === null ? 'Sin probar' : valor ? 'Sí' : 'No';
    pc.log('\nServicio       Instalado   Responde   Clave guardada   Conectado');
    for (const f of filas) pc.log(f.nombre.padEnd(15) + marca(f.instalado).padEnd(12)
        + marca(f.responde).padEnd(11) + marca(f.clave).padEnd(17) + marca(f.conectado));
    pc.log('\nLo que te falta a ti');
    if (!solo || solo === 'prowlarr') pendiente('En Prowlarr → Indexadores → +, elige tus fuentes autorizadas.');
    if (!solo || solo === 'jellyfin') pendiente('Si Jellyfin muestra el asistente inicial, termínalo y repite con --solo=jellyfin.');
    for (const paso of faltantes) pc.log('• ' + paso);
    if (!faltantes.size) pc.log('Sin pasos manuales adicionales.');
    if (!revisar && !simular) pc.log('Claude reiniciará Casita Hub para aplicar los cambios.');
    return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    let pc;
    try {
        pc = windows();
        if (!await instalar(process.argv.slice(2), pc)) process.exitCode = 1;
    } catch {
        console.log('No se pudo completar la preparación. Comprueba los permisos y ejecuta el comando desde una terminal de Windows.');
        process.exitCode = 1;
    } finally { pc?.cerrar(); }
}
