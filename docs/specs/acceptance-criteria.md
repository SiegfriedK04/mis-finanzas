# Criterios de aceptación

## AC-01 - Acceso local

- Dado un equipo Windows con la instalación preparada, cuando el usuario ejecuta `iniciar.cmd`, entonces la aplicación abre en `http://127.0.0.1:4300`.
- Una solicitud sin sesión a información financiera recibe estado 401.

## AC-02 - Registro de gastos

- El usuario puede crear, editar, buscar, filtrar y eliminar un gasto.
- El resumen mensual refleja inmediatamente los gastos confirmados.
- La exportación CSV conserva fecha, monto, comercio, categoría, nota y origen.

## AC-03 - Presupuesto

- El usuario puede definir un límite por categoría.
- Un límite específico del mes reemplaza al límite general solo para ese mes.
- El resumen muestra gasto, presupuesto y diferencia.

## AC-04 - Recibos

- Un recibo DGI o de formato conocido se procesa sin IA.
- Un formato desconocido produce un borrador mediante salida estructurada.
- Un resultado de IA no se contabiliza hasta que el usuario lo confirma.
- El mismo correo no crea dos borradores.
- Si Codex no está disponible, el recibo permanece disponible para completarlo manualmente.

## AC-05 - Listas y pagos

- `Pagué esto` convierte los artículos marcados en un único gasto.
- `Pagado` registra un pago recurrente y mueve su fecha de vencimiento.

## AC-06 - Seguridad

- Gmail se utiliza únicamente en modo lectura.
- La contraseña de aplicación nunca se devuelve por API ni se guarda sin cifrar.
- Una escritura con `Origin` externo es rechazada.
- El agente extractor no puede ejecutar herramientas, comandos ni navegar.

## AC-07 - MCP

- El servidor inicia con `npm run mcp` mediante transporte `stdio`.
- Solo expone consultas de resumen, recibos pendientes, próximos pagos, proyectos y agenda.
- Ninguna herramienta MCP modifica la base de datos.

## AC-08 - Proyectos, tareas y agenda

- El usuario puede crear, editar y archivar una meta con monto, prioridad y fecha límite.
- Los aportes aumentan el progreso de la meta, pero no se registran como gastos.
- Un gasto puede vincularse opcionalmente a un proyecto para comparar ahorro y ejecución real.
- Cada proyecto admite tareas con estado, prioridad, fecha, costo estimado y aviso interno.
- La agenda muestra tareas, vencimientos de proyectos y pagos fijos en un calendario mensual.
- Los avisos se mantienen dentro de la aplicación; no utilizan correo, SMS, WhatsApp ni calendarios externos.

## AC-09 - Apariencia

- Una instalación nueva abre con tema claro.
- El usuario puede alternar entre tema claro y oscuro desde la navegación o Ajustes.
- Ajustes ofrece paletas predefinidas, selectores de color y códigos hexadecimales validados.
- El tema y la paleta permanecen después de recargar o reiniciar la aplicación.
- Restaurar devuelve el tema claro y la paleta Apple original.

## AC-10 - Listas reutilizables

- Crear y renombrar una lista utiliza formularios de la aplicación, no cuadros nativos del navegador.
- Cada artículo admite cantidad, precio, enlace `http` o `https` y nota opcionales.
- Reutilizar una lista crea una copia independiente con todos los artículos sin marcar.
- Al pagar una lista recurrente, sus artículos permanecen y quedan preparados para el siguiente ciclo.
- La navegación, el tema y el cierre de sesión utilizan iconos Lucide con etiquetas accesibles.

## AC-11 - Asistente financiero local

- Ollama solo puede configurarse mediante una dirección de loopback.
- Los montos, proyecciones y presupuesto diario son calculados por la aplicación antes de consultar el modelo.
- La respuesta utiliza un esquema JSON estricto y muestra conclusión, evidencia, recomendaciones y una salvedad opcional.
- El asistente no dispone de herramientas, internet ni rutas para modificar datos.
- Si Ollama no está disponible, las demás funciones siguen operativas y la interfaz muestra cómo corregirlo.

## AC-12 - Dispositivos domésticos

- Home Assistant se conecta mediante un token cifrado que nunca se devuelve al navegador.
- HTTP solo se permite en direcciones locales; una dirección externa requiere HTTPS.
- La interfaz filtra las entidades a dominios domésticos conocidos y solo ofrece acciones permitidas.
- Toda acción directa o comando Alexa requiere una confirmación visible.
- Las credenciales y el código MFA de Amazon se gestionan únicamente dentro de Home Assistant.

## AC-13 - Agenda interactiva e iconografía

