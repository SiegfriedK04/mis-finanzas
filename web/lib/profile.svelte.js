import {session,ui,patch,toast} from './api.svelte.js';

export const cardNames={proximo:'Lo próximo',casa:'Casa ahora',hoy:'Hoy',atender:'Por atender',semana:'Gastos de la semana',lista:'Lista de compras',equipo:'Equipo de IA',meta:'Meta en curso',adguard:'AdGuard DNS'};
export const preferences=$state({values:{},device:false});
export const ledger=$state({month:new Date().toLocaleDateString('en-CA').slice(0,7),person:''});
const defaults={detailed:false,mode:'light',primary:'#007aff',secondary:'#34c759',start:'resumen',views:{},notifications:true,hideMoney:false,hidden:[],order:Object.keys(cardNames),menuHidden:[],tabsHidden:[]};
const key=()=> 'casita.view.'+session.id;
let shared={},overrides={},queue=Promise.resolve();
function render(){
    const merged={...defaults,...shared,...(preferences.device?overrides:{})};
    // un orden guardado con los bloques del Inicio anterior se cambia por el nuevo; los nuevos que falten van al final
    const keys=Object.keys(cardNames);
    const order=(Array.isArray(merged.order)?merged.order:[]).filter(k=>keys.includes(k));
    merged.order=[...new Set([...order,...keys])];
    merged.hidden=(Array.isArray(merged.hidden)?merged.hidden:[]).filter(k=>keys.includes(k));
    preferences.values=merged;
    const v=preferences.values;
    document.documentElement.dataset.mode=v.mode;
    document.documentElement.style.setProperty('--user-primary',v.primary);
    document.documentElement.style.setProperty('--user-secondary',v.secondary);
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
export function updatePrefs(changes,global=false){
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
