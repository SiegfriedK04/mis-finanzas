# Integración MCP

## Propósito

El servidor MCP permite que un cliente compatible consulte información resumida sin obtener permisos de escritura ni acceso a credenciales. Se ejecuta localmente por `stdio`; no abre puertos.

## Inicio

```powershell
npm run mcp
```

## Herramientas

| Herramienta | Resultado |
| --- | --- |
| `consultar_resumen_mensual` | Gasto, presupuesto, diferencia, categorías y tendencia. |
| `listar_recibos_pendientes` | Borradores que necesitan revisión humana. |
| `listar_pagos_proximos` | Pagos recurrentes dentro de un intervalo. |
| `consultar_proyectos` | Metas, ahorro, gastos vinculados, progreso y tareas. |
| `consultar_agenda_financiera` | Tareas, fechas límite y pagos dentro de un intervalo. |

## Límites de seguridad

- Transporte local `stdio`.
- Operaciones exclusivamente de lectura.
- No devuelve `APP_SECRET`, contraseñas, sesiones ni configuración de Gmail.
- No se conecta al agente extractor de recibos.
- No habilita shell, navegación ni acceso arbitrario a archivos.
