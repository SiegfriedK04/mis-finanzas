import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createHomeAssistant } from '../server/home-assistant.mjs';

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('Ollama assistant receives calculated context and validates structured answers', async () => {
    const store = openStore(':memory:'), supermarket = store.categoryByName('Supermercado').id;
    store.setBudget(supermarket, 500);
    store.addExpense({ date: '2026-12-02', amount: 120, vendor: 'PriceSmart', category_id: supermarket });
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
        calls.push({ url, options });
        if (url.endsWith('/api/tags')) { return reply({ models: [{ name: 'qwen3:4b' }] }); }
        const payload = JSON.parse(options.body);
        assert.equal(payload.model, 'qwen3:4b');
        assert.equal(payload.think, false);
        assert.match(payload.messages[1].content, /"total":120/);
        assert.match(payload.messages[1].content, /"remaining_days":/);
        return reply({ message: { content: JSON.stringify({ answer: 'Has utilizado parte del presupuesto de supermercado.', evidence: ['$120 gastados de $500'], recommendations: ['Mantén el ritmo actual.'], caveat: null }) } });
    };
    const assistant = createOllamaAssistant({ store, fetchImpl });
    assert.equal((await assistant.status()).ok, true);
    const result = await assistant.ask({ question: '¿Cómo va mi presupuesto?', month: '2026-12' });
    assert.equal(result.answer, 'Has utilizado parte del presupuesto de supermercado.');
    assert.deepEqual(result.evidence, ['$120 gastados de $500']);
    assert.equal(calls.length, 2);
});

test('assistant prepares and confirms today payments without Ollama', async () => {
    const store = openStore(':memory:'), today = new Date().toLocaleDateString('en-CA');
    store.saveRecurring({ kind: 'bill', name: 'Agua', amount: 25, cadence: 'monthly', next_due: today });
    store.saveRecurring({ kind: 'bill', name: 'Internet', amount: 60, cadence: 'monthly', next_due: today });
    const assistant = createOllamaAssistant({ store, fetchImpl: async () => { throw new Error('Ollama apagado'); } });
    const preview = await assistant.ask({ question: 'Marca todos los pagos de hoy como pagados.', month: today.slice(0, 7) });
    assert.equal(preview.model, 'Acción local');
    assert.equal(preview.action.count, 2);
    assert.equal(preview.action.total, 85);
    const result = store.payRecurringToday();
    assert.equal(result.count, 2);
    assert.equal(store.expenses({ month: today.slice(0, 7) }).filter(x => x.source === 'recurring').length, 2);
});

test('Home Assistant keeps its token sealed, lists devices and requires confirmation', async () => {
    const store = openStore(':memory:'), calls = [];
    const fetchImpl = async (url, options = {}) => {
        calls.push({ url, options });
        assert.match(options.headers?.Authorization || '', /^Bearer /);
        if (url.endsWith('/api/')) { return reply({ message: 'API running.' }); }
        if (url.endsWith('/api/states')) { return reply([
            { entity_id: 'light.sala', state: 'off', attributes: { friendly_name: 'Luz de la sala' } },
            { entity_id: 'media_player.echo_sala', state: 'idle', attributes: { friendly_name: 'Echo de la sala' } },
            { entity_id: 'automation.private', state: 'on', attributes: { friendly_name: 'No exponer' } },
        ]); }
        if (url.includes('/api/services/')) { return reply([]); }
        return reply({}, 404);
    };
    const hub = createHomeAssistant({ store, secret: 'test-secret', fetchImpl });
    await hub.connect({ url: 'http://homeassistant.local:8123', token: 'token-de-larga-duracion-123456', alexa_entity: 'media_player.echo_sala' });
    assert.equal(JSON.stringify(store.getSetting('homeAssistant')).includes('token-de-larga-duracion'), false);
    assert.equal((await hub.status()).ok, true);
    const entities = await hub.entities();
    assert.deepEqual(entities.map(item => item.id), ['media_player.echo_sala', 'light.sala']);
    await assert.rejects(hub.act({ entity_id: 'light.sala', action: 'turn_on' }), /Confirma/);
    await hub.act({ entity_id: 'light.sala', action: 'turn_on', confirmed: true });
    await hub.alexa({ command: 'apaga las luces de la sala', confirmed: true });
    assert.ok(calls.some(call => call.url.endsWith('/api/services/light/turn_on')));
    assert.ok(calls.some(call => call.url.endsWith('/api/services/alexa_devices/send_text_command')));
});

test('Home Assistant accepts only local or private Tailscale addresses', async () => {
    const store = openStore(':memory:'), fetchImpl = async () => reply({ message: 'API running.' });
    const hub = createHomeAssistant({ store, secret: 'test-secret', fetchImpl });
    await assert.rejects(hub.connect({ url: 'https://home.example.com', token: 'token-de-larga-duracion-123456' }), /red local o Tailscale/);
    await assert.rejects(hub.connect({ url: 'http://admin:secret@homeassistant.local:8123', token: 'token-de-larga-duracion-123456' }), /usuario ni contraseña/);
    await hub.connect({ url: 'https://homeassistant.tail-demo.ts.net', token: 'token-de-larga-duracion-123456' });
    assert.equal(hub.publicConfig().url, 'https://homeassistant.tail-demo.ts.net');
});
