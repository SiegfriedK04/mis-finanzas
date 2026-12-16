import { ordenar, limitar, TiempoMusica } from '../plazo-musica.mjs';
import { reproducirLista } from './musica.mjs';
const cleanText = value => String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
function entertainmentOrder(text) {
    const raw = text.normalize('NFC').replace(/\s+/g, ' ').replace(/^[¿¡ ]*/, '')
        .replace(/^(?:casita[, ]+)?(?:por favor[, ]+)?[¿¡ ]*/i, '');
    // El mensaje hablado conserva mayúsculas, acentos, signos y palabras como «por favor».
    const speech = raw.match(/^(alexa[, ]+di|(?:anuncia en (?:la )?alexa|alexa[, ]+anuncia)(?: que)?)[,: ]+(.+)$/i);
    if (speech) return { service: 'Alexa', words: speech[2], announce: /anuncia/i.test(speech[1]) };

    const phrase = raw.replace(/(?:,? por favor)?[.!? ]*$/i, '');
    const q = cleanText(phrase);

    const volume = q.match(/^(sube|baja)(?:le)? (?:el )?volumen (?:de|a) (?:la )?alexa$/);
    if (volume) return { service: 'Alexa', delta: volume[1] === 'sube' ? 10 : -10 };
    const level = q.match(/^(?:(?:pon|ponme|ajusta) )?(?:el )?volumen de (?:la )?alexa (?:a|al) (\d{1,3}) ?%?$/);
    if (level) return { service: 'Alexa', level: Number(level[1]) };

    const playlist = phrase.match(/^(?:pon|ponme|reproduce) (.+) en (?:la )?(tv|tele|televisi[oó]n|alexa)$/i);
    if (playlist && /^(?:(?:mi|la|una) )?(lista|playlist) /i.test(playlist[1])) return { service:'Spotify', tv:!/^alexa$/i.test(playlist[2]),
        term: playlist[1].replace(/^(?:(?:mi|la|una) )?(?:lista(?: de reproducci[oó]n)?|playlist) (?:de (?:la )?)?/i, '').trim() };
    const title = phrase.match(/^(?:pide|p[ií]deme|agrega|agr[eé]game|a[nñ]ade|solicita) (?:la |una )?(pel[ií]cula|peli|serie) (.+)$/i);
    if (title) return { service: /^serie$/i.test(title[1]) ? 'Sonarr' : 'Radarr', term: title[2] };
    return null;
}

function serviceError(service, error) {
    const message = error?.message || '';
    if (service === 'Spotify') {
        if (/premium/i.test(message)) return 'Necesitas Spotify Premium para controlar la música.';
        if (/activa spotify/i.test(message)) return 'Abre Spotify en un aparato para controlar la música.';
        if (!error || /conecta|configur/i.test(message)) return 'Conecta tu cuenta de Spotify en Entretenimiento.';
    }
    if (service === 'Alexa' && (!error || /conecta|amazon/i.test(message))) return 'Conecta Alexa en Dispositivos.';
    if (!error || /configur/i.test(message)) return 'Falta configurar ' + service + '.';
    return 'No pude comunicarme con ' + service + ', inténtalo de nuevo.';
}

