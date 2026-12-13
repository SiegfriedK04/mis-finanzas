# Rediseño 4/4 · Hogar (TV, aire, Echo Dot) y Entretenimiento con Streaming

Antes de empezar lee `docs/agentes/rediseno-2026-12.md`. Respeta la estructura general que dejó la tarea 1.

Referencias: todas las `R4-*` (lo más importante), más `R2-Equipo`, `R2-Cancion`, `R3-Hogar` y `R3-Cancion`.

Archivos tuyos:
- `web/pages/Dispositivos.svelte`, `web/components/AlexaPanel.svelte`.
- `web/pages/Entretenimiento.svelte`, `web/components/PantallaCancion.svelte`.
- Componentes nuevos en `web/components/hogar/` y `web/components/entretenimiento/`.

## Hogar
- **Lista:** tarjetas con la imagen real de cada equipo: TV, aire y la Echo Dot (`echo-dot.png`).
- **Detalle en computadora:** ocupa todo el ancho, con una franja arriba de los equipos (imagen, nombre y estado) para cambiar de uno a otro. Sin espacio muerto.
- **TV**, en tres columnas en computadora y apilada en teléfono:
  - Imagen y lo que está abierto, con el botón de apagar. Debajo, el control remoto: silenciar, entrada y volumen en pasos de 5.
  - Lanzador: vista previa, fondos y fotos, cada cuánto cambian, «Abrir al encender», «Abrir en la TV» y «Enviar cambios».
  - Lista de aplicaciones para ordenar y ocultar, con «Restablecer».
  - Se conservan todas las funciones de hoy (galería, enlace, etc.).
- **Aire:**
  - Una tarjeta grande con la imagen, la temperatura ± y Aplicar.
  - Al lado, modo, ventilador y oscilación (si ThinQ lo ofrece).
  - Abajo, **todas** las lecturas de ThinQ en cuadrícula.

## Entretenimiento
- Arriba, dos categorías: **Música** y **Streaming**.
- **Música:** Spotify y Alexa. La pantalla de la canción la rediseñas tú según `R2-Cancion`/`R3-Cancion`.
- **Streaming:** las subpestañas Películas, Series, Estrenos, Pedidos y Descargas (Descargas solo para admin). Son las mismas funciones de hoy, reorganizadas.
- Si Prowlarr no tiene indexadores, muestra el aviso del diseño. Los pedidos quedan como «Esperando indexadores» y lo que ya está en Jellyfin sigue funcionando.
