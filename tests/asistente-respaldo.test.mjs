import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createAiRouter } from '../server/ai-router.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createSistema } from '../server/sistema.mjs';

const json = body => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const ABIERTA = '¿Vale la pena cambiar de plan de internet?';

function ollama(respuestas) {
    const vistos = [];
    const fetchImpl = async (url, options = {}) => {
        if (url.endsWith('/api/tags')) return json({ models: [{ name: 'qwen3.5:9b' }] });
        if (url.endsWith('/api/ps')) return json({ models: [] });
        if (url.endsWith('/api/generate')) { vistos.push({ descarga: JSON.parse(options.body) }); return json({}); }
        vistos.push(JSON.parse(options.body));
        return json({ message: { content: respuestas.shift() ?? 'Sin respuesta' } });
    };
    return { fetchImpl, vistos };
}

test('si el modelo inventa o usa apodos, se le pide corregir una vez y si no, responde con honestidad', async t => {
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true); t.after(() => store.db.close());
    const { fetchImpl, vistos } = ollama(['¡Ay, mi amor! Llevas $620 en gasolina.', 'Hola, amiga, llevas $999.']);
    const router = createAiRouter({ store, assistant: createOllamaAssistant({ store, fetchImpl }) });
    const r = await router.ask({ profile: 'owner', question: ABIERTA, month: '2026-12', callMe: 'Gabriel' });
    assert.equal(vistos.length, 2, 'un intento y una corrección');
    assert.match(vistos[1].messages.at(-1).content, /Reescribe/);
    assert.match(r.answer, /Todavía no sé responder eso bien, Gabriel/);
    assert.doesNotMatch(r.answer, /amor|amiga|620|999/);
});

test('una respuesta del modelo que pasa el verificador se muestra tal cual', async t => {
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true); t.after(() => store.db.close());
    const { fetchImpl, vistos } = ollama(['Depende de cuánto usen el internet en casa, Gabriel. Si casi no hay cortes, el plan actual alcanza.']);
    const router = createAiRouter({ store, assistant: createOllamaAssistant({ store, fetchImpl }) });
    const r = await router.ask({ profile: 'owner', question: ABIERTA, month: '2026-12', callMe: 'Gabriel' });
    assert.match(r.answer, /^Depende/);
    assert.equal(r.route, 'local');
    assert.equal(vistos[0].think, false);
    assert.match(vistos[0].messages[0].content, /Nunca uses apodos/);
});

test('modo juego: con la tarjeta ocupada va a Claude solo con totales y sin historial, y descarga el modelo', async t => {
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true); t.after(() => store.db.close());
    store.saveCalendarEvent({ title: 'Cita privada', date: new Date().toLocaleDateString('en-CA') });
    const { fetchImpl, vistos } = ollama([]);
    const enviados = [];
    const claude = { name: 'Claude Code', ask: async input => { enviados.push(input); return { answer: 'Conviene comparar precios antes de cambiar.', evidence: [], recommendations: [], model: 'claude' }; } };
    const router = createAiRouter({ store, assistant: createOllamaAssistant({ store, fetchImpl }), providers: { cli: [claude] },
        gpu: async () => ({ ocupada: true, razon: 'uso' }) });
    const r = await router.ask({ profile: 'owner', question: ABIERTA, month: '2026-12' });
    assert.equal(r.route, 'cli');
    assert.equal(r.routeLabel, 'Nube · Claude (modo juego)');
    assert.equal(enviados[0].history.length, 0);
    assert.doesNotMatch(JSON.stringify(enviados[0].context), /Cita privada|detalle|agenda/);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(vistos.some(v => v.descarga?.keep_alive === 0), 'el modelo se saca de la tarjeta');
    assert.ok(!vistos.some(v => v.messages), 'Ollama no conversó');
});

test('modo juego sin suscripción: lo dice con honestidad y ofrece lo que sí responde al instante', async t => {
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true); t.after(() => store.db.close());
    const { fetchImpl } = ollama([]);
    const router = createAiRouter({ store, assistant: createOllamaAssistant({ store, fetchImpl }), gpu: async () => ({ ocupada: true }) });
    const r = await router.ask({ profile: 'owner', question: ABIERTA, month: '2026-12' });
    assert.match(r.answer, /tarjeta gráfica está en uso/);
    assert.ok(r.choices.length >= 2);
});

