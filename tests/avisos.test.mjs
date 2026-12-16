import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createNotifier, inQuiet } from '../server/notify.mjs';
import { createReminders, advance } from '../server/reminders.mjs';
import { createBriefing, chunks } from '../server/briefing.mjs';
import { createMonitors, DISK_STOP } from '../server/monitors.mjs';
import { createMediaGate, lowSpace } from '../server/media-gate.mjs';

const sub = n => ({ endpoint: 'https://web.push.apple.com/abc' + n, keys: { p256dh: 'BCx' + n, auth: 'au' + n } });
// 2026-12-14 10:00 en Panamá (UTC-5), lunes
const MON10 = Date.parse('2026-12-14T15:00:00Z');

function setup(at = MON10) {
    const store = openStore(':memory:'), sent = [];
    let clock = at;
    const notifier = createNotifier({ store, secret: 'clave-prueba', now: () => clock, log: { error() {} },
        send: async (s, payload) => { const err = s.endpoint.endsWith('gone') ? Object.assign(new Error('x'), { statusCode: 410 }) : null; if (err) throw err; sent.push({ to: s.endpoint, ...JSON.parse(payload) }); } });
    return { store, notifier, sent, setClock: v => { clock = v; } };
}

test('avisos: todo apagado hasta que la persona los activa, y cada quien elige sus temas', async () => {
    const { notifier, sent } = setup();
    notifier.subscribe('owner', sub(1)); notifier.subscribe('member', sub(2));
    assert.equal(await notifier.notify('pagos', { title: 'Luz', body: 'x', tag: 'a' }), 0);
    notifier.setPrefs('owner', { enabled: true, categories: { pagos: true } });
    notifier.setPrefs('member', { enabled: true, categories: { descargas: true } });
    assert.equal(await notifier.notify('pagos', { title: 'Luz', body: 'x', tag: 'b' }), 1);
    assert.deepEqual(sent.map(s => s.to), [sub(1).endpoint]);
    // la misma etiqueta no se repite
    assert.equal(await notifier.notify('pagos', { title: 'Luz', body: 'x', tag: 'b' }), 0);
    // queda en el historial del perfil aunque no haya teléfono
    assert.equal(notifier.view('owner').recent[0].title, 'Luz');
});

test('avisos: los temas de administración no llegan a Stephany aunque los pida', async () => {
    const { notifier, sent } = setup();
    notifier.subscribe('member', sub(2));
    const view = notifier.setPrefs('member', { enabled: true, categories: { servicios: true, disco: true, agenda: true } });
    assert.equal(view.prefs.categories.servicios, false);
    assert.ok(!view.categories.some(c => c.id === 'servicios'));
    assert.equal(await notifier.notify('servicios', { title: 'Sonarr', body: 'x', tag: 's' }), 0);
    assert.equal(sent.length, 0);
});

test('avisos: horario de silencio, suscripciones inválidas y teléfonos que ya no existen', async () => {
    assert.equal(inQuiet({ enabled: true, from: '22:00', to: '07:00' }, Date.parse('2026-12-14T04:00:00Z')), true);   // 11 p. m.
    assert.equal(inQuiet({ enabled: true, from: '22:00', to: '07:00' }, MON10), false);
    const { notifier, setClock } = setup();
    assert.throws(() => notifier.subscribe('owner', { endpoint: 'https://evil.example/x', keys: { p256dh: 'a', auth: 'b' } }), /no válida/);
    notifier.subscribe('owner', { ...sub(1), endpoint: 'https://web.push.apple.com/gone' });
    notifier.setPrefs('owner', { enabled: true, categories: { disco: true } });
    setClock(Date.parse('2026-12-14T04:00:00Z'));
    assert.equal(await notifier.notify('disco', { title: 'x', body: 'y', tag: 'q' }), 0);       // de noche no suena
    setClock(MON10);
    await notifier.notify('disco', { title: 'x', body: 'y', tag: 'r' });
    assert.equal(notifier.view('owner').devices.length, 0);                                       // 410: se borra
    // las suscripciones se guardan cifradas
    assert.ok(!JSON.stringify(setup().store.getSetting('push:subs', {})).includes('apple'));
});

