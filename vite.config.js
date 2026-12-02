import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// "npm run dev" serves the page on 5173 and sends /api to the server (npm start, port 4300)
export default defineConfig({
    root: 'web',
    plugins: [svelte()],
    build: { outDir: '../dist', emptyOutDir: true },
    server: { proxy: { '/api': 'http://127.0.0.1:4300' } },
});
