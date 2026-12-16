import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as esperar } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { SECTIONS, WIDTHS } from '../web/lib/secciones.js';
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
    yield { ruta: 'dispositivos?equipo=tv.lg', nombre: 'dispositivos' };
    yield { ruta: 'dispositivos?equipo=aire', nombre: 'aire' };
    yield { ruta: 'ajustes?grupo=equipos', nombre: 'ajustes-equipos' };
    yield { ruta: 'ajustes?grupo=ia', nombre: 'ajustes-ia' };
    yield { ruta: 'ajustes?grupo=inicio', nombre: 'ajustes-inicio' };
    yield { ruta: 'ajustes?grupo=avisos', nombre: 'ajustes-avisos' };
    yield { ruta: 'entretenimiento?vista=ahora', nombre: 'cancion-con-letra', cancion: true, letra: true };
    yield { ruta: 'resumen', nombre: 'cancion-letra-larga', cancion: true, letra: 'larga' };
    yield { ruta: 'resumen', nombre: 'cancion-aparatos', cancion: true, aparatos: true };
    yield { ruta: 'resumen', nombre: 'cancion-sin-letra', cancion: true };
    yield { ruta: 'entretenimiento?vista=ahora', nombre: 'musica-ultima', ultima: true };
    for (const pagina of SECTIONS.flatMap(s => s.pages)) {
        const vistas = pagina === 'gastos' ? ['resumen', 'movimientos', 'fijos', 'revisar'] :
            pagina === 'entretenimiento' ? ['ahora', 'series', 'peliculas', 'estrenos', 'pedidos', 'descargas'] : [''];
        const modos = ['ingresos', 'presupuesto', 'gastos'].includes(pagina) ? ['rapida', 'detallada'] : [''];
        for (const vista of vistas) for (const modo of modos) {
            const ruta = pagina + (vista ? '?vista=' + vista : '');
            const nombre = [pagina, vista, modo].filter(Boolean).join('-');
            yield { ruta, nombre: pagina === 'dispositivos' ? 'hogar' : nombre, modo };
            if (pagina === 'gastos' && ['resumen','movimientos'].includes(vista)) {
                for (const periodo of ['Semana', 'Año']) yield { ruta, nombre: nombre + '-' + periodo.toLowerCase(), modo, periodo };
            }
        }
    }
    yield { ruta: 'uso-ia', nombre: 'uso-ia-personal', personal: true };
    yield { ruta: 'resumen', nombre: 'chat-flotante', chat: true };
    yield { ruta: 'resumen', nombre: 'chat-resumenes', chat: true, resumenes: true };
}

