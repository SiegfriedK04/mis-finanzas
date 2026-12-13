# Tarea para Codex · Sección «Estado»: el servidor (la laptop Alienware) y la red

Trabajas en `C:\Projects\Casita Hub`. Responde en español. Lee primero `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`.

Haz las partes **en orden**. Al terminar cada una, corre sus pruebas y anótala en la Bitácora del tablero (`2026-12-13 · Codex · N/5 …`). Si se acaba la cuota, lo hecho queda anotado.

## Qué pidió Gabriel (13-dic)
> Agrega una sección de estado del servidor. También mide el nivel de la red, su velocidad, latencia y eventos, por ejemplo si se cae o se desconecta. El estado del servidor es leer cómo está la laptop Alienware: su temperatura, el uso de recursos (CPU, GPU), cuánto almacenamiento le queda (esto ya lo tenemos), etc.

Casita Hub corre en esa laptop, con Windows 11 y Node ≥ 22. El disco ya se mide en `server/monitors.mjs` (`disk()`) y se muestra en `web/pages/Administrador.svelte`. Reutilízalo, no lo dupliques.

## Reserva (solo estos archivos)
- Nuevos: `server/sistema.mjs`, `server/red-monitor.mjs`, `web/pages/Servidor.svelte`, `web/pages/Internet.svelte`, `tests/sistema.test.mjs`, `tests/red-monitor.test.mjs`, `planes/estado-servidor.md`
- `server/index.mjs`: solo para crear y arrancar los dos monitores y pasarlos a la API
- `server/api.mjs`: solo las rutas nuevas `/api/sistema/*` y `/api/red/*`, y el parámetro nuevo de `createApi`. **No toques las rutas `spotify/*`**: Claude las está editando
- `server/db.mjs`: solo una tabla nueva (`CREATE TABLE IF NOT EXISTS net_event …`). No cambies tablas existentes
- `web/lib/secciones.js` y `web/App.svelte`: solo el registro de las dos páginas nuevas (`COMPONENT`, `SECTIONS`, `TAB_LABELS`, `ADMIN_PAGES`, orden de `sidebarOf`)
- `planes/README.md`: una línea para el plan nuevo

Claude edita al mismo tiempo **Agenda** (`web/pages/Agenda.svelte`, `web/components/agenda/**`), `web/components/RecordatoriosHogar.svelte`, todo lo de Spotify (`server/spotify.mjs`, las rutas `spotify/*` de `api.mjs`, `Entretenimiento.svelte`, `PantallaCancion.svelte`, `InicioEntretenimiento.svelte`, `web/lib/spotify-destinos.js`) y `web/styles.css`. No los toques.

No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No leas `.env`, `.secrets` ni `data/`. Las pruebas usan una base en memoria. **No reinicies la app**: lo hace Claude, con respaldo de la base antes, porque hay tabla nueva.

## 1. Lectura del equipo (`server/sistema.mjs`)
`createSistema({ run, now, os, monitors })`, con `run` inyectable (ejecuta PowerShell o un programa y devuelve stdout) para probar sin esta PC. Devuelve `{ snapshot(), history(), start(), stop() }`.
- **CPU**: uso total en % calculado con `os.cpus()` entre dos lecturas, modelo, núcleos y velocidad.
- **Memoria**: usada, libre y total (`os.totalmem/freemem`).
- **GPU**:
  - Si existe `nvidia-smi`: nombre, uso %, memoria usada y total, temperatura y consumo en W (`--query-gpu=… --format=csv,noheader,nounits`).
  - Si no existe, `Get-Counter '\GPU Engine(*engtype_3D)\Utilization Percentage'` sumado, sin temperatura.
- **Temperaturas**:
  - Primero LibreHardwareMonitor u OpenHardwareMonitor, si están corriendo (WMI `root/LibreHardwareMonitor`, clase `Sensor`, `SensorType='Temperature'`): CPU paquete y núcleos.
  - Si no, `MSAcpi_ThermalZoneTemperature` (puede fallar sin permisos de administrador).
  - Si nada funciona: `temperatura: null` y una nota en español que diga cómo activarla, por ejemplo «Instala y deja abierto LibreHardwareMonitor para ver la temperatura del procesador». **No instales nada.**
- **Batería** (es una laptop): %, si está enchufada y el tiempo restante (`Win32_Battery`). Si pasa de enchufada a batería, es un **evento de corte de luz** (parte 2).
- **Discos**: todas las unidades fijas (`Win32_LogicalDisk DriveType=3`) con libre y total. La del sistema sale de `monitors.disk()`.
- **Sistema**: nombre del equipo, Windows y versión, tiempo encendido (`os.uptime`), último arranque, tiempo encendida la app y memoria del proceso de Node.
- Muestreo cada 30 s, solo mientras haya alguien mirando (igual que el sondeo de `/api/events`: si nadie consulta en 2 min, se detiene). Historial en memoria de las últimas 2 h (CPU, memoria, GPU y temperatura) para dibujar líneas pequeñas.
- Las llamadas a PowerShell, con `-NoProfile`, un tiempo límite de 5 s, sin ventana visible (`windowsHide`), en una sola llamada por muestra (un script que devuelve JSON) y en caché. **Nunca más de una a la vez.**
- Rutas, solo admin: `GET /api/sistema` (foto actual + historial).

