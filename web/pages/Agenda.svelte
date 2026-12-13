<script>
    import { api, post, patch, del, ui, toast, changed } from '../lib/api.svelte.js';
    import { thisMonth, monthName, today, day, money } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import RecordatoriosHogar from '../components/RecordatoriosHogar.svelte';
    import { CalendarPlus, Pencil, X, Clock3, Trash2 } from '@lucide/svelte';

    let month = $state(thisMonth()), data = $state(null), selectedDay = $state(null), form = $state(null), busy = $state(false);
    const names = { task: 'Tarea', project: 'Meta', payment: 'Pago', income: 'Ingreso', event: 'Evento' };
    const typeColors = { task: '#bf5af2', project: '#30b0c7', payment: '#ffd60a', income: '#30d158', event: '#64d2ff' };
    const urgentColor = '#ff453a';

    function eventColor(event) {
        const overdue = ['payment', 'task'].includes(event.type) && event.date < today();
        if (event.priority === 'high' || overdue) return urgentColor;
        if (['event', 'project', 'task'].includes(event.type) && /^#[0-9a-f]{6}$/i.test(event.color || '')) {
            return event.color;
        }
        return typeColors[event.type];
    }

    function range(ym) { const [y,m] = ym.split('-').map(Number); const last = new Date(y,m,0).getDate(); return { from:`${ym}-01`, to:`${ym}-${String(last).padStart(2,'0')}` }; }
    function cells(ym) {
        const [y,m] = ym.split('-').map(Number), offset = (new Date(y,m-1,1).getDay()+6)%7, n = new Date(y,m,0).getDate();
        return [...Array(offset).fill(null), ...Array.from({length:n},(_,i)=>`${ym}-${String(i+1).padStart(2,'0')}`)];
    }
    function eventsOn(date) { return (data?.events || []).filter(e => e.date === date); }
    async function load() { try { const r=range(month); data=await api(`/api/agenda?from=${r.from}&to=${r.to}`); } catch(e){ toast(e.message,true); } }
    $effect(() => { month; ui.refresh; load(); });

    function openDay(date) { selectedDay = date; }
    function newEvent(date = selectedDay || today()) { selectedDay = date; form = { type:'event', title:'', description:'', date, time:'', color:'#007aff' }; }
    function editEvent(event) { selectedDay = event.date; form = { ...event, isPrivate:!!event.private_for, description:event.description || '', time:event.time || '', color:event.color || '#007aff' }; }
    async function save(e) {
        e.preventDefault(); busy = true;
        const body = { isPrivate:!!form.isPrivate,title:form.title, description:form.description, date:form.date, time:form.type === 'event' ? form.time : null, color:form.color };
        try {
            if (form.id) await patch(`/api/agenda/events/${form.type}/${form.id}`, body);
            else await post('/api/agenda/events', body);
            selectedDay = form.date; form = null; await load(); changed(); toast('Evento guardado');
        } catch (error) { toast(error.message,true); }
        busy = false;
    }
    async function remove() {
        busy = true;
        try { await del(`/api/agenda/events/event/${form.id}`); form = null; await load(); changed(); toast('Evento eliminado'); }
        catch (error) { toast(error.message,true); }
        busy = false;
    }
</script>

<Head title="Agenda" eyebrow="Toca un día para ver o agregar eventos">
    <MonthPicker bind:value={month}/>
    <button class="btn primary" onclick={() => newEvent(today())}><CalendarPlus size={16}/>Nuevo evento</button>
</Head>

