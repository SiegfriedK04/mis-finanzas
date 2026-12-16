import { dinero, lista } from './texto.mjs';
import { NOMBRE_MODO } from './hogar.mjs';

const unir = partes => partes.filter(Boolean).join('. ');
const tiempo = s => Math.floor(s / 3600) + ' h ' + Math.floor(s / 60 % 60) + ' min';
const dia = 86400000;

async function equipos(devices, avisar) {
    const vista = devices.overview ? await devices.overview() : { devices:await devices.entities() };
    const estados = await Promise.all(vista.devices.map(async d => {
        if (d.remote && d.online) {
            try { const app = (await devices.nowPlaying?.(d.id))?.name; return d.name + ' está encendida' + (app ? ' en ' + app : ''); }
            catch { return d.name + ' encendida, sin información de la app'; }
        }
        if (/^desconectado$/i.test(d.state)) return avisar(d.name+' desconectado');
        if (d.detail && !d.online && !d.remote) return avisar(d.name + (/desconectado de LG ThinQ/i.test(d.detail) ? ' está desconectado de LG ThinQ' : ' no responde'));
        if (d.state !== 'Encendido') return '';
        const leer = (nombre, accion) => d.readings?.find(r => r.label === nombre)?.value ?? d.actions?.find(a => a.id === accion)?.value;
        const modo = leer('Modo','mode'), grados = leer('Temperatura objetivo','temperature') ?? leer('Temperatura');
        return d.name + ' está encendido' + (modo ? ' en modo ' + NOMBRE_MODO(modo) : '') + (grados != null ? ' a ' + grados + (/°/.test(grados) ? '' : ' °C') : '');
    }));
    if (vista.cloudAvailable === false) estados.push(avisar('No pude consultar LG ThinQ'));
    return lista(estados.filter(Boolean));
}

async function musica(alexa) {
    if (alexa.status && !alexa.status().connected) return;
    if (!alexa.nowPlaying) return;
    const echos = (await alexa.devices()).filter(d => d.online !== false);
    return lista((await Promise.all(echos.map(async d => {
        try {
            const p = await alexa.nowPlaying(d.serial);
            if (p?.state === 'PLAYING') return 'En ' + d.name + ' suena ' + (p.title || 'música') + (p.artist ? ' de ' + p.artist : '');
        } catch { return d.name + ' sin respuesta'; }
    }))).filter(Boolean));
}

function servidor(s) {
    if (!s) return;
    const libre = s.disks?.[0]?.free;
    const memoria = s.memory?.total ? Math.round(100*s.memory.used/s.memory.total) : s.memory;
    const cpu = s.cpu?.usage ?? s.cpu, bateria = s.battery?.percent ?? s.battery;
    return unir([Number.isFinite(s.system?.app) && 'Casita lleva activa ' + tiempo(s.system.app), s.system?.uptime != null && 'La PC lleva encendida ' + tiempo(s.system.uptime),
        Number.isFinite(cpu) && 'La CPU está al ' + cpu + ' %', Number.isFinite(memoria) && 'La memoria está al ' + memoria + ' %',
        (libre != null || s.disk_free != null) && 'Quedan ' + (s.disk_free ?? Math.round(libre/1e9)) + ' GB libres', Number.isFinite(bateria) && 'La batería está al ' + bateria + ' %']);
}

function red(r, avisar) {
    const s = r.snapshot(), v = s.speeds?.[0];
    const ms = s.internet?.mean ?? r.historial?.('24h')?.puntos?.at(-1)?.internet ?? v?.latency;
    const eventos = s.events ?? r.events?.(7) ?? [];
    const luz = eventos.filter(e => e.kind === 'luz_bateria').length;
    const cortes = eventos.filter(e => e.kind === 'internet_vuelve').length;
    return unir([s.online === false && avisar('No hay conexión a internet'), v && 'La última medición dio ' + v.down + ' Mbps de bajada y ' + v.up + ' de subida',
        ms != null && 'La latencia fue de ' + Math.round(ms) + ' ms', (s.ts || cortes) && 'Hubo ' + (cortes === 1 ? '1 corte' : cortes + ' cortes') + ' de internet en 7 días', luz && 'Hubo ' + luz + ' cortes de luz en 7 días']);
}

function adguard(s, nombre, avisar) {
    if (!s) return;
    const cuota = s.limits;
    const estado = s.online === false ? avisar(nombre + ' está sin conexión')
        : s.protection ? nombre + ' está activo' : avisar(nombre + ' está detenido');
    return unir([estado, cuota && (cuota.used >= cuota.limit ? avisar(nombre + ' alcanzó el límite de peticiones')
        : cuota.percent != null && 'Se usó el ' + cuota.percent + ' % de la cuota')]);
}

