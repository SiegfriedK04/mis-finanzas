<script>
    import { onMount } from 'svelte';
    import { KeyRound, Monitor, Smartphone, RefreshCw } from '@lucide/svelte';
    import { api, post, session, toast } from '../../lib/api.svelte.js';

    let { info=$bindable(), pending, refresh, failed } = $props();
    let people=$state([]), codes=$state({}), saving=$state(false), now=$state(Date.now());
    const labels=$derived(Object.fromEntries([['owner','Administrador'],['member','Miembro']].map(([role,fallback])=>[role,people.find(p=>p.id===info?.linked?.[role])?.name||fallback])));
    const permissions=[
        ['enabled','Acceso a Casita Hub','Entrar con su perfil'],
        ['dns','Filtros de red','Administrar red y contenido'],
        ['integrations','Integraciones','Gestionar Gmail, LG e inicio del asistente']
    ];
    const stamp=ms=>new Date(ms).toLocaleString('es-PA',{dateStyle:'long',timeStyle:'short'});
    function dateLabel(ms, expires=false) {
        const date=new Date(ms);
        const today=new Date(now);
        const yesterday=new Date(now);
        yesterday.setDate(today.getDate()-1);
        const day=date.toLocaleDateString('es-PA',{day:'numeric',month:'short',year:date.getFullYear()===today.getFullYear()?undefined:'numeric'});
        if (expires) return 'Vence el '+day;
        const when=date.toDateString()===today.toDateString()?'Hoy':date.toDateString()===yesterday.toDateString()?'Ayer':day;
        return when+' '+date.toLocaleTimeString('es-PA',{hour:'numeric',minute:'2-digit'});
    }
    const icon=d=>d.local ? KeyRound : /iphone|ipad|android/i.test(d.label) ? Smartphone : Monitor;
    const approved=$derived(info ? [
        ...info.devices.filter(d=>d.approved&&!d.blocked),
        ...info.locals.map(d=>({...d,local:true,profile:'owner',label:'Sesión local de la PC'}))
    ] : []);
    const blocked=$derived(info?.devices.filter(d=>d.blocked) || []);

    onMount(()=>{
        api('/api/people').then(v=>people=v.filter(p=>p.scope==='member')).catch(e=>toast(e.message,true));
        const timer=setInterval(()=>now=Date.now(),15000);
        return ()=>clearInterval(timer);
    });
    async function change(body,question) {
        if (saving || (question && !confirm(question))) return;
        saving=true;
        try {
            info=await post('/api/security',{...body,confirmed:true});
            toast(body.approve ? 'Equipo aprobado' : 'Ajustes del hogar guardados');
        } catch(e) {
            toast(e.message,true);
            if (body.approve) await refresh();
        } finally {
            if (body.approve) delete codes[body.approve];
            saving=false;
        }
    }
</script>

