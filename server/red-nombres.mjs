// Nombres automáticos para Hogar › Red: se le pregunta a cada equipo cómo se llama por mDNS (Bonjour), en la red local.
// · La TV responde «LG webOS TV UA8000PSB»; un iPhone despierto, «iPhone de …»; una bocina, su servicio de Spotify.
// · Nada sale de la casa: la pregunta va a la dirección multicast 224.0.0.251 de la red local.
// · Los nombres puestos a mano siempre mandan; estos solo llenan los «Sin nombre».
import dgram from 'node:dgram';

const SERVICIOS = ['_services._dns-sd._udp.local', '_companion-link._tcp.local', '_apple-mobdev2._tcp.local', '_airplay._tcp.local', '_raop._tcp.local',
    '_googlecast._tcp.local', '_amzn-wplay._tcp.local', '_spotify-connect._tcp.local', '_device-info._tcp.local', '_hap._tcp.local', '_ipp._tcp.local', '_smb._tcp.local'];
const inverso = ip => ip.split('.').reverse().join('.') + '.in-addr.arpa';

export function pregunta(nombres) {
    const partes = [Buffer.from([0, 0, 0, 0, 0, nombres.length, 0, 0, 0, 0, 0, 0])];
    for (const n of nombres) {
        for (const l of n.split('.')) partes.push(Buffer.from([Buffer.byteLength(l)]), Buffer.from(l));
        partes.push(Buffer.from([0, 0, 12, 0x80, 1]));   // PTR, respuesta directa (QU)
    }
    return Buffer.concat(partes);
}
function leerNombre(buf, off) {
    const etiquetas = []; let salto = false, fin = off;
    for (let i = 0; i < 64; i++) {
        const len = buf[off];
        if (len === undefined) throw new Error('corto');
        if (len === 0) { off++; break; }
        if ((len & 0xc0) === 0xc0) { if (!salto) fin = off + 2; salto = true; off = ((len & 0x3f) << 8) | buf[off + 1]; continue; }
        etiquetas.push(buf.toString('utf8', off + 1, off + 1 + len)); off += len + 1;
    }
    return [etiquetas.join('.'), salto ? fin : off];
}
// Registros de una respuesta mDNS: [{ tipo: 'PTR'|'SRV'|'A'|'TXT', nombre, valor }]
export function registros(buf) {
    const out = [];
    try {
        const qd = buf.readUInt16BE(4), total = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10);
        let off = 12;
        for (let i = 0; i < qd; i++) off = leerNombre(buf, off)[1] + 4;
        for (let i = 0; i < total; i++) {
            const [nombre, o] = leerNombre(buf, off);
            const tipo = buf.readUInt16BE(o), len = buf.readUInt16BE(o + 8), d = o + 10;
            if (tipo === 12) out.push({ tipo: 'PTR', nombre, valor: leerNombre(buf, d)[0] });
            else if (tipo === 33) out.push({ tipo: 'SRV', nombre, valor: leerNombre(buf, d + 6)[0] });
            else if (tipo === 1) out.push({ tipo: 'A', nombre, valor: [...buf.subarray(d, d + 4)].join('.') });
            else if (tipo === 16) { const t = []; let p = d; while (p < d + len) { const l = buf[p]; t.push(buf.toString('utf8', p + 1, p + 1 + l)); p += l + 1; } out.push({ tipo: 'TXT', nombre, valor: t }); }
            off = d + len;
        }
    } catch { /* paquete incompleto: se usa lo que se alcanzó a leer */ }
    return out;
}

// De los registros de un equipo, el mejor nombre para una persona.
export function mejorNombre(regs) {
    const instancia = srv => srv.nombre.split('._')[0].replace(/\\032/g, ' ').trim();
    const srv = s => regs.filter(r => r.tipo === 'SRV' && r.nombre.includes(s)).map(instancia).filter(Boolean);
    // iPhone/iPad/Mac despiertos: «iPhone de Stephany»
    const apple = [...srv('_companion-link._tcp'), ...srv('_apple-mobdev2._tcp')].find(n => !/^[0-9a-f:@-]+$/i.test(n));
    if (apple) return { nombre: apple.replace(/@.*$/, ''), como: 'Apple' };
    const pantalla = [...srv('_airplay._tcp'), ...srv('_googlecast._tcp')].find(Boolean);
    if (pantalla) return { nombre: pantalla.replace(/\s+[0-9A-F]{4}$/, ''), como: 'pantalla' };
    const casa = [...srv('_hap._tcp'), ...srv('_ipp._tcp'), ...srv('_raop._tcp').map(n => n.replace(/^[0-9A-F]{12}@/, ''))].find(Boolean);
    if (casa) return { nombre: casa.replace(/\s+[0-9A-F]{4}$/, ''), como: 'servicio' };
    if (regs.some(r => r.nombre.includes('_amzn-wplay._tcp'))) return { nombre: 'Echo (Amazon)', como: 'Amazon' };
    if (regs.some(r => r.nombre.includes('_spotify-connect._tcp'))) return { nombre: 'Bocina con Spotify Connect', como: 'Spotify' };
    const host = regs.find(r => (r.tipo === 'A' || r.tipo === 'PTR' && r.nombre.endsWith('.in-addr.arpa')) && !/^none-|^android-|^[0-9a-f-]{12,}/i.test(r.tipo === 'A' ? r.nombre : r.valor));
    const h = host && (host.tipo === 'A' ? host.nombre : host.valor).replace(/\.local$/, '').replace(/-\d+$/, '').replace(/[-_]/g, ' ').trim();
    return h ? { nombre: h, como: 'nombre en la red' } : null;
}

// Pregunta a la red por los nombres de estas IP. Devuelve Map ip → { nombre, como }. Tarda ~3 s.
export function preguntarNombres(ips, { socket = dgram.createSocket, espera = 3000 } = {}) {
    return new Promise(resolve => {
        const por = new Map();
        let s;
        const terminar = () => {
            try { s?.close(); } catch { /* ya cerrado */ }
            const out = new Map();
            for (const [ip, regs] of por) { const n = mejorNombre(regs); if (n) out.set(ip, n); }
            resolve(out);
        };
        try {
            s = socket({ type: 'udp4', reuseAddr: true });
            s.on('error', terminar);
            s.on('message', (buf, r) => { if (ips.includes(r.address)) por.set(r.address, [...(por.get(r.address) || []), ...registros(buf)]); });
            s.bind(5353, () => {
                try { s.addMembership('224.0.0.251'); } catch { /* sin multicast */ }
                const enviar = () => { try { s.send(pregunta(SERVICIOS), 5353, '224.0.0.251'); s.send(pregunta(ips.slice(0, 40).map(inverso)), 5353, '224.0.0.251'); } catch { /* red caída */ } };
                enviar(); setTimeout(enviar, 1200);
            });
            setTimeout(terminar, espera);
        } catch { resolve(new Map()); }
    });
}
