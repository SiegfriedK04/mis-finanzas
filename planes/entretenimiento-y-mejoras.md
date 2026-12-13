---
titulo: Entretenimiento (Spotify, series y películas)
estado: activo
actualizado: 2026-12-13
responsable: Codex (conectores y guardián), Claude (pantallas e integración)
---

# Plan: Entretenimiento (Spotify, series y películas) y siguientes mejoras

Escrito el 2026-12-12. Los conectores, el guardián y Spotify ya cuentan con API y pantallas.

## Rediseño de diciembre · R4

- [x] Reunir Spotify y Alexa en Música. Mostrar carátula, letra sincronizada, controles y destinos en la pantalla de canción.
- [x] Agrupar Películas, Series, Estrenos, Pedidos y Descargas en Streaming. Mantener Descargas solo para el administrador.
- [x] Conservar Seguir viendo y mostrar las novedades de Jellyfin aunque falten los servicios de búsqueda.
- [x] Integrar el detalle de TV, aire y Echo con las imágenes y el selector de equipos en Hogar.
- [ ] Exponer desde el servidor el número de indexadores habilitados en Prowlarr. La interfaz distingue cero de un estado sin verificar.
- [ ] Comprobar en los equipos físicos el cambio de entrada, el lanzador y las órdenes de ThinQ y Alexa.

## 1. Idea general

Casita Hub sería la **pantalla única** y los servicios especializados trabajarían detrás. La app no descarga ni reproduce nada por sí misma: les pide las cosas a los servicios y muestra los resultados.

| Pieza | Para qué | Dónde corre |
|---|---|---|
| **Sonarr** | Series: buscar, seguir temporadas, bajar episodios nuevos al salir | Esta PC (Docker o instalador de Windows) |
| **Radarr** | Lo mismo para películas | Esta PC |
| **Prowlarr** | Un solo lugar para los indexadores; alimenta a Sonarr y Radarr | Esta PC |
| **qBittorrent** | El cliente de descargas | Esta PC |
| **Bazarr** | Subtítulos automáticos en español (y en inglés como respaldo) | Esta PC |
| **Jellyfin** | La biblioteca y la reproducción; tiene app para la LG webOS | Esta PC |
| **Plex** (más adelante) | Alternativa o complemento a Jellyfin, con acceso fuera de casa | Esta PC |
| **Spotify** | Controlar la música desde la app | API web de Spotify |

Todo queda escuchando **solo en 127.0.0.1**. Tailscale solo expone Casita Hub, que habla con cada servicio usando su clave de API. Las claves se guardan con `npm run secreto` y nunca llegan al navegador.

> Usarlo con contenido que tengan derecho a descargar (dominio público, material propio, fuentes legales). Algunos indexadores y trackers están prohibidos en Panamá o fuera de él; eso es decisión de ustedes y no lo automatiza la app.

## 2. Nueva sección «Entretenimiento» (la 8.ª del menú, ocultable)

Tendría estas pestañas, cada una ocultable como las demás:

1. **Ahora**
   - Lo que suena en Spotify: carátula, pausa/siguiente, volumen y en qué aparato suena.
   - Lo que se ve en la TV: Jellyfin o la app abierta (ya lo leemos de webOS).
2. **Series**
   - Las que se siguen, el próximo episodio de cada una y su estado (falta / bajando / lista / con subtítulos).
   - Buscador para agregar una serie con un toque (vía Sonarr).
3. **Películas**
   - Lo mismo con Radarr. Una película se pide y aparece "Buscando…", luego "Bajando 43 %" y al final "Lista para ver".
4. **Descargas**
   - Lo que baja qBittorrent: velocidad, tiempo restante, pausa y cancelación.
   - Los archivos bloqueados o en cuarentena, con el motivo.
5. **Estrenos**
   - El calendario de Sonarr y Radarr, que además aparecería en la **Agenda** como "Nuevo episodio de X".

En el **Inicio** se agregarían dos bloques opcionales:
- **Sonando ahora** (Spotify).
- **Para ver**: episodios nuevos listos y "seguir viendo" de Jellyfin, con el botón **Ver en la TV**, que enciende la TV, abre Jellyfin y va al episodio.

