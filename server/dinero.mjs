// Desplazar la coma en decimal evita perder el medio centavo al multiplicar por 100.
export function round2(valor) {
    const n = Number(valor);
    if (!Number.isFinite(n) || Math.abs(n) >= 1e14) return n;
    const [base, exponente = 0] = Math.abs(n).toString().split('e');
    const entero = Math.round(Number(base + 'e' + (Number(exponente) + 2)));
    return entero ? Math.sign(n) * entero / 100 : 0;
}
