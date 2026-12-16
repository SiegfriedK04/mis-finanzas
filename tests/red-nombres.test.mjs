import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { registros, mejorNombre, pregunta } from '../server/red-nombres.mjs';
import { createRedEquipos } from '../server/red-equipos.mjs';

// Arma una respuesta mDNS con registros SRV/A, como las que manda la TV.
function respuesta(regs) {
    const nombre = n => Buffer.concat([...n.split('.').map(l => Buffer.concat([Buffer.from([Buffer.byteLength(l)]), Buffer.from(l)])), Buffer.from([0])]);
    const partes = [Buffer.from([0, 0, 0x84, 0, 0, 0, 0, regs.length, 0, 0, 0, 0])];
    for (const r of regs) {
        const datos = r.tipo === 'SRV' ? Buffer.concat([Buffer.from([0, 0, 0, 0, 0x1b, 0x58]), nombre(r.valor)]) : Buffer.from(r.valor.split('.').map(Number));
        const cab = Buffer.alloc(10); cab.writeUInt16BE(r.tipo === 'SRV' ? 33 : 1, 0); cab.writeUInt16BE(1, 2); cab.writeUInt32BE(120, 4); cab.writeUInt16BE(datos.length, 8);
        partes.push(nombre(r.nombre), cab, datos);
    }
    return Buffer.concat(partes);
}

test('lee el nombre que anuncia cada equipo y elige el más claro', () => {
    const tv = registros(respuesta([{ tipo: 'SRV', nombre: 'LG webOS TV UA8000PSB._airplay._tcp.local', valor: 'LGwebOSTV.local' }, { tipo: 'A', nombre: 'LGwebOSTV.local', valor: '192.168.0.12' }]));
    assert.deepEqual(mejorNombre(tv), { nombre: 'LG webOS TV UA8000PSB', como: 'pantalla' });
    const iphone = registros(respuesta([{ tipo: 'SRV', nombre: 'iPhone de Stephany._companion-link._tcp.local', valor: 'iPhone.local' }]));
    assert.equal(mejorNombre(iphone).nombre, 'iPhone de Stephany');
    const bocina = registros(respuesta([{ tipo: 'SRV', nombre: 'SpotifyConnect._spotify-connect._tcp.local', valor: 'none-8.local' }, { tipo: 'A', nombre: 'none-8.local', valor: '192.168.0.7' }]));
    assert.equal(mejorNombre(bocina).nombre, 'Bocina con Spotify Connect');
    assert.equal(mejorNombre(registros(respuesta([{ tipo: 'A', nombre: 'none-8.local', valor: '192.168.0.7' }]))), null);
    assert.deepEqual(registros(Buffer.from([1, 2, 3])), []);
    assert.ok(pregunta(['_airplay._tcp.local']).length > 12);
});

test('los nombres detectados llenan los «Sin nombre» y los puestos a mano mandan', async () => {
    const store = openStore(':memory:');
    const filas = [{ IPAddress: '192.168.0.12', LinkLayerAddress: 'AA-AA-AA-AA-AA-12', active: true }, { IPAddress: '192.168.0.7', LinkLayerAddress: 'D4-91-0F-00-00-07', active: true },
        { IPAddress: '192.168.0.9', LinkLayerAddress: '82-FE-27-00-00-09', active: true }];
    const red = createRedEquipos({ store, discover: async () => filas, nombrar: async ips => new Map(ips.filter(ip => ip !== '192.168.0.9').map(ip => [ip, { nombre: ip.endsWith('12') ? 'LG webOS TV' : 'Bocina con Spotify Connect', como: 'mDNS' }])) });
    store.setSetting('networkNames', { 'D4-91-0F-00-00-07': 'Echo Dot' });
    store.setSetting('llegada:telefonos', { member: '82-FE-27-00-00-09' });
    await red.scan();
    await red.detectar([]);   // espera a que termine la detección del escaneo
    await new Promise(r => setTimeout(r, 10));
    const por = Object.fromEntries(red.list().map(e => [e.ip, [e.name, e.detectado]]));
    assert.deepEqual(por['192.168.0.12'], ['LG webOS TV', true]);
    assert.deepEqual(por['192.168.0.7'], ['Echo Dot', false]);
    assert.deepEqual(por['192.168.0.9'], ['Teléfono de Stephany', true]);
    // una sola pregunta por equipo: el segundo escaneo no vuelve a preguntar
    let preguntas = 0;
    const otra = createRedEquipos({ store, discover: async () => filas, nombrar: async () => { preguntas++; return new Map(); } });
    await otra.scan();
    assert.equal(preguntas, 0);
});
