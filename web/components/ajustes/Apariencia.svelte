<script module>
    import { Sun, Moon, Monitor } from '@lucide/svelte';
    import { MediaQuery } from 'svelte/reactivity';
    import { appearance, isHex } from '../../lib/appearance.svelte.js';
    import { updatePrefs } from '../../lib/profile.svelte.js';
    import { session, toast } from '../../lib/api.svelte.js';
    export const palettes = [
        { name:'Apple', primary:'#007aff', secondary:'#34c759' },
        { name:'Índigo', primary:'#5856d6', secondary:'#ff2d55' },
        { name:'Violeta', primary:'#af52de', secondary:'#ff9500' },
        { name:'Océano', primary:'#0077b6', secondary:'#00b4d8' }
    ];
    export const themes = [
        { name:'Oscuro', mode:'dark', icon:Moon, color:'purple' },
        { name:'Claro', mode:'light', icon:Sun, color:'orange' },
        { name:'Automático', mode:'auto', icon:Monitor, color:'gray' }
    ];

    // El perfil del servidor solo admite light y dark. La excepción automática
    // se guarda por perfil en este navegador y sigue activa al salir de Ajustes.
    const light = new MediaQuery('(prefers-color-scheme: light)');
    const key = $derived('casita.auto.' + session.id);
    let automatic = $state(false);
    export function themeMode() {
        return automatic ? 'auto' : appearance.mode;
    }
    const dispose = $effect.root(() => {
        $effect(() => {
            try { automatic = session.signedIn && localStorage.getItem(key) === '1'; }
            catch { automatic = false; }
        });
        $effect(() => {
            // Las preferencias vuelven a aplicar el modo al actualizar cualquier vista.
            const mode = appearance.mode;
            if (mode && automatic) document.documentElement.dataset.mode = light.current ? 'light' : 'dark';
        });
    });
    if (import.meta.hot) import.meta.hot.dispose(dispose);
</script>

<script>
    import { CircleCheck, RotateCcw } from '@lucide/svelte';

    const fields = [['primary','Principal'],['secondary','Secundario']];
    let drafts = $state({});
    function choose({primary,secondary}, mode) {
        drafts = {};
        if (mode) {
            automatic = mode === 'auto';
            try {
                if (automatic) localStorage.setItem(key,'1');
                else localStorage.removeItem(key);
            } catch { toast('El navegador no permite guardar el modo automático.',true); }
            if (automatic) return;
        }
        updatePrefs({primary,secondary,...(mode ? {mode} : {})},true);
    }
    function change(key,value) {
        drafts[key]=value;
        if (isHex(value)) choose({...appearance,[key]:value.trim().toLowerCase()});
    }
</script>

