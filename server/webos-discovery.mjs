import dgram from 'node:dgram';
import { isIPv4 } from 'node:net';
import { createHash } from 'node:crypto';

const SEARCH_TARGETS = ['urn:lge-com:service:webos-second-screen:1', 'urn:schemas-upnp-org:device:MediaRenderer:1', 'ssdp:all'];

function headersOf(message) {
    const headers={};
    for (const line of message.toString('utf8').split(/\r?\n/).slice(1)) {
        const at=line.indexOf(':');
        if (at>0) headers[line.slice(0,at).trim().toLowerCase()]=line.slice(at+1).trim();
    }
    return headers;
}
function privateAddress(host) {
    return isIPv4(host) && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(host);
}
function privateLocation(value) {
    try {
        const url=new URL(value);
        const host=url.hostname;
        return url.protocol==='http:' && (privateAddress(host)||host.endsWith('.local')) ? url.href : null;
    } catch { return null; }
}
function text(xml,tag) { return String(xml||'').match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`,'i'))?.[1]?.trim() || ''; }

export async function discoverWebOs({ timeout=2600, socketFactory=()=>dgram.createSocket({type:'udp4',reuseAddr:true}), fetchImpl=fetch }={}) {
    const socket=socketFactory(), found=new Map();
    return await new Promise(resolve => {
        const finish=async()=>{
            try{socket.close()}catch{/* already closed */}
            const devices=[];
            for(const item of found.values()){
                let name=item.name||'Televisor LG webOS', model=item.model||'';
                for(const location of item.locations){
                    try{
                        const response=await fetchImpl(location,{signal:AbortSignal.timeout(1800),redirect:'error'});
                        if(response.ok){
                            const xml=await response.text(), candidate=text(xml,'modelName')||text(xml,'modelNumber');
                            name=text(xml,'friendlyName')||name;
                            if(candidate && !/^(LG TV|LG Smart TV)$/i.test(candidate))model=candidate;
                            else if(!model)model=candidate;
                        }
                    }catch{/* bastan los datos del descubrimiento */}
                }
                // La dirección local es la identidad estable del televisor. Algunos modelos
                // responden con varios USN y eso no debe crear tarjetas duplicadas.
                devices.push({id:`webos:${createHash('sha256').update(item.address).digest('hex').slice(0,20)}`,name,model,address:item.address,type:'DEVICE_TV',type_name:'Televisor webOS',source:'local',online:true,state:'En línea',readings:[{label:'Conexión',value:'Red local'},{label:'Dirección',value:item.address}],actions:[]});
            }
            resolve(devices.sort((a,b)=>a.name.localeCompare(b.name,'es')));
        };
        const timer=setTimeout(finish,timeout);
        socket.on('message',(message,remote)=>{
            if(!privateAddress(remote.address) || !/^HTTP\/1\.[01] 200(?: |\r?\n)/i.test(message.toString('utf8')))return;
            const h=headersOf(message), haystack=`${h.server||''} ${h.st||''} ${h.usn||''} ${h.location||''}`.toLowerCase();
            if(!/(webos|lge|lg smart tv|lg tv)/.test(haystack))return;
            const location=privateLocation(h.location), key=remote.address, previous=found.get(key);
            const item=previous||{usn:h.usn,address:remote.address,locations:new Set(),name:'',model:''};
            if(location)item.locations.add(location);
            item.name=item.name||h['device-name']||'';item.model=item.model||h['model-name']||'';
            found.set(key,item);
        });
        socket.on('error',()=>{clearTimeout(timer);finish()});
        socket.bind(0,()=>{
            try{socket.setBroadcast(true);socket.setMulticastTTL(2)}catch{/* platform default */}
            for(const st of SEARCH_TARGETS){const data=Buffer.from(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: ${st}\r\n\r\n`);socket.send(data,1900,'239.255.255.250');}
        });
    });
}
