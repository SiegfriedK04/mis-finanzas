# Roles de agentes

Gabriel Rodríguez actúa como director del proyecto: define el alcance, aprueba decisiones y valida el resultado. Los agentes apoyan fases concretas y no sustituyen la decisión humana.

| Rol | Responsabilidad | Evidencia esperada |
| --- | --- | --- |
| Agente de análisis | Convertir el problema en outcome, reglas e historias. | Specs e issues. |
| Agente de arquitectura | Diseñar componentes, datos, límites y MCP. | Diagrama y decisiones. |
| Agente de desarrollo | Implementar cambios aislados en una rama. | Commits identificados y PR. |
| Agente de QA | Revisar criterios, pruebas y regresiones. | Resultados de pruebas y comentarios del PR. |
| Agente de seguridad | Revisar credenciales, Gmail, prompt injection y exposición de datos. | Lista de controles y hallazgos. |

## Convenciones de trazabilidad

- Commit de agente: `[Agente: rol] descripción`.
- Commit humano: `[Humano: Gabriel] descripción`.
- Cada PR enlaza su issue y registra pruebas ejecutadas.
- Las decisiones y correcciones importantes se agregan a `docs/ai-development-log.md`.
- No se atribuye a un humano un cambio generado por un agente, ni al contrario.
