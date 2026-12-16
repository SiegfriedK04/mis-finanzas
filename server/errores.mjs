// Texto seguro para el registro cuando algo falla sin que nadie lo atrape: la clase y el mensaje, en una línea,
// sin claves, tokens, correos, rutas de usuario ni cadenas largas que puedan ser credenciales.
const SECRETO = /(?:authorization|token|secret|password|clave|api[_-]?key|cookie)\s*[:=]\s*\S+|bearer\s+\S+|thinqpat_\S+|sk-\S+|gsk_\S+|\S+@\S+|[A-Za-z]:\\Users\\[^\\\s]+|\S{30,}/gi;

export function describirRechazo(motivo) {
    const clase = motivo instanceof Error ? String(motivo.name || motivo.constructor?.name || 'Error').replace(/[^\w$.]/g, '').slice(0, 40) || 'Error'
        : motivo == null ? 'Vacío' : typeof motivo === 'object' ? 'Objeto' : 'Valor';
    const mensaje = String(motivo instanceof Error ? motivo.message : typeof motivo === 'string' ? motivo : '')
        .replace(SECRETO, '[omitido]').replace(/\s+/g, ' ').trim().slice(0, 160);
    return `Falló una tarea en segundo plano sin manejo de errores · ${clase}${mensaje ? ': ' + mensaje : ''}`;
}
