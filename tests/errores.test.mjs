import test from 'node:test';
import assert from 'node:assert/strict';
import { describirRechazo } from '../server/errores.mjs';

test('El rechazo sin atrapar anota clase y mensaje en una línea, sin credenciales', () => {
    const linea = describirRechazo(Object.assign(new TypeError('falló con Bearer abc123 y token=thinqpat_' + 'x'.repeat(40) + '\nen C:\\Users\\usuario\\x'), {}));
    assert.match(linea, /· TypeError: falló con/);
    assert.doesNotMatch(linea, /abc123|thinqpat_|gabri|\n/);
    assert.match(describirRechazo(new Error('correo a persona@ejemplo.com con ' + 'a'.repeat(50))), /\[omitido\]/);
    assert.doesNotMatch(describirRechazo(new Error('correo a persona@ejemplo.com')), /ejemplo/);
    assert.match(describirRechazo('texto simple'), /· Valor: texto simple/);
    assert.match(describirRechazo({ clave: 'secreta' }), /· Objeto$/);
    assert.match(describirRechazo(undefined), /· Vacío$/);
    assert.ok(describirRechazo(new Error('x'.repeat(10) + ' ' + 'palabra '.repeat(100))).length < 260);
});
