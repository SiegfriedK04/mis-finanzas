---
titulo: Corrida 2026-12-15 · Música desde el orbe
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · Música desde el orbe

Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás.

## Lo que vio Gabriel en el iPhone (11:11–11:13)
- Dijo «Pon una canción de Pokémon en Echo». Whisper escribió «Pongo una canción de Pokémon en Ecuador» y el orbe se quedó mucho rato en «Pensando…».
- Luego dijo «Reproduce una canción de Pokémon». Salieron opciones con títulos muy largos que se salían de la pantalla.
- Al elegir «la pista 1», la puso en la Echo Dot de Stephany **sin preguntar en cuál Echo**.
- No apareció la carátula. El registro tiene «Música · falló la consulta de reproducción Spotify» al arrancar, así que `musica.actual` llega vacío.

| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · música | [brief](brief-codex-musica.md) | `server/**`, `tests/**`, `scripts/evaluar-asistente.mjs` |
| Claude | Web: opciones largas, orden de los controles y carátula | `web/**` |

## Contrato
- Cuando Casita pone música, la respuesta trae `cancion: { title, artist, image, serial, device }`:
  - `image` es la URL de la carátula de Spotify, o `null`;
  - `serial` es el de la Echo donde suena;
  - `device` es su nombre.
- La web muestra la carátula; al tocarla, abre el reproductor con letras (`#dispositivos?echo=<serial>`).
- Cada opción de `choices` trae `label` de hasta 60 caracteres, cortado con «…», y `text` con el pedido completo.
- `controles` se ordena en la web; el servidor no tiene que cambiar nada ahí.
