---
titulo: Asistente IA de Casita Hub
estado: activo
actualizado: 2026-12-12
responsable: Claude (coordina), Codex (módulos)
---

# Asistente IA de Casita Hub

Un asistente tipo mayordomo, disponible desde cualquier pantalla. Responde rápido y preciso, enruta con privacidad y muestra cuántas llamadas hace cada módulo.

Decisiones: [[ruta-rapida-sin-datos]], [[privacidad-por-perfil]], [[solo-espanol]], [[secretos-en-dot-secrets]].

## Bloque 1 · Base
- [x] Enrutador con reglas fijas: local, suscripción (Claude o Codex) y rápido sin datos de la app (`server/ai-router.mjs`)
- [x] Memoria por perfil que sobrevive a una interrupción (`ai_message`)
- [x] Registro de llamadas sin contenido (`ai_call`) y `/api/ai/usage`
- [x] Configuración inicial del nombre preferido

## Bloque 2 · Chat flotante
- [x] Botón en todas las pantallas, con la misma conversación que la página Asistente
- [x] Modos Auto, Rápido y Profundo, botón Detener y etiqueta de ruta en cada respuesta
- [ ] Revisión visual en escritorio y a 440 px con una sesión real

## Bloque 3 · Proveedores
- [x] Groq y OpenRouter con keys cifradas o en `.secrets` (`server/ai-providers.mjs`, hecho por Codex). Cerebras se quitó el 2026-12-13.
- [x] Claude Code CLI sin herramientas, en carpeta vacía (probado de verdad)
- [ ] Codex CLI como proveedor del chat: detectar la CLI de la app y pasar el modelo
- [ ] Probar la ruta rápida real cuando haya una key

## Bloque 4 · Resúmenes y "Analizar con IA"
- [x] Contexto y caché por módulo, diario y semanal (`server/ai-insights.mjs`, hecho por Codex)
- [x] `POST /api/ai/insights` y botón "Analizar con IA" en el encabezado
- [ ] Mostrar el resumen de hoy en el Inicio

## Bloque 5 · Reportes
- [x] Pantalla Uso de IA, con reporte para copiar (hecha por Codex)
- [x] Keys en Ajustes (hecho por Codex)
- [x] Tab Equipo AI → ver [equipo-ai.md](equipo-ai.md)

## Bloque 6 · Registrar gastos hablando
- [x] Varios gastos por mensaje, guardado directo a nombre de quien habla, con Deshacer (`server/ai-gastos.mjs`)
- [x] Micrófono en el chat flotante y en la página Asistente (`web/lib/voz.js`)
- [ ] Probar en los iPhone (app instalada) y a 440 px
- [x] Atajo de Siri "Anota un gasto" con llave por dispositivo (servidor y Ajustes; falta probar en iPhone, guía en `docs/atajos-iphone.md`)

## Bloque 7 · Captura automática de pagos
Decisión: en iPhone ninguna app puede leer las notificaciones de la app de Banco General. Ver [[importacion-bancaria]].
- [x] Pagos fijos con "cobro automático": se registran solos en su fecha (suscripciones)
- [ ] Compras en línea por los recibos que envían los comercios a Gmail (reenvío desde el correo de Stephany)
- [x] Automatización "Transacción" de Wallet → gasto (servidor listo; falta crear el atajo en los iPhone)
- [ ] Cuadre mensual con el estado de cuenta de BG: módulo listo (`server/bank-import.mjs`), falta pantalla y probar con un archivo real
- [ ] Avisos por correo de BG (pagos y transferencias desde Banca en Línea): regla exacta cuando llegue un correo de muestra; el pago a la tarjeta no es gasto
