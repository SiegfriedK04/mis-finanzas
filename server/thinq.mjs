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

const PERFIL_TTL = 6 * 3600000;      // los perfiles de LG casi no cambian
const PAUSA_1222 = 600000;           // un equipo «no conectado» se deja en paz 10 minutos
const AVISO_LG = 'LG está saturado. Mostramos los últimos datos disponibles.';
const LISTA_TTL = 600000;             // la lista de equipos que reusan las órdenes
const ultimosErrores = new Map();
function apiError(result, equipo = "") {
    if (result?.status >= 200 && result.status < 300 && (!result.errorCode || /^0+$/.test(result.errorCode))) return null;
    const codigo = String(result?.errorCode || result?.status || 'sin respuesta').replace(/[^0-9]/g, '').slice(0, 10) || 'sin respuesta';
    const mensaje = String(result?.errorMessage || '').replace(/(?:token|authorization)\s*[:=]\s*\S+|thinqpat_\S+|bearer\s+\S+|\S{30,}|\S+@\S+/gi, '[omitido]').replace(/[\r\n]/g, ' ').slice(0, 180);
    const clave = equipo + ':' + codigo;
    if (!ultimosErrores.has(clave) || Date.now() - ultimosErrores.get(clave) >= 3600000) {
        ultimosErrores.set(clave, Date.now());
        console.log('ThinQ · errorCode', codigo, 'errorMessage', mensaje);
    }
    // 1103 y 1218 son «token inválido» en ThinQ Connect; 1302 (API no permitida) es de la orden, no del token
    const motivo = result?.status === 401 || ['1103', '1218'].includes(codigo) ? 'token'
        : (!result?.status && !result?.errorCode) || result?.status >= 500 || result?.status === 408 ? 'red' : 'valor';
    const detalle = codigo === '1222' ? 'El dispositivo está desconectado de LG ThinQ' : motivo === 'token' ? `El token de LG ThinQ no es válido o fue revocado (${codigo})`
        : motivo === 'red' ? 'LG ThinQ no respondió' : ({
            1304: 'Acepta primero los términos pendientes en la aplicación LG ThinQ',
            1306: 'LG limitó temporalmente las consultas. Intenta nuevamente en unos minutos',
            1314: 'LG limitó temporalmente las consultas. Intenta nuevamente en unos minutos',
            1307: 'El país seleccionado no coincide con la cuenta LG ThinQ',
        })[codigo] || `LG no aceptó la orden (${codigo})`;
    return Object.assign(new Error(detalle), { motivo, codigo });
}
function fallo(error) {
    const detalle = error.motivo ? error.message : 'LG ThinQ no respondió';
    return { ok:false, motivo:error.motivo || 'red', detalle, detail:detalle };
}
function propiedadFan(profile) {
    return writable(profile,'airFlow','windStrengthDetail')?.length ? 'windStrengthDetail' : 'windStrength';
}
function escribibles(profile) {
    const salida = {};
    for (const [recurso, campos] of Object.entries(profile?.property || {})) {
        for (const campo of Object.keys(campos || {})) {
            const w = writable(profile, recurso, campo);
            if (w == null) continue;
            salida[recurso + '.' + campo] = Array.isArray(w) ? w.map(String)
                : w.min != null ? [`mín. ${w.min}`, `máx. ${w.max}`, `paso ${w.step || 1}`] : [];
        }
    }
    return salida;
}
function bodyOf(result, equipo) { const error = apiError(result, equipo); if (error) throw error; return result?.body ?? null; }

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
    const campo=propiedadFan(profile), fan=writable(profile,'airFlow',campo);
    if (Array.isArray(fan)) actions.push({ id:'fan', control:'select', value:state?.airFlow?.[campo]||fan[0], options:fan, label:'Ventilador' });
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
    if (action==='fan' && allowed('airFlow',propiedadFan(profile))?.includes(value)) return { airFlow:{ [propiedadFan(profile)]:value } };
    if (action==='temperature') { const range=allowed('temperature','targetTemperature'), number=Number(value); if (range && Number.isFinite(number) && number>=range.min && number<=range.max && Math.abs((number-range.min)/(range.step||1)-Math.round((number-range.min)/(range.step||1)))<1e-8) return { temperature:{ targetTemperature:number } }; }
    throw Object.assign(new Error('Ese control no está disponible para este dispositivo LG'), { motivo:'valor' });
}

