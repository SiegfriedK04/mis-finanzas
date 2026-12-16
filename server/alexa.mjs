// Alexa con la cuenta de Amazon de Gabriel (no oficial: la misma vía que usa Home Assistant, con alexa-remote2).
// Se inicia sesión una vez desde el navegador de esta PC, en una página intermedia que corre solo en 127.0.0.1.
// Se guarda cifrada la sesión que entrega Amazon, nunca la contraseña. La librería la renueva sola cada pocos días.
// Si Amazon la invalida, el estado lo dice y hay que volver a entrar.
import { limitar } from './plazo-musica.mjs';
import { sealer } from './auth.mjs';

const KEY = 'alexa:session';
const SPEAKERS = /^(ECHO|KNIGHT|ROOK|TABLET|AMAZONMOBILEMUSIC_ANDROID|THIRD_PARTY_AVS_MEDIA_DISPLAY)$/;   // sin Fire TV: no se usan como bocina
const callRaw = (fn, ...args) => new Promise((resolve, reject) => fn(...args, (error, result) => error ? reject(error) : resolve(result)));
const MODELS = { ECHO: 'Echo', KNIGHT: 'Echo Show', ROOK: 'Echo Show', TABLET: 'Tableta Fire', FIRE_TV: 'Fire TV',
    AMAZONMOBILEMUSIC_ANDROID: 'App Alexa (teléfono)', THIRD_PARTY_AVS_MEDIA_DISPLAY: 'Pantalla con Alexa' };
const clean = text => String(text ?? '').replace(/[\u0000-\u001f]/g, ' ').trim();

