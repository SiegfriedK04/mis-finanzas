---
titulo: Bitácora · corrida 2026-12-16 · entender
estado: activo
actualizado: 2026-12-16
responsable: Claude
---

# Bitácora · corrida 2026-12-16 · entender

## Claude · coordinación
- 21:46 · Plan aprobado. Etapa 1: arreglos de la revisión 21:05, Probar Casita (foto real y equipos), música elegida a mano que se aprende y «Aprendidas» en lugar de «Frases por aprobar».

## Codex · etapa 1

- Servidor y pruebas de los once puntos del encargo. El diagnóstico solo se ejecuta a petición del administrador. La foto queda fuera de Git. En simulación se intentó restaurar el valor inicial incluso cuando falló la primera orden.
- Alexa sí llega desde index a las fuentes del motor. Encontré una causa reproducible del aviso falso. Si faltaba la Echo, el nombre no coincidía o no se leía el volumen, controlar reintentaba con solo Spotify. Al faltar Alexa en ese segundo intento, el mensaje daba por desconectada la cuenta. Eliminé esa inferencia. Además, destinos omitía la consulta si el estado aún no era ready, aunque devices puede reconectar. No comprobé la sesión real de esa noche.
- Pasaron 708 pruebas, 321/321 cotidianas, 10/10 abiertas al respaldo, 217/217 revisiones y 6541/6541 casos de cobertura. Corpus generado 17446/17456 sin respaldo (99,94 %). Cero acciones inventadas. Se corrigieron regresiones de selección, perfiles de ventilador y vencimiento del plazo al listar aparatos.
- Queda la validación de Gabriel con los equipos reales tras el reinicio coordinado. No se usó el puerto 4300 ni se creó una foto real.

### Verificador simulado de las 21:05

```text
» Pon el ventilador de Ultrón A4
  [equipo_accion] Listo: Ultron con el ventilador en nivel 4. · pide confirmar {"type":"devices_undo","done":true,"doneLabel":"Hecho","label":"Deshacer","summary":"Ultron con el ventilador en nivel 4 · envió [ ["ac1","fan","MID_HIGH"] ]

» Ponlo en velocidad bajo
  [equipo_accion] Listo: Ultron con el ventilador en nivel 1. · pide confirmar {"type":"devices_undo","done":true,"doneLabel":"Hecho","label":"Deshacer","summary":"Ultron con el ventilador en nivel 1 · envió [ ["ac1","fan","LOW"] ]

» Pon Ultron en velocidad baja
  [equipo_accion] Listo: Ultron con el ventilador en nivel 1. · pide confirmar {"type":"devices_undo","done":true,"doneLabel":"Hecho","label":"Deshacer","summary":"Ultron con el ventilador en nivel 1 · envió [ ["ac1","fan","LOW"] ]

» Okay, guys.
  [incomprensible] No te entendí, ¿me lo dices de otra forma?

» Baja el volumen de Echo Dot
  [musica_control] Volumen al 30 %. · envió [ ["volumen","E1",30] ]

» Echo Dot de Stephany
  [echo] Sí, detecto Echo Dot de Stephany. Suena «Golden» de HUNTR/X en Spotify · Echo Dot de Stephany.

» Baja el volumen de Echo Dot de Stephany
  [musica_control] Volumen al 30 %. · envió [ ["volumen","E1",30] ]

» Reproduce Golden de K-Pop
  [musica_poner] Listo: suena «Golden» de HUNTR/X en la Echo Dot de Stephany. · envió [ ["spotify","play","u:golden"] ]

» Reproduce Golden de K-Pop Demon Hunters
  [musica_poner] Listo: suena «Golden» de HUNTR/X en la Echo Dot de Stephany. · envió [ ["spotify","play","u:golden"] ]

» Reproduce una canción de Ed Sheeran
  [musica_poner] Listo: suena «Perfect» de Ed Sheeran en la Echo Dot de Stephany. · envió [ ["spotify","play","u:perfect"] ]

» Luego de esa canción, reproduce una de Justin Bieber
  [musica_poner] Agregué 1 canción a la cola: «Baby». · envió [ ["spotify","cola","u:baby"] ]

» Luego de esa canción pon una canción de Justin Bieber
  [musica_poner] Agregué 1 canción a la cola: «Baby». · envió [ ["spotify","cola","u:baby"] ]

» No veo las opciones de la canción de Justin Bieber
  [-] No hay opciones pendientes. Cuando pides una canción de un artista para después, agrego la más popular a la cola.

» Reproduce luego la canción de Crushed de Frey Sky
  [musica_poner] Agregué 1 canción a la cola: «Crushed». · envió [ ["spotify","cola","u:crush"] ]

» Reproduce la canción Crush de Freya Sky
  [musica_poner] Listo: suena «Crushed» de Freya Skye en la Echo Dot de Stephany. · envió [ ["spotify","play","u:crush"] ]

» Reproduce el DJ en Spotify
  [musica_poner] Le pedí el DJ de Spotify a Echo Dot de Stephany. · envió [ ["dj","E1"] ]

» Reproduce a DJ Fabi en Spotify
  [musica_poner] Le pedí el DJ de Spotify a Echo Dot de Stephany. · envió [ ["dj","E1"] ]

» *repeat*
  [repetir] Le pedí el DJ de Spotify a Echo Dot de Stephany.
```

