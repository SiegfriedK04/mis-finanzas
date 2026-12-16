import {session,ui,patch,toast} from './api.svelte.js';
import { colorLegible } from './contraste.js';

import { normalizeCards } from './secciones.js';

export const cardNames={
    proximo:'Lo próximo', casa:'Casa ahora', sonando:'Sonando ahora', hoy:'Hoy', pagos:'Por pagar',
    semana:'Gastos de la semana', lista:'Lista de compras', atender:'Por atender', meta:'Meta en curso',
    adguard:'Red y privacidad', equipo:'Equipo AI', biblioteca:'Para ver'
};
export const preferences=$state({values:{},device:false});
// Ronda 5c: el teléfono puede tener su propia vista del menú y del Inicio (prefs.phone). Sin ella, usa la de la computadora.
export const PHONE_FIELDS=['start','order','hidden','menuHidden','tabsHidden'];
const phoneQuery=typeof matchMedia==='function'?matchMedia('(max-width: 819.98px)'):null;
export const isPhone=()=>!!phoneQuery?.matches;
phoneQuery?.addEventListener?.('change',()=>{ if(session.signedIn) render(); });
const pick=(source)=>Object.fromEntries(PHONE_FIELDS.filter(k=>source[k]!==undefined).map(k=>[k,source[k]]));
// La vista que se está editando en Ajustes › Inicio y menú: 'computadora' o 'telefono'.
export function layoutOf(target){
    const base={...defaults,...shared};
    const merged=target==='telefono'&&shared.phone?{...base,...shared.phone}:base;
    if (!merged.order && !merged.hidden) merged.hidden=['meta','adguard','equipo'];
    return {...merged,...normalizeCards(merged.order,merged.hidden,session.admin)};
}
export const phoneLinked=()=>!shared.phone;
export const ledger=$state({month:new Date().toLocaleDateString('en-CA').slice(0,7),person:''});
const defaults={detailed:false,mode:'dark',primary:'#007aff',secondary:'#34c759',start:'resumen',views:{},notifications:true,hideMoney:false,hidden:[],menuHidden:[],tabsHidden:[]};
const key=()=> 'casita.view.'+session.id;
let shared={},overrides={},queue=Promise.resolve();
function render(){
    const phone=isPhone()&&shared.phone?shared.phone:{};
    const merged={...defaults,...shared,...phone,...(preferences.device?overrides:{})};
    if (!merged.order && !merged.hidden) merged.hidden=['meta','adguard','equipo'];
    Object.assign(merged,normalizeCards(merged.order,merged.hidden,session.admin));
    preferences.values=merged;
    const v=preferences.values;
    document.documentElement.dataset.mode=v.mode;
    document.documentElement.style.setProperty('--user-primary',v.primary);
    document.documentElement.style.setProperty('--user-secondary',v.secondary);
    document.documentElement.style.setProperty('--user-primary-btn',colorLegible(v.primary));
    // index.html lee estas claves antes de pintar: así quien usa el tema oscuro no ve un destello claro al abrir
    try{ localStorage.setItem('mf.mode',v.mode); localStorage.setItem('mf.primary',v.primary); localStorage.setItem('mf.secondary',v.secondary); }catch{}
    // color de la barra del sistema (iPhone/Android) igual al fondo del tema elegido
    const meta=document.querySelector('meta[name="theme-color"]');
    if(meta) meta.content=getComputedStyle(document.body).backgroundColor||meta.content;
}
export function setupProfile(){
    shared={...session.preferences};
    overrides={};preferences.device=false;
    try{
        const stored=JSON.parse(localStorage.getItem(key())||'null');
        if(stored){overrides=stored;preferences.device=true}
        if(session.admin && !shared.mode){
            const mode=localStorage.getItem('mf.mode');
            if(mode==='dark'||mode==='light')shared.mode=mode;
            for(const c of ['primary','secondary']){
                const val=localStorage.getItem('mf.'+c);
                if(/^#[0-9a-f]{6}$/i.test(val))shared[c]=val;
            }
        }
    }catch{}
    render();
    ledger.person=preferences.values.person?String(preferences.values.person):'';
}
export function deviceOnly(enabled){
    try{
        if(enabled){ overrides={views:{...preferences.values.views},detailed:preferences.values.detailed};localStorage.setItem(key(),JSON.stringify(overrides)) }
        else{localStorage.removeItem(key());overrides={}}
        preferences.device=enabled;render();
        ledger.person=preferences.values.person?String(preferences.values.person):'';
    }catch{toast('El navegador no permite guardar preferencias locales.',true)}
}
export function updatePrefs(changes,global=false,target=null){
    // En el teléfono con vista propia, los cambios del menú y del Inicio van a esa vista.
    // '__base' = la vista de la computadora, sin desviar al teléfono aunque se edite desde él
    if(target==='__base') target=null;
    else if(!target && isPhone() && shared.phone && PHONE_FIELDS.some(k=>k in changes)) target='telefono';
    if(target){
        const layout=layoutOf(target);
        if(changes.order || changes.hidden) changes={order:layout.order,hidden:layout.hidden,...changes};
        if(target==='telefono'){
            const own=Object.fromEntries(Object.entries(changes).filter(([k])=>PHONE_FIELDS.includes(k)));
            const rest=Object.fromEntries(Object.entries(changes).filter(([k])=>!PHONE_FIELDS.includes(k)));
            const phone={...(shared.phone||pick(layout)),...own};
            return updatePrefs({...rest,phone},true);
        }
        return updatePrefs(changes,true,'__base');
    }
    // Al reordenar se conservan los bloques ocultos por defecto o por la migración.
    if(changes.order || changes.hidden){
        changes={order:preferences.values.order,hidden:preferences.values.hidden,...changes};
    }
    if(global && preferences.device){
        // Una excepción local antigua no debe tapar la elección nueva del perfil.
        const local=Object.keys(changes).filter(k=>Object.hasOwn(overrides,k));
        if(local.length){
            const next={...overrides};
            for(const field of local)delete next[field];
            try{localStorage.setItem(key(),JSON.stringify(next));overrides=next}
            catch{toast('No se pudieron actualizar los ajustes en este navegador.',true);return}
        }
    }
    if(preferences.device&&!global){
        try{const next={...overrides,...changes};localStorage.setItem(key(),JSON.stringify(next));overrides=next;render()}
        catch{toast('No se pudieron guardar los ajustes en este navegador.',true)}
        return;
    }
    const id=session.id;
    shared={...shared,...changes};render();
    if(changes.name)session.user=changes.name;
    const body=JSON.parse(JSON.stringify(changes));
    queue=queue.then(async()=>{
        if(!session.signedIn||id!==session.id)return;
        await patch('/api/profile',body);
    }).catch(()=>toast('No se guardó el cambio en tu perfil. Vuelve a intentarlo.',true));
    return queue;
}
// Copiar una vista sobre la otra, o volver a usar una sola.
export function copyLayout(from){
    if(from==='computadora') return updatePrefs({phone:pick(layoutOf('computadora'))},true);
    return updatePrefs(pick(layoutOf('telefono')),true,'__base');
}
export function linkLayouts(){ return updatePrefs({phone:null},true); }
export function resetLayout(target){
    const base={start:'resumen',menuHidden:[],tabsHidden:[],...normalizeCards(null,['meta','adguard','equipo'],session.admin)};
    return target==='telefono' ? updatePrefs({phone:base},true) : updatePrefs(base,true,'__base');
}
export const detailed=()=>preferences.values.views?.[ui.tab]??preferences.values.detailed;
export function changeView(value){
    updatePrefs({views:{...preferences.values.views,[ui.tab]:value}});
}
export function personFor(people){
    return String(people.find(p=>String(p.id)===ledger.person)?.id||people.find(p=>p.scope==='household')?.id||'');
}
export function selectPerson(value){
    ledger.person=String(value);
    updatePrefs({person:Number(value)});
}
