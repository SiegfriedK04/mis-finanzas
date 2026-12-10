<script>
    import { api, post, del, toast } from '../lib/api.svelte.js';
    import Head from '../components/Head.svelte';
    import { HousePlug, RefreshCw, Settings2, WifiOff, Power, Lightbulb, Fan, Blinds, Speaker, Gauge, Thermometer, PlugZap, Search, X, Send, ShieldCheck, Router, Play, CircleStop } from '@lucide/svelte';

    let status = $state(null), entities = $state([]), busy = $state(''), configuring = $state(false), filter = $state('all'), query = $state('');
    let config = $state({ url: 'http://homeassistant.local:8123', token: '', alexa_entity: '' });
    let pending = $state(null), alexaText = $state('');
    const controlDomains = new Set(['light','switch','fan','cover','media_player','button']);
    const labels = { light:'Luces',switch:'Interruptores',fan:'Ventiladores',cover:'Cortinas',media_player:'Multimedia',button:'Botones',sensor:'Sensores',binary_sensor:'Sensores',climate:'Clima',notify:'Alexa' };
    const actionNames = { turn_on:'Encender',turn_off:'Apagar',toggle:'Alternar',open_cover:'Abrir',close_cover:'Cerrar',stop_cover:'Detener',media_play_pause:'Reproducir/Pausar',press:'Ejecutar' };
    const iconFor = domain => ({ light:Lightbulb,switch:PlugZap,fan:Fan,cover:Blinds,media_player:Speaker,sensor:Gauge,binary_sensor:Gauge,climate:Thermometer,button:Power,notify:Speaker }[domain] || HousePlug);
    let visible = $derived(entities.filter(entity => (filter === 'all' || filter === entity.domain || filter === 'control' && controlDomains.has(entity.domain)) && (!query.trim() || `${entity.name} ${entity.id}`.toLowerCase().includes(query.toLowerCase()))));
    let players = $derived(entities.filter(entity => entity.domain === 'media_player'));

    async function load() {
        status = await api('/api/devices/status').catch(error => ({ ok:false, connected:false, detail:error.message }));
        if (status.connected) { config.url = status.url; config.alexa_entity = status.alexa_entity || ''; }
        if (status.ok) { await refresh(); }
    }
    async function refresh() { busy = 'refresh'; try { entities = await api('/api/devices'); } catch (error) { toast(error.message,true); entities=[]; } busy=''; }
    async function connect(e) { e.preventDefault(); busy='connect'; try { await post('/api/devices/connect',config); config.token=''; configuring=false; toast('Home Assistant conectado'); await load(); } catch(error){toast(error.message,true)} busy=''; }
    async function disconnect() { try { await del('/api/devices'); status={ok:false,connected:false,detail:'Home Assistant no está configurado'}; entities=[]; configuring=false; toast('Home Assistant desconectado'); } catch(error){toast(error.message,true)} }
    function propose(entity, action) { pending={kind:'device',entity,action}; }
    function proposeAlexa() { if (!alexaText.trim()) return; pending={kind:'alexa',command:alexaText.trim(),entity_id:config.alexa_entity}; }
    async function confirmAction() {
        busy='action';
        try {
            if (pending.kind === 'device') { await post('/api/devices/action',{entity_id:pending.entity.id,action:pending.action,confirmed:true}); toast(`${actionNames[pending.action]} enviado a ${pending.entity.name}`); }
            else { await post('/api/devices/alexa',{command:pending.command,entity_id:pending.entity_id,confirmed:true}); alexaText=''; toast('Comando enviado a Alexa'); }
            pending=null; await new Promise(resolve=>setTimeout(resolve,350)); await refresh();
        } catch(error){toast(error.message,true)} busy='';
    }
    load();
</script>

