<script>
    import { onMount, untrack } from 'svelte';
    import { session, api, post, toast } from '../../lib/api.svelte.js';
    import { Tv, Power, VolumeX, Volume2, LogIn, Plus, Minus, Rocket, LayoutGrid, GripVertical, Eye, EyeOff, ArrowUp, ArrowDown, Image, X, Download, Link2 } from '@lucide/svelte';
    import { imagen, lectura } from './Equipos.svelte';
    import { leerFotos, guardarFotos } from '../../lib/galeria-local.js';

    let { equipo, enviar, encender, ocupado, esperando, autoInicio, consultarApps } = $props();
    const detailId=untrack(()=>equipo.id);
    let apps=$state([]), launchUrl=$state(''), clock=$state(new Date()), input=$state(false), muted=$state(false);
    let subir, drag=$state(null), destino=$state(null);
    const volumen=$derived(equipo.volume ?? lectura(equipo,'Volumen'));
    const deshabilitado=$derived(ocupado || !equipo.online || esperando);
    const entradas=$derived(apps.filter(a=>/hdmi|livetv|entrada|input/i.test(a.name+' '+a.id)));
    const fondos={aurora:'Aurora',midnight:'Medianoche',sunset:'Atardecer',forest:'Bosque'};
    let order=$state([]), hidden=$state([]), appsLoaded=$state(false), appsBusy=$state(false), wallpaper=$state('aurora'), customWallpaper=$state('');
    const backgrounds={aurora:'linear-gradient(145deg,#0b1d36,#1b5162 55%,#30406e)',midnight:'linear-gradient(145deg,#0f172a,#24233b 65%,#492b5a)',sunset:'linear-gradient(150deg,#3c173d,#8b4250 65%,#ed986b)',forest:'linear-gradient(145deg,#102c2a,#324f3b 65%,#486f56)',custom:''};
    const brands=[[/crunchyroll/i,'#f47521','#fff','CR'],[/disney/i,'#123bce','#fff','D'],[/jellyfin/i,'#7856d3','#fff','J'],[/spotify/i,'#18b653','#fff','S'],[/hbo|max/i,'#111827','#fff','HBO Max'],[/hdmi/i,'#334155','#fff','HDMI 2'],[/netflix/i,'#e50914','#fff','N'],[/prime/i,'#00a8df','#fff','P'],[/stremio/i,'#5744bc','#fff','Stremio'],[/youtube/i,'#ff0033','#fff','Y']];
    function brandFor(app){return brands.find(b=>b[0].test(app.name+' '+app.id))||[null,'#465265','#fff',app.name.slice(0,1).toUpperCase()]}
    function wallpaperStyle(){return wallpaper==='custom'&&customWallpaper?`linear-gradient(#07111c55,#07111c88),url("${customWallpaper}")`:backgrounds[wallpaper]||backgrounds.aurora}
    let hiddenPhotos=$state([]), gallery=$state([]),idleSeconds=$state(60),sending=$state(false),processing=$state(false);
    async function uploadWallpaper(event){
        const input=event.currentTarget,files=Array.from(input.files||[]);
        input.value='';
        if(files.length+gallery.length>8)return toast('Puedes guardar hasta ocho fotos.',true);
        processing=true;
        try{
            for(const file of files){
                if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20000000)throw Error();
                const bitmap=await createImageBitmap(file);
                const canvas=document.createElement('canvas'),scale=Math.min(1,1920/bitmap.width,1080/bitmap.height);
                canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
                canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
                let photo=canvas.toDataURL('image/jpeg',.87);
                for(let q=.76;q>.19&&photo.length>465000;q-=.1)photo=canvas.toDataURL('image/jpeg',q);
                if(photo.length>465000)throw Error();
                if(!mounted)return;
                if(!gallery.includes(photo))gallery=[...gallery,photo];
                customWallpaper=photo;wallpaper='custom';saveLauncher(true);
            }
        }catch{toast('Elige una foto JPG, PNG o WebP de hasta 20 MB.',true)}finally{processing=false}
    }
    function removePhoto(photo){
        const i=gallery.indexOf(photo);hiddenPhotos=hiddenPhotos.filter(x=>x!==i).map(x=>x>i?x-1:x);gallery=gallery.filter(item=>item!==photo);
        if(photo===customWallpaper){customWallpaper=gallery[0]||'';if(!customWallpaper)wallpaper='aurora'}
        saveLauncher(true);
    }
    async function applyBackground(){
        sending=true;
        try{
            const result=await post('/api/devices/'+encodeURIComponent(detailId)+'/gallery',{
                gallery,hiddenPhotos,idleSeconds,background:backgrounds[wallpaper]||backgrounds.aurora,wallpaper:wallpaper==='custom'?customWallpaper:''
            });
            toast(result.opened?'Fondos aplicados en la TV':'Fondos instalados. Abre Casita Hub en la TV.');
        }catch(error){toast(error.message,true)}finally{sending=false}
    }
    function exportLauncher(){
        const data={
            title:'Casita Hub',hidden:[...hidden],
            apps:orderedApps.map(a=>({id:a.id,name:a.name,icon:a.icon,brand:brandFor(a).slice(1)})),
            background:backgrounds[wallpaper]||backgrounds.aurora,
            wallpaper:wallpaper==='custom'?customWallpaper:''
        };
        const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
        const url=URL.createObjectURL(blob);
        const link=document.createElement('a');
        link.href=url;
        link.download='casita-tv-launcher.json';
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
    }

    let orderedApps=$derived([...apps].sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):Infinity)-(order.includes(b.id)?order.indexOf(b.id):Infinity)));

    let mounted=true;
    let fotosListas=false;
    function restaurar(){
        let saved={};
        try { saved=JSON.parse(localStorage.getItem('casita.webos.launcher.'+detailId)||'{}')||{}; } catch { saved={}; }
        order=saved.order||[];hidden=saved.hidden||[];wallpaper=saved.wallpaper||'aurora';hiddenPhotos=saved.hiddenPhotos||[];idleSeconds=saved.idleSeconds??60;apps=saved.apps||[];appsLoaded=!!apps.length;
        // Versiones anteriores guardaban las fotos en localStorage: se pasan a IndexedDB y se quitan de allí.
        const viejas=Array.isArray(saved.gallery)?saved.gallery:[];
        // Solo se quitan de localStorage cuando IndexedDB las guardó: si falla (navegación privada), se quedan donde estaban.
        let migradas=false;
        const cargar=viejas.length?guardarFotos(detailId,viejas).then(()=>{migradas=true;return viejas}):leerFotos(detailId);
        cargar.catch(()=>viejas).then(fotos=>{
            if(!mounted)return;
            gallery=fotos;fotosListas=migradas||!viejas.length;
            customWallpaper=fotos[saved.photoIndex]||'';
            if(wallpaper==='custom'&&!customWallpaper)wallpaper='aurora';
            if(migradas)saveLauncher();
        });
    }
    // fotos=true solo cuando cambia la galería: abrir la TV o reordenar apps no vuelve a escribir las fotos
    function saveLauncher(fotos=false){
        // sin IndexedDB las fotos siguen viviendo en localStorage, como antes
        const datos={order,hidden,wallpaper,photoIndex:gallery.indexOf(customWallpaper),hiddenPhotos,idleSeconds,apps,...(fotosListas?{}:{gallery})};
        try{localStorage.setItem('casita.webos.launcher.'+detailId,JSON.stringify(datos))}catch{toast('No se pudo guardar la personalización.',true)}
        if(fotos&&fotosListas)guardarFotos(detailId,gallery).catch(()=>toast('No se pudieron guardar las fotos en este navegador.',true));
    }
    function moveApp(id,offset){const ids=orderedApps.map(app=>app.id);const from=ids.indexOf(id),to=from+offset;if(to<0||to>=ids.length)return;[ids[from],ids[to]]=[ids[to],ids[from]];order=ids;saveLauncher()}
    function toggleHidden(id){hidden=hidden.includes(id)?hidden.filter(value=>value!==id):[...hidden,id];saveLauncher()}
    function resetLauncher(){order=[];hidden=[];saveLauncher()}


    async function loadApps(force=false,quiet=false){
        if(appsBusy)return;
        appsBusy=true;
        try{
            const path='/api/devices/'+encodeURIComponent(detailId)+'/apps';
            const result=force?await post(path,{}):await api(path);
            if(!mounted)return;
            apps=result;
            appsLoaded=true;
            saveLauncher();
            if(!quiet)toast('Control webOS autorizado');
            if(!equipo.app)consultarApps();
        }catch(error){if(!quiet)toast(error.message,true)}
        finally{appsBusy=false}
    }
    function accion(id,value,message){return enviar(equipo,[{id,value}],message)}
    async function abrir(app){
        if(await accion('launch',app.id,'Aplicación abierta en la TV')){
            input=false;
            consultarApps();
        }
    }
    async function silencio(value){
        if(await accion('mute',value,value?'TV silenciada':'Sonido activado')) muted=value;
    }
    function arrastrar(event,index){
        event.currentTarget.setPointerCapture(event.pointerId);
        drag=index;
    }
    function mover(event){
        if(drag===null)return;
        const fila=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-fila]');
        destino=fila?Number(fila.dataset.fila):null;
    }
    function soltar(){
        if(drag!==null && destino!==null && drag!==destino){
            const ids=orderedApps.map(a=>a.id);
            ids.splice(destino,0,...ids.splice(drag,1));
            order=ids;
            saveLauncher();
        }
        drag=destino=null;
    }
    restaurar();
    onMount(()=>{
        const timer=setInterval(()=>clock=new Date(),30000);
        return ()=>{ mounted=false; clearInterval(timer); };
    });
    $effect(()=>{
        if(equipo.source==='local' && equipo.online) untrack(()=>loadApps(false,true));
    });
