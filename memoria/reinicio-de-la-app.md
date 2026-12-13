---
name: reinicio-de-la-app
description: Cómo reiniciar la app sin duplicar instancias
type: referencia
actualizado: 2026-12-12
---

La app es una ventana minimizada `cmd /k npm start` ("Mis Finanzas"). Para reiniciar: buscar ese proceso como ancestro del que escucha en 4300, cerrarlo con `taskkill /PID <id> /T /F` y abrir `start "Mis Finanzas" /min cmd /k npm start` desde la raíz. Comprobar que haya un solo proceso escuchando en 4300. `iniciar.cmd` además abre una pestaña: no usarlo para reinicios internos.

Relacionado: [[respaldo-antes-de-tocar-la-base]].
