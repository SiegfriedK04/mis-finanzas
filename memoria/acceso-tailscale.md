---
name: acceso-tailscale
description: Acceso privado por Tailscale Serve, sin puertos abiertos
type: decision
actualizado: 2026-12-12
---

La app escucha solo en `127.0.0.1:4300`. Tailscale Serve la publica por HTTPS privado e identifica a los dos usuarios autorizados. Stephany tiene acceso compartido limitado al puerto 443 de la PC. No se abren puertos en el router ni otros túneles. El acceso sin Tailscale solo es local, con contraseña.

Relacionado: [[usuarios-de-la-casa]], [[cuenta-de-la-casa]].
