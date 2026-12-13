// Colores del fondo cuando la carátula no deja leerse o es gris.
export const NEUTRO = 'hsl(232 18% 26%)'; export const NEUTRO2 = 'hsl(250 14% 16%)';
// Los dos tonos más vivos de la carátula, con la saturación y la luz fijadas para que el texto blanco se lea.
// Se ignoran el blanco, el negro y los grises: con un promedio, una carátula casi blanca daba un fondo gris apagado.
export function paleta(d) {
    const cubetas = Array.from({ length:12 }, () => ({ w:0, s:0, h:0 }));
    let vivos = 0;
    for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, c = max - min;
        if (d[i + 3] < 128 || l < .08 || l > .94 || c < .01) continue;
        const sat = c / (1 - Math.abs(2 * l - 1));
        if (sat < .18) continue;
        let h = max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
        h = (h * 60 + 360) % 360;
        const w = sat * sat * (1.15 - Math.abs(l - .5));
        const k = cubetas[Math.floor(h / 30) % 12];
        k.w += w; k.s += sat * w; k.h += h * w; vivos += w;
    }
    const orden = cubetas.map((k, i) => ({ ...k, i })).filter(k => k.w > 0).sort((a, b) => b.w - a.w);
    if (!orden.length || vivos < 2) return [NEUTRO, NEUTRO2];
    const tono = k => ({ h:Math.round(k.h / k.w), s:k.s / k.w });
    const a = tono(orden[0]);
    const otro = orden.find(k => Math.min(Math.abs(k.i - orden[0].i), 12 - Math.abs(k.i - orden[0].i)) >= 2 && k.w >= orden[0].w * .2);
    const b = otro ? tono(otro) : { h:(a.h + 28) % 360, s:a.s };
    const pct = (x, lo, hi) => Math.round(Math.min(hi, Math.max(lo, x)) * 100) + '%';
    return [`hsl(${a.h} ${pct(a.s, .45, .78)} 34%)`, `hsl(${b.h} ${pct(b.s, .4, .72)} 22%)`];
}
