// Periodo fijo para todos los viajes. El mes se filtra localmente.
export function crearClima({ fetchImpl = fetch, now = Date.now } = {}) {
    const cache = new Map();
    return async function clima({ lat, lon }, mes) {
        if (![lat,lon].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(lon)>180) return null;
        const clave = lat + ',' + lon;
        try {
            let datos = cache.get(clave);
            if (!datos || now() - datos.fecha >= 30*864e5) {
                const url = new URL('https://archive-api.open-meteo.com/v1/archive');
                url.search = new URLSearchParams({ latitude: lat, longitude: lon, start_date: '2016-01-01', end_date: '2025-12-31',
                    daily: 'temperature_2m_min,temperature_2m_max,precipitation_sum', timezone: 'auto' });
                const r = await fetchImpl(url, { signal: AbortSignal.timeout(3500), redirect: 'error' });
                if (!r.ok) return null;
                const { daily } = await r.json();
                const meses = new Map();
                daily.time.forEach((fecha, i) => {
                    const min = daily.temperature_2m_min[i], max = daily.temperature_2m_max[i], lluvia = daily.precipitation_sum[i];
                    if (![min,max,lluvia].every(Number.isFinite) || min > max || lluvia < 0) return;
                    const m = fecha.slice(5,7);
                    const d = meses.get(m) || { min: 0, max: 0, lluvia: 0, n: 0, anios: new Set() };
                    d.min += min; d.max += max; d.lluvia += lluvia; d.n++; d.anios.add(fecha.slice(0,4));
                    meses.set(m,d);
                });
                if (!meses.size) return null;
                datos = { fecha: now(), meses };
                cache.set(clave, datos);
            }
            const d = datos.meses.get(String(mes).slice(-2).padStart(2,'0'));
            return d ? { mes, minC: Math.round(d.min/d.n), maxC: Math.round(d.max/d.n),
                lluviaMm: Math.round(d.lluvia/d.anios.size), fuente: 'Open-Meteo · 2016–2025' } : null;
        } catch { return null; }
    };
}

export function crearPronostico({ fetchImpl = fetch, now = Date.now } = {}) {
    let cache;
    return async function pronostico(posicion) {
        const casa = Number.isFinite(posicion?.lat) && Math.abs(posicion.lat) <= 90
            && Number.isFinite(posicion.lon) && Math.abs(posicion.lon) <= 180;
        const { lat, lon } = casa ? posicion : { lat:8.9833, lon:-79.5167 };
        const clave = lat + ',' + lon;
        if (cache?.clave === clave && now() - cache.fecha < 900000) return cache.texto;
        const url = new URL('https://api.open-meteo.com/v1/forecast');
        url.search = new URLSearchParams({ latitude:lat, longitude:lon, timezone:'auto', forecast_days:2,
            current:'temperature_2m,apparent_temperature,rain', daily:'temperature_2m_max,temperature_2m_min,precipitation_sum' });
        try {
            const r = await fetchImpl(url, { signal:AbortSignal.timeout(3500), redirect:'error' });
            if (!r.ok) return null;
            const { current:c, daily:d } = await r.json();
            const dias = ['Hoy','Mañana'].map((dia,i) => {
                const min = d.temperature_2m_min[i], max = d.temperature_2m_max[i], lluvia = d.precipitation_sum[i];
                if (![min,max,lluvia].every(Number.isFinite) || min > max || lluvia < 0) throw Error('Pronóstico incompleto');
                return dia + ' de ' + min + ' a ' + max + ' °C y ' + lluvia + ' mm de precipitación.';
            });
            if (![c.temperature_2m,c.apparent_temperature,c.rain].every(Number.isFinite)) return null;
            const texto = (casa ? 'En casa' : 'En Ciudad de Panamá') + ' hay ' + c.temperature_2m + ' °C, con sensación de '
                + c.apparent_temperature + ' °C y ' + c.rain + ' mm de lluvia. ' + dias.join(' ');
            cache = { clave, fecha:now(), texto };
            return texto;
        } catch { return null; }
    };
}
