<script>
    // La hoja del plan: una sola para toda la app. Cualquier mensaje o «Mis planes» pone el plan en `chat.plan`.
    import { chat, ask } from '../../lib/chat.svelte.js';
    import { thisMonth } from '../../lib/fmt.js';
    import Hoja from './Hoja.svelte';
    import PlanVista from './PlanVista.svelte';

    const cerrar = () => { chat.plan = null; };
    // «Elegir» manda su texto como pregunta nueva y cierra la hoja para ver la respuesta
    const elegir = text => { cerrar(); ask(text, { month: thisMonth(), module: 'asistente' }); };
</script>

{#if chat.plan}
    <Hoja titulo="Plan" onclose={cerrar}>
        <PlanVista plan={chat.plan} onelegir={elegir} onrevisado={cerrar} />
    </Hoja>
{/if}
