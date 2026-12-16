# Brief · Claude · tanda 4 (B6–B10 y C12)

Lee `docs/agentes/REGLAS.md` y la «Fase B · media/baja» y la C12 de `PLAN.md`. Toca `server/**` y `tests/**`, y en la web **solo** lo que pida C12. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## Casillas
- [ ] **B6, ThinQ** (`server/thinq.mjs`, `server/asistente/hogar.mjs`, `server/api.mjs` cerca de la línea 273):
  - los perfiles de los equipos quedan en caché unas 6 h;
  - un equipo con error 1222 («not connected») se pausa 10 minutos, sin consultarlo ni anotarlo en el registro en ese tiempo;
  - las órdenes y la pregunta «qué está encendido» usan la última foto en caché si es de menos de 60 s;
  - ninguna orden espera más de unos 8 s: si se pasa, «Le mandé la orden a LG; aún no confirma».
- [ ] **B7, Siri** (`server/api.mjs`, alrededor de las líneas 651–685):
  - el plazo pasa a unos 10 s, con «Sigo en eso; te aviso en el teléfono»;
  - cuando termina la respuesta diferida, se manda un **aviso al teléfono** del perfil, con el sistema que ya existe, y el resumen corto;
  - el error se anota en el registro en una sola línea;
  - si el dictado llega vacío: «No te escuché; intenta de nuevo.»
- [ ] **B8, Investigaciones** (`server/asistente/investigar.mjs` y `server/index.mjs`):
  - el límite interno se iguala a 5 minutos;
  - al arrancar Casita, las investigaciones que quedaron «buscando» pasan a error, con «Se interrumpió por un reinicio; vuelve a pedirla».
- [ ] **B9, Sondeo:**
  - el lanzador de la TV deja de sondear cada 350 ms: consulta solo después de una orden y con espera escalonada;
  - lo que suena en Spotify, sin consultas repetidas a menos de 5 s por perfil (caché).
- [ ] **B10, Prioridad baja:**
  - `unhandledRejection` anota la clase y el mensaje del error, nunca credenciales (`server/index.mjs` cerca de la línea 39);
  - la caché de la GPU es única (`sistema.mjs`);
  - la cola de PowerShell, separada por monitor.
- [ ] **C12, límites de voz** (`server/voz.mjs` y `server/api.mjs`): la cuota de 30 por minuto se separa en transcribir (20/min) y leer en voz alta (60/min), por perfil. Si la web tiene algún texto que dependa de eso, ajústalo en `web/`.
- [ ] **Pruebas** para cada punto, con dobles falsos: nada de ThinQ, Siri, Spotify ni la TV reales.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs`, `npm run build` (si tocaste `web/`) y `npm run wiki:lint`. Marca `items-claude-t4.md`, anota en la bitácora y borra solo tu reserva. No reinicies la app, no uses el puerto 4300, no leas `.env`, `.secrets`, `data/` ni `revisiones/` y no mandes órdenes reales.
