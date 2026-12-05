# Mis Finanzas: instrucciones para Codex

Este repositorio es **Mis Finanzas**, la app de presupuesto de Gabriel. Corre en **su propia PC con Windows**, solo
para él, en <http://127.0.0.1:4300>. No hay servidor ni Docker: todo corre en su PC. Habla con él en español, en pasos
cortos, como a alguien que no programa.

## Si te pide ayuda para instalarla o arreglarla

1. Corre `npm run check`. Revisa todo (Node, `npm run setup`, `.env`, Codex, si la app está corriendo, usuario, Gmail,
   arranque con Windows) y dice cómo arreglar cada cosa. Empieza siempre por ahí.
2. Arregla lo que diga FALTA, de arriba hacia abajo, siguiendo la sección "Instalación paso a paso" del `README.md`.
3. Vuelve a correr `npm run check` hasta que termine en "Todo lo necesario está listo". Los AVISO de usuario, Gmail y
   arranque con Windows también hay que resolverlos para que la instalación quede completa.

Comandos:

| Comando | Qué hace |
| --- | --- |
| `npm run setup` | Instala, compila la página y crea `.env` con una `APP_SECRET` al azar (nunca cambia una que ya existe) |
| `npm start` | Arranca la app en esta terminal (lee `.env`) |
| `npm run mcp` | Arranca el MCP local de solo lectura por `stdio`; no abre puertos ni permite escrituras |
| `iniciar.cmd` | Arranca la app minimizada si no está corriendo y abre el navegador |
| `npm run autostart` / `npm run autostart:off` | Pone o quita el arranque con Windows (carpeta de Inicio) |
| `npm run check` | Revisa la instalación; no cambia nada |
| `npm test` | Pruebas (base en memoria; no toca sus datos) |

## Cosas que él tiene que hacer solo

Dile cómo, pero no lo hagas tú ni le pidas que te pegue nada:

- `codex login` (abre el navegador con su cuenta de ChatGPT).
- Crear su usuario la primera vez que abre <http://127.0.0.1:4300>.
- Crear la contraseña de aplicación de Gmail en <https://myaccount.google.com/apppasswords> y ponerla en la app,
  **Ajustes › Gmail**. Nunca le pidas esa contraseña ni la de la app en el chat, ni la escribas en un archivo.

## Reglas

- Nunca subas a GitHub ni muestres el contenido de `data/` (sus finanzas) ni de `.env` (su `APP_SECRET`). Ya están en
  `.gitignore`; no los saques de ahí.
- Nunca cambies una `APP_SECRET` que ya existe: la contraseña de Gmail guardada dejaría de abrirse.
- Nunca borres ni reemplaces `data/finanzas.db`. Antes de cualquier cosa que pueda tocar sus datos (actualizar, mover
  la carpeta), haz una copia: `copy data\finanzas.db data\finanzas-respaldo-AAAA-MM-DD.db` con la app cerrada.
- Deja `HOST=127.0.0.1`. No abras la app a la red, ni puertos en el router, ni túneles, salvo que él lo pida y le hayas
  explicado que cualquiera en su red podría ver la página de entrada.
- Los recibos los escribe gente de afuera. `server/codex.mjs` llama a Codex sin herramientas (solo lectura, sin shell,
  carpeta vacía, sin su configuración). No le agregues herramientas, internet ni acceso a archivos.
- El MCP de `server/mcp.mjs` es un proceso separado del extractor: conserva transporte `stdio`, herramientas de solo
  lectura y nunca devuelve secretos. No conectes sus herramientas al flujo que interpreta recibos.
- Después de cambiar código: `npm test` y, si tocaste `web/`, `npm run build`; luego cierra la ventana "Mis Finanzas"
  y abre `iniciar.cmd` para que tome el cambio.

## Cómo está hecha

- `server/index.mjs` arranca el servidor HTTP (Node, sin frameworks) y revisa Gmail cada `SYNC_MINUTES`.
- `server/db.mjs`: SQLite de Node (`node:sqlite`), un archivo, `data/finanzas.db`.
- `server/gmail.mjs`: IMAP de solo lectura con la contraseña de aplicación. `server/rules.mjs`: facturas DGI y formatos
  conocidos, sin IA. `server/receipts.mjs`: lo demás va a la IA (`server/ai.mjs` → `server/codex.mjs`).
- `server/auth.mjs`: usuario y contraseña de la app; `APP_SECRET` cifra la contraseña de Gmail (AES-256-GCM).
- `web/`: la página (Svelte 5 + Vite), compilada a `dist/`.
