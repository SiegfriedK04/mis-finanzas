// Historial de Estado: agrupa muestras guardadas cada 5 minutos para las gráficas de Servidor e Internet.
const MIN = 60000, H = 60 * MIN, DIA = 24 * H, PANAMA = 5 * H;

export const RANGOS = {
    '24h': { ms: DIA, paso: 5 * MIN },
    '7d': { ms: 7 * DIA, paso: H / 2 },
    '30d': { ms: 30 * DIA, paso: 2 * H },
};
export const rangoValido = valor => RANGOS[valor] ? valor : '24h';
const r1 = n => n == null ? null : Math.round(n * 10) / 10;

// Promedio y máximo por intervalo; los intervalos sin datos no aparecen (la gráfica los deja en blanco).
export function agrupar(filas, campos, paso) {
    const grupos = new Map();
    for (const f of filas) {
        const k = Math.floor(f.ts / paso) * paso;
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k).push(f);
    }
    return [...grupos].map(([ts, fs]) => {
        const p = { ts };
        for (const c of campos) {
            const vs = fs.map(f => f[c]).filter(v => v != null);
            p[c] = vs.length ? r1(vs.reduce((a, b) => a + b, 0) / vs.length) : null;
            p[c + 'Max'] = vs.length ? r1(Math.max(...vs)) : null;
        }
        return p;
    });
}

export function resumen(filas, campo) {
    const vs = filas.map(f => f[campo]).filter(v => v != null).sort((a, b) => a - b);
    if (!vs.length) return null;
    return { prom: r1(vs.reduce((a, b) => a + b, 0) / vs.length), min: r1(vs[0]), max: r1(vs.at(-1)),
        p95: r1(vs[Math.min(vs.length - 1, Math.floor(vs.length * 0.95))]) };
}

// Patrón semanal en hora de Panamá: dias[0] es lunes, cada día trae 24 promedios (null si no hay datos).
export function patron(filas, campo) {
    const suma = Array.from({ length: 7 }, () => Array(24).fill(0)), n = suma.map(d => d.map(() => 0));
    for (const f of filas) {
        if (f[campo] == null) continue;
        const local = new Date(f.ts - PANAMA);
        const d = (local.getUTCDay() + 6) % 7, h = local.getUTCHours();
        suma[d][h] += f[campo]; n[d][h]++;
    }
    const dias = suma.map((d, i) => d.map((s, h) => n[i][h] ? r1(s / n[i][h]) : null));
    const horas = Array.from({ length: 24 }, (_, h) => {
        const vs = dias.map(d => d[h]).filter(v => v != null);
        return vs.length ? r1(vs.reduce((a, b) => a + b, 0) / vs.length) : null;
    });
    return { dias, horas };
}
