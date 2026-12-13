export function local(direccion) {
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(direccion)) throw Error('Solo se admiten servicios de esta PC.');
    return new URL(direccion).origin;
}

export function api(pc, base, clave, cabecera = 'X-Api-Key') {
    const origen = local(base);
    return async (ruta, datos, metodo = 'POST') => {
        const url = new URL(ruta, origen);
        if (url.origin !== origen || url.username || url.password) throw Error();
        const headers = clave ? { [cabecera]: clave } : {};
        const opciones = { headers, redirect: 'error', signal: AbortSignal.timeout(15000) };
        if (datos !== undefined) {
            opciones.method = metodo;
            if (datos instanceof URLSearchParams) opciones.body = datos;
            else {
                headers['Content-Type'] = 'application/json';
                opciones.body = JSON.stringify(datos);
            }
        }
        const respuesta = await pc.fetch(url.href, opciones);
        if (!respuesta.ok) throw Error();
        const texto = await respuesta.text();
        if (datos !== undefined) return texto;
        return JSON.parse(texto);
    };
}

export async function responde(pc, base, limite = 2000) {
    try {
        const r = await pc.fetch(local(base), { redirect: 'manual', signal: AbortSignal.timeout(limite) });
        await r.body?.cancel();
        return true;
    } catch { return false; }
}

export async function esperar(pc, nombre, base) {
    const inicio = pc.ahora();
    let siguiente = 0;
    while (pc.ahora() - inicio < 120000) {
        const ms = pc.ahora() - inicio;
        if (ms >= siguiente) {
            pc.log(nombre + ' · esperando (' + Math.floor(ms / 1000) + ' de 120 segundos)…');
            siguiente += 15000;
        }
        if (await responde(pc, base, Math.max(1, Math.min(2000, 120000 - ms)))) return true;
        await pc.pausa(Math.max(0, Math.min(2500, inicio + 120000 - pc.ahora())));
    }
    return false;
}