**Permisos**
- Stephany puede **pedir** una serie o película; se descarga sola si tú lo permites, o queda esperando tu OK.
- Solo el administrador ve Descargas y la configuración.

## 3. Descargas seguras: solo video y subtítulos

Varias capas, para que si una falla la siguiente lo detenga:

1. **Antes de bajar** (Sonarr/Radarr):
   - Perfiles de calidad que solo aceptan lanzamientos de video.
   - Palabras prohibidas en el nombre (`.exe`, `password`, `rar`, `codec required`…).
   - Sonarr y Radarr v4 ya marcan como peligrosos los lanzamientos con ejecutables y no los importan. Confirmarlo en la configuración.
2. **En qBittorrent**:
   - [x] Opciones › Descargas › Nombres de archivo excluidos. Se verificaron 302 patrones para 151 extensiones finales o intermedias. Marcan «No descargar» al agregar torrents. El guardián de Casita Hub rechaza los que no traen video admitido.
   - [x] Inicio detenido y programas externos desactivados al agregar o completar. Para volver a aplicar y comprobar los ajustes sin reinstalar, usar `npm run entretenimiento -- --proteger-descargas`.
   - [ ] Confirmar las reglas adicionales de Defender (ASR) con permisos de administración y verificar el guardián actualizado tras reiniciar Casita Hub.
3. **Al terminar** (Casita Hub revisa la carpeta de descargas):
   - **Lista blanca:** solo se aceptan video (`.mp4`, `.mkv`, `.m4v`, `.webm`) y subtítulos (`.srt`, `.ass`, `.ssa`, `.sub`, `.idx`, `.vtt`). Cualquier otra cosa se mueve a una **cuarentena** fuera de la biblioteca y se avisa.
   - Se comprueba que el archivo **realmente sea video** leyendo su cabecera, no solo su extensión. Un `pelicula.mp4` que en verdad es un ejecutable queda bloqueado.
   - **Análisis con Windows Defender** (`MpCmdRun -Scan -ScanType 3 -File …`) de cada descarga terminada; si encuentra algo, a cuarentena.
   - Un archivo de video sospechosamente pequeño (por ejemplo, una "película" de 2 MB) también va a revisión.
4. **Nunca se ejecuta nada**: ni Casita Hub ni los servicios abren los archivos descargados. Jellyfin solo los lee como video.
5. **Opcional:** qBittorrent detrás de una VPN, con "interfaz de red" fijada a la VPN para que no baje nada si la VPN se cae.

**Sobre .mp4 vs .mkv:** muchos lanzamientos vienen en `.mkv`, que también es solo video. Recomiendo aceptarlo, porque Jellyfin, Plex y la TV LG lo reproducen. Si prefieren solo `.mp4`, se puede convertir el `.mkv` sin pérdida de calidad (remux con ffmpeg).

## 4. Subtítulos (Bazarr)

- Idiomas: **español latino** primero, español de España después e inglés como respaldo.
- Proveedores: OpenSubtitles (requiere cuenta gratis), Subdivx y Subf2m, que tienen buen español latino.
- Se baja el subtítulo que **coincida con la versión del video**. Bazarr compara el nombre del lanzamiento y puede sincronizarlo solo si está desfasado.
- En Casita Hub, cada episodio muestra "Subtítulos: ES ✓ / EN ✓" y un botón "Buscar otros" si salen mal.

## 5. Spotify

- **Requisitos:**
  - Una app de desarrollador en Spotify (gratis), en modo desarrollo; alcanza para ustedes dos.
  - El inicio de sesión con PKCE, sin guardar contraseñas.
  - **Controlar la reproducción requiere Spotify Premium.**
- **Qué se puede:**
  - Ver lo que suena, pausar o reanudar, saltar, cambiar el volumen y elegir el aparato: la TV LG, el iPhone, la PC o una bocina con Spotify Connect.
  - Poner una playlist y buscar canciones.
