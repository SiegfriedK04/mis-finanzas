import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createLlegadas, macDeDhcp, AUSENCIA } from '../server/llegadas.mjs';

const MAC = 'AA-BB-CC-DD-EE-01';
function casa() {
    const store = openStore(':memory:');
    store.db.prepare('INSERT INTO net_device (key, ip, mac, first_seen, last_seen) VALUES (?,?,?,?,?)').run(MAC, '192.168.0.7', MAC, 1, 1);
    let t = Date.parse('2026-12-14T10:00:00-05:00');
    const llegadas = [];
    const l = createLlegadas({ store, now: () => t, onLlegada: p => llegadas.push(p), log: {} });
    return { store, l, llegadas, pasar: ms => { t += ms; } };
}

test('el teléfono elegido cuenta como llegada solo si llevaba 20 minutos sin verse', () => {
    const c = casa();
    c.pasar(5 * 60000);                       // pasó el arranque
    c.l.elegir('owner', MAC);                 // se elige estando en casa: no es una llegada
    c.pasar(5 * 60000); c.l.oir(MAC);
    assert.deepEqual(c.llegadas, []);         // el iPhone bloqueado que reaparece no cuenta
    c.pasar(AUSENCIA + 60000); c.l.oir('aa:bb:cc:dd:ee:01');
    assert.deepEqual(c.llegadas, ['owner']);
    c.l.oir(MAC);
    assert.deepEqual(c.llegadas, ['owner']);  // una sola vez
    c.pasar(AUSENCIA + 60000); c.l.oir('11-22-33-44-55-66');
    assert.deepEqual(c.llegadas, ['owner']);  // otro equipo no avisa a nadie
});

test('al arrancar Casita no avisa: solo aprende quién está', () => {
    const c = casa();
    c.store.setSetting('llegada:telefonos', { member: MAC });
    c.store.setSetting('llegada:visto:' + MAC, Date.now() - 86400000);
    c.l.start(); c.l.stop();
    c.l.oir(MAC);
    assert.deepEqual(c.llegadas, []);
});

test('cada perfil elige un teléfono de la red, y no el del otro', () => {
    const c = casa();
    c.l.elegir('member', MAC);
    assert.throws(() => c.l.elegir('owner', MAC), /ya lo eligió el otro perfil/);
    assert.throws(() => c.l.elegir('owner', '00-00-00-00-00-00'), /no está en la lista/);
    assert.equal(c.l.opciones('member', [{ key: MAC, mac: MAC, ip: '192.168.0.7', privada: true, presente: true }]).elegido, MAC);
    // el teléfono elegido por un perfil no le aparece al otro
    assert.deepEqual(c.l.opciones('owner', [{ key: MAC, mac: MAC, ip: '192.168.0.7', privada: true, presente: true }]).equipos, []);
    c.l.elegir('member', null);
    assert.equal(c.l.opciones('member', []).elegido, null);
});

test('lee la dirección física de un pedido DHCP', () => {
    const buf = Buffer.alloc(300); buf[0] = 1; buf[2] = 6;
    Buffer.from([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0x01]).copy(buf, 28);
    assert.equal(macDeDhcp(buf), MAC);
    assert.equal(macDeDhcp(Buffer.alloc(10)), null);
});

test('quién queda en casa: llegar marca «casa» y salir marca «fuera»', () => {
    const c = casa();
    assert.equal(c.l.alguienEnCasa('owner'), false);
    c.l.llego('member'); c.l.llego('owner');
    c.l.salio('owner');
    assert.equal(c.l.alguienEnCasa('owner'), true);    // Stephany sigue en casa: no hay aviso
    c.l.salio('member');
    assert.equal(c.l.alguienEnCasa('member'), false);  // ya no queda nadie
});

test('si el Atajo dijo que salió, volver al Wi-Fi cuenta como llegada aunque sea pronto', () => {
    const c = casa();
    c.pasar(5 * 60000); c.l.elegir('owner', MAC);
    c.l.salio('owner');
    c.pasar(3 * 60000); c.l.oir(MAC);
    assert.deepEqual(c.llegadas, ['owner']);
    assert.equal(c.l.alguienEnCasa('member'), true);
});
