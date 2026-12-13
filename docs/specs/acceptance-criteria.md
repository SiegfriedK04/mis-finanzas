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

## Criterio de salida

Un cambio puede integrarse cuando `npm test` y `npm run build` terminan correctamente y el PR explica el impacto y las verificaciones realizadas.
