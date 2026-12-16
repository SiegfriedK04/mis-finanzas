# Brief · Codex · revisión 15:34 (respaldo de más)

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-vocabulario/REGLAS.md`. Solo `server/**`, `tests/**`, `conocimiento/**`, `scripts/**`. No toques `data/`, `.env`, `.secrets`.

Gabriel vio que Casita manda al respaldo (Haiku/Luna) cosas que debería resolver el motor. Probado con el código actual (motor.responder), estas caen al respaldo:

1. **Viaje no reconocido:** «Si quisiera hacer un viaje a Nueva York, ayúdame a hacer un plan.» → debe abrir el plan de viaje (`viaje`). Cubrir formas condicionales e hipotéticas: «si quisiera/quisiéramos ir/viajar a X», «estoy pensando en ir a X», «me gustaría conocer X», «qué tal un viaje a X», «ayúdame a planear/organizar/armar un viaje/plan a/para X», «nos vamos a X en …». Agregar a plantillas de `conocimiento/frases/` y al corpus.
2. **Respuestas dentro de un plan en curso:** «Serían tres días para febrero de 2027.» debe quedarse en el plan (nunca al respaldo) y entenderse: 3 días, febrero 2027, sin día exacto → preguntar «¿Desde qué día de febrero?» o proponer fechas. Hoy además el respaldo respondió con cálculos de días hasta febrero (absurdo). Regla general: si hay un plan/pregunta del motor pendiente para ese perfil, toda respuesta va primero a ese plan; solo sale del plan si claramente es otra orden de la casa o «cancelar». Fechas en español: «tres días», «una semana», «del 18 al 21», «en febrero del 2027», «la segunda semana de marzo», «el puente de…», años futuros; nunca fechas pasadas.
3. **Ruido de Whisper:** «*laughs* *laughs*», «[música]», «(risas)», «Gracias por ver», «Subtítulos por…», solo signos o una palabra repetida → respuesta local corta «No te escuché bien, ¿me lo repites?», sin respaldo.
4. **Galimatías corto** («Ya, supaya, extra.»): frases ≤4 palabras sin ninguna palabra conocida del vocabulario → local «No te entendí, ¿me lo dices de otra forma?», sin respaldo.
5. **Medir el respaldo realmente:** hoy `ai-router.mjs` solo registra en el log turnos de más de 4 s, así que las respuestas del motor no aparecen y el log parece «casi todo Claude». Registrar una línea por turno `Asistente · ruta=<motor|clasificador|respaldo modelo> · ms` (sin texto de la pregunta), o un contador agregado cada hora, para comparar justo.

Agregar todas las frases de arriba (y 10+ variantes de cada caso) a `scripts/evaluar-asistente.mjs` y pruebas. Metas: cotidianas siguen 100 %, corpus ≥ 99.9 %, 0 acciones inventadas, ninguna de estas frases al respaldo.

Al terminar: `npm test`, `node scripts/evaluar-asistente.mjs`, `node scripts/evaluar-asistente.mjs --corpus`, `npm run wiki:lint`. Anota en `bitacora.md` y marca `items-codex-revision-1534.md`. Resumen final en español: qué cambiaste y qué falló.
