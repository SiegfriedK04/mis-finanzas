---
titulo: Bitácora · corrida 2026-12-15 tiempo de la voz
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Bitácora

- 2026-12-15 · Claude · Abierta tras el 504 de voz que reportó Gabriel. Medido: GPU 2,0 s; CPU 23,1 s.
- 2026-12-15 · Codex · voz · Añadí el registro sin contenido, 15 s en frío, CPU según el tiempo disponible y dos mensajes 503. La preparación comparte la carga de Whisper, respeta el modo juego y admite 10 solicitudes por minuto por perfil. Pasaron 9 pruebas de voz con procesos falsos, 637 en total y el evaluador (89/89 y 9/9). Queda comprobar la integración tras el reinicio del coordinador, sin prueba de audio real en esta corrida.
- 2026-12-15 · Claude · Web: precalentado al empezar a grabar (POST /api/voz/preparar) y «Reintentar» en el aviso cuando falla la red o la PC (5xx). Revisado el servidor de Codex: 637/637, build OK.
