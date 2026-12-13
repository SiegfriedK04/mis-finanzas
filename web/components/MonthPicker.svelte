<script>
    import { monthName, shiftMonth, thisMonth } from '../lib/fmt.js';
    let { value = $bindable() } = $props();
</script>

<div class="mp">
    <button class="btn ghost sm" onclick={() => { value = shiftMonth(value, -1); }} aria-label="Mes anterior">‹</button>
    <b>{monthName(value)}</b>
    <button class="btn ghost sm" onclick={() => { value = shiftMonth(value, 1); }} disabled={value >= thisMonth()} aria-label="Mes siguiente">›</button>
</div>

<style>
    .mp { display:grid; grid-template-columns:40px minmax(126px,1fr) 40px; align-items:center; gap:6px; width:220px; max-width:100%; }
    .mp :global(.btn) { width:40px; min-height:40px; padding:5px; }
    b { font-weight:500; min-width:0; text-align:center; text-transform:capitalize; white-space:nowrap; font-variant-numeric:tabular-nums; }
    @media(max-width:600px){
        .mp { width:100%; grid-template-columns:44px minmax(0,1fr) 44px; }
        .mp :global(.btn) { width:44px; min-height:44px; }
    }
</style>
