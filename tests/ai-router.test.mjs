import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createAiRouter, isPublicSafe, redactForFast, ROUTES } from '../server/ai-router.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';

const reply = body => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const ollamaAnswer = text => reply({ message: { content: JSON.stringify({ answer: text, evidence: [], recommendations: [], caveat: null }) } });

test('Rápido trata los signos de los apodos como texto literal y conserva los de dos letras', () => {
    assert.equal(redactForFast('Gabo. GaboX Abi( Luz+ Gab St', ['Gabo.', 'Abi(', 'Luz+', 'Gab', 'St']),
        '[persona] GaboX [persona] [persona] [persona] St');
});

test('Rápido limpia ambos perfiles, personas y apodos también en turnos anteriores', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    store.people = () => [{ name: 'Nora Lagos' }];
    store.setSetting('profile:owner', { name: 'Mario', callMe: 'Gabo.' });
    store.setSetting('profile:member', { name: 'Julia', callMe: 'Luz+' });
    store.setSetting('ai:privateNames', [null, 123, 'X'.repeat(33), 'St', ' Abi( ', ...Array(28).fill('Tito'), 'Fuera']);
    const seen = [];
    const fast = { name: 'Simulado', ask: async input => { seen.push(input); return { answer: 'Julia y Tito' }; } };
    const router = createAiRouter({ store, assistant: {}, providers: { fast: [fast] } });
    for (const name of ['Mario', 'Julia', 'Gabo.', 'Luz+', 'Nora', 'Lagos', 'Abi(', 'Tito']) {
        assert.equal(router.plan({ question: 'Hola ' + name }).route, 'local');
    }
    const question = 'Mario Julia Gabo. Luz+ Nora Lagos Abi( Tito Gabriel Stephany St Fuera 123 dólares';
    for (const profile of ['member', 'owner']) {
        await router.ask({ profile, mode: 'fast', question });
        assert.equal(seen.at(-1).question, '[persona] '.repeat(9) + 'St Fuera 123 dólares');
        await router.ask({ profile, mode: 'fast', question: '¿Y en euros?' });
        assert.deepEqual(seen.at(-1).history.map(turn => turn.content), [seen.at(-2).question, '[persona] y [persona]']);
    }
});

test('only questions without household data are allowed to leave for fast models', () => {
    assert.equal(isPublicSafe('¿Qué es la inflación?'), true);
    assert.equal(isPublicSafe('Explain compound interest simply'), true);
    for (const text of ['¿Cuánto gasté este mes?', 'What is my budget?', 'Is $300 a lot?', 'Cuenta 0401234567', 'escribe a ana@example.com',
        'How much did we spend?', '¿Qué tareas tengo?', 'Configura el router 192.168.0.1'])
        assert.equal(isPublicSafe(text), false, text);
    assert.equal(isPublicSafe('¿Qué opinas de PriceSmart?', ['PriceSmart']), false);
});

test('fast route receives only the question and earlier external turns, never app data or the profile name', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    const seen = [];
    const fast = { name: 'Groq', ask: async input => { seen.push(input); return { answer: 'Respuesta general', evidence: [], recommendations: [], caveat: null, model: 'llama' }; } };
    store.setSetting('ollama:activo', true);
    const ollama = [];
    const assistant = createOllamaAssistant({ store, fetchImpl: async (url, options) => { ollama.push(JSON.parse(options.body)); return ollamaAnswer('Respuesta privada'); } });
    const router = createAiRouter({ store, assistant, providers: { fast: [fast] } });
    await router.ask({ profile: 'owner', question: '¿Vale la pena cambiar de supermercado?', month: '2026-12', callMe: 'Gabo' });
    const general = await router.ask({ profile: 'owner', question: '¿Qué es la inflación?', month: '2026-12', callMe: 'Gabo' });
    assert.equal(general.route, 'fast');
    assert.equal(general.routeLabel, 'Rápido · sin datos de la app');
    assert.deepEqual(Object.keys(seen[0]).sort(), ['history', 'lang', 'question', 'signal', 'style']);
    assert.equal(seen[0].history.length, 0, 'the private turn must not reach the external model');
    assert.doesNotMatch(JSON.stringify(seen[0]), /Gabo|supermercado|2026/i);
    await router.ask({ profile: 'owner', question: 'Dame un ejemplo sencillo', month: '2026-12' });
    assert.equal(seen[1].history.length, 2, 'earlier external turns are remembered');
    assert.equal(ollama.length, 1);
    assert.match(ollama[0].messages[0].content, /«Gabo»/);
});

