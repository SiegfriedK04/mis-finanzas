// npm run autostart      → Mis Finanzas arranca sola (minimizada) cada vez que entras a Windows
// npm run autostart:off  → ya no arranca sola
// Escribe "Mis Finanzas.cmd" en tu carpeta de Inicio de Windows (shell:startup).
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (process.platform !== 'win32' || !process.env.APPDATA) { console.log('Esto es solo para Windows.'); process.exit(1); }
const FILE = join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Mis Finanzas.cmd');

if (process.argv[2] === 'off') {
    if (existsSync(FILE)) { rmSync(FILE); console.log('Listo: Mis Finanzas ya no arranca sola con Windows.'); }
    else { console.log('No estaba puesta para arrancar sola.'); }
} else {
    writeFileSync(FILE, ['@echo off', `cd /d "${ROOT}"`, 'start "Mis Finanzas" /min cmd /k npm start', ''].join('\r\n'));
    console.log(`Listo: Mis Finanzas arranca sola cada vez que entras a Windows (${FILE}).`);
    console.log('La ventana minimizada "Mis Finanzas" es la app: si la cierras, la página deja de abrir.');
}
