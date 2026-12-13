import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as esperar } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { SECTIONS } from '../web/lib/secciones.js';
import { api, modeloDePrueba, poblar } from './capturas-datos.mjs';

// Datos planos para probar las reglas sin navegador.
export function revisar(cajas, ancho = 390) {
    const problemas = [];
    const filas = new Map();
    for (const c of cajas) {
        if (c.oculto) continue;
        const anotar = (tipo, medida) => problemas.push({ tipo, selector: c.selector, texto: c.texto, medida });
        if (!c.desplazable && (c.left < -0.5 || c.right > ancho + 0.5)) {
            anotar('Desborde', `x = ${c.left} a ${c.right} px (pantalla de ${ancho} px)`);
        }
        if (c.etiqueta && c.texto && c.clientWidth && (c.scrollWidth > c.clientWidth + 1 || c.elipsis)) {
            anotar('Texto cortado', `${c.scrollWidth} px en ${c.clientWidth} px${c.elipsis ? ' (elipsis)' : ''}`);
        }
        if (c.boton && c.height < 40) anotar('Botón pequeño', `${c.height} px de alto`);
        if (c.pregunta && c.scrollHeight > c.clientHeight + 2) {
            anotar('Pregunta cortada', `${c.scrollHeight} px en ${c.clientHeight} px de alto`);
        }
        if (c.fila != null && c.texto) {
            const previos = filas.get(c.fila) || [];
            for (const p of previos) {
                const x = Math.min(c.right, p.right) - Math.max(c.left, p.left);
                const y = Math.min(c.bottom, p.bottom) - Math.max(c.top, p.top);
                if (x > 0 && y > 0) anotar('Encimado', `${+x.toFixed(2)} × ${+y.toFixed(2)} px con ${p.selector} «${p.texto}»`);
            }
            previos.push(c);
            filas.set(c.fila, previos);
        }
    }
    return problemas;
}

