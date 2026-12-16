---
name: memoria-ram-de-la-laptop
description: La laptop tiene 16 GB soldados; qué se apagó el 14-dic para liberar RAM, la fuga de OCControl y cómo deshacerlo
type: proyecto
actualizado: 2026-12-14
---

La laptop servidor es una Alienware m17 R3 con **16 GB de RAM soldados**: no se puede ampliar. Todo lo que corre en ella compite con Casita, Ollama y los agentes.

**Fuga de Alienware Command Center:** `OCControl.Service.exe` (overclocking de AWCC, lo abre `AWCCService`) creció de 184 MB a 1,4 GB en ~35 min el 14-dic, a saltos cuando se abren muchos procesos. Muy probable causa de la caída de la madrugada del 14-dic. `AWCCService` quedó en Manual y detenido; los ventiladores los maneja la BIOS (CPU ~62 °C en reposo).

**Optimización del 14-dic** (`scripts/sistema/optimizar-memoria.ps1`, como administrador): servicios de Razer, Killer (Network, Analytics, Provider Data Helper), Google Play Games, Plex Update, Adobe Update y AWCC pasan a Manual; Edge, Razer, Microsoft Lists, panel de Intel, noticias de Inicio y panel de Killer ya no arrancan solos; se cierran Epic, Razer, la ventana de Ollama y la app de Codex. Resultado: de 11,6 GB (74 %) a 9,1 GB (58 %). El respaldo para deshacer queda en `%LOCALAPPDATA%\Casita\optimizar-memoria-*.json` (`-Deshacer <archivo>`).

**Ollama:** ya no se abre con Windows. Casita lo abre en segundo plano (`ollama serve`) la primera vez que el asistente lo necesita.

**Pendiente:** reiniciar la laptop estando en casa (libera la memoria de drivers que dejó Killer) y apagar el overlay de NVIDIA en la app de NVIDIA. Estado › Servidor › «Memoria por programa» muestra cada 5 min cuánto usa cada programa, para detectar otra fuga.

Relacionado: [[asistente-ollama-qwen3]], [[reinicio-de-la-app]].
