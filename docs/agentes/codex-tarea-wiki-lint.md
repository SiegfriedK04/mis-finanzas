# Tarea para Codex · `tools/wiki-lint.mjs`

Trabajas en `C:\Projects\Casita Hub`. Responde en español.

## Antes de empezar

1. Lee `docs/agentes/TABLERO.md`. Tu reserva: **solo puedes crear `tools/wiki-lint.mjs` y `tests/wiki-lint.test.mjs`**, y agregar tu entrada en la Bitácora. Claude está creando en paralelo el contenido de `memoria/` y `planes/` y editando `AGENTS.md`. No los toques.
2. No hagas commit ni operaciones destructivas de git. No leas `.env`, `.secrets` ni `data/`.
3. Usa solo Node ≥ 22, sin dependencias nuevas.

## Convenciones que el linter debe vigilar

**Memoria** (`memoria/`): una nota por hecho.
- Cada `memoria/*.md`, salvo `MEMORIA.md`, empieza con frontmatter YAML simple que incluye `name` (slug kebab-case igual al nombre del archivo sin `.md`), `description`, `type` (`usuario`, `decision`, `proyecto` o `referencia`) y `actualizado` (`AAAA-MM-DD`).
- `memoria/MEMORIA.md` es el índice: una línea por nota con la forma `- [Título](archivo.md) — gancho`.
- Las notas se enlazan con `[[slug]]`.

**Planes** (`planes/`):
- Cada `planes/*.md`, salvo `README.md`, tiene frontmatter con `titulo`, `estado` (`activo`, `pausado` o `hecho`), `actualizado` (`AAAA-MM-DD`) y `responsable`. El cuerpo lleva casillas `- [ ]` y `- [x]`.
- `planes/README.md` es el catálogo: una línea por plan con la forma `- [Título](archivo.md) — estado · resumen`.
- Las corridas multiagente viven en `planes/corridas/AAAA-MM-DD-nombre/` y deben tener `REGLAS.md`, `TABLERO.md` y `bitacora.md`, más al menos un par `brief-<agente>.md` / `items-<agente>.md`.
- La plantilla `planes/equipo/PLANTILLA-CORRIDA.md` no cuenta como plan.

## Qué revisar

**Errores** (código de salida 1):
1. Una nota sin frontmatter válido, o con `name` distinto del nombre del archivo.
2. Una entrada del índice o del catálogo que apunta a un archivo que no existe.
3. Un `[[enlace]]` a un slug inexistente.
4. Una corrida a la que le falta un archivo obligatorio, o un `brief-X` sin su `items-X` (o al revés).
5. Algo que parezca un secreto en `memoria/`, `planes/`, `docs/agentes/` o `AGENTS.md`. Patrones: `sk-…`, `gsk_…`, `ghp_…`, `AKIA…`, `xox[bp]-…`, bloques `BEGIN … PRIVATE KEY`, y `password=`, `token=` o `api_key=` seguidos de un valor de 12 caracteres o más. **El reporte nunca imprime el valor encontrado**, solo archivo, línea y tipo.

**Avisos** (no cambian el código de salida):
6. Una nota huérfana: no figura en `MEMORIA.md` y ninguna otra nota la enlaza.
7. Un plan que no figura en el catálogo.
8. Un plan `activo` con `actualizado` de hace más de 30 días, o con casillas pendientes y sin cambios en 14 días.
9. Una nota de memoria con `actualizado` de hace más de 180 días.
10. Un plan `hecho` que todavía tiene casillas `- [ ]`.

## Interfaz

- `node tools/wiki-lint.mjs [--root <carpeta>] [--json] [--hoy AAAA-MM-DD]`. Por defecto `--root` es la raíz del repo y `--hoy` es la fecha de hoy en `America/Panama`.
- Salida en español, agrupada en Errores y Avisos, con `archivo:línea` cuando aplique, y un resumen final: "N errores, M avisos". Con `--json`, un objeto `{ errors: [...], warnings: [...] }`.
- Exporta también `lint({ root, today })` para las pruebas.
- Si `memoria/` o `planes/` no existen, dilo como aviso y no falles.

## Pruebas: `tests/wiki-lint.test.mjs`

Crea una carpeta temporal con un caso de cada error y cada aviso, y comprueba que se detecte. Agrega un caso limpio sin hallazgos. Comprueba además que un secreto falso no aparezca en la salida.

## Al terminar

1. Corre `npm test`: deben pasar todas, que hoy son 80 más las tuyas.
2. Agrega tu entrada en la Bitácora de `docs/agentes/TABLERO.md` y borra tu fila de Reservas.
