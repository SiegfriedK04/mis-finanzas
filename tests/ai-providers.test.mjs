import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { openStore } from '../server/db.mjs';
import { createAiProviders } from '../server/ai-providers.mjs';
import { sealer } from '../server/auth.mjs';

const key = 'clave-ficticia-de-pruebas-123';
const secret = 'solo para pruebas';
const question = '¿Qué es un presupuesto?';
const history = [{ role: 'user', content: 'Hola', extra: 'dato privado' }, { role: 'assistant', content: 'Saludos' }];
const input = { question, history, month: '2026-12', callMe: 'Nombre privado', lang: 'es' };
const answer = { answer: 'Respuesta válida', evidence: ['Una cifra'], recommendations: ['Revisar'], caveat: null };
const response = () => Response.json({ choices: [{ message: { content: 'Respuesta general' } }] });

function setup(context, options = {}) {
    const store = openStore(':memory:');
    context.after(() => store.db.close());
    const unexpected = () => assert.fail('Llamada inesperada');
    return { store, ...createAiProviders({ store, secret, env: {}, fetchImpl: unexpected, spawnImpl: unexpected, ...options }) };
}

test('las claves se cifran por separado, se validan y se pueden borrar sin exponerlas', context => {
    const { store, keys, fast } = setup(context);
    assert.deepEqual(fast.map(item => item.id), ['groq', 'openrouter']);   // sin Cerebras: Groq primero, OpenRouter de respaldo
    assert.ok(fast.every(item => !item.available()));
    for (const invalid of [123, 'corta', 'x'.repeat(301), key + ' ', key + '\n']) assert.throws(() => keys.save('groq', invalid));
    assert.throws(() => keys.save('__proto__', key));
    assert.throws(() => keys.remove('claude'));
    assert.throws(() => setup(context, { secret: '' }).keys.save('groq', key));
    keys.save('groq', key);
    keys.save('openrouter', key);
    const boxes = store.getSetting('ai:keys');
    assert.ok(!JSON.stringify(boxes).includes(key));
    assert.notEqual(boxes.groq.iv, boxes.openrouter.iv);
    assert.equal(sealer(secret).open(boxes.groq), key);
    keys.remove('openrouter');
    assert.deepEqual(keys.status(), { groq: { configured: true, source: 'app' }, openrouter: { configured: false, source: null } });
    assert.deepEqual(fast.map(item => item.available()), [true, false]);
    assert.throws(() => keys.save('cerebras', key));   // ya no existe
});

test('la ruta rápida solo envía mensajes públicos y respeta el modelo configurado', async context => {
    let sent;
    const { store, keys, fast } = setup(context, { fetchImpl(url, options) { sent = options; return response(); } });
    keys.save('groq', key);
    store.setSetting('ai:models', { groq: 'modelo-alternativo' });
    const result = await fast[0].ask(input);
    assert.deepEqual(result, { answer: 'Respuesta general', evidence: [], recommendations: [], caveat: null, model: 'modelo-alternativo' });
    assert.equal(sent.headers.Authorization, 'Bearer ' + key);
    assert.doesNotMatch(sent.body, /privado|2026-12|<datos>|current|clave-ficticia/);
    const body = JSON.parse(sent.body);
    assert.deepEqual(Object.keys(body), ['model', 'messages']);
    assert.equal(body.messages[0].role, 'system');
    assert.deepEqual(body.messages.slice(1), [{ role: 'user', content: 'Hola' }, history[1], { role: 'user', content: question }]);
});

test('429 o 503 en Groq pasa a OpenRouter', async context => {
    const hosts = [];
    const { keys, fast } = setup(context, { fetchImpl(url) {
        hosts.push(new URL(url).hostname);
        return hosts.length === 1 ? new Response(null, { status: 429 }) : response();
    } });
    for (const provider of fast) keys.save(provider.id, key);
    assert.match((await fast[0].ask(input)).model, /:free$/);
    assert.deepEqual(hosts, ['api.groq.com', 'openrouter.ai']);
    const fallback = setup(context, { fetchImpl: url => url.includes('openrouter.ai') ? response() : new Response(null, { status: 503 }) });
    for (const provider of fallback.fast) fallback.keys.save(provider.id, key);
    assert.match((await fallback.fast[0].ask(input)).model, /:free$/);
});

