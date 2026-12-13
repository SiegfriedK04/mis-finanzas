import { api } from './http.mjs';

export async function configurarBazarr({ pc, base, env, revisar, pendiente }) {
    const pedir = api(pc, base, env.BAZARR_API_KEY);
    const ajustes = await pedir('/api/system/settings');
    const datos = new URLSearchParams();
    function definir(grupo, nombre, valor) {
        if (String(ajustes[grupo]?.[nombre]) !== String(valor)) {
            datos.set('settings-' + grupo + '-' + nombre, valor);
        }
    }
    definir('general', 'ip', '127.0.0.1');
    let completo = true;
    for (const [app, puerto] of [['sonarr', 8989], ['radarr', 7878]]) {
        const clave = env[app.toUpperCase() + '_API_KEY'];
        if (!clave) {
            pendiente('Falta la clave de ' + app + ' para conectarlo a Bazarr.');
            completo = false;
            continue;
        }
        definir('general', 'use_' + app, true);
        definir(app, 'ip', '127.0.0.1');
        definir(app, 'port', puerto);
        definir(app, 'base_url', '/');
        definir(app, 'ssl', false);
        definir(app, 'apikey', clave);
    }
    // Bazarr reemplaza listas completas. Se conservan todos los perfiles e idiomas anteriores.
    const idiomas = await pedir('/api/system/languages');
    const activos = new Set(idiomas.filter(x => x.enabled).map(x => x.code2));
    if (!activos.has('es') || !activos.has('en')) {
        for (const codigo of activos.add('es').add('en')) datos.append('languages-enabled', codigo);
    }
    const perfiles = await pedir('/api/system/languages/profiles');
    const anterior = perfiles.find(x => x.name === 'Español');
    if (!anterior || anterior.items[0]?.language !== 'es' || anterior.items[1]?.language !== 'en'
        || anterior.cutoff !== anterior.items[0].id) {
        const perfil = anterior || { profileId: Math.max(0, ...perfiles.map(x => x.profileId)) + 1,
            name: 'Español', mustContain: [], mustNotContain: [], originalFormat: false };
        perfil.items = ['es', 'en'].map((language, i) => ({
            id: i + 1, language, forced: 'False', hi: 'False', audio_exclude: 'False',
        }));
        perfil.cutoff = 1;
        if (!anterior) perfiles.push(perfil);
        datos.set('languages-profiles', JSON.stringify(perfiles));
    }
    if (datos.size) {
        if (revisar) return false;
        await pedir('/api/system/settings', datos);
        if (datos.has('settings-general-ip')) pendiente('Reinicia Bazarr para aplicar la dirección local.');
    }
    return completo;
}