<Head title="Hogar y dispositivos" eyebrow="HOME ASSISTANT · PUENTE CON ALEXA">
    {#if status?.connected}<button class="btn ghost" onclick={refresh} disabled={busy==='refresh'}><RefreshCw size={15} />Actualizar</button>{/if}
    <button class="btn {status?.connected ? 'ghost' : 'primary'}" onclick={()=>{configuring=true}}><Settings2 size={16} />{status?.connected?'Configurar':'Conectar'}</button>
</Head>

{#if !status?.connected}
    <section class="panel setup"><span class="hero"><HousePlug size={31}/></span><h2>Conecta tus dispositivos sin entregar la cuenta de Amazon</h2><p class="muted">Mis Finanzas utiliza Home Assistant como puente. Allí puedes agregar la integración oficial <b>Alexa Devices</b> y mantener la autenticación de Amazon separada de esta aplicación.</p><div class="steps"><div><b>1</b><span>Instala o abre Home Assistant.</span></div><div><b>2</b><span>Agrega <strong>Alexa Devices</strong> y completa el acceso con MFA.</span></div><div><b>3</b><span>Crea un token de acceso de larga duración y conéctalo aquí.</span></div></div><button class="btn primary" onclick={()=>{configuring=true}}><Router size={16}/>Configurar conexión</button></section>
{:else}
    <section class="connection panel" class:offline={!status.ok}><div class="signal"><Router size={21}/></div><div class="grow"><b>{status.ok?'Home Assistant conectado':'Conexión no disponible'}</b><p class="muted small">{status.detail} · {status.url}</p></div><span class="chip {status.ok?'good':'crit'}">{status.ok?'En línea':'Sin conexión'}</span></section>

    {#if status.ok}
        <section class="panel alexa"><header><div class="alexa-mark"><Speaker size={21}/></div><div class="grow"><h2>Comando para Alexa</h2><p class="muted small">Se enviará como texto al dispositivo seleccionado, igual que si lo hubieras dicho.</p></div></header><div class="alexa-controls"><select bind:value={config.alexa_entity}><option value="">Selecciona un dispositivo Alexa</option>{#each players as player}<option value={player.id}>{player.name}</option>{/each}</select><input bind:value={alexaText} maxlength="180" placeholder="Ejemplo: apaga las luces de la sala" onkeydown={(e)=>{if(e.key==='Enter')proposeAlexa()}}/><button class="btn primary" onclick={proposeAlexa} disabled={!config.alexa_entity||!alexaText.trim()}><Send size={16}/>Preparar</button></div><p class="muted small safety"><ShieldCheck size={14}/>La aplicación siempre mostrará el comando antes de enviarlo.</p></section>

        <div class="toolbar"><div class="search"><Search size={16}/><input bind:value={query} placeholder="Buscar dispositivo…"/></div><div class="seg"><button class:on={filter==='all'} onclick={()=>filter='all'}>Todos</button><button class:on={filter==='control'} onclick={()=>filter='control'}>Controles</button><button class:on={filter==='sensor'} onclick={()=>filter='sensor'}>Sensores</button><button class:on={filter==='light'} onclick={()=>filter='light'}>Luces</button></div></div>

        {#if !visible.length}<section class="panel empty-state"><WifiOff size={27}/><h2>No hay dispositivos para este filtro</h2><p class="muted">Comprueba las integraciones y entidades disponibles en Home Assistant.</p></section>{/if}
        <div class="devices">{#each visible as entity (entity.id)}{@const Icon=iconFor(entity.domain)}<article class="panel device"><header><span class="device-icon"><Icon size={20}/></span><div class="grow"><h2>{entity.name}</h2><small class="muted">{labels[entity.domain]||entity.domain} · {entity.id}</small></div><span class="state">{entity.unit?`${entity.state} ${entity.unit}`:entity.state}</span></header>{#if entity.attributes.temperature!=null}<div class="reading"><Thermometer size={16}/>{entity.attributes.temperature}°</div>{/if}{#if entity.actions.length}<footer>{#each entity.actions as action}<button class="btn sm {action==='turn_off'||action==='close_cover'?'ghost':''}" onclick={()=>propose(entity,action)}>{#if action==='turn_on'}<Power size={14}/>{:else if action==='turn_off'}<CircleStop size={14}/>{:else if action==='media_play_pause'}<Play size={14}/>{/if}{actionNames[action]}</button>{/each}</footer>{/if}</article>{/each}</div>
    {/if}
{/if}

{#if configuring}<dialog open><form class="modal" onsubmit={connect}><header class="row"><h2 class="grow">Conectar Home Assistant</h2><button type="button" class="close" onclick={()=>configuring=false} aria-label="Cerrar"><X size={18}/></button></header><label class="field">Dirección<input bind:value={config.url} type="url" required placeholder="http://homeassistant.local:8123"/><small class="muted">Usa una dirección de la red local o una URL HTTPS privada de Tailscale Serve. No se aceptan servidores públicos.</small></label><label class="field">Token de larga duración<input bind:value={config.token} type="password" placeholder={status?.connected?'Déjalo vacío para conservar el actual':'Token de Home Assistant'} required={!status?.connected}/><small class="muted">Se cifra antes de guardarlo y nunca vuelve al navegador.</small></label><label class="field">Dispositivo Alexa para comandos<select bind:value={config.alexa_entity}><option value="">Configurar después</option>{#each players as player}<option value={player.id}>{player.name}</option>{/each}</select></label><div class="notice"><ShieldCheck size={17}/><span>La contraseña y el código MFA de Amazon se ingresan únicamente en Home Assistant.</span></div><footer class="row"><button type="button" class="btn danger ghost" onclick={disconnect} disabled={!status?.connected}>Desconectar</button><span class="grow"></span><button type="button" class="btn ghost" onclick={()=>configuring=false}>Cancelar</button><button class="btn primary" disabled={busy==='connect'}>{busy==='connect'?'Comprobando…':'Conectar'}</button></footer></form></dialog>{/if}

{#if pending}<dialog open><div class="modal"><header class="row"><h2 class="grow">Confirmar acción</h2><button class="close" onclick={()=>pending=null} aria-label="Cerrar"><X size={18}/></button></header>{#if pending.kind==='device'}<p>Se enviará <b>{actionNames[pending.action]}</b> a <b>{pending.entity.name}</b>.</p>{:else}<p>Alexa recibirá el comando:</p><blockquote>“{pending.command}”</blockquote>{/if}<p class="muted small">La acción se ejecutará inmediatamente en Home Assistant.</p><footer class="row"><span class="grow"></span><button class="btn ghost" onclick={()=>pending=null}>Cancelar</button><button class="btn primary" onclick={confirmAction} disabled={busy==='action'}>{busy==='action'?'Enviando…':'Confirmar'}</button></footer></div></dialog>{/if}

<style>
    .setup { max-width:720px; align-items:flex-start; padding:28px; }.setup h2,.setup p{margin:0}.hero{width:56px;height:56px;border-radius:18px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent-ink)}.steps{width:100%;display:grid;gap:9px;margin:8px 0}.steps div{display:flex;align-items:center;gap:10px;padding:11px 13px;border-radius:12px;background:var(--surface-2)}.steps b{width:25px;height:25px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent-ink)}
    .connection{flex-direction:row;align-items:center;margin-bottom:var(--gap)}.connection.offline{border-color:color-mix(in srgb,var(--crit) 35%,var(--line))}.connection p{margin:2px 0 0}.signal{width:39px;height:39px;border-radius:12px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent-ink)}
    .alexa{margin-bottom:var(--gap)}.alexa header p{margin:2px 0 0}.alexa-mark{width:40px;height:40px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(135deg,#24b8ff,#6558ff);color:white}.alexa-controls{display:grid;grid-template-columns:220px 1fr auto;gap:9px}.safety{display:flex;align-items:center;gap:6px;margin:0;color:var(--good-ink)}
    .toolbar{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-bottom:var(--gap);flex-wrap:wrap}.search{position:relative;min-width:260px;flex:1;max-width:440px}.search :global(svg){position:absolute;left:12px;top:12px;color:var(--ink-3)}.search input{padding-left:36px!important}
    .devices{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:var(--gap)}.device{gap:13px}.device-icon{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:var(--surface-3);color:var(--accent-ink)}.device h2{font-size:15px}.device small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.state{font-size:12px;padding:4px 8px;border-radius:999px;background:var(--surface-3);color:var(--ink-2);max-width:100px;overflow:hidden;text-overflow:ellipsis}.device footer{display:flex;gap:7px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:12px}.reading{display:flex;align-items:center;gap:6px;color:var(--ink-2)}.empty-state{max-width:560px;align-items:flex-start}.empty-state h2,.empty-state p{margin:0}
    .modal{display:flex;flex-direction:column;gap:14px}.modal header h2{font-size:19px}.modal footer{margin-top:3px}.close{width:32px;height:32px;border:0;border-radius:9px;background:transparent;color:var(--ink-3);display:grid;place-items:center;cursor:pointer}.close:hover{background:var(--surface-3);color:var(--ink)}.notice{display:flex;gap:8px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--good) 9%,var(--surface-2));color:var(--good-ink);font-size:13px}.notice :global(svg){flex:none}blockquote{margin:0;padding:12px 14px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:0 10px 10px 0}
    dialog[open]{position:fixed;inset:0;margin:auto;z-index:40;box-shadow:0 0 0 100vmax rgba(0,0,0,.52);max-height:92vh;overflow:auto}
    @media(max-width:760px){.alexa-controls{grid-template-columns:1fr}.toolbar{align-items:stretch}.search{max-width:none}.seg{width:100%}.seg button{flex:1}.connection{align-items:flex-start}}
</style>
