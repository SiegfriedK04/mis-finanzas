<script>
    import {session,toast} from '../../lib/api.svelte.js';
    import {preferences,updatePrefs} from '../../lib/profile.svelte.js';
    let name = $state(preferences.values.callMe || session.user);
    function save() {
        if (!/^[\p{L}\p{N} .'-]+$/u.test(name.trim())) {
            toast('Escribe un nombre de hasta 32 caracteres con letras, números, espacios, puntos, guiones o apóstrofes.',true);
            return;
        }
        updatePrefs({callMe:name.trim()},true);
    }
</script>
<section class="panel">
    <label class="field">Cómo te llama el asistente<input maxlength="32" bind:value={name} onchange={save}/></label>
    <label class="row"><input type="checkbox" checked={!!preferences.values.directExpenses}
        onchange={e=>updatePrefs({directExpenses:e.currentTarget.checked},true)}/>
        <span class="grow">Guardar los gastos dictados en el chat sin preguntar</span>
    </label>
    <p class="small muted">Si lo desactivas, puedes revisar y corregir el gasto antes de guardarlo. Siri lo guarda directamente.</p>
</section>
<section class="panel">
    <header><h2>Tu conversación</h2></header>
    <p>El historial solo se muestra en tu perfil. Los gastos que guardas son compartidos.</p>
    <div class="row">
        <a class="btn" href="#asistente">Abrir el asistente</a>
        {#if session.admin}<a class="btn" href="#ajustes?grupo=ia">Nombres que nunca salen</a>{/if}
    </div>
</section>
<style>
    label.row { min-height:44px }
    p { margin:0 }
</style>