test('asking for fast mode with private content stays local and says so', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    const fast = { name: 'Groq', ask: async () => assert.fail('private content reached the fast model') };
    const assistant = createOllamaAssistant({ store, fetchImpl: async () => ollamaAnswer('Vas bien') });
    const router = createAiRouter({ store, assistant, providers: { fast: [fast] } });
    const answer = await router.ask({ profile: 'owner', question: '¿Vale la pena revisar mi presupuesto este mes?', month: '2026-12', mode: 'fast' });
    assert.equal(answer.route, 'local');
    assert.match(answer.caveat, /no salió por un modelo externo/);
});

test('Rápido elegido a mano sale aunque traiga montos o "mi", pero sin nombres ni números largos', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    const seen = [];
    const fast = { name: 'Groq', ask: async input => { seen.push(input); return { answer: 'Unos $550', evidence: [], recommendations: [], caveat: null, model: 'gpt-oss' }; } };
    const assistant = createOllamaAssistant({ store, fetchImpl: async () => assert.fail('no debía ir a Ollama') });
    const router = createAiRouter({ store, assistant, providers: { fast: [fast] } });
    const answer = await router.ask({ profile: 'owner', question: 'Mi prometida Stephany y yo vamos 3 días a Boquete, tenemos $600. Mi cuenta es 0401234567', month: '2026-12', mode: 'fast', callMe: 'Gabo' });
    assert.equal(answer.route, 'fast');
    assert.match(seen[0].question, /\$600/);
    assert.match(seen[0].question, /\[persona\]/);
    assert.match(seen[0].question, /\[número\]/);
    assert.doesNotMatch(seen[0].question, /Stephany|0401234567/);
    await router.ask({ profile: 'owner', question: 'Y si vamos con Gabo, ¿alcanza?', month: '2026-12', mode: 'fast', callMe: 'Gabo' });
    assert.doesNotMatch(JSON.stringify(seen[1]), /Stephany|Gabo|0401234567/, 'tampoco en el historial');
    assert.equal(seen[1].history.length, 2, 'la conversación rápida sigue con contexto');
});

test('Rápido elegido a mano se queda local si necesita datos de la app o menciona claves', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    const fast = { name: 'Groq', ask: async () => assert.fail('no debía salir') };
    const assistant = createOllamaAssistant({ store, fetchImpl: async () => ollamaAnswer('Local') });
    const router = createAiRouter({ store, assistant, providers: { fast: [fast] } });
    for (const question of ['¿Cuánto gasté en comida?', '¿Qué tareas tengo en mi agenda?', 'Mi contraseña del banco es hola123']) {
        const answer = await router.ask({ profile: 'owner', question, month: '2026-12', mode: 'fast' });
        assert.equal(answer.route, 'local', question);
    }
});

test('conversation memory continues after an interruption and in English', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    const bodies = [];
    store.setSetting('ollama:activo', true);
    let hang = true;
    const fetchImpl = (url, options) => {
        bodies.push(JSON.parse(options.body));
        if (hang) return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
        return Promise.resolve(ollamaAnswer('You have enough left.'));
    };
    const router = createAiRouter({ store, assistant: createOllamaAssistant({ store, fetchImpl }) });
    const stop = new AbortController();
    const pending = router.ask({ profile: 'member', question: '¿Alcanza lo que queda para comida si invitamos gente?', month: '2026-12', signal: stop.signal });
    setTimeout(() => stop.abort(), 5);
    await assert.rejects(pending, error => error.code === 'interrupted');
    hang = false;
    const answer = await router.ask({ profile: 'member', question: 'Y para la semana?', month: '2026-12', lang: 'en' });
    assert.equal(answer.answer, 'You have enough left.');
    const last = bodies.at(-1);
    assert.match(last.messages[0].content, /in English/);
    assert.match(last.messages.at(-1).content, /Answer in English\.$/);
    assert.ok(last.messages.some(m => m.role === 'user' && /comida/.test(m.content)), 'the interrupted question is remembered');
    const history = router.history('member');
    assert.deepEqual(history.map(item => item.status), ['interrupted', 'interrupted', 'ok', 'ok']);
    assert.equal(router.history('owner').length, 0);
});

