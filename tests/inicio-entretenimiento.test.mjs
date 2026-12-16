import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from 'svelte/compiler';

// Ejecuta el módulo puro del componente sin montar la interfaz ni duplicar los cálculos.
const fuente = await readFile(new URL('../web/components/InicioEntretenimiento.svelte', import.meta.url), 'utf8');
const { start, end } = parse(fuente, { modern: true }).module.content;
const { biblioteca, sonido } = await import('data:text/javascript,' + encodeURIComponent(fuente.slice(start, end)));

test('Jellyfin usa porcentajes, redondea y limita a cuatro pendientes', async () => {
    const lista = await biblioteca(ruta => {
        assert.equal(ruta, '/api/media/jellyfin/resume');
        return [37.6, -5, 109, undefined, 80].map(progress => ({ progress }));
    });
    assert.deepEqual(lista.map(item => item.progress), [38, 0, 100, 0]);
});

test('solo consulta novedades si la lista de pendientes llegó vacía', async () => {
    const rutas = [];
    assert.deepEqual(await biblioteca(ruta => { rutas.push(ruta); return null; }), []);
    const lista = await biblioteca(ruta => {
        rutas.push(ruta);
        return ruta.endsWith('/resume') ? [] : [{ title: 'Estreno' }];
    });
    assert.deepEqual(rutas, ['resume', 'resume', 'latest'].map(r => '/api/media/jellyfin/' + r));
    assert.deepEqual(lista, [{ title: 'Estreno', progress: 0 }]);
});

test('Spotify tiene prioridad y solo se conserva la pausa solicitada en Inicio', async () => {
    const pista = { title: 'Canción', artists: ['A', 'B'], playing: true, device: { name: 'Sala' } };
    const activa = await sonido(ruta => {
        if (ruta === '/api/alexa/status') return { connected: true };
        assert.equal(ruta, '/api/spotify/now-playing');
        return pista;
    });
    assert.equal(activa.artist, 'A, B');
    assert.equal(activa.device, 'Sala');
    const get = ruta => ruta.includes('spotify') ? { ...pista, playing: false } : null;
    assert.equal(await sonido(get), null);
    assert.equal((await sonido(get, activa)).playing, false);
});

test('Alexa busca el aparato que suena aunque otro esté sin conexión o falle', async () => {
    const respuestas = {
        '/api/spotify/now-playing': { playing: false, title: 'Otra' },
        '/api/alexa/status': { connected: true },
        '/api/alexa/devices': [{ serial: 'X', online: false }, { serial: 'Y', online: true }, { serial: 'A+B', online: true, name: 'Sala' }],
        '/api/alexa/now-playing?serial=Y': null,
        '/api/alexa/now-playing?serial=A%2BB': { title: 'Radio', state: 'PLAYING' },
        // sin carátula de Alexa, se busca en Spotify por el nombre de la Echo
        '/api/spotify/now-playing?device=Sala': null
    };
    const get = ruta => { assert.ok(ruta in respuestas); return respuestas[ruta]; };
    const activa = await sonido(get);
    assert.equal(activa.serial, 'A+B');
    assert.equal(activa.device, 'Sala');
    respuestas['/api/alexa/now-playing?serial=A%2BB'].state = 'PAUSED';
    assert.equal(await sonido(get), null);
    assert.equal((await sonido(get, activa)).playing, false);
});
