<script>
    // Inicio: primero la casa y el día; las finanzas solo cuando piden algo. Cada bloque se esconde u ordena en Ajustes › Mi perfil.
    // Los bloques se acomodan en filas completas (4 columnas en escritorio, 2 en pantallas medianas, 1 en el teléfono).
    import {onMount} from 'svelte';
    import {api,post,patch,ui,session,toast,changed} from '../lib/api.svelte.js';
    import {ledger,preferences,personFor} from '../lib/profile.svelte.js';
    import {appearance,applyAppearance} from '../lib/appearance.svelte.js';
    import {chat} from '../lib/chat.svelte.js';
    import {quotaAlerts,duration} from '../lib/cuota.js';
    import {money,day,today} from '../lib/fmt.js';
    import {Mic,Sun,Moon,Wind,Tv,Clock,ShoppingCart,ShieldCheck,ChevronRight,LockKeyhole,SlidersHorizontal,Plus,CircleCheck,Target,CalendarDays} from '@lucide/svelte';
    import ExpenseForm from '../components/ExpenseForm.svelte';
    import InicioEntretenimiento from '../components/InicioEntretenimiento.svelte';

    const hour=()=>new Date().getHours();
    const greeting=()=>hour()<12?'Buenos días':hour()<18?'Buenas tardes':'Buenas noches';
    const dateLabel=()=>new Date().toLocaleDateString('es-PA',{weekday:'long',day:'numeric',month:'long'});
    const hm=t=>{if(!t)return '';const [h,m]=t.split(':').map(Number);return new Date(2000,0,1,h,m).toLocaleTimeString('es-PA',{hour:'numeric',minute:'2-digit'})};
    const ahead=days=>new Date(Date.now()+days*86400e3).toLocaleDateString('en-CA');
    const count=n=>Number(n).toLocaleString('es-PA');

    // ancho preferido de cada bloque en una fila de 4 columnas
    const SPAN={proximo:1,casa:3,hoy:2,atender:2,semana:2,equipo:2,lista:1,meta:1,adguard:2};
    // reparte los bloques en filas de `cols` columnas; el último de cada fila se estira hasta completarla
    function rows(keys,cols){
        const out={};let used=0,last=null;
        for(const k of keys){
            const span=Math.min(cols,cols===4?SPAN[k]:cols===2?(SPAN[k]>=2?2:1):1);
            if(used+span>cols&&last){out[last]+=cols-used;used=0}
            out[k]=span;used+=span;last=k;
            if(used===cols)used=0;
        }
        if(last&&used)out[last]+=cols-used;
        return out;
    }

    let s=$state(null),people=$state([]),agenda=$state(null),home=$state(null),dns=$state(null),week=$state(null),lists=$state(null),team=$state(null);
    let now=$state(Date.now()),date=$state(today()),adding=$state(false),cats=$state([]),projects=$state([]),paying=$state(null);
    const prefs=$derived(preferences.values);
    const blocks=$derived(prefs.order.filter(k=>!prefs.hidden.includes(k)&&(k!=='equipo'||session.admin)));
    const wide=$derived(rows(blocks,4)),mid=$derived(rows(blocks,2));
    const shows=k=>blocks.includes(k);
    const person=$derived(personFor(people));
    const tomorrow=$derived((date,ahead(1)));

    onMount(()=>{
        api('/api/people').then(v=>people=v).catch(()=>{});
        const timer=setInterval(()=>{if(!document.hidden){now=Date.now();date=today()}},30000);
        return ()=>clearInterval(timer);
    });
    $effect(()=>{
        ui.refresh;date;if(!person)return;let live=true;
        api('/api/summary?month='+ledger.month+'&person='+person).then(v=>{if(live)s=v}).catch(()=>{});
        return ()=>{live=false};
    });
    $effect(()=>{
        ui.refresh;date;let live=true;
        const load=(path,set,fallback={unavailable:true})=>api(path).catch(()=>fallback).then(v=>{if(live)set(v)});
        load('/api/home/today',v=>agenda=v);
        if(shows('semana'))load('/api/home/week',v=>week=v);
        if(shows('lista'))load('/api/lists',v=>lists=v,[]);
        if(shows('equipo'))load('/api/ai/team',v=>team=v);
        return ()=>{live=false};
    });
    $effect(()=>{
        const equipment=shows('casa'),network=shows('adguard');let live=true;
        const load=(path,set)=>api('/api/home/'+path).catch(()=>({unavailable:true})).then(v=>{if(live)set(v)});
        function update(){if(equipment)load('devices',v=>home=v);if(network)load('dns',v=>dns=v)}
        update();
        const timer=setInterval(()=>{if(!document.hidden)update()},60000);
        return ()=>{live=false;clearInterval(timer)};
    });

    // lo próximo: el primer evento que todavía no pasó, y los dos que siguen
    const stamp=e=>Date.parse(`${e.date}T${e.time||'23:59'}:00`);
    const upcoming=$derived((agenda?.events||[]).filter(e=>e.type==='event'&&stamp(e)>=now).sort((a,b)=>stamp(a)-stamp(b)));
    const next=$derived(upcoming[0]||null);
    function when(e){return e.date===date?'Hoy':e.date===tomorrow?'Mañana':day(e.date)}
    function until(e){
        if(!e.time||e.date!==date&&e.date!==tomorrow)return when(e).toLowerCase();
        const mins=Math.round((stamp(e)-now)/60000);
        if(mins<60)return `en ${Math.max(1,mins)} min`;
        if(mins<24*60)return `en ${Math.floor(mins/60)} h${mins%60?` ${mins%60} min`:''}`;
        return when(e).toLowerCase();
    }
    // hoy: tareas vencidas y de hoy, más los eventos y fechas de proyectos de hoy y mañana
    const todayItems=$derived.by(()=>{
        const task=(t,sub,color)=>({key:'t'+t.id,task:t,title:t.title,sub:sub+(t.project_name?' · '+t.project_name:''),color,late:true});
        const overdue=(s?.alerts?.overdue||[]).map(t=>task(t,'Venció '+day(t.due_date),'var(--crit)'));
        const due=(s?.alerts?.today||[]).map(t=>task(t,'Vence hoy','var(--warn)'));
        const events=(agenda?.events||[]).filter(e=>(e.date===date||e.date===tomorrow)&&['event','project'].includes(e.type)&&e!==next)
            .map(e=>({key:'e'+e.type+e.id,title:e.title,sub:`${when(e)}${e.time?' · '+hm(e.time):''}${e.type==='project'?' · fecha de un proyecto':''}`,color:e.type==='project'?'#a78bfa':'var(--accent)',private:e.private}));
        return [...overdue,...due,...events].slice(0,5);
    });
    async function done(t){
        try{await patch(`/api/tasks/${t.id}`,{...t,status:'done'});toast('Tarea terminada');changed()}catch(e){toast(e.message,true)}
    }
    // por atender: pagos fijos vencidos o de los próximos 3 días, y los gastos por revisar
    const bills=$derived((s?.upcoming||[]).filter(b=>b.next_due<=ahead(3)).slice(0,3));
    function dueText(b){return b.next_due<date?'Vencido':b.next_due===date?'Vence hoy':b.next_due===tomorrow?'Vence mañana':'Vence '+day(b.next_due)}
    async function pay(b){
        if(paying)return;paying=b.id;
        try{await post(`/api/recurring/${b.id}/pay`,{amount:b.amount,due:b.next_due});toast(`${b.name}: pagado`);changed()}
        catch(e){toast(e.message,true)}finally{paying=null}
    }
    // casa ahora: lo que hace cada equipo en una línea, y un detalle debajo
    const isOn=d=>d.online&&!/apag|off|sin conexi/i.test(String(d.state||''));
    function doing(d){
        if(!d.online)return d.state||'Sin conexión';
        if(d.type==='DEVICE_TV')return d.app||(isOn(d)?'Encendida':d.state);
        if(!isOn(d))return 'Apagado';
        return [d.mode,d.target].filter(Boolean).join(' · ')||'Encendido';
    }
    function detail(d){
        if(d.type==='DEVICE_TV')return d.online?(d.app?'Abierta ahora':'Sin app abierta'):'';
        return [d.temperature&&'Adentro '+d.temperature,isOn(d)&&d.fan&&'Ventilador '+d.fan.toLowerCase()].filter(Boolean).join(' · ');
    }
    // la lista con más artículos pendientes
    const list=$derived.by(()=>{
        const open=(Array.isArray(lists)?lists:[]).map(l=>({...l,pending:(l.items||[]).filter(i=>!i.done)})).filter(l=>l.pending.length);
        return open.sort((a,b)=>b.pending.length-a.pending.length)[0]||null;
    });
    // equipo de IA: la ventana de 5 h decide si se puede usar; la semana va como dato
    const alerts=$derived(quotaAlerts(team,team?.announced||{},now));
    const resets=x=>x?.resetsAt?new Date(x.resetsAt>1e12?x.resetsAt:x.resetsAt*1000).toLocaleString('es-PA',{weekday:'short',hour:'numeric',minute:'2-digit'}):'';
    const agents=$derived((team?.agents||[]).filter(a=>a.kind==='agente').map(a=>{
        const w=id=>(a.windows||[]).find(x=>x.id===id&&!x.stale&&Number.isFinite(x.usedPercent));
        const five=w('5h'),weekly=w('semana'),busy=!!five&&five.usedPercent>=90,alert=alerts.find(x=>x.agent===a.id);
        return {id:a.id,name:a.name,five,weekly,busy,status:busy?'En pausa':'Disponible',
            fiveText:five?`${Math.round(five.usedPercent)} % usado${resets(five)?' · reinicia '+resets(five):''}`:'Sin datos',
            weekText:weekly?`Semana: ${Math.round(weekly.usedPercent)} %${resets(weekly)?' · reinicia '+resets(weekly):''}`:'',
            hint:alert?`Le queda ${alert.left} % y se reinicia en ${duration((alert.at-now)/60000)}: buen momento para lanzarle tareas.`:''};
    }));
    const blockedPct=$derived(dns?.totals?.queries?Math.round(dns.totals.blocked*1000/dns.totals.queries)/10:null);
    const available=$derived(dns?.limits?Math.max(0,Math.round((100-dns.limits.percent)*10)/10):null);
    const weekMax=$derived(Math.max(1,...(week?.categories||[]).map(c=>c.total)));

    function ask(){chat.view='chat';chat.open=true}
    function flip(){applyAppearance({mode:appearance.mode==='dark'?'light':'dark'})}
    async function add(){
        try{[cats,projects]=await Promise.all([api('/api/categories'),api('/api/projects')]);adding=true}catch(e){toast(e.message,true)}
    }
