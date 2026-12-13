import { preferences } from './profile.svelte.js';
// Panamá: dólares (el Balboa vale lo mismo), punto decimal y coma de miles
const nf = new Intl.NumberFormat('es-PA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n) => preferences.values.hideMoney ? '••••' : n == null || !Number.isFinite(Number(n)) ? '—' : `${Number(n) < 0 ? '−' : ''}$${nf.format(Math.abs(Number(n)))}`;
export const today = () => new Date().toLocaleDateString('en-CA');
export const thisMonth = () => today().slice(0, 7);
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const monthName = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
export const shortMonth = (ym) => MONTHS[Number(ym.split('-')[1]) - 1].slice(0, 3);
export const shiftMonth = (ym, d) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1 + d, 1).toLocaleDateString('en-CA').slice(0, 7); };
export function day(s) {
    if (!s) { return '—'; }
    const t = today(), y = new Date(Date.now() - 86400e3).toLocaleDateString('en-CA');
    if (s === t) { return 'hoy'; }
    if (s === y) { return 'ayer'; }
    const [yy, mm, dd] = s.split('-').map(Number);
    return `${dd} ${MONTHS[mm - 1].slice(0, 3)}${yy !== new Date().getFullYear() ? ` ${yy}` : ''}`;
}
export const daysUntil = (s) => Math.round((Date.parse(`${s}T12:00:00`) - Date.parse(`${today()}T12:00:00`)) / 86400e3);
export const ago = (ts) => { if (!ts) { return 'nunca'; } const m = Math.round((Date.now() - ts) / 60e3); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
export const CADENCE = { daily: 'Cada día', weekly: 'Cada semana', biweekly: 'Cada 2 semanas', monthly: 'Cada mes', quarterly: 'Cada 3 meses', semiannual: 'Cada 6 meses', yearly: 'Cada año', custom: 'Personalizada' };
export const SOURCE = { manual: 'A mano', email: 'Gmail', photo: 'Foto', list: 'Lista', recurring: 'Pago fijo', assistant: 'Asistente' };
// a photo from the phone, shrunk to ≤ 1600 px JPEG before it goes up
export function photoData(file) {
    return new Promise((resolve, reject) => {
        const img = new Image(), url = URL.createObjectURL(file);
        img.onload = () => {
            const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
            c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            URL.revokeObjectURL(url);
            resolve({ type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] });
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo abrir la foto')); };
        img.src = url;
    });
}