## Claude · web etapa 1

- 1 · Opciones en el orbe: `ChatMensaje` tiene la prop `soloOpciones`; `pages/Asistente.svelte` dibuja los botones de `choices` en un bloque propio bajo la zona que se desplaza (siempre visible, botones de 44 px, usa el mismo `choose()`). En Enfoque ya no se dibujan dentro de la respuesta, para no duplicarlos. Por voz, «la primera» se envía como pregunta normal (el orbe no se bloquea con opciones pendientes); la resolución la hace el servidor.
- 2 · Aprendidas: `AjustesCasita.svelte` pierde «Frases por aprobar» (y su código/estilos) y gana la sección «Aprendidas» (frase, lo que entendió, origen, «Olvidar»; visible para cualquier perfil; oculta si la ruta da 404). **No se quitó la burbuja de `App.svelte`**: ese `approvals` cuenta dispositivos por aprobar de Ajustes, no frases; quitarla rompería la aprobación de aparatos.
- 3 · Probar Casita: tarjeta en `pages/Servidor.svelte` (solo admin) con «Comprobar» y «Probar equipos reales» (con `ConfirmDialog`), estado «Probando… hasta 1 minuto» y lista de pasos ✓/✗/—, ms y detalle, más «Foto de la casa actualizada».
- Probado: `npm run build` sin avisos nuevos (queda uno antiguo de MapaHoras), `npm run wiki:lint` 0/0. No probado en navegador ni contra el servidor (las rutas nuevas aún no corren): falta verlo tras el reinicio.

## Claude · pedido de Gabriel (16-dic, madrugada)
- Se quitó el DJ de Spotify: los botones de AlexaPanel y PonerEn, la ruta `/api/alexa/dj` y la orden por voz. La Echo ponía canciones que se llaman «DJ». Ahora «pon el DJ» explica que se abre desde la app de Spotify y no manda nada.
- El botón grande de reproducir de la Echo se veía corrido porque la clase `main` chocaba con la columna `.main` del panel. Se renombró a `principal` y ahora usa el estilo de la pantalla de la canción.
- «Reiniciar Casita» y «Optimizar» usan ConfirmDialog en vez del `confirm()` del navegador.
- Pasaron 708 pruebas, 321/321 cotidianas, 217/217 de revisiones y 0 inventadas. La compilación y wiki:lint pasaron sin errores.

