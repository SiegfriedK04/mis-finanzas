# Conceptos del semestre aplicados

| Concepto | Aplicación en Mis Finanzas | Evidencia |
| --- | --- | --- |
| Descubrimiento y outcome | Problema, usuario, resultado y métricas definidos. | `docs/specs/outcome.md` |
| Requerimientos y backlog | Historias numeradas y criterios observables. | `docs/backlog.md` y GitHub Issues |
| UX/UI | Interfaz Svelte orientada a tareas y ejecución por doble clic. | `web/` e `iniciar.cmd` |
| Arquitectura | Componentes, límites, flujo y decisiones. | `docs/specs/architecture.md` |
| Modelo de datos | Entidades y relaciones SQLite. | `docs/data-model.md` |
| LLM y salidas estructuradas | Esquema JSON estricto para recibos. | `server/receipts.mjs` y `server/codex.mjs` |
| Prompt injection | El correo se delimita como datos y el agente no recibe herramientas. | `server/codex.mjs` |
| Human-in-the-loop | Los resultados de IA permanecen como borradores. | `server/receipts.mjs` |
| Multiagentes | Roles diferenciados para análisis, arquitectura, desarrollo, QA y seguridad. | `docs/agents.md` y AI Development Log |
| MCP | Consultas locales de solo lectura mediante `stdio`. | `server/mcp.mjs` y `docs/specs/mcp.md` |
| Skills / Markdown | Instrucciones persistentes y specs versionadas. | `AGENTS.md` y `docs/` |
| Testing | Pruebas unitarias, API, seguridad y protocolo MCP. | `tests/` |
| Code review | Ramas y PR con plantilla y resultados de prueba. | GitHub Pull Requests |
| Seguridad | Sesiones, cifrado, control de origen y aislamiento. | `server/auth.mjs`, `server/api.mjs` y pruebas |
| Deployment | Preparación local, verificación y arranque en Windows. | `scripts/`, `iniciar.cmd` y README |
| Feedback y mejora | Issues, CHANGELOG y decisiones registradas. | GitHub Issues, `CHANGELOG.md`, AI Development Log |
