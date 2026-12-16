---
titulo: Estado del servidor y de internet
estado: activo
actualizado: 2026-12-14
responsable: Codex
---

# Estado del servidor y de internet

- [x] Medir recursos y sensores cada 30 segundos mientras se consulta Servidor. Conservar dos horas en memoria.
- [x] Vigilar la red y la corriente cada minuto aunque la página esté cerrada. Guardar los eventos durante 90 días.
- [x] Mostrar Servidor e Internet en Estado solo para el administrador.
- [x] Graficar 24 horas de latencia y permitir mediciones manuales y automáticas cada 6 horas con hasta 25 MB de tráfico de prueba.
- [x] Probar los monitores y las rutas con datos simulados y SQLite en memoria.
- [x] Compilar la interfaz y validar la wiki.
- [ ] Actualizar la prueba de menú en `tests/inicio.test.mjs` para diez secciones y repetir la suite. La reserva original excluye ese archivo.

La duración del apagado de la app es aproximada. Se calcula desde la última señal guardada cada minuto. El cambio a batería se interpreta como corte de luz y también puede ocurrir al desenchufar la laptop.

Claude se encarga del respaldo con la app cerrada y del reinicio para crear la tabla de eventos. Después se pueden verificar los sensores disponibles en Windows.
- [x] Botón «Reiniciar Casita» en Estado › Servidor, con respaldo previo y aviso de cambios sin aplicar (Claude, 13-dic).
- [x] Historial de 30 días en la base (`sys_sample` y `net_sample`, una muestra cada 5 min aunque nadie mire), con `GET /api/sistema/historial` y `GET /api/red/historial?rango=24h|7d|30d` (Claude, 14-dic).
- [x] Gráficas en Servidor (2 h, 24 h, 7 y 30 días; procesador y memoria, temperatura, tarjeta gráfica, memoria de Casita, espacio libre, batería) y patrón por hora y día de la semana. En Internet: latencia 24 h/7/30 días, cortes por día, latencia por hora e historial de velocidad (Claude, 14-dic).
- [x] Red y privacidad muestra primero el estado y los equipos de la red, y después AdGuard (Claude, 14-dic).
- [x] «Medir ahora» hace la prueba completa (6 conexiones, ~20 s, hasta 600 MB); la automática cada 6 h sigue rápida (Claude, 14-dic).
- [ ] Reiniciar con el botón «Reiniciar Casita» para crear las tablas nuevas y empezar a guardar el historial.
