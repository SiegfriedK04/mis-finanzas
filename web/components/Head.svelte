<script>
    // a page's title row: eyebrow (one short line of numbers), title, then its buttons
    let { title, eyebrow = '', children } = $props();
</script>

<header class="head">
    <div class="t">{#if eyebrow}<span class="eyebrow">{eyebrow}</span>{/if}<h1>{title}</h1></div>
    <span class="grow"></span>
    {#if children}<div class="acts">{@render children()}</div>{/if}
</header>

<style>
    .head { display: flex; align-items: flex-end; gap: 18px; flex-wrap: wrap; margin-bottom: 22px; }
    .t { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    h1 { font-size: clamp(28px, 3.2vw, 40px); font-weight: 400; letter-spacing: -.025em; background: var(--brand-title); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .acts { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
</style>
