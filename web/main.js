import '@fontsource-variable/geist';
import './styles.css';
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app') });

// El service worker recibe los avisos y, si el servidor no responde, muestra «Casita no responde» en vez de una pantalla en blanco.
if ('serviceWorker' in navigator) {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
