import test from 'node:test';
import assert from 'node:assert/strict';
import { paleta, NEUTRO, NEUTRO2 } from '../web/lib/paleta-cancion.js';

// carátula simulada: `n` píxeles de cada color [r, g, b]
const pixeles = (...partes) => Uint8ClampedArray.from(partes.flatMap(([color, n]) => Array.from({ length:n }, () => [...color, 255]).flat()));
const tono = hsl => Number(/hsl\((\d+)/.exec(hsl)[1]);

test('una carátula casi blanca con un cuadro azul da un fondo azul, no gris', () => {
    const [a, b] = paleta(pixeles([[245, 245, 242], 800], [[20, 24, 90], 200], [[12, 12, 14], 24]));
    assert.ok(tono(a) >= 220 && tono(a) <= 250, a);
    assert.match(a, / 34%\)$/);
    assert.match(b, / 22%\)$/);
});

test('los tonos cálidos de una carátula naranja se conservan con saturación suficiente', () => {
    const [a] = paleta(pixeles([[180, 110, 50], 600], [[90, 60, 40], 300], [[230, 220, 210], 124]));
    assert.ok(tono(a) >= 15 && tono(a) <= 40, a);
    assert.ok(Number(/ (\d+)%/.exec(a)[1]) >= 45, a);
});

test('una carátula en blanco y negro usa los colores neutros', () => {
    assert.deepEqual(paleta(pixeles([[250, 250, 250], 500], [[10, 10, 10], 500], [[128, 128, 128], 24])), [NEUTRO, NEUTRO2]);
});
