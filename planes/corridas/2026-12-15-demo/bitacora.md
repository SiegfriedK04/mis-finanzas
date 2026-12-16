---
titulo: Bitácora · corrida 2026-12-15 · presentación
estado: activo
actualizado: 2026-12-15
responsable: Claude
---

# Bitácora · corrida 2026-12-15 · presentación

## Claude · coordinación
- 19:35 · Verifiqué la revisión de las 18:33 con el motor actual (`verificar-revision.mjs`). Fallan casi todas las frases, y además el viaje queda atrapado en «¿Desde qué día de febrero?». Lancé Codex (tandas 0 → A → B, en fila) y el agente web.

- 19:50 · Revisé la tanda 0: las 33 frases de la revisión ya responden bien. Lo que falta en la simulación (la cola de Crush y el volumen de la Echo) es por mi simulación; Codex lo comprobó con la suya. 686/686.
- 19:55 · Web: los respaldos, el resumen hablado y `/api/asistente/*` pasan al plazo de 90 s en `web/lib/api.svelte.js`.
- 20:05 · Revisé la tanda A (697/697).
  - `iniciar.cmd` pasa a saltos de línea CRLF, con `-WorkingDirectory` y `.\iniciar.cmd`.
  - `scripts/arrancar-oculto.vbs` ahora corre `.\iniciar.cmd supervisar`. Si Casita cae con error, vuelve a los 3 s; el botón «Reiniciar Casita» sale con 0 y el bucle lo respeta.
  - Probado con la app encendida: las dos rutas salen sin abrir otra instancia. Falta probar el arranque real en el reinicio coordinado.
- 20:15 · Revisé la tanda B y agregué en Internet el interruptor «Medición automática cada 6 h» (`/api/sistema/velocidad`). Pasaron 700/700 pruebas, 303/303 cotidianas y 10/10 abiertas, con build y wiki sin errores. Falta el reinicio con Gabriel y la prueba con los equipos reales.
- 20:40 · Modo juego: The First Descendant (`M1-WinGDK-Shipping.exe`, de la Store/Xbox) no estaba en la lista de juegos de `server/sistema.mjs`. Ahora se reconoce cualquier `*-Win64-Shipping.exe` o `*-WinGDK-Shipping.exe` de Unreal, menos los ayudantes de Epic. tests/sistema 7/7.

## Codex · tanda 0

- [x] 1–3. Ventilador por opciones de ThinQ, estado de webOS, HDMI, Spotify en TV, Alexa y Echo. La foto del asistente podía durar 60 segundos y el estado de la TV no contemplaba la señal de encendido. Ahora se consulta webOS y se estima encendida durante dos minutos sin alterar la lectura del lanzador.
- [x] 4–5. Búsqueda por álbum, cola y seguimiento de reproducción en el chat del perfil. Reintento de nombre y tarifa de visa mediante la investigación existente, con estimación local si no contesta en cinco segundos.
- [x] 6–9. Resumen hablado de todas las alertas, ayuda local y viajes con fechas flexibles. La ficha muestra fechas de referencia desde el primer día del mes antes de buscar.
- Estivi funciona por voz. Para mostrar el apodo en las respuestas, Gabriel puede poner Estivi primero en los apodos de la TV webOS en Hogar. Se reutiliza `equipos:alias`. El ajuste `tv:entrada:<id>` usa `HDMI_2` de forma predeterminada.
- El verificador original solo devuelve Golden y no ofrece lectura ni control de volumen. La simulación ampliada comprueba la cola de Crush y el volumen de la Echo. La etiqueta «pide confirmar» junto a `devices_undo` corresponde al botón Deshacer.
- Sin reinicio, puerto 4300, órdenes reales ni consultas a proveedores externos durante las pruebas. Queda la comprobación física tras el reinicio coordinado.

Pasaron 686/686 pruebas, 303/303 cotidianas y 6523/6523 escenarios. Corpus generado 17446/17456 (99,94 %), igual que antes. Cero acciones inventadas.

### Salida de verificar-revision.mjs