export function createAlexa({ store, secret, env = process.env, createRemote = null, programar = setTimeout }) {
    const cipher = sealer(secret);
    const page = env.ALEXA_AMAZON_PAGE || 'amazon.com';      // Panamá usa la tienda de EE. UU.
    const port = Number(env.ALEXA_LOGIN_PORT || 4302);
    let remote = null, state = 'off', problem = '', loginUrl = '', starting = null;
    let vencida = false, reintento, version = 0;
    const sinSesion = error => Number(error?.statusCode ?? error?.status) === 401 || /\b401\b|unauthorized/i.test(String(error?.message || error));
    function fallo(error) {
        vencida = sinSesion(error);
        state = 'error';
        problem = vencida ? 'Amazon cerró la sesión. Vuelve a entrar con tu cuenta.' : 'No pude conectar con Amazon. Revisa la red.';
    }
    async function boot(intento = 0) {
        const session = saved(), actual = version;
        if (!session || vencida || state === 'ready' || state === 'login') return;
        await start(session);
        if (actual !== version || state !== 'error' || vencida || intento >= 3) return;
        clearTimeout(reintento);
        reintento = programar(() => boot(intento + 1), [15000, 60000, 300000][intento]);
        reintento?.unref?.();
    }
    // Un 401 durante una orden también invalida la sesión.
    const call = (...args) => callRaw(...args).catch(error => {
        if (sinSesion(error) && state === 'ready') {
            fallo(error);
            try { remote?.stop?.(); } catch { /* ya detenida */ }
            remote = null;
        }
        throw error;
    });

    async function make() {
        if (createRemote) return createRemote();
        const { default: AlexaRemote } = await import('alexa-remote2');
        return new AlexaRemote();
    }
    function saved() {
        try { const box = store.getSetting(KEY, null); return box ? JSON.parse(cipher.open(box)) : null; } catch { return null; }
    }
    function keep(data) { if (data && secret) store.setSetting(KEY, cipher.seal(JSON.stringify(data))); }

    // Sin "logger": la librería escribe en el registro los datos de la sesión.
    function options(session) {
        return {
            amazonPage: page, acceptLanguage: 'es-US', amazonPageProxyLanguage: 'es_US',
            setupProxy: true, proxyOwnIp: '127.0.0.1', proxyListenBind: '127.0.0.1', proxyPort: port,
            useWsMqtt: false, usePushConnection: false, notifications: false, bluetooth: false,
            ...(session ? { cookie: session, formerRegistrationData: session, macDms: session.macDms, proxyOnly: true } : {}),
        };
    }

    function start(session) {
        if (starting) return starting;
        const actual = version;
        state = session ? 'connecting' : 'login'; problem = ''; loginUrl = session ? '' : `http://127.0.0.1:${port}/`;
        starting = (async () => {
            const next = await make();
            next.on?.('cookie', () => actual === version && keep(next.cookieData));   // al entrar y en cada renovación
            await new Promise(resolve => {
                let done = false;
                next.init(options(session), error => {
                    if (actual !== version) { next.stop?.(); return resolve(); }
                    if (!error) { done = true; vencida = false; clearTimeout(reintento); remote = next; state = 'ready'; loginUrl = ''; keep(next.cookieData); return resolve(); }
                    // la primera respuesta sin sesión es "abre la página intermedia": se espera a que entres
                    if (!session && /open|öffne|proxy|http:\/\//i.test(String(error.message || error))) { state = 'login'; return resolve(); }
                    if (!done) fallo(error);
                    resolve();
                });
            });
        })().catch(error => { if (actual === version) fallo(error); }).finally(() => { if (actual === version) starting = null; });
        return starting;
    }

    async function need() {
        if (state !== 'ready' && state !== 'login' && !vencida) {
            const session = saved();
            if (session) await start(session);
        }
        if (state !== 'ready' || !remote) throw new Error(state === 'login' ? 'Termina de entrar con tu cuenta de Amazon.' : 'Alexa no está conectada. ' + problem);
        return remote;
    }
    function speaker(r, serial) {
        const device = r.find?.(String(serial || ''));
        if (!device || !SPEAKERS.test(device.deviceFamily || '')) throw new Error('Ese aparato de Alexa no existe.');
        return device.serialNumber;
    }

    return {
        // al arrancar Casita: si hay sesión guardada, se reconecta sola
        boot,
        status() {
            return { connected: state === 'ready', state, problem: problem || null, loginUrl: state === 'login' ? loginUrl : null, saved: !!saved() };
        },
        async login() {
            if (state === 'ready') return this.status();
            if (!secret) throw new Error('Falta APP_SECRET para guardar la sesión cifrada.');
            clearTimeout(reintento);
            remote?.stop?.(); remote = null;
            start(null);
            await new Promise(r => setTimeout(r, 1500));   // deja levantar la página intermedia
            return this.status();
        },
        async devices() {
            const r = await need(), list = (await call(r.getDevices.bind(r)))?.devices || [];
            const equipos = list.filter(d => SPEAKERS.test(d.deviceFamily || ''))
                .map(d => ({ serial: d.serialNumber, name: clean(d.accountName), family: d.deviceFamily, online: d.online !== false,
                    model: MODELS[d.deviceFamily] || 'Alexa', software: clean(d.softwareVersion) || null }));
            const nombres = equipos.map(d=>d.name).filter(Boolean);
            if (JSON.stringify(nombres)!==JSON.stringify(store.getSetting('vocabulario:echo',[])))
                store.setSetting('vocabulario:echo',nombres);
            return equipos;
        },
        async nowPlaying(serial, segundos=2) {
            const info = await limitar('Alexa', async () => {
                const r = await need();
                return (await call(r.getPlayerInfo.bind(r), speaker(r, serial)))?.playerInfo || {};
            }, segundos);
            const text = info.infoText || {};
            return {
                state: String(info.state || 'IDLE'), title: clean(text.title) || null,
                artist: clean(text.subText1) || null, album: clean(text.subText2) || null,
                image: /^https:\/\//.test(info.mainArt?.url || '') ? info.mainArt.url : null,
                source: clean(info.provider?.providerName) || null,
                volume: Number.isFinite(info.volume?.volume) ? info.volume.volume : null, muted: !!info.volume?.muted,
            };
        },
        async command(serial, action) {
            if (!['play', 'pause', 'next', 'previous'].includes(action)) throw new Error('Acción no válida.');
            const r = await need(); await call(r.sendCommand.bind(r), speaker(r, serial), action, null); return { ok: true };
        },
        async textCommand(serial, texto) {
            const frase = typeof texto === 'string' ? texto.trim() : '';
            if (!frase || frase.length > 120) throw new Error('Escribe una orden de Alexa de hasta 120 caracteres.');
            const r = await need();
            await call(r.sendSequenceCommand.bind(r), speaker(r, serial), 'textCommand', frase);
            return { ok: true };
        },
        async volume(serial, level) {
            if (!Number.isInteger(level) || level < 0 || level > 100) throw new Error('Volumen inválido.');
            const r = await need(); await call(r.sendSequenceCommand.bind(r), speaker(r, serial), 'volume', level); return { ok: true };
        },
        // speak: lo dice esa bocina; announce: anuncio con tono, como el "Anunciar" de la app Alexa
        async say(serial, text, announce = false) {
            const words = clean(text);
            if (!words || words.length > 250) throw new Error('Escribe un mensaje de hasta 250 caracteres.');
            const r = await need(); await call(r.sendSequenceCommand.bind(r), speaker(r, serial), announce ? 'announcement' : 'speak', words); return { ok: true };
        },
        // detalle de una Echo: "no molestar" y sus alarmas, temporizadores y recordatorios pendientes
        async info(serial) {
            const r = await need(), id = speaker(r, serial);
            const [dnd, notes] = await Promise.all([
                call(r.getDoNotDisturb.bind(r)).catch(() => null),
                call(r.getNotifications.bind(r), false).catch(() => null),
            ]);
            const status = dnd?.doNotDisturbDeviceStatusList?.find(d => d.deviceSerialNumber === id);
            const kinds = { Alarm: 'Alarma', MusicAlarm: 'Alarma', Timer: 'Temporizador', Reminder: 'Recordatorio' };
            const alarms = (notes?.notifications || []).filter(n => n.deviceSerialNumber === id && n.status === 'ON' && kinds[n.type])
                .map(n => ({ kind: kinds[n.type], label: clean(n.reminderLabel || n.timerLabel) || null,
                    date: clean(n.originalDate) || null, time: clean(n.originalTime).slice(0, 5) || null,
                    remainingMs: Number.isFinite(n.remainingTime) && n.remainingTime > 0 ? n.remainingTime : null }))
                .slice(0, 20);
            return { dnd: status ? !!status.enabled : null, alarms };
        },
        async setDnd(serial, on) {
            const r = await need(); await call(r.setDoNotDisturb.bind(r), speaker(r, serial), on === true); return { ok: true, dnd: on === true };
        },
        // pone música con la cuenta que la propia Alexa tiene vinculada (sirve aunque no sea la de quien la pide)
        async playMusic(serial, phrase, provider = 'SPOTIFY') {
            const words = clean(phrase);
            if (!words || words.length > 120) throw new Error('Escribe qué poner, en menos de 120 caracteres.');
            if (!/^[A-Z_]{3,30}$/.test(provider)) throw new Error('Servicio de música inválido.');
            const r = await need(); await call(r.playMusicProvider.bind(r), speaker(r, serial), provider, words); return { ok: true };
        },
        async routines() {
            const r = await need(), list = await call(r.getAutomationRoutines.bind(r), 200) || [];
            return list.filter(x => x.status !== 'DISABLED').map(x => ({
                id: String(x.automationId), name: clean(x.name) || clean(x.triggers?.[0]?.payload?.utterance) || 'Rutina sin nombre',
            })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
        },
        async runRoutine(serial, id) {
            const r = await need(), list = await call(r.getAutomationRoutines.bind(r), 200) || [];
            const routine = list.find(x => String(x.automationId) === String(id));
            if (!routine) throw new Error('Esa rutina ya no existe.');
            await call(r.executeAutomationRoutine.bind(r), speaker(r, serial), routine); return { ok: true };
        },
        disconnect() { version++; starting = null; clearTimeout(reintento); vencida = false; remote?.stop?.(); remote = null; state = 'off'; problem = ''; store.setSetting(KEY, null); return this.status(); },
    };
}