</script>

{#snippet logo(app)}
    {@const brand=brandFor(app)}
    <span class="logo" class:grande={brand[3].length===1} style:background-color={brand[1]} style:color={brand[2]}>
        {#if app.icon?.startsWith('data:image/')}<img src={app.icon} alt=""/>{:else}{brand[3]}{/if}
    </span>
{/snippet}
{#snippet encendido()}
    <button class="power btn" aria-label={equipo.online?'Apagar':'Encender'} disabled={ocupado||esperando||(!equipo.online&&!equipo.wake_available)} onclick={()=>encender(equipo)}>
        <Power size={20}/><span>{equipo.online?'Apagar':'Encender'}</span>
    </button>
{/snippet}
<div class="tv">
    <div class="mando">
        <section class="panel foto">
            <img src={imagen(equipo)} alt={equipo.type_name} width="320" height="190" loading="lazy" decoding="async"/>
            <div class="row">
                <div class="grow">
                    <div class="eyebrow">{equipo.app && equipo.online?'Abierta ahora':'LG webOS'}</div>
                    <h2>{esperando?'Encendiendo…':equipo.online && equipo.app || equipo.state}</h2>
                    <small class="muted">{equipo.model}</small>
                </div>
                {@render encendido()}
            </div>
        </section>
        <section class="panel remoto">
            <header><Tv size={18}/><div><h2>Control remoto</h2><small class="muted">Encendido por la red local</small></div></header>
            <div class="acciones">
                {@render encendido()}
                <button class="btn" disabled={deshabilitado} onclick={()=>silencio(!muted)}>
                    {#if muted}<Volume2 size={17}/>Activar sonido{:else}<VolumeX size={17}/>Silenciar{/if}
                </button>
                <button class="btn" disabled={deshabilitado} aria-expanded={input} onclick={()=>input=!input}><LogIn size={17}/>Entrada</button>
            </div>
            {#if input}
                <div class="row">
                    {#each entradas as app}<button class="btn" onclick={()=>abrir(app)} disabled={deshabilitado}>{app.name}</button>{/each}
                    <button class="btn" onclick={()=>abrir({id:'com.webos.app.inputpicker'})} disabled={deshabilitado}>Elegir en la TV</button>
                </div>
            {/if}
            <div class="row volumen">
                <button class="btn" aria-label="Bajar volumen en 5" disabled={deshabilitado} onclick={()=>accion('volume_down',null,'Volumen reducido')}><Minus size={18}/></button>
                <div class="grow"><small>Volumen · pasos de 5 {#if volumen!=null}<b>{volumen}</b>{/if}</small>
                    {#if volumen!=null}<div class="bar"><i style:width={parseInt(volumen)+'%'}></i></div>{/if}
                </div>
                <button class="btn" aria-label="Subir volumen en 5" disabled={deshabilitado} onclick={()=>accion('volume_up',null,'Volumen aumentado')}><Plus size={18}/></button>
            </div>
            {#if esperando}<small role="status">Esperando la confirmación de webOS…</small>
            {:else if !equipo.online}<small class="muted">Activa «Encender mediante Wi-Fi» en la TV. Si no se detectó su dirección de red, enciéndela una vez y actualiza.</small>{/if}
            <details>
                <summary>Enlace, sonido y conexión</summary>
                <form onsubmit={e=>{e.preventDefault();accion('open_url',launchUrl.trim(),'Enlace enviado a la TV')}}>
                    <input type="url" required aria-label="Enlace para la TV" bind:value={launchUrl} placeholder="https://…"/>
                    <button class="btn" disabled={!launchUrl.trim()||deshabilitado}><Link2 size={16}/>Enviar enlace</button>
                </form>
                <button class="btn ghost" disabled={deshabilitado} onclick={()=>silencio(false)}>Activar sonido</button>
                {#each equipo.readings as dato}<p class="muted small">{dato.label} · {dato.value}</p>{/each}
            </details>
        </section>
    </div>

    <section class="panel lanzador">
        <div class="vista">
            <header><Rocket size={19}/><div><h2>Lanzador <span class="pc">en la TV</span><span class="tel">de aplicaciones</span></h2><small class="muted">Ordena y oculta accesos sin tocar las apps de la TV</small></div></header>
            <div class="preview" style:background-image={wallpaperStyle()}>
                <div class="row"><div class="grow"><small>CASITA HUB</small><h3>Mis aplicaciones</h3></div><b>{clock.toLocaleTimeString('es-PA',{hour:'numeric',minute:'2-digit',hourCycle:'h23'})}</b></div>
                <div class="iconos">
                    {#each orderedApps.filter(a=>!hidden.includes(a.id)) as app (app.id)}
                        <button disabled={deshabilitado} onclick={()=>abrir(app)}>{@render logo(app)}<span class="nombre">{app.name}</span></button>
                    {:else}<small>{appsBusy?'Consultando webOS…':appsLoaded?'No hay accesos visibles':'Carga las aplicaciones de la TV'}</small>{/each}
                </div>
            </div>
        </div>
        <div class="ajustes">
            <div class="eyebrow">Fondo</div>
            <div class="fondos">
                {#each Object.entries(fondos) as [id,nombre]}
                    <button aria-pressed={wallpaper===id} onclick={()=>{wallpaper=id;saveLauncher()}}><span style:background={backgrounds[id]}></span>{nombre}</button>
                {/each}
                <button onclick={()=>subir.click()} disabled={processing||sending} aria-label="Añadir fotos"><span><Image size={16}/></span>Fotos</button>
                <input hidden bind:this={subir} type="file" multiple accept="image/jpeg,image/png,image/webp" onchange={uploadWallpaper}/>
            </div>
            {#each gallery as photo,i}
                <div class="row">
                    <button class="foto-btn" aria-pressed={wallpaper==='custom'&&customWallpaper===photo} onclick={()=>{customWallpaper=photo;wallpaper='custom';saveLauncher()}}><img src={photo} alt={'Usar fondo '+(i+1)}/></button>
                    <button class="btn" aria-label={(hiddenPhotos.includes(i)?'Mostrar':'Ocultar')+' foto '+(i+1)} onclick={()=>{hiddenPhotos=hiddenPhotos.includes(i)?hiddenPhotos.filter(x=>x!==i):[...hiddenPhotos,i];saveLauncher()}}>{#if hiddenPhotos.includes(i)}<EyeOff size={16}/>{:else}<Eye size={16}/>{/if}</button>
                    <button class="btn" aria-label={'Quitar fondo '+(i+1)} onclick={()=>removePhoto(photo)}><X size={16}/></button>
                </div>
            {/each}
            <div class="espera"><span>Reposo tras</span><div class="seg" role="group" aria-label="Tiempo de espera para mostrar los fondos">
                {#each [30,60,120,300,0] as segundos}
                    <button class:on={idleSeconds===segundos} aria-pressed={idleSeconds===segundos}
                        onclick={()=>{idleSeconds=segundos;saveLauncher()}}>{segundos===0?'Nunca':segundos===30?'30 s':segundos/60+' min'}</button>
                {/each}
            </div></div>
            <details>
                <summary>Fotos y envío a la TV</summary>
            <small class="muted">En reposo, las fotos o los fondos cambian cada 30 segundos. Pulsa una tecla para volver.</small>
                {#if session.integrations}<small class="muted">Al enviar se instalan los fondos y las fotos y se abre el lanzador en modo desarrollador.</small>{/if}
            </details>
            {#if session.integrations}
                <button class="tile auto" role="switch" aria-checked={!!equipo.auto_launch} onclick={()=>autoInicio(equipo)}>
                    <span><b>Abrir al encender la TV</b><small class="muted">Una vez, con la PC encendida.</small></span><i></i>
                </button>
            {/if}
            <div class="acciones">
                <button class="btn primary" disabled={deshabilitado} onclick={()=>abrir({id:'com.casita.hub.launcher'})}><Rocket size={16}/>Abrir en la TV</button>
                {#if session.integrations}
                    <button class="btn" disabled={sending||processing||deshabilitado} onclick={applyBackground}>{sending?'Enviando…':processing?'Preparando…':'Enviar cambios'}</button>
                {/if}
            </div>

        </div>
    </section>

    <section class="panel aplicaciones">
        <header class="pc"><LayoutGrid size={18}/><div><h2>Aplicaciones</h2><small class="muted">Arrastra para ordenar · el ojo las oculta</small></div></header>
        <div class="eyebrow tel">Aplicaciones · arrastra para ordenar</div>
        {#if apps.length}
            <div class="lista">
                {#each orderedApps as app,i (app.id)}
                    <div class="fila" data-fila={i} class:oculta={hidden.includes(app.id)} class:destino={destino===i}>
                        <button class="asa" aria-label={'Mover '+app.name} onpointerdown={e=>arrastrar(e,i)} onpointermove={mover} onpointerup={soltar} onpointercancel={()=>drag=destino=null}
                            onkeydown={e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault(); moveApp(app.id,e.key==='ArrowUp'?-1:1)}}}><GripVertical size={16}/></button>
                        {@render logo(app)}
                        <span class="grow">{app.name}</span>
                        <button aria-label={'Subir '+app.name} disabled={i===0} onclick={()=>moveApp(app.id,-1)}><ArrowUp size={15}/></button>
                        <button aria-label={'Bajar '+app.name} disabled={i===apps.length-1} onclick={()=>moveApp(app.id,1)}><ArrowDown size={15}/></button>
                        <button aria-label={(hidden.includes(app.id)?'Mostrar ':'Ocultar ')+app.name} onclick={()=>toggleHidden(app.id)}>{#if hidden.includes(app.id)}<EyeOff size={16}/>{:else}<Eye size={16}/>{/if}</button>
                    </div>
                {/each}
            </div>
            <div class="row"><small class="muted grow">Ocultar aquí no borra la app de la TV.</small><button class="btn ghost sm" onclick={resetLauncher}>Restablecer</button></div>
        {/if}
        <details open={!apps.length}>
            <summary>Conexión y exportación</summary>
            <div class="row">
            <button class="btn sm" disabled={appsBusy||deshabilitado} onclick={()=>loadApps()}>{appsBusy?'Esperando autorización…':appsLoaded?'Actualizar apps':'Emparejar y cargar apps'}</button>
            {#if session.integrations}<button class="btn sm ghost" disabled={appsBusy||deshabilitado} onclick={()=>loadApps(true)}>Volver a emparejar</button>{/if}
            <button class="btn sm ghost" disabled={!apps.length} onclick={exportLauncher}><Download size={15}/>Exportar para TV</button>
        </div>
        <small class="muted">El orden y la visibilidad se guardan en este navegador y en la exportación.</small>
        </details>
    </section>
</div>
<style>
    .tv { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px; overflow-wrap:anywhere; font-size:14px; }
    .panel { padding:18px; border-color:var(--line-2); }
    .mando,.vista,.ajustes { display:flex; flex-direction:column; gap:14px; min-width:0; }
    .foto { background:radial-gradient(ellipse at 50% 0%,var(--accent-soft),transparent 80%),var(--surface); border-color:color-mix(in srgb,var(--accent) 50%,var(--line)); }
    .foto img { width:100%; height:190px; object-fit:contain; }
    .foto h2 { font-weight:700; font-size:22px; }
    .foto .eyebrow,header :global(svg) { color:var(--accent-ink); }
    header,.acciones,form,.fila,.auto { display:flex; gap:8px; align-items:center; }
    header :global(svg) { flex:none; padding:8px; width:34px; height:34px; border-radius:10px; background:var(--accent-soft); }
    .aplicaciones header :global(svg) { background:color-mix(in srgb,var(--good) 14%,transparent); color:var(--good-ink); }
    .vista header :global(svg) { background:color-mix(in srgb,var(--accent) 14%,var(--line)); }
    .tel { display:none; }
    .volumen small { display:flex; justify-content:space-between; color:var(--ink-2); }
    .volumen .bar { margin-top:5px; }
    .volumen b { color:var(--ink); }
    details { font-size:13px; }
    .ajustes details,.aplicaciones details { order:5; }
    .panel { border-radius:20px; }
    .espera { display:flex; gap:8px; align-items:center; flex-wrap:wrap; font-size:13px; }
    .espera .seg { flex:1 1 234px; border-radius:24px; }
    .espera .seg button { padding:4px 5px; font-size:12px; flex:1; min-height:30px; }
    .espera .seg button.on { font-weight:600; }
    header h2 { font-size:16px; }
    small { font-size:12.5px; display:block; }
    button,summary { cursor:pointer; }
    button { min-height:44px; }
    button:disabled { cursor:default; opacity:.5; }
    .btn { white-space:normal; padding:8px; font-size:13px; }
    .power { background:var(--ink); color:var(--bg); width:52px; height:52px; }
    .power span,.remoto .power { display:none; }
    .acciones .btn { flex:1; }
    .remoto .acciones .btn { min-height:52px; border-radius:14px; }
    .volumen .btn { width:44px; }
    summary { padding-block:12px; color:var(--ink-2); }
    form { margin-bottom:10px; flex-wrap:wrap; }
    .preview { display:flex; flex-direction:column; justify-content:space-between; gap:16px; min-height:190px; padding:16px; border-radius:18px; background-position:center; background-size:cover; color:var(--over); }
    :global(html[data-mode=light]) .preview { color:var(--surface); }
    .preview b { font-size:20px; }
    .preview h3,.preview small { font-weight:700; }
    .preview small { font-size:11px; }
    .iconos { display:flex; flex-wrap:wrap; gap:10px 6px; }
    .iconos button { width:44px; min-width:44px; line-height:1.2; white-space:normal; }
    .iconos button span { align-self:center; }
    .nombre { width:max-content; max-width:50px; font-size:11px; overflow-wrap:anywhere; }
    .iconos small { grid-column:1/-1; }
    .iconos button,.fila button,.fondos button,.foto-btn { background:none; padding:0; border:0; display:flex; align-items:center; justify-content:center; }
    .iconos button,.fondos button { flex-direction:column; font-size:11px; gap:5px; justify-content:start; }
    .logo { width:40px; height:40px; flex:none; display:grid; place-items:center; border-radius:12px; overflow:hidden; text-align:center; font-size:11px; font-weight:700; line-height:1; }
    .logo img,.foto-btn img { width:100%; height:100%; object-fit:cover; min-height:0; }
    .foto-btn { height:48px; width:84px; }
    .fondos { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:8px; }
    .fondos span { width:100%; height:40px; border-radius:10px; border:1px solid var(--line-2); display:grid; place-items:center; }
    .fondos [aria-pressed=true] span,.foto-btn[aria-pressed=true] { outline:2px solid var(--accent); outline-offset:2px; }
    .auto { justify-content:space-between; text-align:left; font-size:13px; }
    .auto small { margin-top:2px; }
    .auto i { flex:none; width:46px; background:var(--surface-4); padding:3px; border-radius:14px; }
    .auto i::before { display:block; content:''; width:22px; height:22px; border-radius:50%; background:var(--ink); }
    .auto[aria-checked=true] i { background:var(--accent); }
    .auto[aria-checked=true] i::before { margin-left:auto; }
    .lista { border:1px solid var(--line-2); border-radius:14px; background:var(--surface-2); }
    .fila { min-height:49px; gap:3px; padding:2px; }
    .fila+.fila { border-top:1px solid var(--line); }
    .fila .logo { width:31px; height:31px; font-size:11px; border-radius:9px; margin-right:5px; }
    .logo:not(:has(img)) { font-size:11px; }
    .logo.grande { font-size:16px; }
    .fila button { width:29px; color:var(--ink-2); }
    .fila:not(:hover,:focus-within) button:has(:global(.lucide-arrow-up),:global(.lucide-arrow-down)) { opacity:0; }
    .fila button:hover { color:var(--accent-ink); }
    .fila.oculta span { opacity:.5; }
    .fila.destino { background:var(--accent-soft); }
    .asa { touch-action:none; cursor:grab; }
    @media (820px <= width < 1210px) {
        .tv { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .mando { grid-column:1/-1; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
        .panel { padding:12px; }
        .fila button { width:24px; }
        .acciones { flex-wrap:wrap; }
    }
    @media (width < 820px) {
        .tv { grid-template-columns:minmax(0,1fr); }
        .lanzador { display:contents; }
        .ajustes { order:4; }
        .remoto,.aplicaciones,.vista { background:transparent; border:0; border-top:1px solid var(--line-2); border-radius:0; padding:16px 0 0; }
        .foto .power,.pc { display:none; }
        .tel { display:inline; }
        .foto { padding:16px; }
        .foto img { height:180px; }
        .aplicaciones { padding-top:0; border:0; }
        .preview { gap:10px; }
        .remoto .acciones .btn { padding-inline:4px; }
        .fila:not(:hover,:focus-within) button:has(:global(.lucide-arrow-up),:global(.lucide-arrow-down)) { opacity:1; }
        .espera .seg button { min-height:44px; }
        summary { min-height:44px; }
        .remoto .power,.power span { display:flex; }
        .remoto .acciones button { flex-direction:column; gap:3px; }
        .fila button { width:44px; }
        .tv .panel .btn.sm { min-height:44px; }
    }
</style>
