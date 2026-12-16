// UI-13: un color elegido muy claro (p. ej. amarillo) deja ilegible el texto blanco de los botones.
// Se oscurece solo para pintar botones, hasta que el blanco tenga al menos 4.5:1. Lo guardado no cambia.
const luz=hex=>{const c=[1,3,5].map(i=>{const v=parseInt(hex.slice(i,i+2),16)/255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4});return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]};
export function colorLegible(hex){
    if(!/^#[0-9a-f]{6}$/i.test(String(hex||'')))return hex;
    let rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
    const out=r=>'#'+r.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
    for(let i=0;i<40&&1.05/(luz(out(rgb))+0.05)<4.5;i++)rgb=rgb.map(v=>v*0.94);
    return out(rgb);
}
