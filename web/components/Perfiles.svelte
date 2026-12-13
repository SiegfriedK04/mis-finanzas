<script>
    import {api,post,session,toast} from '../lib/api.svelte.js';
    import {preferences,updatePrefs,deviceOnly,cardNames} from '../lib/profile.svelte.js';
    import {ArrowUp,ArrowDown,ShieldCheck,UserRound,LayoutGrid,PanelLeft,Camera} from '@lucide/svelte';
    import {SECTIONS,TAB_LABELS,FIXED_SECTIONS,ADMIN_PAGES} from '../lib/secciones.js';
    let info=$state(null),people=$state([]),name=$state(session.user),saving=$state(false);
    const prefs=$derived(preferences.values);
    const menuHidden=$derived(prefs.menuHidden||[]),tabsHidden=$derived(prefs.tabsHidden||[]);
    const titles={resumen:'Inicio',ingresos:'Ingresos',gastos:'Gastos',presupuesto:'Presupuesto',agenda:'Agenda',compras:'Listas de compra',proyectos:'Proyectos',dispositivos:'Dispositivos',redes:'Red y privacidad',asistente:'Asistente',ajustes:'Ajustes'};
    const stamp=ms=>new Date(ms).toLocaleString('es-PA',{dateStyle:'medium',timeStyle:'short'});
    const labels={owner:'Gabriel',member:'Stephany'};
    api('/api/security').then(v=>info=v).catch(e=>toast(e.message,true));
    if(session.admin)api('/api/people').then(v=>people=v.filter(p=>p.scope==='member')).catch(e=>toast(e.message,true));
    async function change(body){
        if(saving||!confirm('¿Confirmas este cambio en el acceso o la asignación de perfiles del hogar?'))return;
        saving=true;
        try{info=await post('/api/security',{...body,confirmed:true});toast('Ajustes del hogar guardados')}
        catch(e){toast(e.message,true)}finally{saving=false}
    }
    function move(i,d){
        const order=prefs.order.slice();
        [order[i],order[i+d]]=[order[i+d],order[i]];updatePrefs({order});
    }
    async function avatar(event){
        try{
            const file=event.currentTarget.files[0];if(!file)return;
            if(file.size>12000000 || !['image/jpeg','image/png','image/webp'].includes(file.type))throw Error();
            const img=await createImageBitmap(file),n=Math.min(img.width,img.height);
            const c=document.createElement('canvas');c.width=c.height=160;
            c.getContext('2d').drawImage(img,(img.width-n)/2,(img.height-n)/2,n,n,0,0,160,160);
            img.close();updatePrefs({photo:c.toDataURL('image/jpeg',.8)},true);
        }catch{toast('Usa una imagen JPG, PNG o WebP de hasta 12 MB.',true)}
    }