// Solo en el navegador temporal. Ninguna orden se envía a un equipo.
async function simularCasa(contexto, url) {
    const tv = (id, name, online, model) => ({
        id, name, model, online, type: 'DEVICE_TV', source: 'local', remote: true,
        wake_available: true, auto_launch: online, state: online ? 'En línea' : 'Apagada',
        readings: [], actions: []
    });
    const aire = (id, name, on) => ({
        id, name, type: 'DEVICE_AIR_CONDITIONER', type_name: 'Aire acondicionado',
        online: true, state: on ? 'Encendido' : 'Apagado',
        readings: on ? Object.entries({ Temperatura: 25, 'Temperatura objetivo': 23, Humedad: '62 %',
            Modo: 'Enfriar', Ventilador: 'Baja', Oscilación: 'Vertical', 'Filtro restante': '12 días',
            Consumo: '1.8 kWh', 'Horas restantes': '3 h', Conexión: 'LG ThinQ' }).map(([label,value]) => ({ label,value })) : [],
        actions: [
            { id:'power', control:'button', label:on?'Apagar':'Encender', value:on?'POWER_OFF':'POWER_ON' },
            { id:'temperature', control:'number', label:'Temperatura', value:23, min:16, max:30, step:1 },
            { id:'mode', control:'select', label:'Modo', value:'COOL', options:['COOL','AIR_DRY','FAN','AUTO'] },
            { id:'fan', control:'select', label:'Ventilador', value:'LOW', options:['LOW','MID','HIGH','AUTO'] }
        ]
    });
    const devices = [tv('tv.lg','TV de la sala',true,'LG OLED55 · webOS 24'), aire('aire','Aire del cuarto',true),
        aire('aire2','Aire de la sala',false), tv('tv2','TV del cuarto',false,'UA8000')];
    const apps = ['Netflix','YouTube','Jellyfin','Spotify','Disney+','Prime Video','Navegador','LG Channels']
        .map((name,i) => ({id:'app'+i,name}));
    await contexto.addInitScript(() => {
        const key = 'casita.webos.launcher.tv.lg';
        if (location.protocol === 'http:' && !localStorage.getItem(key))
            localStorage.setItem(key, JSON.stringify({hidden:['app6','app7']}));
    });
    const movies = ['El faro del sur','Noche de estrellas','Cumbre','Marea alta','Ciudad de papel','Siete Luceros']
        .map((title,i) => ({ id:'p'+i, title, year:2025-i%4, status:'Lista para ver' }));
    const fecha = n => new Date(Date.now()+86400000*n).toLocaleDateString('sv-SE');
    const series = ['Los Prado','Verano en Coral','La cocina de Ana'].map((title,i) =>
        ({id:'s'+i, title, year:2024-i, status:'Lista para ver', next:fecha(4+i)}));
    const capitulos = ['El mapa del abuelo','Lluvia en la terraza','La mudanza','La llegada','El pastel']
        .map((title,i) => ({id:'e'+i, title, series:series[Math.max(0,i-2)].title, progress:i===2?35:0}));
    const servicio = { configured:true, ok:true };
    const datos = {
        '/api/devices/overview': { devices, connected:true, country:'PA', cloudAvailable:true },
        '/api/devices/tv.lg/apps': apps,
        '/api/devices/action': { ok:true },
        '/api/home/devices': { connected:true, items:devices.map(({id,name,type,state,online}) =>
            ({id,name,type,state,online,...(id==='tv.lg'?{app:'Netflix'}:id==='aire'?
                {temperature:'25 °C',target:'23 °C',mode:'Enfriar',fan:'Baja'}:{})})) },
        '/api/alexa/status': { connected:true, configured:true },
        '/api/alexa/devices': [{ name:'Echo Dot', serial:'uno', online:true }],
        '/api/alexa/now-playing': { state:'PLAYING', volume:40, title:'Luces de diciembre', artist:'Orquesta Brisa Azul' },
        '/api/alexa/routines': [{ id:'noche', name:'Modo noche' }],
        '/api/alexa/command': {},
        '/api/security': { devices:[{id:'nuevo',label:'iPhone',profile:'member',created:Date.now()-120000},
            {id:'pc',label:'Computadora',profile:'owner',approved:true,seen:Date.now()}],
            locals:[], permissions:{enabled:true,dns:true,integrations:false}, linked:{}, activity:[] },
        '/api/media/status': { admin:true, services:{ jellyfin:servicio, sonarr:servicio, radarr:servicio,
            prowlarr:{...servicio,indexers:0} } },
        '/api/media/movies': movies, '/api/media/series': series,
        '/api/media/jellyfin/latest': [...movies,...capitulos],
        '/api/media/jellyfin/resume': movies.slice(3).map((item,i)=>({...item,progress:[60,42,80][i]})),
        '/api/media/movies/calendar': [],
        '/api/media/series/calendar': series.map((item,i)=>({...item,date:item.next,season:2,episode:6+i})),
        '/api/media/requests': ['Viaje al centro','Puerto escondido'].map((title,i)=>
            ({title,id:i+1,kind:i?'series':'movies',state:'pending',created:Date.now()}))
    };
    await contexto.route(url+'/api/**', route => {
        const path = new URL(route.request().url()).pathname;
        return Object.hasOwn(datos,path) ? route.fulfill({json:datos[path]}) : route.fallback();
    });
}

