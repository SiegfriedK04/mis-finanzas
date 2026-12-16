# Brief · Codex · tanda B · fallas que se notan

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-demo/REGLAS.md`. Solo `server/**` y `tests/**`. Las tandas 0 y A ya terminaron en este árbol: no rompas sus pruebas. Tu reserva ya está en `docs/agentes/TABLERO.md`. Todo en español. Si una casilla resulta riesgosa para mañana, déjala anotada en la bitácora en vez de forzarla.

## Casillas
- [x] **M1 · «Poner en la TV».**
  - Conecta con `force=false` y reintenta unos 20 s sin forzar un nuevo emparejamiento.
  - Abre Spotify por su id, sin descargar los íconos.
- [x] **M2 · Modo juego.** Solo cuenta la memoria de video de procesos de juegos conocidos. Un proyector o Teams no lo activan.
- [x] **M3 · Música.** Las rutas HTTP de música van dentro de `ordenar()`, con plazo.
- [x] **M5 · Arranque.** Precalentar al arrancar la foto de equipos y los perfiles de ThinQ, una sola vez y respetando A3.
- [x] **M6 · Voz.** Precalentar a Dalia (`voces()` y una frase corta sin reproducir) en `prepararAlArrancar`.
- [x] **M7 · Elegir aparato.** Espera a la red como máximo 1,5 s.
- [x] **M8 · Alexa.** Su «ahora suena» espera como máximo 2 s.
- [x] **M10 · Prueba de velocidad.**
  - Se puede apagar con un ajuste: la ruta que ya usa Estado o una nueva `POST /api/sistema/velocidad {activa}`. Anota la ruta en la bitácora para la web.
  - No corre en la hora siguiente a un uso activo.
- [x] **M11 · Mensajes cortos.** Con «sí» u «ok» sin contexto, Siri recibe «No te escuché bien» en vez de «Revisa la app».
- [x] **M12 · Spotify.** Al cambiar de aparato, comprueba de inmediato antes de esperar.
- [x] **L1 · Errores 500.** Responden en JSON.
- [x] **L2 · Notificaciones push.** Límite de 10 s.
- [x] **L3 · Apagar la TV.** Apagarla no da un error falso cuando el socket se cierra al apagarse.
- [x] **L4 · Respaldo de IA.** 30 s como máximo en total.
- [x] **L5 · Recibos.** Los errores de Codex con recibos devuelven 400.
- [x] **L6 · Registro de Spotify.** El registro anota la causa real de los errores de red de Spotify.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs`, `node planes/corridas/2026-12-15-demo/verificar-revision.mjs` y `npm run wiki:lint`. Anota en la bitácora de la corrida, bajo «Codex · tanda B», y borra tu fila del tablero. No reinicies la app ni uses el puerto 4300.
