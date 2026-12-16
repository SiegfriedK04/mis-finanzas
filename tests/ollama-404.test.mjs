import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';

for (const falla of [false,true]) test('Ollama renueva modelos y reintenta solo una vez, segundo fallo ' + falla, async t => {
    const store = openStore(':memory:'); store.setSetting('ollama:activo', true);
    t.after(() => store.db.close());
    store.setSetting('ollama:model', 'anterior');
    let sondas = 0;
    const chats = [];
    const assistant = createOllamaAssistant({ store, fetchImpl:async (url, init) => {
        if (url.endsWith('/tags')) return Response.json({ models:(++sondas === 1 ? ['anterior'] : ['anterior','otro','qwen3.5:9b']).map(name => ({ name })) });
        chats.push(JSON.parse(init.body).model);
        return falla || chats.length === 1 ? new Response('', { status:404 }) : Response.json({ message:{ content:'Hola.' } });
    } });
    const r = assistant.conversar({ question:'Hola', month:'2026-12' });
    if (falla) await assert.rejects(r, /No encuentro el modelo qwen3.5:9b en Ollama/);
    else assert.equal((await r).answer, 'Hola.');
    assert.deepEqual(chats, ['anterior','qwen3.5:9b']);
    assert.equal(sondas, 2);
});