{#if failed}
    <p class="errline" role="alert">No se pudieron actualizar los equipos.</p>
{:else if !info}
    <p role="status">Cargando equipos…</p>
{:else}
    {#each pending as device (device.id)}
        {@const elapsed=Math.max(0,Math.floor((now-device.created)/60000))}
        {@const minutes=Math.max(0,15-elapsed)}
        {@const DeviceIcon=icon(device)}
        <form onsubmit={e=>{e.preventDefault();change({approve:device.id,code:codes[device.id]})}}>
            <div class="request">
                <i><DeviceIcon size={20}/></i>
                <div><strong>{labels[device.profile]} · {device.label} pide entrar</strong>
                    <small title={stamp(device.created)}>{minutes ? (elapsed?'Hace '+elapsed+' min':'Ahora')+' · vence en '+minutes+' min' : 'Solicitud vencida'}</small>
                </div>
            </div>
            {#if minutes}
                <label for={'code-'+device.id}>Escribe el código de su pantalla</label>
                <input id={'code-'+device.id} type="text" inputmode="numeric" autocomplete="one-time-code" required
                    maxlength="4" pattern={"[0-9]{4}"} placeholder="0000" aria-label={'Código de '+labels[device.profile]+' · '+device.label} bind:value={codes[device.id]}/>
                <button class="btn primary" disabled={saving}>Aprobar</button>
            {/if}
            <button class="btn ghost danger" type="button" disabled={saving} onclick={()=>change({forget:device.id},'¿Rechazar la solicitud de este equipo?')}>Rechazar</button>
        </form>
    {/each}

    {#snippet devices(rows)}
        <div class="devices">
            <div class="device headings eyebrow" aria-hidden="true"><span>Equipo</span><span>Perfil</span><span>Visto</span></div>
            {#each rows as d (d.id)}
                {@const Icon=icon(d)}
                {@const current=d.id===session.session}
                <div class="device">
                    <span class="name"><i><Icon size={16}/></i><b><span class="mobile">{labels[d.profile]} ·{' '}</span>{d.label}</b></span>
                    <span class="who">{labels[d.profile]}</span>
                    <small class="date" title={stamp(d.local?d.expires:d.seen)}>{d.local?dateLabel(d.expires,true):current?'Ahora':dateLabel(d.seen)}</small>
                    <div class="actions">
                        {#if current}
                            <b class="current">{d.local?'Sesión actual':'Este equipo'}</b>
                        {:else if d.local}
                            <button class="btn sm" disabled={saving} onclick={()=>change({device:d.id,local:true,blocked:true},'¿Cerrar esta sesión local?')}>Cerrar</button>
                        {:else}
                            <button class="btn sm" disabled={saving} onclick={()=>change({device:d.id,blocked:!d.blocked},
                                d.blocked?'¿Devolver el acceso a este equipo?':'¿Revocar el acceso de este equipo a Casita Hub?')}>{d.blocked?'Habilitar':'Bloquear'}</button>
                            {#if d.blocked}<button class="btn sm ghost danger" disabled={saving} onclick={()=>change({forget:d.id},'¿Quitar el equipo bloqueado de la lista?')}>Quitar</button>{/if}
                        {/if}
                    </div>
                </div>
            {/each}
        </div>
    {/snippet}
    <section>
        <h3 class="eyebrow">Equipos aprobados</h3>
        {#if approved.length}{@render devices(approved)}{:else}<p class="muted small">Aún no hay equipos aprobados.</p>{/if}
    </section>
    {#if blocked.length}
        <section><h3 class="eyebrow">Equipos bloqueados</h3>{@render devices(blocked)}</section>
    {/if}

    <section>
        <h3 class="eyebrow">Lo que puede hacer Stephany</h3>
        <div class="permissions">
            {#each permissions as [key,title,hint]}
                <button role="switch" aria-checked={info.permissions[key]} disabled={saving}
                    onclick={()=>change({permissions:{...info.permissions,[key]:!info.permissions[key]}},'¿Cambiar el permiso «'+title+'» de Stephany?')}>
                    <span class="grow">{title}<small>{hint}</small></span><i></i>
                </button>
            {/each}
        </div>
    </section>

    <details>
        <summary>Integrantes y permisos</summary>
        <div class="fields">
            {#each ['owner','member'] as role}
                <label class="field">{role==='owner'?'Administrador':'Miembro'} · {info[role]||'Sin identidad privada'}
                    <select bind:value={info.linked[role]}>{#each people as p}<option value={p.id}>{p.name}</option>{/each}</select>
                </label>
            {/each}
        </div>
        <button class="btn" disabled={saving||!people.length} onclick={()=>change({linked:info.linked},'¿Confirmas la asignación de personas financieras?')}>Vincular personas financieras</button>
        <p class="small muted">Servicios del hogar · {info.service||'Sin configurar'} · Sin inicio de sesión</p>
    </details>
    <details>
        <summary>Actividad reciente</summary>
        {#each info.activity as entry}
            <div class="activity">{labels[entry.profile]} · {entry.event}<small>{stamp(entry.stamp)}</small></div>
        {:else}<p>Sin cambios recientes</p>{/each}
    </details>
    <p class="small muted">Cada teléfono o PC que entra por Tailscale se aprueba con el código que muestra su pantalla. Bloquearlo revoca su acceso a Casita Hub. Para sacarlo de la red usa también la consola de Tailscale.</p>
{/if}
<button class="btn ghost reload" disabled={saving} onclick={refresh}><RefreshCw size={15}/>Actualizar la lista</button>

<style>
    h3 { margin-bottom:9px; letter-spacing:.06em }
    p { margin:0 }
    small { display:block; font-size:12.5px; font-weight:400; color:var(--ink-3) }
    i { display:grid; place-items:center; width:32px; height:32px; border-radius:9px; background:var(--surface-3); flex:none; color:var(--ink-2) }
    form { display:grid; grid-template-columns:minmax(0,1fr) minmax(110px,22%) auto auto; align-items:center; gap:0 14px; padding:18px; border-radius:var(--radius); border:1px solid color-mix(in srgb,var(--warn) 40%,transparent); background:color-mix(in srgb,var(--warn) 12%,var(--surface)) }
    .request,.name,.actions,.permissions button { display:flex; align-items:center; gap:10px }
    .request { gap:14px; font-size:16px }
    .request i { background:var(--warn); color:var(--surface); width:44px; height:44px; border-radius:12px }
    .request small, form label { color:var(--warn-ink); font-size:13px }
    form label { grid-row:2; padding-left:58px }
    form input[type=text][inputmode=numeric] { grid-area:1/2/3; text-align:center; font-size:23px; height:50px; letter-spacing:.3em; padding:0 0 0 .3em; font-weight:600; background:var(--surface); font-variant-numeric:tabular-nums }
    form .primary { grid-area:1/3/3; min-height:48px; padding-inline:19px; font-weight:650 }
    form .danger { grid-area:1/4/3; border-color:transparent }
    .device { display:grid; grid-template-columns:minmax(0,1.35fr) minmax(0,.8fr) minmax(0,1fr) 96px; gap:14px; align-items:center; font-size:14px; padding:10px 0; border-top:1px solid var(--line) }
    .headings { border:none; padding:0 0 6px; font-size:11.5px }
    .name b { font-weight:550 }
    .date,.who { color:var(--ink-2); font-size:13.5px }
    .actions { justify-content:flex-end; flex-wrap:wrap; gap:4px }
    .actions button { min-height:35px; padding-inline:13px }
    .current { color:var(--good-ink); background:color-mix(in srgb,var(--good) 15%,transparent); border-radius:99px; padding:4px 8px; font-size:12px; text-align:center }
    .mobile { display:none }
    .permissions { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px }
    .permissions button { padding:14px; border:1px solid var(--line-2); border-radius:14px; background:var(--surface-2); text-align:left; cursor:pointer; font-size:14px; font-weight:500 }
    .permissions i { display:flex; width:46px; height:28px; padding:3px; border:1px solid var(--line-2); background:var(--surface-4); border-radius:99px }
    .permissions i:before { content:''; width:20px; height:20px; border-radius:50%; background:var(--ink) }
    .permissions [aria-checked=true] i { background:var(--accent); justify-content:flex-end }
    :global([data-mode=light]) .permissions i:before { background:var(--surface) }
    .permissions button:disabled { cursor:wait; opacity:.7 }
    details { border-top:1px solid var(--line-2) }
    summary { line-height:44px; font-weight:600; cursor:pointer }
    details .btn { margin:12px 0 }
    .activity { padding:9px 0; border-top:1px solid var(--line); font-size:14px }
    .reload { justify-self:start }
    @container (width < 655px) {
        form { grid-template-columns:minmax(0,1fr) auto; gap:12px 8px; padding:16px }
        .request, form label { grid-column:1/-1; padding:0 }
        form input[type=text][inputmode=numeric], form .primary, form .danger { grid-area:auto }
        form .danger { justify-self:start; padding-inline:2px; grid-column:1/-1 }
        .devices,.permissions { background:var(--surface); border-radius:var(--radius); border:1px solid var(--line-2); padding-inline:13px; display:block }
        .device { grid-template-columns:minmax(0,1fr) auto; gap:0 8px; padding:9px 0 }
        .device:nth-child(2) { border:none }
        .who,.headings { display:none }
        .mobile { display:inline }
        .name { position:relative; padding-left:42px; align-self:end }
        .name i { position:absolute; left:0; top:3px }
        .date { grid-column:1; padding-left:42px; align-self:start; font-size:12px }
        .actions { grid-area:1/2/3; max-width:94px }
        .permissions button { border:none; border-radius:0; background:none; width:100%; min-height:62px; padding:10px 0; font-size:15px }
        .permissions button + button { border-top:1px solid var(--line) }
    }
    @container (width < 315px) {
        form { padding:12px }
        form .primary { padding-inline:11px }
        .devices { padding-inline:8px }
        .device { grid-template-columns:minmax(0,1fr) }
        .actions { grid-area:auto; max-width:none; margin-top:6px }
    }
    @media (width < 820px) { .actions button { min-height:44px } }
</style>