test('deep questions use the subscription CLI when available and calls are reported without content', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    const assistant = createOllamaAssistant({ store, fetchImpl: async () => ollamaAnswer('Local') });
    const noCli = createAiRouter({ store, assistant });
    const fallback = await noCli.ask({ profile: 'owner', question: 'Analiza mi presupuesto', month: '2026-12' });
    assert.equal(fallback.route, 'local');
    const cli = { name: 'Claude Code', ask: async ({ history }) => ({ answer: `Análisis con ${history.length} turnos`, evidence: [], recommendations: [], model: 'claude' }) };
    const router = createAiRouter({ store, assistant, providers: { cli: [cli] } });
    const deep = await router.ask({ profile: 'owner', question: 'Analiza mi presupuesto', month: '2026-12', module: 'presupuesto' });
    assert.equal(deep.route, 'cli');
    assert.equal(deep.routeLabel, 'Nube · Claude/Codex');
    assert.equal(ROUTES.cli.en, 'Cloud · Claude/Codex');
    assert.equal(deep.provider, 'claude');
    await router.ask({ profile: 'owner', question: 'Registra un gasto de $10 por café', month: '2026-12' });
    const usage = router.usage({});
    assert.equal(usage.totals.calls, 3);
    assert.equal(usage.totals.external, 0);
    assert.ok(usage.rows.some(row => row.module === 'presupuesto' && row.provider === 'claude' && row.calls === 1));
    assert.ok(usage.rows.some(row => row.provider === 'Reglas locales'));
    assert.doesNotMatch(JSON.stringify(store.db.prepare('SELECT * FROM ai_call').all()), /presupuesto\?|café|Analiza/);
});

test('history saved by the previous version is carried over once', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    store.setSetting('chat:owner', [{ role: 'user', text: 'Hola' }, { role: 'assistant', answer: 'Hola Gabriel', month: '2026-12' }]);
    const router = createAiRouter({ store, assistant: { ask: async () => ({ answer: 'ok' }) } });
    assert.deepEqual(router.history('owner').map(item => item.text || item.answer), ['Hola', 'Hola Gabriel']);
    router.clear('owner');
    assert.equal(router.history('owner').length, 0);
});

test('summaries go through the subscription with the given context, stay out of the chat and are logged', async t => {
    const store = openStore(':memory:'); t.after(() => store.db.close());
    const seen = [];
    const cli = { name: 'Claude Code', ask: async input => { seen.push(input); return { answer: 'Semana tranquila', evidence: ['$20 en comida'], recommendations: [], model: 'claude' }; } };
    const router = createAiRouter({ store, assistant: createOllamaAssistant({ store, fetchImpl: async () => assert.fail('Ollama no debía usarse') }), providers: { cli: [cli] } });
    const result = await router.generate({ profile: 'owner', task: 'weekly', module: 'resumen', instructions: 'Resume la semana.', context: { total: 20 }, callMe: 'Gabo' });
    assert.equal(result.route, 'cli');
    assert.equal(result.routeLabel, 'Nube · Claude/Codex');
    assert.deepEqual(seen[0].context, { total: 20 });
    assert.equal(seen[0].question, 'Resume la semana.');
    assert.equal(seen[0].history.length, 0);
    assert.equal(router.history('owner').length, 0, 'los resúmenes no entran al historial del chat');
    assert.ok(router.usage({}).rows.some(row => row.task === 'weekly' && row.provider === 'claude'));
});