// Esta función se ejecuta en Chrome y no depende del entorno Node.
function medir() {
    const cajas = [];
    const ids = new Map();
    const recortar = s => s?.replace(/\s+/g, ' ').trim().slice(0, 100) || '';
    function selector(el) {
        const partes = [];
        while (el && el !== document.body) {
            if (el.id) { partes.unshift('#' + CSS.escape(el.id)); break; }
            const clase = [...el.classList].find(c => !c.startsWith('svelte-'));
            partes.unshift(el.localName + (clase ? '.' + CSS.escape(clase) : '') +
                (el.parentElement?.childElementCount > 1 ? ':nth-child(' + ([...el.parentElement.children].indexOf(el) + 1) + ')' : ''));
            el = el.parentElement;
        }
        return partes.join(' > ');
    }
    const dialogo = document.querySelector('.sheet[role=dialog], .screen[role=dialog]');
    for (const el of (dialogo || document.body).querySelectorAll('*')) {
        if (!(el instanceof HTMLElement || el instanceof SVGSVGElement) || el.closest('.rail:not(.open)') ||
            !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const css = getComputedStyle(el);
        const padre = el.parentElement;
        const fila = padre.matches('header,.row');
        if (fila && !ids.has(padre)) ids.set(padre, ids.size);
        let desplazable = false;
        for (let p = padre; p && p !== document.body; p = p.parentElement) {
            if (p.scrollWidth > p.clientWidth && /^(auto|scroll)$/.test(getComputedStyle(p).overflowX)) {
                desplazable = true;
                break;
            }
        }
        const boton = el.matches('button,[role=button],[role=tab],a.btn,input[type=submit],input[type=button]');
        const etiqueta = boton || el.matches('h1,h2,h3,h4,h5,h6,label,.chip,.badge,.title,.label,.eyebrow,.tabs a,.subtabs a,[role=heading]') ||
            css.textOverflow === 'ellipsis';
        const pregunta = el.matches('.composer textarea') && el.value.length > 0;
        if (!fila && !etiqueta && !pregunta && (desplazable || (rect.left >= 0 && rect.right <= 390))) continue;
        const texto = recortar(pregunta ? el.value : el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt'));
        cajas.push({
            selector: selector(el), texto, desplazable, etiqueta, pregunta,
            boton: boton && !el.matches(':disabled,[aria-disabled=true]') && css.pointerEvents !== 'none',
            fila: fila ? ids.get(padre) : null,
            elipsis: css.textOverflow === 'ellipsis' && css.overflowX !== 'visible' && el.scrollWidth > el.clientWidth,
            ...rect.toJSON(), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
            scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
        });
    }
    return cajas;
}

const host = '127.0.0.1';
async function arrancar(dir, modelo) {
    // Esperar el anuncio de este hijo evita enviar datos a otro servidor si 4310 está ocupado.
    for (let port = 4310; port < 4330; port++) {
        const url = `http://${host}:${port}`;
        const hijo = spawn(process.execPath, ['server/index.mjs'], {
            windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
            env: { SystemRoot: process.env.SystemRoot, TEMP: dir, TMP: dir, HOME: dir, USERPROFILE: dir,
                DATA_DIR: dir, APP_SECRET: randomUUID(), SYNC_MINUTES: '0', HOST: host, PORT: String(port),
                OLLAMA_URL: `http://${host}:${modelo.address().port}` },
        });
        const fin = once(hijo, 'close');
        let ocupado = false;
        hijo.stderr.on('data', b => { if (b.includes('EADDRINUSE')) ocupado = true; });
        const salida = createInterface({ input: hijo.stdout });
        const limite = setTimeout(() => hijo.kill(), 20000);
        try {
            for await (const linea of salida) {
                if (linea.includes('Casita Hub en ' + url + ' ')) return { url, hijo, fin };
            }
            await fin;
            if (!ocupado) throw Error('No arrancó la copia temporal de Casita Hub');
        } finally { clearTimeout(limite); }
    }
    throw Error('No hay puerto libre entre 4310 y 4329');
}

function* pantallas() {
    yield { ruta: 'entretenimiento?vista=ahora', nombre: 'cancion-con-letra', cancion: true, letra: true };
    yield { ruta: 'resumen', nombre: 'cancion-letra-larga', cancion: true, letra: 'larga' };
    yield { ruta: 'resumen', nombre: 'cancion-aparatos', cancion: true, aparatos: true };
    yield { ruta: 'resumen', nombre: 'cancion-sin-letra', cancion: true };
    for (const pagina of SECTIONS.flatMap(s => s.pages)) {
        const vistas = pagina === 'gastos' ? ['resumen', 'movimientos', 'fijos', 'revisar'] :
            pagina === 'entretenimiento' ? ['ahora', 'series', 'peliculas', 'estrenos', 'pedidos', 'descargas'] : [''];
        const modos = ['ingresos', 'presupuesto', 'gastos'].includes(pagina) ? ['rapida', 'detallada'] : [''];
        for (const vista of vistas) for (const modo of modos) {
            const ruta = pagina + (vista ? '?vista=' + vista : '');
            const nombre = [pagina, vista, modo].filter(Boolean).join('-');
            yield { ruta, nombre, modo };
            if (pagina === 'gastos' && ['resumen','movimientos'].includes(vista)) {
                for (const periodo of ['Semana', 'Año']) yield { ruta, nombre: nombre + '-' + periodo.toLowerCase(), modo, periodo };
            }
        }
    }
    yield { ruta: 'uso-ia', nombre: 'uso-ia-personal', personal: true };
    yield { ruta: 'resumen', nombre: 'chat-flotante', chat: true };
    yield { ruta: 'resumen', nombre: 'chat-resumenes', chat: true, resumenes: true };
}

async function simularSpotify(page, letra) {
    const portada = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
        <linearGradient id="cielo" x2="0" y2="1"><stop stop-color="#442670"/><stop offset="1" stop-color="#ff8759"/></linearGradient>
        <rect width="600" height="600" fill="url(#cielo)"/><circle cx="300" cy="315" r="150" fill="#ffdc91"/>
        <path d="M0 345 Q150 290 300 360 T600 340 V600 H0Z" fill="#382b68"/>
        <path d="M0 430 Q160 520 300 430 T600 440 V600 H0Z" fill="#161936"/></svg>`;
    const datos = {
        status: { configured: true, connected: true },
        devices: [],
        targets: { devices: [{ id: 'uno', name: 'Echo Dot', active: true }, { id: 'dos', name: 'Oficina', shared: true }],
            echos: [{ serial: 'uno', name: 'Echo Dot' }, { serial: 'tres', name: 'Cocina' }],
            tvs: [{ id: 'tv.lg', name: 'Sala', online: true }] },
        'now-playing': { uri: 'spotify:track:prueba', title: 'La última luz', artists: ['Mar de fondo'], album: 'Horizonte',
            image: '/api/spotify/portada.svg', durationMs: 190000, progressMs: 33000, playing: true,
            device: { id: 'uno', name: 'Echo Dot', volume: 42 } },
        lyrics: { synced: letra ? '[00:04] Baja la tarde\n[00:30] El cielo se vuelve coral\n[00:45] Las olas nos siguen\n[01:00] Camino de casa' : null,
            plain: null, instrumental: false }
    };
    if (letra === 'larga') datos.lyrics.synced = [
        '[00:01] We left the station just before the morning rain',
        '[00:12] All the little boats are coming back across the bay',
        '[00:30] I saved a little patch of sunlight for the long way home',
        '[00:45] The windows of the houses turned from blue to gold',
        '[01:00] We walked until the stars came out above the water'
    ].join('\n');
    await page.route('**/api/alexa/music', route => route.fulfill({ json: {} }));
    return page.route('**/api/spotify/**', route => {
        const recurso = new URL(route.request().url()).pathname.split('/').pop();
        if (recurso === 'transfer') {
            const d = datos.targets.devices.find(d => d.id === route.request().postDataJSON().deviceId);
            Object.assign(datos['now-playing'], { device: d, shared: !!d.shared });
        }
        if (recurso === 'portada.svg') return route.fulfill({ contentType: 'image/svg+xml', body: portada });
        return route.fulfill({ json: datos[recurso] ?? {} });
    });
}

async function mostrar(page, pantalla, mode) {
    const { ruta, modo, periodo, chat, resumenes } = pantalla;
    // Una navegación completa reinicia los filtros y aplica las preferencias antes de medir.
    await page.goto('about:blank');
    await page.unroute('**/api/spotify/**');
    await page.unroute('**/api/alexa/music');
    if (pantalla.cancion) await simularSpotify(page, pantalla.letra);
    await api(page.request, 'profile', { mode, detailed: modo === 'detallada', views: {} }, 'PATCH');
    await page.goto('/#' + ruta);
    await page.locator(`html[data-mode="${mode}"] main`).waitFor();
    if (pantalla.cancion) {
        await page.getByRole('button', { name: 'Abrir la canción' }).click();
        const dialogo = page.getByRole('dialog', { name: 'Canción en reproducción' });
        await dialogo.locator('.cover').evaluate(img => img.decode());
        if (pantalla.letra === 'larga') await dialogo.locator('.line.now').filter({ hasText: 'I saved' }).waitFor();
        else if (pantalla.letra) await dialogo.locator('.line.now').filter({ hasText: 'El cielo se vuelve coral' }).waitFor();
        else await dialogo.getByText('No se encontró la letra de esta canción.').waitFor();
    }
    if (modo) await page.locator('.views button[aria-pressed=true]').filter({ hasText: modo === 'rapida' ? 'Rápida' : 'Detallada' }).waitFor();
    if (periodo) await page.getByRole('button', { name: periodo, exact: true }).click();
    if (pantalla.personal) await page.getByRole('button', { name: 'Solo yo' }).click();
    if (ruta.startsWith('gastos?vista=revisar')) await page.locator('.drafts').waitFor();
    if (chat) {
        await page.getByRole('button', { name: 'Abrir asistente', exact: true }).click();
        if (resumenes) await page.getByRole('tab', { name: 'Resúmenes' }).click();
    }
    if ((chat && !resumenes) || ruta === 'asistente') {
        await page.getByText('Resumen de la semana', { exact: false }).first().waitFor();
        await page.locator('.composer textarea').fill('¿Qué pagos debería priorizar esta semana si quiero reservar suficiente dinero para terminar los proyectos de la terraza y la biblioteca, hacer las compras del mes y cubrir también los servicios del hogar sin pasarme del presupuesto?');
    }
    await page.waitForTimeout(350);
    if (pantalla.cancion) {
        const dialogo = page.getByRole('dialog', { name: 'Canción en reproducción' });
        const visibles = await dialogo.locator('.cover, .times, input[type=range], button:not(dialog *)').evaluateAll(elementos =>
            elementos.every(el => {
                const rect = el.getBoundingClientRect();
                if (el.matches('button') && (rect.width < 40 || rect.height < 40)) return false;
                if (el.matches('.line:not(.now)')) return true;
                return [rect.top + 1, rect.bottom - 1].every(y =>
                    el.contains(document.elementFromPoint(rect.left + rect.width / 2, y)));
            }));
        if (!visibles) throw Error('Carátula, tiempos o controles recortados o demasiado pequeños');
        if (pantalla.letra === 'larga') {
            await page.waitForFunction(() => {
                const centro = el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
                return Math.abs(centro(document.querySelector('.lyrics .now')) - centro(document.querySelector('.lyrics'))) < 2;
            });
            await dialogo.locator('.line').evaluateAll(lineas => {
                let fin = -Infinity;
                for (const linea of lineas) {
                    const rango = document.createRange();
                    rango.selectNodeContents(linea);
                    const texto = rango.getBoundingClientRect(), caja = linea.getBoundingClientRect();
                    if (rango.getClientRects().length < 2 || texto.top < fin || texto.top < caja.top || texto.bottom > caja.bottom)
                        throw Error('Verso sin salto de línea, encimado o fuera de su botón');
                    fin = texto.bottom;
                }
            });
        }
        if (pantalla.aparatos) {
            const abrir = dialogo.getByRole('button', { name: 'Elegir dónde suena' });
            const caja = await abrir.boundingBox();
            assert.ok(caja.width >= 44 && caja.height >= 44);
            await abrir.click();
            await dialogo.getByText('Sonando aquí', { exact: false }).waitFor();
            assert.equal(await dialogo.locator('dialog button').filter({ hasText: 'Echo Dot' }).count(), 1);
        }
    }
    await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo({ top: 0, behavior: 'instant' });
    });
}

async function probarDestinos(page) {
    const hoja = page.getByRole('dialog', { name: 'Elegir dónde suena' });
    for (const [nombre, ruta, cuerpo] of [
        ['Oficina', 'spotify/transfer', { deviceId: 'dos', shared: true }],
        ['Echo Dot', 'spotify/transfer', { deviceId: 'uno', shared: false }],
        ['Sala', 'spotify/tv', { entityId: 'tv.lg', uri: 'spotify:track:prueba' }],
        ['Cocina', 'alexa/music', { serial: 'tres', phrase: 'La última luz de Mar de fondo' }]
    ]) {
        if (!await hoja.isVisible()) await page.getByRole('button', { name: 'Elegir dónde suena' }).click();
        const solicitud = page.waitForRequest('**/api/' + ruta);
        await hoja.getByRole('button', { name: new RegExp(nombre) }).click();
        const req = await solicitud;
        assert.equal(req.method(), 'POST');
        assert.deepEqual(req.postDataJSON(), cuerpo);
        await hoja.waitFor({ state: 'hidden' });
        if (ruta === 'spotify/transfer') await page.locator('.where b').filter({ hasText: nombre }).waitFor();
    }
}

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function comparar(base, archivo, png) {
    try {
        const anterior = await readFile(join(base, archivo));
        return anterior.length !== png.length || hash(anterior) !== hash(png);
    } catch (error) {
        if (error.code === 'ENOENT') return true;
        throw error;
    }
}

async function recorrer(contexto, url, destino, base) {
    // Evitar la inspección de procesos, cuotas y red de la PC durante la prueba.
    await contexto.route('**/*', route => {
        const { origin, pathname } = new URL(route.request().url());
        if (origin !== url) return route.abort();
        if (pathname === '/api/ai/team') return route.fulfill({ json: {
            agents: ['Codex', 'Claude'].map(name => ({ name, id: name.toLowerCase(), kind: 'agente',
                plan: 'Plan de prueba', windows: [{ id: '5h', usedPercent: 32 }] })),
            resets: [], announced: {}, checkedAt: Date.now(),
        } });
        if (pathname === '/api/network') return route.fulfill({ json: { connected: false } });
        return route.continue();
    });
    const page = await contexto.newPage();
    page.setDefaultTimeout(8000);
    const lineas = [], cambios = [];
    const escapar = s => s.replaceAll('|', '\\|').replaceAll('\n', ' ');
    let total = 0, cantidad = 0;
    for (const [tema, mode] of [['claro', 'light'], ['oscuro', 'dark']]) {
        await mkdir(join(destino, tema));
        for (const pantalla of pantallas()) {
            const archivo = tema + '/' + pantalla.nombre + '.png';
            try {
                await mostrar(page, pantalla, mode);
                const problemas = revisar(await page.evaluate(medir));
                const png = await page.screenshot({ path: join(destino, archivo), fullPage: !pantalla.chat && !pantalla.cancion, animations: 'disabled' });
                if (pantalla.aparatos) await probarDestinos(page);
                if (base && await comparar(base, archivo, png)) cambios.push(archivo);
                cantidad++;
                total += problemas.length;
                console.log(archivo, problemas.length);
                for (const p of problemas) {
                    lineas.push('| ' + [`[${pantalla.nombre}](${archivo})`, tema, p.tipo, p.selector, p.texto || '—', p.medida].map(escapar).join(' | ') + ' |');
                }
            } catch (error) { throw Error(archivo + ' · ' + error.message); }
        }
    }
    const resumen = `${total} problemas en ${cantidad} capturas revisadas.`;
    const informe = ['# Revisión visual · 390 × 844', '', resumen, ''];
    if (base) informe.push('## Pantallas nuevas o distintas', '', ...(cambios.length ? cambios.map(a => `- [${a}](${a})`) : ['Sin cambios.']), '');
    if (total) informe.push('## Problemas', '', '| Página | Tema | Problema | Selector | Texto | Medida |', '|---|---|---|---|---|---|', ...lineas);
    await writeFile(join(destino, 'informe.md'), informe.join('\n') + '\n');
    console.log(resumen, join(destino, 'informe.md'));
    return total ? 1 : 0;
}

async function ejecutar() {
    const { values: { base } } = parseArgs({ options: { base: { type: 'string' } } });
    if (base) await access(join(resolve(base), 'informe.md'));
    await access('dist/index.html').catch(() => { throw Error('Falta compilar la app con npm run build'); });
    const { chromium } = await import('playwright-core');
    const dir = await mkdtemp(join(tmpdir(), 'casita-capturas-'));
    const modelo = modeloDePrueba();
    let app, navegador;
    const detener = () => { app?.hijo.kill(); navegador?.close().catch(() => {}); };
    process.once('SIGINT', detener);
    process.once('SIGTERM', detener);
    try {
        modelo.listen(0, host);
        await once(modelo, 'listening');
        app = await arrancar(dir, modelo);
        navegador = await chromium.launch({
            executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
            headless: true, handleSIGINT: false, handleSIGTERM: false,
        });
        const contexto = await navegador.newContext({ baseURL: app.url, viewport: { width: 390, height: 844 },
            deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-PA', serviceWorkers: 'block' });
        await poblar(contexto.request);
        const destino = join('capturas', new Date().toISOString().replaceAll(':', '-'));
        await mkdir(destino, { recursive: true });
        return await recorrer(contexto, app.url, destino, base);
    } finally {
        process.off('SIGINT', detener);
        process.off('SIGTERM', detener);
        app?.hijo.kill();
        modelo.close();
        modelo.closeAllConnections();
        try { await Promise.all([app?.fin, navegador?.close()]); }
        finally { await rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
    }
}

if (import.meta.main) ejecutar().then(code => { process.exitCode = code; }).catch(error => {
    console.error('No se completaron las capturas:', error.message);
    process.exitCode = 1;
});