## Claude · música, teléfonos y Estado
- **1 · Cola:** `server/spotify.mjs` (`limpiarCola`) quita la canción actual del inicio de «A continuación» y los duplicados seguidos, antes de recortar a 10. Si solo quedaba la actual repetida, la cola sale vacía y `PantallaCancion` muestra «Se repite esta canción» cuando `repeat` es `track`.
- **2 · Parecidas:** `recomendar` excluye lo que ya está en la cola, lo que suena y lo recomendado a ese perfil en las últimas 3 h (en memoria). Pide hasta 3 páginas de búsqueda por artista (offset 0/10/20) y, si faltan, pistas de los álbumes del artista (`/artists/{id}/albums`). Si no hay nuevas devuelve `{ queued: 0, message: 'Ya añadí todas las que encontré de este artista.' }`.
- **3 · Teléfono:** `server/notify.mjs` gana `createTelefonos` (setting `telefono:<perfil>`: IP, modelo y última vez, solo desde un iPhone, máx. 1 escritura por minuto) y `avisarDirecto`. `server/api.mjs`: `GET/DELETE /api/telefono` y `POST /api/spotify/mi-iphone` (1: transferir si Spotify ya lo ve; 2: devolver el enlace para abrir Spotify si Casita está en ese iPhone; 3: aviso push «Toca para abrir Spotify» si está en otro aparato, o decir que no hay avisos activados). `targets` marca el Smartphone del perfil como «Mi iPhone» y `transfer` recuerda el primero que se elige. Web: «Mi teléfono» con «Olvidar» en Mi perfil, entrada «Mi iPhone» en `PonerEn` y `PantallaCancion`, y «Pasar la música a este iPhone» al volver a Casita. `web/public/sw.js`: los enlaces de otra app (Spotify) se abren aparte, sin llevarse la ventana de Casita.
- **4 · Gráficas:** `server/sistema.mjs`: una lectura combinada cada 2 min siempre (reutiliza la lectura en curso, no se solapa), las de 30 s mientras alguien mira, y `history()` completa las 2 h con las muestras de 5 min guardadas. `web/lib/huecos.js` + `Linea.svelte`: hasta 3 lecturas faltantes se unen; más largo, tramo punteado. El rango «vivo» usaba `paso` de 30 s (cortaba con lecturas cada 2 min): ahora 120 s.
- **Pruebas:** `tests/musica-telefonos.test.mjs` y `tests/historial-estado.test.mjs` (nuevas). Se ajustaron 2 pruebas de `tests/spotify-reproductor.test.mjs` que fijaban el comportamiento viejo (cola de 12 iguales; «parecidas» repetía la misma canción). `npm run build` y `wiki:lint` sin errores. `npm test`: 720/723; fallan 3 de Codex en curso (`asistente-cola`, 2 de `asistente-reporte`), que usan simulaciones y no tocan mis archivos.
- **Falta en vivo (tras reiniciar):** abrir Casita desde cada iPhone y ver «Mi teléfono» en Mi perfil; «Mi iPhone» con Spotify abierto y cerrado en el teléfono; el aviso push desde la PC; que la cola de «crushed» salga sin repetir; pulsar «Añadir parecidas» dos veces; ver Estado › Servidor 2 h tras unos minutos sin mirar.

## Codex · etapa 2

