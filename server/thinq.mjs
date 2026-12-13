import { randomUUID } from 'node:crypto';
import { ThinQApi } from 'thinqconnect';
import { sealer } from './auth.mjs';
import { discoverWebOs } from './webos-discovery.mjs';
import { createWebOsRemote, findLocalMac, wakeTv } from './webos-control.mjs';
import { createAutoLauncher } from './webos-auto-launcher.mjs';

const COUNTRY = /^[A-Z]{2}$/;
const TYPE_NAMES = {
    DEVICE_AIR_CONDITIONER: 'Aire acondicionado', DEVICE_AIR_PURIFIER: 'Purificador de aire',
    DEVICE_AIR_PURIFIER_FAN: 'Ventilador purificador', DEVICE_CEILING_FAN: 'Ventilador',
    DEVICE_COOKTOP: 'Placa de cocina', DEVICE_DEHUMIDIFIER: 'Deshumidificador',
    DEVICE_DISH_WASHER: 'Lavavajillas', DEVICE_DRYER: 'Secadora', DEVICE_HOOD: 'Campana',
    DEVICE_HUMIDIFIER: 'Humidificador', DEVICE_MICROWAVE_OVEN: 'Microondas', DEVICE_OVEN: 'Horno',
    DEVICE_REFRIGERATOR: 'Refrigerador', DEVICE_ROBOT_CLEANER: 'Robot aspirador',
    DEVICE_STICK_CLEANER: 'Aspiradora', DEVICE_STYLER: 'Styler', DEVICE_SYSTEM_BOILER: 'Caldera',
    DEVICE_VENTILATOR: 'Ventilación', DEVICE_WASHER: 'Lavadora', DEVICE_WASHTOWER: 'WashTower',
    DEVICE_WATER_HEATER: 'Calentador de agua', DEVICE_WATER_PURIFIER: 'Purificador de agua',
    DEVICE_WINE_CELLAR: 'Cava de vinos', DEVICE_TV: 'Televisor',
};
const READING_LABELS = {
    currentState: 'Estado', operationMode: 'Operación', currentJobMode: 'Modo',
    currentTemperatureC: 'Temperatura', targetTemperatureC: 'Temperatura objetivo',
    currentTemperatureF: 'Temperatura', targetTemperatureF: 'Temperatura objetivo',
    currentTemperature: 'Temperatura', targetTemperature: 'Temperatura objetivo', unit: 'Unidad',
    currentHumidity: 'Humedad', remainHour: 'Horas restantes', remainMinute: 'Minutos restantes',
    windStrength: 'Ventilador', windStrengthDetail: 'Ventilador detallado', rotateUpDown: 'Oscilación', light: 'Luz de pantalla',
    remoteControlEnabled: 'Control remoto', doorState: 'Puerta', filterRemainPercent: 'Filtro restante',
    freshAirFilterRemainPercent: 'Filtro restante', waterFilter1RemainPercent: 'Filtro de agua',
};
const VALUE_NAMES = { POWER_ON:'Encendido', POWER_OFF:'Apagado', NORMAL:'Normal', ERROR:'Error', AIR_DRY:'Secar', COOL:'Enfriar', FAN:'Ventilador', LOW:'Baja', MID:'Media', HIGH:'Alta', AUTO:'Automática', ON:'Encendida', OFF:'Apagada', SET:'Configurado', UNSET:'Sin configurar', true:'Sí', false:'No' };

function apiError(result, fallback) {
    if (result?.status >= 200 && result.status < 300) return null;
    const code = String(result?.errorCode || '');
    if (['1103', '1218', '1302'].includes(code) || result?.status === 401) return new Error('El token de LG ThinQ no es válido o fue revocado');
    if (code === '1304') return new Error('Acepta primero los términos pendientes en la aplicación LG ThinQ');
    if (code === '1222') return new Error('El dispositivo está desconectado de LG ThinQ');
    if (code === '1306') return new Error('LG limitó temporalmente las consultas. Intenta nuevamente en unos minutos');
    if (code === '1307') return new Error('El país seleccionado no coincide con la cuenta LG ThinQ');
    return new Error(result?.errorMessage || `${fallback} (${result?.status || 'sin respuesta'})`);
}
function bodyOf(result, fallback) { const error = apiError(result, fallback); if (error) throw error; return result?.body ?? null; }

