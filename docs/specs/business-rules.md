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

## Perfiles y privacidad

1. La casa tiene dos perfiles: Gabriel (administrador) y Stephany. Cada uno entra con su propia cuenta de Tailscale.
2. Los eventos y tareas marcados «Solo para mí», el historial del asistente y sus resúmenes solo los ve su dueño. El filtro lo aplica SQLite con `hub_profile()`.
3. Cada perfil puede ocultar bloques del Inicio, pestañas, la sección de recordatorios y cualquier aviso; nada de eso afecta al otro perfil.
4. Solo el administrador conecta cuentas (Gmail, Alexa, llaves de IA), ve los servicios, los respaldos y la seguridad, y bloquea equipos.

## Asistente enrutado

1. La ruta local (Ollama) es la única que recibe datos de la casa.
2. La ruta rápida en la nube recibe solo la pregunta: se retiran nombres, montos y fechas de la app antes de enviarla.
3. Las preguntas de precios, viajes o tipos de cambio usan búsqueda web y terminan con 2 a 4 fuentes reales; si la búsqueda falla, la respuesta aclara que los precios son estimados.
4. Toda orden con efecto (registrar gastos, pedir una película, pagar) se muestra primero con botones Confirmar y Cancelar.

## Entretenimiento y descargas

1. Solo entran a la biblioteca archivos de video y subtítulos, decididos por la extensión final y por el contenido real del archivo.
2. Un torrent que trae un programa, script o acceso directo se descarta completo.
3. Nada se importa sin el análisis completo de Windows Defender; si Defender no responde, la descarga espera.
4. Lo sospechoso va a una carpeta de cuarentena sin permiso de ejecución.
5. qBittorrent corre con una cuenta de Windows limitada que solo puede escribir en la carpeta de descargas, sin apertura automática de puertos (UPnP).
6. Con menos de 15 GB libres, las descargas nuevas quedan en pausa hasta liberar espacio.
7. Los pedidos de Stephany quedan pendientes hasta que el administrador los apruebe.
8. Las fuentes (indexadores) las elige el administrador; la app no agrega ninguna.

## Avisos, recordatorios y resumen de la mañana

1. Los avisos empiezan apagados. Cada perfil los activa por teléfono y elige los temas; los temas de administración (servicios, disco, seguridad, respaldos, Codex) solo existen para el administrador.
2. Un mismo aviso no se repite dentro de su ventana (por ejemplo, un servicio caído avisa una vez cada 6 horas) y nada suena en el horario de silencio.
3. Las suscripciones y las claves VAPID se guardan cifradas; un teléfono que ya no existe se borra solo.
4. Un recordatorio es de la casa o de un solo perfil. Marcarlo hecho calcula la siguiente fecha: desde hoy si estaba atrasado, desde la fecha prevista si se hizo a tiempo.
5. El resumen de la mañana se dice una vez al día, a la hora y en los días elegidos; si la app estuvo apagada, solo se recupera dentro de los 30 minutos siguientes.
6. El resumen no dice montos salvo que el perfil lo active, porque la Echo se oye en toda la casa.

## Respaldos

1. Se crea un respaldo verificado cada día a las 3:00 a. m. y se conservan 14.
2. Si se configura otra carpeta, cada respaldo se copia ahí cifrado con AES-256-GCM; un fallo de la copia no anula el respaldo local.
3. Restaurar exige la app apagada, escribir `RESTAURAR` y guarda antes una copia de la base actual.

## Motor propio del asistente, voz y red (HU-27)

1. Lo cotidiano (gastos, pagos, agenda, compras, equipos, música, red y servidor) lo responde el motor propio, sin modelo y con cifras calculadas de los datos.
2. El modelo local (Ollama) está apagado por defecto y solo responde lo que el motor no entiende. Si la tarjeta gráfica está ocupada (modo juego), lo abierto va a la suscripción solo con totales y sin historial.
3. Toda respuesta de un modelo pasa un verificador: cifras que estén en los datos, sin apodos y sin decir «ya lo hice». Tiene un reintento; si vuelve a fallar, Casita responde con honestidad.
4. Lo seguro (equipos, música, crear un evento o un recordatorio) se hace directo y se informa con «Deshacer». Lo que borra o cambia algo guardado (corregir o quitar gastos, mover o quitar eventos) se confirma con un botón.
5. Si falta un dato o hay varias opciones, Casita pregunta con botones en lugar de adivinar.
6. Desde el chat no se borran equipos, no se cambia la red ni se reinicia Casita. Lo totalmente ajeno a la casa se declina con amabilidad.
7. Lo que Casita aprende (elecciones, correcciones y plantillas) es de cada perfil y nunca cambia las respuestas del otro.
8. Las preguntas no entendidas se guardan (máximo 300) solo para que el administrador se las enseñe al motor.
9. Para investigar precios de un plan, solo sale una ficha sin texto libre, identificadores ni dinero de la casa. Un resultado sin fuente se descarta.
10. La voz es local: Whisper transcribe el dictado y Dalia lee las respuestas. Si Dalia falla, se usa la voz del aparato. Cada perfil tiene una cuota de uso por minuto.
11. Casita no genera tráfico constante hacia los equipos de la red: no hace pings ni consultas periódicas. La llegada a casa se detecta escuchando (DHCP y mDNS) y cuenta solo si el teléfono llevaba 20 minutos sin verse.
12. Reiniciar Casita desde la app es solo del administrador, pide confirmación y hace antes un respaldo verificado; si el respaldo falla, no se reinicia.
