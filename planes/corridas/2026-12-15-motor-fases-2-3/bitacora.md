---
titulo: Bitácora · corrida 2026-12-15 fases 2 y 3
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Bitácora · corrida fases 2 y 3

- 2026-12-15 06:20 · Claude · Corrida creada con los contratos en [REGLAS.md](REGLAS.md). Se lanzaron Codex · motor y Claude · web 2.
- 2026-12-15 · Claude · web 2 · Hecho en `web/`: 👍/👎 con «¿Qué esperabas?» (`ChatMensaje.svelte`, `opinar` en `chat.svelte.js`), chips de «¿Quisiste decir…?» con `POST /api/assistant/eleccion`, panel «Aprendizaje» para el administrador (`Asistente.svelte`, 7/30/90 días), tarjeta de guía y tarjeta de plan. Probado: `npm run build` y `npm test` (586/586). Falta: probar contra el servidor real de Codex y revisar a ojo en 390 px y PC (sin abrir la app aquí).
- 2026-12-15 07:00 · Claude · Codex · motor se detuvo por poca memoria cuando solo le faltaba su comprobación manual. La hice yo: 594/594 pruebas, 60/60 + 8/8, build y el flujo del viaje completo. Corrida cerrada.
