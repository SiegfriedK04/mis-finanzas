<script>
    import {onMount} from 'svelte';
    import {session,api,post,del,toast} from '../lib/api.svelte.js';
    import {RefreshCw,Copy,ExternalLink,Globe,Monitor,Trash2,Pencil} from '@lucide/svelte';
    const dash='https://adguard-dns.io/es/dashboard/';
    const fmt=n=>n.toLocaleString('es-PA');
    let cloud=$state(null),key=$state(''),problem=$state(''),busy=$state(false);
    let content=$state(null),draft=$state(''),index=$state(-1),saving=$state(false),message=$state('');
    // La dirección de Tailscale sale de la configuración (TAILSCALE_HOST), no del código
    const url=$derived(content?.feedUrl || location.origin+'/api/network/casita.txt');
    let checks=$state(null),testing=$state(false),editKey=$state(false);
    async function refresh(){
        if(busy)return;
        busy=true;
        try{cloud=await api('/api/network/private');problem=''}
        catch(e){problem=e.message;cloud=null}finally{busy=false}
    }
    async function connect(e){
        e.preventDefault();busy=true;
        try{await post('/api/network/private',{key:key.trim()});editKey=false}
        catch(e){problem=e.message;return}
        finally{key='';busy=false}
        await refresh();
    }
    async function unlink(){
        if(!confirm('¿Desvincular la cuenta de Casita Hub? El router seguirá usando AdGuard DNS.'))return;
        busy=true;
        try{await del('/api/network/private');cloud={configured:false};editKey=false;problem=''}
        catch(e){problem=e.message}finally{busy=false}
    }
    async function toggle(item){
        if(!confirm((item.enabled?'Desactivar ':'Activar ')+item.name+' en '+cloud.name+' para toda la red?'))return;
        busy=true;
        try{cloud=await post('/api/network/private/list',{id:item.id,enabled:!item.enabled,revision:cloud.revision,confirmed:true});problem=''}
        catch(e){problem=e.message}finally{busy=false}
    }
    async function probe(){
        if(testing)return;
        testing=true;
        try{checks=await post('/api/network/check',{})}catch(e){checks=null;toast(e.message,true)}finally{testing=false}
    }
    const testOK=result=>result.tests.every((t,i)=>t.result===(i===0?'resolved':'blocked'));
    async function loadContent(){
        try{content=await api('/api/network/content');message='';reset()}catch(e){message=e.message}
    }
    function reset(){index=-1;draft=''}
    async function save(rules){
        if(saving)return;
        saving=true;
        try{content=await post('/api/network/content',{revision:content.revision,rules});message='';reset();toast('Lista actualizada')}
        catch(e){message=e.message}finally{saving=false}
    }
    function apply(e){
        e.preventDefault();
        const rules=content.rules.slice();
        const text=draft.trim();
        if(index<0)rules.push({text,enabled:true});else rules[index]={...rules[index],text};
        return save(rules);
    }
    async function copy(text){
        try{await navigator.clipboard.writeText(text);toast('Copiado')}catch{toast('Selecciona el texto y usa Copiar.',true)}
    }
    const percent=n=>n.toLocaleString('es-PA',{maximumFractionDigits:2})+' %';
    const renewal=date=>new Date(date+'T12:00:00Z').toLocaleDateString('es-PA',{dateStyle:'long',timeZone:'America/Panama'});
    onMount(()=>{
        refresh();loadContent();
        const timer=setInterval(()=>{if(!document.hidden && cloud?.configured && !editKey)refresh()},300000);
        return ()=>clearInterval(timer);
    });
</script>

