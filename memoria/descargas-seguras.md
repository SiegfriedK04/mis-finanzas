---
name: descargas-seguras
description: Exclusiones de qBittorrent y guardián de Casita Hub
type: proyecto
actualizado: 2026-12-12
---

Con qBittorrent abierto y conectado, ejecutar `npm run entretenimiento -- --proteger-descargas`. Conserva filtros propios, activa las exclusiones, mantiene el inicio detenido y desactiva los programas automáticos al agregar y terminar. Verifica las preferencias por la API local.

`server/media-policy.mjs` solo filtra extensiones finales para evitar falsos positivos como Ready.Player.One. La puerta rechaza el torrent entero si incluye un programa, script o acceso directo. Para series y películas se mantienen la lista de medios permitidos, la validación de cabeceras, Defender y la cuarentena. No iniciar manualmente descargas sin revisar.

Administrador muestra las protecciones, las últimas 20 revisiones y la cuarentena. «Revisar ahora» solicita una revisión al guardián. La lectura del panel no modifica las preferencias.

Desde la sesión de Gabriel, en PowerShell como administrador, con qBittorrent y Sonarr activos, ejecutar `npm run entretenimiento:sin-ejecucion`. Luego ejecutar `npm run entretenimiento:usuario-limitado` y confirmar cada paso. El cliente queda sin ventana en `http://127.0.0.1:8080`. Repetir el primer comando para verificar los permisos de la nueva cuenta. El segundo script presupone que Descargas está en `C:\Casita\Descargas`.

Para deshacer la migración usar `npm run entretenimiento:usuario-limitado -- -Deshacer`. Se conservan el perfil copiado y el respaldo fechado en la carpeta local de Gabriel. No se sincronizan los cambios posteriores con el perfil original. La denegación de ejecución es independiente.

Relacionado con [[acceso-tailscale]].
