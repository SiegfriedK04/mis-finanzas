// «Ya llegué a casa» sin Atajos: cada perfil elige su teléfono (Ajustes › Avisos) y Casita escucha la red.
// · Al conectarse al Wi-Fi, el teléfono pide dirección (DHCP, trae su dirección física) y se anuncia por mDNS (Bonjour):
//   la laptop oye esos mensajes en segundos. Solo se usan para saber «está aquí»; no se guarda su contenido.
// · Solo escucha: no se le envía nada a ningún equipo (ni pings ni consultas), para no despertarlos ni cargar la red.
// · Cuenta como llegada si el teléfono llevaba 20 min o más sin verse: el iPhone bloqueado a veces se calla y
//   eso no debe parecer «salió y volvió». Al arrancar Casita no se avisa nada (solo aprende quién está).
// El iPhone debe tener la «Dirección privada de Wi-Fi» en Fija (lo normal) o desactivada para esa red.
import dgram from 'node:dgram';

const MIN = 60000;
export const AUSENCIA = 20 * MIN;
const MAC = /^([0-9A-F]{2}-){5}[0-9A-F]{2}$/;
const normal = mac => String(mac || '').toUpperCase().replace(/:/g, '-');

// La dirección física que viene dentro de un mensaje DHCP del cliente (bytes 28–33).
export function macDeDhcp(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 240 || buf[0] !== 1 || buf[2] !== 6) return null;   // BOOTREQUEST, Ethernet
    return [...buf.subarray(28, 34)].map(b => b.toString(16).padStart(2, '0')).join('-').toUpperCase();
}

export function createLlegadas({ store, onLlegada, now = Date.now, socket = dgram.createSocket, log = console } = {}) {
    const { db } = store;
    const visto = new Map();     // mac → último momento en que se oyó/vio
    const ipDe = new Map();      // mac → última IP conocida
    let sockets = [], activo = false, arranque = now();

    // Quién está en casa: «casa» al llegar (Wi-Fi o Atajo), «fuera» cuando el Atajo avisa que salió del Wi-Fi.
    const estado = () => store.getSetting('llegada:estado', {}) || {};
    const marcar = (perfil, donde) => store.setSetting('llegada:estado', { ...estado(), [perfil]: { donde, ts: now() } });
    const telefonos = () => store.getSetting('llegada:telefonos', {}) || {};   // { owner: 'AA-BB-…', member: '…' }
    const perfilDe = mac => Object.entries(telefonos()).find(([, m]) => m === mac)?.[0] || null;

    // Se oyó al teléfono: si llevaba 20 min sin verse (y Casita no acaba de arrancar), es una llegada.
    function oir(mac, ip = null) {
        mac = normal(mac);
        if (!MAC.test(mac)) return;
        if (ip) ipDe.set(mac, ip);
        const perfil = perfilDe(mac);
        if (!perfil) return;
        const t = now(), antes = visto.get(mac) ?? store.getSetting('llegada:visto:' + mac, null);
        visto.set(mac, t);
        if (!antes || t - antes > MIN) store.setSetting('llegada:visto:' + mac, t);   // a la base como mucho una vez por minuto
        // Si el Atajo dijo que salió, cualquier señal del teléfono es una vuelta, aunque no hayan pasado 20 min.
        const salio = estado()[perfil]?.donde === 'fuera';
        if (salio || (antes && t - antes >= AUSENCIA && t - arranque > 2 * MIN)) {
            marcar(perfil, 'casa');
            log.log?.(`Llegada a casa · ${perfil} · ${new Date(t).toLocaleTimeString('es-PA', { timeZone: 'America/Panama' })}`);
            void Promise.resolve(onLlegada?.(perfil)).catch(() => {});
        }
    }

    function escuchar() {
        // mDNS: el anuncio llega con la IP de origen; se traduce a dirección física con lo que ya se sabe.
        try {
            const mdns = socket({ type: 'udp4', reuseAddr: true });
            mdns.on('error', () => {});
            mdns.on('message', (_, r) => {
                for (const [mac, ip] of ipDe) if (ip === r.address) return oir(mac, ip);
                const fila = db.prepare('SELECT key FROM net_device WHERE ip = ? ORDER BY last_seen DESC LIMIT 1').get(r.address);
                if (fila?.key) oir(fila.key, r.address);
            });
            mdns.bind(5353, () => { try { mdns.addMembership('224.0.0.251'); } catch { /* sin multicast queda el DHCP */ } });
            sockets.push(mdns);
        } catch { /* sin mDNS */ }
        // DHCP: el teléfono pide dirección al conectarse; trae su dirección física.
        try {
            const dhcp = socket({ type: 'udp4', reuseAddr: true });
            dhcp.on('error', () => {});
            dhcp.on('message', buf => { const mac = macDeDhcp(buf); if (mac) oir(mac); });
            dhcp.bind(67);
            sockets.push(dhcp);
        } catch { /* sin DHCP */ }
    }

    return {
        oir,
        llego: perfil => marcar(perfil, 'casa'),
        salio: perfil => marcar(perfil, 'fuera'),
        // ¿Queda alguien? Solo cuenta como «en casa» quien llegó y no ha salido.
        alguienEnCasa: excepto => Object.entries(estado()).some(([p, e]) => p !== excepto && e?.donde === 'casa'),
        start() {
            if (activo) return;
            activo = true;
            arranque = now();
            escuchar();
        },
        stop() { activo = false; for (const s of sockets) try { s.close(); } catch { /* ya cerrado */ } sockets = []; },
        // Ajustes › Avisos: los teléfonos y tabletas vistos en la red (dirección privada) y el elegido por este perfil.
        opciones(perfil, equipos = []) {
            const todos = telefonos(), elegido = todos[perfil] || null;
            // el teléfono que ya eligió otro perfil no se ofrece aquí
            const ajenos = new Set(Object.entries(todos).filter(([p]) => p !== perfil).map(([, k]) => k));
            const lista = equipos.filter(e => e.mac && !ajenos.has(e.key) && (e.privada || e.key === elegido)).map(e => ({ key: e.key, nombre: e.name || null, ip: e.ip, presente: !!e.presente, ultimaVez: e.ultimaVez }));
            return { elegido, equipos: lista };
        },
        elegir(perfil, key) {
            const todos = telefonos();
            if (key == null || key === '') { delete todos[perfil]; store.setSetting('llegada:telefonos', todos); return null; }
            key = normal(key);
            if (!MAC.test(key) || !db.prepare('SELECT 1 FROM net_device WHERE key = ?').get(key)) throw new Error('Ese equipo no está en la lista de la red.');
            if (Object.entries(todos).some(([p, m]) => m === key && p !== perfil)) throw new Error('Ese teléfono ya lo eligió el otro perfil.');
            todos[perfil] = key;
            store.setSetting('llegada:telefonos', todos);
            visto.set(key, now());   // está aquí ahora mismo (se elige estando en casa): no cuenta como llegada
            return key;
        },
    };
}
