import os from 'node:os';
import { powershell, runProgram } from './sistema.mjs';

const MB = 1024 ** 2;
const grupos = [
    ['epic', 'Epic Games', ['EpicGamesLauncher.exe', 'EpicWebHelper.exe', 'EOSOverlayRenderer-Win64-Shipping.exe']],
    ['spotify-overlay', 'Spotify en Game Bar', ['SpotifyXboxGamebarWebView.exe'], 'No cierra Spotify'],
    ['codex-app', 'Codex', ['ChatGPT.exe', 'codex.exe'], 'Detiene también los trabajos de Codex en curso'],
    ['xbox-gamebar', 'Xbox Game Bar', ['GameBar.exe', 'GameBarFTServer.exe']],
    ['widgets', 'Widgets', ['Widgets.exe', 'WidgetService.exe']],
    ['phone-link', 'Enlace móvil', ['PhoneExperienceHost.exe'], 'Enlace móvil'],
];
const porNombre = new Map(grupos.flatMap(([id,, archivos]) => archivos.map(n => [n.toLowerCase(), id])));
const consulta = String.raw`
$ErrorActionPreference='Stop'
$p = Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,WorkingSetSize,ExecutablePath,SessionId
ConvertTo-Json -Compress -InputObject @($p | Select-Object Name,ProcessId,ParentProcessId,WorkingSetSize,SessionId,
    @{n='Paquete';e={$_.ExecutablePath -like '*\WindowsApps\OpenAI.Codex_*'}})
`;
const mayor = (a,b) => b.mb - a.mb;

function clasificar(filas, voz) {
    const indice = new Map(filas.map(p => [p.ProcessId, p]));
    const sesion = indice.get(process.pid)?.SessionId;
    const propios = { servidor: process.pid, ...voz?.pids?.() };
    const casita = Object.entries({ servidor:'Casita Hub', whisper:'Whisper', dalia:'Dalia' }).map(([id,nombre]) =>
        ({ id, nombre, mb: Math.round((indice.get(propios[id])?.WorkingSetSize || 0) / MB) }));
    const otros = new Map(), apps = new Map();
    let trabajando = false;
    for (const p of filas) {
        const nombre = p.Name.toLowerCase();
        if (nombre === 'codex.exe' && indice.get(p.ParentProcessId)?.Name.toLowerCase() !== 'chatgpt.exe') trabajando = true;
        if (Object.values(propios).includes(p.ProcessId)) continue;
        const id = porNombre.get(nombre);
        if (!id || !sesion || p.SessionId !== sesion || (id === 'codex-app' && !p.Paquete)) {
            otros.set(nombre, (otros.get(nombre) || 0) + Number(p.WorkingSetSize));
            continue;
        }
        if (!apps.has(id)) apps.set(id, []);
        apps.get(id).push(p);
    }
    const lista = [];
    for (const [id,nombre,,nota = ''] of grupos) {
        const procesos = apps.get(id);
        if (!procesos) continue;
        const ids = new Set(procesos.map(p => p.ProcessId));
        // /T incluye todos los descendientes. Cada arista que sale del grupo impide el cierre.
        const ajenos = filas.some(p => ids.has(p.ParentProcessId) && !ids.has(p.ProcessId));
        const bloqueo = id === 'codex-app' && trabajando ? 'Hay un trabajo de codex exec en curso.'
            : ajenos ? 'Hay otros programas que dependen de este grupo.' : '';
        lista.push({ id, nombre, procesos: procesos.length, cerrable: !bloqueo, nota: bloqueo || nota,
            mb: Math.round(procesos.reduce((s,p) => s + Number(p.WorkingSetSize), 0) / MB) });
    }
    return { apps: lista.sort(mayor), casita, otros: Array.from(otros, ([nombre,bytes]) =>
        ({ nombre, mb: Math.round(bytes / MB) })).sort(mayor).slice(0,6), porGrupo: apps };
}

export function crearOptimizador({ voz, run = runProgram, now = Date.now, equipo = os, log = console }) {
    const libre = () => Math.round(equipo.freemem() / MB);
    const medir = async () => clasificar(await powershell(run, consulta, 'optimizar'), voz);
    let cache, vence;
    async function memoria() {
        if (!cache || now() >= vence) {
            const { apps, casita, otros } = await medir();
            cache = { total: Math.round(equipo.totalmem() / MB), libre: libre(), apps, casita, otros };
            vence = now() + 5000;
        }
        return cache;
    }
    async function optimizar(datos) {
        if (!Array.isArray(datos?.apps) || typeof datos.voz !== 'boolean' ||
            Object.keys(datos).some(k => !['apps','voz'].includes(k)) ||
            datos.apps.some(id => !grupos.some(([clave]) => clave === id))) {
            throw Object.assign(Error('Selección de programas inválida.'), { code: 400 });
        }
        const libreAntes = libre(), cerradas = [], errores = [];
        for (const id of new Set(datos.apps)) {
            try {
                const { apps, porGrupo } = await medir();
                const app = apps.find(a => a.id === id);
                if (!app?.cerrable) {
                    errores.push({ id, motivo: app?.nota || 'El programa ya no está abierto.' });
                    continue;
                }
                const procesos = porGrupo.get(id);
                const raices = procesos.filter(p => !procesos.some(q => q.ProcessId === p.ParentProcessId));
                if (!raices.length) throw Error();
                for (const p of raices) {
                    await run('taskkill', ['/T','/F','/FI','IMAGENAME eq ' + p.Name,'/PID', String(p.ProcessId)]);
                }
                cerradas.push(id);
            } catch { errores.push({ id, motivo: 'No se pudo cerrar el programa.' }); }
        }
        if (datos.voz) {
            try { await voz.cerrar(); cerradas.push('voz'); }
            catch { errores.push({ id:'voz', motivo:'No se pudieron apagar los motores de voz.' }); }
        }
        cache = null;
        const libreDespues = libre(), cambio = libreDespues - libreAntes;
        log.log?.(`Sistema · optimizar · ${cerradas.join(', ')} · ${cambio >= 0 ? '+' : ''}${cambio} MB`);
        return { libreAntes, libreDespues, cerradas, errores };
    }
    return { memoria, optimizar };
}

export function vigilarMemoria(notifier, equipo = os, now = Date.now) {
    let seguidas = 0, ultimo = -Infinity;
    const plazo = 3 * 3600000;
    return async () => {
        const gb = equipo.freemem() / MB / 1024;
        seguidas = gb < 1.5 ? seguidas + 1 : 0;
        if (seguidas < 2 || now() - ultimo < plazo) return;
        ultimo = now();
        await notifier.notify('memoria', { profiles:['owner'], title:'Memoria de la PC',
            body:`La PC tiene poca memoria libre (${gb.toFixed(1).replace('.', ',')} GB). Abre Estado › Servidor › Optimizar.`,
            url:'/#estado', tag:'memoria-baja', dedupeMs:plazo });
    };
}