- Frases reales antes de cambiar el motor, 71/81. Después, 81/81, sin respaldo ni acciones inventadas. Se deduplicaron las preguntas de las nueve revisiones disponibles. Se usó la foto de equipos y Echo con estados, búsquedas, reproducción y órdenes simulados. El monto oculto del viaje se sustituyó por un importe ficticio.
- El diálogo por perfil conserva seis turnos durante diez minutos. Se unificaron las elecciones y los seguimientos de equipos, música y viaje. El lector de órdenes usa la foto de Hogar. Se reintenta la primera lectura fallida, se filtra por tipo y se pronuncian los decimales en la voz.
- Pasaron 732 pruebas, incluidas nueve nuevas. El evaluador dio 321/321 cotidianas, 10/10 abiertas al respaldo, 217/217 revisiones y 6541/6541 de cobertura. El corpus generado mantuvo 17446/17456 (99,94 %) y cero inventadas. Se usó `--corpus --sin-guardar`.
- Se corrigieron regresiones en órdenes compuestas, modo calor, cola, caché de estado y etiqueta del volumen de Alexa. La prueba aislada del importador añadió un caso pendiente con su comentario. Al repetir la lectura de las revisiones no hubo duplicados.
- Funciona `node scripts/revision-pruebas.mjs`. Queda registrar `revision:pruebas` en `package.json`, fuera de las carpetas autorizadas. La validación en vivo queda para el reinicio coordinado. No se usó el puerto de la app.

## Claude · web dividido
- **Pantalla ancha (desde 1100 px de ventana):** el recuadro azul ocupa el alto y ancho del área de contenido en dos columnas (45 % / 55 %) con una línea fina entre ellas. Izquierda: orbe de hasta 420 px, estado y la fila de botones (historial, respuesta completa, micrófono, teclado). Derecha: botones de voz y ajustes arriba, burbuja de lo que dijo la persona a la derecha, respuesta en 24 px, y debajo ficha, opciones de canciones, carátula y mini reproductor sin altura fija. Solo esa columna se desplaza; al llegar una respuesta nueva vuelve al principio.
- **Plan de viaje:** en ancho, `ChatMensaje` (nueva prop `ancho`) dibuja la ficha como cuadrícula de 3 columnas (etiqueta pequeña y valor) y «Voy a investigar» en una línea con comas y espacios; sin el `max-height` con barra de la lista. Botones de la ficha y opciones, en 2 columnas. En ancho se ve la respuesta completa (no el resumen de 2 frases) y no se desvanece a los 6 s.
- **Reposo:** saludo en 24 px y tres sugerencias (gastos del mes, agenda de hoy, música) que se envían como pregunta.
- **Sin cambios:** fondo, colores, halo y dibujo del orbe; modo claro; `aria-label` y teclado del orbe; por debajo de 1100 px todo queda como antes (`.conv` es `display:contents`).
- **No hecho:** los atajos «HDMI 1/HDMI 3» no existen en la pantalla de Casita (solo en la ficha del televisor en Hogar, ligados a un equipo real); no los inventé ni toqué equipos. Queda decidir de dónde saldrían.
- Probado: `npm run build` sin avisos nuevos, `npm run wiki:lint` 0/0. Medido en código: la ficha ya no tiene alto máximo ni barra interna a 1440×900 y 1280×720; el orbe usa `min(420px, 28vw, 46dvh)`.
- **Falta ver en vivo:** 1440×900 y 1280×720 con el plan de viaje largo, escuchando/pensando, opciones de canciones, hoja del chat abierta y modo claro; el alto del recuadro (`100dvh - 140px`) frente a la barra superior real.

## Codex · etapa 3 (anotada por Claude)
- **Codex:** intérprete con Claude Haiku y Codex Luna, con validación, cuota y aprendizaje automático. También el arranque del plan de viaje («quiero ir a…», «plan para ir a…»), el presupuesto recomendado, la investigación que conserva los datos válidos y la Echo por Alexa cuando falla Spotify. Pasaron 741 pruebas, 85/85 frases reales, 217/217 de revisiones y 0 inventadas. Desde su sandbox no tuvo red: Claude agotó el plazo y Codex no estuvo disponible.
- **Medición real de Claude desde fuera del sandbox:**
  - **Haiku:** 3,0–4,8 s y unos 2 300–2 600 tokens por interpretación.
  - **Luna:** 4–5 s y unos 12 200 tokens, por el *prompt* propio de la CLI.
  - **Corrección de Claude:** Luna devolvía la etiqueta de la intención («Control de música») en vez de la clave, y se descartaba. Ahora el esquema exige la clave (`enum`) y `normalizar()` traduce la etiqueta. Después de corregirlo, Luna puso Justin Bieber en la cola.