test('recordatorios: fechas, hecho, y los propios no los ve el otro perfil', () => {
    assert.equal(advance('2026-01-31', 1, 'meses'), '2026-02-28');
    assert.equal(advance('2026-12-14', 2, 'semanas'), '2026-12-28');
    assert.equal(advance('2024-02-29', 1, 'anios'), '2025-02-28');
    const store = openStore(':memory:'), r = createReminders({ db: store.db });
    const filtro = r.create('owner', { title: 'Cambiar el filtro del aire', every: 3, unit: 'meses', next_due: '2026-12-10' });
    r.create('owner', { title: 'Mi medicina', every: 1, unit: 'dias', next_due: '2026-12-14', owner: 'propio' });
    assert.equal(r.list('owner').length, 2);
    assert.deepEqual(r.list('member').map(x => x.title), ['Cambiar el filtro del aire']);
    assert.throws(() => r.done('member', r.list('owner')[1].id, '2026-12-14'), /no existe/);
    // atrasado: la siguiente fecha cuenta desde hoy
    assert.equal(r.done('member', filtro.id, '2026-12-14').next_due, '2027-03-14');
    assert.throws(() => r.create('owner', { title: '', every: 1, unit: 'dias', next_due: '2026-12-14' }), /nombre/);
});

test('resumen de la mañana: solo las secciones elegidas, sin montos ni eventos privados ajenos', async () => {
    const store = openStore(':memory:'), reminders = createReminders({ db: store.db });
    const db = store.db, t = Date.now();
    db.prepare("INSERT INTO calendar_event(title,date,time,created,updated) VALUES('Cita del dentista','2026-12-14','15:30',?,?)").run(t, t);
    db.prepare("INSERT INTO calendar_event(title,date,created,updated,private_for) VALUES('Sorpresa para Stephany','2026-12-14',?,?,'owner')").run(t, t);
    db.prepare("INSERT INTO recurring(kind,name,amount,next_due,active) VALUES('bill','Luz',84.5,'2026-12-15',1)").run();
    reminders.create('owner', { title: 'Pagar el agua', every: 1, unit: 'meses', next_due: '2026-12-14' });
    const b = createBriefing({ store, reminders, now: () => Date.parse('2026-12-14T12:00:00Z') });
    const member = await b.compose('member');
    assert.match(member, /^Buenos días, Stephany\./);
    assert.match(member, /dentista a las 3:30 de la tarde/);
    assert.doesNotMatch(member, /Sorpresa/);
    assert.match(member, /Mañana vence Luz\./);
    assert.doesNotMatch(member, /84/);
    assert.match(member, /pagar el agua/);
    assert.match(await b.compose('owner'), /Sorpresa/);
    b.save('owner', { amounts: true, sections: { agenda: false, recordatorios: false } });
    const owner = await b.compose('owner');
    assert.match(owner, /Luz por 84 con 50 dólares/);
    assert.doesNotMatch(owner, /dentista/);
    assert.throws(() => b.save('owner', { enabled: true }), /Echo/);
    const parts = chunks('Uno. ' + 'Palabra larga de prueba. '.repeat(30));
    assert.ok(parts.every(p => p.length <= 240) && parts.length > 1);
});

test('resumen de la mañana: suena una vez a su hora y en la Echo elegida', async () => {
    const store = openStore(':memory:'), said = [];
    let clock = Date.parse('2026-12-14T11:59:00Z');           // 6:59 a. m. lunes
    const alexa = { say: async (serial, text) => { said.push(serial); } };
    const b = createBriefing({ store, reminders: createReminders({ db: store.db }), alexa, now: () => clock });
    b.save('member', { enabled: true, echo: 'ECHO1', time: '07:00' });
    await b.tick(); assert.equal(said.length, 0);
    clock += 60000; await b.tick(); assert.deepEqual(said, ['ECHO1']);
    clock += 60000; await b.tick(); assert.equal(said.length, 1);
});