test('un modelo retirado (404) pasa al siguiente proveedor', async context => {
    const hosts = [];
    const { keys, fast } = setup(context, { fetchImpl(url) {
        hosts.push(new URL(url).hostname);
        return url.includes('groq.com') ? new Response(null, { status: 404 }) : response();
    } });
    keys.save('groq', key); keys.save('openrouter', key);
    assert.match((await fast[0].ask(input)).model, /:free$/);
    assert.deepEqual(hosts, ['api.groq.com', 'openrouter.ai']);
});

test('el prompt rápido fija Panamá, dólares y la fecha, sin datos de la casa', async context => {
    let sent;
    const { keys, fast } = setup(context, { fetchImpl(url, init) { sent = JSON.parse(init.body); return response(); } });
    keys.save('groq', key);
    await fast[0].ask(input);
    const system = sent.messages[0].content;
    assert.match(system, /Panamá/);
    assert.match(system, /dólares/);
    assert.match(system, /Hoy es /);
    assert.match(system, /preguntas cortas/);
});

test('una pregunta con precios usa primero Groq con búsqueda web y pide fuentes; si falla, responde el modelo normal', async context => {
    const sent = [];
    const { keys, fast } = setup(context, { fetchImpl(url, init) {
        const body = JSON.parse(init.body); sent.push(body);
        return body.model === 'groq/compound' && sent.length === 1 ? new Response(null, { status: 400 }) : response();
    } });
    keys.save('groq', key);
    const reply = await fast[0].ask({ ...input, style: { detail: 'detailed', web: true } });
    assert.deepEqual(sent.map(body => body.model), ['groq/compound', 'openai/gpt-oss-120b']);
    assert.match(sent[0].messages[0].content, /Fuentes:/);
    assert.match(sent[1].messages[0].content, /no tienes búsqueda web/i);
    assert.match(sent[1].messages[0].content, /2 o 3 opciones con buena reputación/);
    assert.equal(reply.model, 'openai/gpt-oss-120b');
    sent.length = 0; sent.push('ya');
    assert.equal((await fast[0].ask({ ...input, style: { web: true } })).model, 'groq/compound · búsqueda web');
});

test('un dato puntual pide solo el resultado', async context => {
    let sent;
    const { keys, fast } = setup(context, { fetchImpl(url, init) { sent = JSON.parse(init.body); return response(); } });
    keys.save('groq', key);
    await fast[0].ask({ ...input, style: { detail: 'brief', web: false } });
    assert.match(sent.messages[0].content, /solo con el resultado/);
    assert.doesNotMatch(sent.messages[0].content, /opciones con buena reputación/);
});

test('los errores del transporte no revelan cabeceras ni claves', async context => {
    const { keys, fast } = setup(context, { fetchImpl() { throw new Error('Authorization: Bearer ' + key); } });
    keys.save('groq', key);
    await assert.rejects(fast[0].ask(input), { message: 'No se pudo obtener respuesta de Groq' });
});

const interrupted = { code: 'interrupted', message: 'Respuesta interrumpida' };
test('cancelar interrumpe la petición rápida en curso', async context => {
    const controller = new AbortController();
    let requestSignal;
    const { keys, fast } = setup(context, { fetchImpl(url, { signal }) {
        requestSignal = signal;
        return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    } });
    keys.save('groq', key);
    const pending = fast[0].ask({ ...input, signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, interrupted);
    assert.equal(requestSignal.aborted, true);
});

function fakeCli(context, id, reply) {
    const folder = mkdtempSync(join(tmpdir(), 'casita-prueba-'));
    context.after(() => rmSync(folder, { recursive: true, force: true }));
    const file = join(folder, process.platform === 'win32' ? id + '.exe' : id);
    writeFileSync(file, '', { mode: 0o700 });
    const events = new EventEmitter();
    const calls = [];
    const env = { PATH: folder, ANTHROPIC_API_KEY: key, OPENAI_API_KEY: key, APP_SECRET: secret };
    const providers = setup(context, { env, spawnImpl(cmd, args, options) {
        const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
        const call = { cmd, args, options, input: '', files: readdirSync(options.cwd) };
        calls.push(call);
        child.kill = () => { call.killed = true; child.emit('close', null); };
        child.stdin.on('data', chunk => { call.input += chunk; });
        child.stdin.on('end', () => {
            events.emit('started');
            if (!reply) return;
            if (id === 'codex') writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify(reply));
            else child.stdout.write(JSON.stringify({ structured_output: reply }));
            child.emit('close', 0);
        });
        return child;
    } });
    return { ...providers, events, calls, file };
}

