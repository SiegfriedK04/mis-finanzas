import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';

const json = data => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });

test('si Ollama está cerrado, el asistente lo abre en segundo plano y vuelve a preguntar', async t => {
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true); t.after(() => store.db.close());
    let abierto = false, arranques = 0, chats = 0, descarga;
    const assistant = createOllamaAssistant({ store, startService: () => { arranques++; abierto = true; return true; },
        fetchImpl: async (url,opts) => {
            if (url.endsWith("/api/generate")) { descarga = JSON.parse(opts.body); return json({}); }
            if (!abierto) throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
            if (url.endsWith('/api/tags')) return json({ models: [{ name: 'qwen3:4b' }] });
            chats++;
            return json({ message: { content: JSON.stringify({ answer: 'Hola, aquí estoy.', evidence: [], recommendations: [], caveat: null }) } });
        } });
    const r = await assistant.ask({ question: '¿Qué me recomiendas hacer hoy?', month: '2026-12', skipRules: true });
    assert.equal(r.answer, 'Hola, aquí estoy.');
    assert.equal(arranques, 1);
    assert.equal(chats, 1);
    await assistant.activar(false);
    assert.deepEqual(descarga,{model:'qwen3:4b',keep_alive:0});
});

test('un error de Ollama que no es «cerrado» no intenta abrirlo', async t => {
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true); t.after(() => store.db.close());
    let arranques = 0;
    const assistant = createOllamaAssistant({ store, startService: () => { arranques++; return true; },
        fetchImpl: async () => new Response('fallo', { status: 500 }) });
    await assert.rejects(assistant.ask({ question: '¿Qué me recomiendas hacer hoy?', month: '2026-12', skipRules: true }), /error 500/);
    assert.equal(arranques, 0);
});

test('si el modelo elegido se borró, usa el preferido que sigue instalado', async () => {
    const { openStore } = await import('../server/db.mjs');
    const { createOllamaAssistant } = await import('../server/ollama-assistant.mjs');
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true);
    store.setSetting('ollama:model', 'qwen3:4b');
    const assistant = createOllamaAssistant({ store, env: {}, fetchImpl: async () => new Response(JSON.stringify({ models: [{ name: 'qwen3.5:9b' }] })) });
    const estado = await assistant.status();
    assert.equal(estado.ok, true);
    assert.equal(estado.model, 'qwen3.5:9b');
});
