# Plan y estado del asistente local de Mis Finanzas

## Propósito

Este documento presenta los próximos pasos propuestos para ampliar **Mis Finanzas** sin perder sus principios actuales: ejecución local, privacidad, facilidad de uso y control del usuario.

La evolución combina mejoras funcionales tradicionales con un asistente de inteligencia artificial. La IA no sustituirá los cálculos financieros ni tomará decisiones autónomas; utilizará resultados verificables producidos por la aplicación y los explicará en lenguaje natural.

## Objetivos

1. Mejorar la consistencia visual y la facilidad de uso.
2. Ofrecer indicadores financieros más útiles y verificables.
3. Proteger la información mediante respaldos, validaciones y controles locales.
4. Incorporar un asistente financiero gratuito mediante Ollama.
5. Hacer más inteligentes y reutilizables las listas de compra.
6. Integrar el control doméstico mediante Home Assistant y los dispositivos existentes en Alexa.
7. Mantener trazabilidad académica mediante issues, ramas, pruebas y pull requests.

## Principios de implementación

- **Cálculos deterministas:** montos, porcentajes, proyecciones y fechas se calculan mediante código, no mediante el modelo de IA.
- **IA explicativa:** el modelo resume, compara y presenta recomendaciones utilizando los resultados calculados.
- **Solo lectura inicialmente:** el asistente consulta información, pero no crea, modifica ni elimina registros.
- **Confirmación obligatoria:** cualquier acción propuesta por la IA debe mostrarse al usuario antes de ejecutarse.
- **Privacidad por defecto:** los datos financieros permanecen en el equipo siempre que sea posible.
- **Funcionamiento independiente:** la aplicación debe continuar operativa aunque Ollama o Home Assistant no estén disponibles.
- **Implementación gradual:** cada etapa debe quedar probada y documentada antes de habilitar la siguiente.

## Arquitectura propuesta

```text
Usuario
   |
Interfaz de Mis Finanzas
   |
Servidor local
   |-- Motor de cálculos financieros
   |-- Base de datos SQLite
   |-- Herramientas MCP de solo lectura
   |-- Asistente Ollama local de solo lectura
   |-- Adaptador Home Assistant
          |-- Dispositivos locales
          |-- Alexa Devices
```

El servidor será responsable de seleccionar la información mínima necesaria, ejecutar los cálculos y validar la respuesta estructurada del modelo.

## Fase 1: consistencia visual y experiencia de uso

- Sustituir los diálogos nativos restantes del navegador por modales de la aplicación.
- Terminar de unificar la iconografía con Lucide.
- Revisar formularios, textos, alineaciones, estados vacíos y mensajes de error.
- Mostrar los errores cerca del campo correspondiente.
- Comprobar la navegación mediante teclado, el contraste y la presentación móvil.
- Incorporar una búsqueda global para gastos, listas, pagos, proyectos y tareas.

### Resultado esperado

Una interfaz consistente en la que las acciones principales tengan el mismo lenguaje visual y no dependan de cuadros externos del navegador.

## Fase 2: resumen financiero avanzado

Agregar indicadores calculados por la aplicación:

- Dinero disponible hasta el final del mes.
- Presupuesto diario recomendado.
- Proyección de gasto al cierre del mes.
- Comparación con el mes anterior.
- Categorías próximas a exceder su límite.
- Próximos pagos, tareas y vencimientos.
- Alertas al alcanzar el 75 %, 90 % y 100 % del presupuesto.

### Resultado esperado

El resumen permitirá comprender la situación actual y anticipar posibles desviaciones sin depender de la IA.

## Fase 3: respaldo, seguridad y mantenimiento

Incorporar en Ajustes:

- Descarga de un respaldo completo.
- Restauración con advertencia y confirmación.
- Fecha y estado del último respaldo.
- Verificación de integridad de la base de datos.
- Detección de posibles gastos duplicados.
- Bloqueo automático opcional después de un periodo de inactividad.
- Exportación de un diagnóstico técnico sin credenciales ni datos financieros sensibles.

### Resultado esperado

El usuario podrá recuperar su información y diagnosticar problemas sin manipular directamente los archivos internos.

## Fase 4: base del asistente local — implementada

Integrar **Ollama** como proveedor principal y gratuito. El asistente tendrá acceso únicamente a consultas controladas:

- Resumen mensual.
- Presupuestos y consumo por categoría.
- Gastos agregados y comparaciones históricas.
- Pagos próximos.
- Metas, proyectos y tareas.
- Historial de listas de compra.

La configuración debe incluir:

- Estado de disponibilidad de Ollama.
- Selección del modelo local.
- Tiempo máximo de respuesta.
- Validación de respuestas JSON.
- Registro local de consultas y errores técnicos.
- Mensaje claro cuando el modelo no esté disponible.

### Resultado esperado

Un asistente de solo lectura que funcione localmente y no pueda modificar información financiera.

## Fase 5: asistente financiero — implementada

El usuario podrá realizar preguntas como:

- ¿Por qué gasté más este mes?
- ¿Cuánto puedo gastar diariamente hasta fin de mes?
- ¿Qué categorías están cerca del límite?
- ¿Puedo completar mi meta antes de diciembre?
- ¿Qué compromisos tengo durante las próximas dos semanas?

