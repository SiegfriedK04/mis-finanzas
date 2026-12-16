<script>
    let { secciones } = $props();
    import Proteccion from './Proteccion.svelte';
    import EstadoRed from '../components/red/EstadoRed.svelte';
    import EquiposRed from '../components/red/EquiposRed.svelte';
    let localOpen=$state(false);
    import {session,api,post,toast} from '../lib/api.svelte.js';
    import Head from '../components/Head.svelte';
    import {ShieldCheck,ShieldOff,Wifi,RefreshCw,Router,ExternalLink,Activity,Network,ListFilter,Clock} from '@lucide/svelte';
    let data=$state(null), busy=$state(false), user=$state(''),password=$state(''),err=$state(''),reconnect=$state(false);
    const fmt=n=>Number(n||0).toLocaleString('es-PA');
    const ratio=$derived(data?.stats?.queries?Math.round(data.stats.blocked/data.stats.queries*100):0);
    let editing=$state(''),alias=$state('');
    async function updateDevice(row,changes){
        if(busy)return;
        if(changes.blocked!==undefined&&!confirm((changes.blocked?'Restringir':'Restaurar')+' DNS para '+row.name+' ('+row.ip+')? La regla se aplica a esta IP incluso si cambia de dueño. El DNS de respaldo y las conexiones abiertas pueden seguir funcionando.'))return;
        busy=true;
        try{
            data=await post('/api/network/device',{ip:row.ip,key:row.key,confirmed:true,...changes});
            editing='';
            toast('Cambio guardado');
        }catch(e){toast(e.message,true)}finally{busy=false}
    }
    async function load(){if(busy)return;busy=true;try{data=await api('/api/network');err=''}catch(e){err=e.message}finally{busy=false}}
    async function connect(e){e.preventDefault();busy=true;try{await post('/api/network/connect',{user:user.trim(),password});password='';reconnect=false;data=await api('/api/network');toast('AdGuard Home conectado')}catch(e){toast(e.message,true)}finally{busy=false}}
    async function protection(enabled,minutes=5){busy=true;try{data=await post('/api/network/protection',{enabled,minutes});toast(enabled?'Protección activada':'Protección pausada temporalmente')}catch(e){toast(e.message,true)}finally{busy=false}}
