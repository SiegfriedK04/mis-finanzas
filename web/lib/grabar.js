// «Mantén para hablar»: graba el micrófono con MediaRecorder, mide el volumen para el orbe y entrega el audio.
// El audio se manda a esta PC (POST /api/voz/transcribir); no sale a ningún servicio externo.
export const MAX_GRABACION_MS = 60000;
export const puedeGrabar = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

const TIPOS = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

// Empieza a grabar. Devuelve una promesa con { parar(), cancelar() } (o null si no se pudo). El permiso del micrófono se pide aquí.
// onNivel(0..1): volumen actual · onFin(blob) al parar · onError(mensaje) · onCancelado() si se descartó solo
// Privacidad: si la app pasa a segundo plano (se minimiza, se bloquea el teléfono o se cambia de app), la grabación
// se descarta sin enviarse: Casita nunca escucha con la app fuera de la pantalla.
export async function grabar({ onNivel, onFin, onError, onCancelado }) {
    let flujo, ctx;
    try { flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { onError?.(e?.name === 'NotAllowedError' ? 'Permite el micrófono para Casita Hub en los ajustes del navegador.' : 'No se pudo abrir el micrófono.'); return null; }
    const tipo = TIPOS.find(t => MediaRecorder.isTypeSupported?.(t)) || '';
    let rec;
    try { rec = tipo ? new MediaRecorder(flujo, { mimeType: tipo }) : new MediaRecorder(flujo); }
    catch { flujo.getTracks().forEach(t => t.stop()); onError?.('Este navegador no puede grabar audio.'); return null; }
    const trozos = []; let cancelado = false, raf = 0, limite = 0, analizador = null, datos = null;
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC(); analizador = ctx.createAnalyser(); analizador.fftSize = 512;
        ctx.createMediaStreamSource(flujo).connect(analizador); datos = new Uint8Array(analizador.fftSize);
        ctx.resume?.();
    } catch { analizador = null; }
    const medir = () => {
        raf = requestAnimationFrame(medir);
        if (!analizador) return;
        analizador.getByteTimeDomainData(datos);
        let suma = 0; for (let i = 0; i < datos.length; i++) { const v = (datos[i] - 128) / 128; suma += v * v; }
        onNivel?.(Math.min(1, Math.sqrt(suma / datos.length) * 4));
    };
    rec.ondataavailable = e => { if (e.data?.size) trozos.push(e.data); };
    const descartar = () => { if (rec.state !== 'inactive') { cancelado = true; rec.stop(); onCancelado?.(); } };
    const alOcultar = e => { if (e.type === 'pagehide' || document.visibilityState === 'hidden') descartar(); };
    document.addEventListener('visibilitychange', alOcultar);
    window.addEventListener('pagehide', alOcultar);
    rec.onstop = () => {
        document.removeEventListener('visibilitychange', alOcultar); window.removeEventListener('pagehide', alOcultar);
        cancelAnimationFrame(raf); clearTimeout(limite); onNivel?.(0);
        flujo.getTracks().forEach(t => t.stop()); ctx?.close?.().catch(() => {});
        if (!cancelado) onFin?.(new Blob(trozos, { type: rec.mimeType || tipo || 'audio/webm' }));
    };
    rec.start(); raf = requestAnimationFrame(medir);
    limite = setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, MAX_GRABACION_MS);
    return {
        parar() { if (rec.state !== 'inactive') rec.stop(); },
        cancelar() { cancelado = true; if (rec.state !== 'inactive') rec.stop(); }
    };
}
