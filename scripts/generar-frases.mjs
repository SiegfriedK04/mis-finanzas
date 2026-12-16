import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import v from '../conocimiento/vocabulario/normalizar.json' with {type:'json'};

const dir = new URL('../conocimiento/frases/', import.meta.url);
let semilla = 15122026;
const elegir = lista => lista[Math.floor((semilla = Math.imul(1664525,semilla)+1013904223 >>> 0)/2**32*lista.length)];
const listas = {
    zona:'la sala|la cocina|la terraza|la oficina|la recámara|la planta baja', grados:'20|21|22|23|24|25',
    cortesia:v.relleno_inicio.slice(0,10), final:v.relleno_final.filter(x=>!['bro','mi amor','amor','please'].includes(x)), verbo_poner:v.verbos.poner_musica,
    verbo_agregar:v.verbos.agregar, verbo_recordar:v.verbos.recordar, verbo_abrir:v.verbos.abrir,
    verbo_equipo:[...v.verbos.encender,...v.verbos.apagar],
    cancion:'Sol Lunar|Brisa Violeta|Río de Cobre|Mar Turquesa', artista:'Luna Coral|Mar Azul|Shakira',
    equipo:'la Echo|la bocina|Alexa|el eco|Spotify|la sala', aparato:'el aire|la tele|el split|el ventilador|el televisor|la pantalla',
    control:'pausa la música|sigue la canción|salta esta|pasa la canción|sube el volumen|vuelve a la anterior',
    pantalla:'la tele|la pantalla|el televisor', hdmi:'HDMI uno|HMI dos|HDML tres', escena:'cine|fiesta|noche|descanso|lectura',
    producto:'leche|café|pan|arroz|yuca|té|papas|ñame', fecha:'hoy|mañana|el viernes|el sábado|el lunes|el finde|esta tarde|pasado mañana',
    tarea:'regar|pintar|cocinar|trapear|limpiar|lavar|ordenar|comprar pan', actividad:'control|revisión|limpieza',
    periodo:'este mes|este año|esta semana|hoy|ayer|el mes pasado|la quincena', mes:'enero|febrero|marzo|abril|mayo|junio|julio|agosto',
    categoria:'comida|transporte|gasolina|ropa|salud|farmacia|supermercado|restaurantes', monto:'3|7|12|15|9|4|18|21',
    servicio:'agua|luz|internet|teléfono|cable', red:'la red|internet|el wifi|la conexión|el guaifai',
    recurso:'la memoria|la temperatura|la RAM|el procesador|el disco', lugar:'Roma|Lima|Bogotá|Madrid|Miami',
    perfil:'Gabriel|Stephany', seccion:'finanzas|la agenda|compras|inicio|ajustes|pagos|hogar|proyectos|dispositivos',
    saludo:'hola|buenas|qué xopá|holi|saludos', gracias:'gracias|mil gracias|muchas gracias', favor:'ayudarme|la información|el dato|el aviso',
    charla:'cómo estás|adiós|qué tal|hasta mañana|todo bien|nos vemos'
};
for (const [k,v] of Object.entries(listas)) if (typeof v==='string') listas[k]=v.split('|');
const corpus = [], vistos = new Set();
for (const archivo of readdirSync(dir).sort()) {
    if (!archivo.endsWith('.json') || archivo==='corpus.json') continue;
    const intencion = archivo.slice(0,-5);
    const {nombre,plantillas,ejemplos} = JSON.parse(readFileSync(new URL(archivo,dir)));
    const inicio=corpus.length;
    function agregar(texto) {
        if (vistos.has(texto)) return;
        vistos.add(texto);
        corpus.push({intencion,nombre,texto});
    }
    ejemplos.forEach(agregar);
    for (let i=0; corpus.length-inicio<380 && i<3000; i++) {
        const texto = elegir(plantillas).replace(/\{(\w+)\}/g, (_,k) => elegir(listas[k]));
        agregar(texto.replace(/\ba el /g,'al ').replace(/\bde el /g,'del '));
    }
}
if (corpus.length<5000 || corpus.length>20000) throw Error('Tamaño del corpus fuera de rango');
writeFileSync(new URL('corpus.json',dir),'[\n'+corpus.map(f=>JSON.stringify(f)).join(',\n')+'\n]\n');
console.log(corpus.length,'frases en',new Set(corpus.map(f=>f.intencion)).size,'intenciones');
