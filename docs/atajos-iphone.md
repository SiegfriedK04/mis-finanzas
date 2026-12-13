# Registrar gastos desde el iPhone con Atajos

Con **Wallet**, cada pago con Apple Pay puede quedar registrado sin tocar el teléfono. Para otros gastos, di «Oye Siri, Anota un gasto» y cuenta qué pagaste.

Esta guía se podrá usar cuando estén disponibles la opción de Atajos en Ajustes y las dos rutas de Casita Hub.

## Antes de empezar

- Para la automatización de Wallet necesitas iOS 17 o posterior y una tarjeta en Apple Pay.
- Deja la PC encendida con Casita Hub en marcha. En el iPhone, activa **Tailscale** y comprueba que puedes abrir Casita Hub en Safari.
- Gabriel y Stephany deben hacer estos pasos en su propio iPhone, cada uno con su perfil. La llave identifica quién registró el pago.

## 1. Crea la llave de este iPhone

1. Abre Casita Hub con tu perfil y entra en **Ajustes**. Busca la sección de **Atajos**.
2. Crea una llave y dale un nombre que reconozcas, como «Mi iPhone».
3. **Copia la llave ahora. Solo se muestra una vez.** Úsala en los dos atajos de este teléfono. Si cierras la pantalla antes de copiarla, revócala y crea otra.

En cada acción **Obtener contenido de URL**, abre las opciones y agrega el encabezado `Authorization: Bearer <llave>`.

- En **Nombre** escribe `Authorization`.
- En **Valor** escribe `Bearer`, deja **un espacio** y pega la llave en lugar de `<llave>`, sin los signos `<` y `>`.

No pongas la llave en la URL. No compartas el atajo configurado ni capturas donde se vea la llave. Si pierdes el iPhone, revoca su llave en Ajustes.

## 2. Registra los pagos de Wallet automáticamente

1. En **Atajos → Automatización**, toca **+** y elige **Transacción** en Wallet. Selecciona las tarjetas que usas con Apple Pay y deja todos los comercios si quieres registrar todos los pagos.
2. Marca **Ejecutar inmediatamente**. Toca **Siguiente** y elige una automatización en blanco.
3. Añade **Obtener contenido de URL**. Pega `https://<tu-equipo>.<tu-tailnet>.ts.net/api/ingest/wallet`.
4. Elige el método **POST**, agrega el encabezado del paso 1 y selecciona **JSON** como cuerpo de la solicitud.
5. Agrega cuatro campos de tipo **Texto**. En la izquierda escribe cada clave tal como aparece abajo. En la derecha toca **Seleccionar variable → Entrada del atajo**, toca la variable y elige el dato correspondiente. Repite para cada fila.

| Clave del JSON | Dato de la Entrada del atajo |
| --- | --- |
| `amount` | Monto |
| `merchant` | Comercio |
| `card` | Tarjeta |
| `name` | Nombre |

6. Después de la solicitud, añade **Obtener valor del diccionario**. En el diccionario usa el resultado de **Obtener contenido de URL** y como clave escribe `message`.
7. Añade **Mostrar notificación** con el valor obtenido y guarda la automatización. La primera vez, permite el acceso al sitio y a las notificaciones si el iPhone lo pide.

En tu próxima compra deberías ver un aviso como «Guardado: Super 99 · $12.40». El gasto ya queda confirmado. Si ves «Ya guardado», el atajo repitió el mismo pago en el mismo minuto y solo se guardó una vez.

## 3. Crea el atajo de Siri «Anota un gasto»

1. En **Atajos → Atajos**, toca **+** y ponle el nombre **Anota un gasto**.
2. Añade **Dictar texto** en español.
3. Añade **Obtener contenido de URL** con `https://<tu-equipo>.<tu-tailnet>.ts.net/api/ingest/dictado`. Elige **POST**, agrega el mismo encabezado del paso 1 y selecciona **JSON**.
4. Crea un solo campo de tipo **Texto** llamado `text`. Como valor, selecciona la variable **Texto dictado** que produjo la primera acción.
5. Añade **Obtener valor del diccionario** con la respuesta de la URL y la clave `answer`. Luego añade **Decir** con ese valor. Guarda el atajo.
6. Di «Oye Siri, Anota un gasto». Cuando empiece el dictado, di algo como «Pagué 5 dólares por un café». Escucha la respuesta y comprueba el gasto en Casita Hub.

## Si falta un pago

- **Primero revisa Gastos** por fecha, comercio y monto. Puede haberse guardado aunque no vieras el aviso. Si lo vuelves a enviar en otro minuto o por Siri, podrías registrarlo dos veces.
- **No hay conexión.** Comprueba que Tailscale esté activo, que la PC esté encendida y que Casita Hub abra en Safari. Revisa que hayas pegado la URL completa del atajo correspondiente.
- **No autorizado.** Revisa el encabezado, el espacio después de `Bearer` y que la llave siga activa. Si la cambiaste, actualízala en ambos atajos.
- **Monto inválido o límite alcanzado.** Comprueba que `amount` use la variable Monto. Se admiten pagos mayores que cero y de hasta $10 000, con un máximo de 30 pagos por dispositivo en los últimos 60 minutos.
- **Wallet no reaccionó.** Revisa la tarjeta seleccionada y **Ejecutar inmediatamente**. A veces el iPhone no ejecuta la automatización. Si el gasto no aparece, anótalo con Siri o a mano.

Al final de cada mes, compara los gastos de Casita Hub con el estado de cuenta. El cuadre mensual sirve para detectar pagos que se escaparon y revisar posibles repetidos.
