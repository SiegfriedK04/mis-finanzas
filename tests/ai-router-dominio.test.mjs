import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createAiRouter } from '../server/ai-router.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';

test('las preguntas de casa siguen locales incluso en modo juego y queda un registro por respuesta', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const assistant = createOllamaAssistant({ store });
    createOllamaAssistant({ store });
    assistant.conversar = async () => ({ answer:'Hola', model:'Qwen' });
    const externo = { name:'Claude', ask:async () => ({ answer:'Hola' }) };
    const router = createAiRouter({ store, assistant, providers:{ cli:[externo], fast:[externo] }, gpu:async () => ({ ocupada:true }) });
    store.setSetting('equipos:alias', { tv:['Estivi'] });
    assert.equal(router.plan({ question:'¿Cómo va Estivi?', mode:'fast' }).route, 'local');
    for (const tema of 'música canción canciones cola lista Spotify Alexa Echo tele TV HDMI aire ventilador equipo encender apagar recordatorio alarma compras agenda'.split(' '))
        for (const mode of ['auto','fast']) assert.equal(router.plan({ question:'Analiza en profundidad ' + tema, mode }).route, 'local');
    for (const mode of ['auto','deep']) {
        const question = '¿Qué significa una cola de canciones?';
        const r = await store.asProfile('owner', () => router.ask({ profile:'owner', question, mode }));
        assert.equal(r.route, mode === 'auto' ? 'local' : 'cli');
    }
    assert.deepEqual(store.db.prepare('SELECT respondio FROM ai_desconocida ORDER BY id').all().map(r => r.respondio), ['Casita','claude']);
});
