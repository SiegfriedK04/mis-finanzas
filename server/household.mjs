import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';

const hash = text => createHash('sha256').update(text).digest('hex');
const normalized = text => String(text || '').trim().toLowerCase();
const sections = ['resumen','ingresos','gastos','presupuesto','compras','agenda','proyectos','dispositivos','redes','asistente','equipo-ai','uso-ia','ajustes'];
// bloques del Inicio (opción D) y lo que cada perfil puede esconder del menú y de las pestañas de cada sección
const previousCards = ['proximo','casa','hoy','atender','semana','lista','equipo','meta','adguard'];
export const cards = [...previousCards,'sonando','pagos','biblioteca'];
const menuSections = ['agenda','compras','hogar','finanzas','entretenimiento','asistente'];
const bottomSections = ['inicio','mas','ajustes','administrador',...menuSections.filter(id=>id!=='asistente')];
const hideableTabs = ['agenda','proyectos','dispositivos','redes','gastos','ingresos','presupuesto','equipo-ai','uso-ia'];
const list = (v, allowed, max = allowed.length) => Array.isArray(v) && v.length <= max && v.every(x => allowed.includes(x)) && new Set(v).size === v.length;
const invalid = () => {throw Object.assign(Error('Revisa los ajustes del perfil.'),{code:400})};
const bool = v => typeof v==='boolean';
const color = v => typeof v==='string' && /^#[a-f0-9]{6}$/i.test(v);
const fields = {
    detailed:bool, hideMoney:bool, notifications:bool, remindersHidden:bool, primary:color, secondary:color,
    mode:v=>['dark','light'].includes(v), start:v=>sections.includes(v),
    order:v=>[cards,previousCards].some(keys=>list(v,keys)&&v.length===keys.length),
    hidden:v=>list(v,cards,cards.length-1),
    widths:v=>v && typeof v==='object' && !Array.isArray(v) &&
        Object.entries(v).every(([key,width])=>cards.includes(key)&&[1,2,3,4].includes(width)),
    compact:bool,
    bottom:v=>list(v,bottomSections,4)&&v.length===4,
    menuHidden:v=>list(v,menuSections),
    // nunca todas las pestañas de una sección: la sección quedaría vacía
    tabsHidden:v=>list(v,hideableTabs)&&![['agenda','proyectos'],['dispositivos','redes'],['gastos','ingresos','presupuesto']].some(g=>g.every(x=>v.includes(x))),
    name:v=>typeof v==='string' && !!v.trim() && v.length<=32,
    photo:v=>typeof v==='string' && (!v || (v.length<65000 && /^data:image\/jpeg;base64,[a-z\d+/=]+$/i.test(v))),
    person:v=>Number.isSafeInteger(v)&&v>=0, read:v=>typeof v==='string'&&v.length<=80,
    lang:v=>['es','en'].includes(v), callMe:v=>typeof v==='string'&&!!v.trim()&&v.length<=32&&/^[\p{L}\p{N} .'-]+$/u.test(v), aiReady:bool, directExpenses:bool,
    views:v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.entries(v).every(([k,x])=>sections.includes(k)&&bool(x))
};
// Vista propia del teléfono (pantallas de menos de 820 px): los mismos campos del menú y del Inicio. null = la misma que la computadora.
export const phoneFields = ['start','order','hidden','menuHidden','tabsHidden'];
fields.phone = v => v === null || (!!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, x]) => phoneFields.includes(k) && fields[k](x)));
export function profilePatch(body){
    if(!body||Array.isArray(body)||typeof body!=='object')invalid();
    for(const [k,v] of Object.entries(body))if(!Object.hasOwn(fields,k)||!fields[k](v))invalid();
    return body;
}
const DAY=86400e3, PENDING_MS=15*60e3;
// Equipos de Tailscale: antes se identificaban por hash(login|IP), que cualquiera podía falsificar. Desde la versión con
// aprobación, cada fila guarda el hash de una cookie aleatoria; las filas antiguas no tienen cookie y se descartan.
function migrateAccess(db){
    const cols=db.prepare('PRAGMA table_info(hub_access)').all().map(c=>c.name);
    if(cols.includes('approved'))return;
    db.exec(`ALTER TABLE hub_access ADD COLUMN approved INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE hub_access ADD COLUMN code TEXT;
        ALTER TABLE hub_access ADD COLUMN login TEXT;
        ALTER TABLE hub_access ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE hub_access ADD COLUMN refreshed INTEGER;
        DELETE FROM hub_access;`);
    db.prepare('INSERT INTO hub_audit(profile,event,stamp) VALUES(?,?,?)').run('owner','Acceso por equipo aprobado activado: los equipos se aprueban de nuevo',Date.now());
}
// Solo para pruebas y para la recuperación local: registra un equipo ya aprobado y devuelve su cookie.
export function enrollDevice(db,{login,profile,label='Prueba'}){
    const token=randomBytes(32).toString('base64url'),now=Date.now();
    db.prepare('INSERT INTO hub_access(id,profile,device,label,created,seen,blocked,approved,login,tries,refreshed) VALUES(?,?,?,?,?,?,0,1,?,0,?)')
        .run(randomUUID(),profile,hash('device:'+token),label,now,now,hash(normalized(login)),now);
    return 'ch_device='+token;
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
    migrateAccess(db);
    const rights=()=>getSetting('memberRights',{dns:false,integrations:false,enabled:true});
    const prefs=id=>getSetting('profile:'+id,{});
    // 90 días de actividad (tope de 5000 filas): un intruso no puede borrar su rastro con unas cuantas peticiones
    function audit(profile,event){
        const now=Date.now();
        db.prepare('INSERT INTO hub_audit(profile,event,stamp) VALUES(?,?,?)').run(profile,event,now);
        db.prepare('DELETE FROM hub_audit WHERE stamp < ? OR id <= (SELECT MAX(id)-5000 FROM hub_audit)').run(now-90*DAY);
    }
    // avisos repetidos (login desconocido, cookie inválida) a lo sumo uno cada 10 minutos por motivo
    const noisy=new Map();
    function auditOnce(key,profile,event){
        const now=Date.now();
        if((noisy.get(key)||0)>now)return;
        if(noisy.size>200)noisy.clear();
        noisy.set(key,now+10*60e3);
        audit(profile,event);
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
    // Tailscale Serve agrega Tailscale-User-Login, pero cualquier programa de esta PC puede escribir esa cabecera al
    // conectarse a 127.0.0.1. Por eso la cabecera sola no basta: cada equipo guarda una cookie aleatoria (ch_device) y
    // Gabriel lo aprueba una vez con el código que muestra la pantalla. Sin cookie aprobada no hay acceso.
    function identify(req){
        const login=normalized(req.headers['tailscale-user-login']);
        if(!login||!auth.account()||!owner||login===service||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return null;
        if(host && normalized(req.headers['x-forwarded-host']||req.headers.host)!==host)return null;
        const id=login===owner?'owner':login===member&&rights().enabled?'member':null;
        if(!id){auditOnce('desconocido:'+hash(login).slice(0,12),'owner','Intento de acceso con una cuenta no autorizada');return null}
        return {id,login};
    }
    const tokenOf=req=>/(?:^|;\s*)ch_device=([\w-]{40,})/.exec(req.headers.cookie||'')?.[1]||null;
    const deviceCookie=(token,maxAge=400*86400)=>`ch_device=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
    const rowOf=req=>{const t=tokenOf(req);return t?db.prepare('SELECT * FROM hub_access WHERE device=?').get(hash('device:'+t)):null};
    function access(req){
        const who=identify(req);
        if(!who)return local(req)&&auth.signedIn(req)?{id:'owner',provider:'password',session:auth.sessionId(req)}:null;
        const row=rowOf(req);
        if(!row)return null;
        if(row.login!==hash(who.login)||row.profile!==who.id){auditOnce('ajena:'+row.id,who.id,'Cookie de otro perfil rechazada');return null}
        if(row.blocked||!row.approved)return null;
        const now=Date.now();
        if(now-row.seen>60000){
            if(now-row.seen>3600000)audit(who.id,'Acceso privado desde '+row.label);
            db.prepare('UPDATE hub_access SET seen=? WHERE id=?').run(now,row.id);
        }
        return {id:who.id,provider:'tailscale',session:row.id};
    }
    // Para la pantalla «Esperando aprobación»: un equipo identificado por Tailscale pero sin cookie aprobada recibe una
    // cookie nueva y un código de 4 dígitos. Como mucho 10 solicitudes abiertas; vencen a los 15 minutos.
    function request(req){
        const who=identify(req);
        if(!who)return null;
        const now=Date.now(),row=rowOf(req);
        db.prepare('DELETE FROM hub_access WHERE approved=0 AND blocked=0 AND created<?').run(now-PENDING_MS);
        if(row&&row.login===hash(who.login)&&row.profile===who.id){
            if(row.blocked)return {blocked:true};
            if(!row.approved)return {pending:{code:row.code,label:row.label,expires:row.created+PENDING_MS}};
        }
        const open=db.prepare('SELECT id FROM hub_access WHERE approved=0 AND blocked=0 ORDER BY created').all();
        for(const old of open.slice(0,Math.max(0,open.length-9)))db.prepare('DELETE FROM hub_access WHERE id=?').run(old.id);
        const token=randomBytes(32).toString('base64url'),code=String(randomInt(0,10000)).padStart(4,'0');
        const label=(req.headers['user-agent']||'').match(/iPhone|iPad|Android|Windows|Macintosh|Linux/i)?.[0]||'Equipo';
        db.prepare('INSERT INTO hub_access(id,profile,device,label,created,seen,blocked,approved,code,login,tries) VALUES(?,?,?,?,?,?,0,0,?,?,0)')
            .run(randomUUID(),who.id,hash('device:'+token),label,now,now,code,hash(who.login));
        auditOnce('pide:'+who.id,who.id,'Equipo nuevo pide acceso ('+label+')');
        return {pending:{code,label,expires:now+PENDING_MS},cookie:deviceCookie(token),created:{profile:who.id,label,code}};
    }
    // renueva la cookie de un equipo aprobado una vez al mes (Safari y Chrome la guardan como mucho 400 días)
    function refresh(req,actor){
        if(actor?.provider!=='tailscale')return null;
        const row=db.prepare('SELECT refreshed FROM hub_access WHERE id=?').get(actor.session);
        if(!row||Date.now()-(row.refreshed||0)<30*DAY)return null;
        db.prepare('UPDATE hub_access SET refreshed=? WHERE id=?').run(Date.now(),actor.session);
        return deviceCookie(tokenOf(req));
    }
    function describe(actor){
        const {id}=actor,admin=id==='owner',preferences=prefs(id);
        return {...actor,admin,user:preferences.name||names[id],personId:person(id),preferences,
            dns:admin||rights().dns,integrations:admin||rights().integrations};
    }
    function security(actor){
        const admin=actor.id==='owner';
        const activity=db.prepare('SELECT profile,event,stamp FROM hub_audit WHERE profile=? OR ?=1 ORDER BY id DESC LIMIT 25').all(actor.id,+admin);
        db.prepare('DELETE FROM hub_access WHERE approved=0 AND blocked=0 AND created<?').run(Date.now()-PENDING_MS);
        const devices=db.prepare('SELECT id,profile,label,created,seen,blocked,approved FROM hub_access WHERE profile=? OR ?=1 ORDER BY approved, seen DESC').all(actor.id,+admin)
            .map(d=>({...d,blocked:!!d.blocked,approved:!!d.approved}));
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
        }else if(typeof b.approve==='string'){
            const row=db.prepare('SELECT * FROM hub_access WHERE id=? AND approved=0 AND blocked=0 AND created>=?').get(b.approve,Date.now()-PENDING_MS);
            if(!row)throw Object.assign(Error('Esa solicitud ya no existe. Recarga la página en el equipo nuevo.'),{code:400});
            if(String(b.code||'').replace(/\D/g,'')!==row.code){
                if(row.tries>=2)db.prepare('DELETE FROM hub_access WHERE id=?').run(row.id);
                else db.prepare('UPDATE hub_access SET tries=tries+1 WHERE id=?').run(row.id);
                audit(actor.id,'Código de aprobación incorrecto');
                throw Object.assign(Error(row.tries>=2?'Código incorrecto tres veces: la solicitud se canceló.':'El código no coincide con el que muestra el equipo.'),{code:400});
            }
            db.prepare('UPDATE hub_access SET approved=1,code=NULL,seen=?,refreshed=? WHERE id=?').run(Date.now(),Date.now(),row.id);
            audit(actor.id,'Equipo aprobado · '+names[row.profile]+' · '+row.label);
        }else if(typeof b.forget==='string'&&b.forget!==actor.session){
            if(!db.prepare('DELETE FROM hub_access WHERE id=?').run(b.forget).changes)invalid();
            audit(actor.id,'Equipo eliminado de la lista');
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
    return {local,access,request,refresh,describe,save,manage,security,audit,allowed};
}
