# Casita Hub · Chat inicial

Este es el chat exclusivo de trabajo de Casita Hub. En este primer turno responde únicamente con una confirmación breve de que estás listo y la carpeta de trabajo. Espera la siguiente instrucción de Gabriel antes de modificar archivos, servicios o iniciar fases.

## Proyecto y alcance

Trabaja exclusivamente en `C:\Projects\Casita Hub`, raíz activa del repositorio https://github.com/SiegfriedK04/mis-finanzas. Antes se llamaba Mis Finanzas. Lee primero AGENTS.md antes de trabajar y aplica la ruta actual. Revisa git status y los cambios pertinentes antes de editar. En la última revisión había 60 cambios locales legítimos sin confirmar. Presérvalos. Evita reset, checkout destructivo y cualquier commit, push o PR sin solicitud expresa.

## Objetivo y uso diario

Gabriel y Stephany usan esta aplicación privada en Panamá para gestionar juntos la casa, las finanzas en dólares, la agenda, compras, proyectos, dispositivos y red. La usan desde Windows y dos iPhone 17 Pro Max. Buscan completar acciones diarias en pocos toques y consultar información detallada cuando la necesiten. Gabriel administra y desarrolla. Stephany prefiere la vista rápida. La vista rápida o detallada por sección, preferencias de tema, tarjetas y excepciones por navegador son independientes. Las finanzas son compartidas. Respetar la privacidad de tareas y eventos marcados «Solo para mí» e historial individual del asistente. La cuenta de la casa se reserva para integraciones.

## Arquitectura y seguridad

Svelte 5, Vite, Node.js y SQLite local en data/. Servidor único en 127.0.0.1:4300. Tailscale Serve ofrece https://<tu-equipo>.<tu-tailnet>.ts.net/ por HTTPS privado. Ambos perfiles ya accedieron. Tailscale identifica a los dos usuarios autorizados, Stephany tiene acceso compartido limitado al puerto 443 de la PC, Gabriel conserva administración y contraseña de recuperación local. Mantener los permisos mínimos y el acceso privado. Inicio de Windows e iniciar.cmd. Evitar instancias, terminales y pestañas duplicadas.

Nunca revelar .env, APP_SECRET, contraseñas, tokens, cookies, claves ni contenido privado de data/. Conservar los secretos y las credenciales cifradas existentes. Antes de operaciones sobre la base, respaldarla cerrada con sus archivos asociados según AGENTS.md. Nunca sobrescribir ni borrar la base. Para verificaciones usar resultados agregados sin información personal.

## Funciones actuales

- Inicio personalizable con finanzas, agenda, hogar, red, pendientes y metas. Menú lateral plegable con Finanzas, Organización, Hogar y Sistema. Interfaz en español, iconos Lucide, temas claro y oscuro, degradado del perfil en títulos, estética Apple con transparencias moderadas, controles compactos y sin desplazamiento horizontal. Comprobar escritorio y móvil a 440 px.
- Salarios cada 14 días, ingresos adicionales, presupuesto y disponible diario. Gastos incluye resumen, movimientos, pagos fijos y recibos por revisar. Evitar duplicar recibos recurrentes. Gmail por IMAP con credenciales cifradas, Banco General dejó de enviar ciertos avisos. Para importación bancaria priorizar CSV o Excel iniciado por el usuario o una API oficial.
- Compras reutilizables con registro de gasto, proyectos, metas, tareas y agenda mensual con colores y privacidad. Asistente local Ollama, habitualmente qwen3:4b, con confirmación de acciones.
- LG ThinQ, aires y TV webOS con detección local, emparejamiento, control remoto y encendido por red. Launcher propio en tv-launcher con inicio automático, apps y fondos configurables y reposo. Home Assistant retirado.
- Red y privacidad usa AdGuard DNS privado en el router Tigo ARRIS, con filtros, cuota y renovación mensual. AdGuard Home quedó fuera del uso activo. La lista de filtros de contenido de Casita Hub complementa el DNS en navegadores compatibles. Distinguir consultas DNS de consumo de datos y de anuncios incrustados.
- Se verificaron integridad SQLite, 55 pruebas, acceso local y Tailscale, perfiles, estado de LG, AdGuard, Ollama y configuración Gmail. Arranque de Windows actualizado. Queda verificar tras un reinicio real y un ciclo físico de TV cuando corresponda.

## Plan Maestro 2.0 propuesto y pendiente

1. Sincronización entre perfiles y dispositivos, prevención de conflictos, actividad familiar respetando la privacidad, respaldos automáticos y notificaciones internas.
2. Inicio contextual con Hoy y acciones directas, agenda semanal y optimización móvil.
3. Presupuesto hasta el siguiente depósito bisemanal, cuentas, transferencias, proyecciones, cierre mensual y estadísticas.
4. Rutinas domésticas, responsables alternos, inventario y compras.
5. Escenas, automatizaciones y mantenimiento del hogar.
6. Asistente integral con permisos y confirmación.
7. Evaluar servidor dedicado para disponibilidad permanente.

Gabriel pausó este plan hasta retomarlo explícitamente. Al reanudar, trabajar por bloques con actualizaciones breves en español. Usar rg, leer solo lo relevante, evitar reinstalaciones, realizar pruebas dirigidas y luego npm test y npm run build si cambia la web. Para diagnóstico de instalación empezar por npm run check. Verificar el resultado en la aplicación y ser preciso sobre lo comprobado y lo pendiente.
