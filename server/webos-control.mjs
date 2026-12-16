import { randomUUID } from 'node:crypto';
import { isIPv4, createConnection } from 'node:net';
import WebSocket from 'ws';
import https from 'node:https';
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { sealer } from './auth.mjs';

const PRIVATE_V4 = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)\d{1,3}\.\d{1,3}$/;
const PERMISSIONS = [
    'LAUNCH', 'LAUNCH_WEBAPP', 'APP_TO_APP', 'CLOSE', 'CONTROL_AUDIO', 'CONTROL_POWER',
    'READ_APP_STATUS', 'READ_INSTALLED_APPS', 'READ_RUNNING_APPS', 'READ_POWER_STATE',
    'WRITE_NOTIFICATION_TOAST', 'READ_INPUT_DEVICE_LIST', 'CONTROL_INPUT_TV',
];
const REGISTER = {
    type: 'register',
    payload: {
        forcePairing: false,
        pairingType: 'PROMPT',
        manifest: {
            manifestVersion: 1,
            appVersion: '1.0',
            permissions: PERMISSIONS,
        },
    },
};

function messageData(event) {
    const raw = event?.data ?? event;
    return JSON.parse(typeof raw === 'string' ? raw : Buffer.from(raw).toString('utf8'));
}

const exec = promisify(execFile);
export function normalizeMac(value) {
    const mac=String(value||'').replace(/[:-]/g,'').toLowerCase();
    return /^[0-9a-f]{12}$/.test(mac) && mac!=='000000000000' && mac!=='ffffffffffff' && !(parseInt(mac.slice(0,2),16)&1) ? mac : null;
}
export async function findLocalMac(address) {
    if (!isIPv4(address) || !PRIVATE_V4.test(address)) return null;
    try {
        const {stdout}=await exec('arp',['-a',address],{windowsHide:true,timeout:3000});
        for(const line of stdout.split(/\r?\n/)){
            const fields=line.trim().split(/\s+/);
            if(fields[0]===address) return normalizeMac(fields[1]);
        }
    } catch {}
    return null;
}
export function magicPacket(mac) {
    const valid=normalizeMac(mac);
    if(!valid) throw new Error('No se conoce la dirección MAC de esta TV.');
    return Buffer.concat([Buffer.alloc(6,255),...Array(16).fill(Buffer.from(valid,'hex'))]);
}
export async function wakeTv(address,mac) {
    const packet=magicPacket(mac), targets=new Set(['255.255.255.255']);
    const number=ip=>ip.split('.').reduce((n,x)=>(n*256+Number(x))>>>0,0);
    const ip=n=>[24,16,8,0].map(shift=>(n>>>shift)&255).join('.');
    for(const interfaces of Object.values(networkInterfaces())) for(const iface of interfaces||[]){
        if(iface.family!=='IPv4'||iface.internal)continue;
        const mask=number(iface.netmask), own=number(iface.address);
        if((number(address)&mask)===(own&mask)) targets.add(ip((own|~mask)>>>0));
    }
    const socket=createSocket('udp4');
    try {
        await new Promise((resolve,reject)=>{socket.once('error',reject);socket.bind(0,()=>{socket.removeListener('error',reject);resolve()})});
        socket.setBroadcast(true);
        for(let i=0;i<3;i++) for(const target of targets) await new Promise((resolve,reject)=>socket.send(packet,9,target,error=>error?reject(error):resolve()));
    } finally {socket.close()}
}
// Solo acepta recursos de la propia TV emparejada; nunca descarga una URL arbitraria.
export async function readTvIcon(address, rawUrl, fingerprint) {
    if(!fingerprint||!isIPv4(address)||!PRIVATE_V4.test(address))return null;
    let url;try{url=new URL(rawUrl)}catch{return null}
    if(url.protocol!=='https:'||url.hostname!==address||url.port!=='3001'||url.username||url.password||url.search||!/^\/resources\/[a-f0-9]{40}\/[a-z0-9_.-]+$/i.test(url.pathname))return null;
    return new Promise(resolve=>{
        let done=false,verified=false;const finish=x=>{if(!done){done=true;resolve(x)}};
        const req=https.get(url,{rejectUnauthorized:false,agent:false,timeout:3500},res=>{
            if(!verified||res.statusCode!==200){res.destroy();return finish(null)}
            const chunks=[];let size=0;
            res.on('data',chunk=>{size+=chunk.length;if(size>400_000){res.destroy();finish(null)}else chunks.push(chunk)});
            res.on('end',()=>{
                const data=Buffer.concat(chunks);
                const type=data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'image/png':
                    data.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))?'image/jpeg':
                    data.subarray(0,4).toString()==='RIFF'&&data.subarray(8,12).toString()==='WEBP'?'image/webp':null;
                finish(type?'data:'+type+';base64,'+data.toString('base64'):null);
            });
            res.on('error',()=>finish(null));
        });
        req.on('socket',socket=>socket.once('secureConnect',()=>{
            verified=socket.getPeerCertificate()?.fingerprint256===fingerprint;
            if(!verified)req.destroy();
        }));
        req.on('error',()=>finish(null));req.on('timeout',()=>{req.destroy();finish(null)});
    });
}
export function createWebOsRemote({ store, secret, WebSocketImpl = WebSocket, timeout = 45000, requestTimeout = 9000 } = {}) {
    const sessions = new Map(), waiters = new Map(), volumeQueues = new Map(), box = sealer(secret);
    const keys = () => store.getSetting('webOsClientKeys', {});
    // Una TV puede ofrecer TLS incluso si aún no se autorizó el emparejamiento.
    const tlsDevices = () => store.getSetting('webOsTlsDevices', {});
    const validAddress = address => {
        const value = String(address || '').trim();
        if (!isIPv4(value) || !PRIVATE_V4.test(value)) throw new Error('La dirección del televisor no pertenece a la red local');
        return value;
    };
    function mantener(socket, encendida) {
        if (!socket) return;
        clearInterval(socket.latido);
        if (!encendida || !socket.ping) return;
        socket.latido = setInterval(() => {
            if (socket.readyState !== 1) return mantener(socket, false);
            try { socket.ping(); } catch { close(socket); }
        }, 25000);
        socket.latido.unref?.();
    }
    const transporte = mensaje => Object.assign(new Error(mensaje), { transporte:true });
    function close(socket) {
        mantener(socket, false);
        try { socket?.close(); } catch { /* already closed */ }
    }
    function attempt(address, secure, force = false, background = false) {
        return new Promise((resolve, reject) => {
            const saved = keys()[address], fingerprint = saved?.fingerprint;
            const clientKey = force ? null : typeof saved === 'string' ? saved : box.open(saved?.key);
            const socket = new WebSocketImpl(`${secure ? 'wss' : 'ws'}://${address}:${secure ? 3001 : 3000}`, {
                handshakeTimeout: 4500, ...(secure ? { rejectUnauthorized: false } : {}),
            });
            let opened = false, settled = false, peer = null;
            const timer = setTimeout(() => fail('La TV no respondió al emparejamiento. Acepta la solicitud en pantalla.'), background ? Math.min(timeout, 3500) : timeout);
            function fail(message, transport = !opened) {
                if (settled) return;
                settled = true; clearTimeout(timer); close(socket);
                reject(Object.assign(new Error(message), { transport }));
            }
            socket.on('upgrade', response => { peer = response.socket.getPeerCertificate?.()?.fingerprint256 || null; });
            socket.on('open', () => {
                if (settled) return;
                opened = true;
                if (secure) {
                    try {
                        const devices = tlsDevices();
                        if (!devices[address]) store.setSetting('webOsTlsDevices', { ...devices, [address]: true });
                    } catch { return fail('No se pudo guardar la conexión segura de la TV.'); }
                }
                if (secure && (!peer || (fingerprint && peer !== fingerprint && !force))) {
                    return fail('El certificado de la TV cambió. Verifica la IP y vuelve a emparejar.', false);
                }
                socket.send(JSON.stringify({ ...REGISTER, id: 'register_0', payload: {
                    ...REGISTER.payload, forcePairing: force, ...(clientKey ? { 'client-key': clientKey } : {}),
                } }));
            });
            socket.on('message', raw => {
                try {
                    const data = messageData(raw);
                    if (data.type === 'registered' && !settled) {
                        const key = data.payload?.['client-key'] || clientKey;
                        if (!key) return fail('webOS no entregó una clave de emparejamiento.', false);
                        if(key!==clientKey||!saved?.key||saved.fingerprint!==peer) store.setSetting('webOsClientKeys', { ...keys(), [address]: { key: box.seal(key), fingerprint: peer, secure } });
                        socket.registered = true; settled = true; clearTimeout(timer);
                        sessions.set(address, socket); resolve(socket);
                    } else if (background && data.id === 'register_0' && data.payload?.pairingType) {
                        fail('El control webOS requiere autorización manual.', false);
                    } else if (data.type === 'error' && data.id === 'register_0') {
                        fail('La TV rechazó el emparejamiento. Revisa la autorización o vuelve a emparejar.', false);
                    } else if (socket.requests?.has(data.id)) {
                        const request = socket.requests.get(data.id); socket.requests.delete(data.id);
                        if (data.type === 'error' || data.payload?.returnValue === false) request.reject(new Error(data.error || data.payload?.errorText || 'webOS rechazó la acción'));
                        else request.resolve(data.payload ?? {});
                    }
                } catch { /* ignore malformed events */ }
            });
            socket.on('error', () => fail(`No se pudo conectar al puerto ${secure ? 3001 : 3000} de la TV`));
            socket.on('close', () => {
                mantener(socket, false);
                if (sessions.get(address) === socket) sessions.delete(address);
                for (const request of socket.requests?.values() || []) {
                    if (request.apagadoEnviado) request.resolve({ returnValue:true });
                    else request.reject(transporte('La TV cerró la conexión'));
                }
                socket.requests?.clear();
                fail('La TV cerró la conexión antes de autorizar el control');
            });
        });
    }
    async function connect(rawAddress, force = false, background = false) {
        const address = validAddress(rawAddress), current = sessions.get(address);
        if (waiters.has(address)) return waiters.get(address);
        if (!force && current?.readyState === 1 && current.registered) return current;
        if (force) { close(current); sessions.delete(address); }
        const pending = (async () => {
            try { return await attempt(address, true, force, background); }
            catch (error) {
                if (!error.transport) throw error;
                const saved = keys()[address];
                if (saved?.secure || saved?.fingerprint || tlsDevices()[address]) {
                    throw new Error('La TV no respondió por conexión segura');
                }
                return attempt(address, false, force, background);
            }
        })().finally(() => waiters.delete(address));
        waiters.set(address, pending);
        return pending;
    }
    async function request(rawAddress, uri, payload = {}, background = false, reintentar = true) {
        const address = validAddress(rawAddress);
        const socket = await connect(address, false, background), id = `req_${randomUUID()}`;
        socket.requests ||= new Map();
        try {
            return await new Promise((resolve, reject) => {
                const timer = setTimeout(() => { socket.requests.delete(id); reject(transporte('La TV tardó demasiado en responder')); }, background ? Math.min(3000, requestTimeout) : requestTimeout);
                socket.requests.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
                const fallo = error => {
                    if (!socket.requests.has(id)) return;
                    if (!error) {
                        if (uri === 'ssap://system/turnOff') socket.requests.get(id).apagadoEnviado = true;
                        return;
                    }
                    const solicitud = socket.requests.get(id);
                    socket.requests.delete(id);
                    solicitud.reject(transporte('No se pudo enviar la acción a la TV'));
                };
                try { socket.send(JSON.stringify({ id, type:'request', uri, payload }), fallo); }
                catch (error) { fallo(error); }
            });
        } catch (error) {
            if (!error.transporte) throw error;
            if (sessions.get(address) === socket) sessions.delete(address);
            close(socket);
            if (!reintentar) throw error;
            return request(address, uri, payload, background, false);
        }
    }
    async function powerState(rawAddress) {
        const address=validAddress(rawAddress), saved=keys()[address];
        if(!saved)return 'unknown';
        const socket=sessions.get(address);
        if(!socket?.registered||socket.readyState!==1){
            const reachable=await new Promise(resolve=>{
                let finished=false;
                const test=createConnection({host:address,port:saved?.secure===false?3000:3001});
                const done=ok=>{if(!finished){finished=true;test.destroy();resolve(ok)}};
                test.setTimeout(450,()=>done(false));test.once('error',()=>done(false));test.once('connect',()=>done(true));
            });
            if(!reachable)return 'unreachable';
        }
        try {
            const result=await request(address,'ssap://com.webos.service.tvpower/power/getPowerState',{},true);
            const state=String(result.state||'').trim().toLowerCase();
            mantener(sessions.get(address), ['active','screen on','on','power on'].includes(state));
            if(['suspend','active standby','power off','off','standby'].includes(state))return 'off';
            if(['active','screen on','on','power on'].includes(state))return 'on';
            // Reachable for controls, but not an off-on transition for the launcher.
            if(['screen off','screen saver','screensaver'].includes(state))return 'awake';
            // webOS contestó por la sesión registrada aunque el firmware no indique el modo.
            return result.returnValue===true ? 'awake' : 'unknown';
        } catch(error) {
            mantener(sessions.get(address), false);
            return 'unknown';
        }
    }
    // la app abierta en la TV, solo si ya hay una sesión emparejada abierta: nunca abre una conexión nueva ni pide permiso
    const titles = new Map();
    async function foreground(rawAddress) {
        const address = validAddress(rawAddress), socket = sessions.get(address);
        if (!socket?.registered || socket.readyState !== 1) return null;
        const info = await request(address, 'ssap://com.webos.applicationManager/getForegroundAppInfo', {}, true);
        const id = String(info?.appId || '');
        if (!id) return null;
        let cached = titles.get(address);
        if (!cached || Date.now() - cached.at > 3600e3) {
            const list = await request(address, 'ssap://com.webos.applicationManager/listLaunchPoints', {}, true).catch(() => ({}));
            cached = { at: Date.now(), names: new Map((list.launchPoints || []).map(app => [app.id, app.title])) };
            titles.set(address, cached);
        }
        const fallback = /livetv/i.test(id) ? 'TV en vivo' : /hdmi(\d)/i.test(id) ? 'HDMI ' + id.match(/hdmi(\d)/i)[1] : /home|launcher/i.test(id) ? 'Inicio de la TV' : id.split('.').pop();
        return { id, name: cached.names.get(id) || fallback };
    }
    async function launchCasita(address){return request(address,'ssap://system.launcher/launch',{id:'com.casita.hub.launcher'},true)}
    async function apps(address, { iconos = true } = {}) {
        let result;
        try { result = await request(address, 'ssap://com.webos.applicationManager/listLaunchPoints'); }
        catch { result = await request(address, 'ssap://com.webos.applicationManager/listApps'); }
        const list = [...new Map((result.launchPoints || result.apps || []).filter(app => app.id && app.title && !app.systemApp && app.visible !== false).map(app => [app.id, app])).values()]
            .map(app => ({ id: app.id, name: app.title, icons:[app.extraLargeIcon,app.largeIcon,app.mediumLargeIcon,app.icon].filter(Boolean) }))
            .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        if (!iconos) return list.map(({id,name}) => ({id,name}));
        return Promise.all(list.map(async ({id,name,icons})=>{
            let best=null,score=0;
            for(const url of [...new Set(icons)]){
                const icon=await readTvIcon(address,url,keys()[address]?.fingerprint);
                if(!icon)continue;
                const raw=Buffer.from(icon.split(',')[1],'base64');
                let quality=1;
                if(icon.startsWith('data:image/png')&&raw.length>=24){
                    const w=raw.readUInt32BE(16),h=raw.readUInt32BE(20);
                    quality=Math.min(w,h)*(w===h?10:Math.min(w,h)/Math.max(w,h));
                }
                if(quality>score){best=icon;score=quality}
                if(score>=1920)break;
            }
            return {id,name,icon:best};
        }));
    }
    async function act(address, action, value) {
        if (action === 'volume_up' || action === 'volume_down') {
            const previous=volumeQueues.get(address)||Promise.resolve();
            const next=previous.catch(()=>{}).then(async()=>{
                const status=await request(address,'ssap://audio/getVolume');
                const current=status.volume ?? status.volumeStatus?.volume;
                if(!Number.isFinite(current)) throw new Error('No se pudo consultar el volumen de la TV');
                return request(address,'ssap://audio/setVolume',{volume:Math.max(0,Math.min(100,current+(action==='volume_up'?5:-5)))});
            });
            volumeQueues.set(address,next);
            try{return await next;}finally{if(volumeQueues.get(address)===next)volumeQueues.delete(address);}
        }
        if (action === 'mute') return request(address, 'ssap://audio/setMute', { mute: !!value });
        if (action === 'power_off') {
            mantener(sessions.get(validAddress(address)), false);
            return request(address, 'ssap://system/turnOff');
        }
        if (action === 'inputs') return request(address, 'ssap://tv/getExternalInputList');
        if (action === 'switch_input') {
            if (!/^HDMI_[1-9]\d?$/.test(String(value))) throw new Error('Entrada HDMI no válida');
            return request(address, 'ssap://tv/switchInput', { inputId: String(value) });
        }
        if (action === 'launch') {
            if (!String(value || '').trim()) throw new Error('Selecciona una aplicación de la TV');
            return request(address, 'ssap://system.launcher/launch', { id: String(value) });
        }
        if (action === 'open_url') {
            let target;
            try { target = new URL(String(value || '')); } catch { throw new Error('Escribe un enlace válido que comience con https://'); }
            if (!['http:', 'https:'].includes(target.protocol)) throw new Error('Solo se permiten enlaces web');
            return request(address, 'ssap://system.launcher/open', { target: target.href });
        }
        throw new Error('Ese control no está disponible para el televisor');
    }
    async function volumen(address,n) {
        if (n===undefined) {
            const r=await request(address,'ssap://audio/getVolume');
            return r.volume ?? r.volumeStatus?.volume;
        }
        if (!Number.isInteger(n) || n<0 || n>100) throw Error('Volumen inválido');
        return request(address,'ssap://audio/setVolume',{volume:n});
    }
    return { volumen, connect, apps, act, powerState, launchCasita, foreground };
}
