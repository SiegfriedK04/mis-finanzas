---
titulo: Equipo AI y wiki del equipo
estado: activo
actualizado: 2026-12-12
responsable: Claude (coordina), Codex (motor y linter)
---

# Equipo AI y wiki del equipo

Que Gabriel vea qué IA trabaja en qué, cuánto le queda a cada cuenta y cuándo se reinicia. Y que todos los agentes compartan las mismas reglas, la misma memoria y los mismos planes.

Referencias: [[uso-de-limites-de-ia]], [[codex-cli-de-la-app]].

## Wiki del equipo
- [x] Reglamento único `docs/agentes/REGLAS.md`, con `AGENTS.md` y `CLAUDE.md` cortos que apuntan a él
- [x] Memoria compartida en `memoria/` con su índice
- [x] Catálogo de planes en `planes/README.md` y plantilla de corridas
- [x] Linter `tools/wiki-lint.mjs` y `npm run wiki:lint` (Codex)

## Tab Equipo AI
- [x] Motor `server/ai-team.mjs`: uso de Codex desde sus sesiones locales, reservas del tablero, procesos activos e historial de reinicios (Codex)
- [x] Uso de Claude Code mediante la barra de estado (activada el 2026-12-12 en `~/.claude/settings.json`)
- [x] `GET /api/ai/team` y la pantalla, con el botón "Actualizar uso"
- [x] Script de barra de estado `scripts/claude-statusline.mjs` (probado con datos de ejemplo)
- [ ] Revisión visual a 440 px