- **Investigación real** (`scripts/diagnosticar-investigacion.mjs`):
  - **Claude:** 15 filas; se rechazaron 2 de hospedaje porque el precio venía como objeto. Se conservan las demás.
  - **Codex:** 0 filas.
  - **Orden:** `ai-providers.investigar` prueba primero Claude y después Codex, con 150 s por proveedor. El fallo de las 04:20 corrió con el código de la etapa 2; queda confirmarlo en vivo tras reiniciar.

## Claude · pedidos de Gabriel (16-dic, 05:00)
- Ollama sale de Estado › Servidor y pasa a Ajustes › Modelos y Equipo AI (`AjustesIA.svelte`).
- Claude Haiku va primero siempre: en el intérprete (`interprete.mjs`) y en el respaldo de charla (`ai-router.mjs` `respaldo`). Codex Luna solo entra si Claude no está, le queda poca cuota o falla. Codex recibe reglas estrictas (`CODEX_ESTRICTO` en `ai-providers.mjs`): solo lo pedido, sin acciones ni listas. Se actualizaron las pruebas y el evaluador que fijaban la alternancia.
- Pantalla ancha de Casita: el orbe va centrado en el alto libre y es más grande (hasta 540 px), con los botones abajo. Antes el orbe se cortaba arriba porque las filas eran 1fr/1fr.
- Pasaron 741 pruebas, 85/85 frases reales, 321/321 cotidianas y 217/217 de revisiones.
- Avisos al iPhone: «El teléfono no aceptó el aviso» aunque iOS los tenía activos. El `subject` VAPID era `mailto:casita@localhost`, y Apple rechaza con 403 BadJwtToken un `sub` de localhost. Ahora es `mailto:avisos@casita-hub.app` (se puede cambiar con `PUSH_SUBJECT`), y el log anota el código HTTP y la razón del servicio, sin dirección ni claves. Falta confirmarlo tras reiniciar.
- «Mi iPhone»: tocar el aviso llevaba a Inicio, porque iOS no abre otra app desde un aviso de la web. Ahora el aviso abre `#entretenimiento?vista=musica&cancion=1&abrir=<enlace>`: la canción en grande con un botón verde «Abrir Spotify en este iPhone» (solo enlaces de open.spotify.com) y, al volver, «Pasar la música a este iPhone».
- Letra ampliada en el iPhone: las líneas de dos renglones se encimaban porque Safari encogía los botones `.line` dentro de la columna flexible con scroll. Ahora `.line` es `flex:none`.
- Los avisos funcionan tras cambiar el `subject` VAPID (confirmado por Gabriel). «Al llegar a casa» ya no ofrece el teléfono que eligió el otro perfil.
- Entretenimiento › «Poner en» solo mostraba `devices` de Spotify Connect: ahora agrega «Mi iPhone», la TV (enciende y abre Spotify) y las Echo por Alexa, como la pantalla de la canción.
- Estado › Servidor: «Casita está al día» y «Probar Casita» no se veían alineadas. El `.panel` global va en columna, así que cada bloque de texto se centraba con su propio ancho y los botones quedaban apilados. Ahora el texto va centrado y los dos botones de la prueba van en una fila (en el teléfono, apilados a lo ancho).
- Plan de viaje «como si recargara»: al tocar una opción, la respuesta desaparecía (el último mensaje pasaba a ser la pregunta) y la nueva entraba con un fundido de 450 ms. Ahora la anterior se queda atenuada e inactiva mientras Casita piensa, y la nueva entra con un fundido de 180 ms.
- Reinicio: Gabriel sí había reiniciado (4:58, 5:00 y 5:08) y el botón funcionaba; yo afirmé «falta reiniciar» sin mirar el log. Desde ahora se compara la hora de `---- arranque` con la de los archivos de `server/`.
- Spotify 403: se mostraba siempre «requiere Premium». Ahora solo con `reason: PREMIUM_REQUIRED`; otro 403 (p. ej. la música acaba de cambiar de aparato) dice que Spotify no aceptó la orden y que se intente de nuevo.
- Pasar música a un aparato de la otra cuenta (la Echo de Stephany): se ponía ahí, pero seguía sonando en el iPhone. Ahora `moverA()` (`spotify-destinos.js`) la pone en el mismo segundo (`positionMs` → `position_ms`) y pausa donde sonaba. Lo usan «Sonando en» y «Poner en».
- La barra «iPhone ▾» de Entretenimiento solo desplazaba hasta «Poner en» (en la PC ya visible): ahora abre un menú con los mismos aparatos (snippet `listaDestinos`).
- Letra adelantada en el iPhone: `timestamp` usaba el reloj de la PC y el iPhone lo restaba con el suyo. Now-playing manda `ahora`, y el cliente pasa `timestamp` a su propio reloj.

