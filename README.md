# Mis Finanzas

[![Pruebas y compilación](https://github.com/SiegfriedK04/mis-finanzas/actions/workflows/ci.yml/badge.svg)](https://github.com/SiegfriedK04/mis-finanzas/actions/workflows/ci.yml)

Ingresos, presupuesto, gastos, pagos fijos, listas de compra y proyectos familiares, en español y en dólares (Panamá). Los recibos que te llegan a
Gmail se convierten solos en gastos para revisar; lo demás lo anotas a mano en segundos.

## Qué hace

- **Resumen familiar**: separa ingresos esperados y recibidos, gastos presupuestados y reales, saldo actual y saldo
  proyectado. Permite alternar entre Gabriel, Stephany y la vista consolidada Familia.
- **Ingresos**: registra varias fuentes por persona y frecuencia, además de bonos, reembolsos u otros ingresos
  puntuales. La aplicación conserva por separado lo esperado y lo que realmente entró.
- **Gastos**: anótalos a mano (monto, dónde, categoría, persona, cómo pagaste), con una **foto del recibo**, o deja que lleguen
  de **Gmail**. Lo que llega solo queda **Por revisar** hasta que lo confirmas: nada cuenta dos veces ni mal. Se puede
  buscar, filtrar y **exportar a CSV** (Excel).
- **Presupuesto**: límites por categoría para Familia, Gabriel o Stephany, generales o distintos para un mes específico.
- **Listas de compra**: crea listas con nombre, cantidad, precio, nota y enlace opcional por artículo. Puedes duplicar
  una compra anterior o marcarla como recurrente para reutilizarla cada mes; "Pagué esto" la convierte en un gasto.
- **Pagos fijos**: facturas y suscripciones diarias, semanales, quincenales, mensuales o personalizadas. Se asignan a
  una persona, pueden pausarse y afectan la proyección antes de pagarse. "Pagado" crea el gasto y mueve la fecha.
- **Proyectos y metas**: define una meta económica, responsable y reserva mensual; registra aportes, organiza tareas y
  compara el ahorro con los gastos vinculados. La reserva reduce el disponible proyectado.
- **Agenda financiera**: calendario mensual con tareas, fechas límite de proyectos, pagos fijos y eventos personales.
  Selecciona cualquier día para agregar un evento o modificar el nombre, la nota y la fecha de un elemento existente.
- **Asistente financiero local**: responde preguntas sobre presupuesto, gastos, metas y compromisos con **Ollama**.
  Los cálculos los realiza la aplicación; el modelo solo los explica, sin internet y sin permisos de escritura.
- **Hogar y dispositivos**: muestra y controla luces, interruptores, ventiladores, cortinas y otros equipos de
  **Home Assistant**. Si los dispositivos ya están en Alexa, la integración oficial **Alexa Devices** permite enviar
  comandos de texto sin guardar la contraseña de Amazon en Mis Finanzas.
- **Apariencia personalizable**: tema claro predeterminado u oscuro, cuatro paletas rápidas y colores propios mediante
  selector visual o código hexadecimal. La navegación utiliza iconos Lucide consistentes y la elección visual se
  conserva solamente en el navegador local.

### Cómo lee los recibos de Gmail

Solo **lee** (nunca borra, mueve ni marca correos). Cada 30 minutos busca los correos de la categoría **Compras** de
Gmail y los que por el asunto parecen un recibo, una factura o un comprobante. Luego, en este orden:

1. **Factura electrónica de la DGI** (el XML que adjuntan los comercios de Panamá): exacta, sin IA. Resta las notas de
   crédito.
2. **Formatos conocidos** (Google Play, Stripe, Microsoft, FastSpring, Cloudflare): exactos, sin IA.
3. **Todo lo demás** (el PDF adjunto o el texto del correo): lo lee una IA. La IA corre **sin herramientas**: solo
   puede contestar el monto, el comercio, la fecha y las líneas.

Los exactos pueden confirmarse solos (Ajustes); los que lee la IA siempre esperan tu OK.

## Instalación paso a paso (Windows)

Mis Finanzas corre en tu propia PC: tus datos y tu contraseña de Gmail nunca salen de ella. Se abre en el navegador de
esa PC, en <http://127.0.0.1:4300>. Codex (tu cuenta de ChatGPT) lee los recibos raros.

¿Te trabas en algún paso? Cuando ya tengas Codex (paso 5), abre una terminal en la carpeta de la app, escribe `codex` y
pídele: *"Ayúdame a terminar de instalar Mis Finanzas"*. Las instrucciones para Codex están en `AGENTS.md`.

### Lo que necesitas

- Windows 10 u 11.
- Ollama con el modelo `qwen3:4b` para usar el asistente financiero. El resto de la aplicación funciona sin él.
- Una cuenta de ChatGPT con un plan que incluya Codex (para que la IA lea los recibos). Sin ella también funciona: los
  recibos raros llegan como borrador y los completas tú.
- Tu Gmail con la verificación en 2 pasos activada (para crear la contraseña de aplicación).

### 1. Instala Node.js

Descarga la versión **LTS** de <https://nodejs.org> e instálala con las opciones que trae. Para revisar, abre
**PowerShell** (botón Inicio, escribe "PowerShell") y escribe `node --version`: tiene que decir v22.13 o más nuevo.

### 2. Instala Git

Descarga Git de <https://git-scm.com/download/win> e instálalo con las opciones que trae. Cierra PowerShell y ábrelo
de nuevo para que lo encuentre.

### 3. Descarga la app

En PowerShell:

```
cd $HOME
git clone https://github.com/SiegfriedK04/mis-finanzas.git
cd mis-finanzas
```

El repositorio es privado, por lo que Git puede abrir el navegador para iniciar sesión en GitHub la primera vez.

### 4. Instala y prepara la app

```
npm run setup
```

Instala lo que la app necesita, compila la página y crea tu archivo `.env` con una clave al azar (`APP_SECRET`).

Si PowerShell dice *"la ejecución de scripts está deshabilitada"*, escribe esto una vez y repite el paso:
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (contesta **S**).

### 5. Instala Ollama

Descarga Ollama desde <https://ollama.com/download/windows>. Después abre PowerShell y descarga el modelo local:

```
ollama pull qwen3:4b
```

La sección **Asistente** comprueba automáticamente si Ollama y el modelo están disponibles. Ningún dato financiero se
envía a un proveedor externo.

### 6. Instala Codex y entra con tu cuenta de ChatGPT

```
npm i -g @openai/codex
codex login
```

Se abre el navegador: entra con tu cuenta de ChatGPT. ¿No quieres IA? Salta este paso y en `.env` cambia
`AI_PROVIDER=codex` por `AI_PROVIDER=none`.

### 7. Arráncala y crea tu usuario

Doble clic en **`iniciar.cmd`** (en la carpeta `mis-finanzas`). Arranca la app en una ventana minimizada llamada
"Mis Finanzas" y abre <http://127.0.0.1:4300>. La primera vez te pide crear tu usuario y contraseña.

Esa ventana minimizada **es** la app: si la cierras, la página deja de abrir. Para volver a abrirla, doble clic en
`iniciar.cmd` otra vez.

### 8. Conecta tu Gmail

1. Ve a <https://myaccount.google.com/apppasswords> y crea una contraseña de aplicación llamada "Mis Finanzas".
   Google te da 16 letras.
2. En la app, **Ajustes › Gmail**: tu correo y esas 16 letras, y **Conectar**.
3. Toca **Revisar ahora**. Lo que encuentre queda en **Gastos › Por revisar**.

Tu contraseña normal de Google nunca se usa. Para cortarle el acceso, borra esa contraseña de aplicación en Google.

### 9. Conecta Home Assistant y Alexa (opcional)

La aplicación no solicita ni guarda las credenciales de Amazon. Para reutilizar los dispositivos que Alexa ya controla:

1. Instala o abre [Home Assistant](https://www.home-assistant.io/installation/).
2. En Home Assistant agrega la integración oficial
   [Alexa Devices](https://www.home-assistant.io/integrations/alexa_devices/) y completa allí el acceso con MFA.
3. En el perfil de Home Assistant crea un **token de acceso de larga duración**.
4. En Mis Finanzas abre **Hogar y dispositivos › Conectar**, indica la dirección local y pega el token.
5. Selecciona el dispositivo Echo que recibirá los comandos. Cada acción requiere confirmación antes de enviarse.

El token queda cifrado con `APP_SECRET` y nunca vuelve al navegador. La aplicación únicamente acepta Home Assistant en
la red local o dentro de una red privada de Tailscale.

#### Acceso privado con Tailscale

Si Mis Finanzas y Home Assistant están en la misma red de la casa, no necesitas Tailscale: usa
`http://homeassistant.local:8123` y no abras ningún puerto en el router. Para acceder a Home Assistant cuando estés
fuera de casa:

1. Agrega Home Assistant y tus dispositivos autorizados a la misma red privada de Tailscale.
2. Activa **Tailscale Serve**, no **Funnel**, y copia su dirección `https://…ts.net`.
3. Usa esa URL en **Hogar y dispositivos › Conectar**.

Tailscale Serve restringe la dirección a los miembros autorizados de la red privada. Funnel y el reenvío de puertos
quedan fuera del diseño porque publicarían el servicio en Internet. Mis Finanzas continúa escuchando únicamente en
`127.0.0.1`; ni la interfaz ni la base de datos se exponen a la red local o pública.

### 10. Que arranque sola con Windows

```
npm run autostart
```

Desde ahora arranca sola (minimizada) cada vez que entras a Windows. Para quitarlo: `npm run autostart:off`.

### 11. Revisa que todo esté bien

```
npm run check
```

Revisa cada paso y te dice cómo arreglar lo que falte. Tiene que terminar en *"Todo lo necesario está listo"*.

### Bueno saber

- Revisa Gmail cada 30 minutos **solo mientras la PC está prendida**. Si estuvo apagada más de una semana, toca
  **Ajustes › Gmail › Buscar los últimos 90 días**.
- Solo se abre desde esta PC (a propósito). No abras puertos en tu router para ella.
- Actualizar a una versión nueva: en la carpeta, `git pull` y `npm run setup`; después cierra la ventana
  "Mis Finanzas" y abre `iniciar.cmd`.

## MCP local de solo lectura

El proyecto incluye un servidor MCP por `stdio` para consultar el resumen mensual, recibos pendientes, pagos próximos,
proyectos y agenda financiera
sin permitir escrituras ni exponer credenciales:

```
npm run mcp
```

El agente que interpreta recibos permanece separado y continúa sin herramientas. Consulta la
[especificación MCP](docs/specs/mcp.md) para conocer los límites de seguridad.

## Documentación del proyecto

- [Outcome](docs/specs/outcome.md)
- [Arquitectura](docs/specs/architecture.md) y [diagrama editable](docs/architecture-final.drawio)
- [Reglas de negocio](docs/specs/business-rules.md)
- [API](docs/specs/api.md)
- [Criterios de aceptación](docs/specs/acceptance-criteria.md)
- [Modelo de datos](docs/data-model.md)
- [Backlog funcional](docs/backlog.md)
- [Conceptos del semestre aplicados](docs/course-concepts.md)
- [Plan y evidencia de pruebas](docs/test-plan.md)
- [Matriz final de cumplimiento](docs/compliance.md)
- [Roles de agentes](docs/agents.md)
- [AI Development Log](docs/ai-development-log.md)
- [Historial de cambios](CHANGELOG.md)

### Si algo no funciona

| Qué pasa | Qué hacer |
| --- | --- |
| La página no abre | Doble clic en `iniciar.cmd`. Si sigue igual, abre la ventana "Mis Finanzas" y lee el error. |
| "Codex necesita iniciar sesión" | En PowerShell: `codex login` |
| "Codex llegó al límite de tu plan" | Espera: la app vuelve a intentar sola más tarde. |
| "Ollama no está disponible" | Abre Ollama y ejecuta `ollama pull qwen3:4b`. Después toca **Comprobar** en Asistente. |
| Home Assistant no conecta | Comprueba su dirección, que la PC esté en la misma red y que el token siga vigente. |
| "Falta APP_SECRET para leer la contraseña guardada" | Cambió o se borró tu `.env`. Pon la `APP_SECRET` de tu respaldo, o vuelve a conectar Gmail en Ajustes. |
| "EADDRINUSE" en la ventana | Ya hay una copia corriendo: cierra las ventanas "Mis Finanzas" y abre `iniciar.cmd` una vez. |
| Cualquier otra cosa | `npm run check`, o pídele ayuda a `codex` en la carpeta. |

### Variables (`.env`)

| Variable | Para qué |
|---|---|
| `APP_SECRET` | Una frase larga al azar (la pone `npm run setup`): cifra la contraseña de aplicación de Gmail guardada. No la cambies. |
| `AI_PROVIDER` | Quién lee los recibos raros: `codex` (tu cuenta de ChatGPT) o `none` (a mano) |
| `OLLAMA_URL` | Dirección local de Ollama. Solo se admite loopback; valor normal: `http://127.0.0.1:11434`. |
| `OLLAMA_MODEL` | Modelo inicial del asistente financiero; valor recomendado: `qwen3:4b`. |
| `SYNC_MINUTES` | Cada cuánto revisa Gmail (30; 0 = solo a mano) |
| `HOST`, `PORT`, `DATA_DIR` | Dirección (127.0.0.1 = solo esta PC), puerto (4300) y carpeta de datos (`./data`) |

## Tus datos

Todo está en `data/finanzas.db` (SQLite). La carpeta `data/` y el archivo `.env` nunca se suben a GitHub
(`.gitignore`). Para respaldar, copia una vez por semana `data/finanzas.db` a OneDrive, Google Drive o una memoria USB,
mejor con la app cerrada. Guarda también una copia de `.env` (sin ella, al restaurar tendrás que volver a conectar Gmail).
