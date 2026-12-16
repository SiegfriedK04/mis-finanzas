<script>
    import { Plus, ChevronRight, Play, Ellipsis, CheckCircle } from '@lucide/svelte';
    import { api, post, toast } from '../../lib/api.svelte.js';
    let { series, lista, filtro, latest, resume, calendario, when, episode, estado, solicitar, lateral } = $props();
    let todos=$state(false), orden=$state(false), elegida=$state(''), seleccion=$state(null), pantallas=$state(null), ocupado=$state(false);
    let modal;
    const clave = texto => String(texto || '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
    const coincide = t => clave(t).includes(clave(filtro));
    const colores=['var(--accent)','color-mix(in oklch,var(--accent),var(--crit))','var(--crit)','var(--warn)','color-mix(in oklch,var(--accent),var(--ink-3))','color-mix(in srgb,var(--good),var(--accent))'];
    let detalles=$state(false), periodo=$state('');
    const anios=$derived([...new Set(titulos.map(t=>t.year).filter(Boolean))].sort((a,b)=>b-a));
    const anio=$derived(anios.includes(periodo)?periodo:'');
    const peliculas=$derived(titulos.filter(t=>!anio || t.year===anio));
    const recientes=$derived([...new Map([...latest,...resume].map(item=>[item.id,item])).values()]);
    const titulos=$derived.by(()=>{
        const datos=new Map();
        for(const item of lista) datos.set(clave(item.title)+(series?'':item.year||''),item);
        for(const item of recientes.filter(t=>!!t.series===series)) {
            const title=item.series || item.title;
            const key=clave(title)+(series?'':item.year||'');
            const previo=datos.get(key);
            datos.set(key,{...previo, title, year:previo?.year || item.year, poster:previo?.poster || item.poster, jelly:true, status:'Lista para ver'});
        }
        const filtrados=[...datos.values()].filter(item=>coincide(item.title));
        return orden ? filtrados.sort((a,b)=>a.title.localeCompare(b.title,'es')) : filtrados;
    });
    const actual=$derived(titulos.find(t=>t.title===elegida) || titulos[0]);
    const episodios=$derived(recientes.filter(item=>item.series && clave(item.series)===clave(actual?.title)));
    const enCurso=$derived(episodios.find(e=>e.progress>0 && e.progress<100));
    const proximos=$derived(calendario.filter(item=>item.episode!=null && clave(item.title)===clave(actual?.title)));
    const continuacion=$derived(resume.filter(item=>coincide(item.title)||coincide(item.series)));

    async function elegir(item) {
        seleccion=item;
        pantallas=null;
        modal.showModal();
        try {
            const equipos=await api('/api/home/devices');
            pantallas=(equipos.items || []).filter(d=>d.type==='DEVICE_TV' && d.online);
        } catch { pantallas=[]; }
    }
    async function abrir(tv){
        ocupado=true;
        try {
            const apps=await api('/api/devices/'+encodeURIComponent(tv.id)+'/apps');
            const app=apps.find(a=>/jellyfin/i.test(a.name+' '+a.id));
            if(!app) throw Error('Jellyfin no aparece entre las aplicaciones de esta TV.');
            await post('/api/devices/action',{entity_id:tv.id, action:'launch',value:app.id,confirmed:true});
            modal.close();
            toast('Jellyfin abierto en '+tv.name);
        }catch(error){toast(error.message,true);modal.close()}
        finally{ocupado=false}
    }
</script>

{#snippet arte(item,i)}
    <span class="arte" style:--tono={series && i===0?'var(--good)':colores[i%colores.length]}>
        {#key item.poster}
            {#if item.poster}<img src={item.poster} loading="lazy" referrerpolicy="no-referrer" alt="" onerror={e=>e.currentTarget.hidden=true}/>{/if}
        {/key}
    </span>
{/snippet}
{#snippet pedir()}
    <button class="solicitar" onclick={solicitar}><span><Plus size={19}/></span><div class="grow"><b>Pedir una {series?'serie':'película'}</b><small>Escribe el nombre para buscarla</small></div><ChevronRight size={18}/></button>
{/snippet}
{#if series}
    <div class="series">
        <section class="panel listado">
            <header><h2 class="eyebrow grow">Mis series</h2><button class="orden" aria-pressed={orden} onclick={()=>orden=!orden}>{orden?'Original':'Ordenar'}<ChevronRight size={14}/></button></header>
            {#each titulos as item,i}
                <button class="serie" aria-pressed={item===actual} onclick={()=>{elegida=item.title;detalles=false}}>
                    {@render arte(item,i===0?0:i+1)}
                    <span class="grow"><b>{item.title}</b><small>{item.jelly?'En Jellyfin':estado(item)}</small></span>
                    <small>{item.next?when(item.next):item.year||''}</small>
                </button>
            {:else}<p class="muted">{filtro?'No hay coincidencias.':'Todavía no hay series.'}</p>{/each}
            {@render pedir()}
        </section>
        {#if actual}
            <section class="panel detalle">
                <div class="banner">
                    {@render arte(actual,0)}
                    <div class="grow">
                        {#if enCurso}<b class="eyebrow">Seguir viendo</b>{/if}
                        <h2>{actual.title}</h2>
                        <span>{enCurso ? enCurso.title+' · '+Math.round(enCurso.progress)+' % visto' : [actual.year,actual.jelly?'En Jellyfin':estado(actual)].filter(Boolean).join(' · ')}</span>
                    </div>
                </div>
                {#if actual.jelly || actual.status==='Lista para ver' || episodios.length || proximos.length}
                    <div class="acciones">
                        {#if actual.jelly || actual.status==='Lista para ver'}
                            <button class="btn primary" onclick={()=>elegir(actual)}><Play size={16} fill="currentColor"/>Abrir Jellyfin en la TV</button>
                        {/if}
                        {#if episodios.length || proximos.length}
                            <button class="btn mas" aria-label="Episodios de la serie" aria-expanded={detalles} onclick={()=>detalles=!detalles}><Ellipsis size={18}/></button>
                        {/if}
                    </div>
                {/if}
                {#if episodios.length || proximos.length}
                    <div class="capitulos" class:detalles>
                        {#each episodios as cap}
                            <div class="row"><CheckCircle size={16}/><span class="grow">{cap.title}</span><small>{cap.progress?Math.round(cap.progress)+' %':'En Jellyfin'}</small></div>
                        {/each}
                        {#each proximos as cap}
                            <div class="row"><span class="grow">{episode(cap)}</span><small>{when(cap.date)}</small></div>
                        {/each}
                    </div>
                {:else if actual.next}<p>Próximo episodio · {when(actual.next)}</p>{/if}
            </section>
        {/if}
    </div>
{:else}
    <div class="peliculas">
        <div class="principal">
            {#if continuacion.length}
                <h2 class="eyebrow">Seguir viendo</h2>
                <div class="estante continuacion">
                    {#each continuacion as item,i}
                        <button class="horizontal" onclick={()=>elegir(item)}>
                            <span class="portada">{@render arte(item,i)}<b>{item.series || item.title}</b></span>
                            <span class="bar"><i style:width={Math.min(100,Math.max(0,item.progress||0))+'%'}></i></span>
                            <small>{item.series?item.title+' · ':''}{Math.round(item.progress||0)} % visto</small>
                        </button>
                    {/each}
                </div>
            {/if}
            <header><h2 class="eyebrow grow">En tu biblioteca</h2>
                {#if peliculas.length>2}<button class="orden" onclick={()=>todos=!todos}>{todos?'Ver menos':'Ver las '+peliculas.length}<ChevronRight size={14}/></button>{/if}
            </header>
            {#if anios.length>1}
                <div class="filtros" role="group" aria-label="Año de estreno">
                    {#each ['',...anios] as valor}
                        <button aria-pressed={anio===valor} onclick={()=>periodo=valor}>{valor || 'Todas'}</button>
                    {/each}
                </div>
            {/if}
            <div class="estante" class:todos>
                {#each peliculas as item,i}
                    <button class="poster" onclick={()=>elegir(item)}>
                        <span class="portada">{@render arte(item,i+3)}<b>{item.title}</b></span>
                        <small>{[item.year,item.jelly?'Jellyfin':estado(item)].filter(Boolean).join(' · ')}</small>
                    </button>
                {:else}<p class="muted">{filtro?'No hay coincidencias.':'Todavía no hay películas.'}</p>{/each}
            </div>
            {@render pedir()}
        </div>
        <aside>{@render lateral()}</aside>
    </div>
{/if}
<dialog bind:this={modal}>
    {#if seleccion}
        <h2>{seleccion.title}</h2>
        <p>{seleccion.jelly || seleccion.progress!=null ? 'En Jellyfin' : estado(seleccion)}</p>
        {#if seleccion.jelly || seleccion.progress!=null || seleccion.status==='Lista para ver'}
            <p class="muted">Elige una pantalla para abrir Jellyfin. Selecciona el título allí para reproducirlo.</p>
            {#if !pantallas}<p>Buscando televisores…</p>
            {:else}
                {#each pantallas as tv}<button class="btn primary" disabled={ocupado} onclick={()=>abrir(tv)}><Tv size={16}/>{tv.name}</button>
                {:else}<a href="#dispositivos">Enciende una TV en Hogar</a>{/each}
            {/if}
        {/if}
    {/if}
    <form method="dialog"><button class="btn ghost">Cerrar</button></form>
</dialog>

<style>
    button { cursor:pointer; min-height:44px; overflow-wrap:anywhere; }
    button:not(.btn) { border:0; padding:0; text-align:left; background:none; }
    .peliculas,.series { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,320px); gap:20px; align-items:start; margin-bottom:18px; }
    .series { grid-template-columns:minmax(0,1fr) minmax(0,1.9fr); }
    aside { display:grid; gap:14px; font-size:13px; }
    .principal,aside,.detalle,.listado { min-width:0; overflow-wrap:anywhere; }
    header,.serie,.orden,.solicitar { display:flex; align-items:center; gap:10px; }
    .orden { color:var(--accent-ink); font-size:13px; gap:3px; }
    button.solicitar { width:100%; background:var(--surface); border:1px solid var(--line-2); border-radius:16px; padding:14px; margin-top:14px; }
    .solicitar span { background:var(--brand-grad); color:var(--brand-ink); width:40px; height:40px; display:grid; place-items:center; border-radius:12px; }
    .estante { display:flex; align-items:start; overflow-x:auto; gap:14px; padding:7px 0; scrollbar-width:thin; }
    .estante button { width:112px; flex:none; }
    .estante .horizontal { width:min(100%,220px); }
    .portada,.banner { position:relative; isolation:isolate; display:flex; align-items:end; border-radius:14px; overflow:hidden; padding:10px; }
    .portada { min-height:166px; }
    .horizontal .portada { min-height:124px; }
    .arte,.arte::after,.arte img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
    .arte { z-index:-1; background:radial-gradient(ellipse at 80% 45%,var(--line-3),transparent 40%),linear-gradient(150deg,var(--tono),color-mix(in srgb,var(--tono) 30%,var(--surface)) 75%); }
    .arte:has(img)::after { content:''; background:linear-gradient(transparent 25%,color-mix(in srgb,var(--bg) 90%,transparent)); }
    .arte:not(:has(img)) { background:radial-gradient(ellipse 40% 30% at 80% 45%,var(--line-3),transparent),linear-gradient(155deg,color-mix(in srgb,var(--tono) 66%,var(--ink-3)),color-mix(in srgb,var(--tono) 32%,var(--surface)) 75%); }
    .banner .arte:not(:has(img)) { background:radial-gradient(circle at 75% 55%,var(--line-3),transparent 28%),linear-gradient(120deg,color-mix(in srgb,var(--good) 20%,var(--surface)),color-mix(in srgb,var(--good) 55%,var(--ink-3))); }
    .filtros { display:flex; gap:8px; overflow-x:auto; scrollbar-width:none; margin-bottom:4px; }
    .filtros button { padding:5px 12px; min-height:34px; font-size:13px; border:1px solid var(--line-2); border-radius:20px; color:var(--ink-2); }
    .filtros [aria-pressed=true] { color:var(--accent-ink); background:var(--accent-soft); }
    .acciones { display:flex; gap:8px; padding:12px 14px; }
    .acciones .primary { flex:1; white-space:normal; }
    .acciones .mas { padding:0; width:44px; flex:none; }
    .banner { font-size:14px; }
    @media(width >= 820px) {
        .detalle { position:relative; }
        .acciones { position:absolute; right:10px; top:116px; max-width:46%; }
        .acciones .mas { display:none; }
        .banner:has(+ .acciones) .grow { max-width:50%; }
        .principal .solicitar { display:none; }
        .capitulos .row { min-height:61px; }
    }
    .portada b { font-size:14px; line-height:1.2; }
    .horizontal b { font-size:17px; }
    small { display:block; margin-top:4px; color:var(--ink-2); font-size:12px; }
    .bar { display:block; margin-top:6px; height:4px; }
    .todos { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,110px),1fr)); }
    .todos button { width:100%; }
    .listado { padding:10px; gap:2px; }
    .listado header { padding-inline:10px; }
    .listado h2 { font-size:12px; }
    button.serie { border:1px solid transparent; padding:9px; border-radius:14px; }
    .serie[aria-pressed=true] { background:var(--accent-soft); border-color:var(--accent); }
    @media (hover: hover) { .serie:hover { background:var(--accent-soft); border-color:var(--accent); } }
    .serie .arte { position:relative; z-index:0; width:48px; height:70px; overflow:hidden; border-radius:9px; flex:none; }
    .serie .arte::after { opacity:.3; }
    .serie>small { max-width:30%; }
    .detalle { padding:0; overflow:hidden; gap:0; }
    .banner { min-height:195px; gap:12px; padding:22px; border-radius:0; flex-wrap:wrap; }
    .banner .grow { flex-basis:180px; }
    .banner .arte img { object-position:center 32%; }
    .banner h2 { font-size:30px; font-weight:700; }
    .capitulos,.detalle p { padding:10px 20px; }
    .capitulos .row { min-height:56px; border-bottom:1px solid var(--line); }
    dialog button { margin:5px; white-space:normal; }
    @media(820px <= width < 1160px){
        .principal .solicitar { display:flex; }
    }
    @media(width < 1160px){
        .peliculas,.series { grid-template-columns:minmax(0,1fr); }
        .detalle { grid-row:1; }
        aside { grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr)); }
    }
    @media(width < 820px){
        .filtros button { min-height:44px; background:var(--surface-3); }
        .estante .poster { width:118px; }
        .estante.todos .poster { width:100%; }
        .poster .portada { min-height:176px; }
        .principal .solicitar { display:flex; }
        .series { gap:16px; }
        .capitulos:not(.detalles) { display:none; }
        .listado { padding:0 16px 14px; }
        .listado header { padding:0; }
        button.serie { padding:4px 0; border:0; border-top:1px solid var(--line); border-radius:0; }
        .serie[aria-pressed=true] { background:none; border-color:var(--line); }
        .serie .arte { width:46px; height:66px; }
        .estante { gap:12px; scrollbar-width:none; }
        .estante .horizontal { width:min(100%,160px); }
        .horizontal .portada { min-height:96px; }
        .banner { padding:16px; min-height:150px; }
        .banner .eyebrow { color:inherit; }
        .banner h2 { font-size:24px; }
        aside { display:none; }
    }
</style>
