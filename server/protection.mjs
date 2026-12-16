import { panamaToday } from './fechas.mjs';
import { createHash } from 'node:crypto';
import { Resolver, getServers } from 'node:dns/promises';
import { sealer } from './auth.mjs';

const DNS = ['94.140.14.49', '94.140.14.59'];
const initial = [
    '||m440.in/js/footer.js^$script',
    'm440.in###humanOverlay',
    '||mangakakalot.gg/js/ads/admaven.js',
    '||mangakakalot.gg/js/ads/clck-adu-kklgg.js',
    'mangakakalot.gg##div[data-banner-ai-init]',
    'manhwaweb.com###juicyads-container',
    'manhwaweb.com##div[id^="exo-container"]'
].map(text => ({text, enabled:true}));
const revision = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = message => { throw Object.assign(Error(message), {code:400}); };
const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

// Only site-specific network blocks and simple element hiding. No scriptlets or directives.
function validate(text) {
    if (typeof text !== 'string' || text.length > 400 || /[^\x21-\x7e]/.test(text)) return false;
    const parts = text.split('##');
    if (domain.test(parts[0]) && parts.length === 2)
        return /^(?:[a-z][\w-]*)?(?:[.#][\w-]+|\[[\w-]+(?:[\^$*]?="[\w.-]+")?\])+$/.test(parts[1]);
    const match = /^\|\|([\w.-]+)(?:\/[\w./%*-]+)?\^?(?:\$(?:script|image|subdocument|popup))?$/.exec(text);
    return !!match && domain.test(match[1]) && (text.includes('/') || text.includes('^'));
}
export async function checkDNS() {
    const system = getServers();
    const probes = ['example.org','doubleclick.net','vr-gc.com','abscloud.org','aqle3.com','js.wpadmngr.com'];
    const results = await Promise.all(DNS.map(async ip => {
        const resolver = new Resolver({timeout:3000,tries:2});
        resolver.setServers([ip]);
        const values = await Promise.all(probes.map(async name => {
            try {
                const addresses = await resolver.resolve4(name);
                return addresses.includes('0.0.0.0') ? 'blocked' : 'resolved';
            } catch { return 'unknown'; }
        }));
        return {ip, tests:probes.map((name,i)=>({name,result:values[i]}))};
    }));
    return {results,systemMatches:system.length>0 && system.every(s=>DNS.includes(s)),at:Date.now()};
}

// AdGuard exposes counters only. The dashboard shows the first of the next month.
export function monthlyUsage(requests, now = new Date()) {
    const {used,limit}=requests ?? {};
    if (!Number.isSafeInteger(used) || used<0 || !Number.isSafeInteger(limit) || limit<=0) return null;
    const [year, month] = panamaToday(now).split('-').map(Number);
    const renewal = new Date(Date.UTC(year,month,1)).toISOString().slice(0,10);
    return {used,limit,remaining:Math.max(0,limit-used),percent:Math.round(used*10000/limit)/100,renewal,at:now.getTime()};
}

export function createProtection({store,secret,fetchImpl=fetch}) {
    const box = sealer(secret);
    const content = () => {
        const rules = store.getSetting('contentFilters', initial);
        return {rules,revision:revision(rules)};
    };
    function save({rules, revision:previous}) {
        if (previous !== content().revision) fail('La lista cambió. Recarga antes de guardar.');
        if (!Array.isArray(rules) || rules.length>500) fail('Máximo 500 reglas.');
        const seen = new Set();
        const next = rules.map(item=>{
            if (!validate(item?.text) || typeof item.enabled !== 'boolean') fail('Revisa el dominio y la sintaxis de la regla.');
            if (seen.has(item.text)) fail('Esa regla ya existe.');
            seen.add(item.text);
            return {text:item.text, enabled:item.enabled};
        });
        store.setSetting('contentFilters',next);
        return content();
    }
    function feed(res) {
        const {rules,revision} = content();
        const lines = ['[Adblock Plus 2.0]', '! Title: Casita Hub', '! Expires: 1 hours', '! Revision: '+revision.slice(0,12),
            ...rules.filter(r=>r.enabled).map(r=>r.text),''];
        res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'});
        res.end(lines.join('\n'));
    }

    const saved = () => store.getSetting('privateDNS',null);
    async function request(key, path, changes) {
        try {
            const resp = await fetchImpl('https://api.adguard-dns.io/oapi/v1/'+path,{
                method:changes?'PUT':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
                headers:{Authorization:'ApiKey '+key,Accept:'application/json',...(changes?{'Content-Type':'application/json'}:{})},
                body:changes?JSON.stringify(changes):undefined
            });
            if (!resp.ok) fail([401,403].includes(resp.status)?'AdGuard rechazó la clave o el permiso.':'AdGuard DNS respondió con error '+resp.status+'.');
            if (!changes) return await resp.json();
        } catch(e) {
            if (e.code===400) throw e;
            fail('No se pudo consultar AdGuard DNS. Comprueba la conexión.');
        }
    }
    async function serverFor(key,id) {
        const servers = await request(key,'dns_servers');
        const server = servers.find(s=>id?s.id===id:s.default);
        if (!server?.settings || !/^[\w-]+$/.test(server.id)) fail('No se encontró el servidor DNS predeterminado.');
        return server;
    }
    async function connect({key}) {
        if (!secret || typeof key!=='string' || !/^[!-~]{8,1024}$/.test(key)) fail('Revisa la clave de API.');
        const server = await serverFor(key);
        store.setSetting('privateDNS',{id:server.id,token:box.seal(key)});
        ultimo = {protection:server.settings.protection_enabled};
        return {ok:true};
    }
    let catalog, ultimo;
    const lectura = () => ultimo;
    async function cloud() {
        try { return await consultarNube(); }
        catch (e) { ultimo = {online:false}; throw e; }
    }
    async function consultarNube() {
        const config = saved();
        if (!config) { ultimo = null; return {configured:false}; }
        const key = box.open(config.token);
        const [server,limits,stats,lists] = await Promise.all([
            serverFor(key,config.id), request(key,'account/limits').catch(()=>null),
            request(key,'stats/time?timespan=LAST_HOUR_24&dns_servers='+encodeURIComponent(config.id)).catch(()=>null),
            catalog || request(key,'filter_lists').catch(()=>null)
        ]);
        if (Array.isArray(lists)) catalog = lists.map(({filter_id,name})=>({filter_id,name}));
        const settings=server.settings, filters=settings.filter_lists_settings;
        const totals=stats?.stats?.reduce((sum,{value})=>({queries:sum.queries+value.queries,blocked:sum.blocked+value.blocked}),{queries:0,blocked:0});
        ultimo = { protection:settings.protection_enabled, limits:monthlyUsage(limits?.requests) };
        return {configured:true, name:server.name, id:server.id, protection:settings.protection_enabled,
            limits:ultimo.limits, totals, enabled:filters.enabled, revision:revision(filters),
            lists:filters.filter_list.map(({filter_id,enabled})=>({id:filter_id,enabled,name:catalog?.find(x=>x.filter_id===filter_id)?.name||filter_id})),
            ruleCount:settings.user_rules_settings?.rules_count};
    }
    let writing=false;
    async function toggle({id,enabled,revision:previous,confirmed}) {
        const config=saved();
        if (writing || !config || confirmed!==true || typeof enabled!=='boolean') fail('No se puede modificar la lista ahora.');
        writing=true;
        try {
            const key=box.open(config.token);
            const server=await serverFor(key,config.id);
            const filters=server.settings.filter_lists_settings;
            const item=filters.filter_list.find(x=>x.filter_id===id);
            if (!item || previous!==revision(filters)) fail('La configuración cambió. Actualiza antes de guardar.');
            const filter_list=filters.filter_list.map(x=>({filter_id:x.filter_id,enabled:x.filter_id===id?enabled:x.enabled}));
            await request(key,'dns_servers/'+config.id+'/settings',{filter_lists_settings:{filter_list}});
            const current=await cloud();
            if(current.lists.find(x=>x.id===id)?.enabled!==enabled) fail('AdGuard aún no confirmó el cambio. Actualiza el panel.');
            return current;
        } finally {writing=false}
    }
    return {lectura,content,feed,save,cloud,connect,toggle,disconnect(){ultimo=null;store.setSetting('privateDNS',null);return {ok:true}}};
}