<pre>
» Casita, pon el ventilador de Ultron a 4
  [equipo_accion] Listo: puse el ventilador de Ultron en medio alto. · pide confirmar {"type":"devices_undo","done":true,"doneLabel":"Hecho","label":"Deshacer","summary":"puse el ventilador de Ultron en med · envió &#91;["ac1","fan","MID_HIGH"]]

» Casita quiero que pongas el ventilador de Ultron en cuatro
  [equipo_accion] Listo: puse el ventilador de Ultron en medio alto. · pide confirmar {"type":"devices_undo","done":true,"doneLabel":"Hecho","label":"Deshacer","summary":"puse el ventilador de Ultron en med · envió &#91;["ac1","fan","MID_HIGH"]]

» Casita, ajusta el ventilador de Ultron a cuatro
  [equipo_accion] Listo: puse el ventilador de Ultron en medio alto. · pide confirmar {"type":"devices_undo","done":true,"doneLabel":"Hecho","label":"Deshacer","summary":"puse el ventilador de Ultron en med · envió &#91;["ac1","fan","MID_HIGH"]]

» Casita, háblame del estado de Ultrón
  [equipo_estado] Ultron está encendido, puesto a 25 °C, en modo seco, con el ventilador en medio bajo y con 32.5 °C en el cuarto.

» ¿Cuáles son los modos de ventilador Dultron?
  [equipo_estado] Velocidades de Ultron disponibles en ThinQ. bajo, medio bajo, medio, medio alto, alto y automático.

» Casita, sabes que es Ultrón
  [equipo_estado] Ultron es tu aire acondicionado LG. Ahora está encendido.

» Casita, pon HDMI 2 en la TV
  [equipo_accion] Listo: puse HDMI 2 en LG webOS TV UA8000PSB. · envió &#91;["webos:tv","switch_input","HDMI_2"]]

» Casita, la TV ya está encendida, pon HDMI 2
  [equipo_accion] Listo: puse HDMI 2 en LG webOS TV UA8000PSB. · envió &#91;["webos:tv","switch_input","HDMI_2"]]

» Casita detectas a la TV
  [equipo_estado] Sí, está conectada. LG webOS TV UA8000PSB está encendida.

» Casita, ¿cuál es el estado de la TV?
  [equipo_estado] LG webOS TV UA8000PSB está encendida.

» Casita, ¿cuál es el estado de Alexa?
  [echo] Alexa está conectada. Echo Dot de Stephany.

» Casita, haz que Alexa diga buenos días
  [echo] Envié el anuncio a Echo Dot de Stephany. · envió &#91;["alexa","say","buenos días"]]

» Casita, abre Spotify en la TV
  [equipo_accion] Listo: abrí Spotify en LG webOS TV UA8000PSB. · envió &#91;["webos:tv","launch","spotify"]]

» Casita, abre HDMI en la TV
  [equipo_accion] Listo: puse HDMI 2 en LG webOS TV UA8000PSB. · envió &#91;["webos:tv","switch_input","HDMI_2"]]

» Casita reproduce Golden de K-Pop Demon Hunters y luego reproduce Crush de Freya Sky
  [musica_poner] Listo: suena «Golden» de HUNTR/X en la Echo Dot de Stephany. No encontré «Crush» en Spotify. · envió &#91;["spotify","play","u:golden"]]

» Casita, Echo Dot de Stephany está sonando
  [musica_estado] Suena «Golden» de HUNTR/X en Spotify · Echo Dot de Stephany.

» Casita, estoy escuchando alguna canción
  [musica_estado] Suena «Golden» de HUNTR/X en Spotify · Echo Dot de Stephany.

» Casita, ¿qué tengo en Spotify?
  [musica_estado] Suena «Golden» de HUNTR/X en Spotify · Echo Dot de Stephany.

» Casita, reproduce una canción
  [musica_poner] ¿Qué canción o artista quieres escuchar?

» Casita, baja el volumen de Echo Dot de Stephany
  [musica_control] No pude leer el volumen de la Echo. Revisa que esté activa en Alexa.

» Casita, detectas a Echo Dot de Stephany
  [echo] Sí, detecto Echo Dot de Stephany. Suena «Golden» de HUNTR/X en Spotify · Echo Dot de Stephany.

» Casita, luego de esta canción, pon Crush de Freya Sky
  [musica_poner] No encontré «crush» de freya sky para la cola.

» Casita, dame un reporte de Casita.
  [reporte_casa] ## Para revisar - Jarvis desconectado. ## Finanzas - Este mes van $0 gastados. ## Equipos - Ultron está encendido en modo seco a 25 °C y Jarvis desconectado.

» Casita, háblame sobre la aplicación
  [ayuda] Soy Casita, tu asistente de casa. Hogar · Controlo equipos y música. Organización · Llevo la agenda, las compras y los proyectos. Finanzas · Resumo gastos y pagos.

» Casita, ¿por qué no me entiendes?
  [ayuda] Prueba con una sola acción y el nombre del equipo, por ejemplo «enciende Ultron».

» En hún er hún er hún.
  [ruido] No te escuché bien, ¿me lo repites?

» Si quisiera hacer un viaje a Nueva York, ayúdame a hacer un plan.
  [viaje] ¿Qué fechas? Por ejemplo, del 18 al 21 de diciembre.

» Serían tres días para febrero de 2027.
  [viaje] ¿Cuántas personas viajan?

» Somos dos
  [viaje] ¿Qué presupuesto total tienes en dólares?

» Un hotel no tan caro
  [viaje] Anoté un hotel económico. Podemos seguir con presupuesto cuando quieras. Para 2 personas, 3 días en Nueva York en febrero, calculo unos $2,206. Vuelo $960, Hospedaje $330, Comida $360, Transporte $36, Atracciones $150, V

» No tenemos visa, ¿cuánto costaría eso en Panamá?
  [viaje] La visa de turista de EE. UU. para panameños cuesta aproximadamente $185 por persona. ¿Qué presupuesto total tienes en dólares? Para 2 personas, 3 días en Nueva York en febrero, calculo unos $2,206. Vuelo $960, Hospedaje

» Estoy muy bien, gracias.
  [charla] ¡Me alegra, Gabriel! ¿En qué te ayudo?

» Estima un presupuesto de una semana en Bogotá para dos personas
  [viaje] ¿Qué fechas? Por ejemplo, del 18 al 21 de diciembre.
</pre>

## Codex · tanda A

- Completadas A1–A7 y A10. Los rechazos de equipos llegan como 502. LG reutiliza la lista 10 minutos y la foto en Inicio, pausa la nube ante 1314/1306 y permite órdenes durante las pausas. El sondeo usa la comprobación de sesión que la web hace cada minuto con la pestaña visible.
- webOS reabre el socket una vez y envía ping cada 25 segundos con la TV encendida. Spotify reintenta, recupera la canción y el aparato. Alexa distingue red de sesión y reintenta al arrancar. Se redujeron los avisos generales y se agregó registro de caídas y reinicio tras 3 segundos desde iniciar.cmd.
- Se actualizaron dos pruebas con los tiempos antiguos y se corrigió una petición de Inicio que quedaba abierta sin LG configurado. Pasaron 697/697 pruebas, 303/303 cotidianas, 10/10 abiertas y las 33 frases de revisión se ejecutaron sin error. Cobertura 6523/6523 y corpus generado 17446/17456, igual que la tanda 0, sin acciones inventadas.
- Pendiente para la prueba física coordinada por Claude y Gabriel. Verificar los dispositivos reales y el reinicio oculto en Windows. No se reinició la app ni se usó el puerto 4300. El arranque directo por VBS conserva el Vigilante.

## Codex · tanda B

Completadas M1–M3, M5–M8, M10–M12 y L1–L6. La TV reintenta sin forzar emparejamiento, abre Spotify sin íconos y acepta el cierre tras enviar el apagado. Se limitaron las esperas de música, red, Alexa, avisos e IA. Al iniciar se prepara una foto de equipos con los perfiles ThinQ y se sintetiza una frase sin reproducirla con Dalia. El modo juego filtra por ejecutables conocidos. Se ajustaron Siri, la transferencia y el registro de Spotify, los errores 500 en JSON y los errores de Codex al leer recibos.

Para la web, el administrador consulta con `GET /api/sistema/velocidad` y cambia con `POST /api/sistema/velocidad` enviando `{"activa":false}` o `{"activa":true}`. Ambas rutas devuelven `{activa}`. Por defecto está activa. La medición automática espera una hora desde el último uso de la app visible, una escritura autenticada o un dictado. La medición manual sigue en `POST /api/red/velocidad`.

Pasaron 700/700 pruebas, 303/303 cotidianas, 199/199 de las revisiones y 10/10 abiertas al respaldo. El verificador recorrió 33 frases simuladas. Wiki sin errores ni avisos. Queda comprobar equipos y voces reales en el reinicio coordinado. No se reinició la app ni se usó el puerto 4300.

## Claude · web

Hecho (todas las casillas de tanda 0, A y B; ninguna quedó pendiente):
- 0.10: la carátula de la canción (`ChatMensaje`, chat flotante e historial; en el orbe ya existía) abre `PantallaCancion`; solo una Echo sin datos de Spotify sigue llevando a su panel. Objetivo táctil de 64 px con `touch-action: manipulation`.
- 0.11: el recuadro del orbe ya no es un cuadro oscuro: fondo transparente, sin borde, resplandor azul solo detrás del orbe. En modo claro los tonos se heredan de la app (texto oscuro).
- A8 pestañas de Estado; A9 `/api/people` con reintento y «Reintentar»; A10 agenda de hoy a hoy+7 (Panamá); A11 tiempo máximo en `api()` (15 s; 45 s para Spotify, Alexa, equipos, medios; 90 s para asistente, voz, Gmail, banco, recibos, sistema) con el mensaje «La acción tardó demasiado; revisa el equipo», y los botones de música se liberan sin esperar la relectura; A12 `ok:false` como error en Resumen, Dispositivos y Alexa; contrato 4: aviso pequeño con `stale`.
- B: #5 «Leyendo recibo…», #6 teclado con `flushSync` + foco en el mismo toque, #7 `onDestroy` descarta la grabación, #8 Alexa no borra el texto si falla y bloquea botones (también en Equipos), #9 modo noche con estado de carga (Resumen y Hogar), #10 sin `{#key}` por acciones en el aire, #11 compras optimista y total pagado estable, #12 «Reintentar» en Mes, #13 Proyectos con try/catch, #14 la pregunta vuelve al cuadro si falla, #15 PonerEn con candado, #16 botones de 44 px, #17 historial con clave, M11 mensajes de 1–2 letras sin sentido se ignoran (sí, no y ok pasan).

Probado: `npm run build` sin avisos nuevos. `npm test`: 678 de 682; las 4 fallas son del servidor (ai-router y thinq), en curso por Codex. `npm run wiki:lint`: 5 errores de estructura de la corrida (faltan `TABLERO.md` e `items-*.md` en la carpeta de la corrida), no de contenido web.
Falta: probar en el iPhone real (teclado, carátula, resplandor del orbe en claro y oscuro a 390 px) y reiniciar la app para ver el build nuevo.

