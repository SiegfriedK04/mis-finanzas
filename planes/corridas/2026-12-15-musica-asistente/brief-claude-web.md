# Brief · Claude · web

Lee primero `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-musica-asistente/REGLAS.md`, que tienen los contratos de la API. El servidor lo está haciendo Codex al mismo tiempo, así que programa contra el contrato aunque la ruta todavía no exista. Si falla, muestra un error amable. Solo tocas `web/**`. Svelte 5 con runes. Textos en español. Reserva en `docs/agentes/TABLERO.md` con la fila «Claude · web». No lances subagentes.

## 1 · Listas con sus canciones
- [ ] En `web/pages/Entretenimiento.svelte` («Tus listas», ~:372-385), tocar una lista abre un componente nuevo, `web/components/musica/ListaDetalle.svelte` (hoja o pantalla), en vez de `PonerEn` directo.
  - Contenido: portada, título, total, «Reproducir», «Aleatorio» y la lista de canciones (carátula pequeña, título, artistas, duración).
  - Las canciones vienen de `GET /api/spotify/playlist-tracks`, con «Cargar más» si `next`.
- [ ] Tocar una canción abre `web/components/musica/PonerEn.svelte` con la lista y `offset: { uri }`. «Aleatorio» manda `POST /api/spotify/shuffle {on:true}` y luego reproduce la lista. Pásale a `PonerEn` lo necesario para que el `POST /api/spotify/playlist` incluya `offset`.

## 2 · Reproductor a pantalla completa (`web/components/PantallaCancion.svelte`)
- [ ] **Espacio en el teléfono (<820px):**
  - Hoy la carátula reserva ~600px y la letra queda en ~180px (ver `:312-333`). Con letra disponible, la carátula mide máx. ~32dvh.
  - Volumen y la fila de salidas pasan a la hoja «…» que ya existe; en su lugar queda un chip compacto con el aparato actual que abre esa hoja.
  - La letra ocupa el resto.
- [ ] **Botón «Ampliar letra»:** la letra a pantalla completa, grande, con una barra mini abajo (carátula pequeña, título, play/pausa, siguiente) y botón para cerrar.
- [ ] **Controles nuevos:**
  - Aleatorio (`POST /api/spotify/shuffle`) y repetir, que cicla `off → context → track` (`POST /api/spotify/repeat`; el ícono de canción lleva un «1»). El estado se lee de `repeat` y `shuffle` de now-playing.
  - En la hoja «…», «Añadir parecidas» (`POST /api/spotify/recomendar` con el `context.uri` si es lista), con un toast de cuántas añadió.
  - La sección «A continuación» ya existe y usa `track.queue`, que ahora llega.
  - Respeta `owner`/`shared` como hacen hoy los demás controles.
- [ ] **Letras sincronizadas:**
  - La posición se calcula con `progressMs + (Date.now() - timestamp)` cuando suena.
  - Al llegar datos nuevos: si la diferencia con la posición local es mayor de 1,5 s, salta; si es menor, corrige suave en ~1 s (no saltos hacia atrás).
  - Quita el +300 ms fijo (`current`, ~:111) y usa el avance con `requestAnimationFrame` o con tiempo real, no sumando 250 ms por tick.
  - En la hoja «…», ajuste «Letra −0,5 s / +0,5 s», guardado en `localStorage` por URI de canción.
- [ ] **iPhone bloqueado:**
  - `PantallaCancion` deja de tener su propio sondeo y copia de `track`: lee el almacén `web/lib/musica.svelte.js` y le pide refrescar.
  - En el almacén, refresca de inmediato con `visibilitychange` (al volver a visible), `pageshow` (también con `persisted`) y `focus`. Quita el retorno temprano por `document.hidden` en ese refresco.
  - Mientras la pantalla completa está abierta, el sondeo baja a ~5 s.
  - En `web/App.svelte` (~:118), al volver a visible, si el EventSource está cerrado o lleva rato sin señal, reconéctalo.

