// Las secciones del menú. Cada página de antes es una pestaña dentro de su sección; las direcciones (#gastos, #redes…) no cambian.
export const SECTIONS = [
    { id: 'inicio', label: 'Inicio', pages: ['resumen'] },
    { id: 'agenda', label: 'Agenda', pages: ['agenda', 'proyectos'] },
    { id: 'compras', label: 'Compras', pages: ['compras'] },
    { id: 'hogar', label: 'Hogar', pages: ['dispositivos', 'redes'] },
    { id: 'estado', label: 'Estado', pages: ['servidor', 'internet'] },
    { id: 'finanzas', label: 'Finanzas', pages: ['gastos'] },
    { id: 'entretenimiento', label: 'Entretenimiento', pages: ['entretenimiento'] },
    { id: 'asistente', label: 'Casita', pages: ['asistente'] },
    { id: 'ajustes', label: 'Ajustes', pages: ['ajustes', 'equipo-ai', 'uso-ia'] },
    { id: 'administrador', label: 'Administrador', pages: ['administrador'] },
];
export const TAB_LABELS = {
    servidor: 'Servidor', internet: 'Internet',
    agenda: 'Calendario y tareas', proyectos: 'Proyectos y metas', dispositivos: 'Dispositivos', redes: 'Red y privacidad',
    gastos: 'Finanzas', ajustes: 'General', 'equipo-ai': 'Equipo AI', 'uso-ia': 'Uso de IA',
};
// solo el administrador ve estas pestañas
export const ADMIN_PAGES = ['administrador', 'equipo-ai', 'uso-ia', 'servidor', 'internet'];
// Secciones que siempre están disponibles para los perfiles con acceso.
export const FIXED_SECTIONS = ['inicio', 'ajustes', 'administrador'];
// Direcciones y preferencias guardadas de antes: Ingresos y Presupuesto ya no son pestañas.
export const LEGACY_PAGES = { pagos: 'gastos', presupuesto: 'gastos', ingresos: 'gastos' };
export const sectionOf = page => SECTIONS.find(s => s.pages.includes(LEGACY_PAGES[page] || page)) || SECTIONS[0];
export function pagesOf(section, { admin = false, tabsHidden = [] } = {}) {
    const all = section.pages.filter(p => admin || !ADMIN_PAGES.includes(p));
    const shown = all.filter(p => p === 'ajustes' || !tabsHidden.includes(p));
    return shown.length ? shown : all.slice(0, 1);
}
export function menuOf({ admin = false, menuHidden = [], tabsHidden = [] } = {}) {
    return SECTIONS.filter(s => FIXED_SECTIONS.includes(s.id) || !menuHidden.includes(s.id))
        .map(s => ({ ...s, visible: pagesOf(s, { admin, tabsHidden }) }))
        .filter(s => s.visible.length > 0);
}

// El menú de escritorio y los cuatro accesos móviles son independientes.
// La barra del teléfono ya no lleva «Más»: el menú completo se abre con el botón de arriba a la izquierda.
export const DEFAULT_BOTTOM = ['inicio', 'finanzas', 'agenda', 'hogar'];
export function sidebarOf(options) {
    const order = ['inicio','finanzas','agenda','compras','hogar','estado','entretenimiento','asistente','ajustes','administrador'];
    return menuOf(options).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
}
export const WIDTHS = { proximo:1, casa:3, sonando:2, hoy:2, pagos:1, semana:2, lista:1, atender:2, meta:1, adguard:2, equipo:2, biblioteca:4 };
export function bottomOptions(options) {
    return menuOf({ ...options, menuHidden: [] }).filter(s => s.id !== 'asistente');
}
export function bottomOf(saved, options) {
    const allowed = bottomOptions(options);
    // las preferencias viejas pueden traer 'mas': se descarta y su lugar lo toma el siguiente favorito
    const ids = [...new Set([...(Array.isArray(saved) ? saved : []).filter(id => id !== 'mas'), ...DEFAULT_BOTTOM])];
    return ids.map(id => allowed.find(s => s.id === id)).filter(Boolean).slice(0, 4);
}

export function normalizeCards(order, hidden, admin) {
    const keys = Object.keys(WIDTHS);
    const known = value => Array.isArray(value) ? value.filter(k => keys.includes(k)) : [];
    const previous = known(order);
    const sorted = [...new Set([...previous, ...keys])];
    const excluded = new Set(known(hidden));
    // Antes, ocultar «Por atender» también ocultaba los pagos.
    if (!previous.includes('pagos') && excluded.has('atender')) excluded.add('pagos');
    if (!sorted.some(k => (admin || k !== 'equipo') && !excluded.has(k))) excluded.delete('proximo');
    return { order: sorted, hidden: [...excluded] };
}
