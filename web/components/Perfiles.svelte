<script>
    import {api, del, session, toast} from '../lib/api.svelte.js';
    import {ago} from '../lib/fmt.js';
    import {preferences, updatePrefs, deviceOnly} from '../lib/profile.svelte.js';
    import {Camera} from '@lucide/svelte';
    let name = $state(session.user);
    const prefs = $derived(preferences.values);
    // El servidor solo devuelve los equipos y la actividad propios a un miembro.
    const personal = session.admin ? null : api('/api/security');
    // «Mi teléfono»: el servidor lo aprende cuando abres Casita desde un iPhone con tu perfil.
    let telefono = $state(null);
    api('/api/telefono').then(r=>telefono=r.telefono).catch(()=>{});
    async function olvidarTelefono(){
        try{await del('/api/telefono');telefono=null;toast('Olvidé tu teléfono.')}catch(error){toast(error.message,true)}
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
    <div class="fields">
        <label class="field">Nombre<input maxlength="32" bind:value={name} onchange={()=>name.trim()&&updatePrefs({name:name.trim()},true)}/></label>
        <div class="field">Foto de perfil<div class="photo">{#if prefs.photo}<img src={prefs.photo} alt=""/>{/if}<label class="btn"><Camera size={15}/>{prefs.photo?'Cambiar foto':'Elegir foto'}<input type="file" hidden accept="image/jpeg,image/png,image/webp" onchange={avatar}/></label>{#if prefs.photo}<button class="btn ghost" onclick={()=>updatePrefs({photo:''},true)}>Quitar</button>{/if}</div></div>
    </div>
    <div class="field">Mi teléfono
        {#if telefono}<p class="line">{telefono.modelo} · visto {ago(telefono.visto)}{telefono.ip?' · '+telefono.ip:''} <button class="btn ghost" onclick={olvidarTelefono}>Olvidar</button></p>
        {:else}<p class="muted small">Aún no lo conozco. Abre Casita desde tu iPhone con tu perfil y lo anoto.</p>{/if}
    </div>
    <label class="line"><input type="checkbox" checked={preferences.device} onchange={e=>deviceOnly(e.currentTarget.checked)}/>Personalizar solo este navegador</label>
    <p class="muted small">{preferences.device?'Las vistas se guardan aquí hasta que desactives la opción. Tu foto y colores se comparten entre tus equipos.':'Tus preferencias se guardan en tu perfil y se cargan al abrir Casita Hub en tus equipos.'}</p>

    <label class="line"><input type="checkbox" checked={prefs.hideMoney} onchange={()=>updatePrefs({hideMoney:!prefs.hideMoney})}/>Ocultar importes en los resúmenes</label>
    {#if session.admin}
        <a class="btn" href="#ajustes?grupo=equipos">Perfil y hogar › Equipos y sesiones</a>
    {:else}
        {#await personal}
            <p role="status">Cargando tus equipos…</p>
        {:then info}
            <details>
                <summary>Mis equipos</summary>
                {#each info.devices as d (d.id)}
                    <p class="line">{d.label} · {d.id===session.session?'Este equipo':d.blocked?'Bloqueado':d.approved?ago(d.seen):'Pendiente'}</p>
                {:else}<p>Sin equipos</p>{/each}
            </details>
            <details>
                <summary>Mi actividad reciente</summary>
                {#each info.activity as entry}
                    <p class="line">{entry.event} · {new Date(entry.stamp).toLocaleString('es-PA')}</p>
                {:else}<p>Sin actividad reciente</p>{/each}
            </details>
        {:catch}
            <p role="alert">No se pudieron cargar tus equipos y tu actividad.</p>
        {/await}
    {/if}
</section>
<style>
.photo{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.photo img{width:40px;height:40px;border-radius:50%;object-fit:cover}.photo .btn{cursor:pointer}
.prefs{display:grid;gap:12px;min-width:0;grid-template-columns:minmax(0,1fr)}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));align-items:end;gap:14px}
.line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-height:44px;font-size:14px}
.line input{width:19px;height:19px;accent-color:var(--accent);flex:none}

summary { line-height:44px; cursor:pointer }
p { margin:0 }
</style>
