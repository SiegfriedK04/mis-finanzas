# Matriz final de cumplimiento

Estado comprobado el 16 de diciembre de 2026 contra la guía «Proyecto Final – Tópicos Especiales II (1GS-241)».

## Entregables

| Entregable de la guía | Estado | Evidencia |
| --- | --- | --- |
| Repositorio Git con uso de branch | Cumple | `main` y ramas por tema (`feature/*`, `docs/*`, `ci/*`) integradas mediante PR. |
| Issues | Cumple | #1 a #41: defectos, QA, documentación e historias HU-09 a HU-27, SEC-21, OPS-25 y UX-26, con criterios de aceptación. |
| Commits identificables (humano, agente) | Cumple | Commits de Gabriel, commits con prefijo `Agente: <rol>` y commits con la línea `Co-Authored-By: Claude`. |
| PRs (humano y/o agente) | Cumple | PR fusionados #4 a #40 y el PR de `feature/asistente-motor-propio` (#41). |
| Pruebas automatizadas | Cumple | 748 pruebas (`npm test`) y workflow `.github/workflows/ci.yml` en Windows con Node.js 24. |
| Pruebas unitarias | Cumple | Por ejemplo `tests/core.test.mjs`, `tests/media-guard.test.mjs`, `tests/avisos.test.mjs`. |
| Pruebas de integración | Cumple | Por ejemplo `tests/api.test.mjs`, `tests/avisos-api.test.mjs`, `tests/mcp-server.test.mjs`. |
| Historial de cambios | Cumple | `CHANGELOG.md` enlazado con los issues. |
| Modelo de datos | Cumple | `docs/data-model.md`: 27 tablas y claves de configuración. |
| Diagrama de arquitectura (original y final) | Cumple | `docs/architecture-original.svg` y `docs/architecture-final.svg`, explicados en `docs/specs/architecture.md`. |
| README | Cumple | Funciones, instalación, seguridad, MCP y enlaces a la documentación. |
| AI Development Log | Cumple | `docs/ai-development-log.md`: roles, actividad por agente, errores encontrados y decisiones. |
| Specs | Cumple | `docs/specs/`: outcome, architecture, business-rules, api, acceptance-criteria (AC-01 a AC-21) y mcp. |

## Aspectos técnicos

| Requisito | Estado | Evidencia |
| --- | --- | --- |
| Multiagentes con un rol cada uno | Cumple | Claude Code (arquitectura, integración, seguridad, revisión) y Codex CLI (implementación); roles en `docs/agents.md` y coordinación en `docs/agentes/TABLERO.md`; 12 corridas multiagente con brief, casillas y bitácora por agente en `planes/corridas/`. |
| El estudiante como director | Cumple | Gabriel define prioridades, aprueba cambios y ejecuta los pasos de administrador; queda en la bitácora y los issues. |
| LLMs a elección | Cumple | Ollama (qwen3), Codex (OpenAI), Groq y OpenRouter; Claude para desarrollo. |
| IA local y en la nube | Cumple | Enrutador con ruta local para datos privados y ruta rápida en la nube sin datos de la casa. |
| MCP | Cumple | `server/mcp.mjs`: servidor local de solo lectura con pruebas de protocolo. |
| Skills y Markdowns | Cumple | `AGENTS.md`, `CLAUDE.md`, `docs/agentes/REGLAS.md`, `memoria/` y `planes/`. |
| Conceptos del semestre | Cumple | `docs/course-concepts.md`. |
| Ciclo completo | Cumple | Idea y requerimientos (`docs/specs/outcome.md`), backlog (`docs/backlog.md`), UX (capturas a 390 px), arquitectura, desarrollo, revisión entre agentes, pruebas, despliegue local, feedback del usuario y mejoras. |

## Pendiente

| Elemento | Estado |
| --- | --- |
| Presentación (máximo 5 láminas y demo) | Se prepara aparte para el 16 de diciembre. |

## Enlaces de GitHub

- [Issues](https://github.com/SiegfriedK04/mis-finanzas/issues?q=is%3Aissue)
- [Pull requests](https://github.com/SiegfriedK04/mis-finanzas/pulls?q=is%3Apr)
- [Actions](https://github.com/SiegfriedK04/mis-finanzas/actions/workflows/ci.yml)
- [Historial de commits](https://github.com/SiegfriedK04/mis-finanzas/commits/main/)
