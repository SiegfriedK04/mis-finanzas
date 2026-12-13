// Programas, scripts y accesos directos: si un torrent trae uno, se descarta entero.
const groups = [
    'exe com scr pif dll sys drv cpl ocx acm ax efi mui msi msp mst msu appx appxbundle msix msixbundle appinstaller application gadget',
    'bat cmd ps1 ps1xml ps2 psc1 psc2 psd1 psm1 vbs vbe vb js jse mjs cjs wsf wsh wsc sct hta reg inf ins isp msc chm hlp',
    'lnk url scf library-ms search-ms searchconnector-ms settingcontent-ms theme themepack deskthemepack diagcab rdp website xnk',
    'jar jnlp class apk apks aab dex py pyw pyc rb pl php sh bash zsh command run elf deb rpm dmg pkg app',
    'zip zipx rar 7z cab tar gz gzip tgz bz2 xz zst lzma ace arj 001 iso img vhd vhdx vmdk vdi wim bin cue nrg mdf',
    'html htm mht mhtml svg xhtml xml pdf rtf doc docx docm dotm xls xlsx xlsm xll xlam ppt pptx pptm pps ppsx ppsm one',
    'torrent magnet m3u m3u8 pls asx wpl xspf smil',
];
const extensions = groups.join(' ').split(' ');
const runnable = groups.slice(0, 4).join(' ').split(' ');

// Solo cuenta la extensión final: es la que decide qué hace Windows al abrir el archivo. Una palabra en medio
// del nombre ("Ready.Player.One.mkv", "Chicken.Run.mkv") no es una extensión y bloquearla rechazaba películas reales.
export const excludedPatterns = extensions.map(ext => '*.' + ext);
// Patrones de una versión anterior que bloqueaban la palabra en medio del nombre; se quitan de qBittorrent.
export const retiredPatterns = extensions.map(ext => '*.' + ext + '.*');
export const runnableExtension = new RegExp('\\.(?:' + runnable.join('|') + ')$', 'i');
