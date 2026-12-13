# Tarea Codex · Imagen realista de la Echo Dot

Lee `AGENTS.md` y `docs/agentes/REGLAS.md`. Todo en español. Sin commits. No leas `.env`, `.secrets` ni `data/`.

## Qué hacer
Crear `web/assets/devices/echo-dot.png`, una imagen **realista** de un altavoz inteligente esférico tipo Echo Dot (5.ª generación). Debe tener el mismo estilo que `web/assets/devices/webos-tv.png` y `web/assets/devices/air-conditioner.png`, que hiciste tú: render de producto, iluminación de estudio suave y **fondo transparente**.

- Tamaño **1536 × 1024** (proporción 3:2, igual que la TV), PNG con canal alfa y fondo totalmente transparente.
- El altavoz centrado y ocupando cerca del 80 % de la altura, como la TV en su imagen.
- Color carbón con tela de malla fina, base algo inclinada y **anillo de luz azul-cian** encendido abajo. Dos botones discretos arriba.
- **Sin logotipos ni texto** y sin copiar ninguna foto de producto existente: debe ser una imagen original.
- Si tienes herramienta de generación de imágenes, úsala y quita el fondo. Si no la tienes, **no la inventes con un dibujo plano**: escribe en la bitácora que no puedes generarla y termina.

Después:
- Cambia `web/components/AlexaPanel.svelte` para que use `echo-dot.png` en lugar de `echo-dot.svg`. Solo la línea del `import`, y el `alt` si hace falta.
- **No borres** `echo-dot.svg` todavía.
- Corre `npm run build` y `npm test`.

## Tablero
Reserva `web/assets/devices/echo-dot.png` y `web/components/AlexaPanel.svelte`. Al terminar, deja una entrada en la Bitácora y libera la reserva.
