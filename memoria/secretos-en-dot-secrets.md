---
name: secretos-en-dot-secrets
description: Los secretos viven en .secrets, fuera de git, y nunca se muestran
type: decision
actualizado: 2026-12-12
---

`.secrets` (y `.secret`, `.secrets.*`) están en `.gitignore`. La app los carga al arrancar con `--env-file-if-exists=.secrets`. Gabriel los agrega con `npm run secreto`: la entrada es oculta y no queda en el historial. Los agentes nunca leen ni imprimen su contenido. Para verificar, solo "configurado sí/no". `.secrets.example` lista los nombres sin valores.

Relacionado: [[ruta-rapida-sin-datos]].