- **Por voz:** "Casita, pon mi playlist de la mañana en la TV" pasa por el asistente con reglas rápidas, igual que los gastos.
- **Límite:** Spotify no deja reproducir *dentro* de Casita Hub sin su reproductor web, que exige Premium y un navegador abierto. Lo práctico es **controlar** lo que suena en otro aparato.

## 6. Plex (más adelante)

- Plex lee la misma carpeta de la biblioteca, así que no hay que duplicar nada.
- Casita Hub mostraría "Seguir viendo" de Plex igual que el de Jellyfin. **Ver en la TV** abriría la app de Plex en la LG.
- Ventaja de Plex: entrar desde fuera de casa sin Tailscale. Desventaja: algunas funciones son de pago (Plex Pass).
- Mi recomendación: **empezar con Jellyfin**, que es gratis, local y no necesita cuenta en la nube, y sumar Plex solo si hace falta verlo fuera de casa.

## 7. Requisitos de la PC

- **Disco:** una película 1080p ocupa de 2 a 10 GB y una temporada de 5 a 30 GB. Conviene un disco aparte de 2 TB o más para la biblioteca. Casita Hub avisaría al pasar del 85 % de uso.
- **Encendida:** las descargas y Jellyfin necesitan la PC prendida; ya es el caso con Casita Hub.
- **Docker Desktop** simplifica instalar y actualizar los 6 servicios con un solo `docker compose`. La alternativa son los instaladores de Windows de cada uno.

## 8. Fases sugeridas

| Fase | Qué | Tamaño |
|---|---|---|
| 0 | Instalar Jellyfin, qBittorrent (con la lista de exclusión) y Sonarr/Radarr/Prowlarr/Bazarr; carpeta de biblioteca; probar a mano | Tarde de configuración |
| 1 | Casita Hub: conexión a cada servicio (claves con `npm run secreto`), pestaña **Descargas** y el **guardián** (lista blanca, verificación de cabecera, Defender, cuarentena) | Grande; buena para Codex con pruebas |
| 2 | Pestañas **Series** y **Películas**: buscar, pedir, estado; pedidos de Stephany con aprobación | Mediana |
| 3 | **Spotify**: inicio de sesión, bloque "Sonando ahora", controles y por voz | Mediana |
| 4 | **Ver en la TV** (webOS abre Jellyfin), bloque "Para ver" en el Inicio y estrenos en la Agenda | Mediana |
| 5 | Plex, si hace falta fuera de casa | Pequeña |

**Reparto:** Codex hace los conectores de cada servicio y el guardián de archivos, con muchas pruebas (archivos falsos, extensiones disfrazadas, torrents con ejecutables). Claude hace las pantallas, los permisos y la integración con el Inicio y el asistente.

## 9. Otras mejoras pendientes de la app

Ordenadas por impacto:

1. **Respuestas naturales con Claude** en "Pídele algo a Casita": la ruta `cli` ya existe; falta usarla por defecto para conversar y dejar Ollama de respaldo.
2. **Arranque oculto con Windows:** para que un reinicio no abra la app en una pestaña que se pueda cerrar. Necesita tu aprobación.
3. **Cola de pedidos de cambios:** pedirle mejoras a la app desde el chat, implementarlas en una copia y aprobarlas desde Equipo AI.
4. **Respaldos automáticos** diarios de la base, conservando 14 días, con aviso si alguno falla.
5. **Notificaciones al iPhone** (PWA con push): un pago fijo que vence, una descarga lista, Codex con cuota por perder.
6. **Banco General:** la regla exacta para sus correos (falta un correo de muestra) y el ajuste del importador con un estado de cuenta real.
7. **Wallet:** investigar por qué no se disparó (registro detallado ya activo); alternativa con "Atajo personal" al tocar la notificación.
8. **Mantenimiento del hogar:** recordatorios repetidos (filtro del aire cada 3 meses, pago del agua, vacunas de la mascota) en la Agenda.
9. **Pruebas visuales automáticas:** convertir el guion de capturas con datos inventados (usado hoy) en una prueba que compare pantallas antes y después de cada cambio.
10. **Pulido visual pendiente:** las cifras de Ingresos y Presupuesto en una franja, y filas más compactas en Compras.
