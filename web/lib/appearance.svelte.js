const DEFAULTS = { primary: '#007aff', secondary: '#34c759' };
const validHex = value => /^#[0-9a-f]{6}$/i.test(String(value || '').trim());
const stored = key => { try { return localStorage.getItem(key); } catch { return null; } };

export const appearance = $state({
    mode: stored('mf.mode') === 'dark' ? 'dark' : 'light',
    primary: validHex(stored('mf.primary')) ? stored('mf.primary').toLowerCase() : DEFAULTS.primary,
    secondary: validHex(stored('mf.secondary')) ? stored('mf.secondary').toLowerCase() : DEFAULTS.secondary,
});

export function applyAppearance(next = {}) {
    if (next.mode === 'light' || next.mode === 'dark') { appearance.mode = next.mode; }
    if (validHex(next.primary)) { appearance.primary = next.primary.toLowerCase(); }
    if (validHex(next.secondary)) { appearance.secondary = next.secondary.toLowerCase(); }
    document.documentElement.dataset.mode = appearance.mode;
    document.documentElement.style.setProperty('--user-primary', appearance.primary);
    document.documentElement.style.setProperty('--user-secondary', appearance.secondary);
    localStorage.setItem('mf.mode', appearance.mode);
    localStorage.setItem('mf.primary', appearance.primary);
    localStorage.setItem('mf.secondary', appearance.secondary);
}

export function resetAppearance() { applyAppearance({ mode: 'light', ...DEFAULTS }); }
export const isHex = validHex;

applyAppearance();
