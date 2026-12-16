import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {isIPv4} from 'node:net';
import {join} from 'node:path';
import {sealer} from './auth.mjs';

const BASE='http://127.0.0.1:3080/control/';
const local=ip=>isIPv4(ip)&&ip.startsWith('192.168.0.')&&!['0','255'].includes(ip.split('.')[3]);
const manageable=ip=>local(ip)&&!['192.168.0.1','192.168.0.20'].includes(ip);
const marker='! Casita Hub DNS';
const rule=ip=>'||*^$client='+ip;
const managed=(rules,ip)=>rules.findIndex((line,i)=>line===marker&&rules[i+1]===rule(ip));
export async function neighbors(){
    if(process.platform!=='win32')return [];
    const script="$ErrorActionPreference='Stop'; $idx=(Get-NetIPAddress -IPAddress 192.168.0.20).InterfaceIndex; Get-NetNeighbor -InterfaceIndex $idx -AddressFamily IPv4 | Where-Object { $_.State -in 'Reachable','Stale','Delay','Probe' } | Select-Object IPAddress,LinkLayerAddress,@{Name='active';Expression={$_.State -eq 'Reachable'}} | ConvertTo-Json -Compress";
    const {stdout}=await promisify(execFile)(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:9000});
    return stdout.trim()?[].concat(JSON.parse(stdout)):[];
}
export function createNetwork({store,secret,fetchImpl=fetch,discover=neighbors}){
    let pending,editing=false,cache,until=0;
    function inventory(){
        if(Date.now()<until)return cache;
        if(!pending)pending=discover().then(rows=>{cache=rows;until=Date.now()+10000;return rows}).catch(()=>null).finally(()=>{pending=null});
        return pending;
    }
    function devices(clients,stats,filtering,lan){
        const names=store.getSetting('networkNames',{}),rules=filtering?.user_rules||[];
        const rows=new Map();
        function add(ip,fields){
            if(local(ip))rows.set(ip,{...rows.get(ip),ip,...fields});
        }
        for(const x of clients?.auto_clients||[])add(x.ip,{name:x.name});
        for(const x of clients?.clients||[])for(const ip of x.ids||[])add(ip,{name:x.name});
        for(const x of stats?.top_clients||[])for(const [ip,count] of Object.entries(x))add(ip,{count});
        for(const x of lan||[])add(x.IPAddress,{active:x.active,mac:x.LinkLayerAddress});
        for(const line of rules)if(line.startsWith(rule(''))){
            const ip=line.slice(rule('').length);
            if(managed(rules,ip)>=0)add(ip,{});
        }
        return [...rows.values()].map(({ip,name,mac,active,count})=>{
            const key=/^([0-9A-F]{2}-){5}[0-9A-F]{2}$/i.test(mac)?mac:ip;
            const fixed={'192.168.0.1':'Router ARRIS','192.168.0.20':'PC · Casita Hub'}[ip];
            const blocked=managed(rules,ip)>=0;
            return {ip,key,name:names[key]||names[ip]||fixed||name||'Sin nombre',active,count,blocked,
                canBlock:manageable(ip)&&!!filtering&&(blocked||(!rules.includes(rule(ip))&&filtering.enabled===true))};
        }).sort((a,b)=>Number(!!b.active)-Number(!!a.active)||(b.count||0)-(a.count||0));
    }
    const box=sealer(secret);
    const saved=()=>store.getSetting('adGuardHome',null);
    const config=()=>{const data=saved();return data&&{user:data.user,password:box.open(data.password)}};
    async function call(path,credentials,body){
        if(!credentials)throw Error('Conecta AdGuard Home primero');
        let response;
        try{response=await fetchImpl(BASE+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Basic '+Buffer.from(credentials.user+':'+credentials.password).toString('base64'),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(4000)});}
        catch{throw Error('AdGuard Home no responde en esta PC. Comprueba que esté encendido.')}
        if(response.status===401||response.status===403)throw Error('AdGuard rechazó las credenciales');
        if(!response.ok)throw Error('AdGuard no pudo completar la consulta');
        if(body!==undefined)return;
        try{return await response.json()}catch{throw Error('Respuesta inesperada de AdGuard Home')}
    }
    async function connect({user,password}){
        if(!secret)throw Error('Falta la clave de cifrado de Casita Hub');
        if(typeof user!=='string'||typeof password!=='string'||!user.trim()||user.includes(':')||!password||user.length>128||password.length>512)throw Error('Introduce las credenciales de AdGuard Home');
        const estado = await call('status',{user,password});
        ultimo = {online:true,protection:estado.protection_enabled === true};
        store.setSetting('adGuardHome',{user,password:box.seal(password)});
        return {ok:true};
    }
    let ultimo;
    async function status(){
        const resultado = await consultar();
        ultimo = resultado.configured ? { online:resultado.online, protection:resultado.protection } : null;
        return resultado;
    }
    async function consultar(){
        const credentials=config();
        if(!credentials)return {configured:false};
        try{
            const [s,stats,filtering,clients,lan]=await Promise.all([call('status',credentials),call('stats',credentials).catch(()=>null),call('filtering/status',credentials).catch(()=>null),call('clients',credentials).catch(()=>null),inventory()]);
            const rows=items=>Array.isArray(items)?items.slice(0,15).flatMap(x=>Object.entries(x).map(([name,count])=>({name,count}))):[];
            return {configured:true,online:true,devices:devices(clients,stats,filtering,lan),lanAvailable:lan!==null,protection:s.protection_enabled===true,version:s.version||'',stats:stats?{queries:stats.num_dns_queries||0,blocked:stats.num_blocked_filtering||0,averageMs:Math.round((stats.avg_processing_time||0)*1000),clients:rows(stats.top_clients),domains:rows(stats.top_blocked_domains)}:null,filters:(filtering?.filters||[]).map(({id,name,enabled,rules_count})=>({id,name,enabled,rules:rules_count}))};
        }catch(e){return {configured:true,online:false,detail:e.message}}
    }
    async function protection({enabled,minutes}){
        if(typeof enabled!=='boolean'||(!enabled&&![5,15,30].includes(minutes)))throw Error('Selecciona una pausa temporal válida');
        await call('protection',config(),{enabled,duration:enabled?0:minutes*60000});
        return status();
    }
    async function device({ip,key,name,blocked,confirmed}){
        if(editing)throw Error('Hay otro cambio en curso');
        if(!local(ip))throw Error('Dirección no válida');
        editing=true;
        try{
            const current=await status();
            const target=current.devices?.find(x=>x.ip===ip&&x.key===key);
            if(!target)throw Error('Actualiza la lista y verifica el dispositivo');
            if(typeof name==='string'&&blocked===undefined){
                if(name.length>48||/[\x00-\x1f]/.test(name))throw Error('Nombre no válido');
                const names=store.getSetting('networkNames',{});
                if(name.trim())names[key]=name.trim();else delete names[key];
                store.setSetting('networkNames',names);
            }else{
                if(confirmed!==true||typeof blocked!=='boolean'||!target.canBlock||blocked&&!current.protection)throw Error('Cambio DNS no permitido');
                const credentials=config();
                const f=await call('filtering/status',credentials);
                if(f.user_rules!==null&&!Array.isArray(f.user_rules))throw Error('No se pudieron leer las reglas');
                const rules=f.user_rules||[],i=managed(rules,ip);
                if(blocked&&i<0&&!rules.includes(rule(ip)))rules.push(marker,rule(ip));
                else if(!blocked&&i>=0)rules.splice(i,2);
                else throw Error('Las reglas cambiaron. Actualiza la lista');
                await call('filtering/set_rules',credentials,{rules});
            }
        }finally{editing=false}
        return status();
    }
    return {lectura:()=>ultimo,connect,status,protection,device,disconnect:()=>{ultimo=null;store.setSetting('adGuardHome',null);return {ok:true}}};
}
