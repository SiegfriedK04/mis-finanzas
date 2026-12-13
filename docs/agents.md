# Roles de agentes

Gabriel Rodríguez actúa como director del proyecto: define el alcance, aprueba decisiones y valida el resultado. Los agentes apoyan fases concretas y no sustituyen la decisión humana.

| Rol | Responsabilidad | Evidencia esperada |
| --- | --- | --- |
| Agente de análisis | Convertir el problema en outcome, reglas e historias. | Specs e issues. |
| Agente de arquitectura | Diseñar componentes, datos, límites y MCP. | Diagrama y decisiones. |
| Agente de desarrollo | Implementar cambios aislados en una rama. | Commits identificados y PR. |
| Agente de QA | Revisar criterios, pruebas y regresiones. | Resultados de pruebas y comentarios del PR. |
| Agente de seguridad | Revisar credenciales, Gmail, prompt injection y exposición de datos. | Lista de controles y hallazgos. |

## Equipo desde el 11 de diciembre

| Agente | Herramienta y modelo | Roles que cubre | Cómo trabaja |
| --- | --- | --- | --- |
| Claude | Claude Code (Opus) | Arquitectura, integración, seguridad, QA y documentación | Diseña, escribe las tareas de Codex, revisa cada entrega, verifica contra los servicios reales y redacta la documentación. |
| Codex | Codex CLI (gpt-6.3-astra, esfuerzo medio) | Desarrollo | Implementa módulos completos con sus pruebas en segundo plano, a partir de `docs/agentes/codex-tarea-*.md`. |
| Gabriel | — | Director del proyecto | Decide prioridades, aprueba cambios con efecto externo y ejecuta los pasos que requieren administrador. |

Coordinación: `docs/agentes/TABLERO.md` guarda las reservas de archivos (ningún agente edita un archivo reservado por el otro) y la bitácora de cada entrega. `docs/agentes/REGLAS.md` fija las reglas comunes: nunca leer ni mostrar secretos, interfaz solo en español, no tocar `data/`.

## Convenciones de trazabilidad

- Commit de agente: `[Agente: rol] descripción`.
- Commit humano: `[Humano: Gabriel] descripción`.
- Cada PR enlaza su issue y registra pruebas ejecutadas.
- Las decisiones y correcciones importantes se agregan a `docs/ai-development-log.md`.
- No se atribuye a un humano un cambio generado por un agente, ni al contrario.
- Los commits del 12 de diciembre (`feat: entretenimiento…` y `feat: avisos…`) agrupan trabajo de Claude, de Codex y decisiones de Gabriel; llevan la línea `Co-Authored-By: Claude` y el detalle por agente está en la bitácora de `docs/agentes/TABLERO.md` y en el AI Development Log.
