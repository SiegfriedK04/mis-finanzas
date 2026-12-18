# Tablero de agentes · Casita Hub

Claude Code y Codex trabajan en la misma carpeta (`C:\Projects\Casita Hub`). Este archivo dice quién tiene qué.

## Reglas

1. Antes de editar un archivo, revisa la tabla "Reservas". Si está reservado por otro agente, no lo toques.
2. Reserva antes de empezar: agrega una fila con tu nombre, los archivos y la hora (Panamá, `AAAA-MM-DD HH:MM`).
3. Una reserva sin actualizar por **2 horas** se considera abandonada: el otro agente puede tomarla, anotándolo en "Bitácora".
4. Al terminar, borra tu fila de "Reservas" y anota en "Bitácora" qué hiciste, qué probaste y qué falta.
5. Nadie hace commit, push, PR, `git reset`, `git checkout --` ni `git stash`. Hay más de 60 cambios locales sin confirmar que deben conservarse.
6. Nunca leer, mostrar ni copiar `.env`, `.secrets` ni el contenido de `data/`. Para agregar un secreto, Gabriel usa `npm run secreto`. Las pruebas usan base en memoria (`npm test`).
7. Interfaz y mensajes solo en español.

## Reservas

| Agente | Archivos | Tarea | Desde | Última señal |
| --- | --- | --- | --- | --- |

## Contratos compartidos

**Proveedor de IA** (lo consume `server/ai-router.mjs`):

```js
{ name: 'Groq', kind: 'fast' | 'cli', available(): boolean,
  async ask({ question, history, lang, signal, month?, callMe? }) → { answer, evidence: [], recommendations: [], caveat: null|string, model } }
```

- `history`: `[{ role: 'user'|'assistant', content }]`.
- Los proveedores `fast` reciben solo `question`, `history`, `lang` y `signal`: el enrutador ya filtró los datos privados.
- `signal` aborta la llamada; al abortar se lanza un `Error` con `code: 'interrupted'`.

## Bitácora

La bitácora detallada se lleva en el entorno local de trabajo.