function primitiveReadings(value, prefix = '', output = []) {
    if (output.length >= 12 || value == null) return output;
    if (Array.isArray(value)) { for (const item of value) primitiveReadings(item, prefix, output); return output; }
    if (typeof value === 'object') { for (const [key, child] of Object.entries(value)) primitiveReadings(child, key || prefix, output); return output; }
    if (['string', 'number', 'boolean'].includes(typeof value) && String(value).length <= 80) {
        const label = READING_LABELS[prefix] || prefix.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
        if (label && !output.some(item => item.label === label && item.value === value)) {
            const unit = /TemperatureC$/.test(prefix) ? ' °C' : /TemperatureF$/.test(prefix) ? ' °F' : /Percent$/.test(prefix) ? '%' : '';
            output.push({ label: label[0].toUpperCase() + label.slice(1), value: `${VALUE_NAMES[String(value)] ?? value}${unit}` });
        }
    }
    return output;
}
function writable(profile, resource, property) { return profile?.property?.[resource]?.[property]?.value?.w ?? null; }
function actionsFor(type, profile, state) {
    if (type !== 'DEVICE_AIR_CONDITIONER') return [];
    const actions=[];
    const power=writable(profile,'operation','airConOperationMode');
    if (Array.isArray(power)) { const on=state?.operation?.airConOperationMode==='POWER_ON'; actions.push({ id:'power', control:'button', value:on?'POWER_OFF':'POWER_ON', label:on?'Apagar':'Encender', tone:on?'ghost':'primary' }); }
    const temp=writable(profile,'temperature','targetTemperature');
    if (temp && Number.isFinite(temp.min) && Number.isFinite(temp.max)) actions.push({ id:'temperature', control:'number', value:state?.temperature?.targetTemperature??temp.min, min:temp.min, max:temp.max, step:temp.step||1, label:'Temperatura' });
    const modes=writable(profile,'airConJobMode','currentJobMode');
    if (Array.isArray(modes)) actions.push({ id:'mode', control:'select', value:state?.airConJobMode?.currentJobMode||modes[0], options:modes, label:'Modo' });
    const fan=writable(profile,'airFlow','windStrength');
    if (Array.isArray(fan)) actions.push({ id:'fan', control:'select', value:state?.airFlow?.windStrength||fan[0], options:fan, label:'Ventilador' });
    return actions;
}
function normalizeDevice(device, state, profile = null, stateError = null) {
    const info = device?.deviceInfo || {}, type = info.deviceType || device?.deviceType || 'DEVICE_UNKNOWN';
    const readings = primitiveReadings(state).filter(item => !/^Id$/i.test(item.label));
    return { id:String(device?.deviceId || ''), name:String(device?.alias || info.alias || info.modelName || TYPE_NAMES[type] || 'Dispositivo LG'), type,
        type_name:TYPE_NAMES[type] || type.replace(/^DEVICE_/, '').replaceAll('_', ' ').toLowerCase(), model:String(info.modelName || device?.modelName || ''),
        online:!stateError, state:state?.operation?.airConOperationMode==='POWER_ON'?'Encendido':state?.operation?.airConOperationMode==='POWER_OFF'?'Apagado':readings.find(item => /^(Estado|Operación|Modo)$/i.test(item.label))?.value || (stateError?'Sin respuesta':'Conectado'),
        readings, detail:stateError, actions:actionsFor(type,profile,state) };
}

function controlPayload(profile, action, value) {
    const allowed=(resource,property)=>writable(profile,resource,property);
    if (action==='power' && allowed('operation','airConOperationMode')?.includes(value)) return { operation:{ airConOperationMode:value } };
    if (action==='mode' && allowed('airConJobMode','currentJobMode')?.includes(value)) return { airConJobMode:{ currentJobMode:value } };
    if (action==='fan' && allowed('airFlow','windStrength')?.includes(value)) return { airFlow:{ windStrength:value } };
    if (action==='temperature') { const range=allowed('temperature','targetTemperature'), number=Number(value); if (range && Number.isFinite(number) && number>=range.min && number<=range.max && Math.abs((number-range.min)/(range.step||1)-Math.round((number-range.min)/(range.step||1)))<1e-8) return { temperature:{ targetTemperature:number } }; }
    throw new Error('Ese control no está disponible para este dispositivo LG');
}

