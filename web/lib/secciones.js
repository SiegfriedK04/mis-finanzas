// Las secciones del menú. Cada página de antes es una pestaña dentro de su sección; las direcciones (#gastos, #redes…) no cambian.
export const SECTIONS = [
    { id: 'inicio', label: 'Inicio', pages: ['resumen'] },
    { id: 'agenda', label: 'Agenda', pages: ['agenda', 'proyectos'] },
    { id: 'compras', label: 'Compras', pages: ['compras'] },
    { id: 'hogar', label: 'Hogar', pages: ['dispositivos', 'redes'] },
    { id: 'finanzas', label: 'Finanzas', pages: ['gastos', 'ingresos', 'presupuesto'] },
    { id: 'entretenimiento', label: 'Entretenimiento', pages: ['entretenimiento'] },
    { id: 'asistente', label: 'Asistente', pages: ['asistente'] },
    { id: 'ajustes', label: 'Ajustes', pages: ['ajustes', 'equipo-ai', 'uso-ia'] },
    { id: 'administrador', label: 'Administrador', pages: ['administrador'] },
];
export const TAB_LABELS = {
    agenda: 'Calendario y tareas', proyectos: 'Proyectos y metas', dispositivos: 'Dispositivos', redes: 'Red y privacidad',
    gastos: 'Gastos', ingresos: 'Ingresos', presupuesto: 'Presupuesto', ajustes: 'General', 'equipo-ai': 'Equipo AI', 'uso-ia': 'Uso de IA',
};
// solo el administrador ve estas pestañas
export const ADMIN_PAGES = ['administrador', 'equipo-ai', 'uso-ia'];
// Secciones que siempre están disponibles para los perfiles con acceso.
export const FIXED_SECTIONS = ['inicio', 'ajustes', 'administrador'];
export const sectionOf = page => SECTIONS.find(s => s.pages.includes(page)) || SECTIONS[0];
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
