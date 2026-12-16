import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/db.mjs';
import { createAiRouter } from '../server/ai-router.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { prepararRevision, taparMontos } from '../server/asistente/revision.mjs';

test('Tapa montos en dólares y balboas sin tocar otras cifras', () => {
    assert.equal(taparMontos('Gastaste $1,234.50 y B/. 20, aire a 24 grados'), 'Gastaste [monto] y [monto], aire a 24 grados');
    assert.equal(taparMontos('quedan 300 dólares'), 'quedan [monto]');
});

test('La revisión junta 👎, otro modelo y no entendidas en un archivo aparte', async t => {
    const store = openStore(':memory:');
    const dir = mkdtempSync(join(tmpdir(), 'revision-'));
    t.after(() => { store.db.close(); rmSync(dir, { recursive: true, force: true }); });
    const assistant = createOllamaAssistant({ store });
    assistant.conversar = async ({ question }) => ({ answer: 'Respuesta de Qwen: $50', model: 'Qwen de prueba', provider: 'Ollama' });
    const router = createAiRouter({ store, assistant });
    const ask = question => store.asProfile('gabriel', () => router.ask({ question, profile: 'gabriel' }));

    const vacia = prepararRevision({ db: store.db, dir });
    assert.equal(vacia.total, 0);
    assert.match(readFileSync(join(dir, vacia.archivo.replace('revisiones/', '')), 'utf8'), /Nada en este periodo/);

    await ask('cuánto gasté este mes');
    await ask('cuéntame algo raro sobre los pingüinos de la casa');
    const historial = router.history('gabriel');
    const primera = historial.find(m => m.role === 'assistant');
    router.feedback('gabriel', { messageId: primera.id, valor: 'mal', esperaba: 'el reporte completo de $10' });

    const r = prepararRevision({ db: store.db, dir });
    assert.ok(r.total >= 1);
    assert.match(r.archivo, /^revisiones\/asistente-\d{4}-\d{2}-\d{2}-\d{4}\.md$/);
    const texto = readFileSync(join(dir, r.archivo.replace('revisiones/', '')), 'utf8');
    assert.match(texto, /## Marcadas con 👎/);
    assert.match(texto, /## No entendidas por Casita/);
    assert.doesNotMatch(texto, /\$\s?\d/);
});