</script>

<header class="hello">
    <div class="who">
        <span class="eyebrow">{dateLabel()}</span>
        <h1>{greeting()}, {session.user}</h1>
    </div>
    <div class="acts">
        <button class="ask" onclick={ask}><span>Pídele algo a Casita…</span><i><Mic size={18}/></i></button>
        <button class="round" onclick={add} aria-label="Agregar gasto" title="Agregar gasto"><Plus size={19}/></button>
        <a class="round" href="#ajustes" aria-label="Personalizar Inicio" title="Personalizar Inicio"><SlidersHorizontal size={18}/></a>
        <button class="round theme" onclick={flip} aria-label={appearance.mode==='dark'?'Usar tema claro':'Usar tema oscuro'} title={appearance.mode==='dark'?'Usar tema claro':'Usar tema oscuro'}>{#if appearance.mode==='dark'}<Sun size={18}/>{:else}<Moon size={18}/>{/if}</button>
    </div>
</header>
{#if adding}<ExpenseForm categories={cats} {projects} {people} onclose={()=>adding=false}/>{/if}

<div class="grid">
<InicioEntretenimiento />
{#each blocks as k (k)}
    <section class="card {k}" style:--s4={wide[k]} style:--s2={mid[k]}>
    {#if k==='proximo'}
        <span class="label accent">Lo próximo{next?' · '+until(next):''}</span>
        {#if next}
            <b class="title">{next.title}</b>
            <small class="meta">{when(next)}{next.time?' · '+hm(next.time):''}{#if next.private}<LockKeyhole size={12}/>Solo para mí{/if}</small>
            {#if upcoming.length>1}
                <div class="after">
                    {#each upcoming.slice(1,3) as e (e.type+e.id)}<a href="#agenda"><span>{e.title}</span><small>{when(e)}{e.time?' · '+hm(e.time):''}</small></a>{/each}
                </div>
            {/if}
        {:else}
            <div class="empty"><CalendarDays size={22}/><span>{agenda?'Los próximos 7 días están libres.':'Buscando…'}</span></div>
        {/if}
    {:else if k==='casa'}
        <header><h2 class="label">Casa ahora</h2><a href="#dispositivos">Abrir Hogar</a></header>
        {#if home?.items?.length}
            <div class="tiles">
                {#each home.items.slice(0,6) as d (d.id)}
                    <a class="tile" class:on={isOn(d)} class:off={!d.online} href={'#dispositivos?equipo='+encodeURIComponent(d.id)}>
                        <span class="ico">{#if d.type==='DEVICE_TV'}<Tv size={18}/>{:else}<Wind size={18}/>{/if}</span>
                        <b>{d.name}</b>
                        <span class="doing">{doing(d)}</span>
                        {#if detail(d)}<small>{detail(d)}</small>{/if}
                    </a>
                {/each}
            </div>
        {:else}<p class="note">{!home?'Consultando los equipos…':home.unavailable?'Los equipos no responden.':'Conecta LG ThinQ en Hogar.'}</p>{/if}
    {:else if k==='hoy'}
        <header><h2 class="label">Hoy</h2><a href="#agenda">Agenda</a></header>
        {#each todayItems as it (it.key)}
            <div class="row">
                <span class="dot" style:background={it.color}></span>
                <span class="grow"><b>{it.title}{#if it.private}<LockKeyhole size={12}/>{/if}</b><small class:late={it.late}>{it.sub}</small></span>
                {#if it.task}<input type="checkbox" aria-label={'Marcar como hecha: '+it.title} onchange={()=>done(it.task)}/>{/if}
            </div>
        {:else}
            <div class="empty"><CircleCheck size={22}/><span>{s&&agenda?'Nada pendiente para hoy ni mañana.':'Cargando…'}</span></div>
        {/each}
    {:else if k==='atender'}
        <header><h2 class="label">Por atender</h2><a href="#pagos">Pagos fijos</a></header>
        {#each bills as b (b.id)}
            <div class="row">
                <span class="sq warn"><Clock size={17}/></span>
                <span class="grow"><b>{b.name}</b><small class:late={b.next_due<date}>{dueText(b)} · {money(b.amount)}</small></span>
                <button class="paid" disabled={paying===b.id} onclick={()=>pay(b)}>Pagado</button>
            </div>
        {/each}
        {#if s?.drafts}
            <a class="row" href="#gastos?vista=revisar"><span class="sq acc">{s.drafts}</span><span class="grow"><b>Gastos por revisar</b><small>Del correo, fotos y estados de cuenta</small></span><ChevronRight size={18}/></a>
        {/if}
        {#if s&&!bills.length&&!s.drafts}<div class="empty"><CircleCheck size={22}/><span>Todo al día.</span></div>{:else if !s}<p class="note">Cargando…</p>{/if}
    {:else if k==='semana'}
        <header><h2 class="label">Gastos de la semana</h2><a href="#gastos">Finanzas</a></header>
        {#if week&&!week.unavailable}
            <div class="big"><strong>{money(week.total)}</strong><small class="muted">{week.count} {week.count===1?'gasto':'gastos'}</small></div>
            {#if week.previous>0&&!prefs.hideMoney}<small class="cmp" class:good={week.total<=week.previous}>{money(Math.abs(week.previous-week.total))} {week.total<=week.previous?'menos':'más'} que la semana pasada</small>{/if}
            <div class="cats">
                {#each week.categories as c (c.name)}
                    <div class="cat"><span>{c.name}</span><i><em style:width={Math.round(c.total*100/weekMax)+'%'}></em></i><b>{money(c.total)}</b></div>
                {:else}<p class="note">Sin gastos esta semana.</p>{/each}
            </div>
        {:else}<p class="note">{week?'No se pudo cargar.':'Cargando…'}</p>{/if}
    {:else if k==='equipo'}
        <header><h2 class="label">Equipo de IA</h2><a href="#equipo-ai">Ver equipo</a></header>
        <div class="agents">
            {#each agents as a (a.id)}
                <div class="agent">
                    <div class="line"><b class="grow">{a.name}</b><span class="tag" class:warn={a.busy}><i class="pulse"></i>{a.status}</span></div>
                    <i class="track"><em class:hot={a.busy} style:width={Math.min(100,a.five?.usedPercent??0)+'%'}></em></i>
                    <small>Ventana de 5 h: {a.fiveText}</small>
                    {#if a.weekText}<small class="soft">{a.weekText}</small>{/if}
                    {#if a.hint}<small class="hint">{a.hint}</small>{/if}
                </div>
            {:else}<p class="note">{team?'Sin datos de uso todavía.':'Cargando…'}</p>{/each}
        </div>
    {:else if k==='lista'}
        <header><h2 class="label">Lista de compras</h2>{#if list}<span class="count">{list.pending.length} {list.pending.length===1?'pendiente':'pendientes'}</span>{/if}</header>
        {#if list}
            <a class="listname" href="#compras"><ShoppingCart size={17}/>{list.name}</a>
            <div class="chips">{#each list.pending.slice(0,6) as i (i.id)}<span>{i.name}</span>{/each}{#if list.pending.length>6}<span class="more">+{list.pending.length-6} más</span>{/if}</div>
        {:else}<div class="empty"><ShoppingCart size={22}/><span>{lists?'No hay nada por comprar.':'Cargando…'}</span></div>{/if}
    {:else if k==='meta'}
        {#if s?.projects?.length}
            {@const p=s.projects[0]}
            <header><h2 class="label">Meta en curso</h2><span class="count">{p.progress} %</span></header>
            <a class="listname" href="#proyectos">{p.name}</a>
            <i class="track thick"><em style:width={Math.min(100,p.progress)+'%'}></em></i>
            {#if p.deadline}<small>Fecha meta: {day(p.deadline)}</small>{/if}
        {:else}
            <header><h2 class="label">Meta en curso</h2></header>
            <a class="empty link" href="#proyectos"><Target size={22}/><span>{s?'Crear una meta familiar':'Cargando…'}</span></a>
        {/if}
    {:else if k==='adguard'}
        <div class="line"><span class="sq good"><ShieldCheck size={18}/></span><b class="grow">AdGuard DNS</b>
            {#if dns?.configured}<span class="tag" class:warn={!dns.enabled||dns.limits?.remaining===0}><i class="pulse"></i>{dns.limits?.remaining===0?'Cuota agotada':dns.enabled?'Activado':'En pausa'}</span>{/if}</div>
        {#if dns?.configured}
            {#if available!=null}
                <div class="usage"><strong>{available} %</strong><small>disponible este mes</small></div>
                <i class="track thick safe" class:low={available<20}><em style:width={Math.min(100,available)+'%'}></em></i>
                <small>{count(dns.limits.remaining)} de {count(dns.limits.limit)} consultas · se renueva el {day(dns.limits.renewal)}</small>
            {/if}
            {#if blockedPct!=null}<small class="soft">{blockedPct} % de las consultas bloqueadas en las últimas 24 h</small>{/if}
        {:else}<p class="note">{!dns?'Consultando la protección…':dns.unavailable?'AdGuard no responde.':'AdGuard DNS sin vincular.'}</p>{/if}
    {/if}
    </section>
{/each}
</div>

<style>
.hello{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:24px}
.who{flex:1 1 280px;min-width:0;display:flex;flex-direction:column;gap:6px}
.eyebrow::first-letter{text-transform:uppercase}
/* el saludo usa el degradado de Apariencia (por ejemplo, el azul y verde de «Apple») */
h1{font-size:clamp(30px,3.4vw,40px);font-weight:600;letter-spacing:-.025em;line-height:1.12;width:fit-content;max-width:100%;color:var(--accent-ink)}
@supports (background-clip:text) or (-webkit-background-clip:text){@media (forced-colors:none){
    h1{background:var(--brand-title);-webkit-background-clip:text;background-clip:text;color:transparent}
}}
.acts{display:flex;gap:8px;align-items:center;flex:0 1 520px;min-width:0}
.ask{flex:1 1 260px;min-width:0;height:50px;border-radius:25px;border:1px solid var(--line-2);background:var(--surface-2);display:flex;align-items:center;gap:10px;padding:0 5px 0 18px;color:var(--ink-3);font:inherit;font-size:15px;cursor:pointer;text-align:left}
.ask span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ask i{width:40px;height:40px;border-radius:50%;background:var(--brand-grad);color:var(--brand-ink);display:grid;place-items:center;flex:none;box-shadow:0 0 18px color-mix(in srgb,var(--user-primary) 30%,transparent)}
.round{width:46px;height:46px;border-radius:50%;border:1px solid var(--line-2);background:var(--surface);color:var(--ink-2);display:grid;place-items:center;cursor:pointer;flex:none;text-decoration:none}
.round:hover{color:var(--ink);background:var(--surface-3)}

.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;font-variant-numeric:tabular-nums}
.card{grid-column:span var(--s4);border-radius:var(--radius);background:var(--surface);border:1px solid var(--line);padding:16px 18px;display:flex;flex-direction:column;min-width:0;box-sizing:border-box}
.card header{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0 0 8px}
.card header a{color:var(--accent-ink);font-size:13.5px;text-decoration:none}
.card header a:hover{text-decoration:underline}
.label{margin:0;font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3);font-weight:600}
.label.accent{color:var(--accent-ink)}
.card small{font-size:12.5px;color:var(--ink-3)}
.card small.soft{color:var(--ink-3);opacity:.85}
.note{margin:6px 2px 2px;font-size:13px;color:var(--ink-2)}
.empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:14px 8px;color:var(--ink-3);font-size:13.5px;text-decoration:none;min-height:80px}
.empty :global(svg){color:var(--good-ink);opacity:.8}
.empty.link{color:var(--accent-ink)}.empty.link :global(svg){color:var(--accent-ink)}

/* lo próximo */
.proximo{background:linear-gradient(140deg,color-mix(in srgb,var(--user-primary) 17%,transparent),color-mix(in srgb,var(--user-secondary) 9%,transparent) 70%),var(--surface);
         border-color:color-mix(in srgb,var(--user-primary) 28%,transparent)}
.proximo .title{font-size:20px;font-weight:600;margin-top:12px;line-height:1.25}
.proximo .meta{display:flex;align-items:center;gap:5px;color:var(--ink-2);font-size:13.5px;margin-top:2px}
.after{margin-top:auto;padding-top:12px;display:flex;flex-direction:column;gap:6px}
.after a{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--ink-2);text-decoration:none;padding-top:6px;border-top:1px solid color-mix(in srgb,var(--user-primary) 18%,transparent)}
.after a span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.after a small{flex:none}

/* casa ahora */
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;flex:1}
.tile{min-height:112px;border-radius:14px;border:1px solid var(--line);background:var(--surface-2);padding:12px 13px;display:flex;flex-direction:column;gap:2px;color:var(--ink);text-decoration:none;transition:background .2s,border-color .2s}
.tile:hover{border-color:var(--line-3)}
.tile.on{background:linear-gradient(160deg,color-mix(in srgb,var(--user-primary) 20%,transparent),color-mix(in srgb,var(--user-secondary) 10%,transparent));border-color:color-mix(in srgb,var(--user-primary) 38%,transparent)}
.tile.off{opacity:.65}
.ico{width:34px;height:34px;border-radius:10px;background:var(--surface-3);color:var(--ink-3);display:grid;place-items:center;margin-bottom:auto}
.tile.on .ico{background:var(--brand-grad);color:var(--brand-ink)}
.tile b{font-size:14px;font-weight:600;line-height:1.25;margin-top:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.doing{font-size:13px;color:var(--ink-2);font-weight:500}.tile.on .doing{color:var(--good-ink)}
.tile small{font-size:12px}

/* listas */
.row{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line);color:var(--ink);text-decoration:none}
.card header+.row{border-top:0;padding-top:4px}
.row b{display:flex;align-items:center;gap:5px;font-size:14.5px;font-weight:500}.row small{display:block}
.row small.late{color:var(--crit-ink)}
.row input{width:21px;height:21px;accent-color:var(--good);flex:none}
.dot{width:8px;height:8px;border-radius:50%;flex:none}
.sq{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;flex:none;font-weight:700;font-size:14px}
.sq.warn{background:color-mix(in srgb,var(--warn) 15%,transparent);color:var(--warn-ink)}
.sq.acc{background:var(--accent-soft);color:var(--accent-ink)}
.sq.good{background:color-mix(in srgb,var(--good) 15%,transparent);color:var(--good-ink)}
.paid{height:34px;padding:0 14px;border-radius:17px;border:0;background:var(--good);color:#04121f;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.paid:disabled{opacity:.6}

/* gastos de la semana */
.big{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.big strong{font-size:30px;font-weight:650;letter-spacing:-.02em;line-height:1.1}
.cmp{color:var(--crit-ink)!important;margin-top:2px}.cmp.good{color:var(--good-ink)!important}
.cats{margin-top:12px;display:flex;flex-direction:column;gap:7px}
.cat{display:grid;grid-template-columns:minmax(70px,120px) minmax(0,1fr) 72px;align-items:center;gap:10px;font-size:13.5px}
.cat span{color:var(--ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cat b{text-align:right;font-weight:500}
.cat i,.track{display:block;height:8px;border-radius:4px;background:var(--surface-3);overflow:hidden}
.cat em,.track em{display:block;height:100%;border-radius:4px;background:var(--brand-grad)}
.track{height:6px;margin:8px 0 5px}.track.thick{height:8px;margin:10px 0 6px}.track em.hot{background:var(--warn)}
.track.safe em{background:linear-gradient(90deg,var(--good),color-mix(in srgb,var(--good) 55%,var(--user-secondary)))}
.track.safe.low em{background:var(--warn)}

/* equipo de ia */
.agents{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px 22px}
.agent{display:flex;flex-direction:column;gap:2px}
.hint{color:var(--accent-ink)!important;margin-top:4px}
.line{display:flex;align-items:center;gap:10px}
.line b{font-size:15px;font-weight:600}
.tag{font-size:12px;font-weight:600;padding:3px 10px;border-radius:999px;background:color-mix(in srgb,var(--good) 15%,transparent);color:var(--good-ink);display:inline-flex;align-items:center;gap:6px;flex:none}
.tag.warn{background:color-mix(in srgb,var(--warn) 15%,transparent);color:var(--warn-ink)}
.pulse{width:6px;height:6px;border-radius:50%;background:currentColor}
.count{font-size:13px;color:var(--good-ink);font-weight:600}

/* lista y meta */
.listname{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:600;color:var(--ink);text-decoration:none;margin:0 0 8px}
.listname :global(svg){color:var(--accent-ink)}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chips span{padding:5px 11px;border-radius:999px;background:var(--surface-3);border:1px solid var(--line);font-size:13px}
.chips .more{background:none;border-style:dashed;border-color:var(--line-2);color:var(--ink-3)}

/* adguard */
.usage{display:flex;align-items:baseline;gap:8px;margin-top:12px}.usage strong{font-size:24px;font-weight:650;letter-spacing:-.02em}
.grow{flex:1;min-width:0}

@media(max-width:1279px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.card{grid-column:span var(--s2)}}
@media(max-width:700px){
    .grid{grid-template-columns:minmax(0,1fr)}.card{grid-column:auto;padding:14px 16px}
    .hello{margin-bottom:18px}.acts{flex-basis:100%}.theme{display:none}
    .tiles{grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}.tile{padding:10px;min-height:118px}.tile b{font-size:13px;white-space:normal}
    .cat{grid-template-columns:84px minmax(0,1fr) 62px}
}
    /* teléfono: nada cortado y botones de al menos 40 px para el dedo (informe de npm run capturas) */
    @media(max-width:600px){ .cat { grid-template-columns:minmax(96px,140px) minmax(0,1fr) 64px; } .cat span { white-space:normal; overflow:visible; text-overflow:clip; line-height:1.2; } .paid { height:40px; border-radius:20px; } }
</style>