async function simularSpotify(page, letra, ultima = false) {
    const portada = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
        <linearGradient id="cielo" x2=".5" y2="1"><stop stop-color="coral"/><stop offset=".55" stop-color="palevioletred"/><stop offset="1" stop-color="indigo"/></linearGradient>
        <radialGradient id="sol"><stop stop-color="moccasin"/><stop offset="1" stop-color="sandybrown" stop-opacity=".35"/></radialGradient>
        <rect width="600" height="600" fill="url(#cielo)"/><circle cx="480" cy="450" r="270" fill="url(#sol)"/></svg>`;
    const datos = {
        status: { configured: true, connected: true },
        devices: [],
        playlists: ['Para cocinar', 'Lo-fi para trabajar', 'Salsa de siempre', 'Domingo tranquilo', 'Navidad en casa', 'Top Panamá']
            .map((title, i) => ({ title, uri: 'spotify:playlist:p' + i, image: '/api/spotify/portada.svg', tracks: 20 + i })),
        targets: { devices: [{ id: 'uno', name: 'Echo Dot', active: true }, { id: 'dos', name: 'Oficina', shared: true }],
            echos: [{ serial: 'uno', name: 'Echo Dot' }, { serial: 'tres', name: 'Cocina' }],
            tvs: [{ id: 'tv.lg', name: 'Sala', online: true }] },
        'now-playing': { uri: 'spotify:track:prueba', title: 'Luces de diciembre', artists: ['Orquesta Brisa Azul'], album: 'Horizonte',
            image: '/api/spotify/portada.svg', durationMs: 238000, progressMs: letra === 'larga' ? 33000 : 102000, playing: true,
            device: { id: 'uno', name: 'Echo Dot', volume: 42 } },
        lyrics: { synced: letra ? '[01:20] Y la ciudad se enciende despacio\n[01:30] como si nadie tuviera prisa\n[01:40] luces de diciembre en tu ventana\n[01:50] y el año se queda a mirar\n[02:00] cantamos bajito para no despertar' : null,
            plain: null, instrumental: false }
    };
    // nada suena: Música muestra lo último que sonó
    if (ultima) datos['now-playing'] = { playing: null, last: { title: 'Luces de diciembre', artists: ['Orquesta Brisa Azul'], uri: 'spotify:track:prueba',
        image: '/api/spotify/portada.svg', device: 'Echo Dot' } };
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
    await simularSpotify(page, pantalla.cancion ? pantalla.letra : true, !!pantalla.ultima);
    // La referencia clara de Inicio usa Índigo. El resto usa Apple.
    const paleta = ruta==='resumen' && mode==='light' ? {primary:'#5856d6',secondary:'#ff2d55'} : {primary:'#007aff',secondary:'#34c759'};
    await api(page.request, 'profile', { mode, ...paleta, detailed: modo === 'detallada', views: ruta === 'agenda' && page.viewportSize().width >= 820 ? { agenda:true } : {} }, 'PATCH');
    await page.goto('/#' + ruta);
    await page.locator(`html[data-mode="${mode}"] main`).waitFor();
    if (ruta==='resumen') {
        await page.locator('.pagos .paid').first().waitFor();
        await page.locator('.casa .device').nth(4).waitFor();
    }
    if (ruta==='ajustes') {
        // teléfono: lista de grupos; computadora: pestañas arriba (ronda 5c)
        await page.locator('.hint:text-is("Personalizado"), .tira .punto').first().waitFor();
        await page.locator('.rows [aria-label="1 por aprobar"], .tira [aria-label="1 por aprobar"]').first().waitFor();
    }
    if (ruta==='ajustes?grupo=ia') {
        for (const href of ['equipo-ai','uso-ia']) await page.locator('main a[href="#'+href+'"]').waitFor();
    }
    if (ruta==='entretenimiento?vista=peliculas') await page.locator('.estante .poster').nth(5).waitFor();
    if (ruta==='entretenimiento?vista=series') await page.locator('.serie').nth(2).waitFor();
    if (pantalla.cancion) {
        await page.getByRole('button', { name: 'Abrir la canción' }).click();
        const dialogo = page.getByRole('dialog', { name: 'Canción en reproducción' });
        await dialogo.locator('.cover').evaluate(img => img.decode());
        if (pantalla.letra === 'larga') await dialogo.locator('.line.now').filter({ hasText: 'I saved' }).waitFor();
        else if (pantalla.letra) await dialogo.locator('.line.now').filter({ hasText: 'luces de diciembre en tu ventana' }).waitFor();
        else await dialogo.getByText('No se encontró la letra de esta canción.').waitFor();
    }
    if (modo) await page.locator('.views button[aria-pressed=true]').filter({ hasText: modo === 'rapida' ? 'Rápida' : 'Detallada' }).waitFor();
    if (periodo) await page.getByRole('button', { name: periodo, exact: true }).click();
    if (pantalla.personal) await page.getByRole('button', { name: 'Solo yo' }).click();
    if (ruta.startsWith('gastos?vista=revisar')) await page.locator('.drafts').waitFor();
    if (chat) {
        await page.getByRole('button', { name: 'Abrir Casita', exact: true }).click();
        if (resumenes) await page.getByRole('tab', { name: 'Resúmenes' }).click();
    }
    if ((chat && !resumenes) || ruta === 'asistente') {
        await page.getByText('Resumen de la semana', { exact: false }).first().waitFor();
        await page.locator('.composer textarea').fill('¿Qué pagos debería priorizar esta semana si quiero reservar suficiente dinero para terminar los proyectos de la terraza y la biblioteca, hacer las compras del mes y cubrir también los servicios del hogar sin pasarme del presupuesto?');
    }
    await page.waitForTimeout(350);
    if (pantalla.cancion) {
        const dialogo = page.getByRole('dialog', { name: 'Canción en reproducción' });
        const recortados = await dialogo.locator('.cover, .times, input[type=range], button:not(dialog *)').evaluateAll(elementos =>
            elementos.filter(el => {
                const rect = el.getBoundingClientRect();
                if (el.matches('button') && (rect.width < 40 || rect.height < 40)) return true;
                if (el.matches('.line:not(.now)')) return false;
                return ![rect.top + 1, rect.bottom - 1].every(y =>
                    el.contains(document.elementFromPoint(rect.left + rect.width / 2, y)));
            }).map(el => el.getAttribute('aria-label') || el.classList[0]));
        if (recortados.length) throw Error('Elementos recortados o demasiado pequeños: '+recortados.join(', '));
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
        ['Cocina', 'alexa/music', { serial: 'tres', phrase: 'Luces de diciembre de Orquesta Brisa Azul' }]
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
    await simularCasa(contexto, url);
    const page = await contexto.newPage();
    page.setDefaultTimeout(8000);
    // al fallar, el informe dice qué mostró la página y qué errores dio la consola (CSP, scripts, API)
    const consola = [];
    page.on('console', m => { if (m.type() === 'error') consola.push(m.text().slice(0, 300)); });
    page.on('pageerror', e => consola.push(String(e.message).slice(0, 300)));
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
                // Medir a 844 px primero. Para la toma larga, la barra fija va al pie del documento.
                const larga = !pantalla.chat && !pantalla.cancion;
                if (larga) await page.setViewportSize({ width:390, height:await page.evaluate(()=>document.documentElement.scrollHeight) });
                const png = await page.screenshot({ path: join(destino, archivo), fullPage: larga, animations: 'disabled' });
                if (larga) await page.setViewportSize({width:390,height:844});
                if (pantalla.aparatos) await probarDestinos(page);
                if (base && await comparar(base, archivo, png)) cambios.push(archivo);
                cantidad++;
                total += problemas.length;
                console.log(archivo, problemas.length, ...problemas.map(p=>p.tipo+' '+p.texto+' '+p.medida));
                for (const p of problemas) {
                    lineas.push('| ' + [`[${pantalla.nombre}](${archivo})`, tema, p.tipo, p.selector, p.texto || '—', p.medida].map(escapar).join(' | ') + ' |');
                }
            } catch (error) {
                await page.screenshot({ path: join(destino, 'fallo.png') }).catch(() => {});
                const texto = await page.locator('body').innerText().catch(() => '');
                throw Error(archivo + ' · ' + error.message + '\nPágina: ' + texto.slice(0, 300).replace(/\s+/g, ' ') + '\nConsola: ' + (consola.slice(-5).join(' | ') || 'sin errores'));
            }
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

// Escritorio (1440 × 900, tema oscuro): una captura por pantalla para revisar la composición, sin las medidas del teléfono.
async function escritorio(navegador, contexto, url, destino) {
    const ancho = await navegador.newContext({ baseURL: url, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1,
        locale: 'es-PA', serviceWorkers: 'block', storageState: await contexto.storageState() });
    try {
        await ancho.route('**/*', route => {
            const { origin, pathname } = new URL(route.request().url());
            if (origin !== url) return route.abort();
            if (pathname === '/api/ai/team') return route.fulfill({ json: { agents: [], resets: [], announced: {}, checkedAt: Date.now() } });
            if (pathname === '/api/network') return route.fulfill({ json: { connected: false } });
            return route.continue();
        });
        await simularCasa(ancho, url);
        const page = await ancho.newPage();
        page.setDefaultTimeout(8000);
        await mkdir(join(destino, 'escritorio'));
        for (const pantalla of pantallas()) {
            if ((pantalla.cancion && pantalla.letra !== true) || pantalla.periodo || pantalla.personal || pantalla.modo === 'rapida') continue;
            await mostrar(page, pantalla, 'dark');
            await page.screenshot({ path: join(destino, 'escritorio', pantalla.nombre + '.png'), fullPage: !pantalla.chat && !pantalla.cancion, animations: 'disabled' });
            console.log('escritorio/' + pantalla.nombre + '.png');
        }
        // Agenda › Semana: esta semana y la siguiente deben tener filas del mismo alto
        await api(ancho.request, 'profile', { views: {} }, 'PATCH');
        await page.goto(url + '/#agenda');
        await page.locator('.filas .fila').first().waitFor();
        const altos = [];
        for (const nombre of ['agenda-semana', 'agenda-semana-siguiente']) {
            await page.waitForTimeout(400);
            altos.push(await page.locator('.filas .fila').evaluateAll(f => f.map(x => Math.round(x.getBoundingClientRect().height))));
            await page.screenshot({ path: join(destino, 'escritorio', nombre + '.png'), fullPage: true, animations: 'disabled' });
            console.log('escritorio/' + nombre + '.png');
            await page.getByRole('button', { name: 'Semana siguiente' }).click();
        }
        console.log('Altos de las filas de la semana:', JSON.stringify(altos));
    } finally { await ancho.close(); }
}

// Cada corrida deja ~20 MB de imágenes. Se conservan las 8 últimas y las que citan los documentos (bitácora, planes y memoria).
export async function limpiarCapturas(raiz = 'capturas', conservar = 8) {
    const corridas = (await readdir(raiz, { withFileTypes: true }).catch(() => [])).filter(d => d.isDirectory()).map(d => d.name).sort();
    const citadas = new Set();
    for (const carpeta of ['docs', 'planes', 'memoria']) {
        for (const f of await readdir(carpeta, { recursive: true }).catch(() => [])) {
            if (!f.endsWith('.md')) continue;
            const texto = await readFile(join(carpeta, f), 'utf8').catch(() => '');
            for (const m of texto.matchAll(/capturas\/(20[0-9T.Z-]+?)(?=-?[^0-9T.Z-]|-?$)/g)) citadas.add(m[1]);
        }
    }
    const viejas = corridas.slice(0, -conservar).filter(n => !citadas.has(n));
    for (const n of viejas) await rm(join(raiz, n), { recursive: true, force: true });
    return viejas.length;
}

async function ejecutar() {
    const { values: { base, escritorio: conEscritorio } } = parseArgs({ options: { base: { type: 'string' }, escritorio: { type: 'boolean' } } });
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
        await api(contexto.request, 'profile', { order:Object.keys(WIDTHS), hidden:['atender','meta','adguard','equipo','biblioteca'], notifications:false }, 'PATCH');
        await api(contexto.request,'reminders',{title:'Regar las plantas del balcón',every:3,unit:'dias',icon:'plant',next_due:new Date().toLocaleDateString('sv-SE')});
        await api(contexto.request,'reminders',{title:'Cambiar el filtro del aire',every:3,unit:'meses',icon:'wind',next_due:new Date(Date.now()+7*864e5).toLocaleDateString('sv-SE')});
        const lista = await api(contexto.request,'lists',{name:'Súper'});
        for (const name of ['Leche','Huevos','Pan integral','Café','Limones','Detergente'])
            await api(contexto.request,'lists/'+lista.id+'/items',{name,qty:'1',price:2});
        const destino = join('capturas', new Date().toISOString().replaceAll(':', '-'));
        await mkdir(destino, { recursive: true });
        const codigo = await recorrer(contexto, app.url, destino, base);
        const borradas = await limpiarCapturas();
        if (borradas) console.log(`Se borraron ${borradas} corridas viejas de capturas.`);
        if (conEscritorio) await escritorio(navegador, contexto, app.url, destino);
        return codigo;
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
