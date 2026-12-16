<script>
    let { secciones } = $props();
    import { onDestroy, untrack } from 'svelte';
    import { equipos as almacen, cargarEquipos, hidratarEquipos } from '../lib/equipos.svelte.js';
    import Esqueleto from '../components/musica/Esqueleto.svelte';
    import { session, api, post, del, toast } from '../lib/api.svelte.js';
    import Modal from '../components/Modal.svelte';
    import ConfirmDialog from '../components/ConfirmDialog.svelte';
    import AlexaPanel from '../components/AlexaPanel.svelte';
    import Equipos, { activo } from '../components/hogar/Equipos.svelte';
    import Aire from '../components/hogar/Aire.svelte';
    import Televisor from '../components/hogar/Televisor.svelte';
    import Apodos from '../components/hogar/Apodos.svelte';
    import { RefreshCw, Settings2, ShieldCheck, Cloud, ExternalLink, ArrowLeft, Search, HousePlug, Zap, Tv, Speaker, Unplug, Moon, Power, Music, ChevronRight, Monitor, Globe } from '@lucide/svelte';

    let status=$state(null), devices=$state([]), busy=$state(''), loading=$state(true), configuring=$state(false), desconectando=$state(false);

    let query=$state(''), pending=$state(null), detailId=$state(null), echoId=$state(null), config=$state({country:'PA',token:''}), nocheConfirmar=$state(null);
    let detail=$derived(devices.find(d=>d.id===detailId));
    let power=$derived(detail?.actions.find(a=>a.id==='power'));
    let sala=$state('');
    const sitio = d => /\b(sala|cuarto|cocina|recámara|comedor|oficina)\b/i.exec(d.name)?.[1].toLowerCase();
    const coincide = d => (!sala || sitio(d)===sala) && [d.name,d.type_name,d.model].join(' ').toLowerCase().includes(query.trim().toLowerCase());
    let waking=$state(null), wakeTimer, generation=0;
    function stopWake(){
        generation++;
        clearTimeout(wakeTimer);
        waking=null;
    }
    onDestroy(stopWake);
    function confirmedOnline(id){
        stopWake();
        consultarApps();
    }
    function monitorWake(id){
        stopWake();
        waking=id;
        const run=generation,end=Date.now()+60000;
        async function poll(){
            if(run!==generation)return;
            if(!busy){
                const live=await api('/api/devices/'+encodeURIComponent(id)+'/power').catch(()=>null);
                if(run!==generation)return;
                if(live?.online && !busy){
                    devices=devices.map(d=>d.id===id?{...d,...live}:d);
                    confirmedOnline(id);
                    return;
                }
            }
            if(Date.now()>=end){
                stopWake();
                toast('No se pudo confirmar el encendido. Vuelve a actualizar la TV.',true);
                if(!busy)await refresh();
                return;
            }
            wakeTimer=setTimeout(poll,2000);
        }
        wakeTimer=setTimeout(poll,1500);
    }

    function ruta() {
        // un aire, la TV o una Echo se abren aquí mismo, sin cambiar de página: así pasar de uno a otro es inmediato
        const q=new URLSearchParams(location.hash.split('?')[1]);
        detailId=q.get('equipo');
        echoId=detailId?null:q.get('echo');
        window.scrollTo({top:0});
    }
    addEventListener('hashchange',ruta);
    onDestroy(()=>removeEventListener('hashchange',ruta));
    ruta();
    // lo último que se supo de los equipos se muestra al instante; la lectura nueva llega por detrás
    hidratarEquipos();   // segunda apertura: se pinta al instante la copia de la última vez (también la de Alexa, antes de montar su panel)
    async function load(){ if(almacen.overview){ aplicar(almacen.overview); loading=false; refresh(false); return; } loading=true; await refresh(false); loading=false; }
    function aplicar(result){
        const count=result.devices.filter(d=>d.source!=='local').length;
        status={ok:result.cloudAvailable,connected:result.connected,country:result.country,
            detail:result.cloudAvailable?count+' en LG ThinQ':'LG ThinQ no responde. Se muestra la red local.',
            stale:!!result.stale,aviso:result.aviso||'Datos de hace un momento; LG está saturado.'};
        if(status.connected)config.country=status.country||'PA';
        devices=result.devices;
    }
    // aviso en vivo «equipos» (otro teléfono, la TV o el aire cambiaron): se aplica sin recargar la página
    $effect(()=>{ almacen.updatedAt; untrack(()=>{ if(almacen.overview && !busy && !loading) aplicar(almacen.overview); }); });
    async function consultarApps() {
        if (!devices.some(d=>d.remote && d.online)) return;
        const r=await api('/api/home/devices').catch(()=>null);
        for (const tv of r?.items || []) {
            const d=devices.find(d=>d.id===tv.id);
            if (d?.online && tv.app) d.app=tv.app;
        }
    }
    async function refresh(force=true){
        busy='refresh';
        try{
            await cargarEquipos({force});
            if(almacen.error && !almacen.overview)throw new Error(almacen.error);
            if(!almacen.overview)return;
            aplicar(almacen.overview);
            if(waking && devices.some(d=>d.id===waking && d.online))confirmedOnline(waking);
            else consultarApps();
        }catch(error){toast(error.message,true)}
        finally{busy=''}
    }
    async function connect(e){ e.preventDefault();busy='connect'; try{const result=await post('/api/devices/connect',config);config.token='';configuring=false;toast('LG ThinQ conectado: '+result.device_count+' dispositivos de la cuenta');await load()}catch(error){toast(error.message,true)} busy=''; }
    async function disconnect(){ try{await del('/api/devices');stopWake();status={ok:false,connected:false,detail:'LG ThinQ no está configurado'};devices=[];configuring=false;detailId=null;toast('LG ThinQ desconectado')}catch(error){toast(error.message,true)} }

    const etiquetas={COOL:'Frío',AIR_DRY:'Seco',FAN:'Ventilador',LOW:'Bajo',MID:'Medio',HIGH:'Alto',AUTO:'Auto',HEAT:'Calor'};
    function confirmar(device,actions){ pending={device,actions}; }
    function encender(device) {
        const accion=device.actions.find(a=>a.id==='power');
        if (accion) confirmar(device,[accion]);
        else if (device.online) confirmar(device,[{id:'power_off',label:'Apagar televisor'}]);
        else enviar(device,[{id:'power_on'}],'Señal de encendido enviada');
    }
    async function enviar(device,actions,message='Cambios enviados') {
        pending=null;
        busy='action';
        let enviados=0;
        try {
            for(const a of actions) {
                const r=await post('/api/devices/action',{entity_id:device.id,action:a.id,value:a.value??null,confirmed:true});
                if(r&&r.ok===false)throw new Error(r.error||'El equipo no respondió. Intenta de nuevo.');
                enviados++;
            }
            if(actions[0].id==='power_off'){
                stopWake();
                devices=devices.map(d=>d.id===device.id?{...d,online:false,state:'Apagado',readings:[],app:null}:d);
            }else if(actions[0].id==='power_on') monitorWake(device.id);
            toast(message);
            return true;
        }catch(error){
            toast((enviados ? 'Solo se aplicaron '+enviados+' cambios. ' : '')+error.message,true);
            return false;
        }finally{
            if (device.source!=='local') await refresh();
            busy='';
        }
    }
    async function toggleAutoLaunch(device){try{const result=await post(`/api/devices/${encodeURIComponent(device.id)}/autostart`,{enabled:!device.auto_launch});devices=devices.map(d=>d.id===device.id?{...d,auto_launch:result.enabled}:d);toast(result.enabled?'Inicio automático activado':'Inicio automático desactivado')}catch(error){toast(error.message,true)}}

    load();

    // grupos de la cuadrícula: aires, televisores y otros equipos LG; las Echo van en su propio grupo
    const esTv = d => d.type==='DEVICE_TV' || !!d.remote;
    const esAire = d => /AIR_CONDITIONER/i.test(d.type || '');
    const enLinea = lista => lista.filter(d=>d.online).length+' de '+lista.length+' en línea';
    // resumen de Red y privacidad (si el perfil puede verla)
    let red=$state(null), contenido=$state(null);
    api('/api/network/private').then(v=>red=v).catch(()=>{});
    api('/api/network/content').then(v=>contenido=v).catch(()=>{});
    const pct = n => n.toLocaleString('es-PA',{maximumFractionDigits:2})+' %';
    function apagarTv(){
        const tv=devices.find(d=>esTv(d) && d.online);
        if(!tv){toast('No hay una TV encendida.');return}
        encender(tv);
    }
    let nocheBusy=$state(false);
    async function modoNoche(){
        if(nocheBusy)return;
        nocheBusy=true;
        try{
            const routines=await api('/api/alexa/routines');
            const routine=routines.find(r=>/^modo noche$/i.test(r.name));
            if(!routine){toast('No hay una rutina «Modo noche» configurada en Alexa.');return}
            const echos=await api('/api/alexa/devices');
            const echo=echos.find(d=>d.online);
            if(!echo){toast('No hay una Echo en línea.');return}
            nocheConfirmar={echo,routine};
        }catch(error){toast(error.message,true)}finally{nocheBusy=false}
    }
    async function activarNoche(){
        if(nocheBusy)return;
        const {echo,routine}=nocheConfirmar;
        nocheBusy=true;
        try{
            const r=await post('/api/alexa/routine',{serial:echo.serial,id:routine.id});
            if(r&&r.ok===false)throw new Error(r.error||'Alexa no respondió. Intenta de nuevo.');
            nocheConfirmar=null;
            toast('Modo noche en marcha');
        }catch(error){toast(error.message,true)}finally{nocheBusy=false}
    }
