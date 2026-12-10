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
| Asistente Ollama | Explica indicadores calculados mediante un modelo local, sin herramientas ni internet. |
| Home Assistant | Puente local para consultar y controlar entidades domésticas. |
| Alexa Devices | Permite enviar comandos de texto a equipos Alexa desde Home Assistant. |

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
- **Home Assistant como puente:** evita acoplar la aplicación a la cuenta de Amazon y conserva MFA y credenciales fuera del sistema.
- **Confirmación humana:** toda acción física, incluido un comando Alexa, se presenta antes de enviarse.

## Despliegue

El despliegue es local en Windows. `npm run setup` instala dependencias, compila Svelte y crea la configuración. `iniciar.cmd` arranca el servidor en `127.0.0.1:4300`. No se requieren Docker, nube ni puertos públicos.
