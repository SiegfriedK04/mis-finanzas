# Plantilla · corrida multiagente

Úsala cuando varios agentes trabajen a la vez en un mismo plan.

1. Crea la carpeta `planes/corridas/AAAA-MM-DD-nombre/`.
2. Crea estos archivos:
   - `REGLAS.md`: el objetivo de la corrida, qué está fuera de alcance, los contratos entre agentes (firmas, rutas de la API, formas de los datos) y cómo se verifica.
   - `TABLERO.md`: las reservas de la corrida, con el mismo formato que `docs/agentes/TABLERO.md`.
   - `brief-<agente>.md`, uno por agente: su tarea en 10 a 30 líneas, los archivos que puede tocar y la referencia a `REGLAS.md`. **Cada agente lee solo el suyo.**
   - `items-<agente>.md`, uno por agente: las casillas `- [ ]` que debe cumplir y las pruebas que deben pasar.
   - `bitacora.md`: cada agente anota al terminar qué hizo, qué probó y qué falta.
3. El coordinador (normalmente Claude) lanza a cada agente con un mensaje de una línea: "Lee `planes/corridas/<corrida>/brief-<agente>.md` y ejecútalo; antes lee `docs/agentes/REGLAS.md`".
4. Al cerrar la corrida: marca las casillas en el plan principal, actualiza `planes/README.md` si cambió algún estado, y corre `npm run wiki:lint`.

Para lanzar Codex desde Claude, ver [[codex-cli-de-la-app]] en la memoria.