export function crearReporte({ store, fuentes:f }) {
    return async ({ perfil, hoy }) => {
        // Mismos permisos que las vistas de sistema, red y vigilancia.
        const admin = perfil === 'owner';
        const desde = Date.parse(hoy + 'T00:00:00-05:00');
        const hasta = new Date(desde + 7*dia).toISOString().slice(0,10);
        const alertas = [];
        function avisar(texto) { alertas.push(texto); return texto; }
        const pendientes = items => items.length && (items.length === 1 ? 'Hoy tienes pendiente ' : 'Hoy tienes pendientes ') + lista(items);
        // Cada lectura falla por separado. Nunca incluir mensajes técnicos en el chat.
        async function leer(nombre, fn) {
            try { return await fn(); } catch { return avisar('No pude consultar ' + nombre); }
        }
        let gastado = null;
        const secciones = {
            Finanzas:[
                leer('los gastos', () => {
                    const s = store.summary(hoy.slice(0,7));
                    gastado = s.total;
                    return 'Este mes van ' + dinero(s.total) + ' gastados' + (s.budget > 0 ? ' de un presupuesto de ' + dinero(s.budget) : '');
                }),
                leer('los pagos', () => {
                    const pagos = store.recurring().filter(p => p.next_due >= hoy && p.next_due <= hasta && p.amount > 0);
                    const hoyVencen = pagos.filter(p => p.next_due === hoy).map(p => p.name);
                    const luego = pagos.filter(p => p.next_due > hoy).sort((a,b) => a.next_due.localeCompare(b.next_due));
                    const fecha = new Intl.DateTimeFormat('es-PA', {day:'numeric',month:'short',timeZone:'UTC'});
                    return unir([
                        hoyVencen.length && avisar((hoyVencen.length === 1 ? 'Hoy vence ' : 'Hoy vencen ') + lista(hoyVencen)),
                        luego.length && 'En los próximos días toca pagar ' + lista(luego.map(p => p.name + ' (' + fecha.format(Date.parse(p.next_due)) + ')')),
                    ]);
                }),
            ],
            Equipos:[
                f.devices && leer('los equipos', () => equipos(f.devices, avisar)),
                f.alexa && leer('Alexa', () => musica(f.alexa)),
            ],
            Servidor:[
                admin && f.sistema && leer('el servidor', async () => servidor(await f.sistema.ultima())),
                admin && f.recuperado && leer('el vigilante', () => f.recuperado() >= desde && 'El vigilante volvió a abrir Casita hoy'),
                admin && f.reinicios && leer('los reinicios', () => 'Hoy se pidieron ' + f.reinicios(desde) + ' reinicios'),
            ],
            Red:[admin && f.red && leer('la red', () => red(f.red, avisar))],
            'Seguridad y equipos raros':[
                admin && f.redEquipos && leer('los equipos de red', () => {
                    const raros = f.redEquipos.list().filter(d => d.nuevo || (!d.name && d.presente));
                    return raros.length && avisar(raros.length === 1 ? 'Hay un equipo nuevo o desconocido en la red' : 'Hay ' + raros.length + ' equipos nuevos o desconocidos en la red') + ' (' + lista(raros.map(d => d.name || d.ip || 'sin nombre')) + ')';
                }),
                leer('AdGuard', () => unir([adguard(f.dns?.(),'AdGuard DNS', avisar), admin && adguard(f.dnsLocal?.(),'AdGuard Home', avisar)])),
                admin && f.monitors && leer('la vigilancia', () => {
                    const s = f.monitors.status();
                    return unir([s.disk?.low && avisar('Queda poco espacio en disco'), ...Object.entries(s.services || {}).filter(([,v]) => !v.ok).map(([k]) => avisar(k + ' no responde'))]);
                }),
            ],
            Pendientes:[
                leer('las tareas', () => pendientes(store.openTasks().filter(t => t.due_date === hoy).map(t => t.title))),
                perfil && f.reminders && leer('los recordatorios', () => pendientes(f.reminders.due(perfil,hoy).filter(r => r.next_due === hoy).map(r => r.title))),
                perfil && leer('los recordatorios del chat', () => pendientes(store.db.prepare('SELECT texto FROM ai_recordatorio WHERE profile=? AND sent IS NULL AND at>=? AND at<? ORDER BY at').all(perfil,desde,desde+dia).map(r => r.texto))),
            ],
        };
        const partes = [], choices = [];
        for (const [titulo, lecturas] of Object.entries(secciones)) {
            const lineas = (await Promise.all(lecturas)).filter(Boolean);
            if (!lineas.length) continue;
            partes.push('## ' + titulo + '\n- ' + lineas.map(l => /[.!?]$/.test(l) ? l : l + '.').join('\n- '));
            if (titulo === 'Red') choices.push({ label:'Ver la red', text:'Abre la red' });
            if (titulo === 'Equipos') choices.push({ label:'Ver equipos', text:'Abre equipos' });
        }
        // Las lecturas terminan en distinto orden. Priorizar pagos y equipos desconectados.
        const prioridad = a => a.startsWith('Hoy venc') ? 0 : a.includes('desconectado de LG') ? 1 : 2;
        alertas.sort((a,b) => prioridad(a) - prioridad(b));
        const n = alertas.length;
        const revisar = alertas;
        partes.unshift('## Para revisar\n' + (n ? revisar.map(a => '- ' + a + '.').join('\n') : 'Todo en orden.'));
        const resumenVoz = n ? (n === 1 ? 'Hay una cosa para revisar. ' : 'Hay ' + n + ' cosas para revisar. ')
            + lista(alertas)+'.'
            : 'Todo en orden. Este mes van ' + dinero(gastado) + ' gastados.';
        return { answer:partes.join('\n\n'), resumenVoz, choices, evidence:[], recommendations:[], caveat:null };
    };
}