</script>
<Head title="Red y privacidad" eyebrow="TU HOGAR · CONECTIVIDAD">{@render secciones()}</Head>
<!-- Primero la red (estado y equipos); después la privacidad: AdGuard DNS y AdGuard Home local. -->
{#if session.admin}
<EstadoRed />
<EquiposRed />
<h2 class="bloque">Privacidad y bloqueo</h2>
{/if}
<Proteccion/>
{#if session.admin}
<details class="adguard">
<summary>DNS y bloqueo · AdGuard</summary>
<section class="panel">
    <h2><Router size={19}/> Red local · Tigo ARRIS</h2>
    <p class="muted small">La casa usa AdGuard DNS privado. El historial de AdGuard Home solo incluye consultas enviadas a la PC. Sus controles locales no cambian el filtrado del router.</p>
    <div class="actions">
        <a class="btn ghost" href="http://192.168.0.1/?lan_dhcp" target="_blank" rel="noreferrer">Clientes del router <ExternalLink size={14}/></a>
        <button class="btn ghost" aria-expanded={localOpen} onclick={()=>{localOpen=!localOpen;if(localOpen)load()}}><Wifi size={16}/> {localOpen?'Ocultar':'Ver'} equipos e historial local</button>
    </div>
</section>
{#if localOpen}
<div class="actions"><button class="btn ghost" disabled={busy} onclick={load}><RefreshCw size={16}/> Actualizar AdGuard Home</button><a class="btn ghost" href="http://127.0.0.1:3080/" target="_blank" rel="noreferrer">Panel local (PC) <ExternalLink size={14}/></a></div>
<section class="panel network-hero">
    <span class="circle"><ShieldCheck size={28}/></span><div class="grow"><h2>AdGuard Home</h2><p class="muted">Solo para equipos que consultan directamente el DNS local.</p></div>
    <span class="status-pill" class:green={data?.online&&data?.protection}>{!data?'Cargando…':!data.configured?'Sin vincular':!data.online?'Sin conexión':data.protection?'Protección activa':'En pausa'}</span>
</section>
{#if err}<p class="errline">{err}</p>{/if}
{#if !data&&busy}<p>Cargando equipos…</p>{:else if !data?.configured||reconnect}
    <form class="panel connect" onsubmit={connect}><h2>Vincula tu panel de AdGuard</h2><p class="muted">Usa el usuario y contraseña que creaste en AdGuard Home. Se guarda cifrada y solo se utiliza en esta PC.</p><label class="field">Usuario<input bind:value={user} autocomplete="username" required/></label><label class="field">Contraseña<input bind:value={password} type="password" autocomplete="current-password" required/></label><button class="btn primary" disabled={busy}>Conectar AdGuard</button></form>
{:else if !data.online}
    <section class="panel"><p>{data.detail}</p><button class="btn" onclick={()=>reconnect=true}>Cambiar credenciales</button></section>
{:else}
    {#if data.stats}
        <div class="metrics">
            <div class="panel metric"><Activity size={21}/><small>Consultas DNS</small><strong>{fmt(data.stats.queries)}</strong></div>
            <div class="panel metric"><ShieldCheck size={21}/><small>Consultas bloqueadas</small><strong>{fmt(data.stats.blocked)}</strong></div>
            <div class="panel metric"><ListFilter size={21}/><small>Porcentaje bloqueado</small><strong>{ratio}%</strong></div>
            <div class="panel metric"><Clock size={21}/><small>Respuesta media</small><strong>{data.stats.averageMs} ms</strong></div>
        </div>
    {/if}
    <section class="panel"><h2>Protección local de la PC</h2><p class="muted">Puedes pausar el bloqueo temporalmente si una página deja de funcionar. La protección se reactiva automáticamente.</p><div class="actions">{#if data.protection}<button class="btn" disabled={busy} onclick={()=>protection(false,5)}><ShieldOff size={16}/> Pausar 5 min</button><button class="btn" disabled={busy} onclick={()=>protection(false,15)}>15 min</button><button class="btn" disabled={busy} onclick={()=>protection(false,30)}>30 min</button>{:else}<button class="btn primary" disabled={busy} onclick={()=>protection(true)}><ShieldCheck size={16}/> Activar ahora</button>{/if}</div></section>
    <section class="panel">
        <h2><Network size={20}/> Equipos detectados · {data.devices?.length||0}</h2>
        <p class="small muted">Windows confirma actividad reciente. AdGuard también conserva equipos anteriores. Las consultas DNS indican actividad, no consumo en GB.</p>
        {#if !data.lanAvailable}<p class="small muted">Windows no pudo consultar la red local. Solo se muestran registros de AdGuard.</p>{/if}
        {#each data.devices||[] as row (row.ip)}
            <div class="device">
                <div class="identity"><strong>{row.name}</strong><small>{row.ip} · {row.active?'Actividad reciente':row.active===false?'Visto en la red':'Registro DNS'}</small>
                    <small>{row.count==null?'Sin conteo DNS':fmt(row.count)+' consultas DNS'}{row.blocked?' · Restricción DNS configurada':''}</small>
                </div>
                {#if editing===row.ip}
                    <form class="actions" onsubmit={e=>{e.preventDefault();updateDevice(row,{name:alias})}}>
                        <input aria-label="Nombre del equipo" placeholder="Nombre del equipo" maxlength="48" bind:value={alias}/>
                        <button class="btn primary" disabled={busy}>Guardar</button>
                        <button type="button" class="btn ghost" onclick={()=>editing=''}>Cancelar</button>
                        <small>{row.key===row.ip?'El nombre se asocia a la IP.':'El nombre se asocia a la dirección física del equipo.'}</small>
                    </form>
                {:else}
                    <div class="actions">
                        <button class="btn ghost" onclick={()=>{editing=row.ip;alias=row.name==='Sin nombre'?'':row.name}}>Renombrar</button>
                        {#if row.canBlock}<button class="btn" disabled={busy||(!row.blocked&&!data.protection)} onclick={()=>updateDevice(row,{blocked:!row.blocked})}>{row.blocked?'Restaurar DNS':'Restringir DNS'}</button>{/if}
                    </div>
                {/if}
            </div>
        {:else}<p class="muted">Sin equipos detectados.</p>{/each}
        <p class="small muted">Restringir DNS bloquea búsquedas de dominios por IP en AdGuard local. Otro DNS puede eludir la regla. Para cortar Internet o revisar consumo, usa Tigo WiFi+ o el router.</p>
        <div class="actions"><a class="btn ghost" href="http://192.168.0.1/?lan_dhcp" target="_blank" rel="noreferrer">Clientes del router <ExternalLink size={14}/></a><a class="btn ghost" href="http://192.168.0.1/?firewall_ip" target="_blank" rel="noreferrer">Filtros de acceso <ExternalLink size={14}/></a></div>
    </section>
    <div class="detail-grid">{#if data.stats}
        <section class="panel"><h2>Dominios bloqueados frecuentes</h2>{#each data.stats.domains as row}<div class="entry"><span>{row.name}</span><b>{fmt(row.count)}</b></div>{:else}<p class="muted">Aún no hay registros.</p>{/each}</section>
    {/if}
    <section class="panel"><h2>Listas de filtrado</h2>{#each data.filters as item}<div class="entry"><span>{item.name}<small class="muted">{fmt(item.rules)} reglas</small></span><span class="status-pill" class:green={item.enabled}>{item.enabled?'Activa':'Inactiva'}</span></div>{:else}<p class="muted">No se informaron listas.</p>{/each}<button class="btn ghost" onclick={()=>reconnect=true}>Cambiar credenciales</button></section></div>
{/if}
{/if}
</details>
{/if}
<style>
.bloque{font-size:1.05rem;margin:22px 0 10px;color:var(--ink-2)}
.adguard{margin-bottom:14px}.adguard>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;padding:0 14px;border-radius:14px;border:1px solid var(--line-2);background:var(--surface);font-weight:600;margin-bottom:12px}
.device{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:14px 0;border-bottom:1px solid var(--line)}
.identity{flex:1 1 200px;min-width:0;overflow-wrap:anywhere}
.identity small,.device form small{display:block;color:var(--ink-3);margin-top:4px;font-size:12px}
.device form{max-width:100%;flex:1 1 300px}.device input,.device form small{width:100%;min-width:0}
.device .btn{font-size:13px}.detail-grid>*{min-width:0}
@media(max-width:600px){.device .actions{width:100%}}

.network-hero{display:flex;flex-direction:row;align-items:center;gap:14px;flex-wrap:wrap}.circle{display:grid;place-items:center;background:var(--accent-soft);color:var(--accent-ink);width:52px;height:52px;border-radius:16px}.status-pill{padding:6px 10px;border-radius:20px;background:var(--surface-2);white-space:nowrap;font-size:12px}.green{color:#1a9865;background:color-mix(in srgb,#1a9865 14%,var(--surface))}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.metric{gap:8px}.metric :global(svg){color:var(--accent-ink)}.metric small{color:var(--ink-3);font-size:12px}.metric strong{font-size:clamp(20px,3vw,30px)}.detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.entry{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--line);font-size:13px}.entry span{overflow-wrap:anywhere;min-width:0}.entry small{display:block;margin-top:4px}.entry b{flex:none}.actions{display:flex;gap:8px;flex-wrap:wrap}.connect{max-width:620px}.panel h2{display:flex;align-items:center;gap:8px}.network-hero h2{margin:0}.network-hero p{margin:4px 0}.panel{margin-bottom:14px}@media(max-width:760px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.detail-grid{grid-template-columns:1fr}.metric{padding:14px}.actions .btn{flex:1}.network-hero .status-pill{margin-left:auto}}
</style>

