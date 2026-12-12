<script>
    import {onMount} from 'svelte';
    import {api,ui,session,toast} from '../lib/api.svelte.js';
    import {ledger,preferences,detailed,personFor,selectPerson} from '../lib/profile.svelte.js';
    import {money,monthName,shortMonth,day,today} from '../lib/fmt.js';
    import {WalletCards,CalendarDays,HousePlug,ShieldCheck,ListChecks,Target,ArrowUpRight,SlidersHorizontal,Plus,Tv,Wind,LockKeyhole} from '@lucide/svelte';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import ExpenseForm from '../components/ExpenseForm.svelte';
    const cards={
        finanzas:[WalletCards,'Finanzas','presupuesto'],agenda:[CalendarDays,'Agenda','agenda'],
        hogar:[HousePlug,'Hogar','dispositivos'],red:[ShieldCheck,'Red y privacidad','redes'],
        pendientes:[ListChecks,'Pendientes','gastos?vista=revisar'],metas:[Target,'Metas','proyectos']
    };
    const dateLabel=()=>new Date().toLocaleDateString('es-PA',{weekday:'long',day:'numeric',month:'long'});
    const greeting=()=>new Date().getHours()<12?'Buenos días':new Date().getHours()<18?'Buenas tardes':'Buenas noches';
    const time=at=>new Date(at).toLocaleTimeString('es-PA',{hour:'2-digit',minute:'2-digit'});
    let s=$state(null),people=$state([]),agenda=$state(null),home=$state(null),dns=$state(null);
    let adding=$state(false),projects=$state([]),cats=$state([]),error=$state(''),date=$state(today());
    const visible=$derived(preferences.values.order.filter(k=>!preferences.values.hidden.includes(k)));
    const full=$derived(detailed()),limit=$derived(full?8:3);
    const person=$derived(personFor(people));
    const max=$derived(Math.max(1,...(s?.trend||[]).map(t=>t.total)));
    async function add(){
        try{[cats,projects]=await Promise.all([api('/api/categories'),api('/api/projects')]);adding=true}
        catch(e){toast(e.message,true)}
    }
    onMount(()=>{
        api('/api/people').then(v=>people=v).catch(e=>error=e.message);
        const timer=setInterval(()=>{if(!document.hidden)date=today()},60000);
        return ()=>clearInterval(timer);
    });
    $effect(()=>{
        ui.refresh;date;
        if(!person)return;
        let current=true;
        s=null;error='';
        api('/api/summary?month='+ledger.month+'&person='+person).then(v=>{if(current)s=v}).catch(e=>{if(current)error=e.message});
        return ()=>{current=false};
    });
    $effect(()=>{
        ui.refresh;date;let current=true;
        api('/api/home/today').then(v=>{if(current)agenda=v}).catch(()=>{if(current)agenda={unavailable:true}});
        return ()=>{current=false};
    });
    $effect(()=>{
        const equipment=visible.includes('hogar'),network=visible.includes('red');
        let current=true;
        const load=(path,set)=>api('/api/home/'+path).catch(()=>({unavailable:true})).then(v=>{if(current)set(v)});
        function update(){
            if(equipment)load('devices',v=>home=v);
            if(network)load('dns',v=>dns=v);
        }
        update();
        const timer=setInterval(()=>{if(!document.hidden)update()},60000);
        return ()=>{current=false;clearInterval(timer)};
    });
</script>
<Head title={greeting()+', '+session.user} eyebrow={dateLabel()}>
    <a class="btn ghost" href="#ajustes"><SlidersHorizontal size={16}/>Personalizar</a>
    <button class="btn primary" onclick={add}><Plus size={17}/>Gasto</button>