- Seleccionar un día muestra todos sus eventos y permite crear uno nuevo con fecha, hora, nota y color.
- Un evento personal puede editarse o eliminarse desde la agenda.
- Las tareas, metas y pagos permiten modificar nombre, fecha y nota desde el calendario y reflejan el cambio en su origen.
- Todas las solicitudes de eliminación conservan la validación JSON y de origen de la API.
- Las categorías se representan mediante iconos Lucide derivados de su nombre, sin emojis en formularios o listados.

## AC-14 - Ingresos y vista familiar

- Una fuente de ingreso requiere nombre, monto, persona, frecuencia y fecha inicial.
- Un ingreso esperado no altera el saldo real hasta que se registra como recibido.
- Familia consolida todos los integrantes; Gabriel y Stephany filtran sus propios ingresos y gastos.
- Los gastos existentes se conservan y se asignan a Familia durante la migración.
- El resumen distingue saldo real, saldo proyectado y gastos fuera del presupuesto.

## AC-15 - Dinero comprometido

- Cada integrante puede tener límites generales y excepciones mensuales por categoría.
- Un pago fijo pendiente ocupa presupuesto sin convertirse en gasto real hasta que se confirma el pago.
- La proyección usa el mayor valor entre el límite de categoría y los gastos reales más pagos pendientes, evitando contarlos dos veces.
- Las frecuencias admiten diaria, semanal, quincenal, mensual, trimestral, semestral, anual y cada N días.
- Una meta activa utiliza su reserva manual o la sugerencia calculada según el faltante y la fecha límite.
- El disponible ajustado resta gastos proyectados y reservas de metas al ingreso esperado.

## AC-16 - Perfiles y privacidad

- Gabriel y Stephany entran con su propia cuenta de Tailscale; una cuenta desconocida o un equipo bloqueado recibe 401.
- Un evento o tarea marcado «Solo para mí» no aparece en la agenda, el asistente ni el resumen del otro perfil.
- El historial del asistente y sus resúmenes de un perfil nunca se devuelven al otro.
- Las rutas de administración (servicios, respaldos, seguridad, llaves de IA, disco) responden 403 a Stephany.

## AC-17 - Asistente enrutado

- Una pregunta sobre datos de la casa se responde con la ruta local; una general puede usar la ruta rápida.
- La ruta rápida nunca recibe montos, nombres de personas ni datos de la app.
- Una respuesta sobre precios o viajes termina con «Fuentes:» y de 2 a 4 enlaces https; si la búsqueda falla, aclara que son estimados.
- Una orden con efecto muestra botones Confirmar y Cancelar; nada cambia hasta confirmar.

## AC-18 - Entretenimiento, Spotify y Alexa

- Cada servicio multimedia muestra si está instalado, responde y está conectado; sin configurar, la pantalla dice qué falta.
- Buscar «Freya Skye Crushed» devuelve canciones y listas en la misma lista; las listas llevan la etiqueta «Playlist».
- «Poner» ofrece los aparatos propios, los de una cuenta compartida, la TV LG y la Echo.
- La sesión de Amazon y la de Spotify se guardan cifradas y no aparecen en ninguna respuesta.

## AC-19 - Puerta de seguridad de descargas

- Un torrent sin video, con un video de menos de 50 MB o con un programa o script se borra con sus archivos.
- Los archivos que no son video ni subtítulo quedan con prioridad 0 antes de reanudar la descarga.
- Una descarga completa solo se importa si el contenido real es video o subtítulo y Defender no encuentra amenazas.
- Si Defender no responde, la descarga queda «en revisión» y no se importa.
- Títulos como «Ready.Player.One.2018.mkv» o «Chicken.Run.2000.mkv» se aceptan.
- Con menos de 15 GB libres, la puerta no reanuda descargas y detiene las que estaban bajando.

## AC-20 - Avisos, vigilancia y respaldos

- Un perfil sin avisos activados no recibe ninguno; con avisos activos, solo de los temas elegidos y fuera del horario de silencio.
- La misma etiqueta de aviso no se envía dos veces dentro de su ventana.
- Un servicio que falla en dos revisiones seguidas genera un aviso «no responde» y, al volver, uno «volvió».
- Con menos de 30 GB libres llega el aviso de disco al administrador.
- Con una carpeta externa elegida, cada respaldo se copia cifrado, la copia no es legible sin `APP_SECRET` y `--descifrar` la recupera.

## AC-21 - Recordatorios y resumen de la mañana

