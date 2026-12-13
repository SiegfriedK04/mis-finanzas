// Formato de las respuestas del asistente: viñetas, pasos, negritas y resumen, sin HTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blocks } from '../web/lib/formato.js';

test('respuesta directa, viñetas, preguntas y resumen quedan en bloques separados', () => {
    const result = blocks('Para 3 días calcula **$450 a $600** en total.\n\n- Hotel: $70 por noche\n- Comida: $40 al día\n\nPara afinarlo, dime:\n- ¿Irán en carro?\n- ¿Qué actividades quieren?\n\nResumen: alcanza con $600.');
    assert.deepEqual(result.map(block => block.type), ['paragraph', 'list', 'paragraph', 'list', 'summary']);
    assert.deepEqual(result[0].parts.find(part => part.bold), { text: '$450 a $600', bold: true });
    assert.equal(result[1].items.length, 2);
    assert.equal(result[3].items[0][0].text, '¿Irán en carro?');
    assert.equal(result[4].parts[0].text, 'alcanza con $600.');
});

test('listas numeradas, títulos y texto sin formato', () => {
    const result = blocks('## Pasos:\n1. Reserva\n2) Paga');
    assert.equal(result[0].type, 'heading');
    assert.equal(result[0].parts[0].text, 'Pasos');
    assert.equal(result[1].ordered, true);
    assert.equal(result[1].items.length, 2);
    assert.deepEqual(blocks('Hola\nmundo'), [{ type: 'paragraph', parts: [{ text: 'Hola', bold: false }, { text: ' ', bold: false }, { text: 'mundo', bold: false }] }]);
});

test('el HTML del modelo se queda como texto', () => {
    const [block] = blocks('<img src=x onerror=alert(1)> **ok**');
    assert.equal(block.parts[0].text, '<img src=x onerror=alert(1)> ');
});

test('las fuentes se vuelven enlaces https; lo demás queda como texto', async () => {
    const { inline } = await import('../web/lib/formato.js');
    const parts = inline('Ver [Copa Airlines](https://www.copaair.com/es-pa/) y https://www.booking.com/hotel/pa/x.html. Nada de [esto](http://inseguro.com) ni javascript:alert(1)');
    const links = parts.filter(part => part.href);
    assert.deepEqual(links.map(part => [part.text, part.href]), [['Copa Airlines', 'https://www.copaair.com/es-pa/'], ['booking.com', 'https://www.booking.com/hotel/pa/x.html']]);
    assert.ok(parts.some(part => !part.href && part.text.includes('[esto](http://inseguro.com)')));
    assert.ok(!parts.some(part => part.href?.startsWith('javascript')));
});
