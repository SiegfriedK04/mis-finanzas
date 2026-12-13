import test from 'node:test';
import assert from 'node:assert/strict';
import { auth } from '../server/auth.mjs';
import { openStore } from '../server/db.mjs';

function escenario(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    let tiempo = 0;
    const acceso = auth(store, { now: () => tiempo });
    const cuenta = { user: 'prueba', password: 'solo para pruebas' };
    acceso.setup(cuenta);
    const entrar = (ip = '127.0.0.1', password = cuenta.password) => acceso.login({ ...cuenta, password }, ip);
    const fallar = () => assert.throws(() => entrar(undefined, 'error'), /Usuario o contraseña incorrectos/);
    return { entrar, fallar, avanzar: ms => tiempo += ms, store };
}

test('La espera empieza al cuarto fallo, llega a 60 segundos y se reinicia al entrar', t => {
    const { entrar, fallar, avanzar } = escenario(t);
    for (let i = 0; i < 3; i++) fallar();
    for (const segundos of [2, 4, 8, 16, 32, 60, 60]) {
        fallar();
        assert.throws(() => entrar(), { message: `Espera ${segundos} segundos antes de intentar de nuevo` });
        avanzar(segundos * 1000 - 1);
        assert.throws(() => entrar(), /Espera 1 segundo antes/);
        avanzar(1);
    }
    assert.ok(entrar());
    fallar();
    assert.ok(entrar());
});

test('La espera es por IP, evita consultar la cuenta y caduca tras 30 minutos sin fallos', t => {
    const { entrar, fallar, avanzar, store } = escenario(t);
    for (let i = 0; i < 4; i++) fallar();
    const lectura = t.mock.method(store, 'getSetting');
    avanzar(1000);
    assert.throws(() => entrar(), /Espera/);
    assert.equal(lectura.mock.callCount(), 0);
    assert.ok(entrar('::1'));
    avanzar(30 * 60e3 - 1000);
    fallar();
    assert.ok(entrar());
});
