export const originales=[
  "ponme una canción de Freya Sky y luego de eso ponme Closet de Kylie Cantrell",
  "Elijo la pista 1",
  "No me gusta ninguna de esas canciones. Ponme una canción de Freya Sky.",
  "Con una canción de Freya Sky",
  "Casita, ¿cuánto me sale un viaje de una semana a Bogotá con mi pareja con el salario que ya tenemos registrado en la aplicación?",
  "Estima un presupuesto de una semana en Bogotá para dos personas",
  "Estoy muy bien, gracias.",
  "Si quisiera hacer un viaje a Nueva York, ayúdame a hacer un plan.",
  "Serían tres días para febrero de 2027.",
  "Casita, pon el ventilador de Ultron a 4",
  "Casita quiero que pongas el ventilador de Ultron en cuatro",
  "Casita, pon el ventilador de Ultron en 4",
  "Gracias.",
  "Casita, ajusta el ventilador de Ultron a cuatro",
  "Casita, háblame del estado de Ultrón",
  "¿Cuáles son los modos de ventilador Dultron?",
  "Casita, sabes que es Ultrón",
  "Casita, pon HDMI 2 en la TV",
  "Casita, la TV ya está encendida, pon HDMI 2",
  "Casita detectas a la TV",
  "Casita, ¿cuál es el estado de la TV?",
  "Casita, ¿cuál es el estado de Alexa?",
  "Casita, haz que Alexa diga buenos días",
  "Casita, abre Spotify en la TV",
  "Casita, abre HDMI en la TV",
  "Casita reproduce Golden de K-Pop Demon Hunters y luego reproduce Crush de Freya Sky",
  "Literalmente se escribe como lo escribiste",
  "Elijo la pista 3",
  "Casita, Echo Dot de Stephany está sonando",
  "Casita, estoy escuchando alguna canción",
  "Casita, ¿qué tengo en Spotify?",
  "Casita, reproduce una canción",
  "Casita reproduce Crush de Freya Sky",
  "Casita reproduce Closet de Kylie Cantrell",
  "Casita, baja el volumen de Echo Dot de Stephany",
  "Casita, detectas a Echo Dot de Stephany",
  "Casita, luego de esta canción, pon Crush de Freya Sky",
  "Casita, dame un reporte de Casita.",
  "Casita, háblame sobre la aplicación",
  "Un hotel no tan caro",
  "No tenemos visa, ¿cuánto costaría eso en Panamá?",
  "Cuánto necesito ahorrar para irme una semana a Nueva York con mi pareja incluye comida, pasaje adicionales, investiga vuelos directos y con escala y que sea tarifa con equipaje de bodega",
  "Económica, airbnb, incluye todas las comidas fuera del hotel excepto el desayuno, y fechas en diciembre, tiempo 15-22 de diciembre, no de este año, del futuro nada más",
  "Qué costo tiene un batido en Nueva York?",
  "Dame una recomendación de batidos que pueda tomar en Nueva York, desde más barato hasta más lujoso o caro. Con referencias por favor",
  "Sabes que rutinas puedo hacer para bajar mi grasa corporal en 1 mes, peso 170 libras, y mido 1.75 m? Quiero empezar una rutina pero no encuentro la fuerza de voluntad. O si tienes alguna aplicación también serviría",
  "Dime qué estoy escuchando",
  "Reconoces el aire llamado Ultrón",
  "Después de esa canción, pon desde mis ojos remix con sech y hay wheeler",
  "Llamar a Gabriel",
  "Casita, llama a Gabriel",
  "*laughs* *laughs* *laughs* *laughs*",
  "Casita, ¿por qué no me entiendes?",
  "En hún er hún er hún.",
  "¿Quién quiere hacerlo?", "www.sdc.com.br", "Ya, supaya, extra."
];
export function casa(){
const aire = { id: 'ac1', name: 'Ultron', type: 'DEVICE_AIR_CONDITIONER', state: 'Encendido', readings: [{ label: 'Temperatura', value: '32.5 °C' }],
    actions: [{ id: 'power', value: 'POWER_ON' }, { id: 'temperature', value: 25, min: 16, max: 30 },
        { id: 'mode', value: 'AIR_DRY', options: ['COOL', 'AIR_DRY', 'FAN', 'AUTO'] },
        { id: 'fan', value: 'LOW_MID', options: ['LOW', 'LOW_MID', 'MID', 'MID_HIGH', 'HIGH', 'AUTO'] }] };
const jarvis = { id: 'ac2', name: 'Jarvis', type: 'DEVICE_AIR_CONDITIONER', state: 'Desconectado', actions: [] };
const tv = { id: 'webos:tv', name: 'LG webOS TV UA8000PSB', type: 'DEVICE_TV', state: 'En línea', wake_available: true,
    actions: [{ id: 'power_off' }, { id: 'volume_up' }, { id: 'volume_down' }, { id: 'mute' }, { id: 'input' }, { id: 'app' }] };
const enviados = [];
const devices = { apps:async()=>[{id:"spotify",name:"Spotify"}], entities: async () => JSON.parse(JSON.stringify([aire, jarvis, tv])),
    act: async a => { enviados.push([a.entity_id, a.action, a.value]); return { ok: true }; } };
let actual = null;
const spotify = {
    searchArtists: async (_, q) => [{ name: q }], search: async (_, q) => ({ tracks: [{ title: 'Golden', artists: ['HUNTR/X'], uri: 'u:golden', popularity: 95,album:'K-Pop Demon Hunters' }, {title:'Crush',artists:['Freya Sky'],uri:'u:crush'}] }),
    devices: async () => [{ id: 'eco', name: 'Echo Dot de Stephany' }],
    playPlaylist: async (p, uri) => { actual = uri; enviados.push(['spotify', 'play', uri]); },
    nowPlaying: async () => actual ? { playing: true, title: actual==='u:golden'?'Golden':'Crush', artists:[actual==='u:golden'?'HUNTR/X':'Freya Sky'], device: { id: 'eco', name: 'Echo Dot de Stephany' } } : null,
    queue: async (p, uris) => { enviados.push(['spotify', 'cola', ...uris]); return { queued: uris.length }; },
};
const alexa = { nowPlaying:async()=>({volume:40}), volume:async(s,n)=>enviados.push(['volumen',s,n]), status: () => ({ connected: true }), devices: async () => [{ serial: 'E1', name: 'Echo Dot de Stephany', online: true }],
    say: async (s, t) => enviados.push(['alexa', 'say', t]) };

return {fuentes:{devices,spotify,alexa},enviados};
}
export const variantes=[
 ...['pon','ajusta','cambia','sube','baja'].flatMap(v=>['a 4','en cuatro','a máximo','en mínimo','a automático'].map((n,i)=>
 [v+' el ventilador de Ultrón '+n,/ventilador/,[['ac1','fan',['MID_HIGH','MID_HIGH','HIGH','LOW','AUTO'][i]]]])),
 ['pon el ventilador de Ultron a 9',/nivel 4/],
 ['ajusta el ventilador de Dultron',/nivel 2/],
 ...['pon HDMI 2','abre HDMI','cambia a la entrada 2','pon la entrada HDMI','abre HDMI en Estiví','pon HDMI en la tele'].map(q=>[q,/HDMI 2/,[['webos:tv','switch_input','HDMI_2']]]),
 ['¿qué sabes hacer?',/agenda/i],['¿qué puedes hacer?',/agenda/i],['¿qué es Casita?',/agenda/i],
 ['pon música',/qué/i],['¿Qué suena en la Echo de Stephany?',/suena|sonando/i],
 ['¿La Echo de Stephany está sonando?',/suena|sonando/i],
 ['después de esta, pon Crush de Freya Sky',/cola/,[['spotify','cola','u:crush']]],
 ['sube el volumen de la Echo Dot de Stephany',/volumen/i,[['volumen','E1',50]]]
];
