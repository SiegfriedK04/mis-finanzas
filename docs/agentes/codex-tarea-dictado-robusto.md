# Tarea para Codex · Dictado de gastos más robusto (voz real en español de Panamá)

Trabajas en `C:\Projects\Casita Hub`. Responde y escribe todo en español. Firma en el tablero como `Codex · dictado`.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md`, `docs/agentes/TABLERO.md` y **todo** `server/ai-gastos.mjs` y `tests/ai-gastos.test.mjs` (los hizo Claude; ahora te los pasa). Reserva: **solo puedes editar `server/ai-gastos.mjs` y `tests/ai-gastos.test.mjs`**. Otra instancia de Codex trabaja en `server/api.mjs` y `web/`: no los toques.
2. Sin commit, push, `git reset`, `git checkout --` ni `git stash`. No leas `.env`, `.secrets` ni `data/`. Pruebas sin red ni Ollama (pasa `chatJson` falso o `null`).
3. **No cambies los nombres ni la forma de lo exportado** (`expenseIntent`, `readExpenses`, `amountsIn`, `dateFrom`, `methodFrom`, `pickCategory`, `describe`, `splitByRules`, `validateExtracted`, `EXTRACT_SCHEMA`, `extractPrompt`): los usan `ollama-assistant.mjs` y `ingest.mjs`. Todas las pruebas existentes deben seguir pasando.

## Contexto

Stephany le habla al asistente con el micrófono del iPhone; el texto llega del reconocimiento de voz, con errores y en lenguaje coloquial. Lo dictado se guarda **directo** (con Deshacer), así que es peor guardar algo mal que no reconocerlo: ante la duda, que no sea un registro. Regla de oro que debe mantenerse: **ningún monto que no esté en lo dicho**.

## Qué mejorar

1. **Montos en palabras** (lo que a veces escribe el dictado): "cinco dólares", "cinco con noventa y nueve", "seis con cincuenta centavos", "veinte dólares con cincuenta", "doce cincuenta", "un dólar", "mil doscientos", "medio dólar"/"cincuenta centavos", "dos palos" (en Panamá "palo" = dólar), "veinte balboas". Que `amountsIn` los encuentre (con `index`/`end` correctos) y que `validateExtracted` acepte el monto de la IA si coincide con un monto en palabras. Cuidado con cantidades: "dos hamburguesas por diez" → 10, no 2.
2. **Frases coloquiales** que deben ser registro: "me gasté", "se me fueron 20 en…", "salió en 8", "me salió en 8", "eché 30 de gasolina", "di 5 de propina", "pagué la luz, 45", "fueron 12 del taxi", "le pagué 15 a la señora de la limpieza", "compré en el chino 7.50" (tienda de barrio), "acabo de pagar…", "anótame…", "ponme un gasto de…". Y que **no** sean registro: preguntas sin signo ("cuanto gaste ayer"), "cuánto me queda", "recuérdame pagar 20 mañana", "tengo que pagar la luz de 45", "me deben 20", "me pagaron 500", "transferí 100 a Stephany", "agrega pan a la lista".
3. **Fechas**: "anoche", "esta mañana", "hoy temprano" (hoy), "el sábado pasado", "el viernes" (el último), "hace dos días", "hace 3 días", "la semana pasada" (no adivinar: hoy, con aviso no hace falta), "el 3 de diciembre", "el 28 de noviembre" (año correcto si es del año anterior).
4. **Pistas de categoría** de Panamá: "el chino" (Supermercado), "Super 99", "Rey", "Riba Smith", "Xtra", "Machetazo", "PriceSmart", "Felipe Motta"/"Mr. Pollo"/"Pío Pío"/"Niko's" (restaurantes), "Arrocha"/"Metro Plus" (Salud), "Naturgy"/"ENSA"/"IDAAN"/"+Móvil"/"Tigo"/"Cable Onda"/"Digicel" (Servicios), "Uber"/"InDrive"/"Panapass"/"Metro" (Transporte), "propina" (Restaurantes), "limpieza" (Servicios de la casa). Ojo con falsos positivos: "metro" de longitud, "rey" dentro de otra palabra.
5. **Descripciones**: legibles y cortas ("Propina", "Taxi", "Luz", "Señora de la limpieza"), sin "me", "se me fueron", "ponme", montos ni formas de pago.

## Pruebas

Agrega a `tests/ai-gastos.test.mjs` una tabla grande de frases (al menos 60) con lo esperado: si es registro o no, montos, fechas (con `TODAY` fijo), categoría y descripción. Incluye los casos difíciles de arriba y los que no deben registrarse.

## Al terminar

1. `npm test` completo en verde.
2. Entrada en la Bitácora (qué cambiaste, qué probaste, qué casos siguen sin resolver) y borra tu fila de Reservas.
