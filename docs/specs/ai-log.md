# AI log

El registro completo está en [AI Development Log](../ai-development-log.md). Aquí va el resumen para los specs.

## Roles

| Quién | Rol |
| --- | --- |
| Gabriel | Director del proyecto: define prioridades y límites, prueba en casa y aprueba cada cambio. |
| Claude Code | Arquitectura, diseño del motor, briefs para Codex, revisión, integración y seguridad. |
| Codex CLI | Implementación de módulos completos con sus pruebas, en archivos reservados. |
| Ollama (local) | Respaldo del asistente dentro de la app, apagado por defecto. |
| Groq / OpenRouter | Ruta rápida de la app, solo para preguntas generales y sin datos de la casa. |

## Cómo se coordinan

- Reglas únicas en [`docs/agentes/REGLAS.md`](../agentes/REGLAS.md) y reservas de archivos en [`docs/agentes/TABLERO.md`](../agentes/TABLERO.md).
- 12 corridas multiagente; sus carpetas se mantienen en el entorno local de trabajo. Cada corrida tiene un `PLAN.md`, un brief y una lista de casillas por agente, y una bitácora común.
- Cada entrega pasa `npm test`, `npm run build` y `npm run wiki:lint` antes de integrarse, y se revisa por diff en un PR.

## Etapas

| Fechas | Qué se hizo | Issues |
| --- | --- | --- |
| Hasta el 10 de diciembre | Finanzas, recibos, listas, pagos, proyectos y agenda | #1 a #29 |
| 11 y 12 de diciembre | Perfiles, asistente enrutado, entretenimiento, Alexa, avisos y respaldos | #30 a #40 |
| 13 al 16 de diciembre | Motor propio del asistente, voz local, llegadas y Estado del servidor | #41 |

## Verificación

748 pruebas automatizadas y un evaluador propio del asistente: 321/321 frases cotidianas, 85/85 frases reales y cero acciones inventadas.
