# Arquitectura

## Vista general

Mis Finanzas es una aplicación monolítica local con interfaz web. Svelte genera los archivos estáticos y un servidor HTTP de Node.js entrega la interfaz y la API. SQLite mantiene los datos en la computadora del usuario.

![Arquitectura final](../architecture-final.svg)

## Componentes

| Componente | Responsabilidad |
| --- | --- |
| Svelte + Vite | Interfaz, navegación y formularios. |
| API HTTP de Node.js | Autenticación, validación y operaciones del dominio. |
| SQLite | Gastos, categorías, presupuestos, listas, pagos y configuración. |
| IMAP Gmail | Lectura de correos candidatos; nunca modifica el buzón. |
| Reglas deterministas | Facturas DGI y proveedores conocidos. |
| Agente extractor Codex | Convierte formatos desconocidos en JSON estructurado. |
| Revisión humana | Confirma o descarta resultados de IA. |
| MCP local | Consultas financieras de solo lectura mediante `stdio`. |
| Motor propio del asistente (`server/asistente/`) | Entiende las frases cotidianas, calcula las respuestas con los datos, ejecuta acciones con confirmación o «Deshacer», arma planes guiados y aprende por perfil, sin modelo. |
| Asistente Ollama | Respaldo local, apagado por defecto: responde solo lo que el motor no entiende, y pasa por un verificador. |
| Voz local | Whisper transcribe el dictado y Dalia (SAPI de Windows) lee las respuestas; si Dalia falla, se usa la voz del aparato. |
| Estado del servidor y red | Muestras de CPU, tarjeta gráfica, memoria, internet y equipos de la red escuchando de forma pasiva; reinicio de la app con respaldo previo. |
| LG ThinQ Connect | API oficial para consultar y controlar equipos LG autorizados por el usuario. |
| webOS local | SSDP para descubrir televisores y WebSocket SSAP para volumen, apagado y lanzamiento de aplicaciones. |

## Flujo de un recibo

1. Gmail entrega un mensaje candidato por IMAP de solo lectura.
2. Las reglas conocidas intentan reconocerlo.
3. Si no hay coincidencia, Codex extrae campos con esquema estricto y sin herramientas.
4. La aplicación guarda un borrador y comprueba posibles duplicados.
5. El usuario confirma, corrige o descarta el resultado.
6. Solo la confirmación actualiza el resumen y, si corresponde, un pago recurrente.

## Decisiones

- **Aplicación local:** minimiza exposición de datos financieros y simplifica la ejecución académica.
- **SQLite:** elimina dependencias externas y permite respaldar un único archivo.
- **Reglas antes de IA:** reduce costo y aumenta exactitud en formatos conocidos.
- **Human-in-the-loop:** evita que una interpretación incorrecta altere el presupuesto.
- **MCP separado:** permite consultas de IA sin ampliar los privilegios del extractor de recibos.
- **Ollama explicativo:** el servidor arma un contexto mínimo y calculado; el modelo no recibe credenciales ni rutas de escritura.
- **Integración directa con LG:** elimina hardware y servicios intermediarios; el token se cifra localmente.
- **Motor propio antes que modelo:** lo cotidiano se responde al instante y sin tarjeta gráfica; el modelo queda para lo abierto y su respuesta se verifica.
- **Voz en la PC:** el audio no sale de la casa.
- **Red sin tráfico constante:** la llegada a casa y los equipos se detectan escuchando, sin pings ni consultas periódicas.
- **Confirmación humana:** los cambios sensibles se presentan antes de enviarse; el volumen se comporta como un control remoto inmediato.

## Despliegue

El despliegue es local en Windows. `npm run setup` instala dependencias, compila Svelte y crea la configuración. `iniciar.cmd` arranca el servidor en `127.0.0.1:4300`. No se requieren Docker, nube ni puertos públicos.
