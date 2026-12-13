# Launcher Casita Hub para LG webOS

Aplicación webOS independiente, sin root ni cambios en el launcher del sistema.
Los identificadores iniciales corresponden a las ocho aplicaciones detectadas en la TV de Gabriel.

- En Casita Hub, abre Dispositivos > TV > Personalizar. Elige el fondo, las apps visibles y su orden.
- Pulsa Exportar para TV para obtener una configuración JSON. La configuración no contiene claves ni credenciales.
- Construcción: `npm run tv:package -- "ruta/al/casita-tv-launcher.json"`.
- Se usa el SDK oficial de LG (webOSTV.js 1.2.13), que debe estar en `tv-launcher/sdk/webOSTV.js`.
  Descarga: https://webostv.developer.lge.com/develop/references/webostvjs-introduction
- El paquete IPK se genera en `tv-launcher/packages`.
- Para instalarlo en el televisor, habilita **Developer Mode** con tu cuenta de desarrollador LG.
  https://webostv.developer.lge.com/develop/getting-started/developer-mode-app
- Abre el launcher desde la pantalla de inicio LG. En la aplicación puedes cambiar los fondos y las apps visibles con el control remoto.
- El modo de desarrollo tiene duración limitada; webOS puede quitar apps de prueba al expirar. Algunas apps privilegiadas pueden rechazar el lanzamiento mediante una app de terceros. Debe verificarse en el televisor real.
- Este proyecto no requiere cambiar la red de Casita Hub ni compartir su servidor local.

## Inicio automático

En Casita Hub > Dispositivos > TV, activa «Launcher al encender». El servidor local observa la transición de apagado a encendido y abre la aplicación una única vez. La PC debe estar encendida y conectada a la misma red. No reemplaza el menú de LG ni ejecuta el launcher cuando la PC se inicia mientras la TV ya está encendida.

## Fondos desde el móvil

En Dispositivos > TV > Personalizar, selecciona un color o hasta ocho fotos y pulsa Aplicar fondos y abrir en TV. Se actualiza el paquete de la TV registrada como casita-tv mediante la herramienta local de LG (instalación inicial con npm ci --prefix tv-launcher/tools). Developer Mode debe estar activo. La vista previa y la selección se guardan por navegador. La TV mantiene la última colección enviada. Las fotos procesadas quedan en los archivos locales de configuración y compilación, excluidos de Git.

El modo de reposo solo funciona mientras el launcher está visible y fuera de Personalizar. Se activa al minuto por defecto. Cambia de imagen cada 30 segundos y vuelve al menú con la primera tecla. No interfiere con reproducción, HDMI ni el protector de pantalla nativo de LG.
