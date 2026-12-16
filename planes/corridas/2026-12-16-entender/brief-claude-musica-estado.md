# Brief · Claude · música, teléfonos y gráficas de Estado

Antes de empezar, lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-16-entender/REGLAS.md`. Tu reserva ya está en `docs/agentes/TABLERO.md`.

**Archivos que puedes tocar:**
- `web/**`;
- `server/spotify.mjs`, `server/sistema.mjs`, `server/api.mjs`, `server/notify.mjs` y `server/household.mjs` (solo para leer la IP de la sesión);
- pruebas nuevas en `tests/musica-telefonos.test.mjs` y `tests/historial-estado.test.mjs`.

**No toques** `server/asistente/**`, `server/voz.mjs` ni otras pruebas: Codex trabaja ahí a la vez. Svelte 5 con runes. Todo en español.

## Casillas
- [x] **1 · «A continuación» repite la canción.**
  - **Qué pasa:** con «crushed» de Freya Skye sonando en la Echo Dot de Stephany, la cola de la pantalla de la canción (`web/components/PantallaCancion.svelte`) muestra «crushed» 10 veces o más. Es un comportamiento conocido de `/me/player/queue` de Spotify: repite la pista actual cuando está en «repetir canción», o cuando el aparato (Alexa) no tiene contexto.
  - **Arreglo en el servidor** (donde `server/spotify.mjs` lee la cola), así todas las pantallas lo reciben limpio:
    - quitar del inicio las entradas con la misma `uri` que la actual;
    - quitar los duplicados seguidos.
  - Si solo quedaba la actual repetida, la cola queda vacía y la web muestra «Se repite esta canción» si `repeat_state` es `track`; si no, el estado vacío normal.
  - Prueba con una respuesta simulada.
- [x] **2 · «Añadir parecidas» no repite.** `recomendar` en `server/spotify.mjs` hoy toma al azar de una búsqueda corta por artista. Al presionarlo otra vez, agrega las mismas 5 canciones.
  - **Excluir:** las `uri` que ya están en la cola actual, lo que suena y lo que se recomendó para ese perfil en las últimas 3 h (en memoria).
  - **Ampliar candidatas:** más páginas de búsqueda (`offset`) y, si hace falta, los álbumes del artista (`/artists/{id}/albums` → pistas). No uses `recommendations` ni `related-artists`: Spotify los cerró para apps nuevas.
  - **Si ya no hay nuevas:** «Ya añadí todas las que encontré de este artista».
  - Pruebas: dos llamadas seguidas no repiten ninguna `uri`.
- [x] **3 · El teléfono de cada perfil.** Gabriel y Stephany tienen cada uno un iPhone 17 Pro Max. En Tailscale los dos se llaman `iphone182…`, así que no se sabe cuál es de quién.
  - **Aprender el teléfono:**
    - cuando alguien abre Casita con su perfil desde un iPhone (`User-Agent` con iPhone), el servidor anota para ese perfil la IP (de la red local o de Tailscale, 100.x), el modelo del navegador y la última vez;
    - un solo registro por perfil y aparato, guardado con `store.setSetting` y sin consultas a la red;
    - en Ajustes, donde estén los datos del perfil: «Mi teléfono: iPhone · visto hace 2 min · 100.124.201.1», con un botón «Olvidar».
  - **Spotify en mi teléfono.** En la lista de destinos («Poner en» en `web/components/musica/PonerEn.svelte` y «Sonando en» de `PantallaCancion.svelte`), una entrada **«Mi iPhone»** para el perfil activo:
    1. **Si ya aparece en Spotify:** si el iPhone del perfil está en `spotify.devices` (tipo Smartphone, abierto hace poco), se transfiere ahí, como cualquier aparato. La primera vez que el perfil elige un aparato Smartphone de esa lista, se recuerda como «su iPhone en Spotify» (`id` y nombre), y desde entonces se muestra como «Mi iPhone».
    2. **Si no aparece y Casita está abierta en ese mismo iPhone:** se abre la app con un enlace a la canción actual (`https://open.spotify.com/track/<id>`, que iOS abre en Spotify). Al volver a Casita se ofrece «Pasar la música a este iPhone».
    3. **Si no aparece y Casita está abierta en otro aparato (la PC):** se manda una notificación push al teléfono de ese perfil, «Toca para abrir Spotify», con el enlace de la canción, usando las notificaciones que ya existen en `server/notify.mjs`. Si el perfil no tiene avisos activados, se dice así.
  - Pruebas del servidor: anotar el teléfono por perfil, olvidarlo, y elegir el paso 1 o el 3.
- [x] **4 · Gráficas del historial en Estado › Servidor.**
  - **Qué pasa:** en «Procesador y memoria», «Temperatura» y «Tarjeta gráfica» (rango 2 h), las líneas salen a trozos, con huecos largos. Hoy solo se lee «cada 30 segundos mientras alguien mira esta página», así que cuando nadie mira no hay datos.
  - **Arreglo:**
    - **En el servidor** (`server/sistema.mjs`), una lectura ligera **cada 2 minutos siempre**, solo de la máquina local, sin red ni procesos pesados;
    - si la temperatura y la tarjeta gráfica necesitan lanzar `nvidia-smi` o PowerShell, que sea una sola lectura combinada cada 2 min y que no se solape;
    - mientras alguien mira, se mantienen las lecturas de 30 s;
    - **en la gráfica** (`web/components/graficas/Linea.svelte` o la que use), los huecos cortos (hasta 3 lecturas faltantes) se unen y los largos (la PC apagada o suspendida) se marcan con un tramo punteado, no con líneas sueltas.
  - Revisa también 24 h, 7 días y 30 días: con promedios por bloque, la línea queda continua.
  - Pruebas: la agrupación y la regla de huecos.

## Verificación
Corre `npm test`, `npm run build` y `npm run wiki:lint`. No reinicies la app ni uses el puerto 4300 (Gabriel reinicia con el botón). Anota en `bitacora.md`, bajo «Claude · música, teléfonos y Estado», qué cambiaste y qué queda por probar en vivo, y borra tu fila del tablero. No lances subagentes.
