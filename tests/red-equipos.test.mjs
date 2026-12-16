import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createRedEquipos } from '../server/red-equipos.mjs';

const fila = (ip, mac, active = true) => ({ IPAddress: ip, LinkLayerAddress: mac, active });

test('red: equipos por ARP, nombres compartidos y aviso solo para equipos nuevos', async () => {
    const store = openStore(':memory:');
    let t = Date.parse('2026-12-14T12:00:00Z');
    let filas = [fila('192.168.0.1', 'aa-bb-cc-00-00-01'), fila('192.168.0.31', '3c-22-fb-00-00-02', false)];
    const avisos = [];
    const red = createRedEquipos({ store, discover: async () => filas, now: () => t, notifier: { notify: async (tema, a) => avisos.push({ tema, ...a }) } });

    const primera = await red.snapshot();
    assert.equal(primera.lanAvailable, true);
    assert.equal(primera.equipos.length, 2);
    assert.equal(primera.equipos.find(e => e.ip === '192.168.0.1').name, 'Router ARRIS');
    assert.equal(primera.equipos.find(e => e.ip === '192.168.0.31').activo, false);
    assert.equal(avisos.length, 0);                                   // el primer escaneo solo aprende

    t += 10 * 60000;
    filas = [fila('192.168.0.1', 'aa-bb-cc-00-00-01'), fila('192.168.0.44', 'DA-11-22-33-44-55')];
    await red.scan();
    assert.equal(avisos.length, 1);
    assert.equal(avisos[0].tema, 'seguridad');
    assert.deepEqual(avisos[0].profiles, ['owner']);
    assert.match(avisos[0].body, /dirección privada/);
    const lista = red.list();
    const nuevo = lista.find(e => e.ip === '192.168.0.44');
    assert.equal(nuevo.key, 'DA-11-22-33-44-55');
    assert.equal(nuevo.privada, true);
    assert.equal(nuevo.nuevo, true);
    assert.equal(lista.find(e => e.ip === '192.168.0.31').presente, false);   // sigue en la lista, ya no está conectado

    await red.scan();
    assert.equal(avisos.length, 1);                                   // ya conocido: no se repite

    red.rename({ key: 'DA-11-22-33-44-55', name: 'iPhone de Stephany' });
    assert.equal(store.getSetting('networkNames', {})['DA-11-22-33-44-55'], 'iPhone de Stephany');
    assert.equal(red.list().find(e => e.ip === '192.168.0.44').name, 'iPhone de Stephany');
    assert.throws(() => red.rename({ key: 'no-existe', name: 'x' }), /Actualiza/);
    assert.throws(() => red.rename({ key: 'DA-11-22-33-44-55', name: 'x'.repeat(49) }), /no válido/);

    t += 31 * 86400000;
    filas = [];
    await red.scan();
    assert.equal(red.list().length, 0);                               // más de 30 días sin verse
});

test('red: sin acceso a ARP muestra lo guardado sin fallar', async () => {
    const store = openStore(':memory:');
    const red = createRedEquipos({ store, discover: async () => { throw new Error('sin PowerShell'); } });
    const r = await red.snapshot();
    assert.equal(r.lanAvailable, false);
    assert.deepEqual(r.equipos, []);
});
