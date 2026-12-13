# Casita Hub · instrucciones para agentes

App privada de Gabriel y Stephany (finanzas, agenda, compras, proyectos, hogar y red), en `127.0.0.1:4300`. Habla con Gabriel en español, en pasos cortos.

**Antes de hacer nada, lee el reglamento completo: [`docs/agentes/REGLAS.md`](docs/agentes/REGLAS.md).** Es igual para Claude Code, Codex y cualquier otro agente.

Lo esencial, por si solo lees esto:

1. Nunca muestres, leas ni subas `.env`, `.secrets`, `data/` ni credenciales.
2. Nunca borres ni reemplaces `data/finanzas.db`. Respáldala con la app cerrada antes de tocar datos.
3. Ni commit, ni push, ni git destructivo sin que Gabriel lo pida.
4. Reserva tus archivos en `docs/agentes/TABLERO.md` y respeta los ajenos.
5. Contexto: `memoria/MEMORIA.md` (hechos) y `planes/README.md` (catálogo de planes).
6. Al terminar: `npm test`, `npm run build` si tocaste `web/`, y `npm run wiki:lint`.
7. Todo en español.
