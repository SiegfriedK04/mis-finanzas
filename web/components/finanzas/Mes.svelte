<script>
    // Finanzas › Mes: gastado contra lo previsto, por categoría, próximos pagos fijos y metas. Cada cifra, una sola vez.
    // El ingreso de referencia no se muestra como cifra: solo hay un enlace a su configuración, en Ajustes.
    import { SlidersHorizontal, Target, CircleAlert } from '@lucide/svelte';
    import { api, ui } from '../../lib/api.svelte.js';
    import { money, thisMonth, monthName } from '../../lib/fmt.js';
    import { ledger, detailed } from '../../lib/profile.svelte.js';
    import { personas } from '../../lib/personas.svelte.js';
    import { finanzas, nombrePersona } from '../../lib/finanzas.svelte.js';
    import CategoryIcon from '../CategoryIcon.svelte';
    import ErrorCarga from '../ErrorCarga.svelte';
    import AjustarPrevisto from './AjustarPrevisto.svelte';
    let { ir } = $props();

    const month = $derived(ledger.month);
    const summary = $derived(finanzas.summary);
    const nombre = $derived(nombrePersona());
    const mesNombre = $derived(monthName(month).split(' ')[0].toLowerCase());
    const gastado = $derived(summary?.total || 0);
    const previsto = $derived(summary?.projectedExpenses || 0);
    const usado = $derived(previsto ? Math.round(gastado * 100 / previsto) : 0);
    const queda = $derived(summary?.cashAvailable ?? 0);
    const quedan = $derived.by(() => {
        if (month < thisMonth()) return 0;
        const [y, m] = month.split('-').map(Number), dias = new Date(y, m, 0).getDate();
        return month > thisMonth() ? dias : dias - new Date().getDate() + 1;
    });
    const comparado = $derived.by(() => {
        const t = summary?.trend;
        if (!t || t.length < 2 || !t.at(-2).total) return null;
        const antes = t.at(-2).total, cambio = Math.round((gastado - antes) * 100 / antes), n = monthName(t.at(-2).month).split(' ')[0].toLowerCase();
        return cambio === 0 ? { texto: 'Igual que ' + n, mas: false } : { texto: Math.abs(cambio) + ' % ' + (cambio < 0 ? 'menos' : 'más') + ' que ' + n, mas: cambio > 0 };
    });

    const categorias = $derived((summary?.categories || []).filter(c => c.spent > 0 || c.budget > 0).sort((a, b) => (b.budget || 0) - (a.budget || 0) || b.spent - a.spent));
    const aviso = $derived(categorias.filter(c => c.budget > 0).map(c => ({ ...c, pct: Math.round(c.spent * 100 / c.budget) })).filter(c => c.pct >= 90).sort((a, b) => b.pct - a.pct)[0]);

    const fecha = d => new Date(d + 'T12:00:00');
    const mesCorto = d => fecha(d).toLocaleDateString('es-PA', { month: 'short' }).replace('.', '').toUpperCase();
    const vence = d => { const n = Math.round((fecha(d) - fecha(new Date().toLocaleDateString('en-CA'))) / 864e5); return n < 0 ? 'venció hace ' + -n + (n === -1 ? ' día' : ' días') : n === 0 ? 'vence hoy' : n === 1 ? 'vence mañana' : 'vence en ' + n + ' días'; };
    const pagos = $derived(summary?.scheduledPayments || []);

    let proyectos = $state([]), ajustando = $state(false);
    $effect(() => { ui.refresh; api('/api/projects').then(v => { proyectos = Array.isArray(v) ? v : []; }).catch(() => {}); });
    const household = $derived(personas.lista.find(p => p.scope === 'household'));
    const metas = $derived(proyectos.filter(p => p.status === 'active' && !p.archived && (!finanzas.person || String(household?.id) === finanzas.person || String(p.person_id) === finanzas.person)));
</script>