test('disco: avisa con menos de 30 GB y la puerta no reanuda con menos de 15 GB', async () => {
    const store = openStore(':memory:'), calls = [];
    const notifier = { notify: async (cat, m) => { calls.push([cat, m.tag]); return 1; } };
    let free = 20 * 1024 ** 3;
    const statfs = () => ({ bavail: free / 4096, bsize: 4096, blocks: 1e9 });
    const mon = createMonitors({ store, notifier, reminders: createReminders({ db: store.db }), statfs, now: () => MON10, log: { error() {} } });
    await mon.tick();
    assert.deepEqual(calls[0], ['disco', 'disco-bajo']);
    assert.equal(mon.spaceOk(), true);
    free = DISK_STOP - 1; mon.disk();
    assert.equal(mon.spaceOk(), false);

    const qbCalls = [];
    const t = { hash: 'a'.repeat(40), name: 'Peli.2024.mkv', category: 'peliculas', state: 'stoppedDL', progress: 0.2, added_on: 1,
        content_path: 'C:\\Casita\\Descargas\\Peli', save_path: 'C:\\Casita\\Descargas' };
    const qb = { info: async () => [t], files: async () => [{ name: 'Peli/peli.mkv', size: 900e6, priority: 1, index: 0 }],
        resume: async h => qbCalls.push('resume'), pause: async () => qbCalls.push('pause') };
    const guard = { downloadPath: p => p, review: async () => ({ ok: true }) };
    const gate = createMediaGate({ media: { qbittorrent: qb }, guard, store, spaceOk: mon.spaceOk });
    const { items } = await gate.tick();
    assert.equal(items[0].reason, lowSpace);
    assert.ok(!qbCalls.includes('resume'));
});

test('memoria: avisa tras dos revisiones seguidas sobre el 90 %, no por un pico', async () => {
    const store = openStore(':memory:'), calls = [];
    const notifier = { notify: async (cat, m) => { calls.push([cat, m.tag]); return 1; } };
    let free = 0.05;
    const mon = createMonitors({ store, notifier, reminders: createReminders({ db: store.db }), now: () => MON10, log: { error() {} },
        statfs: () => ({ bavail: 1e9, bsize: 4096, blocks: 1e9 }), memory: () => ({ total: 1, free }) });
    await mon.tick();
    free = 0.5; await mon.tick();                      // bajó: el pico no cuenta
    free = 0.05; await mon.tick();
    assert.equal(calls.filter(c => c[1] === 'ram-alta').length, 0);
    await mon.tick();
    assert.deepEqual(calls.filter(c => c[1] === 'ram-alta'), [['servicios', 'ram-alta']]);
    await mon.tick();
    assert.equal(calls.filter(c => c[1] === 'ram-alta').length, 1);   // sigue alta: no repite en cada revisión
});

test('resumen de la mañana: cada perfil puede reescribir sus frases, con variables y sin símbolos raros', async () => {
    const store = openStore(':memory:'), reminders = createReminders({ db: store.db });
    const db = store.db, t = Date.now();
    db.prepare("INSERT INTO calendar_event(title,date,time,created,updated) VALUES('Cita del dentista','2026-12-14','15:30',?,?)").run(t, t);
    const b = createBriefing({ store, reminders, now: () => Date.parse('2026-12-14T12:00:00Z') });
    b.save('member', { texts: { intro: '¡Arriba, {nombre}! 🌞 {saludo}.', agenda: 'En tu agenda: {lista}. Son {cantidad}.', outro: 'Que tengas buen día, {nombre}. {raro}', nada: 'x' } });
    const said = await b.compose('member');
    assert.match(said, /^¡Arriba, Stephany! Buenos días\./);
    assert.match(said, /En tu agenda: Cita del dentista a las 3:30 de la tarde\. Son un evento\./);
    assert.match(said, /Que tengas buen día, Stephany\.$/);
    assert.doesNotMatch(said, /🌞|\{raro\}/);
    assert.equal(b.settings('member').texts.nada, undefined);
    assert.match(await b.compose('owner'), /^Buenos días, Gabriel\. Hoy tienes un evento: /);   // el otro perfil no cambia
    b.save('member', { texts: { intro: '', agenda: '', outro: '' } });                           // vacío vuelve a la frase de siempre
    assert.match(await b.compose('member'), /^Buenos días, Stephany\. Hoy tienes un evento: /);
    assert.equal(b.save('member', { texts: { intro: 'a'.repeat(500) } }).texts.intro.length, 200);
});
