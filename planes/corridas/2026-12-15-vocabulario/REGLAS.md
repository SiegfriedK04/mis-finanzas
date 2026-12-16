---
titulo: Corrida 2026-12-15 · Vocabulario y revisión general
estado: en-curso
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · Vocabulario y revisión general

El plan aprobado por Gabriel está en [PLAN.md](PLAN.md). Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás. Esta es la **tanda 1**: la fase 0 (retirar Ollama) y los arreglos urgentes B1–B5 y C1–C5.

| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · tanda 1 | [brief](brief-codex-t1.md) | `server/**`, `tests/**`, `scripts/evaluar-asistente.mjs` |
| Claude · web tanda 1 | [brief](brief-web-t1.md) | `web/**` |

## Contratos
- **Interruptor de Ollama.** `GET /api/sistema/ollama` devuelve `{ activo, instalado, cargado }`. `PUT /api/sistema/ollama` recibe `{ activo: boolean }` y solo lo puede usar el administrador; si no lo es, responde 403.
  - Ajuste `ollama:activo`, apagado (`false`) por defecto.
  - Si está apagado, Casita no arranca Ollama, no lo precalienta y ninguna ruta lo llama. Si estaba corriendo y lo inició Casita, le pide que descargue el modelo (`keep_alive: 0`).
- **Respaldo alternado.** Las preguntas abiertas y «Analizar con IA» se alternan entre `claude-haiku-5-5` y `gpt-6-luna` (`MODELO_BUSQUEDA` en `server/ai-providers.mjs`).
  - El turno se guarda en el ajuste `ia:turno`.
  - Si uno falla, responde el otro. Si fallan los dos, responde el motor: «Ahora no puedo responder eso; pregúntame algo de la casa».
  - La respuesta trae `provider` (`claude` o `codex`) y `model`, y el registro anota `Asistente · respaldo <modelo> · <ms> ms`.
- **La web no cambia de contrato** en la tanda 1, salvo el interruptor de Estado › Servidor.

## Optimizar (agregado el 15-dic, a pedido de Gabriel)
| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · optimizar | [brief](brief-codex-optimizar.md) | `server/sistema.mjs`, `server/api.mjs`, `server/voz*.mjs`, `server/notify.mjs`, `server/optimizar.mjs`, `tests/**` |
| Claude · web optimizar | [brief](brief-web-optimizar.md) | `web/**` |

- `GET /api/sistema/memoria`, solo para el administrador, devuelve `{ total, libre, casita:[{id,nombre,mb}], apps:[{id,nombre,mb,procesos,cerrable,nota}], otros:[{nombre,mb}] }`.
- `POST /api/sistema/optimizar`, solo para el administrador, recibe `{ apps:[ids], voz:boolean }` y devuelve `{ libreAntes, libreDespues, cerradas, errores }`.
- La lista de programas que se pueden cerrar es fija en el servidor (`epic`, `spotify-overlay`, `codex-app`, `xbox-gamebar`, `widgets` y `phone-link`). El cliente nunca manda PIDs ni rutas.

## Tanda 3 (clasificador y aprendizaje)
| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · tanda 3 | [brief](brief-codex-t3.md) | `server/**`, `tests/**`, `scripts/**`, `conocimiento/**` |
| Claude · web tanda 3 | [brief](brief-web-t3.md) | `web/**` |

**Contrato (todas las rutas son solo para el administrador; si no, 403):**
- `GET /api/asistente/propuestas?estado=pendiente` devuelve `{ propuestas:[{ id, texto, intencion, origen:'respaldo'|'quisiste'|'pulgar'|'codex', confianza, creada }], intenciones:{ [id]: 'Nombre en palabras' }, total }`.
- `POST /api/asistente/propuestas/:id` recibe `{ accion:'aprobar'|'rechazar', intencion? }` y devuelve `{ ok:true, pendientes }`. Una intención desconocida da 400.
- `GET /api/asistente/cobertura` devuelve `{ porcentaje, total, acertadas, porIntencion:[{ intencion, nombre, total, acertadas }], semana:{ reglas, clasificador, respaldo }, actualizado }`.
