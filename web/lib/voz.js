// Dictado por voz con el reconocimiento del navegador, solo en computadoras (Chrome y Edge).
// En el iPhone y otras pantallas táctiles fallaba seguido (escuchaba sin escribir y luego vencía el tiempo), así que ahí
// no se muestra el botón: el micrófono del teclado del iPhone dicta directo en la caja de texto.
export const vozDisponible = () => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition)
    && !window.matchMedia?.('(pointer: coarse)').matches;

// Escucha una frase. onText recibe el texto mientras se habla; onDone recibe el texto final al terminar.
export function escuchar({ onStart, onText, onDone, onError }) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { onError?.('Este navegador no ofrece dictado. Usa el micrófono del teclado.'); return null; }
    const recognition = new Recognition();
    recognition.lang = 'es-PA'; recognition.interimResults = true; recognition.continuous = false;
    let text = '';
    recognition.onstart = () => onStart?.();
    recognition.onresult = event => { text = Array.from(event.results).map(result => result[0].transcript).join(' ').trim(); onText?.(text); };
    recognition.onerror = event => {
        const messages = { 'not-allowed': 'Permite el micrófono para Casita Hub en los ajustes del navegador.', 'no-speech': 'No te escuché. Intenta de nuevo.',
            'service-not-allowed': 'El dictado no está disponible en este modo. Usa el micrófono del teclado.' };
        onError?.(messages[event.error] || `No se pudo usar el micrófono (${event.error}).`);
    };
    recognition.onend = () => onDone?.(text);
    try { recognition.start(); } catch { onError?.('No se pudo iniciar el micrófono.'); return null; }
    return recognition;
}
