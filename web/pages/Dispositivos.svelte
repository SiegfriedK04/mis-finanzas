<script>
    import { onDestroy } from 'svelte';
    import { session, api, post, del, toast } from '../lib/api.svelte.js';
    import Head from '../components/Head.svelte';
    import AlexaPanel from '../components/AlexaPanel.svelte';
    import { HousePlug, RefreshCw, Settings2, WifiOff, X, ShieldCheck, Cloud, ExternalLink, Power, Wifi, Thermometer, Tv, ArrowLeft, ChevronRight, Volume1, Volume2, VolumeX, Volume, Rocket, Link2, LoaderCircle, SlidersHorizontal, ArrowUp, ArrowDown, Eye, EyeOff, Image, Download, Check } from '@lucide/svelte';
    import airImage from '../assets/devices/air-conditioner.png';
    import tvImage from '../assets/devices/webos-tv.png';
    import ua8000Image from '../assets/devices/webos-tv-ua8000.png';

    let status=$state(null), devices=$state([]), busy=$state(''), loading=$state(true), configuring=$state(false);
    let alexaOpen=$state(null), query=$state(''), pending=$state(null), detailId=$state(null), apps=$state([]), launchUrl=$state('');
    let order=$state([]), hidden=$state([]), appsLoaded=$state(false), appsBusy=$state(false), wallpaper=$state('aurora'), customWallpaper=$state(''), editing=$state(false);
    const backgrounds={aurora:'linear-gradient(145deg,#0b1d36,#1b5162 55%,#30406e)',midnight:'linear-gradient(145deg,#0f172a,#24233b 65%,#492b5a)',sunset:'linear-gradient(150deg,#3c173d,#8b4250 65%,#ed986b)',forest:'linear-gradient(145deg,#102c2a,#324f3b 65%,#486f56)',custom:''};
    const brands=[[/crunchyroll/i,'#f47521','#fff','CR'],[/disney/i,'#132653','#fff','Disney+'],[/hbo|max/i,'#111827','#fff','HBO Max'],[/hdmi/i,'#334155','#fff','HDMI 2'],[/netflix/i,'#141414','#e50914','N'],[/prime/i,'#063b55','#fff','prime video'],[/stremio/i,'#5744bc','#fff','Stremio'],[/youtube/i,'#f90909','#fff','▶']];
    function brandFor(app){return brands.find(b=>b[0].test(app.name+' '+app.id))||[null,'#465265','#fff',app.name.slice(0,2).toUpperCase()]}
    function wallpaperStyle(){return wallpaper==='custom'&&customWallpaper?`linear-gradient(#07111c55,#07111c88),url("${customWallpaper}")`:backgrounds[wallpaper]||backgrounds.aurora}
    let hiddenPhotos=$state([]), gallery=$state([]),idleSeconds=$state(60),sending=$state(false),processing=$state(false);
    async function uploadWallpaper(event){
        const input=event.currentTarget,files=Array.from(input.files||[]),id=detailId;
        input.value='';
        if(files.length+gallery.length>8)return toast('Puedes guardar hasta ocho fotos.',true);
        processing=true;
        try{
            for(const file of files){
                if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20000000)throw Error();
                const bitmap=await createImageBitmap(file);
                const canvas=document.createElement('canvas'),scale=Math.min(1,1920/bitmap.width,1080/bitmap.height);
                canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
                canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
                let photo=canvas.toDataURL('image/jpeg',.87);
                for(let q=.76;q>.19&&photo.length>465000;q-=.1)photo=canvas.toDataURL('image/jpeg',q);
                if(photo.length>465000)throw Error();
                if(detailId!==id)return;
                if(!gallery.includes(photo))gallery=[...gallery,photo];
                customWallpaper=photo;wallpaper='custom';saveLauncher();
            }
        }catch{toast('Elige una foto JPG, PNG o WebP de hasta 20 MB.',true)}finally{processing=false}
    }
    function removePhoto(photo){
        const i=gallery.indexOf(photo);hiddenPhotos=hiddenPhotos.filter(x=>x!==i).map(x=>x>i?x-1:x);gallery=gallery.filter(item=>item!==photo);
        if(photo===customWallpaper){customWallpaper=gallery[0]||'';if(!customWallpaper)wallpaper='aurora'}
        saveLauncher();
    }
    async function applyBackground(){
        sending=true;
        try{
            const result=await post('/api/devices/'+encodeURIComponent(detailId)+'/gallery',{
                gallery,hiddenPhotos,idleSeconds,background:backgrounds[wallpaper]||backgrounds.aurora,wallpaper:wallpaper==='custom'?customWallpaper:''
            });
            toast(result.opened?'Fondos aplicados en la TV':'Fondos instalados. Abre Casita Hub en la TV.');
        }catch(error){toast(error.message,true)}finally{sending=false}
    }
    function exportLauncher(){const data={title:'Casita Hub',hidden:[...hidden],apps:orderedApps.map(a=>({id:a.id,name:a.name,icon:a.icon,brand:brandFor(a).slice(1)})),background:backgrounds[wallpaper]||backgrounds.aurora,wallpaper:wallpaper==='custom'?customWallpaper:''};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='casita-tv-launcher.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}

    let orderedApps=$derived([...apps].sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):Infinity)-(order.includes(b.id)?order.indexOf(b.id):Infinity)));
    let config=$state({ country:'PA', token:'' });
    const optionName=value => ({ AIR_DRY:'Secar', COOL:'Enfriar', FAN:'Ventilador', LOW:'Baja', MID:'Media', HIGH:'Alta', AUTO:'Automática' }[value] || value.replaceAll('_',' '));
    const imageFor=device => device.type==='DEVICE_AIR_CONDITIONER' ? airImage : device.model?.includes('UA8000') ? ua8000Image : tvImage;
    const isActive=device => device.online && ['Encendido','En línea','Conectado'].includes(device.state);
    const temperatureOf=device => device.readings.find(reading=>reading.label==='Temperatura')?.value;
    let visible=$derived(devices.filter(device => !query.trim() || (device.name+' '+device.type_name+' '+device.model).toLowerCase().includes(query.toLowerCase())));
    let onlineCount=$derived(devices.filter(device=>device.online).length), localCount=$derived(devices.filter(device=>device.source==='local').length);
    let detail=$derived(devices.find(device=>device.id===detailId) || null);

    let waking=$state(null), wakeTimer, generation=0;
    function stopWake(){
        generation++;
        clearTimeout(wakeTimer);
        waking=null;
    }
    onDestroy(stopWake);
    function confirmedOnline(id){
        stopWake();
        if(detailId===id && !appsBusy)loadApps(false,true,id);
    }
    function monitorWake(id){
        stopWake();
        waking=id;
        const run=generation,end=Date.now()+60000;
        async function poll(){
            if(run!==generation)return;
            if(!busy){
                const live=await api('/api/devices/'+encodeURIComponent(id)+'/power').catch(()=>null);
                if(run!==generation)return;
                if(live?.online && !busy){
                    devices=devices.map(d=>d.id===id?{...d,...live}:d);
                    confirmedOnline(id);
                    return;
                }
            }
            if(Date.now()>=end){
                stopWake();
                toast('No se pudo confirmar el encendido. Vuelve a actualizar la TV.',true);
                if(!busy)await refresh();
                return;
            }
            wakeTimer=setTimeout(poll,2000);
        }
        wakeTimer=setTimeout(poll,1500);
    }
    async function load(){loading=true;try{
        await refresh();
        const target=new URLSearchParams(location.hash.split('?')[1]).get('equipo');
        const device=devices.find(d=>d.id===target);
        if(device)openDevice(device);
    }finally{loading=false}}
    async function refresh(){
        busy='refresh';
        try{
            const result=await api('/api/devices/overview');
            const count=result.devices.filter(d=>d.source!=='local').length;
            status={ok:result.cloudAvailable,connected:result.connected,country:result.country,
                detail:result.cloudAvailable?count+' en LG ThinQ':'LG ThinQ no responde. Se muestra la red local.'};
            if(status.connected)config.country=status.country||'PA';
            const previous=detail;
            devices=result.devices;
            if(waking && devices.some(d=>d.id===waking && d.online))confirmedOnline(waking);
            else if(previous?.source==='local' && !previous.online && detail?.online)loadApps(false,true,detail.id);
        }catch(error){toast(error.message,true)}
        finally{busy=''}
    }
    async function connect(e){ e.preventDefault();busy='connect'; try{const result=await post('/api/devices/connect',config);config.token='';configuring=false;toast('LG ThinQ conectado: '+result.device_count+' dispositivos de la cuenta');await load()}catch(error){toast(error.message,true)} busy=''; }
    async function disconnect(){ try{await del('/api/devices');stopWake();status={ok:false,connected:false,detail:'LG ThinQ no está configurado'};devices=[];configuring=false;detailId=null;toast('LG ThinQ desconectado')}catch(error){toast(error.message,true)} }
    function openDevice(device){
        detailId=device.id;apps=[];launchUrl='';appsLoaded=false;editing=false;gallery=[];hiddenPhotos=[];idleSeconds=60;wallpaper='aurora';customWallpaper='';
        try { const saved=JSON.parse(localStorage.getItem('casita.webos.launcher.'+device.id)||'{}');order=saved.order||[];hidden=saved.hidden||[];wallpaper=saved.wallpaper||'aurora';customWallpaper=saved.customWallpaper||'';gallery=saved.gallery||[];hiddenPhotos=saved.hiddenPhotos||[];customWallpaper=gallery[saved.photoIndex]||customWallpaper;idleSeconds=saved.idleSeconds??60;apps=saved.apps||[];appsLoaded=!!apps.length; } catch { order=[];hidden=[]; }
        if(device.source==='local'&&device.online)loadApps(false,true,device.id);
    }
    function saveLauncher(){try{localStorage.setItem('casita.webos.launcher.'+detailId,JSON.stringify({order,hidden,wallpaper,customWallpaper:gallery.includes(customWallpaper)?'':customWallpaper,photoIndex:gallery.indexOf(customWallpaper),gallery,hiddenPhotos,idleSeconds,apps}))}catch{toast('No se pudo guardar la personalización. Prueba una imagen más pequeña.',true)}}
    function moveApp(id,offset){const ids=orderedApps.map(app=>app.id);const from=ids.indexOf(id),to=from+offset;if(to<0||to>=ids.length)return;[ids[from],ids[to]]=[ids[to],ids[from]];order=ids;saveLauncher()}
    function toggleHidden(id){hidden=hidden.includes(id)?hidden.filter(value=>value!==id):[...hidden,id];saveLauncher()}
    function resetLauncher(){order=[];hidden=[];saveLauncher()}

    function prepare(device,action){pending={device,action:{...action}}}
    async function sendAction(device,action,value=action.value,message='Acción enviada'){
        busy='action:'+action.id;
        try{
            await post('/api/devices/action',{entity_id:device.id,action:action.id,value,confirmed:true});
            toast(message);
            if(device.source!=='local')await refresh();
            else if(action.id==='power_off'){
                stopWake();
                devices=devices.map(d=>d.id===device.id?{...d,online:false,state:'Apagado',readings:[]}:d);
            }else if(action.id==='power_on')monitorWake(device.id);
        }catch(error){toast(error.message,true)}
        finally{busy=''}
    }
    async function confirmAction(){const current=pending;pending=null;await sendAction(current.device,current.action,current.action.value,`Acción enviada a ${current.device.name}`)}
    async function loadApps(force=false,quiet=false,id=detail?.id){if(!id||appsBusy)return;appsBusy=true;try{const path=`/api/devices/${encodeURIComponent(id)}/apps`;const result=force?await post(path,{}):await api(path);if(detailId===id){apps=result;appsLoaded=true;saveLauncher();}if(!quiet)toast('Control webOS autorizado')}catch(error){if(!quiet)toast(error.message,true)}appsBusy=false}
    async function toggleAutoLaunch(device){try{const result=await post(`/api/devices/${encodeURIComponent(device.id)}/autostart`,{enabled:!device.auto_launch});devices=devices.map(d=>d.id===device.id?{...d,auto_launch:result.enabled}:d);toast(result.enabled?'Inicio automático activado':'Inicio automático desactivado')}catch(error){toast(error.message,true)}}
    async function launchApp(id){if(id)await sendAction(detail,{id:'launch'},id,'Aplicación abierta en la TV')}
    async function openUrl(){if(launchUrl.trim())await sendAction(detail,{id:'open_url'},launchUrl.trim(),'Enlace enviado a la TV')}
    load();