test('solo un juego conocido con memoria de video activa el modo juego', async t => {
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true); t.after(() => store.db.close());
    let lectura = '85, 6000, 8192, 50, 30', programa = 'ms-teams.exe', memoria = 4000;
    let reloj = 0;
    const sistema = createSistema({ store, monitors: { disk: () => ({}) }, now: () => reloj,
        run: async (cmd,args) => cmd === 'tasklist.exe' ? '"whisper-server.exe","1"\n"ollama.exe","2"\n"' + programa + '","3"'
            : args[0].startsWith('--query-compute-apps') ? '1, 1000\n2, 4700\n3, ' + memoria : 'NVIDIA, ' + lectura });
    assert.equal((await sistema.gpuOcupada()).ocupada, false);
    programa = 'Projector.exe'; reloj += 31000;
    assert.equal((await sistema.gpuOcupada()).ocupada, false);
    programa = 'cs2.exe'; memoria = 800; reloj += 31000;
    assert.equal((await sistema.gpuOcupada()).ocupada, false);
    assert.equal((await sistema.gpuOcupada()).ocupada, false);
    reloj += 31000;
    assert.equal((await sistema.gpuOcupada()).razon, 'uso');
    lectura = '10, 6500, 8192, 50, 40'; reloj += 31000;
    assert.equal((await sistema.gpuOcupada()).otrosMB, 800);
    memoria = 3200;
    reloj += 31000;
    assert.equal((await sistema.gpuOcupada()).razon, 'memoria');
    store.setSetting('asistente:modoJuego', 'on');
    assert.equal((await sistema.gpuOcupada()).ocupada, true);
});

test('las cifras de los datos y sus diferencias cuentan como permitidas, aunque vengan en JSON', async () => {
    const { verificar, numerosDe } = await import('../server/asistente/voz.mjs');
    const permitidas = numerosDe({ gastado: 271.75, presupuesto: 550, categorias: [{ nombre: 'Supermercado', gastado: 217.5 }], hoy: '2026-12-14' });
    assert.ok(verificar('Llevas $271.75 de $550; te quedan $278.25 y el súper suma $217.50.', { permitidas }).ok);
    assert.equal(verificar('Llevas $620 en gasolina.', { permitidas }).ok, false);
});

test('El chat y los análisis comparten turno, reintentan y respetan la privacidad', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const llamadas = [], fallas = new Set(), locales = [];
    const assistant = createOllamaAssistant({store,fetchImpl:async () => locales.push('modelo'),startService:() => locales.push('inicio')});
    const cli = ['claude','codex'].map(id => ({id, ask:async input => {
        llamadas.push(id);
        if (fallas.has(id)) throw Error('Sin cuota');
        return {answer:'Respuesta de prueba'};
    }}));
    const abrir = () => createAiRouter({store,assistant,providers:{cli,fast:[{ask:async () => assert.fail('Groq')}] }});
    const pregunta = question => abrir().ask({profile:'owner',question});
    assert.equal((await pregunta('Registra un gasto de 12 por café')).action.type,'create_expenses');
    assert.equal((await pregunta('Resumen de gastos')).intencion,'gastos');
    assert.deepEqual(llamadas,[]);
    assert.equal((await pregunta('Recomiéndame una película')).model,'claude-haiku-5-5');
    assert.equal((await abrir().generate({profile:'owner',module:'prueba',task:'resumen',instructions:'Resume',context:{total:1}})).model,'claude-haiku-5-5');
    fallas.add('claude');
    assert.equal((await pregunta('Cuéntame un cuento')).provider,'codex');
    fallas.add('codex');
    assert.equal((await pregunta('Explica la fotosíntesis')).answer,'Ahora no puedo responder eso; pregúntame algo de la casa');
    // Claude Haiku va primero siempre; Codex Luna solo cuando Claude falla
    assert.deepEqual(llamadas,['claude','claude','claude','codex','claude','codex']);
    assert.deepEqual(locales,[]);
});

test('dos proveedores que no responden comparten los 30 segundos de respaldo', async t => {
    t.mock.timers.enable({apis:['setTimeout','Date']});
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    store.setSetting('ollama:activo',true);
    const senales = [];
    const cli = ['claude','codex'].map(id => ({id,ask:({signal}) => {
        senales.push(signal);
        return new Promise(()=>{});
    }}));
    const router = createAiRouter({store,assistant:{},providers:{cli},gpu:async () => ({ocupada:true})});
    const pendiente = router.ask({profile:'owner',question:ABIERTA});
    await new Promise(resolve=>setImmediate(resolve));
    t.mock.timers.tick(25000);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(senales.map(s=>s.aborted),[true,false]);
    t.mock.timers.tick(5000);
    assert.ok(senales[1].aborted);
    assert.equal((await pendiente).route,'local');
});

test('Modo juego recupera el control al vencer los 25 segundos incluso si la CLI no responde',async t => {
    t.mock.timers.enable({apis:['setTimeout']});
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    store.setSetting('ollama:activo', true);
    let senal;
    const cli = [{id:'claude',ask:({signal}) => { senal=signal; return new Promise(()=>{}); }},
        {id:'codex',ask:async () => { throw Error('Sin cuota'); }}];
    const router = createAiRouter({store,assistant:{},providers:{cli},gpu:async () => ({ocupada:true})});
    const pendiente = router.ask({profile:'owner',question:ABIERTA});
    await new Promise(resolve=>setImmediate(resolve));
    t.mock.timers.tick(25000);
    assert.equal((await pendiente).route,'local');
    assert.ok(senal.aborted);
});