## 2. Red (`server/red-monitor.mjs` + tabla `net_event`)
`createRedMonitor({ store, ping, fetchImpl, run, now, notifier })`.
- **Latencia y pérdida**: cada 60 s, 4 pings al router (puerta de enlace, de `Get-NetRoute 0.0.0.0/0` o `route print`) y 4 a `1.1.1.1`. Guarda la media, el jitter y el % perdido. Historial de 24 h en memoria (un punto por minuto).
- **Conexión**: tipo (Wi-Fi o cable), nombre del adaptador, velocidad del enlace. Si es Wi-Fi, la señal en % y la banda (`netsh wlan show interfaces`; **no guardes el SSID ni la MAC**).
- **Eventos**, en la tabla nueva `net_event (id, ts, kind, detail, duration_ms)`:
  - `internet_caido` / `internet_vuelve`: 3 minutos seguidos sin respuesta de `1.1.1.1` ni de `8.8.8.8`, con la duración del corte al volver.
  - `router_caido` / `router_vuelve`: sin respuesta de la puerta de enlace.
  - `latencia_alta`: media > 150 ms durante 5 minutos.
  - `adaptador_desconectado` / `adaptador_conectado`.
  - `luz_bateria` / `luz_vuelve`: viene de la batería en `sistema.mjs`.
  - `servidor_arranca`: al iniciar la app, con el tiempo que estuvo apagada si se puede calcular (último `ts` guardado).
  - Guarda 90 días. Borra lo más viejo al arrancar.
- **Velocidad**: prueba con Cloudflare (`https://speed.cloudflare.com/__down?bytes=…` y `__up`). Primero un tamaño pequeño, para calcular cuánto descargar, y con un límite de 25 MB por prueba. Mide la bajada, la subida y la latencia en carga. A mano con `POST /api/red/velocidad` (una a la vez; si hay una en curso, responde 409) y automática cada 6 h. Guarda las últimas 30 en `setting` como JSON (`red:velocidad`). **No mandes ningún dato de la casa**: solo las descargas de prueba.
- **Avisos**: cuando vuelve el internet o la luz, manda un aviso al administrador con el `notifier` existente («El internet se cayó a las 14:02 y volvió a las 14:09 (7 min)»). Revisa en `server/notify.mjs` cómo se manda uno.
- **Rutas, solo admin:**
  - `GET /api/red`: estado actual, historial de latencia, últimas velocidades y eventos de los últimos 7 días.
  - `GET /api/red/eventos?dias=30`.
  - `POST /api/red/velocidad`.
- El sondeo de la red sí corre siempre, aunque nadie mire, porque los eventos deben quedar registrados. Que sea ligero.

## 3. Página «Servidor» (`web/pages/Servidor.svelte`)
- **Sección nueva en el menú:** `{ id: 'estado', label: 'Estado', pages: ['servidor', 'internet'] }`, con las pestañas «Servidor» e «Internet», solo para el admin (`ADMIN_PAGES`). En el orden del menú lateral va después de `hogar`.
- Sigue el estilo de las demás páginas: usa `Head.svelte`, los paneles y las clases de `web/styles.css` y las variables de color. Mira `Administrador.svelte` y `Redes.svelte`. Funciona en teléfono (una columna) y en PC (cuadrícula de 2 o 3 columnas, tarjetas de igual alto por fila).
- **Tarjetas:**
  - CPU: % grande, modelo y línea pequeña de 2 h en SVG.
  - GPU: %, memoria, temperatura y W.
  - Temperatura: CPU y GPU, con colores (verde < 70 °C, ámbar < 85 °C, rojo).
  - Memoria.
  - Discos: barras, la del sistema primero, y el mismo aviso de 30 GB / 15 GB que ya existe.
  - Batería y corriente.
  - Sistema: encendido desde, tiempo encendido, app encendida desde.
- Se actualiza cada 30 s mientras la página está abierta.
- Los textos son cortos, en español, sin jerga: «Procesador», «Tarjeta gráfica», «Memoria», «Almacenamiento», «Batería».

## 4. Página «Internet» (`web/pages/Internet.svelte`)
- **Cabecera de estado:** «Conectado» o «Sin internet», el tipo de conexión, la señal de Wi-Fi y desde cuándo está así.
- **Latencia:** al router y a internet, con un gráfico de 24 h (SVG, sin librerías nuevas). Los cortes van marcados en rojo.
- **Velocidad:** la última bajada y subida en Mbps, la fecha y el botón «Medir ahora», con su estado mientras mide. Debajo, una lista pequeña de las anteriores.
- **Eventos:** una lista por día con iconos y frases como «Se cayó el internet · 7 min», «Se fue la luz, la laptop siguió con batería · 12 min» o «La app se reinició».

## 5. Cierre
- Pruebas con `run`, `ping` y `fetchImpl` falsos: cálculo de la CPU, lectura de `nvidia-smi` y de su respaldo, temperatura ausente, detección del corte y de su vuelta con la duración, latencia alta, la prueba de velocidad con 409 si hay una en curso, y que las rutas sean solo para el admin (403 para un miembro).
- Corre `npm test`, `npm run build` y `npm run wiki:lint` sin errores.
- Crea `planes/estado-servidor.md` con el frontmatter del reglamento y las casillas marcadas, y agrega su línea en `planes/README.md`.
- Libera tu reserva y escribe en la Bitácora qué hiciste, qué probaste y qué falta.