test('Claude usa la sesión, sin herramientas ni secretos, y Codex ausente no queda disponible', async context => {
    const { cli, refresh, calls, file } = fakeCli(context, 'claude', answer);
    await refresh();
    assert.deepEqual(cli.map(provider => provider.available()), [true, false]);
    assert.deepEqual(await cli[0].ask(input), { ...answer, model: 'Claude Code' });
    const [call] = calls;
    assert.equal(call.args[call.args.indexOf('--model')+1], 'claude-haiku-5-5');
    assert.equal(call.cmd, file);
    assert.equal(call.options.shell, false);
    assert.equal(call.options.env.ANTHROPIC_API_KEY, undefined);
    assert.equal(call.options.env.APP_SECRET, undefined);
    assert.deepEqual(call.files, []);
    assert.equal(existsSync(call.options.cwd), false);
    assert.ok(!call.args.includes('--bare'));
    for (const flag of ['-p', '--strict-mcp-config', '--no-session-persistence', '--system-prompt', '--json-schema']) assert.ok(call.args.includes(flag));
    for (const flag of ['--tools', '--setting-sources']) assert.equal(call.args[call.args.indexOf(flag) + 1], '');
    assert.ok(!call.args.join(' ').includes(question));
    for (const part of [question, 'Hola', 'Saludos', input.callMe, '<datos>', input.month, '</datos>']) assert.ok(call.input.includes(part));
    rmSync(file);
    await refresh();
    assert.equal(cli[0].available(), false);
});

test('Claude rechaza una respuesta que incumple el esquema', async context => {
    const { cli } = fakeCli(context, 'claude', { ...answer, evidence: [1] });
    await assert.rejects(cli[0].ask(input), /respuesta inválida/);
});

test('cancelar detiene el proceso y limpia la carpeta temporal', async context => {
    const { cli, calls, events } = fakeCli(context, 'claude');
    const controller = new AbortController();
    const started = once(events, 'started');
    const pending = cli[0].ask({ ...input, signal: controller.signal });
    await started;
    controller.abort();
    await assert.rejects(pending, interrupted);
    assert.equal(calls[0].killed, true);
    assert.equal(existsSync(calls[0].options.cwd), false);
});

test('Codex usa solo lectura, sin configuración ni clave de API', async context => {
    const { cli, calls } = fakeCli(context, 'codex', answer);
    assert.deepEqual(await cli[1].ask(input), { ...answer, model: 'Codex' });
    const [{ args, options, files }] = calls;
    assert.deepEqual(files, []);
    assert.equal(options.env.OPENAI_API_KEY, undefined);
    assert.equal(args[args.indexOf('-m')+1], 'gpt-6-luna');
    assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only');
    for (const flag of ['--ignore-user-config', '--ignore-rules', '--ephemeral', 'features.shell_tool=false']) assert.ok(args.includes(flag));
});

test('keys from .secrets are used first and never exposed by status', async t => {
    const { openStore } = await import('../server/db.mjs');
    const { createAiProviders } = await import('../server/ai-providers.mjs');
    const store = openStore(':memory:'); t.after(() => store.db.close());
    const fake = 'gsk_prueba_falsa_desde_secrets_0123456789';
    let auth = null;
    const fetchImpl = async (url, options) => { auth = options.headers.Authorization; return new Response(JSON.stringify({ choices: [{ message: { content: 'Hola' } }] }), { status: 200 }); };
    const providers = createAiProviders({ store, secret: 'clave-de-prueba', fetchImpl, env: { GROQ_API_KEY: fake }, spawnImpl: () => { throw new Error('sin CLI'); } });
    const status = providers.keys.status();
    assert.deepEqual(status.groq, { configured: true, source: 'secrets' });
    assert.equal(status.openrouter.configured, false);
    assert.equal(status.cerebras, undefined);
    assert.doesNotMatch(JSON.stringify(status), /gsk_/);
    const groq = providers.fast.find(item => item.id === 'groq');
    assert.equal(groq.available(), true);
    assert.equal((await groq.ask({ question: '¿Qué es la inflación?', history: [], signal: new AbortController().signal })).answer, 'Hola');
    assert.equal(auth, 'Bearer ' + fake);
});
