export const originales=[
  "Pon el ventilador de Ultrón A4",
  "Ponlo en velocidad bajo",
  "Pon Ultron en velocidad baja",
  "Okay, guys.",
  "Baja el volumen de Echo Dot",
  "Echo Dot de Stephany",
  "Baja el volumen de Echo Dot de Stephany",
  "Reproduce Golden de K-Pop",
  "Reproduce Golden de K-Pop Demon Hunters",
  "Reproduce una canción de Ed Sheeran",
  "Luego de esa canción, reproduce una de Justin Bieber",
  "Luego de esa canción pon una canción de Justin Bieber",
  "No veo las opciones de la canción de Justin Bieber",
  "Reproduce luego la canción de Crushed de Frey Sky",
  "Reproduce la canción Crush de Freya Sky",
  "Reproduce el DJ en Spotify",
  "Reproduce a DJ Fabi en Spotify",
  "*repeat*"
];
export function casa(){
const aire = { id: 'ac1', name: 'Ultron', type: 'DEVICE_AIR_CONDITIONER', state: 'Encendido', readings: [{ label: 'Temperatura', value: '32.5 °C' }],
    actions: [{ id: 'power', value: 'POWER_ON' }, { id: 'temperature', value: 25, min: 16, max: 30 },
        { id: 'mode', value: 'AIR_DRY', options: ['COOL', 'AIR_DRY', 'FAN', 'AUTO'] },
        { id: 'fan', value: 'LOW_MID', options: ['NATURE', 'LOW', 'LOW_MID', 'MID', 'MID_HIGH', 'HIGH'] }] };
const jarvis = { id: 'ac2', name: 'Jarvis', type: 'DEVICE_AIR_CONDITIONER', state: 'Desconectado', actions: [] };
const tv = { id: 'webos:tv', name: 'LG webOS TV UA8000PSB', type: 'DEVICE_TV', state: 'En línea', wake_available: true,
    actions: [{ id: 'power_off' }, { id: 'volume_up' }, { id: 'volume_down' }, { id: 'mute' }, { id: 'input' }, { id: 'app' }] };
const enviados = [];
const devices = { apps:async()=>[{id:"spotify",name:"Spotify"}], entities: async () => JSON.parse(JSON.stringify([aire, jarvis, tv])),
    act: async a => { enviados.push([a.entity_id, a.action, a.value]); return { ok: true }; } };
let actual = null;
const spotify = {
    searchArtists: async (_, q) => [{ name: q }], search: async (_, q) => ({ tracks: [{title:'Golden',artists:['Win Lang'],uri:'u:country',album:'K-Popping Country',popularity:99},{title:'Golden',artists:['Svenska Covers'],uri:'u:cover',album:'K-Pop Demon Hunters'}, {title:'Baby',artists:['Justin Bieber'],uri:'u:baby',popularity:88}, {title:'Perfect',artists:['Ed Sheeran'],uri:'u:perfect'}, { title: 'Golden', artists: ['HUNTR/X'], uri: 'u:golden', popularity: 95,album:'K-Pop Demon Hunters' }, {title:'Crushed',artists:['Freya Skye'],uri:'u:crush'}] }),
    devices: async () => [{ id: 'eco', name: 'Echo Dot de Stephany' }],
    playPlaylist: async (p, uri) => { actual = uri; enviados.push(['spotify', 'play', uri]); },
    nowPlaying: async () => actual ? { playing: true, uri:actual, title: actual==='u:golden'?'Golden':'Crush', artists:[actual==='u:golden'?'HUNTR/X':'Freya Sky'], device: { id: 'eco', name: 'Echo Dot de Stephany' } } : null,
    queue: async (p, uris) => { enviados.push(['spotify', 'cola', ...uris]); return { queued: uris.length }; },
};
const alexa = { textCommand:async s=>enviados.push(['dj',s]), nowPlaying:async()=>({volume:40}), volume:async(s,n)=>enviados.push(['volumen',s,n]), status: () => ({ connected: true }), devices: async () => [{ serial: 'E1', name: 'Echo Dot de Stephany', online: true }],
    say: async (s, t) => enviados.push(['alexa', 'say', t]) };

return {fuentes:{devices,spotify,alexa},enviados};
}