{#if !summary && finanzas.error && !finanzas.loading}
    <ErrorCarga text={finanzas.error} onretry={() => ui.refresh++} />
{:else if !summary}
    <section class="panel cargando"><span></span><div><b>Preparando el mes</b><small class="muted">{finanzas.error || 'Calculando gastos y compromisos…'}</small></div></section>
{:else}
    <div class="mes">
        <section class="panel hero" class:negativo={queda < 0}>
            <span class="eyebrow">Llevas gastado en {mesNombre}</span>
            <strong class="grande num">{money(gastado)}</strong>
            {#if previsto}<span class="de">de lo previsto, {money(previsto)}</span>{:else}<span class="de">Aún no hay un previsto de gastos. Usa «Ajustar lo previsto».</span>{/if}
            {#if comparado}<span class="chip-cmp" class:mas={comparado.mas}>{comparado.texto}</span>{/if}
            {#if previsto}
                <span class="barra-uso" class:pasado={usado > 100}><i style:width={Math.min(100, usado) + '%'}></i></span>
                <span class="uso"><small>{usado} % usado</small><small>{quedan ? 'Quedan ' + quedan + (quedan === 1 ? ' día' : ' días') : 'Mes cerrado'}</small></span>
            {/if}
            <div class="queda">
                <small>Te queda para el mes</small>
                <b class="num">{money(queda)}</b>
                <small class="muted">{queda < 0 ? 'Los compromisos del mes superan lo disponible.' : quedan ? money(queda / quedan) + ' por día · descuenta pagos fijos pendientes y metas.' : 'Descuenta pagos fijos pendientes y metas.'}</small>
            </div>
        </section>

        <section class="panel fijos">
            <header><h2 class="grow">Próximos pagos fijos</h2>{#if summary.scheduledRecurring}<b class="pendiente">{money(summary.scheduledRecurring)} pendientes</b>{/if}</header>
            {#if pagos.length}
                <ul class="linea">
                    {#each (detailed() ? pagos : pagos.slice(0, 4)) as p (p.id + p.due)}
                        <li>
                            <span class="fecha"><b>{Number(p.due.slice(8))}</b><small>{mesCorto(p.due)}</small></span>
                            <span class="grow"><b>{p.name}</b><small class="muted">{p.person_name} · {vence(p.due)}</small></span>
                            <span class="monto"><b class="num">{money(p.amount)}</b><span class="chip-pend" class:atrasado={p.overdue}>{p.overdue ? 'Atrasado' : 'Pendiente'}</span></span>
                        </li>
                    {/each}
                </ul>
                {#if !detailed() && pagos.length > 4}<small class="muted">y {pagos.length - 4} más</small>{/if}
            {:else}<p class="empty">No quedan pagos fijos por hacer este mes.</p>{/if}
            <button class="enlace" onclick={() => ir('fijos')}>Gestionar pagos fijos</button>
        </section>

        <section class="panel categorias">
            <header><h2 class="grow">Por categoría</h2><small class="muted">gastado / previsto</small>
                <button class="btn ghost sm" onclick={() => ajustando = true}><SlidersHorizontal size={15}/>Ajustar lo previsto</button></header>
            {#if categorias.length}
                <div class="cats">
                    {#each categorias as c (c.id)}
                        {@const pct = c.budget ? Math.round(c.spent * 100 / c.budget) : 0}
                        <div class="cat" class:alerta={c.budget && pct >= 90}>
                            <CategoryIcon name={c.name} color={c.color || '#8e8e93'}/>
                            <span class="grow"><span class="linea-cat"><b>{c.name}</b><span class="num"><b>{money(c.spent)}</b>{#if c.budget}<small> / {money(c.budget)}</small>{/if}</span></span>
                                {#if c.budget}<span class="barra-cat"><i style:width={Math.min(100, pct) + '%'} style:background={pct >= 90 ? 'var(--warn)' : c.color || 'var(--accent)'}></i></span>{/if}</span>
                        </div>
                    {/each}
                </div>
                {#if aviso}<p class="aviso-cat"><CircleAlert size={15}/>{aviso.name} va al {aviso.pct} %: {aviso.pct >= 100 ? 'ya pasó lo previsto por ' + money(aviso.spent - aviso.budget) : 'quedan ' + money(aviso.budget - aviso.spent) + ' para el resto del mes'}.</p>{/if}
            {:else}<p class="muted">Sin gastos ni previsto este mes. Usa «Ajustar lo previsto» para poner cuánto esperas gastar en cada categoría.</p>{/if}
            <button class="enlace" onclick={() => ir('movimientos')}>Ver los movimientos</button>
        </section>

        <section class="panel metas">
            <header><h2 class="grow">Metas que reservan</h2><a class="enlace" href="#proyectos">Ver metas</a></header>
            {#each metas as p (p.id)}
                {@const reserva = p.monthly_commitment ?? p.monthly_needed ?? 0}
                {@const avance = p.target_amount ? Math.min(100, Math.round((p.saved || 0) * 100 / p.target_amount)) : 0}
                <div class="meta">
                    <span class="meta-ico" style:--c={p.color || 'var(--accent)'}><Target size={17}/></span>
                    <span class="grow"><b>{p.name}</b><small class="muted">Reserva este mes · {avance} % de {money(p.target_amount)}</small></span>
                    <b class="num">{money(reserva)}</b>
                    <span class="barra-cat ancha"><i style:width={avance + '%'} style:background={p.color || 'var(--accent)'}></i></span>
                </div>
            {:else}<p class="muted small">No hay metas activas{nombre !== 'Familia' ? ' de ' + nombre : ''}. Crea una en Agenda › Proyectos y metas.</p>{/each}
            <div class="total"><span>Reservado en {mesNombre}</span><b class="num">{money(summary.goalReserve || 0)}</b></div>
        </section>
    </div>

    <p class="referencia">
        {#if finanzas.fuentes === 0}Aún no hay ingreso de referencia. <a href="#ajustes?grupo=finanzas">Configura tu ingreso de referencia</a>
        {:else}Ingreso de referencia configurado · <a href="#ajustes?grupo=finanzas">Editar</a>{/if}
    </p>
{/if}

{#if ajustando && summary}
    <AjustarPrevisto {summary} {month} person={finanzas.person} {nombre} onclose={() => ajustando = false} />
{/if}

<style>
    :global(:root) { --violeta:color-mix(in srgb,var(--accent) 45%,#b07cff); }
    .mes { display:grid; grid-template-columns:minmax(0,1.45fr) minmax(0,1fr); gap:var(--gap); align-items:stretch; }
    .mes > .panel { min-width:0; gap:12px; }
    .mes header { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
    .mes h2 { margin:0; font-size:17px; }
    .hero { border-color:color-mix(in srgb,var(--accent) 35%,var(--line)); background:linear-gradient(150deg,color-mix(in srgb,var(--accent) 13%,var(--surface)),var(--surface) 62%); }
    .eyebrow { font-size:11.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--accent-ink); }
    .grande { font-size:clamp(34px,4vw,46px); line-height:1.05; letter-spacing:-.03em; font-weight:700; }
    .de { color:var(--ink-2); font-size:14px; margin-top:-6px; }
    .chip-cmp { justify-self:start; font-size:12px; font-weight:600; padding:4px 10px; border-radius:99px; background:color-mix(in srgb,var(--good) 15%,transparent); color:var(--good-ink); }
    .chip-cmp.mas { background:color-mix(in srgb,var(--warn) 15%,transparent); color:var(--warn-ink); }
    .barra-uso { display:block; height:8px; border-radius:99px; background:var(--surface-3); overflow:hidden; margin-top:4px; }
    .barra-uso i { display:block; height:100%; border-radius:inherit; background:var(--brand-grad); }
    .barra-uso.pasado i { background:var(--crit); }
    .uso { display:flex; justify-content:space-between; gap:8px; } .uso small { font-size:12.5px; color:var(--ink-3); }
    .queda { display:grid; gap:3px; margin-top:auto; padding:12px 14px; border-radius:14px; border:1px solid var(--line-2); background:color-mix(in srgb,var(--surface) 70%,transparent); }
    .queda small { font-size:12.5px; color:var(--ink-3); } .queda b { font-size:clamp(24px,2.6vw,30px); letter-spacing:-.02em; }
    .negativo .queda b { color:var(--crit-ink); }
    .pendiente { font-size:13px; color:var(--warn-ink); }
    .linea { list-style:none; margin:0; padding:0; display:grid; }
    .linea li { display:flex; align-items:center; gap:12px; padding:10px 0; border-top:1px solid var(--line); min-width:0; }
    .linea li:first-child { border-top:0; }
    .fecha { width:42px; height:46px; flex:none; display:grid; place-content:center; text-align:center; border-radius:12px; border:1px solid var(--line-2); background:var(--surface-2); line-height:1.05; }
    .fecha b { font-size:17px; } .fecha small { font-size:11px; font-weight:700; color:var(--warn-ink); }
    .linea .grow { display:grid; gap:2px; min-width:0; } .linea .grow b { font-size:14.5px; overflow-wrap:anywhere; } .linea .grow small { font-size:12.5px; }
    .monto { display:grid; justify-items:end; gap:4px; flex:none; }
    .chip-pend { font-size:11.5px; font-weight:600; padding:2px 9px; border-radius:7px; background:color-mix(in srgb,var(--warn) 18%,transparent); color:var(--warn-ink); }
    .chip-pend.atrasado { background:color-mix(in srgb,var(--crit) 16%,transparent); color:var(--crit-ink); }
    .enlace { justify-self:start; align-self:flex-start; margin-top:auto; border:0; background:none; padding:0; color:var(--accent-ink); font:inherit; font-size:13.5px; font-weight:600; cursor:pointer; text-decoration:none; }
    header .enlace { margin:0; }
    .cats { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px 22px; }
    .cat { display:flex; align-items:center; gap:12px; min-width:0; }
    .cat .grow { display:grid; gap:6px; min-width:0; }
    .linea-cat { display:flex; justify-content:space-between; gap:8px; font-size:14px; }
    .linea-cat b { font-weight:600; } .linea-cat small { color:var(--ink-3); }
    .barra-cat { display:block; height:5px; border-radius:99px; background:var(--surface-3); overflow:hidden; }
    .barra-cat i { display:block; height:100%; border-radius:inherit; }
    .barra-cat.ancha { flex-basis:100%; }
    .aviso-cat { display:flex; gap:8px; align-items:center; margin:0; font-size:13px; color:var(--warn-ink); }
    .empty { margin:0; color:var(--ink-3); font-size:14px; }
    .meta { display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; padding:10px 0; border-top:1px solid var(--line); }
    .meta:first-of-type { border-top:0; }
    .meta-ico { width:34px; height:34px; border-radius:10px; display:grid; place-items:center; flex:none; background:color-mix(in srgb,var(--c) 18%,transparent); color:var(--c); }
    .meta .grow { display:grid; gap:2px; min-width:0; } .meta .grow b { font-size:14.5px; } .meta small { font-size:12.5px; }
    .total { display:flex; justify-content:space-between; padding-top:12px; border-top:1px solid var(--line); margin-top:auto; color:var(--ink-2); font-size:14px; } .total b { color:var(--ink); }
    .referencia { margin:var(--gap) 2px 0; font-size:12.5px; color:var(--ink-3); }
    .referencia a { color:var(--accent-ink); font-weight:600; text-decoration:none; }
    .cargando { min-height:240px; flex-direction:row; align-items:center; justify-content:center; }
    .cargando span { width:24px; height:24px; border:3px solid var(--line); border-top-color:var(--accent); border-radius:50%; animation:spin .8s linear infinite; }
    .cargando b, .cargando small { display:block; } .cargando small { margin-top:4px; }
    @keyframes spin { to { transform:rotate(360deg); } }
    @media(width < 1100px) { .mes { grid-template-columns:minmax(0,1fr); } }
    @media(width < 820px) {
        .cats { grid-template-columns:minmax(0,1fr); }
        .enlace { min-height:44px; display:inline-flex; align-items:center; }
        .referencia a { display:inline-block; min-height:44px; line-height:44px; }
        .mes header .btn { min-height:44px; }
    }
</style>