<section class="panel">
    <div class="row"><h2><Globe size={21}/> Protección de red</h2>
        <button class="btn ghost" disabled={busy} onclick={refresh}><RefreshCw size={15}/> Actualizar</button>
    </div>
    <p class="muted">AdGuard DNS privado · Para los equipos que usan el DNS del router, incluso con la PC apagada.</p>
    {#if problem}<p class="errline">{problem}</p>{/if}
    {#if cloud?.configured}
        {#if cloud.limits}
            {@const quota=cloud.limits}
            <div class="stat quota" class:near={quota.used>=quota.limit*.8}>
                <div class="row"><b>Peticiones del mes</b><strong>{percent(quota.percent)}</strong></div>
                <progress aria-label="Consumo mensual de AdGuard DNS" value={Math.min(quota.used,quota.limit)} max={quota.limit}></progress>
                <div class="row"><b>{fmt(quota.used)} de {fmt(quota.limit)}</b><span>{fmt(quota.remaining)} disponibles</span></div>
                <div class="row small muted"><span>Reinicio previsto el {renewal(quota.renewal)}</span><span>Actualizado a las {new Date(quota.at).toLocaleTimeString('es-PA',{hour:'2-digit',minute:'2-digit'})}</span></div>
                {#if quota.used>=quota.limit*.8}<p class="small">{quota.used>=quota.limit?'Cuota agotada.':'Queda el 20 % o menos.'} Al superar el límite, AdGuard deja de aplicar filtros y reglas hasta el reinicio.</p>{/if}
            </div>
        {:else}
            <p class="muted">AdGuard no informó la cuota mensual. Vuelve a actualizar o consulta el panel.</p>
        {/if}
        <div class="row"><b>{cloud.name} · Últimas 24 h</b><span class:ok={cloud.protection && !(cloud.limits?.remaining===0)}>{!cloud.protection?'Protección pausada':cloud.limits?.remaining===0?'Cuota agotada':'Protección activa'}</span></div>
        <div class="pair">
            <div class="stat"><small>Consultas bloqueadas</small><strong>{cloud.totals?fmt(cloud.totals.blocked)+' de '+fmt(cloud.totals.queries):'Sin datos'}</strong></div>
            <div class="stat"><small>Porcentaje de consultas bloqueadas</small><strong>{cloud.totals?.queries?percent(100*cloud.totals.blocked/cloud.totals.queries):'Sin datos'}</strong></div>
        </div>
        <p class="small muted">El router agrupa las consultas. Las cifras no indican el porcentaje de anuncios visibles eliminados.</p>
        <h3>Listas de la cuenta · {cloud.ruleCount} reglas propias</h3>
        {#if !cloud.enabled}<p>El filtrado por listas está desactivado en AdGuard.</p>{/if}
        {#each cloud.lists as item}
            <div class="row rule lista"><span class="nombre">{item.name}</span>{#if session.dns}<button class="btn ghost" disabled={busy} onclick={()=>toggle(item)}>{item.enabled?'Desactivar':'Activar'}</button>{:else}<small>{item.enabled?'Activa':'Inactiva'}</small>{/if}</div>
        {/each}
    {/if}
    <div class="acciones">
        <a href={dash} class="btn ghost" target="_blank" rel="noreferrer">Panel AdGuard DNS <ExternalLink size={14}/></a>
        {#if session.admin}<button class="btn ghost" onclick={()=>{editKey=!editKey;key=''}}>{editKey?'Cancelar':cloud?.configured?'Gestionar conexión':'Vincular estadísticas y listas'}</button>{/if}
    </div>
    {#if session.dns}<div class="row probar"><button class="btn ghost" disabled={testing} onclick={probe}>Probar DNS</button><small class="muted">Prueba manual de 6 dominios por servidor</small></div>{/if}
    {#if checks}
        <div class="pair">
            {#each checks.results as result}
                <details>
                    <summary><b>{result.ip}</b> <span class:ok={testOK(result)}>{testOK(result)?'Prueba superada':result.tests.every(t=>t.result==='unknown')?'Sin respuesta':'Revisar'}</span></summary>
                    {#each result.tests as t}<div class="row mini">{t.name}<span>{t.result==='blocked'?'Bloqueado':t.result==='resolved'?'Permitido':'Sin respuesta'}</span></div>{/each}
                </details>
            {/each}
        </div>
        <p class="small muted">{checks.systemMatches?'La PC anuncia los DNS previstos.':'La PC detecta otra configuración DNS. Revisa la conexión activa.'} Prueba directa desde el servidor a las {new Date(checks.at).toLocaleTimeString('es-PA')}. <a href="https://adguard.com/es/test.html" target="_blank" rel="noreferrer">Probar este navegador ↗</a></p>
    {:else if testing}<p class="muted">Probando los dos servidores DNS…</p>{/if}
    {#if editKey}
        <form onsubmit={connect}>
            <p class="small muted">En AdGuard DNS abre <a href="https://adguard-dns.io/es/dashboard/user-settings/api-keys" target="_blank" rel="noreferrer">Claves de API</a>. Crea una clave para Casita Hub. Se guarda cifrada en esta PC y permite consultar y gestionar el servidor predeterminado.</p>
            <label class="field">Clave de API<input type="password" autocomplete="off" bind:value={key} required/></label>
            <div class="row"><button class="btn primary" disabled={busy}>Vincular cuenta</button>
            <button class="btn ghost" type="button" disabled={busy} onclick={unlink}>Desvincular</button></div>
        </form>
    {/if}
</section>
<section class="panel">
    <div class="row"><h2><Monitor size={21}/> Protección de contenido</h2>
        {#if content}<b>{content.rules.filter(r=>r.enabled).length} de {content.rules.length} activas</b>{/if}</div>
    <p class="muted">Los bloqueadores suscritos descargan esta lista periódicamente. Para actualizarla, necesitan acceso a Casita Hub por Tailscale y la PC encendida.</p>
    <div class="address"><code>{url}</code><button class="btn ghost" onclick={()=>copy(url)}><Copy size={15}/> Copiar URL</button></div>
    {#if message}<div class="row"><p class="errline">{message}</p><button class="btn ghost" onclick={loadContent}>Recargar lista</button></div>{/if}
    {#if content}
        {#if session.dns}<details open>
            <summary>Administrar reglas</summary>
            {#each content.rules as rule,i}
                <div class="rule">
                    <input type="checkbox" checked={rule.enabled} aria-label={'Activar '+rule.text} disabled={saving||index>=0} onchange={()=>save(content.rules.map((r,j)=>i===j?{...r,enabled:!r.enabled}:r))}/>
                    <code class:off={!rule.enabled}>{rule.text}</code>
                    <button class="btn ghost" aria-label={'Editar '+rule.text} disabled={saving||index>=0} onclick={()=>{draft=rule.text;index=i}}><Pencil size={15}/></button>
                    <button class="btn ghost" aria-label={'Eliminar '+rule.text} disabled={saving||index>=0} onclick={()=>{if(confirm('¿Eliminar esta regla de la lista compartida?'))save(content.rules.filter((_,j)=>j!==i))}}><Trash2 size={15}/></button>
                </div>
            {/each}
            <form onsubmit={apply}>
                <label class="field">{index<0?'Nueva regla':'Editar regla '+(index+1)}
                    <input bind:value={draft} disabled={saving} required maxlength="400" placeholder="ejemplo.com##.anuncio" spellcheck="false"/>
                </label>
                <small class="muted">Admite bloqueos por dominio o ruta y selectores simples, por ejemplo <code>||ejemplo.com/ads.js^$script</code>.</small>
                <div class="row"><button class="btn primary" disabled={saving||!draft.trim()}>{index<0?'Agregar regla':'Guardar cambios'}</button>
                    {#if index>=0}<button type="button" class="btn ghost" onclick={reset}>Cancelar</button>{/if}
                </div>
            </form>
        </details>
        {/if}<details><summary>Safari en iPhone y otros navegadores</summary>
            <p>En AdGuard para iOS activa Protección de Safari → Filtros → Personalizados y agrega la URL. Si el teléfono no tiene acceso privado, copia las reglas activas en Reglas de usuario. Esa copia se actualiza manualmente.</p>
            <p>En Edge usa AdBlock → Filter lists → Custom Filter Lists. Chrome para iPhone solo recibe el filtrado DNS de la red.</p>
            <button class="btn ghost" onclick={()=>copy(content.rules.filter(r=>r.enabled).map(r=>r.text).join('\n'))}>Copiar reglas activas</button>
        </details>
    {/if}
</section>
<style>
.panel{margin-bottom:14px;min-width:0;gap:14px}
h2,h3,p{margin:0}h2,.row,.rule,.address{display:flex;align-items:center;gap:9px}
.row,.address{flex-wrap:wrap;justify-content:space-between}.row>*{min-width:0;overflow-wrap:anywhere}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
details,.stat,.address{background:var(--surface-2);border-radius:14px;padding:14px;min-width:0}
summary{cursor:pointer;font-weight:600;font-size:14px}summary span{float:right}
.ok{color:var(--accent-ink)}.stat strong{display:block;font-size:clamp(16px,2vw,23px);margin-top:6px}
.quota{display:grid;gap:11px;font-variant-numeric:tabular-nums;--meter:var(--accent-ink)}
.quota.near{--meter:#de8826}.quota strong{color:var(--meter);margin:0;font-size:25px}
progress{width:100%;height:10px;appearance:none;border:none;background:var(--line);border-radius:12px;overflow:hidden}
progress::-webkit-progress-bar{background:var(--line)}progress::-webkit-progress-value{background:var(--meter);border-radius:12px}
progress::-moz-progress-bar{background:var(--meter);border-radius:12px}
.rule{padding:8px 0;border-bottom:1px solid var(--line)}.rule .btn{padding:8px;flex:none}
/* listas de AdGuard: el nombre a la izquierda y el botón, siempre del mismo ancho, a la derecha */
.lista{flex-wrap:nowrap}.lista .nombre{flex:1;min-width:0}.lista .btn,.lista small{flex:none;width:116px;justify-content:center;text-align:center;padding:8px 10px}
/* dos botones juntos: mismo ancho entre sí, sin estirarse de borde a borde; en el teléfono, uno sobre otro y centrados */
.acciones{display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:10px;align-self:flex-start}.acciones .btn{justify-content:center}
code{font-size:13px;overflow-wrap:anywhere;white-space:normal}
.rule code,.address code{flex:1;min-width:0}.address code{flex-basis:240px;user-select:all}
.off{opacity:.55;text-decoration:line-through}.mini,details p{font-size:13px;margin:12px 0}
form{display:grid;gap:10px;margin-top:12px;min-width:0}input[type=checkbox]{width:18px;height:18px;accent-color:var(--accent);flex:none}
@media(max-width:620px){.pair{grid-template-columns:1fr}.address{padding:10px}.rule{gap:5px}details{padding:10px}.rule code{font-size:12px}.acciones{grid-auto-flow:row;align-self:center}.probar{flex-direction:column;align-items:center;gap:6px}.probar .btn{justify-content:center}.probar small{text-align:center}}
</style>