## Claude · música sincronizada (16-dic, plan aprobado)
- Reloj de la PC: 5,24 s atrasado (`w32tm /stripchart` contra time.windows.com). Explica el adelanto del iPhone con la app anterior en memoria.
- `spotify.mover()` y `POST /api/spotify/mover`: pone la canción en el destino con `position_ms`, espera hasta 10 s a que suene (lee el reproductor cada 700 ms, solo durante la orden), hace `seek` al segundo correcto si se desvió más de 1,5 s y recién entonces pausa el origen. Si no suena, no pausa y lo explica. Con la otra cuenta solo se usan aparatos de la casa (destino y origen).
- `moverA(pista, destino, posMs)` manda la posición que se ve en pantalla (`pos` / `avance`).
- Cada orden de música que funcionó avisa «musica» por `/api/events`, al momento y a los 2 s. El sondeo de 10 s también avisa si la misma canción se reinició o saltó (el inicio cambia más de 3 s; solo Spotify).
- `enviarMusica` reintenta una vez sobre lo que suena ahora si Spotify responde «no aceptó la orden».
- `GET /api/version` (mtime de `dist/index.html`): `App.svelte` recarga al volver a primer plano o al reconectar si hay versión nueva, salvo con texto sin guardar o una ventana abierta.
- Pruebas nuevas: mover (ajusta y pausa después; sin sonar, no pausa), ruta mover (permisos y mensaje), versión y el aviso «musica». La detección de saltos no tiene prueba propia (necesita dos vueltas de 10 s del sondeo).
- 746/746, frases reales 85/85, cotidianas 321/321.
- Retroceder: la otra pantalla tardaba hasta 7 s. El primer aviso leía antes de que Spotify reflejara el seek y esa lectura quedaba guardada ~5 s (`recientes` y `ahora`). Ahora el segundo aviso (a 1,5 s) pide una lectura fresca (`nowPlaying(id, _, true)`) y vacía `ahora` antes de avisar. Probado en spotify-reproductor.
- Pasar a Mi iPhone daba 502: Spotify del iPhone dormido (iOS lo suspende; Spotify responde 404/502). Ahora `mover` y «Mi iPhone» lo detectan y abren Spotify en el iPhone (si Casita está abierta ahí) o mandan el aviso, sin pausar la Echo. «Mi iPhone» recibe la canción, el segundo y la cuenta de origen: si Spotify ve el iPhone, mueve desde la otra cuenta con `spotify.mover` en vez de `transfer` (que solo movía la cuenta propia).
- iPhone en varios intentos: al despertar, Spotify respondió 404 y luego 500. `conAparato` ahora también despierta y reintenta ante 500/502/503 (antes solo 404), y `dormido()` cuenta esos códigos para abrir Spotify o avisar. Prueba nueva en spotify.test.
