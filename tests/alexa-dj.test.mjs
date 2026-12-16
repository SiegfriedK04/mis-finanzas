import test from 'node:test';
import assert from 'node:assert/strict';
import { createAlexa } from '../server/alexa.mjs';

test('La Echo recibe el DJ como orden de voz y valida el aparato y los 120 caracteres', async () => {
    const llamadas = [];
    const remote = {
        on() {}, init(_, listo) { listo(); },
        find: serial => serial === 'E1' && { serialNumber: serial, deviceFamily: 'ECHO' },
        sendSequenceCommand(serial, orden, texto, listo) {
            llamadas.push([serial, orden, texto]);
            listo(null, {});
        },
    };
    const alexa = createAlexa({ store: { getSetting() {}, setSetting() {} }, secret: 'prueba', env: {}, createRemote: () => remote });
    await alexa.login();
    assert.deepEqual(await alexa.textCommand('E1', 'pon el dj en spotify'), { ok: true });
    assert.deepEqual(llamadas[0], ['E1', 'textCommand', 'pon el dj en spotify']);
    await alexa.textCommand('E1', 'a'.repeat(120));
    await assert.rejects(alexa.textCommand('E1', 'a'.repeat(121)), /120/);
    await assert.rejects(alexa.textCommand('E1', '  '), /orden/);
    await assert.rejects(alexa.textCommand('TV', 'música'), /aparato/);
    assert.equal(llamadas.length, 2);
});