<div class="alert-grid">
    {#each [['overdue','Vencidas','crit'],['today','Para hoy','warn'],['upcoming','Próximos 7 días','']] as [key,title,tone] (key)}
        <section class="panel mini"><header><h2 class="grow">{title}</h2><span class="chip {tone}">{data?.alerts?.[key]?.length || 0}</span></header>
            {#each (data?.alerts?.[key] || []).slice(0,3) as t (t.id)}<button class="mini-task" onclick={() => { month=t.due_date.slice(0,7); openDay(t.due_date); }}><span class="dot" style:background={eventColor({...t, type: 'task', date: t.due_date})}></span><span class="grow"><b>{t.title}</b><small class="muted">{t.project_name} · {day(t.due_date)}</small></span></button>{/each}
            {#if data && !data.alerts[key].length}<span class="muted small">Nada pendiente.</span>{/if}
        </section>
    {/each}
</div>

<section class="panel calendar">
    <header><h2>{monthName(month)}</h2><span class="grow"></span><div class="legend">
        {#each [['task', 'Tarea'], ['project', 'Meta'], ['payment', 'Pago pendiente'], ['income', 'Ingreso'], ['event', 'Evento']] as [type, label] (type)}
            <span><i style:background={typeColors[type]}></i>{label}</span>
        {/each}
        <span><i style:background={urgentColor}></i>Importante o vencido</span>
    </div></header>
    <div class="week">{#each ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'] as d}<b>{d}</b>{/each}</div>
    <div class="grid">
        {#each cells(month) as date, i (i)}
            <div class="day" class:blank={!date} class:current={date===today()} class:has-events={date && eventsOn(date).length}>
                {#if date}<button class="day-open" aria-label="Abrir agenda del {date}" onclick={()=>openDay(date)}></button><span class="number">{Number(date.slice(-2))}</span>{#each eventsOn(date).slice(0,4) as event (event.type+event.id)}<button class="event" style:--event-color={eventColor(event)} aria-label={`${names[event.type]}: ${event.title}`} title={`${names[event.type]}: ${event.private_for?'Privado · ':''}${event.title}`} onclick={()=>event.type==='income'?openDay(event.date):editEvent(event)}><span>{event.time ? `${event.time} · ` : ''}{event.private_for?'Privado · ':''}{event.title}</span>{#if ['payment','income'].includes(event.type) && event.amount!=null}<small>{money(event.amount)}</small>{/if}</button>{/each}{#if eventsOn(date).length>4}<small class="muted">+{eventsOn(date).length-4} más</small>{/if}{/if}
            </div>
        {/each}
    </div>
</section>

<RecordatoriosHogar />

{#if selectedDay && !form}
    <dialog open><div class="day-detail"><header class="row"><div class="grow"><span class="eyebrow">Agenda del día</span><h2>{day(selectedDay)}</h2></div><button class="close" onclick={()=>selectedDay=null} aria-label="Cerrar"><X size={18}/></button></header>
        <div class="day-events">{#each eventsOn(selectedDay) as event (event.type+event.id)}<button class="day-event" class:readonly={event.type==='income'} onclick={()=>event.type!=='income'&&editEvent(event)}><span class="event-mark" style:background={eventColor(event)}></span><span class="grow"><b>{event.private_for?'Privado · ':''}{event.title}</b><small class="muted">{names[event.type]}{event.time?` · ${event.time}`:''}{event.amount!=null?` · ${money(event.amount)}`:''}{event.description?` · ${event.description}`:''}</small></span>{#if event.type!=='income'}<Pencil size={15}/>{/if}</button>{/each}{#if !eventsOn(selectedDay).length}<p class="empty">No hay eventos registrados para este día.</p>{/if}</div>
        <footer><button class="btn primary" onclick={()=>newEvent(selectedDay)}><CalendarPlus size={16}/>Agregar evento</button></footer>
    </div></dialog>
{/if}

{#if form}
    <dialog open><form class="event-form" onsubmit={save}><header class="row"><div class="grow"><span class="eyebrow">{form.id ? `Editar ${names[form.type].toLowerCase()}` : 'Nuevo evento'}</span><h2>{form.id ? form.title : day(form.date)}</h2></div><button type="button" class="close" onclick={()=>form=null} aria-label="Cerrar"><X size={18}/></button></header>
        {#if form.type==='event'}<label class="row"><input type="checkbox" bind:checked={form.isPrivate}/>Solo para mí</label>{/if}
        <label class="field">Título<input bind:value={form.title} maxlength="140" required placeholder="Cita, llamada, recordatorio…"/></label>
        <div class="fields"><label class="field">Fecha<input type="date" bind:value={form.date} required/></label>{#if form.type==='event'}<label class="field">Hora opcional<div class="with-icon"><Clock3 size={15}/><input type="time" bind:value={form.time}/></div></label><label class="field color-field">Color<input type="color" bind:value={form.color}/></label>{/if}</div>
        <label class="field">Descripción o nota<textarea bind:value={form.description} maxlength="600" rows="3" placeholder="Información útil para ese día"></textarea></label>
        {#if form.type!=='event'}<p class="source-note">Este elemento proviene de {names[form.type].toLowerCase()}. Los cambios de nombre, fecha y nota también se reflejarán en su sección original.</p>{/if}
        <footer class="row">{#if form.type==='event'&&form.id}<button type="button" class="btn danger ghost" onclick={remove} disabled={busy}><Trash2 size={15}/>Eliminar</button>{/if}<span class="grow"></span><button type="button" class="btn ghost" onclick={()=>form=null}>Cancelar</button><button class="btn primary" disabled={busy}>{busy?'Guardando…':'Guardar'}</button></footer>
    </form></dialog>
{/if}

<style>
    .alert-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--gap);margin-bottom:var(--gap)}
    .mini{gap:9px}.mini-task{display:flex;gap:8px;align-items:center;text-align:left;border:0;background:none;color:inherit;padding:0;cursor:pointer}.mini-task .grow{display:flex;flex-direction:column;min-width:0}.mini-task b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dot{width:8px;height:8px;border-radius:50%;flex:none}
    .calendar{overflow:auto}.calendar>header{min-width:720px}.legend{display:flex;gap:14px;font-size:12px;color:var(--ink-3);flex-wrap:wrap}.legend span{display:flex;align-items:center;gap:5px}.legend i{width:8px;height:8px;border-radius:2px}
    .week,.grid{display:grid;grid-template-columns:repeat(7,minmax(100px,1fr));min-width:720px}.week b{padding:7px;text-align:center;color:var(--ink-3);font-size:12px}.grid{border-left:1px solid var(--line);border-top:1px solid var(--line)}
    .day{position:relative;min-height:112px;padding:7px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:4px;background:var(--surface-2);transition:background .15s}.day:hover:not(.blank),.day:focus-within{background:var(--surface-3)}.day.blank{background:transparent}.day.current{box-shadow:inset 0 0 0 2px var(--accent)}.day-open{position:absolute;inset:0;border:0;background:transparent;cursor:pointer}.day-open:focus-visible{outline:2px solid var(--accent);outline-offset:-3px}.number{position:relative;z-index:1;width:max-content;font-size:12px;color:var(--ink-3);font-variant-numeric:tabular-nums;pointer-events:none}
    .event{position:relative;z-index:1;padding:3px 6px;border-radius:6px;font-size:11px;display:flex;gap:4px;background:color-mix(in srgb,var(--event-color) 14%,transparent);border:0;border-left:3px solid var(--event-color);min-width:0;color:inherit;text-align:left;cursor:pointer}.event span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.event small{margin-left:auto}
    dialog[open]{position:fixed;inset:0;margin:auto;z-index:40;box-shadow:0 0 0 100vmax rgba(0,0,0,.52);max-height:92vh;overflow:auto}.day-detail,.event-form{display:flex;flex-direction:column;gap:15px}.close{width:32px;height:32px;border:0;border-radius:9px;background:transparent;color:var(--ink-3);display:grid;place-items:center;cursor:pointer}.close:hover{background:var(--surface-3);color:var(--ink)}
    .day-events{display:flex;flex-direction:column;gap:7px}.day-event{display:flex;align-items:center;gap:10px;padding:11px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface-2);color:inherit;text-align:left;cursor:pointer}.day-event:hover{border-color:var(--line-3);background:var(--surface-3)}.day-event.readonly{cursor:default}.day-event .grow{display:flex;flex-direction:column;gap:4px}.day-event small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:380px}.event-mark{width:9px;height:9px;border-radius:50%;flex:none}.day-detail footer{display:flex;justify-content:flex-end;border-top:1px solid var(--line);padding-top:13px}
    .source-note{margin:0;padding:10px 12px;border-radius:11px;background:var(--surface-2);color:var(--ink-2);font-size:13px}.with-icon{position:relative}.with-icon :global(svg){position:absolute;left:11px;top:12px;color:var(--ink-3)}.with-icon input{padding-left:34px!important}.color-field{max-width:82px}.color-field input{height:42px;padding:5px!important}
    @media(max-width:760px){
        .alert-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.mini{padding:10px;min-height:58px}.mini header{gap:5px}.mini header{align-items:flex-start}.mini header h2{font-size:12px;line-height:1.25;white-space:normal;overflow-wrap:anywhere}.mini-task,.mini>span{display:none}.mini .chip{padding:2px 7px}
        .calendar{overflow:hidden;padding:11px 7px}.calendar>header{min-width:0;gap:8px;padding:0 3px}.calendar>header h2{font-size:16px}.legend{gap:6px;margin-left:auto}.legend span{font-size:0}.legend i{width:7px;height:7px;border-radius:50%}
        .week,.grid{grid-template-columns:repeat(7,minmax(0,1fr));min-width:0;width:100%}.week b{padding:6px 0;font-size:10px}.day{min-height:68px;padding:4px 3px;gap:3px;overflow:hidden}.number{font-size:10px}
        .event{width:100%;height:5px;min-height:5px;padding:0;border:0;border-radius:999px;background:var(--event-color)}.event span,.event small{display:none}.day>.muted{font-size:8px;line-height:1}
        .color-field{max-width:none}
    }
</style>