</script>

<Head title={detail ? detail.name : 'Hogar y dispositivos'} eyebrow={detail ? 'CONTROL DEL DISPOSITIVO' : 'LG THINQ · RED LOCAL'}>
    {#if detail}<button class="btn ghost polished" onclick={()=>detailId=null}><ArrowLeft size={16}/>Volver a equipos</button><button class="btn ghost polished" onclick={refresh} disabled={!!busy}><RefreshCw size={15}/>Actualizar</button>{:else if status?.connected}<button class="btn ghost polished" onclick={refresh} disabled={busy==='refresh'}><RefreshCw size={15} class={busy==='refresh'?'spin':''}/>{busy==='refresh'?'Buscando…':'Actualizar'}</button>{/if}
    {#if !detail && session.integrations}<button class="btn {status?.connected?'ghost':'primary'} polished" onclick={()=>configuring=true}><Settings2 size={16}/>{status?.connected?'Configurar':'Conectar LG'}</button>{/if}
</Head>

{#if alexaOpen}
{:else if loading}
    <section class="panel loading-card"><LoaderCircle size={27} class="spin"/><div><h2>Consultando tus dispositivos</h2><p class="muted">Sincronizando LG ThinQ y la red local…</p></div></section>
{:else if !status}
    <section class="panel"><h2>No se pudo consultar el hogar</h2><button class="btn ghost" onclick={load}>Reintentar</button></section>
{:else if !status.connected && !session.integrations}
    <section class="panel">LG ThinQ aún no está configurado.</section>
{:else if !status.connected}
    <section class="panel setup"><span class="hero"><Cloud size={31}/></span><h2>Conecta directamente tu cuenta LG ThinQ</h2><p class="muted">Los electrodomésticos se consultan con la API oficial y los televisores webOS se descubren dentro de tu propia red.</p><div class="steps"><div><b>1</b><span>Genera un token personal en el portal oficial de LG.</span></div><div><b>2</b><span>Pégalo aquí y selecciona el país de tu cuenta.</span></div><div><b>3</b><span>Casita Hub combina ThinQ con la búsqueda local de televisores.</span></div></div><div class="row"><button class="btn primary polished" onclick={()=>configuring=true}><HousePlug size={16}/>Conectar LG ThinQ</button><a class="btn ghost polished" href="https://connect-pat.lgthinq.com" target="_blank" rel="noreferrer">Portal de tokens <ExternalLink size={14}/></a></div></section>
{:else if detail}
    <section class="detail-shell" class:active={isActive(detail)}>
        <div class="detail-hero"><span class="source">{detail.source==='local'?'Red local':'LG ThinQ'}</span><div class="orb"></div><img src={imageFor(detail)} alt={detail.type_name}/></div>
        <div class="detail-main">
            <div class="detail-heading"><div><span class="kind">{detail.type_name}</span><h2>{detail.name}</h2><p>{detail.model||'Modelo no informado'}</p></div><span class="status"><i></i>{waking===detail.id?'Encendiendo…':detail.state}</span></div>
            {#if detail.readings.length && waking!==detail.id}<div class="readings">{#each detail.readings.slice(0,10) as reading}<div><span>{reading.label}</span><b>{reading.value}</b></div>{/each}</div>{/if}
            {#if detail.type==='DEVICE_TV'}
                <div class="remote-section"><div class="section-title"><span class="section-icon"><Tv size={18}/></span><div><h3>Control remoto</h3><p>Volumen en pasos de 5 y encendido por red local.</p></div></div><div class="remote-grid"><button class="control-btn" onclick={()=>sendAction(detail,{id:'volume_down'},null,'Volumen reducido')} disabled={!!busy||!detail.online}><Volume1 size={21}/><span>−5</span></button><button class="control-btn primary-control" onclick={()=>sendAction(detail,{id:'volume_up'},null,'Volumen aumentado')} disabled={!!busy||!detail.online}><Volume2 size={21}/><span>+5</span></button><button class="control-btn" onclick={()=>sendAction(detail,{id:'mute'},true,'TV silenciada')} disabled={!!busy||!detail.online}><VolumeX size={21}/><span>Silenciar</span></button><button class="control-btn" onclick={()=>sendAction(detail,{id:'mute'},false,'Sonido activado')} disabled={!!busy||!detail.online}><Volume size={21}/><span>Activar sonido</span></button><button class="control-btn" onclick={()=>sendAction(detail,{id:'power_on'},null,'Señal de encendido enviada')} disabled={!!busy||!detail.wake_available||detail.online||waking===detail.id}><Power size={21}/><span>Encender</span></button><button class="control-btn danger-control" onclick={()=>prepare(detail,{id:'power_off',control:'button',label:'Apagar televisor'})} disabled={!!busy||!detail.online}><Power size={21}/><span>Apagar</span></button></div>{#if waking===detail.id}<p class="muted small" role="status">Señal enviada. Esperando la confirmación de webOS…</p>{:else if !detail.online}<p class="muted small">Para encender por red, activa «Encender mediante Wi-Fi» en los ajustes de conexiones de la TV. Si no se detectó su MAC, enciéndela una vez y actualiza.</p>{/if}</div>
                <div class="launcher">
                    <div class="section-title"><span class="section-icon purple"><Rocket size={18}/></span><div><h3>Lanzador de aplicaciones</h3><p>Ordena y oculta accesos de Casita Hub sin modificar ni eliminar aplicaciones de la TV.</p></div></div>
                    <div class="launcher-toolbar"><button class="btn primary polished" onclick={()=>loadApps()} disabled={appsBusy||!!busy||!detail.online}>{#if appsBusy}<LoaderCircle size={16} class="spin"/>Esperando autorización…{:else}<RefreshCw size={16}/>{appsLoaded?'Actualizar apps':'Emparejar y cargar apps'}{/if}</button>{#if session.integrations}<button class="btn ghost polished" onclick={()=>loadApps(true)} disabled={appsBusy||!!busy||!detail.online}>Volver a emparejar</button>{/if}</div>
                    {#if session.integrations}<div class="auto-launch-card"><div><b>Launcher al encender</b><p class="muted small">Casita Hub lo abrirá una sola vez al detectar que la TV se encendió. La PC debe permanecer encendida.</p></div><button class="btn {detail.auto_launch?'primary':'ghost'}" role="switch" aria-checked={!!detail.auto_launch} aria-label="Inicio automático en la TV" onclick={()=>toggleAutoLaunch(detail)}>{detail.auto_launch?'Activado':'Desactivado'}</button></div>{/if}
                    <button class="btn ghost" disabled={!detail.online||!!busy} onclick={()=>launchApp('com.casita.hub.launcher')}><Rocket size={16}/>Abrir launcher en la TV</button>
                    {#if appsLoaded}
                        <div class="wallpaper-preview" style:background-image={wallpaperStyle()}>
                            <div class="launcher-heading"><div><span>CASITA HUB</span><h3>Mis aplicaciones</h3></div><button class="tv-edit" onclick={()=>editing=!editing}><Settings2 size={18}/>{editing?'Listo':'Personalizar'}</button></div>
                            <div class="app-grid">
                                {#each orderedApps.filter(a=>!hidden.includes(a.id)) as app (app.id)}
                                    {@const brand=brandFor(app)}
                                    <button class="app-tile" disabled={!!busy||!detail.online} onclick={()=>launchApp(app.id)} title={app.name}><span class="app-logo" style:background-color={brand[1]} style:color={brand[2]}>{#if app.icon?.startsWith('data:image/')}<img src={app.icon} alt=""/>{:else}{brand[3]}{/if}</span><span>{app.name}</span></button>
                                {/each}
                            </div>
                            {#if !orderedApps.some(a=>!hidden.includes(a.id))}<p>Elige las aplicaciones que quieres mostrar en Personalizar.</p>{/if}
                        </div>
                        {#if editing}
                            <div class="launcher-toolbar"><label>Fondo <select value={wallpaper} onchange={e=>{wallpaper=e.currentTarget.value;saveLauncher()}}><option value="aurora">Aurora</option><option value="midnight">Medianoche</option><option value="sunset">Atardecer</option><option value="forest">Bosque</option>{#if customWallpaper}<option value="custom">Personalizado</option>{/if}</select></label><label class="btn ghost"><Image size={16}/>Añadir fotos<input multiple disabled={processing||sending} class="wallpaper-input" type="file" accept="image/jpeg,image/png,image/webp" onchange={uploadWallpaper}/></label></div>
                            <div class="photo-strip">
                                {#each gallery as photo,i}
                                    <div><button class:chosen={wallpaper==='custom'&&customWallpaper===photo} onclick={()=>{customWallpaper=photo;wallpaper='custom';saveLauncher()}}><img src={photo} alt={'Usar fondo '+(i+1)}/></button>
                                    <button class="photo-toggle" aria-label={(hiddenPhotos.includes(i)?'Mostrar':'Ocultar')+' foto '+(i+1)} onclick={()=>{hiddenPhotos=hiddenPhotos.includes(i)?hiddenPhotos.filter(x=>x!==i):[...hiddenPhotos,i];saveLauncher()}}>{#if hiddenPhotos.includes(i)}<EyeOff size={15}/>{:else}<Eye size={15}/>{/if}</button><button class="photo-remove" aria-label={'Quitar fondo '+(i+1)} onclick={()=>removePhoto(photo)}><X size={15}/></button></div>
                                {/each}
                            </div>
                            <label class="idle-setting">Mostrar fondos tras
                                <select value={idleSeconds} onchange={e=>{idleSeconds=Number(e.currentTarget.value);saveLauncher()}}>
                                    <option value="0">Nunca</option><option value="30">30 segundos</option><option value="60">1 minuto</option><option value="120">2 minutos</option><option value="300">5 minutos</option>
                                </select>
                            </label>
                            <small class="muted">Con el launcher abierto, las fotos cambian cada 30 segundos. Sin fotos se alternan los cuatro fondos de color. Pulsa una tecla para volver.</small>
                            <button class="btn primary" disabled={sending||processing||!detail.online} onclick={applyBackground}>{sending?'Actualizando launcher…':processing?'Preparando fotos…':'Aplicar fondos y abrir en TV'}</button>
                            <small class="muted">Esto actualiza la aplicación de la TV mediante Developer Mode y la abre en pantalla.</small>
                            <div class="launcher-toolbar"><button class="btn ghost" onclick={resetLauncher}>Restablecer aplicaciones</button><button class="btn ghost" onclick={exportLauncher} disabled={!apps.length}><Download size={16}/>Exportar para TV</button></div>
                            {#each orderedApps as app,index (app.id)}
                                <div class="app-shortcut" class:app-hidden={hidden.includes(app.id)}>
                                    <span class="app-launch"><span class="mini-logo" style:background-color={brandFor(app)[1]} style:color={brandFor(app)[2]}>{#if app.icon?.startsWith('data:image/')}<img src={app.icon} alt=""/>{:else}{brandFor(app)[3]}{/if}</span><span>{app.name}</span></span>
                                    <button class="btn ghost" aria-label={'Subir '+app.name} disabled={index===0||!!busy} onclick={()=>moveApp(app.id,-1)}><ArrowUp size={16}/></button>
                                    <button class="btn ghost" aria-label={'Bajar '+app.name} disabled={index===orderedApps.length-1||!!busy} onclick={()=>moveApp(app.id,1)}><ArrowDown size={16}/></button>
                                    <button class="btn ghost" aria-label={(hidden.includes(app.id)?'Mostrar ':'Ocultar ')+app.name} onclick={()=>toggleHidden(app.id)}>{#if hidden.includes(app.id)}<EyeOff size={16}/>{:else}<Check size={16}/>{/if}</button>
                                </div>
                            {/each}
                        {/if}
                    {/if}
                    <div class="launch-row"><div class="url-field"><Link2 size={16}/><input type="url" bind:value={launchUrl} placeholder="https://www.youtube.com/…"/></div><button class="btn ghost polished" onclick={openUrl} disabled={!launchUrl.trim()||!!busy||!detail.online}>Enviar enlace</button></div>
                </div>
            {:else if detail.actions.length}
                <div class="appliance-controls"><div class="section-title"><span class="section-icon"><SlidersHorizontal size={18}/></span><div><h3>Controles</h3><p>Ajusta el dispositivo mediante LG ThinQ.</p></div></div><div class="controls">{#each detail.actions as action}{#if action.control==='button'}<button class="control-btn" onclick={()=>prepare(detail,action)}><Power size={19}/><span>{action.label}</span></button>{:else}<label><span>{action.label}</span><div class="launch-row">{#if action.control==='number'}<input type="number" min={action.min} max={action.max} step={action.step} bind:value={action.value}/>{:else}<select bind:value={action.value}>{#each action.options as option}<option value={option}>{optionName(option)}</option>{/each}</select>{/if}<button class="btn primary polished" onclick={()=>prepare(detail,action)}>Aplicar</button></div></label>{/if}{/each}</div></div>
            {/if}
            {#if detail.detail}<p class="error small">{detail.detail}</p>{/if}
        </div>
    </section>
{:else}
    <section class="overview panel" class:offline={!status.ok}><div class="overview-icon"><HousePlug size={25}/></div><div class="grow"><span class="eyebrow">ECOSISTEMA DEL HOGAR</span><h2>{status.ok?'Dispositivos conectados':'Red local'}</h2><p class="muted small">{status.detail} · Cuenta {status.country}</p></div><div class="metrics"><div><b>{devices.length}</b><span>Equipos</span></div><div><b>{onlineCount}</b><span>En línea</span></div><div><b>{localCount}</b><span>TV locales</span></div></div></section>
    {#if status.connected}<div class="toolbar"><div class="search"><HousePlug size={16}/><input bind:value={query} placeholder="Buscar por nombre o modelo…"/></div><span class="muted small"><Wifi size={14}/>{busy==='refresh'?'Explorando la red…':status.ok?'ThinQ y webOS actualizados':'Solo red local'}</span></div>{#if !visible.length}<section class="panel empty-state"><WifiOff size={27}/><h2>No se encontraron dispositivos</h2><p class="muted">Enciende la TV, comprueba que esté en la misma red y vuelve a actualizar.</p></section>{/if}<div class="devices">{#each visible as device (device.id)}<article class="device-card" class:active={isActive(device)} class:offline={!device.online}><button class="device-summary" onclick={()=>openDevice(device)}><div class="visual"><div class="orb"></div><img src={imageFor(device)} alt={device.type_name}/><span class="source">{device.source==='local'?'Red local':'LG ThinQ'}</span></div><div class="identity"><div class="title-row"><div><span class="kind">{device.type_name}</span><h2>{device.name}</h2></div><span class="status"><i></i>{waking===device.id?'Encendiendo…':device.state}</span></div><div class="quick"><span>{device.model||'Modelo no informado'}</span>{#if temperatureOf(device)}<span><Thermometer size={13}/>{temperatureOf(device)}</span>{/if}</div><div class="open-label"><SlidersHorizontal size={14}/>Abrir detalles y controles<ChevronRight size={16}/></div></div></button></article>{/each}</div>{/if}
{/if}

<!-- las Echo van después de los aparatos LG; al abrir una, su control ocupa la página -->
{#if !detail}<AlexaPanel bind:open={alexaOpen} />{/if}

{#if configuring}<dialog open><form class="modal" onsubmit={connect}><header class="row"><h2 class="grow">Conectar LG ThinQ</h2><button type="button" class="close" onclick={()=>configuring=false} aria-label="Cerrar"><X size={18}/></button></header><label class="field">País de la cuenta<select bind:value={config.country} required><option value="PA">Panamá</option><option value="US">Estados Unidos</option><option value="MX">México</option><option value="CO">Colombia</option><option value="CR">Costa Rica</option><option value="ES">España</option></select><small class="muted">Debe coincidir con el país donde registraste tu cuenta LG.</small></label><label class="field">Token personal<input bind:value={config.token} type="password" autocomplete="off" placeholder={status?.connected?'Déjalo vacío para conservar el actual':'thinqpat_…'} required={!status?.connected}/><small class="muted">Se cifra antes de guardarlo y nunca vuelve al navegador ni se incluye en GitHub.</small></label><div class="notice-box"><ShieldCheck size={17}/><span>La búsqueda y el control del televisor ocurren solamente en tu red local.</span></div><footer class="row"><button type="button" class="btn danger ghost" onclick={disconnect} disabled={!status?.connected}>Desconectar</button><span class="grow"></span><button type="button" class="btn ghost" onclick={()=>configuring=false}>Cancelar</button><button class="btn primary" disabled={busy==='connect'}>{busy==='connect'?'Comprobando…':'Conectar'}</button></footer></form></dialog>{/if}
{#if pending}<dialog open><div class="modal"><header class="row"><h2 class="grow">Confirmar acción</h2><button class="close" onclick={()=>pending=null} aria-label="Cerrar"><X size={18}/></button></header><p>Se enviará <b>{pending.action.label}</b>{pending.action.control!=='button'?' ('+pending.action.value+')':''} a <b>{pending.device.name}</b>.</p><p class="muted small">La acción se ejecutará inmediatamente.</p><footer class="row"><span class="grow"></span><button class="btn ghost" onclick={()=>pending=null}>Cancelar</button><button class="btn primary" onclick={confirmAction}>Confirmar</button></footer></div></dialog>{/if}

<style>
    .setup{max-width:760px;align-items:flex-start;padding:28px}.setup h2,.setup p{margin:0}.hero,.section-icon{width:56px;height:56px;border-radius:18px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent-ink)}.steps{width:100%;display:grid;gap:9px;margin:8px 0}.steps div{display:flex;align-items:center;gap:10px;padding:11px 13px;border-radius:12px;background:var(--surface-2)}.steps b{width:25px;height:25px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent-ink)}
    .loading-card{max-width:680px;min-height:160px;flex-direction:row;align-items:center}.loading-card h2,.loading-card p{margin:2px 0}:global(.spin){animation:spin .9s linear infinite}.polished{border-radius:13px!important;min-height:40px;padding:0 15px!important;box-shadow:0 7px 18px rgba(15,23,42,.07)}
    .overview{position:relative;overflow:hidden;flex-direction:row;align-items:center;margin-bottom:18px;padding:21px 24px;background:linear-gradient(120deg,color-mix(in srgb,var(--accent) 10%,var(--surface)),var(--surface) 58%,color-mix(in srgb,#38bdf8 7%,var(--surface)))}.overview-icon{width:50px;height:50px;border-radius:16px;display:grid;place-items:center;color:white;background:linear-gradient(145deg,var(--accent),#38bdf8)}.overview h2{margin:2px 0;font-size:22px}.overview p{margin:0}.eyebrow,.kind{font-size:10px;letter-spacing:.12em;color:var(--accent-ink);font-weight:750;text-transform:uppercase}.metrics{display:flex;gap:8px;z-index:1}.metrics div{min-width:76px;padding:9px 12px;border:1px solid var(--line);border-radius:13px;background:color-mix(in srgb,var(--surface) 80%,transparent)}.metrics b,.metrics span{display:block}.metrics b{font-size:18px}.metrics span{font-size:10px;color:var(--ink-3)}
    .toolbar{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap}.toolbar>.small{display:flex;align-items:center;gap:6px}.search{position:relative;min-width:260px;flex:1;max-width:460px}.search :global(svg){position:absolute;left:12px;top:12px;color:var(--ink-3)}.search input{padding-left:36px!important}.devices{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,350px),1fr));gap:18px;align-items:start}.device-card{overflow:hidden;border:1px solid var(--line);border-radius:23px;background:var(--surface);box-shadow:0 12px 35px rgba(15,23,42,.06);transition:.22s}.device-card:hover{transform:translateY(-3px);box-shadow:0 20px 46px rgba(15,23,42,.11)}.device-card.active{border-color:color-mix(in srgb,#1687ff 60%,var(--line));box-shadow:0 0 0 1px color-mix(in srgb,#1687ff 25%,transparent),0 13px 42px color-mix(in srgb,#1687ff 22%,transparent)}.device-card.offline{filter:saturate(.68);opacity:.82}.device-summary{width:100%;padding:0;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer}
    .visual,.detail-hero{position:relative;display:grid;place-items:center;overflow:hidden;background:linear-gradient(145deg,color-mix(in srgb,var(--accent) 9%,var(--surface-2)),color-mix(in srgb,#60a5fa 14%,var(--surface-2)))}.visual{height:190px}.visual img,.detail-hero img{position:relative;z-index:2;width:88%;height:84%;object-fit:contain;filter:drop-shadow(0 16px 18px rgba(15,23,42,.22))}.orb{position:absolute;width:210px;height:190px;border-radius:50%;background:color-mix(in srgb,#36b7ff 21%,transparent);filter:blur(24px)}.active .orb{width:280px;background:color-mix(in srgb,#149dff 38%,transparent);box-shadow:0 0 70px rgba(30,144,255,.42)}.source{position:absolute;z-index:3;left:14px;top:14px;padding:6px 10px;border-radius:999px;background:color-mix(in srgb,var(--surface) 84%,transparent);backdrop-filter:blur(10px);font-size:10px;font-weight:700;color:var(--ink-2)}
    .identity{padding:17px 18px 14px}.title-row,.detail-heading{display:flex;gap:12px;justify-content:space-between;align-items:flex-start}.title-row h2{font-size:18px;margin:3px 0 0}.status{display:flex;align-items:center;gap:6px;font-size:11px;padding:6px 9px;border-radius:999px;background:var(--surface-3);white-space:nowrap}.status i{width:7px;height:7px;border-radius:50%;background:var(--ink-3)}.active .status{color:#006dca;background:rgba(20,145,255,.12)}.active .status i{background:#168cff;box-shadow:0 0 0 4px rgba(22,140,255,.14),0 0 12px #168cff}.quick{display:flex;gap:9px;flex-wrap:wrap;margin:12px 0;color:var(--ink-3);font-size:11px}.quick span{display:flex;align-items:center;gap:4px}.open-label{display:flex;align-items:center;gap:7px;padding-top:12px;border-top:1px solid var(--line);font-size:12px;color:var(--accent-ink);font-weight:650}.open-label :global(svg:last-child){margin-left:auto}
    .detail-shell{display:grid;grid-template-columns:minmax(300px,.88fr) minmax(420px,1.3fr);border:1px solid var(--line);border-radius:28px;overflow:hidden;background:var(--surface);box-shadow:0 22px 60px rgba(15,23,42,.09)}.detail-shell.active{border-color:color-mix(in srgb,#1687ff 45%,var(--line));box-shadow:0 20px 65px color-mix(in srgb,#1687ff 16%,transparent)}.detail-hero{min-height:560px}.detail-hero img{width:92%;height:65%}.detail-main{padding:30px;display:flex;flex-direction:column;gap:22px}.detail-heading h2{font-size:30px;margin:5px 0}.detail-heading p{margin:0;color:var(--ink-3)}.readings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.readings div{padding:13px;border:1px solid var(--line);border-radius:14px;background:var(--surface-2)}.readings span,.readings b{display:block}.readings span{font-size:10px;color:var(--ink-3)}.readings b{font-size:14px;margin-top:4px}
    .remote-section,.launcher,.appliance-controls{padding-top:20px;border-top:1px solid var(--line)}.section-title{display:flex;align-items:center;gap:12px;margin-bottom:14px}.section-title .section-icon{width:40px;height:40px;border-radius:13px}.section-icon.purple{background:color-mix(in srgb,#8b5cf6 14%,var(--surface));color:#7c3aed}.section-title h3,.section-title p{margin:0}.section-title h3{font-size:17px}.section-title p{font-size:12px;color:var(--ink-3);margin-top:3px} .remote-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}.control-btn{min-height:76px;padding:10px 8px;border:1px solid var(--line);border-radius:17px;background:linear-gradient(180deg,var(--surface),var(--surface-2));color:var(--ink-2);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;cursor:pointer;font-weight:650;transition:.18s}.control-btn:hover{border-color:color-mix(in srgb,var(--accent) 45%,var(--line));color:var(--accent-ink);transform:translateY(-2px);box-shadow:0 10px 22px rgba(15,23,42,.09)}.control-btn.primary-control{background:linear-gradient(145deg,var(--accent),color-mix(in srgb,var(--accent) 70%,#38bdf8));color:white;border-color:transparent}.control-btn.danger-control{color:var(--crit-ink)}.control-btn:disabled{opacity:.5;cursor:wait;transform:none}.launcher{display:grid;gap:11px}.launch-row{display:flex;gap:9px;align-items:center}.launch-row select,.launch-row input{min-width:0;flex:1}.url-field{position:relative;display:flex;align-items:center;flex:1}.url-field :global(svg){position:absolute;left:12px;color:var(--ink-3)}.url-field input{padding-left:38px!important}.controls{display:grid;gap:13px}.controls label>span{display:block;font-size:12px;color:var(--ink-3);margin-bottom:5px}
    .modal{display:flex;flex-direction:column;gap:14px}.close{width:32px;height:32px;border:0;border-radius:9px;background:transparent;color:var(--ink-3);display:grid;place-items:center;cursor:pointer}.close:hover{background:var(--surface-3);color:var(--ink)}.notice-box{display:flex;gap:8px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--good) 9%,var(--surface-2));color:var(--good-ink);font-size:13px}.empty-state{max-width:580px;align-items:flex-start}.empty-state h2,.empty-state p{margin:0}dialog[open]{position:fixed;inset:0;margin:auto;z-index:40;box-shadow:0 0 0 100vmax rgba(0,0,0,.52);max-height:92vh;overflow:auto}@keyframes spin{to{transform:rotate(360deg)}}
    @media(max-width:900px){.detail-shell{grid-template-columns:1fr}.detail-hero{min-height:300px}.remote-grid{grid-template-columns:repeat(3,1fr)}}@media(max-width:760px){.overview{align-items:flex-start;flex-wrap:wrap}.metrics{width:100%}.metrics div{flex:1}.toolbar{align-items:stretch}.search{max-width:none}.readings{grid-template-columns:1fr}.detail-main{padding:20px}.launch-row{align-items:stretch;flex-direction:column}.remote-grid{grid-template-columns:repeat(2,1fr)}}
    .launcher-toolbar{display:flex;flex-wrap:wrap;gap:8px}.app-shortcut{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:4px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:5px}.app-shortcut .btn{padding:7px;min-width:34px}.app-launch{display:flex;gap:8px;align-items:center;text-align:left;min-width:0;color:var(--ink);border:0;background:transparent;padding:9px;cursor:pointer;font-weight:600}.app-launch span{overflow-wrap:anywhere}.app-launch :global(svg){flex-shrink:0}.app-hidden{opacity:.65}
    .wallpaper-preview{background-size:cover;background-position:center;border-radius:20px;padding:20px;color:white;min-height:200px}.launcher-heading{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:22px}.launcher-heading span{font-size:10px;letter-spacing:.14em;opacity:.8}.launcher-heading h3{font-size:20px;margin:4px 0}.tv-edit{display:flex;gap:6px;align-items:center;border:1px solid #ffffff49;border-radius:12px;padding:8px;color:white;background:#ffffff20;cursor:pointer}.app-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:13px}.app-tile{display:flex;flex-direction:column;align-items:center;gap:6px;color:white;background:none;border:0;min-width:0;font-weight:600;font-size:11px;cursor:pointer;text-align:center}.app-logo{display:grid;place-items:center;width:100%;aspect-ratio:1.3;border-radius:13px;font-weight:800;font-size:clamp(12px,2vw,20px);text-align:center;box-shadow:0 5px 12px #0004;overflow:hidden;padding:3px;line-height:1.1}.app-logo img,.mini-logo img{width:100%;height:100%;object-fit:contain;display:block;min-height:0}.app-logo:has(img),.mini-logo:has(img){background-color:#152133!important}.app-tile:focus-visible .app-logo,.app-tile:hover .app-logo{outline:2px solid white;outline-offset:3px}.app-tile:disabled{opacity:.55;cursor:default}.mini-logo{display:grid;place-items:center;flex:none;width:44px;height:32px;border-radius:7px;font-weight:700;font-size:8px;line-height:1.05;text-align:center}.wallpaper-input{position:absolute;width:1px;height:1px;opacity:0}.launcher-toolbar label{display:flex;gap:7px;align-items:center;flex-wrap:wrap}@media(max-width:460px){.wallpaper-preview{padding:15px}.app-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}}
 .auto-launch-card{display:flex;align-items:center;gap:10px;justify-content:space-between;border:1px solid var(--line);border-radius:14px;padding:12px}.auto-launch-card p{margin:4px 0 0}.auto-launch-card .btn{flex-shrink:0}

    .photo-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
    .photo-strip div{position:relative}.photo-strip button{display:block;border:none;padding:0;background:none;cursor:pointer;border-radius:10px;width:100%}
    .photo-strip img{width:100%;aspect-ratio:16/10;object-fit:cover;display:block;border-radius:10px}
    .photo-strip button.chosen{outline:3px solid var(--accent)}
    .photo-strip button+button{position:absolute;right:2px;top:2px;display:grid;place-items:center;width:26px;height:26px;background:#000a;color:white;border-radius:50%}
    .idle-setting{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
    .app-logo:has(img){aspect-ratio:1;padding:0;width:min(100%,78px);overflow:hidden}
    .app-logo img,.mini-logo img{object-fit:cover}.mini-logo:has(img){width:32px;overflow:hidden}
.photo-strip .photo-toggle{right:auto;left:2px}.photo-strip .photo-remove{right:2px;left:auto}
</style>
