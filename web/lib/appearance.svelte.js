import {preferences,updatePrefs} from './profile.svelte.js';
export const appearance={
    get primary(){return preferences.values.primary},
    get secondary(){return preferences.values.secondary},
    get mode(){return preferences.values.mode}
};
export const isHex=value=>/^#[0-9a-f]{6}$/i.test(String(value||'').trim());
export const applyAppearance=next=>updatePrefs(next);
export const resetAppearance=()=>applyAppearance({mode:'light',primary:'#007aff',secondary:'#34c759'});