</script>
<section class="panel prefs">
    <header><UserRound size={19}/><h2 class="grow">Mi perfil</h2><span class="chip">{session.admin?'Administrador':'Miembro'}</span></header>
    <div class="fields">
        <label class="field">Nombre<input maxlength="32" bind:value={name} onchange={()=>name.trim()&&updatePrefs({name:name.trim()},true)}/></label>
        <div class="field">Foto de perfil<div class="photo">{#if prefs.photo}<img src={prefs.photo} alt=""/>{/if}<label class="btn"><Camera size={15}/>{prefs.photo?'Cambiar foto':'Elegir foto'}<input type="file" hidden accept="image/jpeg,image/png,image/webp" onchange={avatar}/></label>{#if prefs.photo}<button class="btn ghost" onclick={()=>updatePrefs({photo:''},true)}>Quitar</button>{/if}</div></div>
    </div>
    <label class="line"><input type="checkbox" checked={preferences.device} onchange={e=>deviceOnly(e.currentTarget.checked)}/>Personalizar solo este navegador</label>
    <p class="muted small">{preferences.device?'Tus cambios de vista se quedan en este navegador. Al desactivar la opción se recuperan los ajustes del perfil.':'Tus preferencias se guardan en tu perfil y se cargan al abrir Casita Hub en tus equipos.'}</p>
    <div class="fields">
        <label class="field">Abrir al entrar<select value={prefs.start} onchange={e=>updatePrefs({start:e.currentTarget.value})}>{#each Object.entries(titles) as [key,title]}<option value={key}>{title}</option>{/each}</select></label>
        <label class="field">Vista para todas las secciones<select value={prefs.detailed?'full':'quick'} onchange={e=>updatePrefs({detailed:e.currentTarget.value==='full',views:{}})}><option value="quick">Rápida</option><option value="full">Detallada</option></select></label>
    </div>
    <p class="small muted">Puedes cambiar cada sección por separado. Elegir una vista general restablece esas excepciones.</p>
    <label class="line"><input type="checkbox" checked={prefs.notifications} onchange={()=>updatePrefs({notifications:!prefs.notifications})}/>Mostrar avisos de Agenda en el menú</label>
    <label class="line"><input type="checkbox" checked={prefs.hideMoney} onchange={()=>updatePrefs({hideMoney:!prefs.hideMoney})}/>Ocultar importes en los resúmenes</label>
    <details open><summary><LayoutGrid size={16}/> Personalizar Inicio</summary>
        <p class="small muted">Elige qué bloques ves al entrar y en qué orden.</p>
        {#each prefs.order.filter(k=>k!=='equipo'||session.admin) as key,i (key)}
        <div class="line"><label class="line grow"><input type="checkbox" checked={!prefs.hidden.includes(key)} disabled={!prefs.hidden.includes(key)&&prefs.order.filter(k=>!prefs.hidden.includes(k)).length<=1} onchange={()=>updatePrefs({hidden:prefs.hidden.includes(key)?prefs.hidden.filter(k=>k!==key):[...prefs.hidden,key]})}/>{cardNames[key]}</label>
        <button class="btn ghost" aria-label={'Subir '+cardNames[key]} disabled={!i} onclick={()=>move(prefs.order.indexOf(key),-1)}><ArrowUp size={16}/></button>
        <button class="btn ghost" aria-label={'Bajar '+cardNames[key]} disabled={prefs.order.indexOf(key)===prefs.order.length-1} onclick={()=>move(prefs.order.indexOf(key),1)}><ArrowDown size={16}/></button></div>
        {/each}
    </details>
    <details><summary><PanelLeft size={16}/> Personalizar menú</summary>
        <p class="small muted">Esconde las secciones que no usas y, dentro de cada una, las pestañas que no necesitas. Inicio y Ajustes siempre se muestran.</p>
        {#each SECTIONS as section (section.id)}
            {@const fixed=FIXED_SECTIONS.includes(section.id)}
            {@const tabsOf=section.pages.filter(p=>p!=='ajustes'&&(session.admin||!ADMIN_PAGES.includes(p)))}
            <div class="menu-item">
                <label class="line"><input type="checkbox" checked={fixed||!menuHidden.includes(section.id)} disabled={fixed} onchange={()=>updatePrefs({menuHidden:menuHidden.includes(section.id)?menuHidden.filter(x=>x!==section.id):[...menuHidden,section.id]})}/><b>{section.label}</b></label>
                {#if tabsOf.length>1||section.id==='ajustes'&&tabsOf.length}
                    <div class="tabs-of">
                        {#each tabsOf as page (page)}
                            {@const shown=!tabsHidden.includes(page)}
                            {@const last=shown&&section.id!=='ajustes'&&tabsOf.filter(x=>!tabsHidden.includes(x)).length<=1}
                            <label class="line"><input type="checkbox" checked={shown} disabled={last||(!fixed&&menuHidden.includes(section.id))} onchange={()=>updatePrefs({tabsHidden:shown?[...tabsHidden,page]:tabsHidden.filter(x=>x!==page)})}/>{TAB_LABELS[page]}</label>
                        {/each}
                    </div>
                {/if}
            </div>
        {/each}
    </details>
</section>
{#if info}
<section class="panel prefs">
    <header><ShieldCheck size={20}/><h2>Hogar y seguridad</h2></header>
    {#if session.admin}
        <details><summary>Integrantes y permisos</summary>
        {#each ['owner','member'] as role}
            <label class="field">{role==='owner'?'Administrador':'Miembro'} · {info[role]||'Sin identidad privada'}
            <select bind:value={info.linked[role]}>{#each people as p}<option value={p.id}>{p.name}</option>{/each}</select></label>
        {/each}
        <button class="btn ghost" disabled={saving} onclick={()=>change({linked:info.linked})}>Vincular personas financieras</button>
        <p class="muted">Servicios del hogar · {info.service||'Sin configurar'} · Sin inicio de sesión</p>
        <h3>Permisos de Stephany</h3>
        {#each [['enabled','Acceso a Casita Hub'],['dns','Administrar filtros de red y contenido'],['integrations','Gestionar Gmail, LG y el inicio del asistente']] as [k,label]}
            <label class="line"><input type="checkbox" checked={info.permissions[k]} disabled={saving} onchange={e=>{e.currentTarget.checked=info.permissions[k];change({permissions:{...info.permissions,[k]:!info.permissions[k]}})}}/>{label}</label>
        {/each}
        </details>
    {/if}
    <details><summary>Equipos y sesiones</summary>
        <p class="small muted">Bloquear un equipo impide su acceso a Casita Hub desde esa dirección de Tailscale. Para revocar su acceso a la red usa también la consola de Tailscale.</p>
        {#each info.devices as d}
            <div class="line"><span class="grow">{labels[d.profile]} · {d.label}<small>{stamp(d.seen)} {d.blocked?'· Bloqueado':''}</small></span>
            {#if d.id===session.session}<span class="chip">Este equipo</span>{:else if session.admin}<button disabled={saving} class="btn ghost" onclick={()=>change({device:d.id,blocked:!d.blocked})}>{d.blocked?'Habilitar':'Bloquear'}</button>{/if}</div>
        {/each}
        {#each info.locals as d}
            <div class="line"><span class="grow">Sesión local<small>Vence el {stamp(d.expires)}</small></span>
            {#if d.id===session.session}<span class="chip">Sesión actual</span>{:else}<button disabled={saving} class="btn ghost" onclick={()=>change({device:d.id,blocked:true,local:true})}>Cerrar</button>{/if}</div>
        {/each}
    </details>
    <details><summary>Actividad reciente</summary>
        {#each info.activity as entry}<div class="line">{labels[entry.profile]} · {entry.event}<small>{stamp(entry.stamp)}</small></div>{:else}<p>Sin cambios recientes</p>{/each}
    </details>
</section>
{/if}
<style>
.photo{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.photo img{width:40px;height:40px;border-radius:50%;object-fit:cover}.photo .btn{cursor:pointer}
.prefs{margin-bottom:var(--gap);display:grid;gap:12px;min-width:0;grid-template-columns:minmax(0,1fr)}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));align-items:end;gap:14px}
.line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-height:40px;font-size:14px}
.line input{width:19px;height:19px;accent-color:var(--accent);flex:none}
details{border-top:1px solid var(--line);padding-top:10px}summary{font-weight:600;cursor:pointer;line-height:2.2}summary :global(svg){vertical-align:middle}
p{margin:3px 0}.menu-item{padding:4px 0;border-top:1px solid var(--line)}.tabs-of{display:flex;flex-wrap:wrap;gap:0 18px;padding-left:29px}.tabs-of .line{min-height:34px;font-size:13.5px}small{display:block;color:var(--ink-3)}.field{overflow-wrap:anywhere;min-width:0}details .field{margin:12px 0}
</style>