export function createThinQ({ store, secret, apiFactory = (token, country, clientId) => new ThinQApi(token, country, clientId), discoverLocal = discoverWebOs, remote = createWebOsRemote({ store, secret }), lookupMac = findLocalMac, wake = wakeTv }) {
    const box = sealer(secret), stored = () => store.getSetting('thinQ');
    const cachedLocal = () => store.getSetting('webOsDevices', []);
    const launcherPrefs=()=>store.getSetting('webOsLauncherAutoStart',{});
    // Share a live, authenticated reading with the launcher. Never use a cached
    // "on" or a successful Wake-on-LAN send as proof that the TV is reachable.
    const probes=new Map();
    function readPower(address){
        if(!address || !store.getSetting('webOsClientKeys',{})[address]) return Promise.resolve('unknown');
        if(!probes.has(address)){
            probes.set(address,Promise.resolve().then(()=>remote.powerState(address))
                .catch(()=>'unknown').finally(()=>probes.delete(address)));
        }
        return probes.get(address);
    }
    const watcher=createAutoLauncher({targets:()=>{
        const prefs=launcherPrefs(), keys=store.getSetting('webOsClientKeys',{});
        return cachedLocal().filter(d=>prefs[d.id]===true&&keys[d.address]);
    },powerState:readPower,launch:address=>remote.launchCasita(address)});
    function setAutoStart(entityId,enabled){
        const tv=cachedLocal().find(d=>d.id===entityId);
        if(!tv||typeof enabled!=='boolean')throw new Error('Configuración de inicio no válida');
        store.setSetting('webOsLauncherAutoStart',{...launcherPrefs(),[tv.id]:enabled});
        return {enabled};
    }
    const publicConfig = () => { const value=stored(); return value ? { connected:!!value.token, country:value.country || 'PA' } : { connected:false, country:'PA' }; };
    const credentials = () => { const value=stored(); return value?.token ? { ...value, token:box.open(value.token) } : null; };
    const client = () => { const cfg=credentials(); if (!cfg) throw new Error('Conecta LG ThinQ primero'); return apiFactory(cfg.token,cfg.country,cfg.clientId); };
    async function listRaw(api=client()) { const body=bodyOf(await api.asyncGetDeviceList(),'LG ThinQ no pudo consultar los dispositivos'); return Array.isArray(body) ? body : Array.isArray(body?.devices) ? body.devices : []; }
    async function connect({ token, country='PA' }) {
        const old=credentials(), cleanToken=String(token || old?.token || '').trim(), cleanCountry=String(country || old?.country || 'PA').trim().toUpperCase();
        if (!/^thinqpat_[a-z0-9]{30,}$/i.test(cleanToken)) throw new Error('Pega un token personal válido de LG ThinQ');
        if (!COUNTRY.test(cleanCountry)) throw new Error('Selecciona el país de tu cuenta LG ThinQ');
        const clientId=old?.clientId || randomUUID(), api=apiFactory(cleanToken,cleanCountry,clientId), devices=await listRaw(api);
        store.setSetting('thinQ',{ token:box.seal(cleanToken), country:cleanCountry, clientId });
        return { ...publicConfig(), device_count:devices.length };
    }
    async function status() {
        if (!stored()) return { ...publicConfig(), ok:false, detail:'LG ThinQ no está configurado' };
        try { const devices=await listRaw(); return { ...publicConfig(), ok:true, device_count:devices.length, detail:`${devices.length} dispositivo${devices.length===1?'':'s'} disponible${devices.length===1?'':'s'}` }; }
        catch(error) { return { ...publicConfig(), ok:false, detail:error.message }; }
    }
    const localKey = device => String(device.address || '').trim() || `${String(device.model || '').trim().toLowerCase()}|${String(device.name || '').trim().toLowerCase()}`;
    const tvActions = [
        { id:'volume_down', control:'button', label:'Bajar volumen' }, { id:'volume_up', control:'button', label:'Subir volumen' },
        { id:'mute', control:'button', label:'Silenciar', value:true }, { id:'power_off', control:'button', label:'Apagar' },
    ];
    const tvOnline=(power,advertised)=>power==='on'||power==='awake'||(advertised && power!=='off');
    function tvView({mac,...device},power,advertised=false) {
        const online=tvOnline(power,advertised);
        const state=online?'En línea':power==='off'?'Apagado':power==='unknown'?'Sin confirmar':'Sin conexión';
        return {...device,online,state,remote:true,actions:online?tvActions:[],
            readings:[{label:'Conexión',value:online?'Red local':state},
                {label:online?'Dirección':'Última dirección',value:device.address||'No disponible'}],
            wake_available:!!mac,auto_launch:launcherPrefs()[device.id]===true};
    }
    async function tvStatus(id){
        const device=cachedLocal().find(d=>d.id===id);
        if(!device) throw new Error('El televisor ya no está disponible');
        return tvView(device,await readPower(device.address));
    }
    async function localEntities(){
        const discovered=await discoverLocal().catch(()=>[]);
        const merged=new Map(), advertised=new Set();
        for(const device of cachedLocal()){
            const key=localKey(device);
            if(key && !merged.has(key))merged.set(key,device);
        }
        for(const device of discovered){
            const key=localKey(device),old=merged.get(key);
            advertised.add(key);
            merged.set(key,{...device,mac:await lookupMac(device.address).catch(()=>null)||old?.mac||null});
        }
        const local=await Promise.all([...merged.values()].map(async device=>{
            const seen=advertised.has(localKey(device));
            let power=await readPower(device.address);
            // One retry after a stale socket was closed on wake.
            if(!seen && power==='unknown')power=await readPower(device.address);
            if(tvOnline(power,seen)){
                device.last_seen=Date.now();
                if(!device.mac && !seen)device.mac=await lookupMac(device.address).catch(()=>null);
            }
            return tvView(device,power,seen);
        }));
        store.setSetting('webOsDevices',[...merged.values()].map(({id,name,model,address,mac,type,type_name,source,last_seen})=>({id,name,model,address,mac,type,type_name,source,last_seen})));
        return local;
    }
    async function cloudEntities(){
        const api=client(),devices=await listRaw(api);
        return Promise.all(devices.map(async device => {
            try {
                const [state,profile]=await Promise.all([api.asyncGetDeviceStatus(device.deviceId),api.asyncGetDeviceProfile(device.deviceId)]);
                return normalizeDevice(device,bodyOf(state,'No se pudo consultar el dispositivo'),bodyOf(profile,'No se pudo consultar el perfil'));
            } catch(error) { return normalizeDevice(device,null,null,error.message); }
        }));
    }
    async function overview(){
        const [cloud,local]=await Promise.all([cloudEntities().catch(()=>null),localEntities()]);
        return {devices:[...(cloud||[]),...local],cloudAvailable:cloud!==null};
    }
    async function entities(){
        const result=await overview();
        if(!result.cloudAvailable && !result.devices.length)throw new Error('LG ThinQ no respondió');
        return result.devices;
    }
    async function act({ entity_id, action, value, confirmed }) {
        if (!confirmed) throw new Error('Confirma la acción antes de enviarla');
        const local=cachedLocal().find(item=>item.id===String(entity_id||''));
        if (local) {
            if(action==='power_on'){
                const mac=local.mac || await lookupMac(local.address);
                if(!mac) throw new Error('Primero enciende la TV y actualiza dispositivos para detectar su dirección de red.');
                await wake(local.address,mac);
                return {ok:true};
            }
            await remote.act(local.address,String(action||''),value); return { ok:true };
        }
        const api=client(), devices=await listRaw(api), device=devices.find(item=>item.deviceId===String(entity_id||''));
        if (!device) throw new Error('El dispositivo LG ya no está disponible');
        if (device?.deviceInfo?.deviceType!=='DEVICE_AIR_CONDITIONER') throw new Error('Este dispositivo todavía no tiene controles habilitados');
        const profile=bodyOf(await api.asyncGetDeviceProfile(device.deviceId),'No se pudo consultar el perfil del dispositivo');
        bodyOf(await api.asyncPostDeviceControl(device.deviceId,controlPayload(profile,String(action||''),value)),'LG ThinQ no pudo ejecutar la acción');
        return { ok:true };
    }
    async function apps(entityId, force = false) {
        const local=cachedLocal().find(item=>item.id===String(entityId||''));
        if (!local) throw new Error('El televisor ya no está disponible');
        if (force) await remote.connect(local.address, true);
        return remote.apps(local.address);
    }
    function disconnect() { store.setSetting('thinQ',null); }
    // la app abierta en una TV encendida de la red local (para el Inicio)
    async function nowPlaying(id){const local=cachedLocal().find(d=>d.id===String(id||''));if(!local?.address||!remote.foreground)return null;return remote.foreground(local.address).catch(()=>null)}
    return { publicConfig, connect, disconnect, status, entities, overview, tvStatus, act, apps, nowPlaying, setAutoStart, waitingForTv:watcher.waiting, autoLaunchTick:watcher.tick };
}