</script>

<AlexaPanel ocultar={!!detail} sinCabecera filtro={coincide} equiposLg={devices}
    bind:open={()=>echoId, v=>{echoId=v; if(!v && location.hash.includes('echo='))history.replaceState(null,'','#dispositivos');}}>
    {#snippet children(ecos,tocar,alexa)}
        {@const equipos=[...devices,...ecos]}
        {@const eco=echoId?ecos.find(e=>e.serial===echoId):null}
        {@const abierto=detail||eco}
        {@const sitios=[...new Set(equipos.map(sitio).filter(Boolean))]}
        <div class="hogar">
            <div class="row cabecera">
                <div class="grow">
                    {#if abierto || echoId}
                        <a class="volver" href="#dispositivos" aria-label="Volver a equipos"><ArrowLeft size={16}/> <span>Hogar · {equipos.length} equipos</span></a>
                    {/if}
                    <h1>{abierto?.name || (echoId ? 'Echo' : 'Hogar')}</h1>
                    {#if detail}
                        <small class:on={activo(detail)}>{detail.type==='DEVICE_TV'?'LG webOS':'LG ThinQ'} · {waking===detail.id?'Encendiendo…':detail.state}</small>
                    {:else if eco}
                        <small class:on={activo(eco)}>Amazon Alexa · {eco.state}</small>
                    {:else if echoId}
                        <small>Amazon Alexa</small>
                    {:else}<span class="muted">{equipos.length} equipos · {equipos.filter(activo).length} activos</span>{/if}
                </div>
                {#if power}
                    <button class="interruptor" role="switch" aria-checked={power.value==='POWER_OFF'} aria-label={power.label+' '+detail.name} disabled={!!busy} onclick={()=>encender(detail)}><i></i></button>
                {/if}
                <button class="btn ghost redondo" aria-label="Actualizar equipos" disabled={!!busy} onclick={()=>echoId?alexa.recargar():refresh()}><RefreshCw size={17} class={busy==='refresh'?'spin':''}/></button>
                {#if !abierto && !echoId && session.integrations}
                    <button class="btn ghost" onclick={()=>configuring=true}><Settings2 size={16}/>{status?.connected?'Configurar':'Conectar LG'}</button>
                {/if}
                {@render secciones()}
            </div>
            {#if status?.stale}<p class="muted aviso-vieja">{status.aviso}</p>{/if}
            {#if echoId}
                <Equipos {equipos} actual={echoId} despertar={waking}/>
            {:else if loading}
                <Esqueleto variante="equipos" cantidad={6} etiqueta="Consultando LG ThinQ y la red local" />
            {:else if !status}
                <section class="panel"><h2>No se pudo consultar el hogar</h2><button class="btn ghost" onclick={load}>Reintentar</button></section>
            {:else if detail}
                <Equipos {equipos} actual={detailId} despertar={waking}/>
                {#key detail.id}
                    {#if detail.type==='DEVICE_TV'}
                        <Televisor equipo={detail} {enviar} {encender} ocupado={!!busy} esperando={waking===detail.id} autoInicio={toggleAutoLaunch} {consultarApps}/>
                    {:else}
                        <!-- sin {#key} por las acciones: la actualización en vivo no debe borrar lo que se ajustó sin aplicar -->
                        <Aire equipo={detail} {confirmar} ocupado={!!busy}/>
                    {/if}
                {/key}
                {#if detail.detail}<p class="errline">{detail.detail}</p>{/if}
                {#if session.admin && !detail.serial}{#key detail.id}<Apodos equipo={detail}/>{/key}{/if}
            {:else}
                {#if equipos.length}
                    <div class="row filtros">
                        {#if sitios.length}
                            {#each ['',...sitios] as lugar}
                                <button class="btn ghost" aria-pressed={sala===lugar} onclick={()=>sala=lugar}>{lugar || 'Todos'}</button>
                            {/each}
                        {/if}
                        <label><Search size={17}/><input type="search" bind:value={query} placeholder="Buscar por nombre o modelo…" aria-label="Buscar equipos"/></label>
                    </div>
                    {#if !equipos.some(coincide)}<p class="muted">No hay equipos con ese filtro.</p>{/if}
                {/if}
                {@const aires=devices.filter(d=>esAire(d) && coincide(d))}
                {@const teles=devices.filter(d=>esTv(d) && coincide(d))}
                {@const otros=devices.filter(d=>!esAire(d) && !esTv(d) && coincide(d))}
                {@const echos=ecos.filter(coincide)}
                <!-- computadora: cuadrícula de 3 columnas con contenedores simétricos; teléfono: grupos uno debajo del otro -->
                <div class="tablero">
                    {#if aires.length}
                        <section class="panel grupo-panel" class:ancho={teles.length}>
                            <header><h2><Zap size={18}/>Aires</h2><small class="muted">LG ThinQ · {enLinea(aires)}</small></header>
                            <Equipos equipos={aires} {encender} ocupado={!!busy} despertar={waking}/>
                        </section>
                    {/if}
                    {#if teles.length}
                        <section class="panel grupo-panel" class:ancho={!aires.length}>
                            <header><h2><Tv size={18}/>{teles.length===1?'Televisor':'Televisores'}</h2><small class="muted">LG webOS</small></header>
                            <Equipos equipos={teles} {encender} ocupado={!!busy} despertar={waking}/>
                        </section>
                    {/if}
                    {#if otros.length}
                        <section class="panel grupo-panel completo">
                            <header><h2><HousePlug size={18}/>Otros equipos</h2><small class="muted">LG ThinQ · {enLinea(otros)}</small></header>
                            <Equipos equipos={otros} {encender} ocupado={!!busy} despertar={waking}/>
                        </section>
                    {/if}
                    {#if alexa?.conectada}
                        <section class="panel grupo-panel">
                            <header>
                                <h2><Speaker size={18}/>Alexa</h2><small class="muted grow">{alexa.cuantas===1?'1 Echo':alexa.cuantas+' Echo'}</small>
                                <button class="btn ghost redondo" onclick={alexa.recargar} aria-label="Actualizar Alexa" title="Actualizar Alexa"><RefreshCw size={16}/></button>
                                {#if alexa.admin}<button class="btn ghost redondo" onclick={alexa.desconectar} aria-label="Desconectar Alexa" title="Desconectar Alexa"><Unplug size={16}/></button>{/if}
                            </header>
                            {#if echos.length}<Equipos equipos={echos} {tocar}/>
                            {:else}<p class="muted small">{alexa.cuantas?'No hay Echo con ese filtro.':'Tu cuenta no tiene bocinas Echo.'}</p>{/if}
                        </section>
                    {/if}
                    <section class="panel atajos">
                        <header><h2><Moon size={18}/>Atajos de la casa</h2></header>
                        <button class="atajo" onclick={modoNoche} disabled={nocheBusy} aria-busy={nocheBusy}><span class="ico violeta"><Moon size={17}/></span><b class="grow">Modo noche</b><ChevronRight size={16}/></button>
                        <button class="atajo" onclick={apagarTv} disabled={!!busy}><span class="ico rojo"><Power size={17}/></span><b class="grow">Apagar la TV</b><ChevronRight size={16}/></button>
                        <a class="atajo" href="#entretenimiento?vista=musica"><span class="ico verde"><Music size={17}/></span><b class="grow">Música en el Echo</b><ChevronRight size={16}/></a>
                        <small class="muted pie">Modo noche usa la rutina con ese nombre en Alexa.</small>
                    </section>
                    <section class="panel resumen-red">
                        <header><h2><ShieldCheck size={18}/>Red y privacidad</h2></header>
                        <div class="dato"><span class="ico verde"><ShieldCheck size={17}/></span><span><small>AdGuard DNS · bloqueadas</small><b>{red?.totals?.queries?pct(100*red.totals.blocked/red.totals.queries):red&&!red.configured?'Sin vincular':'Sin datos'}</b></span></div>
                        <div class="dato"><span class="ico azul"><Monitor size={17}/></span><span><small>Protección de contenido</small><b>{contenido?.rules?contenido.rules.filter(r=>r.enabled).length+' de '+contenido.rules.length+' activas':'Sin datos'}</b></span></div>
                        <div class="dato"><span class="ico violeta"><Globe size={17}/></span><span><small>Listas de la cuenta</small><b>{red?.lists?red.lists.filter(l=>l.enabled).length+(red.lists.filter(l=>l.enabled).length===1?' activa':' activas'):'Sin datos'}</b></span></div>
                        <a class="enlace" href="#redes">Abrir Red y privacidad</a>
                    </section>
                </div>
                {#if status.connected}
                    <small class="muted">{status.detail} · {status.country} · {devices.filter(d=>d.source==='local').length} TV locales · {devices.filter(d=>d.online).length} equipos LG en línea</small>
                    {#if !devices.length}<p class="muted">No se encontraron equipos LG. Comprueba la conexión y actualiza.</p>{/if}
                {:else if session.integrations}
                    <section class="panel setup"><span class="hero"><Cloud size={31}/></span><h2>Conecta directamente tu cuenta LG ThinQ</h2><p class="muted">Los electrodomésticos se consultan con la API oficial y los televisores webOS se descubren dentro de tu propia red.</p><div class="steps"><div><b>1</b><span>Genera un token personal en el portal oficial de LG.</span></div><div><b>2</b><span>Pégalo aquí y selecciona el país de tu cuenta.</span></div><div><b>3</b><span>Casita Hub combina ThinQ con la búsqueda local de televisores.</span></div></div><div class="row"><button class="btn primary polished" onclick={()=>configuring=true}><HousePlug size={16}/>Conectar LG ThinQ</button><a class="btn ghost polished" href="https://connect-pat.lgthinq.com" target="_blank" rel="noreferrer">Portal de tokens <ExternalLink size={14}/></a></div></section>
                {:else}<p class="muted">LG ThinQ aún no está configurado.</p>{/if}
            {/if}
        </div>
    {/snippet}
</AlexaPanel>

{#if configuring}<Modal title="Conectar LG ThinQ" onclose={()=>configuring=false} busy={busy==='connect'}><form class="modal" onsubmit={connect}><label class="field">País de la cuenta<select bind:value={config.country} required><option value="PA">Panamá</option><option value="US">Estados Unidos</option><option value="MX">México</option><option value="CO">Colombia</option><option value="CR">Costa Rica</option><option value="ES">España</option></select><small class="muted">Debe coincidir con el país donde registraste tu cuenta LG.</small></label><label class="field">Token personal<input bind:value={config.token} type="password" autocomplete="off" placeholder={status?.connected?'Déjalo vacío para conservar el actual':'thinqpat_…'} required={!status?.connected}/><small class="muted">Se cifra antes de guardarlo y nunca vuelve al navegador ni se incluye en GitHub.</small></label><div class="notice-box"><ShieldCheck size={17}/><span>La búsqueda y el control del televisor ocurren solamente en tu red local.</span></div><div class="pie"><button type="button" class="btn danger ghost" onclick={()=>desconectando=true} disabled={!status?.connected||busy==='connect'}>Desconectar</button><span class="grow"></span><button type="button" class="btn ghost" disabled={busy==='connect'} onclick={()=>configuring=false}>Cancelar</button><button class="btn primary" disabled={busy==='connect'}>{busy==='connect'?'Comprobando…':'Conectar'}</button></div></form></Modal>{/if}

{#if pending}
    <Modal title="Confirmar acción" onclose={()=>pending=null}>
        <div class="modal">
            <b>{pending.device.name}</b>
            {#each pending.actions as a}<div>{a.label}{a.control && a.control!=='button'?' · '+(etiquetas[a.value] || a.value):''}</div>{/each}
            <p class="muted small">Los cambios se aplicarán de inmediato.</p>
            <div class="pie"><span class="grow"></span><button class="btn ghost" onclick={()=>pending=null}>Cancelar</button><button class="btn primary" onclick={()=>enviar(pending.device,pending.actions)}>Confirmar</button></div>
        </div>
    </Modal>
{/if}
{#if nocheConfirmar}
    <ConfirmDialog title="Modo noche" text={'¿Activar la rutina Modo noche en '+nocheConfirmar.echo.name+'?'} confirmLabel="Activar" onconfirm={activarNoche} onclose={()=>nocheConfirmar=null} />
{/if}

{#if desconectando}<ConfirmDialog danger title="Desconectar LG ThinQ" text="¿Desconectar LG ThinQ? Se borra el token guardado y tendrás que volver a conectarlo." confirmLabel="Desconectar" onclose={()=>desconectando=false} onconfirm={async()=>{await disconnect();desconectando=false}}/>{/if}

<style>
    .hogar { display:grid; grid-template-columns:minmax(0,1fr); gap:20px; margin-bottom:20px; overflow-wrap:anywhere; }
    h1 { font-size:34px; line-height:1.15; font-weight:700; letter-spacing:-.03em; }
    .cabecera { align-items:end; }
    .cabecera .grow { flex-basis:145px; }
    .cabecera small { display:block; font-size:13px; margin-top:3px; }
    .cabecera small::before { content:''; display:inline-block; width:7px; height:7px; background:currentColor; border-radius:50%; margin-right:6px; vertical-align:middle; }
    .volver { color:var(--ink-3); display:inline-flex; align-items:center; gap:6px; text-decoration:none; font-size:13px; }
    small.on { color:var(--good-ink); }
    button { min-height:44px; }
    .aviso-vieja { font-size:12px; margin:4px 2px; }
    .interruptor { width:48px; height:44px; background:transparent; border:none; cursor:pointer; padding:0; }
    .interruptor i { display:block; padding:3px; background:var(--surface-4); border-radius:20px; }
    .interruptor i::before { content:''; display:block; width:22px; height:22px; background:var(--ink); border-radius:50%; }
    .interruptor[aria-checked=true] i { background:var(--accent); }
    .interruptor[aria-checked=true] i::before { margin-left:auto; }
    .tablero { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px; align-items:stretch; }
    .tablero > .panel { min-width:0; gap:14px; }
    .ancho { grid-column:span 2; } .completo { grid-column:1 / -1; }
    .grupo-panel header, .atajos header, .resumen-red header { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
    .tablero h2 { margin:0; font-size:17px; display:flex; align-items:center; gap:8px; }
    .tablero h2 :global(svg) { color:var(--accent-ink); }
    .redondo { width:44px; height:44px; min-height:44px; padding:0; border-radius:50%; justify-content:center; }
    .atajos, .resumen-red { display:flex; flex-direction:column; }
    .atajo, .dato { display:flex; align-items:center; gap:12px; min-height:52px; padding:8px 12px; border-radius:14px; border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink); font:inherit; text-align:left; text-decoration:none; cursor:pointer; }
    .dato { cursor:default; }
    .atajo:hover { border-color:var(--line-3); }
    .atajo b { font-size:14px; font-weight:600; }
    .dato span:last-child { display:grid; gap:1px; } .dato small { font-size:12px; color:var(--ink-3); } .dato b { font-size:15px; }
    .ico { width:34px; height:34px; border-radius:10px; flex:none; display:grid; place-items:center; }
    .violeta { background:color-mix(in srgb,var(--accent) 16%,transparent); color:var(--accent-ink); }
    .rojo { background:color-mix(in srgb,var(--crit) 16%,transparent); color:var(--crit-ink); }
    .verde { background:color-mix(in srgb,var(--good) 16%,transparent); color:var(--good-ink); }
    .azul { background:var(--surface-3); color:var(--ink-2); }
    .pie { margin-top:auto; font-size:12px; }
    .enlace { margin-top:auto; color:var(--accent-ink); font-size:13.5px; font-weight:600; text-decoration:none; }
    @media(width < 1100px) { .tablero { grid-template-columns:repeat(2,minmax(0,1fr)); } .ancho { grid-column:1 / -1; } }
    .filtros button { text-transform:capitalize; }
    .filtros [aria-pressed=true] { border-color:var(--accent); background:var(--accent-soft); color:var(--accent-ink); }
    .filtros label { position:relative; display:flex; align-items:center; width:min(100%,320px); margin-left:auto; }
    .filtros label :global(svg) { position:absolute; left:13px; color:var(--ink-3); pointer-events:none; }
    .filtros label input { padding-left:40px !important; }   /* gana al relleno general de los campos */
    .setup,.modal,.steps { display:grid; gap:14px; }
    .setup { max-width:740px; }
    .setup p { margin:0; }
    .steps div,.notice-box { display:flex; align-items:center; gap:10px; padding:10px; background:var(--surface-2); border-radius:12px; }
    :global(.spin) { animation:girar .9s linear infinite; }
    @keyframes girar { to { transform:rotate(360deg) } }
    @media(width < 820px) {
        h1 { font-size:28px; }
        .volver { justify-content:center; grid-row:span 2; width:44px; height:44px; border-radius:50%; background:var(--surface-2); margin-right:10px; }
        .volver span { display:none; }
        .cabecera .grow:has(.volver) { display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; }
        .volver + h1 { font-size:19px; }
        .cabecera .btn { padding-inline:12px; }
        .hogar { gap:14px; padding-inline:5px; }
        .cabecera { align-items:center; }
        .cabecera:has(.volver) :global(.segmento) { display:none; }
        .cabecera .volver + h1 { background:none; color:var(--ink); }
        /* teléfono: grupos sueltos, sin caja; los atajos y el resumen de red quedan en Inicio y en Red y privacidad */
        .tablero { grid-template-columns:minmax(0,1fr); gap:22px; }
        .tablero > .panel { padding:0; border:0; background:none; box-shadow:none; }
        .ancho, .completo { grid-column:auto; }
        .atajos, .resumen-red { display:none; }
        .filtros label { width:100%; flex:1 1 100%; margin-left:0; }
    }
</style>
