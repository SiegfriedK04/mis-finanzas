// Las fotos del lanzador de la TV (data URL, ~465 KB cada una) no caben en localStorage (~5 MB en Safari).
// Aquí se guardan en IndexedDB; en localStorage solo quedan el orden, los ocultos y el fondo elegido.
const BD = 'casita-galeria', TABLA = 'fotos';
function abrir() {
    return new Promise((ok, fallo) => {
        if (typeof indexedDB === 'undefined') return fallo(new Error('Sin IndexedDB'));
        const peticion = indexedDB.open(BD, 1);
        peticion.onupgradeneeded = () => peticion.result.createObjectStore(TABLA);
        peticion.onsuccess = () => ok(peticion.result);
        peticion.onerror = () => fallo(peticion.error);
    });
}
async function operar(modo, accion) {
    const bd = await abrir();
    try {
        return await new Promise((ok, fallo) => {
            const tx = bd.transaction(TABLA, modo), pedido = accion(tx.objectStore(TABLA));
            tx.oncomplete = () => ok(pedido?.result);
            tx.onerror = tx.onabort = () => fallo(tx.error);
        });
    } finally { bd.close(); }
}
export async function leerFotos(id) {
    const lista = await operar('readonly', t => t.get(id));
    return Array.isArray(lista) ? lista : [];
}
export function guardarFotos(id, fotos) {
    // Array.from: la lista llega como estado de Svelte (un Proxy) y IndexedDB no puede copiar Proxies (DataCloneError)
    const lista = Array.from(fotos, String);
    return operar('readwrite', t => lista.length ? t.put(lista, id) : t.delete(id));
}
