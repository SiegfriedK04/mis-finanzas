import { createHash, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';

const hash = text => createHash('sha256').update(text).digest('hex');
const normalized = text => String(text || '').trim().toLowerCase();
const sections = ['resumen','ingresos','gastos','presupuesto','compras','agenda','proyectos','dispositivos','redes','asistente','equipo-ai','uso-ia','ajustes'];
// bloques del Inicio (opción D) y lo que cada perfil puede esconder del menú y de las pestañas de cada sección
export const cards = ['proximo','casa','hoy','atender','semana','lista','equipo','meta','adguard'];
const menuSections = ['agenda','compras','hogar','finanzas','asistente'];
const hideableTabs = ['agenda','proyectos','dispositivos','redes','gastos','ingresos','presupuesto','equipo-ai','uso-ia'];
const list = (v, allowed, max = allowed.length) => Array.isArray(v) && v.length <= max && v.every(x => allowed.includes(x)) && new Set(v).size === v.length;
const invalid = () => {throw Object.assign(Error('Revisa los ajustes del perfil.'),{code:400})};
const bool = v => typeof v==='boolean';
const color = v => typeof v==='string' && /^#[a-f0-9]{6}$/i.test(v);
const fields = {
    detailed:bool, hideMoney:bool, notifications:bool, remindersHidden:bool, primary:color, secondary:color,
    mode:v=>['dark','light'].includes(v), start:v=>sections.includes(v),
    order:v=>Array.isArray(v)&&v.length===cards.length&&cards.every(c=>v.includes(c)),
    hidden:v=>list(v,cards,cards.length-1),
    menuHidden:v=>list(v,menuSections),
    // nunca todas las pestañas de una sección: la sección quedaría vacía
    tabsHidden:v=>list(v,hideableTabs)&&![['agenda','proyectos'],['dispositivos','redes'],['gastos','ingresos','presupuesto']].some(g=>g.every(x=>v.includes(x))),
    name:v=>typeof v==='string' && !!v.trim() && v.length<=32,
    photo:v=>typeof v==='string' && (!v || (v.length<65000 && /^data:image\/jpeg;base64,[a-z\d+/=]+$/i.test(v))),
    person:v=>Number.isSafeInteger(v)&&v>=0, read:v=>typeof v==='string'&&v.length<=80,
    lang:v=>['es','en'].includes(v), callMe:v=>typeof v==='string'&&!!v.trim()&&v.length<=32&&/^[\p{L}\p{N} .'-]+$/u.test(v), aiReady:bool, directExpenses:bool,
    views:v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.entries(v).every(([k,x])=>sections.includes(k)&&bool(x))
};
export function profilePatch(body){
    if(!body||Array.isArray(body)||typeof body!=='object')invalid();
    for(const [k,v] of Object.entries(body))if(!Object.hasOwn(fields,k)||!fields[k](v))invalid();
    return body;
}
export function household(store,env,auth){
    const {db,getSetting,setSetting}=store;
    const owner=normalized(env.TAILSCALE_USER), member=normalized(env.TAILSCALE_MEMBER);
    const service=normalized(env.HOME_EMAIL), host=normalized(env.TAILSCALE_HOST);
    const names={owner:'Gabriel',member:'Stephany'};
    db.exec(`
        CREATE TABLE IF NOT EXISTS hub_access(id TEXT PRIMARY KEY, profile TEXT NOT NULL, device TEXT UNIQUE,
          label TEXT, created INTEGER, seen INTEGER, blocked INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS hub_audit(id INTEGER PRIMARY KEY, profile TEXT, event TEXT, stamp INTEGER);
    `);
    const rights=()=>getSetting('memberRights',{dns:false,integrations:false,enabled:true});
    const prefs=id=>getSetting('profile:'+id,{});
    function audit(profile,event){
        db.prepare('INSERT INTO hub_audit(profile,event,stamp) VALUES(?,?,?)').run(profile,event,Date.now());
        db.exec('DELETE FROM hub_audit WHERE id <= (SELECT MAX(id)-300 FROM hub_audit)');
    }
    function person(id){
        const key='linked:'+id;
        let linked=getSetting(key);
        const people=store.people().filter(p=>p.scope==='member');
        if(!linked){
            linked=people.find(p=>normalized(p.name)===normalized(names[id]))?.id;
            if(linked)setSetting(key,linked);
        }
        return people.find(p=>p.id===linked)?.id||null;
    }
    function local(req){
        return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
            && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host||'')
            && !['tailscale-user-login','x-forwarded-host','x-forwarded-for','x-forwarded-proto'].some(k=>k in req.headers);
    }
    function access(req){
        const login=normalized(req.headers['tailscale-user-login']);
        if(!login)return local(req)&&auth.signedIn(req)?{id:'owner',provider:'password',session:auth.sessionId(req)}:null;
        if(!auth.account()||!owner||login===service||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return null;
        const ip=String(req.headers['x-forwarded-for']||'').split(',').at(-1).trim();
        if(host && (normalized(req.headers['x-forwarded-host']||req.headers.host)!==host || !isIP(ip)))return null;
        const id=login===owner?'owner':login===member&&rights().enabled?'member':null;
        if(!id)return null;
        const device=hash(login+'|'+ip);
        let row=db.prepare('SELECT * FROM hub_access WHERE device=?').get(device);
        if(row?.blocked)return null;
        const now=Date.now();
        if(!row){
            const label=(req.headers['user-agent']||'').match(/iPhone|iPad|Android|Windows|Macintosh|Linux/i)?.[0]||'Equipo';
            row={id:randomUUID(),seen:now};
            db.prepare('INSERT INTO hub_access(id,profile,device,label,created,seen) VALUES(?,?,?,?,?,?)').run(row.id,id,device,label,now,now);
            audit(id,'Acceso privado desde '+label);
        }else if(now-row.seen>60000){
            if(now-row.seen>3600000)audit(id,'Acceso privado desde '+row.label);
            db.prepare('UPDATE hub_access SET seen=? WHERE id=?').run(now,row.id);
        }
        return {id,provider:'tailscale',session:row.id};
    }
    function describe(actor){
        const {id}=actor,admin=id==='owner',preferences=prefs(id);
        return {...actor,admin,user:preferences.name||names[id],personId:person(id),preferences,
            dns:admin||rights().dns,integrations:admin||rights().integrations};
    }
    function security(actor){
        const admin=actor.id==='owner';
        const activity=db.prepare('SELECT profile,event,stamp FROM hub_audit WHERE profile=? OR ?=1 ORDER BY id DESC LIMIT 25').all(actor.id,+admin);
        const devices=db.prepare('SELECT id,profile,label,seen,blocked FROM hub_access WHERE profile=? OR ?=1 ORDER BY seen DESC').all(actor.id,+admin);
        return {devices,activity,locals:admin?auth.sessions():[],...(admin?{owner,member,service,permissions:rights(),
            linked:{owner:person('owner'),member:person('member')}}:{})};
    }
    function manage(actor,b){
        if(actor.id!=='owner'||b.confirmed!==true)invalid();
        if(b.permissions){
            const {enabled,dns,integrations}=b.permissions;
            if(![enabled,dns,integrations].every(bool))invalid();
            setSetting('memberRights',{enabled,dns,integrations});
            audit(actor.id,'Permisos de Stephany actualizados');
        }else if(b.linked){
            const pair=[b.linked.owner,b.linked.member],people=store.people();
            if(pair[0]===pair[1]||!pair.every(id=>people.some(p=>p.id===id&&p.scope==='member')))invalid();
            setSetting('linked:owner',pair[0]);setSetting('linked:member',pair[1]);
            audit(actor.id,'Perfiles financieros vinculados');
        }else if(typeof b.device==='string'&&b.device!==actor.session && bool(b.blocked)){
            if(b.local){if(!b.blocked||!auth.revoke(b.device))invalid()}
            else if(!db.prepare('UPDATE hub_access SET blocked=? WHERE id=?').run(+b.blocked,b.device).changes)invalid();
            audit(actor.id,b.blocked?'Acceso de un equipo revocado':'Equipo habilitado');
        }else invalid();
        return security(actor);
    }
    function save(actor,b){
        const next={...prefs(actor.id),...profilePatch(b)};
        setSetting('profile:'+actor.id,next);
        return next;
    }
    // los atajos del iPhone no pasan por access(): esto les aplica el mismo corte cuando se desactiva a la miembro
    const allowed=profile=>profile!=='member'||rights().enabled!==false;
    return {local,access,describe,save,manage,security,audit,allowed};
}
