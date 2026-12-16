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
5. Añade **Obtener valor del diccionario** con la respuesta de la URL y la clave `message`. Luego añade **Decir** con ese valor. Guarda el atajo.
6. Di «Oye Siri, Anota un gasto». Cuando empiece el dictado, di algo como «Pagué 5 dólares por un café». Escucha la respuesta y comprueba el gasto en Casita Hub.

## 3b. «Hablar con Casita» desde fuera de la app

Es lo más parecido a un widget: le hablas a Casita sin abrir la app y Siri te lee una respuesta corta. Sirve para cualquier pregunta u orden: «¿cómo está el clima?», «pon Golden en la Echo», «apaga la tele» o «gasté 12 dólares en el súper». Solo los gastos se guardan directo.

1. Duplica el atajo «Anota un gasto» (mantén el dedo sobre él y toca **Duplicar**) y ponle el nombre **Casita**.
2. Revisa que la clave de **Obtener valor del diccionario** sea `message`: es la versión corta, pensada para oírla. La respuesta completa viene en `answer` y queda guardada en el historial de Casita.
3. Elige cómo abrirlo:
   - **Siri:** «Oye Siri, Casita».
   - **Pantalla de inicio:** mantén el dedo en un espacio vacío, toca **Editar → Agregar widget → Atajos** y elige «Casita».
   - **Pantalla bloqueada:** mantén el dedo sobre ella, toca **Personalizar → Pantalla bloqueada → Agregar widgets → Atajos** y elige «Casita».
   - **Botón de acción** (iPhone 15 Pro o posterior): **Ajustes → Botón de acción → Atajo** y elige «Casita».

El audio lo transcribe el iPhone y solo el texto viaja a tu PC por Tailscale. Casita tampoco escucha cuando la app está en segundo plano: si la minimizas mientras grabas, la grabación se descarta.

## 4. Crea el atajo de Siri «Agrega a Compras»

1. En **Atajos → Atajos**, toca **+** y ponle el nombre **Agrega a Compras**.
2. Añade **Dictar texto** en español.
3. Añade **Obtener contenido de URL** con `https://<tu-equipo>.<tu-tailnet>.ts.net/api/ingest/compras`. Elige **POST**, agrega el mismo encabezado del paso 1 y selecciona **JSON**.
4. Crea el campo de tipo **Texto** `text` con la variable **Texto dictado**. Opcional: un campo `list` con el nombre exacto de una lista (por ejemplo «PriceSmart»). Sin `list`, va a la lista con más pendientes.
5. Añade **Obtener valor del diccionario** con la clave `message` y después **Decir** con ese valor.
6. Di «Oye Siri, Agrega a Compras» y luego algo como «leche, huevos y 2 panes». Casita responde «Listo: agregué leche, huevos y panes a «Súper»» (los panes quedan con cantidad 2). No repite lo que ya está pendiente en la lista.

## 5. Opcional: automatización «Llegué a casa»

**No hace falta**: Casita ya reconoce tu teléfono cuando se conecta al Wi‑Fi de la casa si lo eliges en **Ajustes › Avisos › Al llegar a casa**. Este Atajo solo sirve si quieres el aviso al instante aunque la red no oiga al teléfono.

Sirve para los recordatorios del chat del tipo «recuérdame conectar la otra Alexa cuando lleguemos a casa»: cuando el iPhone se conecta al Wi‑Fi de la casa, Casita te envía esos recordatorios como aviso.

1. En **Atajos → Automatización**, toca **+** y elige **Wi‑Fi**. Selecciona la red de la casa y marca **Se conecta**.
2. Marca **Ejecutar inmediatamente**, toca **Siguiente** y elige una automatización en blanco.
3. Añade **Obtener contenido de URL** con `https://<tu-equipo>.<tu-tailnet>.ts.net/api/ingest/llegada`. Elige **POST**, agrega el encabezado del paso 1 y selecciona **JSON** (puede ir sin campos).
4. Listo. Para probarlo, toca la automatización: Casita responde «Bienvenido a casa» y, si había recordatorios de llegada, los envía.

Cada persona la crea en su propio iPhone, con su llave: así cada quien recibe solo sus recordatorios. Los avisos llegan si activaste los avisos en **Ajustes › Avisos y resumen**.

## Si falta un pago

- **Primero revisa Gastos** por fecha, comercio y monto. Puede haberse guardado aunque no vieras el aviso. Si lo vuelves a enviar en otro minuto o por Siri, podrías registrarlo dos veces.
- **No hay conexión.** Comprueba que Tailscale esté activo, que la PC esté encendida y que Casita Hub abra en Safari. Revisa que hayas pegado la URL completa del atajo correspondiente.
- **No autorizado.** Revisa el encabezado, el espacio después de `Bearer` y que la llave siga activa. Si la cambiaste, actualízala en ambos atajos.
- **Monto inválido o límite alcanzado.** Comprueba que `amount` use la variable Monto. Se admiten pagos mayores que cero y de hasta $10 000, con un máximo de 30 pagos por dispositivo en los últimos 60 minutos.
- **Wallet no reaccionó.** Revisa la tarjeta seleccionada y **Ejecutar inmediatamente**. A veces el iPhone no ejecuta la automatización. Si el gasto no aparece, anótalo con Siri o a mano.

Al final de cada mes, compara los gastos de Casita Hub con el estado de cuenta. El cuadre mensual sirve para detectar pagos que se escaparon y revisar posibles repetidos.
