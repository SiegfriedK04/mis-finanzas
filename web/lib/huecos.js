// Regla de huecos de las gráficas de línea (Estado). Se ignoran las lecturas vacías y se mira el tiempo entre dos lecturas
// con valor, medido en «pasos» (la cadencia normal de la gráfica):
//  · hasta `tolerancia` lecturas faltantes (3): la línea sigue continua, sin corte;
//  · más que eso (la PC apagada o suspendida): se parte en tramos y entre ellos va un trazo punteado, no líneas sueltas.
export const TOLERANCIA = 3;

export function faltantes(a, b, paso) {
    if (!Number.isFinite(paso) || paso <= 0) return 0;
    return Math.max(0, Math.round((b - a) / paso) - 1);
}

// → { solidos: [[punto, …], …], punteados: [[punto, punto], …] }
export function tramosConHuecos(puntos, key, paso, tolerancia = TOLERANCIA) {
    const solidos = [], punteados = [];
    let actual = [];
    for (const p of puntos) {
        if (p[key] == null) continue;
        const ultimo = actual.at(-1);
        if (ultimo && faltantes(ultimo.ts, p.ts, paso) > tolerancia) {
            solidos.push(actual);
            punteados.push([ultimo, p]);
            actual = [];
        }
        actual.push(p);
    }
    if (actual.length) solidos.push(actual);
    return { solidos, punteados };
}
