---
name: privacidad-por-perfil
description: Lo marcado Solo para mí y el historial del asistente son de cada perfil
type: decision
actualizado: 2026-12-12
---

Las tareas y eventos con `private_for` solo los ve su dueño: el filtro lo aplica la base con `hub_profile()` dentro de `store.asProfile`. El historial del asistente (`ai_message`) y la caché de resúmenes (`ai_insight`) también son por perfil. Cualquier contexto nuevo para la IA debe calcularse dentro de `store.asProfile(perfil, …)`.

Relacionado: [[finanzas-compartidas]], [[ruta-rapida-sin-datos]].
