// Cerrar una hoja deslizándola hacia abajo (iPhone). Úsalo con `use:arrastre={{ cerrar, desplazable }}`.
// - `desplazable`: selector de la zona con scroll; si está desplazada hacia abajo, el gesto es del scroll y no cierra.
// - La hoja se mueve con la variable CSS `--dy` (su `transform` debe usarla: `translateY(var(--dy, 0px))`).
export function arrastre(node, opciones) {
    let o = opciones || {}, y0 = null, x0 = 0, dy = 0, activo = false, t0 = 0;
    const poner = (px, animar) => {
        node.style.transition = animar ? 'transform .22s ease' : 'none';
        node.style.setProperty('--dy', px + 'px');
    };
    function inicio(e) {
        const t = e.touches[0];
        const zona = o.desplazable ? e.target.closest?.(o.desplazable) : null;
        if (zona && zona.scrollTop > 0) { y0 = null; return; }
        if (e.target.closest?.('textarea,input,select')) { y0 = null; return; }
        y0 = t.clientY; x0 = t.clientX; dy = 0; activo = false; t0 = Date.now();
    }
    function mover(e) {
        if (y0 === null) return;
        const t = e.touches[0], d = t.clientY - y0;
        if (!activo) {
            if (Math.abs(t.clientX - x0) > Math.abs(d) && Math.abs(t.clientX - x0) > 10) { y0 = null; return; }
            if (d < -8) { y0 = null; return; }
            if (d > 8) activo = true; else return;
        }
        if (e.cancelable) e.preventDefault();
        dy = Math.max(0, d);
        poner(dy, false);
    }
    function fin() {
        if (y0 === null || !activo) { y0 = null; return; }
        const rapido = dy > 40 && Date.now() - t0 < 250;
        y0 = null; activo = false;
        if (dy > 100 || rapido) { poner(window.innerHeight, true); setTimeout(() => o.cerrar?.(), 160); }
        else poner(0, true);
    }
    node.addEventListener('touchstart', inicio, { passive: true });
    node.addEventListener('touchmove', mover, { passive: false });
    node.addEventListener('touchend', fin, { passive: true });
    node.addEventListener('touchcancel', fin, { passive: true });
    return {
        update(nuevo) { o = nuevo || {}; },
        destroy() {
            node.removeEventListener('touchstart', inicio); node.removeEventListener('touchmove', mover);
            node.removeEventListener('touchend', fin); node.removeEventListener('touchcancel', fin);
        }
    };
}