- Un recordatorio «solo mío» no aparece para el otro perfil ni puede borrarlo.
- «Hecho» en un recordatorio atrasado calcula la siguiente fecha desde hoy; 31 de enero + 1 mes = último día de febrero.
- El resumen incluye solo las secciones elegidas, no dice montos salvo que se active y no menciona eventos privados de otro perfil.
- El resumen se dice una sola vez por día, a la hora elegida, en la Echo elegida, en partes de hasta 240 caracteres.

## AC-22 - Motor propio del asistente (HU-27)

- Las formas comunes de preguntar por gastos, pagos, agenda, compras, red o equipos se entienden sin modelo.
- Las cifras de la respuesta salen exactas de los datos; lo que no existe se dice sin inventar y se sugiere lo más cercano.
- Un seguimiento corto («¿y el mes pasado?») usa el tema anterior, y dos preguntas iguales seguidas no dan el mismo texto.
- Las preguntas abiertas pasan al modelo y quedan anotadas para enseñarlas.
- Cubre: `tests/asistente-motor.test.mjs`.

## AC-23 - Acciones desde el chat

- Lo seguro (equipos, música, crear un evento o un recordatorio) se hace directo y ofrece «Deshacer» al estado anterior.
- Mover o quitar un evento, y corregir o quitar un gasto, siempre pide confirmar.
- Una orden compuesta («enciende el aire y ponlo en frío») se divide y se ejecuta en orden; si una parte falla, dice qué sí hizo y qué no.
- «Apaga todo» apaga solo lo encendido; un recordatorio o una alarma llega una sola vez.
- Cubre: `tests/asistente-acciones.test.mjs`, `tests/asistente-musica-control.test.mjs`.

## AC-24 - Respaldo verificado y modo juego

- Si el modelo inventa cifras o usa apodos, se le pide corregir una vez; si vuelve a fallar, Casita responde con honestidad.
- Con la tarjeta gráfica ocupada por un juego, lo abierto va a la suscripción solo con totales y sin historial, y el modelo local se descarga.
- Si nadie responde dentro del plazo de respaldo, el usuario recupera el control.
- Cubre: `tests/asistente-respaldo.test.mjs`.

## AC-25 - Aprendizaje por perfil

- Lo que un perfil elige o corrige solo cambia sus propias respuestas.
- Solo se aprende una acción que se mantuvo 30 segundos; el «Deshacer» temprano queda registrado.
- El intérprete no recibe finanzas, red, identificadores ni turnos privados, y un 👎 olvida lo aprendido.
- Cubre: `tests/asistente-aprendizaje.test.mjs`, `tests/interprete.test.mjs`.

## AC-26 - Planes guiados e investigación de precios

- Un viaje se arma por pasos, por perfil; se retoma tras reiniciar y expira a los 30 minutos sin respuesta.
- La ficha que sale a buscar precios excluye texto libre, identificadores y dinero de la casa.
- Un resultado sin fuente o fuera de rango se descarta, pero las demás filas válidas se conservan.
- Cubre: `tests/asistente-guiada.test.mjs`, `tests/investigar.test.mjs`.

## AC-27 - Voz local

- El dictado se transcribe con Whisper local y las respuestas se leen con Dalia.
- Si Dalia no está, se avisa una vez y se usa la voz del aparato.
- Las rutas de voz validan permisos, origen, formato y tamaño, y tienen cuota por perfil.
- En modo juego no se precalienta la voz con la tarjeta gráfica.
- Cubre: `tests/voz.test.mjs`.

## AC-28 - Llegadas y equipos de la red

- El teléfono elegido cuenta como llegada solo si llevaba 20 minutos sin verse; al arrancar Casita no avisa.
- Cada perfil elige su propio teléfono y no puede elegir el del otro.
- La lista de equipos sale de la tabla ARP y de los nombres que cada equipo anuncia; los nombres puestos a mano mandan.
- Solo un equipo nuevo genera aviso; sin acceso a ARP se muestra lo guardado sin fallar.
- Cubre: `tests/llegadas.test.mjs`, `tests/red-equipos.test.mjs`, `tests/red-nombres.test.mjs`.

## AC-29 - Estado del servidor y reinicio

- CPU, tarjeta gráfica, temperaturas y memoria por programa se guardan cada 5 minutos con historial por rango.
- Un aviso de memoria requiere dos lecturas bajas seguidas y no se repite antes de tres horas.
- Reiniciar exige administrador y confirmación, y hace antes un respaldo verificado.
- Cubre: `tests/sistema.test.mjs`, `tests/optimizar.test.mjs`, `tests/reinicio.test.mjs`.

## Criterio de salida

Un cambio puede integrarse cuando `npm test` y `npm run build` terminan correctamente y el PR explica el impacto y las verificaciones realizadas.
