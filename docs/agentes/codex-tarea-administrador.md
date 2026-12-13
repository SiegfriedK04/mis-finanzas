# Tarea para Codex · Sección Administrador

Trabajas en `C:\Projects\Casita Hub` (Svelte 5 con runes, Vite). Responde a Gabriel en español.

Gabriel quiere una sección **Administrador**, visible solo para él (`session.admin`), con todo lo técnico en un solo lugar en vez de repartido en Ajustes.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md`, `docs/agentes/TABLERO.md`, `web/lib/secciones.js`, `web/App.svelte` (cómo se registran las páginas y secciones) y `web/pages/Ajustes.svelte`.
2. Tu reserva: **solo** `web/pages/Administrador.svelte` (nuevo), `web/lib/secciones.js`, `web/App.svelte` (solo registrar la página y su icono), `web/pages/Ajustes.svelte` (solo para quitar lo que se mude) y `tests/inicio.test.mjs` (solo la lista de secciones). Otra corrida de Codex trabaja en `server/media-*.mjs` e `index.mjs`, y Claude en `server/api.mjs`, `server/spotify.mjs` y `server/alexa.mjs`. **No toques el servidor:** usa las rutas que ya existen.
3. **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No reinicies la app.

## Qué construir

Una sección nueva **Administrador**, después de Ajustes en el menú y visible solo si `session.admin`, con una página `Administrador.svelte` que tenga:

1. **Servicios de Entretenimiento**: una tarjeta por servicio (Jellyfin, Sonarr, Radarr, Prowlarr, Bazarr, qBittorrent):
   - Estado con un punto de color, según `GET /api/media/status`. El administrador ve el detalle del error.
   - Para qué sirve, en una línea. Por ejemplo: "Sonarr · busca y pide las series".
   - Un botón **Abrir** a su página. Las direcciones son fijas: `http://127.0.0.1:8096`, `:8989`, `:7878`, `:9696`, `:6767`, `:8080`.
   - Una nota visible: "Estos enlaces abren solo desde la PC donde corre Casita". Si el navegador no es esa PC (`location.hostname` no es `127.0.0.1` ni `localhost`), desactiva el botón y muestra esa nota.
2. **Respaldos**: mueve aquí la sección de respaldos de Ajustes, con todo lo que hace hoy, y quítala de Ajustes.
3. **Accesos rápidos** a lo que ya existe y es de administrador: Equipo AI, Uso de IA, Red y privacidad, y la cuarentena de descargas (`#entretenimiento?vista=descargas`).
4. **Comandos útiles**: una lista corta con qué hace cada uno y un botón de copiar: `npm run entretenimiento -- --revisar`, `npm run entretenimiento:ajustar`, `npm run secreto`, `npm run restaurar` y `npm run capturas`.

Requisitos:
- Mismo estilo que el resto de la app. En el teléfono, a 390 px, nada se corta y los botones miden al menos 40 px. Compruébalo con `npm run capturas` y agrega la página a su recorrido si hace falta (`tools/capturas.mjs`, solo para agregarla; esa línea también es tuya).
- Si quien entra no es administrador, la sección no aparece en el menú y la página no muestra nada.

## Al terminar

1. `npm test`, `npm run build` y `npm run capturas`: sin problemas nuevos.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste. Vuelve a leer el tablero justo antes de editarlo.
