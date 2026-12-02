<script>
    import { monthName, shiftMonth, thisMonth } from '../lib/fmt.js';
    let { value = $bindable() } = $props();
</script>

<div class="mp">
    <button class="btn ghost sm" onclick={() => { value = shiftMonth(value, -1); }} aria-label="Mes anterior">‹</button>
    <b>{monthName(value)}</b>
    <button class="btn ghost sm" onclick={() => { value = shiftMonth(value, 1); }} disabled={value >= thisMonth()} aria-label="Mes siguiente">›</button>
    {#if value !== thisMonth()}<button class="link small" onclick={() => { value = thisMonth(); }}>este mes</button>{/if}
</div>

<style>
    .mp { display: inline-flex; align-items: center; gap: 6px; }
    b { font-weight: 500; min-width: 120px; text-align: center; text-transform: capitalize; }
</style>
