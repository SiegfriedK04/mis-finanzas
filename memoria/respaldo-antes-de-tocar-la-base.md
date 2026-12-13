---
name: respaldo-antes-de-tocar-la-base
description: Respaldar la base con la app cerrada antes de tocar datos
type: decision
actualizado: 2026-12-12
---

Antes de un cambio de esquema o de datos: cerrar la app, copiar `data/finanzas.db` junto con `-wal` y `-shm` a `data/finanzas-respaldo-AAAAMMDD-HHMMSS-motivo.db*`, y volver a abrirla. Nunca borrar ni reemplazar la base. Para verificar, usar solo conteos e integridad (`PRAGMA quick_check`), nunca contenido.

Relacionado: [[reinicio-de-la-app]].
