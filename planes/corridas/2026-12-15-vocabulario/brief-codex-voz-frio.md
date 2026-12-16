# Brief · Codex · arreglo urgente de la voz en frío

Lee `docs/agentes/REGLAS.md`. Solo `server/voz.mjs`, `server/voz-procesos.mjs`, `server/index.mjs` y `tests/voz.test.mjs`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## El problema (medido por Claude el 15-dic a las 13:05)
Stephany dictó «¿Cómo estás, Casita?» justo después de un reinicio. El registro dice:

```
Voz · servidor · 15023 ms · tiempo
Voz · cli-gpu · 7102 ms · tiempo
```

El usuario vio «La PC está ocupada…».

Las medidas en esta PC (RTX 2070 Super, unos 4,7 GB de RAM libre):
- whisper-server responde `/health` a los 1,6 s, pero **la primera `/inference` tardó 13,7 s**. Lo más probable es que el modelo de 550 MB se lea del disco porque la caché de archivos de Windows se vació. Con el modelo ya en caché, la primera tarda 0,5 s y las siguientes 0,4 s.
- whisper-cli en frío tardó 4,2 s y en caliente 2,1 s.

Hoy `preparar()` solo espera `/health` («sin inferencia»). Por eso el primer dictado paga la carga completa y choca con el límite de 15 s. Después se mata el servidor y la CLI, que también está fría, no alcanza en 7 s.

## Casillas
- [x] **Calentar de verdad.** `procesosVoz.preparar()` arranca el servidor y hace una inferencia con 1 s de silencio, un WAV PCM de 16 kHz, mono y 16 bits generado en memoria. Recién entonces el motor queda marcado como **caliente**.
  - Expón `caliente()`: verdadero solo si el proceso actual ya terminó una inferencia.
  - Cualquier inferencia que termine bien también marca el motor como caliente.
  - El plazo de `preparar` sube a unos 40 s.
- [x] **Plazos en `transcribir`:**
  - El plazo total pasa de 30 a unos 45 s.
  - Con el motor caliente y audio corto: 7 s, como hoy.
  - Con el motor frío: el servidor recibe **todo el tiempo que queda** (menos unos 1,5 s), porque la CLI también estaría fría.
  - Si se espera una preparación en curso (está en la `cola`), cuenta dentro del mismo plazo.
  - La CLI con GPU solo se intenta si quedan al menos 8 s.
  - La CPU, como hoy.
  - El mensaje 503 no cambia.
- [x] **Al arrancar Casita**, unos 20 s después del inicio y solo si la transcripción está instalada, no hay juego ni GPU ocupada y el modo juego no está en «on»: una sola llamada a `preparar` con el perfil `'sistema'`, que no cuenta en la cuota de nadie.
  - Así el primer dictado tras un reinicio ya encuentra el modelo cargado.
  - El servidor se sigue cerrando solo a los 10 minutos sin uso.
- [x] **Registro.** Una línea `Voz · calentar · <ms> ms` cuando la preparación termina bien, para medir los arranques en frío.
- [x] **Pruebas.** Actualiza en `tests/voz.test.mjs` las pruebas «Preparar comparte una carga sin inferencia…» y «Whisper concede 15 s en frío y 7 s en caliente…» a los nuevos plazos, y agrega casos para:
  - que preparar hace una inferencia de silencio y deja el motor caliente;
  - que en frío el servidor recibe el plazo largo y no se mata a los 15 s;
  - que la CLI con GPU no se intenta con menos de 8 s;
  - que el calentamiento del arranque se salta en modo juego.

## Verificación
Corre `npm test` y `npm run wiki:lint`. Anota en `planes/corridas/2026-12-15-vocabulario/bitacora.md` y borra solo tu reserva. No reinicies la app, no uses el puerto 4300, no lances whisper de verdad y no toques `web/`: Claude sube el límite de la web.