<section>
    <h3 class="eyebrow">Paleta</h3>
    <div class="options" role="group" aria-label="Paletas">
        {#each palettes as p}
            {@const selected = p.primary===appearance.primary.toLowerCase() && p.secondary===appearance.secondary.toLowerCase()}
            <button class="choice" aria-pressed={selected} onclick={()=>choose(p)} aria-label={p.name}
                    style:--first={p.primary} style:--last={p.secondary}>
                <span class="preview">
                    <b>Buenas<br/>noches</b>
                    <span class="swatches"><i></i><i></i><i></i></span>
                </span>
                <span class="label">{p.name}{#if selected}<CircleCheck size={17}/>{/if}</span>
            </button>
        {/each}
    </div>
    <div class="colors">
        {#each fields as [key,label]}
            {@const value=drafts[key] ?? appearance[key]}
            <div class="custom" class:invalid={!isHex(value)}>
                <label><input type="color" aria-label={'Color '+label.toLowerCase()} value={appearance[key]} onchange={e=>change(key,e.currentTarget.value)}/>{label}</label>
                <input type="text" aria-label={'Código hexadecimal '+label.toLowerCase()} aria-invalid={!isHex(value)}
                    maxlength="7" spellcheck="false" {value} oninput={e=>drafts[key]=e.currentTarget.value} onchange={e=>change(key,e.currentTarget.value)}/>
            </div>
        {/each}
        {#if palettes.some(p=>p.primary===appearance.primary.toLowerCase() && p.secondary===appearance.secondary.toLowerCase())}
            <small>O elige tus propios colores</small>
        {:else}
            <span class="personal"><b>Buenas noches</b><i></i></span>
        {/if}
    </div>
    {#if Object.values(drafts).some(v=>!isHex(v))}<p class="errline">Escribe # seguido de seis dígitos hexadecimales.</p>{/if}
</section>
<section>
    <h3 class="eyebrow">Tema</h3>
    <div class="options themes" role="group" aria-label="Tema visual">
        {#each themes as t}
            <button class="choice" aria-pressed={themeMode()===t.mode} onclick={()=>choose(appearance,t.mode)}>
                <span class={'sample '+t.mode}><i></i><i></i></span>
                <span class="label"><t.icon size={16}/>{t.name}</span>
            </button>
        {/each}
    </div>
</section>
<footer>
    <small>La paleta se aplica a todo tu perfil. Automático sigue el tema del sistema en este navegador.</small>
    <button class="btn ghost sm" onclick={()=>{choose(palettes[0],'light');toast('Apariencia original restaurada')}}><RotateCcw size={15}/>Restaurar</button>
</footer>

<style>
    h3 { margin-bottom:9px; letter-spacing:.06em }
    .options { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px }
    button { cursor:pointer }
    .choice { min-width:0; border:1px solid var(--line-2); border-radius:var(--radius); background:var(--surface-2); padding:14px; text-align:left; display:grid; gap:10px }
    .choice[aria-pressed=true] { border-color:var(--accent); box-shadow:inset 0 0 0 1px var(--accent) }
    .choice:hover { background:var(--surface-3) }
    .preview { border-radius:12px; background:var(--bg); padding:10px 12px 0; display:grid; gap:8px }
    .preview b { width:fit-content; line-height:1.1; font-size:18px; letter-spacing:-.02em; background:linear-gradient(110deg,color-mix(in srgb,var(--first) 52%,var(--ink)),var(--first) 52%,var(--last)); background-clip:text; color:transparent }
    .swatches,.label,.colors,.custom,label,footer { display:flex; align-items:center; gap:6px }
    .swatches i { width:20px; height:20px; border-radius:7px; background:var(--first) }
    .swatches i:first-child { flex:1; border-radius:99px; background:linear-gradient(125deg,var(--first),var(--last)) }
    .swatches i:last-child { background:var(--last) }
    .label { font-weight:650; font-size:14px }
    .label :global(.lucide-circle-check) { margin-left:auto; color:var(--accent-ink) }
    .colors,footer { flex-wrap:wrap; gap:10px 14px }
    .colors { margin-top:10px }
    .personal { display:grid; gap:4px }
    .personal b { background:var(--brand-title); background-clip:text; color:transparent; font-size:18px }
    .personal i { height:7px; border-radius:99px; background:var(--brand-grad) }
    .custom { padding:0 12px; background:var(--surface-2); border:1px solid var(--line-2); border-radius:14px; font-size:14px }
    .custom.invalid { border-color:var(--crit) }
    label { cursor:pointer; gap:9px; min-height:44px }
    .colors .custom input[type=color],.colors .custom input[type=text] { border:0; padding:0; background:none; min-height:44px; height:44px; border-radius:6px }
    .colors .custom input[type=color] { width:25px; cursor:pointer }
    input[type=color]::-webkit-color-swatch-wrapper { padding:10px 0 }
    input[type=color]::-webkit-color-swatch { border:0; border-radius:7px }
    .colors .custom input[type=text] { width:8ch; color:var(--ink-2); font-size:14px }
    .themes { grid-template-columns:repeat(3,minmax(0,1fr)); max-width:620px }
    .themes button { padding:12px; border-radius:16px; gap:8px }
    .sample { --dark:var(--surface); --light:var(--ink); display:grid; align-content:center; gap:8px; padding:10px; height:60px; border:1px solid var(--line-2); border-radius:10px; background:var(--dark) }
    :global([data-mode=light]) .sample { --dark:var(--ink); --light:var(--surface) }
    .sample.light { background:var(--light) }
    .sample.auto { background:linear-gradient(90deg,var(--dark) 50%,var(--light) 50%) }
    .sample i { height:8px; width:56%; border-radius:5px; background:color-mix(in srgb,var(--dark) 78%,var(--light)) }
    .light i { background:color-mix(in srgb,var(--dark) 17%,var(--light)) }
    .auto i { background:var(--ink-3) }
    .sample i:last-child { width:35%; background:var(--accent) }
    small { font-size:13px; color:var(--ink-3) }
    footer small { flex:1 1 220px }
    footer button { min-height:44px }
    @container (width < 600px) {
        .options:not(.themes) { grid-template-columns:repeat(2,minmax(0,1fr)) }
        .choice { padding:10px }
        .colors { gap:8px }
        .custom { flex:1 1 100%; justify-content:space-between }
        .colors .custom input[type=text] { font-size:16px }
    }
    @container (width < 435px) {
        .themes { grid-template-columns:1fr; gap:8px }
        .themes button { grid-template-columns:34% 1fr; align-items:center }
        .sample { height:42px; gap:5px }
        .sample i { height:5px }
    }
</style>
