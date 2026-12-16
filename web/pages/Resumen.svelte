<script>
    import {onMount} from 'svelte';
    import {api,post,patch,ui,session,toast,changed} from '../lib/api.svelte.js';
    import {ledger,preferences,personFor} from '../lib/profile.svelte.js';
    import {WIDTHS} from '../lib/secciones.js';
    import Semana from '../components/inicio/Semana.svelte';
    import { activo as isOn, ordenar, modo, velocidad } from '../components/hogar/Equipos.svelte';
    import {quotaAlerts,duration} from '../lib/cuota.js';
    import {money,day,today} from '../lib/fmt.js';
    import {Mic,Sparkles,Moon,Power,Speaker,Snowflake,Wind,Pause,Play,HousePlug,Check,ReceiptText,Tv,Clock,ShoppingCart,ShieldCheck,ChevronRight,LockKeyhole,SlidersHorizontal,Plus,CircleCheck,Target,CalendarDays} from '@lucide/svelte';
    import ErrorCarga from '../components/ErrorCarga.svelte';
    import PagarPago from '../components/PagarPago.svelte';
    import ConfirmDialog from '../components/ConfirmDialog.svelte';
    import ExpenseForm from '../components/ExpenseForm.svelte';
    import InicioEntretenimiento from '../components/InicioEntretenimiento.svelte';
    import { musica, suscribirMusica } from '../lib/musica.svelte.js';

    const hour=()=>new Date().getHours();
    const greeting=()=>hour()<5?'Buenas noches':hour()<12?'Buenos días':hour()<18?'Buenas tardes':'Buenas noches';
    const dateLabel=()=>new Date().toLocaleDateString('es-PA',{weekday:'long',day:'numeric',month:'long'});
    const hm=t=>{if(!t)return '';const [h,m]=t.split(':').map(Number);return new Date(2000,0,1,h,m).toLocaleTimeString('es-PA',{hour:'numeric',minute:'2-digit'})};
    const ahead=days=>new Date(Date.now()+days*86400e3).toLocaleDateString('en-CA');
    const count=n=>Number(n).toLocaleString('es-PA');

    let {customize,ask}=$props();
    // en pantallas táctiles (iPhone) el micrófono y la pregunta llevan a Casita, donde funciona la grabación con Whisper
    const tactil=typeof matchMedia!=='undefined'&&matchMedia('(pointer: coarse)').matches;
    const preguntarCasita=(draft,mic)=>{ if(tactil) location.hash='#asistente'; else ask(draft,mic); };
    let sError=$state(''),pError=$state(''),s=$state(null),people=$state([]),agenda=$state(null),home=$state(null),dns=$state(null),week=$state(null),lists=$state(null),team=$state(null);
    let now=$state(Date.now()),date=$state(today()),adding=$state(false),cats=$state([]),projects=$state([]),paying=$state(null);
    const prefs=$derived(preferences.values);
    const blocks=$derived(prefs.order.filter(k=>!prefs.hidden.includes(k)&&(k!=='equipo'||session.admin)));
    const shows=k=>blocks.includes(k);
    let reminders=$state([]), completing=$state(false);
    const person=$derived(personFor(people));
    const tomorrow=$derived((date,ahead(1)));

    // Las personas se piden de nuevo con cada recarga; si falla se reintenta una vez y luego se avisa con «Reintentar».
    $effect(()=>{
        ui.refresh;let live=true;
        const pedir=()=>api('/api/people');
        pedir().catch(()=>new Promise(r=>setTimeout(r,800)).then(pedir)).then(v=>{if(live){people=v;pError=''}}).catch(e=>{if(live&&!people.length)pError=e.message||'No se pudo cargar.'});
        return ()=>{live=false};
    });
    onMount(()=>{
        const timer=setInterval(()=>{if(!document.hidden){now=Date.now();date=today()}},30000);
        return ()=>clearInterval(timer);
    });
    $effect(()=>{
        ui.refresh;date;if(!person)return;let live=true;
        sError='';api('/api/summary?month='+ledger.month+'&person='+person).then(v=>{if(live)s=v}).catch(e=>{if(live)sError=e.message});
        return ()=>{live=false};
    });
    $effect(()=>{
        ui.refresh;date;let live=true;
        const load=(path,set,fallback={unavailable:true})=>api(path).catch(()=>fallback).then(v=>{if(live)set(v)});
        load('/api/home/today',v=>agenda=v);
        if(shows('hoy') && !prefs.remindersHidden)load('/api/reminders',v=>reminders=v.items||[]);
        else reminders=[];
        if(shows('semana'))load('/api/home/week',v=>week=v);
        if(shows('lista'))load('/api/lists',v=>lists=v,[]);
        if(shows('equipo'))load('/api/ai/team',v=>team=v);
        return ()=>{live=false};
    });
    $effect(()=>{
        const equipment=shows('casa'),network=shows('adguard');let live=true;
        const load=(path,set)=>api('/api/home/'+path).catch(()=>({unavailable:true})).then(v=>{if(live)set(v)});
        function update(){
            if(equipment){
                load('devices',v=>home=v);
            }
            if(network)load('dns',v=>dns=v);
        }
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
    const dueHome=$derived(reminders.filter(r=>r.next_due===date));
    const todayItems=$derived.by(()=>{
        const task=(t,sub)=>({key:'t'+t.id,task:t,title:t.title,sub:sub+(t.project_name?' · '+t.project_name:''),late:true});
        const overdue=(s?.alerts?.overdue||[]).map(t=>task(t,'Venció '+day(t.due_date)));
        const due=(s?.alerts?.today||[]).map(t=>task(t,'Vence hoy'));
        const events=(agenda?.events||[]).filter(e=>(e.date===date||e.date===tomorrow)&&['event','project'].includes(e.type)&&e!==next)
            .map(e=>({key:'e'+e.type+e.id,title:e.title,sub:`${when(e)}${e.time?' · '+hm(e.time):''}${e.type==='project'?' · fecha de un proyecto':''}`,private:e.private}));
        const home=dueHome.map(r=>({key:'h'+r.id,reminder:r,title:r.title,private:!r.shared,sub:'Hogar · cada '+r.every+' '+({dias:'día',semanas:'semana',meses:'mes',anios:'año'})[r.unit]+(r.every===1?'':r.unit==='meses'?'es':'s')}));
        return [...overdue,...due,...events,...home].slice(0,5);
    });
    async function completeReminder(input,r){
        completing=true;
        try {
            const next=await post('/api/reminders/'+r.id+'/done');
            reminders=reminders.map(item=>item.id===r.id?next:item);
            toast('Hecho. Próxima vez el '+day(next.next_due));
            changed();
        } catch(error){input.checked=false;toast(error.message,true)}
        finally {completing=false}
    }
    async function done(t,input){
        try{
            await patch(`/api/tasks/${t.id}`,{...t,status:'done'});
            changed();
            toast('Tarea terminada',false,{action:{label:'Deshacer',run:async()=>{
                try{await patch(`/api/tasks/${t.id}`,{...t,status:t.status});changed()}catch(e){toast(e.message,true)}
            }}});
        }catch(e){if(input)input.checked=false;toast(e.message,true)}
    }
    // confirmación con ConfirmDialog: devuelve una promesa con true si se acepta
    let asking=$state(null);
    const preguntar=(title,text,confirmLabel='Confirmar')=>new Promise(res=>{asking={title,text,confirmLabel,res}});
    const answer=ok=>{const a=asking;asking=null;a?.res(ok)};
    // por atender: pagos fijos vencidos o de los próximos 3 días, y los gastos por revisar
    const bills=$derived((s?.upcoming||[]).filter(b=>b.next_due<=ahead(3)).slice(0,3));
    function dueText(b){return b.next_due<date?'Vencido':b.next_due===date?'Vence hoy':b.next_due===tomorrow?'Mañana':day(b.next_due)}
    // casa ahora: lo que hace cada equipo en una línea, y un detalle debajo
    function doing(d){
        if(d.serial)return d.state;
        if(!d.online)return d.state||'Sin conexión';
        if(d.type==='DEVICE_TV')return d.app||(isOn(d)?'Encendida':d.state);
        if(!isOn(d))return 'Apagado';
        return [modo(d.mode),d.target].filter(Boolean).join(' · ')||'Encendido';
    }
    function detail(d){
        if(d.serial)return d.volume!=null?'Volumen '+d.volume+' %':'';
        if(d.type==='DEVICE_TV')return d.online?(d.app?'Abierta ahora':'Sin app abierta'):'';
        return [d.temperature&&'Adentro '+d.temperature,isOn(d)&&d.fan&&'ventilador '+velocidad(d.fan).toLowerCase()].filter(Boolean).join(' · ');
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
    // las Echo salen del almacén de música: una sola consulta compartida con Inicio y Entretenimiento
    const echoes=$derived(musica.echos);
    let switching=$state(false),nocturno=$state(false);
    // Respaldo del contrato: una respuesta con ok:false es un error, no una orden cumplida.
    const revisar=r=>{if(r&&r.ok===false)throw new Error(r.error||'El equipo no respondió. Intenta de nuevo.');return r};
    $effect(()=>{ if(shows('casa')) return suscribirMusica({echos:true}); });
    const equipment=$derived(ordenar([...(home?.items||[]),...echoes]));
    const groups=$derived(Array.from({length:Math.ceil(equipment.length/4)},(_,i)=>equipment.slice(i*4,i*4+4)));
    const todayCount=$derived(dueHome.length+(s?.alerts?.today?.length||0)+(agenda?.events||[]).filter(e=>e.date===date&&['event','project'].includes(e.type)).length);
    const actionName=d=>d.serial?(d.state==='Reproduciendo'?'Pausar':'Reproducir'):isOn(d)?'Apagar':'Encender';
    async function toggle(d) {
        if(switching)return;
        switching=true;
        try {
            if(d.serial){
                const playing=d.state==='Reproduciendo';
                revisar(await post('/api/alexa/command',{serial:d.serial,action:playing?'pause':'play'}));
                d.state=playing?'En espera':'Reproduciendo';
                return;
            }
            // Inicio recibe un resumen. Comprobar la orden admitida antes de confirmar.
            const {devices}=await api('/api/devices/overview');
            const live=devices.find(item=>item.id===d.id);
            const power=live?.actions.find(a=>a.id==='power');
            const action=power?.id || (live?.remote && (live.online?'power_off':live.wake_available && 'power_on'));
            if(!action || isOn(live)!==isOn(d)){
                location.hash='#dispositivos?equipo='+encodeURIComponent(d.id);
                toast('Comprueba el estado del equipo en Hogar.');
                return;
            }
            if(!await preguntar(actionName(d)+' '+d.name,'¿'+actionName(d)+' '+d.name+'?',actionName(d)))return;
            revisar(await post('/api/devices/action',{entity_id:d.id,action,value:power?.value??null,confirmed:true}));
            if(action==='power_off'){d.online=false;d.state='Apagada';d.app=null}
            else if(power)d.state=power.value==='POWER_ON'?'Encendido':'Apagado';
            toast('Orden enviada a '+d.name);
        }catch(error){toast(error.message,true)}finally{switching=false}
    }
    async function turnOff(){
        if(switching)return;
        switching=true;
        try{
            const devices=shows('casa')&&home?.items?home:await api('/api/home/devices');
            const tvs=(devices.items||[]).filter(d=>d.type==='DEVICE_TV'&&isOn(d));
            if(!tvs.length){toast('No hay televisores encendidos.');return}
            if(tvs.length>1){location.hash='#dispositivos';toast('Elige el televisor que quieres apagar.');return}
            const tv=tvs[0];
            if(!await preguntar('Apagar '+tv.name,'¿Apagar '+tv.name+'?','Apagar'))return;
            revisar(await post('/api/devices/action',{entity_id:tv.id,action:'power_off',confirmed:true}));
            tv.online=false;tv.state='Apagado';
            toast('Orden de apagado enviada');
        }catch(error){toast(error.message,true)}finally{switching=false}
    }
    async function night(){
        if(nocturno)return;
        nocturno=true;
        try{
            const routines=await api('/api/alexa/routines');
            const routine=routines.find(r=>/^modo noche$/i.test(r.name));
            if (!routine){toast('No hay una rutina «Modo noche» configurada en Alexa.');return}
            const devices=await api('/api/alexa/devices');
            const echo=devices.find(d=>d.online);
            if(!echo){toast('No hay una Echo en línea.');return}
            if(!await preguntar('Modo noche','¿Activar la rutina Modo noche en '+echo.name+'?','Activar'))return;
            revisar(await post('/api/alexa/routine',{serial:echo.serial,id:routine.id}));
            toast('Modo noche en marcha');
        }catch(error){toast(error.message,true)}finally{nocturno=false}
    }
    async function add(){
        try{[cats,projects]=await Promise.all([api('/api/categories'),api('/api/projects')]);adding=true}catch(e){toast(e.message,true)}
    }
</script>

<header class="hello">
    <div class="who">
        <h1>{greeting()}, {prefs.callMe || session.user}</h1>
        <div class="summary">
            <span>{dateLabel()} · </span> {#if s&&agenda}{todayCount===1?'1 cosa':todayCount+' cosas'} para hoy{:else}Consultando la agenda…{/if}
            {#if s?.alerts?.overdue?.length} · {s.alerts.overdue.length} sin completar{:else if home?.connected && home.items?.length && home.items.every(d=>!/(error|sin respuesta)/i.test(d.state))} · la casa está tranquila{/if}
        </div>
    </div>
    <div class="quick">
        <button class="ask" onclick={()=>preguntarCasita()}><Sparkles size={17}/><span>Anota un gasto o pregúntale algo…</span></button>
        <button class="mic" onclick={()=>preguntarCasita('',true)} aria-label="Dictar al asistente"><Mic size={18}/></button>
    </div>
    <div class="acts">
        <button onclick={add} aria-label="Agregar gasto"><Plus size={16}/>Gasto</button>
        <a href="#compras"><ShoppingCart size={16}/>Compras</a>
        <button onclick={turnOff} disabled={switching}><Tv size={16}/>Apagar TV</button>
        <button onclick={night} disabled={nocturno||switching} aria-busy={nocturno}><Moon size={16}/>{nocturno?'Activando…':'Modo noche'}</button>
        <button class="custom" onclick={customize}><SlidersHorizontal size={16}/>Personalizar</button>
    </div>
</header>
{#if pError&&!people.length}<ErrorCarga text={pError} onretry={()=>ui.refresh++}/>{:else if sError&&!s}<ErrorCarga text={sError} onretry={()=>ui.refresh++}/>{/if}
{#if paying}<PagarPago pago={paying} onclose={()=>paying=null} ondone={()=>paying=null}/>{/if}
{#if asking}<ConfirmDialog title={asking.title} text={asking.text} confirmLabel={asking.confirmLabel} onconfirm={()=>answer(true)} onclose={()=>answer(false)}/>{/if}
{#if adding}<ExpenseForm categories={cats} {projects} {people} onclose={()=>adding=false}/>{/if}

<div class="grid" class:compact={prefs.compact}>
{#each blocks as k (k)}
    {@const span=prefs.widths?.[k]??WIDTHS[k]}
    {#if k==='sonando'||k==='biblioteca'}
        <InicioEntretenimiento {span} library={k==='biblioteca'} only={blocks.length===1}/>
    {:else}
    <section class="card {k}" style:--span={span}>
    {#if k==='proximo'}
        <a class="upcoming" href="#agenda">
            <i><Clock size={22}/></i>
            <span class="grow">
                <span class="label accent">Lo próximo{next?' · '+until(next):''}</span>
                {#if next}
                    <b class="title">{next.title}</b>
                    <small class="meta">{when(next)}{next.time?' · '+hm(next.time):''}{#if next.private}<LockKeyhole size={12}/>Solo para mí{/if}</small>
                {:else}
                    <b class="title">{!agenda?'Buscando…':agenda.unavailable?'Agenda no disponible':'Los próximos 7 días están libres.'}</b>
                {/if}
            </span>
            <span class="jump"><span>Abrir en Agenda</span><ChevronRight size={15}/></span>
        </a>
        {#if upcoming.length>1}
            <details class="after">
                <summary>Después en Agenda</summary>
                {#each upcoming.slice(1,3) as e (e.type+e.id)}<a href="#agenda"><span>{e.title}</span><small>{when(e)}{e.time?' · '+hm(e.time):''}</small></a>{/each}
            </details>
        {/if}
    {:else if k==='casa'}
        <header><h2 class="label">Casa ahora</h2><a href="#dispositivos">Abrir Hogar <ChevronRight size={14}/></a></header>
        {#if equipment.length}
            <div class="pages">
                {#each groups as group}
                    <div class="tiles">
                        {#each group as d (d.serial?'echo-'+d.serial:d.id)}
                            {@const Icon=d.serial?Speaker:d.type==='DEVICE_TV'?Tv:isOn(d)?Snowflake:Wind}
                            <article class="device" class:on={isOn(d)}>
                                <a href={'#dispositivos?'+(d.serial?'echo=':'equipo=')+encodeURIComponent(d.serial||d.id)}>
                                    <i><Icon size={19}/></i>
                                    <b>{d.name}</b>
                                    <span class="doing">{doing(d)}</span>
                                    {#if detail(d)}<small>{detail(d)}</small>{/if}
                                </a>
                                <button class="toggle" disabled={switching || (d.serial && !d.online)} aria-label={actionName(d)+' '+d.name} onclick={()=>toggle(d)}>
                                    <i>{#if d.serial}{#if d.state==='Reproduciendo'}<Pause size={15}/>{:else}<Play size={15}/>{/if}{:else}<Power size={15}/>{/if}</i>
                                </button>
                            </article>
                        {/each}
                    </div>
                {/each}
            </div>
            {#if home?.stale}<p class="note aviso-vieja">{home.aviso||'Datos de hace un momento; LG está saturado.'}</p>{/if}
        {:else}<p class="note">{!home?'Consultando los equipos…':home.unavailable?'Los equipos no responden.':'Conecta tus equipos en Hogar.'}</p>{/if}
    {:else if k==='hoy'}
        <header><h2 class="label">Hoy</h2><a href="#agenda">Agenda <ChevronRight size={14}/></a></header>
        {#each todayItems as it (it.key)}
            <div class="row">
                <span class="sq acc" class:task={it.task} class:good={it.reminder}>{#if it.reminder}<HousePlug size={17}/>{:else if it.task}<CircleCheck size={17}/>{:else}<CalendarDays size={17}/>{/if}</span>
                <span class="grow"><b>{it.title}{#if it.private}<LockKeyhole size={12}/>{/if}</b><small class:late={it.late}>{it.sub}</small></span>
                {#if it.task}<label><input type="checkbox" aria-label={'Marcar como hecha: '+it.title} onchange={e=>done(it.task,e.currentTarget)}/></label>
                {:else if it.reminder}<label><input type="checkbox" aria-label={'Completar '+it.title} disabled={completing} onchange={e=>completeReminder(e.currentTarget,it.reminder)}/></label>{/if}
            </div>
        {:else}
            <div class="empty"><CircleCheck size={22}/><span>{s&&agenda?'Nada pendiente para hoy ni mañana.':'Cargando…'}</span></div>
        {/each}
    {:else if k==='pagos'}
        <header><h2 class="label">Por pagar</h2><a href="#pagos">Finanzas <ChevronRight size={14}/></a></header>
        {#each bills as b (b.id)}
            <div class="row">
                <span class="sq warn"><ReceiptText size={17}/></span>
                <span class="grow"><b>{b.name}</b><small class:late={b.next_due<date}>{dueText(b)} · {money(b.amount)}</small></span>
                <button class="paid" aria-label={'Marcar como pagado: '+b.name} title="Pagado" onclick={()=>{paying=b}}><Check size={18}/><span>Pagado</span></button>
            </div>
        {/each}
        {#if !bills.length}<p class="note">{s?'Sin pagos en los próximos tres días.':sError?'No se pudo cargar.':'Cargando…'}</p>{/if}
    {:else if k==='atender'}
        <header><h2 class="label">Por atender</h2><a href="#gastos?vista=revisar">Revisar <ChevronRight size={14}/></a></header>
        {#if s?.drafts}
            <a class="row" href="#gastos?vista=revisar"><span class="sq acc">{s.drafts}</span><span class="grow"><b>Gastos por revisar</b><small>Del correo, fotos y estados de cuenta</small></span><ChevronRight size={18}/></a>
        {/if}
        {#if s&&!s.drafts}<div class="empty"><CircleCheck size={22}/><span>Todo al día.</span></div>{:else if !s}<p class="note">{sError?'No se pudo cargar.':'Cargando…'}</p>{/if}
    {:else if k==='semana'}
        <Semana {week} {date}/>
    {:else if k==='equipo'}
        <header><h2 class="label">Equipo AI</h2><a href="#equipo-ai">Ver equipo</a></header>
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
        <header><h2 class="label">Lista · {list?.name||'Compras'}</h2><a href="#compras">{#if list}{list.pending.length} {list.pending.length===1?'pendiente':'pendientes'}{:else}Compras{/if}<ChevronRight size={14}/></a></header>
        {#if list}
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
            <a class="empty link" href="#proyectos"><Target size={22}/><span>{s?'Crear una meta familiar':sError?'No se pudo cargar.':'Cargando…'}</span></a>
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
    {/if}
{/each}
</div>
<button class="custom bottom" onclick={customize}><SlidersHorizontal size={16}/>Personalizar Inicio</button>

<style>
    .hello { display:flex; flex-wrap:wrap; gap:16px; align-items:end; margin-bottom:20px; }
    .who { flex:1 1 320px; min-width:0; overflow-wrap:anywhere; }
    h1 { font-size:34px; line-height:1.12; letter-spacing:-.02em; font-weight:700; }
    .summary { color:var(--ink-2); margin-top:6px; }
    .summary::first-letter { text-transform:uppercase; }
    .quick,.custom.bottom { display:none; }
    .acts { display:flex; gap:8px; max-width:100%; flex-wrap:wrap; }
    button,a { cursor:pointer; font:inherit; text-decoration:none; }
    button { background:none; border:none; padding:0; }
    button:disabled { opacity:.55; cursor:default; }
    .acts > *,.custom.bottom { border-radius:99px; background:var(--surface); border:1px solid var(--line-2); color:var(--ink); font-size:13.5px; padding:0 14px; min-height:40px; align-items:center; gap:6px; font-weight:500; white-space:nowrap; }
    .acts > * { display:flex; }
    .acts .custom,.custom.bottom { border:1px dashed var(--line-3); color:var(--ink-2); background:none; }
    .acts :global(svg),.label.accent,.jump,.doing { color:var(--accent-ink); }
    .acts > *:hover,.custom.bottom:hover { background:var(--surface-2); }
    .grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:18px; font-variant-numeric:tabular-nums; }
    .grid.compact { gap:9px; }
    .card { container-type:inline-size; grid-column:span var(--span); border-radius:20px; background:var(--surface); border:1px solid var(--line-2); padding:18px; display:flex; flex-direction:column; min-width:0; overflow-wrap:anywhere; }
    .card header,.card header a,.jump { display:flex; align-items:center; justify-content:space-between; gap:2px; }
    .card header { margin-bottom:9px; gap:6px; flex-wrap:wrap; }
    .card header a,.jump { font-size:13.5px; }
    .card header a:hover { text-decoration:underline; }
    .label { margin:0; font-size:11.5px; letter-spacing:.07em; text-transform:uppercase; color:var(--ink-3); font-weight:600; }
    .card small { font-size:12.5px; color:var(--ink-3); }
    .note,.empty { color:var(--ink-3); font-size:13.5px; }
    .aviso-vieja { font-size:12px; margin:6px 2px 0; }
    .empty { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; text-align:center; min-height:80px; }
    .empty :global(svg) { color:var(--good-ink); }
    .empty.link { color:var(--accent-ink); }
    .proximo { background:linear-gradient(150deg,color-mix(in srgb,var(--accent) 27%,transparent),color-mix(in srgb,var(--user-secondary) 11%,transparent)); border-color:color-mix(in srgb,var(--accent) 35%,transparent); }
    .upcoming { flex:1; display:flex; flex-direction:column; gap:12px; align-items:start; color:var(--ink); }
    .upcoming i,.device i { display:grid; place-items:center; flex:none; }
    .upcoming i { width:46px; height:46px; border-radius:14px; background:var(--brand-grad); color:var(--brand-ink); }
    .upcoming .grow { display:flex; flex-direction:column; gap:9px; }
    .title { font-size:19px; line-height:1.25; }
    .upcoming .meta { display:flex; flex-wrap:wrap; gap:4px; align-items:center; color:var(--ink-2); font-size:13.5px; }
    .after { margin-top:8px; font-size:13px; color:var(--ink-2); }
    summary { cursor:pointer; }
    .after a { display:flex; justify-content:space-between; align-items:center; gap:8px; min-height:44px; }
    .pages { display:flex; overflow-x:auto; gap:12px; scroll-snap-type:x mandatory; scrollbar-width:thin; }
    .tiles { flex:none; width:100%; scroll-snap-align:start; display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr)); gap:12px; }
    .device { position:relative; border-radius:18px; border:1px solid var(--line-2); background:var(--surface); }
    .device a { display:flex; flex-direction:column; line-height:1.3; gap:2px; padding:14px; min-height:133px; height:100%; color:var(--ink); }
    .device b { font-weight:600; }
    .device small { font-size:12px; }
    .device.on { background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 20%,transparent),var(--surface) 75%); border-color:color-mix(in srgb,var(--accent) 35%,transparent); }
    .device:has(:focus-visible) { border-color:var(--accent-ink); }
    @media (hover: hover) { .device:hover { border-color:var(--accent-ink); } }
    .device i { width:38px; height:38px; border-radius:12px; background:var(--surface-3); color:var(--ink-3); margin-bottom:8px; }
    .on a i { background:var(--accent); color:var(--over); }
    :global([data-mode=light]) .on a i { color:var(--surface); }
    .toggle { position:absolute; top:7px; right:7px; width:44px; height:44px; display:grid; place-items:center; }
    .toggle i { width:30px; height:30px; border-radius:50%; margin:0; }
    .on .toggle i { background:color-mix(in srgb,var(--accent) 22%,transparent); color:var(--accent-ink); }
    .toggle:hover i { box-shadow:0 0 0 1px currentColor; }
    .doing { font-size:13.5px; font-weight:500; }
    .device:not(.on) .doing { color:var(--ink-2); }
    .row { display:flex; flex-wrap:nowrap; align-items:center; gap:10px; min-height:52px; padding:5px 0; border-top:1px solid var(--line); color:var(--ink); }
    .row b { font-size:15px; font-weight:500; line-height:1.25; display:block; }
    .row small { display:block; }
    .row small.late { color:var(--crit-ink); }
    .row label { display:grid; place-items:center; width:44px; height:44px; flex:none; cursor:pointer; }
    .row input { width:30px; height:30px; cursor:pointer; accent-color:var(--good); }
    .row input:not(:checked) { appearance:none; border:2px solid var(--line-3); border-radius:8px; }
    .sq { width:34px; height:34px; border-radius:10px; display:grid; place-items:center; flex:none; font-weight:700; font-size:14px; }
    .sq.warn { background:color-mix(in srgb,var(--warn) 15%,transparent); color:var(--warn-ink); }
    .sq.acc { background:var(--accent-soft); color:var(--accent-ink); }
    .sq.task { background:color-mix(in srgb,var(--crit) 15%,transparent); color:var(--crit-ink); }
    .sq.good,.paid { background:color-mix(in srgb,var(--good) 15%,transparent); color:var(--good-ink); }
    .paid { display:grid; place-items:center; flex:none; width:38px; height:38px; border-radius:22px; font-size:13px; font-weight:600; }
    .paid span { display:none; }
    .track { display:block; height:6px; margin:8px 0 5px; background:var(--surface-3); border-radius:4px; overflow:hidden; }
    .track.thick { height:8px; margin:10px 0 6px; }
    .track em { display:block; height:100%; background:var(--brand-grad); }
    .track em.hot,.track.safe.low em { background:var(--warn); }
    .track.safe em { background:var(--good); }
/* equipo de ia */
.agents{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px 22px}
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
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chips span{padding:6px 12px;border-radius:14px;background:var(--surface-3);font-size:13.5px}
.chips .more{background:none;border-style:dashed;border-color:var(--line-2);color:var(--ink-3)}

/* adguard */
.usage{display:flex;align-items:baseline;gap:8px;margin-top:12px}.usage strong{font-size:24px;font-weight:650;letter-spacing:-.02em}
.grow{flex:1;min-width:0}


    @container (width < 200px) {
        .line,.row,.usage,.after a { flex-wrap:wrap; }
        .row .sq { display:none; }
        .device a { padding:8px; }
        .toggle { right:0; top:3px; }
        .tag { white-space:normal; }
    }
    @media(820px <= width < 1150px) {
        .grid { gap:10px; }
        .card { padding:12px; }
    }
    @media(width < 820px) {
        .hello { display:grid; grid-template-columns:minmax(0,1fr); gap:16px; margin-bottom:16px; }
        h1 { font-size:clamp(26px,7.8vw,34px); }
        .summary { font-size:14.5px; }
        .summary span,.jump span,.acts .custom,.paid :global(svg) { display:none; }
        .acts { overflow:auto; flex-wrap:nowrap; scrollbar-width:none; }
        .acts > *,.custom.bottom { min-height:44px; }
        .quick,.ask,.mic { display:flex; align-items:center; }
        .quick { border-radius:24px; border:1px solid var(--line-2); background:var(--surface-2); padding:4px; }
        .ask { min-width:0; flex:1; height:44px; padding-inline:10px 4px; gap:9px; color:var(--accent-ink); }
        .ask span { font-size:clamp(12px,3.83vw,15px); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--ink-3); }
        .mic { justify-content:center; width:44px; height:44px; border-radius:50%; background:var(--brand-grad); color:var(--brand-ink); }
        .grid { grid-template-columns:minmax(0,1fr); }
        .tiles { align-items:stretch; }
        .pages { align-items:start; }
        .card { grid-column:auto; padding:16px; }
        .card header a { margin-block:-10px; min-height:44px; }
        .upcoming { flex-direction:row; align-items:center; min-height:80px; }
        .upcoming .grow { gap:3px; }
        .title { font-size:17px; }
        summary { min-height:44px; line-height:44px; }
        .casa { border:0; padding:0; background:none; }
        .tiles { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
        .pages { scrollbar-width:none; }
        .paid { width:auto; padding:0 14px; height:44px; }
        .paid span { display:block; }
        .custom.bottom { display:flex; margin:22px auto; }
    }
</style>