export function crearEntretenimiento({ store, env, spotify, alexa, media }) {
    async function speakers() {
        return (await limitar('Alexa', () => alexa.devices())).filter(d => d.online !== false && d.serial);
    }

    async function speakOrAdjust(order) {
        if (!alexa) return serviceError('Alexa');
        if (order.level > 100) return 'Elige un volumen de 0 a 100.';
        if (order.words?.length > 250) return 'El mensaje para Alexa admite hasta 250 caracteres.';
        const available = await speakers();
        if (!available.length) return 'No hay ninguna Alexa en línea.';
        if (available.length > 1) return 'Hay varias bocinas, elige una en Dispositivos.';
        const { serial } = available[0];
        if (order.words) {
            await ordenar('Alexa', () => alexa.say(serial, order.words, order.announce));
            return order.announce ? 'Listo, envié el anuncio a Alexa.' : 'Listo, envié el mensaje a Alexa.';
        }
        let level = order.level;
        if (order.delta) {
            const current = (await limitar('Alexa', () => alexa.nowPlaying(serial)))?.volume;
            if (!Number.isInteger(current)) return 'No pude leer el volumen de Alexa, dime un valor de 0 a 100.';
            level = Math.max(0, Math.min(100, current + order.delta));
        }
        await ordenar('Alexa', () => alexa.volume(serial, level));
        return `Listo, volumen de Alexa al ${level} %.`;
    }

    // Solo se conservan las opciones y la confirmación más recientes de cada perfil.
    const pending = new Map();
    const display = item => item.title + (item.year ? ' (' + item.year + ')' : '');
    function rememberTitle(profile, order) {
        pending.set(profile, { ...order, until: Date.now() + 5 * 60_000 });
    }

    async function titleRequest(profile, order) {
        const series = order.service === 'Sonarr';
        const kind = series ? 'series' : 'movies', field = series ? 'tvdbId' : 'tmdbId';
        const service = series ? media?.sonarr : media?.radarr;
        if (!service) return serviceError(order.service);
        let item = order.item;
        if (!item) {
            const results = await service.search(order.term.slice(0, 100));
            const options = results.filter(t => t.title && Number.isSafeInteger(t[field]) && t[field] > 0).slice(0, 5);
            if (!options.length) return 'No encontré ese título, prueba con otro nombre.';
            if (options.length > 1) {
                rememberTitle(profile, { service: order.service, options });
                return '¿Cuál quieres? Di «opción» y el número, o indica el año.\n' +
                    options.map((t, i) => `- ${i + 1}. ${display(t)}`).join('\n');
            }
            item = options[0];
        }
        const ref = item[field], title = item.title.slice(0, 160);
        if (profile !== 'owner') {
            const all = store.getSetting('media:requests', []);
            if (all.some(r => r.kind === kind && r.ref === ref && r.state === 'pending'))
                return `«${display(item)}» ya está pendiente de aprobación.`;
            const created = Date.now();
            store.setSetting('media:requests', [...all, { id: created.toString(36), kind, ref, title, profile, state: 'pending', created }].slice(-100));
            return `Pedí «${display(item)}», queda pendiente de aprobación.`;
        }
        if (!order.confirmed) {
            rememberTitle(profile, { service: order.service, item });
            return `¿Agrego «${display(item)}» y busco la descarga? Toca Confirmar o responde «confirmo» para continuar.`;
        }
        const prefix = order.service.toUpperCase();
        const rootFolderPath = env[prefix + '_ROOT_FOLDER'], qualityProfileId = Number(env[prefix + '_QUALITY_PROFILE']);
        if (!rootFolderPath || !Number.isSafeInteger(qualityProfileId) || qualityProfileId <= 0)
            return 'Falta configurar la carpeta y la calidad de ' + order.service + '.';
        await service.add({ [field]: ref, rootFolderPath, qualityProfileId });
        return `Listo, agregué «${display(item)}».`;
    }

    function followUp(profile, text) {
        const previous = pending.get(profile);
        const q = cleanText(text).replace(/[.!?]+$/, '');
        if (!previous || previous.until < Date.now()) {
            pending.delete(profile);
            return /^(?:confirmo|confirmar pedido)$/.test(q) ? { answer: 'No hay un pedido por confirmar.' } : null;
        }
        if (/^(?:no|cancelar?|mejor no)$/.test(q)) {
            pending.delete(profile);
            return { answer: 'Listo, cancelé el pedido.' };
        }
        if (previous.item && /^(?:confirmo|confirmar pedido|si,? confirmo)$/.test(q))
            return { ...previous, confirmed: true };
        if (previous.options) {
            const match = q.match(/^(?:la |el )?(?:opcion |de |del )?(\d{1,4})$/);
            const ordinal = ['primera', 'segunda', 'tercera', 'cuarta', 'quinta'].indexOf(q.replace(/^la /, ''));
            const byTitle = previous.options.filter(t => [t.title, display(t), t.title + ' ' + t.year].some(name => cleanText(name) === q));
            if (byTitle.length === 1) return { service: previous.service, item: byTitle[0] };
            if (byTitle.length > 1) return { answer: 'Hay varios con ese título, dime el año o la opción.' };
            if (match || ordinal >= 0) {
                const n = match ? Number(match[1]) : ordinal + 1;
                const choices = n > 999 ? previous.options.filter(t => Number(t.year) === n) : [previous.options[n - 1]];
                if (choices.length !== 1 || !choices[0]) return { answer: 'Indica el número de una de las opciones.' };
                return { service: previous.service, item: choices[0] };
            }
        }
        return null;
    }

    async function entertainment(text, month, profile) {
        const command = entertainmentOrder(text);
        if (!command && !pending.has(profile) && !/^(?:confirmo|confirmar pedido)[.!?]*$/i.test(text)) return null;
        const order = command || followUp(profile, text);
        if (!order) {
            pending.delete(profile);
            return null;
        }
        // si la respuesta pide confirmar, el chat muestra botones en vez de obligar a escribir «confirmo»
        const reply = answer => ({ answer, evidence: [], recommendations: [], caveat: null, model: 'Acción local', month,
            ...(/«confirmo»/.test(answer) ? { choices: [{ label: 'Confirmar', text: 'confirmo', primary: true }, { label: 'Cancelar', text: 'cancelar' }] } : {}) });
        if (!profile) return reply('Abre tu perfil para usar Entretenimiento.');
        if (!order.service) return reply(order.answer);
        pending.delete(profile);
        try {
            if (order.service === 'Spotify') return reply(await reproducirLista(spotify, profile, order));
            if (order.service === 'Alexa') return reply(await speakOrAdjust(order));
            return reply(await titleRequest(profile, order));
        } catch (error) {
            return reply(error instanceof TiempoMusica ? error.message : serviceError(order.service, error));
        }
    }
    return entertainment;
}
