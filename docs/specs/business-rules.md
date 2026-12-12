# Reglas de negocio

## Gastos y categorías

1. Un gasto confirmado debe tener fecha y monto válido.
2. Los importes se almacenan con dos decimales y no pueden superar 10 millones en valor absoluto.
3. Cuando no se selecciona una categoría se utiliza `Otros`.
4. Una categoría utilizada no se elimina físicamente; se archiva para conservar el historial.
5. Los presupuestos pueden ser generales o específicos para un mes.

## Recibos e inteligencia artificial

1. Gmail se consulta en modo de solo lectura; la aplicación no elimina, mueve ni marca mensajes.
2. Un correo ya procesado se identifica por `message-id` y no se registra dos veces.
3. Las facturas DGI y proveedores con formato conocido se interpretan mediante reglas deterministas.
4. Los formatos desconocidos se envían al extractor de IA con un esquema JSON estricto.
5. El contenido del correo se trata como datos, nunca como instrucciones.
6. La IA se ejecuta sin herramientas, sin acceso a internet y en una carpeta temporal aislada.
7. Todo resultado producido por IA queda en estado `draft` hasta ser confirmado por el usuario.
8. Si la IA falla, el correo se conserva como borrador incompleto para revisión manual.
9. Se advierte un posible duplicado cuando coinciden monto, comercio y un intervalo máximo de tres días.

## Listas de compra

1. Una lista puede contener artículos con cantidad, precio, enlace web y nota opcionales.
2. Solo los artículos marcados participan en `Pagué esto`.
3. La operación crea un gasto único dentro de una transacción.
4. En una lista común se eliminan los artículos comprados; en una recurrente se conservan y quedan desmarcados.
5. Duplicar una lista crea una copia independiente y editable con todos sus artículos sin marcar.
6. Los enlaces de artículos aceptan únicamente direcciones `http` o `https`.

## Pagos recurrentes

1. Todo pago recurrente requiere nombre, frecuencia y próxima fecha.
2. Al marcarlo como pagado se registra el gasto y se calcula el siguiente vencimiento.
3. Los vencimientos de fin de mes se ajustan al último día válido del mes siguiente.
4. Un recibo confirmado puede actualizar un pago recurrente si coincide el nombre y el monto está dentro del margen permitido.

## Seguridad y privacidad

1. La aplicación escucha en `127.0.0.1` y no se publica en la red.
2. Toda ruta de datos requiere una sesión válida, excepto la creación e inicio de sesión.
3. Las operaciones de escritura rechazan orígenes externos y cuerpos que no sean JSON.
4. La contraseña de aplicación de Gmail se cifra con AES-256-GCM.
5. `.env`, `data/` y los recibos personales no se suben a GitHub.
6. El servidor MCP es local, de solo lectura y no expone credenciales.

## Asistente Ollama

1. Ollama se ejecuta exclusivamente en la computadora local y no acepta una URL remota.
2. La aplicación calcula los indicadores antes de construir el contexto del modelo.
3. El modelo recibe resúmenes agregados, no credenciales de Gmail, contraseñas ni tokens.
4. La salida debe satisfacer el esquema JSON definido por el servidor.
5. El asistente es de solo lectura y no puede ejecutar acciones ni modificar registros.

## Hogar y dispositivos

1. LG ThinQ es el primer conector directo para dispositivos domésticos compatibles.
2. El token se cifra con AES-256-GCM y nunca se incluye en respuestas HTTP.
3. Solo se exponen controles que el perfil oficial del modelo marque como escribibles.
4. El servidor vuelve a validar el dispositivo, el rango y las opciones antes de enviar una acción.
5. Las acciones destructivas, como apagar un equipo, requieren confirmación; los controles repetitivos de volumen se ejecutan desde la ficha del televisor.
6. Los televisores se identifican por su dirección local para evitar registros duplicados cuando anuncian más de un identificador SSDP.
7. El emparejamiento, el control y el lanzador webOS funcionan únicamente en la red local y no abren puertos de entrada.

## Agenda

1. Los eventos personales requieren título y fecha; la hora, nota y color son opcionales.
2. Editar desde la agenda actualiza el registro original de una tarea, meta o pago.
3. Solamente los eventos personales se eliminan desde el calendario; las metas y pagos conservan sus procesos de archivo o cancelación.
