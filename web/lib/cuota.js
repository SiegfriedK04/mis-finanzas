// Avisos para no perder cuota de Codex o Claude: si una ventana está por reiniciarse con mucho sin usar.
// Puro (sin navegador ni red): lo prueba tests/cuota.test.mjs.
const HOUR = 3600000;
const ms = value => value > 1e12 ? value : value * 1000;            // acepta segundos o milisegundos

export const RULES = {
    '5h': [{ within: 1.5 * HOUR, left: 20 }],
    semana: [{ within: 24 * HOUR, left: 15 }, { within: 72 * HOUR, left: 40 }],
};

export function duration(minutes) {
    if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
    const d = Math.floor(minutes / 1440), h = Math.round(minutes % 1440 / 60);
    return d ? `${d} d${h ? ` ${h} h` : ''}` : `${h} h`;
}

// team: respuesta de /api/ai/team. announced: { codex: ms, claude: ms } con reinicios semanales anunciados a mano.
export function quotaAlerts(team, announced = {}, now = Date.now()) {
    const out = [];
    for (const agent of team?.agents || []) {
        if (agent.kind !== 'agente') continue;
        for (const w of agent.windows || []) {
            if (w.stale || !Number.isFinite(w.usedPercent)) continue;
            const left = Math.max(0, Math.round(100 - w.usedPercent)), rules = RULES[w.id] || [];
            const candidates = [];
            // la semana solo avisa por reinicios anunciados a mano: el uso real lo decide la ventana de 5 h
            if (w.resetsAt && w.id !== 'semana') candidates.push({ at: ms(w.resetsAt), announced: false });
            if (w.id === 'semana' && announced[agent.id] > now) candidates.push({ at: announced[agent.id], announced: true });
            for (const reset of candidates.sort((a, b) => a.at - b.at)) {
                const wait = reset.at - now;
                if (wait <= 0 || !rules.some(rule => wait <= rule.within && left >= rule.left)) continue;
                const name = w.id === '5h' ? 'la ventana de 5 h' : reset.announced ? 'la semana (reinicio anunciado)' : 'la semana';
                out.push({ key: `${agent.id}:${w.id}:${Math.round(reset.at / 60000)}`, agent: agent.id, window: w.id, left, at: reset.at,
                    level: wait <= HOUR || left >= 50 ? 'crit' : 'warn',
                    text: `A ${agent.name} le queda ${left} % de ${name} y se reinicia en ${duration(wait / 60000)}. Lánzale tareas para no perderlo.` });
                break;
            }
        }
    }
    return out.sort((a, b) => a.at - b.at);
}
