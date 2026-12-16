// Equipos de la red local, sin depender de AdGuard: la tabla ARP de Windows (neighbors() de network.mjs) cada 5 min.
// Guarda cuándo se vio cada equipo por primera y última vez (tabla net_device) y avisa al administrador
// cuando aparece uno que nunca se había visto. Los nombres son los mismos de Hogar › Red (setting networkNames).
import { neighbors } from './network.mjs';
import { preguntarNombres } from './red-nombres.mjs';

const MAC = /^([0-9A-F]{2}-){5}[0-9A-F]{2}$/i;
const FIJOS = { '192.168.0.1': 'Router ARRIS', '192.168.0.20': 'PC · Casita Hub' };
const MIN = 60000, DIA = 1440 * MIN;
// iPhone y Android usan por defecto una dirección física «privada» (bit local en el primer byte)
const privada = mac => MAC.test(mac || '') && (parseInt(mac.slice(0, 2), 16) & 2) === 2;

export function createRedEquipos({ store, discover = neighbors, notifier = null, now = Date.now, nombrar = preguntarNombres }) {
    const { db } = store;
    let timer, pending, ultimo = null;   // ultimo: { ts, filas } del escaneo más reciente
    const nombres = () => store.getSetting('networkNames', {});
    // Nombres detectados (no puestos a mano): { key: { nombre, como, ts } }. Los manuales siempre mandan.
    const detectados = () => store.getSetting('networkDetected', {}) || {};
    const PERFILES = { owner: 'Gabriel', member: 'Stephany' };
    // Lo que Casita ya sabe sin preguntar: la TV LG por su dirección y el teléfono que cada perfil eligió para «al llegar a casa».
    function conocidos() {
        const out = {};
        for (const tv of store.getSetting('webOsDevices', []) || []) if (tv?.address && tv.name) out['ip:' + tv.address] = { nombre: tv.name, como: 'Hogar' };
        for (const [perfil, key] of Object.entries(store.getSetting('llegada:telefonos', {}) || {})) {
            const nombre = store.getSetting('profile:' + perfil, {})?.name || PERFILES[perfil];
            if (nombre) out[key] = { nombre: `Teléfono de ${nombre}`, como: 'Ajustes' };
        }
        return out;
    }
    // Pregunta por mDNS, UNA sola vez por equipo (la primera vez que aparece), a los que no tienen nombre puesto a mano.
    // No se repite aunque no conteste: Gabriel no quiere tráfico constante hacia los equipos (setting networkAsked).
    let nombrando = null;
    function detectar(filas) {
        if (nombrando) return nombrando;
        const manual = nombres();
        const preguntados = store.getSetting('networkAsked', {}) || {};
        const sinNombre = filas.filter(r => !manual[r.key] && !manual[r.ip] && !FIJOS[r.ip] && !preguntados[r.key]);
        if (!sinNombre.length) return null;
        for (const r of sinNombre) preguntados[r.key] = now();
        store.setSetting('networkAsked', preguntados);
        nombrando = Promise.resolve(nombrar(sinNombre.map(r => r.ip))).then(encontrados => {
            if (!encontrados?.size) return;
            const todos = detectados();
            for (const r of sinNombre) { const n = encontrados.get(r.ip); if (n?.nombre) todos[r.key] = { nombre: String(n.nombre).slice(0, 48), como: n.como, ts: now() }; }
            store.setSetting('networkDetected', todos);
        }).catch(() => {}).finally(() => { nombrando = null; });
        return nombrando;
    }

    async function scan() {
        pending ??= (async () => {
            const filas = (await discover()).filter(r => r?.IPAddress && r.IPAddress !== '0.0.0.0');
            const ts = now();
            const vacia = !db.prepare('SELECT 1 FROM net_device LIMIT 1').get();
            const nuevos = [];
            const get = db.prepare('SELECT key FROM net_device WHERE key = ?');
            const upsert = db.prepare(`INSERT INTO net_device (key, ip, mac, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET ip = excluded.ip, mac = excluded.mac, last_seen = excluded.last_seen`);
            for (const r of filas) {
                const mac = MAC.test(r.LinkLayerAddress || '') ? r.LinkLayerAddress.toUpperCase() : null;
                const key = mac || r.IPAddress;
                if (!get.get(key)) nuevos.push({ key, ip: r.IPAddress, mac });
                upsert.run(key, r.IPAddress, mac, ts, ts);
            }
            ultimo = { ts, filas };
            detectar(filas.map(r => ({ ip: r.IPAddress, key: MAC.test(r.LinkLayerAddress || '') ? r.LinkLayerAddress.toUpperCase() : r.IPAddress })));
            // el primer escaneo solo aprende lo que ya está en la casa
            if (!vacia && notifier) for (const n of nuevos.slice(0, 3)) {
                const quien = privada(n.mac) ? 'un teléfono o tableta (dirección privada)' : 'un equipo';
                void Promise.resolve(notifier.notify('seguridad', { profiles: ['owner'], title: 'Equipo nuevo en la red',
                    body: `Se conectó ${quien} que no se había visto: ${n.ip}. Si no es de la casa, revisa el router.`,
                    url: '/#redes', tag: 'red-nuevo-' + n.key })).catch(() => {});
            }
            return ultimo;
        })().finally(() => { pending = null; });
        return pending;
    }

    // Los vistos en los últimos 30 días; «en línea» si están en el último escaneo como alcanzables.
    function list() {
        const activos = new Map((ultimo?.filas || []).map(r => [MAC.test(r.LinkLayerAddress || '') ? r.LinkLayerAddress.toUpperCase() : r.IPAddress, !!r.active]));
        const names = nombres(), auto = { ...detectados(), ...conocidos() };
        return db.prepare('SELECT * FROM net_device WHERE last_seen >= ? ORDER BY last_seen DESC').all(now() - 30 * DIA).map(d => ({
            key: d.key, ip: d.ip, mac: d.mac,
            name: names[d.key] || names[d.ip] || FIJOS[d.ip] || auto[d.key]?.nombre || auto['ip:' + d.ip]?.nombre || null,
            // «detectado»: el nombre lo dio el propio equipo o Casita, no una persona; se puede cambiar con Renombrar
            detectado: !(names[d.key] || names[d.ip] || FIJOS[d.ip]) && !!(auto[d.key] || auto['ip:' + d.ip]),
            privada: privada(d.mac),
            presente: activos.has(d.key), activo: activos.get(d.key) === true,
            primeraVez: d.first_seen, ultimaVez: d.last_seen,
            nuevo: now() - d.first_seen < DIA,
        })).sort((a, b) => Number(b.presente) - Number(a.presente) || Number(!!b.name) - Number(!!a.name) || a.ip.localeCompare(b.ip, 'es', { numeric: true }));
    }

    function rename({ key, name }) {
        if (typeof key !== 'string' || !db.prepare('SELECT 1 FROM net_device WHERE key = ?').get(key)) throw new Error('Actualiza la lista y vuelve a intentarlo.');
        if (typeof name !== 'string' || name.length > 48 || /[\x00-\x1f]/.test(name)) throw new Error('Nombre no válido');
        const names = nombres();
        if (name.trim()) names[key] = name.trim(); else delete names[key];
        store.setSetting('networkNames', names);
        return list();
    }

    async function snapshot({ fresh = false } = {}) {
        if (fresh || !ultimo || now() - ultimo.ts > 5 * MIN) { try { await scan(); } catch { /* sin ARP: se muestra lo guardado */ } }
        return { ts: ultimo?.ts ?? null, lanAvailable: !!ultimo, equipos: list() };
    }

    function start() {
        if (timer) return;
        void scan().catch(() => {});
        timer = setInterval(() => void scan().catch(() => {}), 5 * MIN);
        timer.unref?.();
    }
    const stop = () => { clearInterval(timer); timer = null; };
    return { start, stop, scan, list, rename, snapshot, detectar };
}