## 3 · DJ de Spotify en la Echo
- [ ] En `PonerEn.svelte`, si el destino es una Echo, un botón «DJ de Spotify» manda `POST /api/alexa/dj?serial=…`. En `web/components/AlexaPanel.svelte`, un botón igual por Echo. Si da error, se muestra el mensaje del servidor.

## 4 · Apodos de equipos
- [ ] En la tarjeta del equipo en Hogar (`web/components/hogar/`, mira cómo se edita hoy), un campo «Apodos» (chips; máx. 5) que guarda con `PUT /api/devices/alias {id, alias}` y lee `alias` del overview. Solo para el administrador. Texto de ayuda: «Casita también te entiende con estos nombres, por ejemplo "Estivi"».

## 5 · Orbe azul y asistente futurista
- [ ] **`web/components/asistente/Orbe.svelte`:**
  - Canvas 2D sin librerías: esfera de ~1 500 partículas (en el teléfono ~900) distribuidas por la superficie y un poco dentro, rotación 3D con proyección simple.
  - Colores azul eléctrico y cian sobre fondo oscuro, con brillo (`globalCompositeOperation='lighter'` y un halo radial). Referencia: una esfera de partículas verde luminosa; la queremos en azul.
  - Prop `estado` con transiciones suaves (interpolar velocidad, amplitud y radio):
    - `reposo`: respira lento.
    - `escuchando`: se expande un poco y brilla más.
    - `pensando`: gira más rápido y las partículas se contraen hacia el centro.
    - `respondiendo` y `hablando`: agitación con ruido y borde ondulado.
  - Respeta `prefers-reduced-motion` (estático con un pulso leve), se pausa con la pestaña oculta y con `devicePixelRatio` hasta 2. Debe ir fluido en el iPhone.
- [ ] **`web/lib/chat.svelte.js`:** nuevo `chat.estado` (`reposo|escuchando|pensando|respondiendo|hablando`).
  - `ask()` pone `pensando`; al llegar la respuesta, `respondiendo` durante el efecto de escritura.
  - El micrófono pone `escuchando`: mueve el `listening` de los componentes a este estado compartido.
- [ ] **Escritura progresiva:** la última respuesta aparece con efecto de escritura rápida (~1,5 s en total, sin importar el largo). El historial cargado aparece sin efecto.
- [ ] **«Leer respuestas en voz alta»:**
  - Toggle guardado en `localStorage` con `speechSynthesis` y voz `es-*` (preferir es-US o es-MX). Mientras habla, `chat.estado='hablando'`; al terminar, `reposo`.
  - Botón para callar. No leas Markdown crudo: quita símbolos.
- [ ] **Rediseño de `web/pages/Asistente.svelte` y `web/components/AsistenteFlotante.svelte`:**
  - Fondo oscuro con degradado azul profundo y el orbe grande centrado arriba cuando no hay conversación; con mensajes, se encoge a la cabecera (~56px) y sigue animado.
  - Burbujas de vidrio translúcido (`backdrop-filter`) y compositor flotante con el micrófono destacado (anillo que late en `escuchando`). Los tres puntos de «pensando» se reemplazan por el orbe.
  - Mantén todas las funciones actuales: modos, temas, panel lateral, tarjetas de acciones de `ChatMensaje.svelte`, deshacer y cancelar. Respeta los tokens de `web/styles.css` donde existan y que se lea bien en el iPhone 17 Pro Max (zonas seguras).

## Verificación
- `npm run build` sin errores ni advertencias nuevas y `npm test`.
- Si puedes, levanta una copia temporal o usa `vite preview` para revisar visualmente en 390px y 1280px. **No reinicies la app real ni abras otra instancia en 4300.**
- Al terminar, anota en `planes/corridas/2026-12-15-musica-asistente/bitacora.md` y borra tu fila del tablero.