La respuesta debe incluir:

1. Una conclusión breve.
2. Los datos o cálculos utilizados.
3. Hallazgos relevantes.
4. Recomendaciones opcionales.
5. Una advertencia cuando no exista información suficiente.

### Resultado esperado

La IA explicará información verificable de la aplicación sin inventar montos ni sustituir el criterio del usuario.

## Fase 6: listas de compra inteligentes

Ampliar las listas actuales con:

- Historial de compras por lista.
- Fecha de la última compra.
- Comparación del costo actual con compras anteriores.
- Frecuencia semanal, quincenal o mensual.
- Detección de artículos habituales ausentes.
- Identificación de aumentos de precio.
- Cantidad sugerida según el historial.
- Creación de una lista propuesta a partir de compras anteriores.

La IA podrá preparar una propuesta, pero el usuario deberá revisarla antes de guardarla.

### Ejemplo de flujo

```text
Usuario solicita una lista de PriceSmart
        |
La aplicación consulta compras anteriores
        |
El motor calcula frecuencia, cantidades y precios históricos
        |
Ollama explica la propuesta
        |
El usuario edita y confirma
```

## Fase 7: hogar y dispositivos — implementada

- Conexión con Home Assistant mediante token cifrado.
- Inventario filtrado de luces, interruptores, ventiladores, cortinas, sensores y reproductores.
- Acciones predefinidas con confirmación obligatoria.
- Envío de comandos de texto mediante la integración oficial Alexa Devices.
- Credenciales de Amazon y MFA gestionados exclusivamente en Home Assistant.

## Fase 8: metas y presupuestos avanzados

- Calcular el aporte mensual necesario para una meta.
- Mostrar si la meta está adelantada o atrasada.
- Estimar una nueva fecha según el ritmo actual.
- Simular el efecto de aportes adicionales.
- Copiar el presupuesto del mes anterior.
- Crear plantillas de presupuesto.
- Redistribuir dinero entre categorías.
- Explicar el impacto antes de guardar un cambio.

## Fase 9: acciones asistidas con confirmación

Después de validar la etapa de solo lectura, el asistente podrá preparar propuestas para:

- Crear una lista de compra.
- Crear una tarea.
- Ajustar una meta.
- Preparar un presupuesto.
- Registrar un recordatorio interno.

Toda acción deberá seguir este flujo:

```text
Solicitud -> análisis -> propuesta visible -> confirmación -> ejecución
```

No se permitirán compras, movimientos financieros, eliminación de datos ni modificaciones autónomas.

## Fase 10: pruebas y evidencia académica

- Pruebas unitarias para todos los cálculos financieros.
- Pruebas de integración con Ollama.
- Simulación controlada cuando el modelo no esté disponible.
- Pruebas de respuestas incompletas o JSON inválido.
- Verificación de que las herramientas iniciales sean de solo lectura.
- Pruebas de accesibilidad y diseño adaptable.
- Actualización de README, arquitectura, modelo de datos y criterios de aceptación.
- Registro de cada etapa en el AI Development Log.
- Issues, ramas y pull requests separados por funcionalidad.

## Estado de implementación

1. Completado: contrato estructurado y asistente Ollama de solo lectura.
2. Completado: interfaz, selección de modelo y detección de disponibilidad.
3. Completado: integración Home Assistant y puente Alexa con confirmación.
4. Completado: pruebas simuladas, ejecución con Ollama real y documentación.
5. Pendiente futuro: respaldo/restauración e indicadores avanzados adicionales.

## Fuera del alcance inicial

- WhatsApp o SMS.
- Correos automáticos.
- Sincronización completa con Google Calendar.
- Asignación de tareas entre varios usuarios.
- Acceso directo a cuentas bancarias.
- Compras automáticas.
- Entrenamiento de un modelo propio desde cero.
- Proveedores de IA en la nube y búsquedas externas.
- Acciones financieras ejecutadas sin confirmación.

## Aspectos que debe evaluar el colaborador

1. ¿El orden de las fases reduce adecuadamente los riesgos técnicos?
2. ¿Qué modelo local ofrece el mejor equilibrio para el equipo disponible?
3. ¿Las herramientas de solo lectura existentes cubren las preguntas propuestas?
4. ¿Qué datos adicionales necesita el historial de listas para comparar compras correctamente?
5. ¿El formato de respuesta estructurada permite mostrar evidencia suficiente?
6. ¿Qué límites de tiempo y recursos deben aplicarse a Ollama?
7. ¿La búsqueda externa debería limitarse a dominios seleccionados?
8. ¿Qué fases conviene convertir en historias de usuario independientes?
9. ¿Qué pruebas adicionales serían necesarias antes de permitir acciones confirmadas?

## Criterio general de finalización

Cada fase se considerará terminada cuando:

- Sus criterios de aceptación estén documentados.
- Las pruebas automáticas correspondientes estén aprobadas.
- No afecte el funcionamiento sin conexión de las funciones principales.
- La interfaz haya sido revisada en tema claro, oscuro y vista móvil.
- Los cambios estén vinculados a un issue y hayan sido integrados mediante pull request.
- La documentación refleje el comportamiento real de la aplicación.
