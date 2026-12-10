import { sealer } from './auth.mjs';

const DOMAINS = new Set(['light', 'switch', 'fan', 'cover', 'climate', 'media_player', 'sensor', 'binary_sensor', 'button', 'notify']);
const ACTIONS = {
    light: ['turn_on', 'turn_off', 'toggle'], switch: ['turn_on', 'turn_off', 'toggle'], fan: ['turn_on', 'turn_off', 'toggle'],
    cover: ['open_cover', 'close_cover', 'stop_cover'], media_player: ['media_play_pause'], button: ['press'],
};

function safeUrl(value) {
    const url = new URL(String(value || '').trim());
    if (!['http:', 'https:'].includes(url.protocol)) { throw new Error('La dirección de Home Assistant debe usar http o https'); }
    if (url.username || url.password) { throw new Error('La dirección de Home Assistant no debe incluir usuario ni contraseña'); }
    const host = url.hostname.toLowerCase(), local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local') ||
        /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    const tailnetIp = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host), tailnetDns = host.endsWith('.ts.net');
    if (!local && !tailnetIp && !tailnetDns) { throw new Error('Solo se permite conectar Home Assistant por la red local o Tailscale'); }
    if (tailnetDns && url.protocol !== 'https:') { throw new Error('La dirección de Tailscale Serve debe usar https'); }
    return url.href.replace(/\/$/, '');
}

async function timedFetch(fetchImpl, url, options = {}, timeout = 10_000) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout);
    try { return await fetchImpl(url, { ...options, signal: controller.signal }); }
    catch (error) { if (error.name === 'AbortError') { throw new Error('Home Assistant tardó demasiado en responder'); } throw error; }
    finally { clearTimeout(timer); }
}

export function createHomeAssistant({ store, secret, fetchImpl = fetch }) {
    const box = sealer(secret);
    const stored = () => store.getSetting('homeAssistant');
    const publicConfig = () => { const value = stored(); return value ? { connected: !!value.token, url: value.url, alexa_entity: value.alexa_entity || '' } : { connected: false, url: '', alexa_entity: '' }; };
    const credentials = () => { const value = stored(); return value?.token ? { ...value, token: box.open(value.token) } : null; };

    async function raw(path, options = {}) {
        const cfg = credentials();
        if (!cfg) { throw new Error('Conecta Home Assistant primero'); }
        const response = await timedFetch(fetchImpl, `${cfg.url}${path}`, { ...options, headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json', ...(options.headers || {}) } });
        if (response.status === 401) { throw new Error('El token de Home Assistant no es válido'); }
        if (!response.ok) { throw new Error(`Home Assistant respondió con error ${response.status}`); }
        return response.status === 204 ? null : response.json();
    }

    async function connect({ url, token, alexa_entity = '' }) {
        const old = credentials(), normalized = safeUrl(url || old?.url), cleanToken = String(token || old?.token || '').trim();
        if (cleanToken.length < 20) { throw new Error('Pega un token de acceso de larga duración de Home Assistant'); }
        const response = await timedFetch(fetchImpl, `${normalized}/api/`, { headers: { Authorization: `Bearer ${cleanToken}` } });
        if (!response.ok) { throw new Error(response.status === 401 ? 'El token de Home Assistant no es válido' : `No se pudo conectar con Home Assistant (${response.status})`); }
        store.setSetting('homeAssistant', { url: normalized, token: box.seal(cleanToken), alexa_entity: String(alexa_entity || '').trim().slice(0, 160) });
        return publicConfig();
    }

    async function status() {
        if (!stored()) { return { ...publicConfig(), ok: false, detail: 'Home Assistant no está configurado' }; }
        try { const value = await raw('/api/'); return { ...publicConfig(), ok: true, detail: value?.message || 'Home Assistant está conectado' }; }
        catch (error) { return { ...publicConfig(), ok: false, detail: error.message }; }
    }

    async function entities() {
        const states = await raw('/api/states');
        return states.filter(item => DOMAINS.has(item.entity_id.split('.')[0])).map(item => {
            const domain = item.entity_id.split('.')[0];
            return { id: item.entity_id, domain, name: item.attributes?.friendly_name || item.entity_id, state: item.state,
                unit: item.attributes?.unit_of_measurement || null, device_class: item.attributes?.device_class || null,
                actions: ACTIONS[domain] || [], attributes: { brightness: item.attributes?.brightness ?? null, temperature: item.attributes?.current_temperature ?? item.attributes?.temperature ?? null } };
        }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }

    async function act({ entity_id, action, confirmed }) {
        if (!confirmed) { throw new Error('Confirma la acción antes de enviarla'); }
        const [domain] = String(entity_id || '').split('.'), allowed = ACTIONS[domain] || [];
        if (!allowed.includes(action)) { throw new Error('Esa acción no está permitida para el dispositivo'); }
        await raw(`/api/services/${domain}/${action}`, { method: 'POST', body: JSON.stringify({ entity_id }) });
        return { ok: true };
    }

    async function alexa({ command, entity_id, confirmed }) {
        if (!confirmed) { throw new Error('Confirma el comando antes de enviarlo a Alexa'); }
        const cfg = credentials(), target = String(entity_id || cfg?.alexa_entity || '').trim();
        const text = String(command || '').trim().slice(0, 180);
        if (!/^media_player\.[a-z0-9_]+$/i.test(target)) { throw new Error('Selecciona el dispositivo Alexa que recibirá el comando'); }
        if (text.length < 2) { throw new Error('Escribe el comando para Alexa'); }
        await raw('/api/services/alexa_devices/send_text_command', { method: 'POST', body: JSON.stringify({ entity_id: target, text }) });
        return { ok: true, command: text };
    }

    function disconnect() { store.setSetting('homeAssistant', null); }
    return { publicConfig, connect, disconnect, status, entities, act, alexa };
}