// Esperas entre consultas tras una orden de encendido (ms): sin sondeo continuo.
const ESPERAS_TV = [2000, 3000, 5000, 8000, 12000, 15000, 15000];
export function createThinQ({ store, secret, programar = setTimeout, esperasTv = ESPERAS_TV, apiFactory = (token, country, clientId) => new ThinQApi(token, country, clientId), discoverLocal = discoverWebOs, remote = createWebOsRemote({ store, secret }), lookupMac = findLocalMac, wake = wakeTv }) {
    const perfiles = new Map(), pausados = new Map();
    let listaCache = null, pausaNube = 0, foto = [], pendiente;
    function limitar(error) {
        if (!['1314','1306'].includes(error.codigo)) return false;
        pausaNube = Date.now() + 600000;
        return true;
    }
    function lista(api) {
        if (listaCache && (Date.now()-listaCache.ts < LISTA_TTL || pausaNube > Date.now())) return listaCache.devices;
        return listRaw(api).then(devices => {
            listaCache = {ts:Date.now(), devices};
            return devices;
        });
    }
    const pausa = id => { const hasta = pausados.get(id); if (hasta > Date.now()) return true; pausados.delete(id); return false; };
    async function perfil(api, id) {
        const guardado = perfiles.get(id);
        if (guardado && Date.now() - guardado.ts < PERFIL_TTL) return guardado.body;
        const body = bodyOf(await api.asyncGetDeviceProfile(id), id);
        perfiles.set(id, { ts: Date.now(), body });
        return body;
    }
    const box = sealer(secret), stored = () => store.getSetting('thinQ');
    const cachedLocal = () => store.getSetting('webOsDevices', []);
    const launcherPrefs=()=>store.getSetting('webOsLauncherAutoStart',{});
    // Share a live, authenticated reading with the launcher. Never use a cached
    // "on" or a successful Wake-on-LAN send as proof that the TV is reachable.
    const probes=new Map(), encendidas=new Map();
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
    let vigilando = false;
    function vigilarTrasOrden(address){
        watcher.armar(address);
        if(vigilando)return;
        vigilando=true;
        let paso=0;
        const siguiente=()=>{
            if(paso>=esperasTv.length||!watcher.waiting()){vigilando=false;return}
            const timer=programar(async()=>{
                try{await watcher.tick()}catch{/* se reintenta en la siguiente espera */}
                paso++;siguiente();
            },esperasTv[paso]);
            timer?.unref?.();
        };
        siguiente();
    }
    function setAutoStart(entityId,enabled){
        const tv=cachedLocal().find(d=>d.id===entityId);
        if(!tv||typeof enabled!=='boolean')throw new Error('Configuración de inicio no válida');
        store.setSetting('webOsLauncherAutoStart',{...launcherPrefs(),[tv.id]:enabled});
        return {enabled};
    }
    const publicConfig = () => { const value=stored(); return value ? { connected:!!value.token, country:value.country || 'PA' } : { connected:false, country:'PA' }; };
    const credentials = () => { const value=stored(); return value?.token ? { ...value, token:box.open(value.token) } : null; };
    const client = () => { const cfg=credentials(); if (!cfg) throw Object.assign(new Error('Conecta LG ThinQ primero'), { motivo:'valor', codigo:'sin configurar' }); return apiFactory(cfg.token,cfg.country,cfg.clientId); };
    async function listRaw(api=client()) { try { const body=bodyOf(await api.asyncGetDeviceList()); return Array.isArray(body) ? body : Array.isArray(body?.devices) ? body.devices : []; } catch(error) { limitar(error); throw error; } }
    async function connect({ token, country='PA' }) {
        const old=credentials(), cleanToken=String(token || old?.token || '').trim(), cleanCountry=String(country || old?.country || 'PA').trim().toUpperCase();
        if (!/^thinqpat_[a-z0-9]{30,}$/i.test(cleanToken)) throw new Error('Pega un token personal válido de LG ThinQ');
        if (!COUNTRY.test(cleanCountry)) throw new Error('Selecciona el país de tu cuenta LG ThinQ');
        const clientId=old?.clientId || randomUUID(), api=apiFactory(cleanToken,cleanCountry,clientId), devices=await listRaw(api);
        store.setSetting('thinQ',{ token:box.seal(cleanToken), country:cleanCountry, clientId });
        listaCache=null; pausaNube=0; foto=[]; pendiente=null; perfiles.clear(); pausados.clear();
        return { ...publicConfig(), device_count:devices.length };
    }
    async function status() {
        if (!stored()) return { ...publicConfig(), ok:false, motivo:'valor', detalle:'LG ThinQ no está configurado', detail:'LG ThinQ no está configurado' };
        if (pausaNube > Date.now()) return { ...publicConfig(), stale:true, aviso:AVISO_LG, device_count:foto.length };
        try { const devices=await lista(client()); return { ...publicConfig(), ok:true, device_count:devices.length, detail:`${devices.length} dispositivo${devices.length===1?'':'s'} disponible${devices.length===1?'':'s'}` }; }
        catch(error) { return { ...publicConfig(), ...fallo(error) }; }
    }
    const localKey = device => String(device.address || '').trim() || `${String(device.model || '').trim().toLowerCase()}|${String(device.name || '').trim().toLowerCase()}`;
    const tvActions = [
        { id:'volume_down', control:'button', label:'Bajar volumen' }, { id:'volume_up', control:'button', label:'Subir volumen' },
        { id:'mute', control:'button', label:'Silenciar', value:true }, { id:'power_off', control:'button', label:'Apagar' },
    ];
    const tvOnline=(power,advertised)=>power==='on'||power==='awake'||(advertised && power!=='off');
    function tvView({mac,...device},power,advertised=false) {
        const online=tvOnline(power,advertised);
        // La estimación del asistente no altera el estado real ni el arranque del lanzador.
        const state=online?'En línea':power==='off'?'Apagado':power==='unknown'?'Sin confirmar':'Sin conexión';
        return {...device,online,state,remote:true,encendidoReciente:Date.now()-encendidas.get(device.id)<120000,actions:online?tvActions:[],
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
        const api=client(),devices=await lista(api);

        return Promise.all(devices.map(async device => {
            if (pausa(device.deviceId)) {
                const info = fallo(Object.assign(new Error('El dispositivo está desconectado de LG ThinQ'), { motivo:'red' }));
                return { ...normalizeDevice(device,null,null,info.detalle), ...info };
            }
            try {
                const [state,profile]=await Promise.all([api.asyncGetDeviceStatus(device.deviceId),perfil(api,device.deviceId)]);
                return normalizeDevice(device,bodyOf(state,device.deviceId),profile);
            } catch(error) {
                if (['1314','1306'].includes(error.codigo)) throw error;
                if (error.codigo === '1222') pausados.set(device.deviceId, Date.now() + PAUSA_1222);
                const info = fallo(error);
                return { ...normalizeDevice(device,null,null,info.detalle), ...info };
            }
        }));
    }
    async function diagnostico() {
        const equipos = [];
        try {
            const api = client();
            for (const device of await lista(api)) {
                const { id, name:nombre, type:tipo } = normalizeDevice(device, null);
                const profile = bodyOf(await api.asyncGetDeviceProfile(id),id);
                equipos.push({ id, nombre, tipo, escribibles:escribibles(profile) });
            }
            return { ok:true, equipos };
        } catch (e) {
            return { ok:false, equipos, error:{ codigo:e.codigo || 'sin respuesta', mensaje:fallo(e).detalle } };
        }
    }
    async function overview(){
        const anterior = () => ({items:foto, stale:true, aviso:AVISO_LG});
        async function nube() {
            if (pausaNube > Date.now()) return anterior();
            if (!pendiente) {
                const carga = cloudEntities().then(items => {
                    if (pendiente === carga) foto = items;
                    return {items};
                }, error => limitar(error) ? anterior() : {error:fallo(error)})
                    .finally(() => { if (pendiente === carga) pendiente = null; });
                pendiente = carga;
            }
            return pendiente;
        }
        const [cloud,local]=await Promise.all([nube(),localEntities()]);
        const alias = store.getSetting('equipos:alias', {});
        const devices = [...(cloud.items || []), ...local].map(d => ({ ...d, alias:alias[d.id] || [] }));
        return {devices,cloudAvailable:!cloud.error,...cloud.error,...(cloud.stale ? {stale:true,aviso:cloud.aviso} : {})};
    }
    async function entities(){
        const result=await overview();
        if(!result.cloudAvailable && !result.devices.length)throw new Error(result.detalle);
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
                encendidas.set(local.id,Date.now());
                if(launcherPrefs()[local.id]===true)vigilarTrasOrden(local.address);
                return {ok:true};
            }
            const result = await remote.act(local.address,String(action||''),value);
            if (result?.ok === false) return result;
            if(action==='power_off') encendidas.delete(local.id);
            return action === 'inputs' ? {ok:true, inputs:result.devices || []} : { ok:true };
        }
        try { return await controlNube(entity_id, action, value); }
        catch (error) { limitar(error); return fallo(error); }
    }
    async function controlNube(entity_id, action, value) {
        const api=client(), devices=await lista(api), device=devices.find(item=>item.deviceId===String(entity_id||''));
        if (!device) return fallo({ motivo:'valor', message:'El dispositivo LG ya no está disponible' });
        if (device?.deviceInfo?.deviceType!=='DEVICE_AIR_CONDITIONER') return fallo({ motivo:'valor', message:'Este dispositivo todavía no tiene controles habilitados' });

        const profile=await perfil(api,device.deviceId);
        bodyOf(await api.asyncPostDeviceControl(device.deviceId,controlPayload(profile,String(action||''),value)),device.deviceId);
        pausados.delete(device.deviceId);
        return { ok:true };
    }
    async function apps(entityId, force = false, opciones) {
        const local=cachedLocal().find(item=>item.id===String(entityId||''));
        if (!local) throw new Error('El televisor ya no está disponible');
        if (force || opciones?.iconos === false) await remote.connect(local.address, force);
        return remote.apps(local.address, opciones);
    }
    function disconnect() { store.setSetting('thinQ',null); listaCache=null; pausaNube=0; foto=[]; pendiente=null; perfiles.clear(); pausados.clear(); }
    // la app abierta en una TV encendida de la red local (para el Inicio)
    async function nowPlaying(id){const local=cachedLocal().find(d=>d.id===String(id||''));if(!local?.address||!remote.foreground)return null;return remote.foreground(local.address).catch(()=>null)}
    function volumenTV(id,n) {
        const tv=cachedLocal().find(d=>d.id===id);
        if (!tv?.address) throw Error('TV no disponible');
        return remote.volumen(tv.address,n);
    }
    return { volumenTV, publicConfig, connect, disconnect, status, diagnostico, entities, overview, tvStatus, act, apps, inputs:async entity_id => (await act({ entity_id, action:'inputs', confirmed:true })).inputs, nowPlaying, setAutoStart };
}
