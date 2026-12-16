<script>
    // El plan completo para la hoja: resumen arriba y secciones plegables con tarjetas cortas.
    // Orden: presupuesto, las secciones que investigó internet, itinerario, clima, ahorro, pendientes y fuentes.
    import { money } from '../../lib/fmt.js';
    import { toast } from '../../lib/api.svelte.js';
    import { revisarPlan } from '../../lib/chat.svelte.js';
    import { ChevronDown, Route, CloudSun, PiggyBank, ListChecks, Wallet, Hotel, Plane, Utensils, MapPin, Bus, ClipboardList, Info, Smartphone, Store, ExternalLink, Check, RefreshCw, Globe } from '@lucide/svelte';

    // onelegir(text): envía el texto de «Elegir» como pregunta; onrevisado(): se pidió «Revisar con internet»
    let { plan, onelegir, onrevisado } = $props();

    const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const mes = n => MESES[Number(n) - 1] || n;
    const fechaLarga = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${Number(m[3])} de ${mes(m[2])} de ${m[1]}` : ''; };
    const ICONOS = { hospedaje: Hotel, vuelos: Plane, comida: Utensils, lugares: MapPin, transporte: Bus, requisitos: ClipboardList, avisos: Info, modelos: Smartphone, tiendas: Store };
    const seguro = url => /^https?:\/\//i.test(String(url || '')) ? url : null;
    const sitio = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const precio = it => it.precioTexto || (it.precio != null && it.precio !== '' && Number.isFinite(Number(it.precio)) ? money(Number(it.precio)) : '');

    const partes = $derived(plan?.costos?.partes ?? []);
    const total = $derived(Number(plan?.costos?.total) || 0);
    const mayor = $derived(Math.max(1, ...partes.map(p => Number(p.monto) || 0)));
    const secciones = $derived((plan?.secciones ?? []).filter(s => s?.items?.length));
    const clima = $derived(plan?.clima);
    // «si alcanza»: lo dice el plan (`alcanza`) o sale de comparar el total con el presupuesto, si viene
    const presupuesto = $derived(Number(plan?.costos?.presupuesto ?? plan?.presupuesto));
    const alcanza = $derived(typeof plan?.alcanza === 'boolean' ? plan.alcanza : Number.isFinite(presupuesto) && presupuesto > 0 && total > 0 ? total <= presupuesto : null);
    const fuentes = $derived(plan?.fuentes ?? []);

    // plegables: el presupuesto empieza abierto; lo demás, cerrado para que el plan largo no abrume
    let abiertas = $state({ presupuesto: true });
    const alternar = clave => { abiertas[clave] = !abiertas[clave]; };
    const dias = $state({});

    let revisando = $state(false);
    async function revisar() {
        if (revisando || !plan?.id) return;
        revisando = true;
        try { await revisarPlan(plan.id); onrevisado?.(); }
        catch (e) { toast(e.message || 'No se pudo revisar con internet.', true); }
        revisando = false;
    }
</script>

{#snippet cabeza(clave, titulo, cuenta, Icono)}
    <button type="button" class="cab" aria-expanded={!!abiertas[clave]} onclick={() => alternar(clave)}>
        <span class="tit"><Icono size={16} /><b>{titulo}</b>{#if cuenta != null}<small class="muted">{cuenta}</small>{/if}</span>
        <ChevronDown size={17} class={abiertas[clave] ? 'girado' : ''} />
    </button>
{/snippet}

<article class="plan-vista">
    <header class="resumen">
        <h3>{plan.titulo}</h3>
        <div class="datos">
            {#if total}<span class="dato"><small>Total</small><b>{money(total)}</b></span>{/if}
            {#if alcanza !== null}<span class="dato" class:bien={alcanza} class:mal={!alcanza}><small>Presupuesto</small><b>{alcanza ? 'Alcanza' : 'No alcanza'}</b></span>{/if}
            {#if plan.fechas}<span class="dato"><small>Fechas</small><b>{plan.fechas.mes ? mes(plan.fechas.mes) : ''}{plan.fechas.dias ? `${plan.fechas.mes ? ' · ' : ''}${plan.fechas.dias} días` : ''}</b></span>{/if}
        </div>
        {#if plan.investigado}<small class="muted">Investigado el {fechaLarga(plan.investigado) || plan.investigado}</small>{/if}
    </header>

    {#if partes.length}
        <section class="sec">
            {@render cabeza('presupuesto', 'Presupuesto', money(total), Wallet)}
            {#if abiertas.presupuesto}
                <div class="cuerpo">
                    <ul class="barras">{#each partes as p}
                        <li><div class="fila"><span>{p.nombre}{#if p.nota}<small class="muted"> · {p.nota}</small>{/if}</span><b>{money(p.monto)}</b></div>
                            <div class="pista" aria-hidden="true"><i style="width:{Math.max(3, Math.round((Number(p.monto) || 0) / mayor * 100))}%"></i></div></li>
                    {/each}</ul>
                    <div class="total"><span>Total</span><b>{money(total)}</b></div>
                </div>
            {/if}
        </section>
    {/if}

    {#each secciones as s (s.clave)}
        {@const Icono = ICONOS[s.clave] || Globe}
        <section class="sec">
            {@render cabeza(s.clave, s.titulo, s.items.length, Icono)}
            {#if abiertas[s.clave]}
                <div class="cuerpo tarjetas">
                    {#each s.items as it, i (it.nombre + i)}
                        {@const url = seguro(it.enlace)}
                        <div class="item" class:elegido={it.elegido}>
                            <div class="item-top"><b>{it.nombre}</b>{#if precio(it)}<span class="precio">{precio(it)}</span>{/if}</div>
                            {#if it.detalle}<p class="detalle">{it.detalle}</p>{/if}
                            {#if it.zona || it.horario}<p class="meta">{#if it.zona}<span><MapPin size={12} />{it.zona}</span>{/if}{#if it.horario}<span>{it.horario}</span>{/if}</p>{/if}
                            {#if url || it.elegir?.text || it.elegido}
                                <div class="acciones">
                                    {#if it.elegido}<span class="marca"><Check size={14} />Elegido</span>{/if}
                                    {#if url}<a class="btn ghost" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Abrir</a>{/if}
                                    {#if it.elegir?.text && !it.elegido}<button type="button" class="btn primary" onclick={() => onelegir?.(it.elegir.text)}>Elegir</button>{/if}
                                </div>
                            {/if}
                        </div>
                    {/each}
                </div>
            {/if}
        </section>
    {/each}

    {#if plan.itinerario?.length}
        <section class="sec">
            {@render cabeza('itinerario', 'Itinerario', `${plan.itinerario.length} ${plan.itinerario.length === 1 ? 'día' : 'días'}`, Route)}
            {#if abiertas.itinerario}
                <div class="cuerpo">
                    {#each plan.itinerario as d, i}
                        <div class="dia">
                            <button type="button" class="dia-cab" aria-expanded={!!dias[i]} onclick={() => dias[i] = !dias[i]}><span>Día {d.dia}{d.titulo ? ` · ${d.titulo}` : ''}</span><ChevronDown size={15} class={dias[i] ? 'girado' : ''} /></button>
                            {#if dias[i]}<ul class="acts">{#each d.actividades ?? [] as a}<li>{a}</li>{/each}</ul>{/if}
                        </div>
                    {/each}
                </div>
            {/if}
        </section>
    {/if}

    {#if clima}
        <section class="sec">
            {@render cabeza('clima', `Clima en ${clima.mes ? mes(clima.mes) : 'esas fechas'}`, null, CloudSun)}
            {#if abiertas.clima}<div class="cuerpo"><p class="texto">Mínima {clima.minC}° · máxima {clima.maxC}° · lluvia {clima.lluviaMm} mm</p></div>{/if}
        </section>
    {/if}

    {#if plan.ahorro}
        <section class="sec">
            {@render cabeza('ahorro', 'Ahorro sugerido', null, PiggyBank)}
            {#if abiertas.ahorro}<div class="cuerpo"><p class="texto"><b>{money(plan.ahorro.mensual)}</b> al mes{plan.ahorro.meses ? ` durante ${plan.ahorro.meses} ${plan.ahorro.meses === 1 ? 'mes' : 'meses'}` : ''}.{plan.ahorro.nota ? ` ${plan.ahorro.nota}` : ''}</p></div>{/if}
        </section>
    {/if}

    {#if plan.pendientes?.length}
        <section class="sec">
            {@render cabeza('pendientes', 'Pendientes', plan.pendientes.length, ListChecks)}
            {#if abiertas.pendientes}<div class="cuerpo"><ul class="acts plano">{#each plan.pendientes as t}<li>{t}</li>{/each}</ul></div>{/if}
        </section>
    {/if}

    {#if plan.aviso}<p class="caveat">{plan.aviso}</p>{/if}

    {#if fuentes.length || plan.fuente}
        <footer class="fuentes">
            <span class="eyebrow">Fuentes</span>
            {#if fuentes.length}
                <ul>{#each fuentes as f}
                    {@const url = seguro(f.url)}
                    <li><span>{f.dato}</span>{#if url}<a href={url} target="_blank" rel="noopener noreferrer">{sitio(url) || 'Abrir'}</a>{/if}{#if f.consultado}<small class="muted">{fechaLarga(f.consultado) || f.consultado}</small>{/if}</li>
                {/each}</ul>
            {/if}
            {#if plan.fuente}<small class="muted">Datos de {plan.fuente.conocimiento}{plan.fuente.actualizado ? ` · actualizados el ${plan.fuente.actualizado}` : ''}</small>{/if}
        </footer>
    {/if}

    {#if plan.id}
        <button type="button" class="btn revisar" disabled={revisando} onclick={revisar}><RefreshCw size={15} />{revisando ? 'Enviando…' : 'Revisar con internet'}</button>
    {/if}
</article>

<style>
    .plan-vista { display:grid; gap:10px; min-width:0; }
    .resumen { display:grid; gap:8px; padding:13px; border-radius:14px; border:1px solid color-mix(in srgb,var(--accent) 30%,var(--line)); background:color-mix(in srgb,var(--accent) 8%,transparent); }
    h3 { margin:0; font-size:17px; line-height:1.25; overflow-wrap:anywhere; }
    .datos { display:grid; grid-template-columns:repeat(auto-fit,minmax(104px,1fr)); gap:8px; }
    .dato { display:grid; gap:1px; padding:7px 10px; border-radius:11px; background:var(--surface-2); border:1px solid var(--line-2); min-width:0; }
    .dato small { font-size:11px; color:var(--ink-3); } .dato b { font-size:15px; overflow-wrap:anywhere; }
    .dato.bien b { color:var(--good-ink); } .dato.mal b { color:var(--crit-ink); }
    .sec { border-radius:14px; border:1px solid var(--line-2); background:rgb(255 255 255 / .04); overflow:hidden; }
    .cab { width:100%; min-height:48px; display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 13px; border:0; background:none; color:var(--ink); font:inherit; text-align:left; cursor:pointer; }
    .tit { display:inline-flex; align-items:center; gap:8px; min-width:0; flex-wrap:wrap; } .tit b { font-size:14.5px; } .tit small { font-size:12.5px; }
    .cab :global(.girado) { transform:rotate(180deg); } .cab :global(svg) { flex:none; }
    .cuerpo { display:grid; gap:8px; padding:2px 12px 13px; }
    .barras { list-style:none; margin:0; padding:0; display:grid; gap:9px; }
    .barras li { display:grid; gap:4px; font-size:13.5px; }
    .fila { display:flex; justify-content:space-between; gap:10px; align-items:baseline; } .fila span { min-width:0; overflow-wrap:anywhere; } .fila b { flex:none; }
    .pista { height:7px; border-radius:99px; background:rgb(255 255 255 / .09); overflow:hidden; } .pista i { display:block; height:100%; border-radius:99px; background:var(--brand-grad); }
    .total { display:flex; justify-content:space-between; padding-top:7px; border-top:1px dashed var(--line); font-size:14px; }
    .item { display:grid; gap:5px; padding:11px; border-radius:12px; background:var(--surface-2); border:1px solid var(--line); min-width:0; }
    .item.elegido { border-color:color-mix(in srgb,var(--good) 45%,var(--line)); }
    .item-top { display:flex; justify-content:space-between; align-items:baseline; gap:10px; } .item-top b { min-width:0; overflow-wrap:anywhere; font-size:14.5px; }
    .precio { flex:none; font-weight:650; color:var(--accent-ink); font-size:14px; }
    .detalle { margin:0; font-size:13px; line-height:1.45; color:var(--ink-2); overflow-wrap:anywhere; }
    .meta { margin:0; display:flex; flex-wrap:wrap; gap:4px 12px; font-size:12.5px; color:var(--ink-3); } .meta span { display:inline-flex; align-items:center; gap:4px; }
    .acciones { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:3px; }
    .acciones .btn { min-height:44px; display:inline-flex; align-items:center; justify-content:center; gap:6px; padding-inline:16px; text-decoration:none; }
    .marca { display:inline-flex; align-items:center; gap:4px; font-size:13px; color:var(--good-ink); margin-right:auto; }
    .dia { border-radius:10px; background:var(--surface-2); }
    .dia-cab { width:100%; min-height:44px; display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 11px; border:0; background:none; color:var(--ink); font:inherit; font-size:13.5px; text-align:left; cursor:pointer; }
    .dia-cab :global(.girado) { transform:rotate(180deg); }
    .acts { margin:0; padding:0 11px 10px 28px; list-style:disc; display:flex; flex-direction:column; gap:4px; font-size:13px; color:var(--ink-2); } .acts li { display:list-item; overflow-wrap:anywhere; }
    .acts.plano { padding:0 0 0 18px; }
    .texto { margin:0; font-size:13.5px; color:var(--ink-2); line-height:1.45; }
    .caveat { margin:0; color:var(--warn-ink); font-size:13px; }
    .fuentes { display:grid; gap:6px; padding:12px; border-radius:14px; border:1px dashed var(--line-2); font-size:12.5px; }
    .fuentes ul { list-style:none; margin:0; padding:0; display:grid; gap:7px; }
    .fuentes li { display:flex; flex-wrap:wrap; gap:2px 8px; align-items:baseline; color:var(--ink-2); overflow-wrap:anywhere; }
    .fuentes a { color:var(--accent-ink); text-decoration:underline; text-underline-offset:2px; }
    .revisar { min-height:48px; display:inline-flex; align-items:center; justify-content:center; gap:7px; }
    .revisar:disabled { opacity:.5; }
</style>