</Head>
{#if adding}<ExpenseForm categories={cats} {projects} {people} onclose={()=>adding=false}/>{/if}
{#if error}<p class="errline">{error}</p>{/if}
<div class="dashboard">
    {#each visible as key (key)}
        {@const [Icon,label,link]=cards[key]}
        <section class="panel tile" class:finance={key==='finanzas'}>
            <header><span class="glyph"><Icon size={19}/></span><h2 class="grow">{label}</h2><a class="open" aria-label={'Abrir '+label} href={'#'+link}><ArrowUpRight size={18}/></a></header>
            {#if key==='finanzas'}
                <div class="tools"><MonthPicker bind:value={ledger.month}/><select aria-label="Vista financiera" value={person} onchange={e=>selectPerson(e.currentTarget.value)}>{#each people as p}<option value={String(p.id)}>{p.name}</option>{/each}</select></div>
                {#if s}
                    <div><small>Disponible proyectado · {monthName(ledger.month)}</small>
                    <strong class:critical={s.cashAvailable<0}>{money(s.cashAvailable)}</strong></div>
                    <div class="pair"><a href="#ingresos"><small>Recibido</small><b>{money(s.incomesReceived)}</b></a><a href="#gastos"><small>Gastado</small><b>{money(s.total)}</b></a><a href="#pagos"><small>Por pagar</small><b>{money(s.scheduledRecurring)}</b></a></div>
                    {#if full}
                        <div class="item">Saldo actual <b>{money(s.realBalance)}</b></div>
                        <div class="item">Reservado para metas <b>{money(s.goalReserve)}</b></div>
                        <small>Gastos de los últimos seis meses</small>
                        <div class="trend">{#each s.trend as t}<div title={money(t.total)}><i style:height={Math.max(2,50*t.total/max)+'px'}></i>{shortMonth(t.month)}</div>{/each}</div>
                    {/if}
                {:else}<small>{error||'Calculando el saldo…'}</small>{/if}
            {:else if key==='agenda'}
                {#if agenda?.events}
                    <div class="item"><b>Próximos siete días</b><span class="chip">{agenda.events.filter(e=>e.date===date).length} hoy</span></div>
                    {#each agenda.events.slice(0,limit) as e}
                        <a class="item" href="#agenda"><div class="grow"><b>{e.title}</b><small>{day(e.date)}{e.time?' · '+e.time:''}</small></div>{#if e.private}<LockKeyhole size={14}/>{/if}</a>
                    {:else}<p class="quiet">Tienes la semana libre.</p>{/each}
                    {#if s?.alerts.overdue.length}<a href="#agenda" class="critical">{s.alerts.overdue.length} tareas vencidas</a>{/if}
                {:else}<small>{agenda?'Agenda sin conexión':'Buscando próximos eventos…'}</small>{/if}
            {:else if key==='hogar'}
                {#if home?.items}
                    {#each home.items.slice(0,limit) as d}
                        <a class="item" href={'#dispositivos?equipo='+encodeURIComponent(d.id)}>
                            {#if d.type==='DEVICE_TV'}<Tv size={19}/>{:else}<Wind size={19}/>{/if}
                            <span class="grow">{d.name}</span>
                            <b class:good={d.online}>{d.state}{d.temperature?' · '+d.temperature:''}</b>
                        </a>
                    {:else}<small>No hay equipos disponibles.</small>{/each}
                    <small>{home.cloudAvailable?'Actualizado':'Solo red local'} · {time(home.at)}</small>
                {:else}<small>{!home?'Consultando los equipos…':home.unavailable?'Sin respuesta de los equipos':'Conecta LG ThinQ en Dispositivos.'}</small>{/if}
            {:else if key==='red'}
                {#if dns?.configured}
                    <div class="item"><b class:good={dns.enabled&&dns.limits?.remaining!==0}>{dns.limits?.remaining===0?'Cuota agotada':dns.enabled?'Protección activa':'Protección pausada'}</b><small>AdGuard DNS</small></div>
                    {#if dns.limits}
                        <div class="item"><span>Consumo mensual</span><b>{dns.limits.percent} %</b></div>
                        <div class="track"><i class:warn={dns.limits.percent>=80} style:width={Math.min(100,dns.limits.percent)+'%'}></i></div>
                        <small>{dns.limits.remaining.toLocaleString('es-PA')} disponibles · Reinicio previsto el {day(dns.limits.renewal)}</small>
                    {/if}
                    {#if dns.totals?.queries}<div class="item">Consultas bloqueadas · 24 h <b>{(dns.totals.blocked*100/dns.totals.queries).toFixed(1)} %</b></div>{/if}
                    {#if full}<small>{dns.totals?.blocked??'—'} bloqueadas · Actualizado a las {time(dns.at)}</small>{/if}
                {:else}<small>{!dns?'Consultando la protección…':dns.unavailable?'AdGuard no responde':'AdGuard DNS pendiente de vinculación'}</small>{/if}
            {:else if key==='pendientes' && s}
                <a class="item" href="#gastos?vista=revisar">Recibos por revisar <b>{s.drafts}</b></a>
                <a class="item" href="#compras">Artículos por comprar <b>{agenda?.count??'—'}</b></a>
                <a class="item" href="#pagos">Vencidos y próximos 14 días <b>{s.upcoming.length}</b></a>
                {#each s.upcoming.slice(0,full?6:2) as bill}
                    <a class="item" href="#pagos"><span class="grow">{bill.name}<small class:critical={bill.next_due<date}>{day(bill.next_due)}</small></span><b>{money(bill.amount)}</b></a>
                {/each}
            {:else if key==='metas' && s}
                {#each s.projects.filter(p=>p.status==='active').slice(0,limit) as project}
                    <a href="#proyectos" class="item">{project.name}<b>{project.progress} %</b></a>
                    <div class="track"><i style:width={Math.min(100,project.progress)+'%'}></i></div>
                {:else}<a href="#proyectos">Crear una meta familiar</a>{/each}
            {:else}<small>{error||'Preparando el resumen…'}</small>{/if}
        </section>
    {/each}
</div>
<style>
.dashboard{display:grid;gap:var(--gap);grid-template-columns:repeat(2,minmax(0,1fr));font-variant-numeric:tabular-nums}
.tile{min-width:0;display:flex;flex-direction:column;gap:13px;padding:clamp(16px,2vw,24px);overflow-wrap:anywhere}
.tile:only-child{grid-column:1/-1}
.tile header,.item,.tools{display:flex;align-items:center;gap:10px;justify-content:space-between}
.tile header{margin:0}.tile h2{font-weight:620;font-size:18px}.item{font-size:14px;min-height:30px}
a.item{min-height:39px;border-top:1px solid var(--line);padding-top:9px}
.tile a{text-decoration:none;color:var(--ink)}.tile a:hover{color:var(--accent-ink)}
.glyph,.tile .open{display:grid;place-items:center;border-radius:12px;width:36px;height:36px;color:var(--accent-ink);background:var(--accent-soft)}
.tile .open{background:var(--surface-2);color:var(--ink-2)}
.finance{background:linear-gradient(125deg,var(--accent-soft),transparent 65%),var(--surface)}
.tools{flex-wrap:wrap}.tools select{max-width:100%;min-width:0;flex:1 1 110px}
small,.quiet{display:block;color:var(--ink-3);font-size:13px}
strong{display:block;font-weight:650;letter-spacing:-.04em;font-size:clamp(30px,3vw,42px)}
.pair{display:flex;gap:15px;flex-wrap:wrap}.pair a{flex:1 1 84px}.pair b{font-size:17px}
.track{border-radius:12px;height:8px;background:var(--surface-3);overflow:hidden}.track i,.trend i{display:block;height:100%;border-radius:10px;background:var(--brand-grad)}
.track i.warn{background:var(--warn)}.tile .critical{color:var(--crit-ink)}.good{color:var(--good-ink)}
.trend{display:flex;gap:8px;align-items:end;text-align:center;font-size:12px;color:var(--ink-2)}.trend div{flex:1}.trend i{margin-bottom:6px}
@media(max-width:1020px){.dashboard{grid-template-columns:minmax(0,1fr)}}@media(max-width:480px){.tools>*{width:100%}.pair{gap:10px}.pair b{font-size:15px}}
</style>
