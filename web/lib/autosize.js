// La caja de texto crece con lo que se escribe (o se dicta con el teclado) hasta un máximo, en vez de cortar el texto.
// Uso: <textarea use:autosize={valor}>. El parámetro hace que se recalcule también cuando el texto cambia por código.
export function autosize(node, _value, max = 240) {
    const fit = () => { node.style.height = 'auto'; node.style.height = Math.min(node.scrollHeight + 2, max) + 'px'; node.style.overflowY = node.scrollHeight > max ? 'auto' : 'hidden'; };
    node.addEventListener('input', fit);
    queueMicrotask(fit);
    return { update() { queueMicrotask(fit); }, destroy() { node.removeEventListener('input', fit); } };
}
