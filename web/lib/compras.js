// Ayudas de Compras: pasillos y lectura del agregado rápido.
// Los ids y el orden son los de server/compras.mjs (SECCIONES).
export const SECCIONES = [
    ['frutas', 'Frutas y verduras'], ['carnes', 'Carnes y pescado'], ['lacteos', 'Lácteos y huevos'],
    ['panaderia', 'Panadería'], ['despensa', 'Despensa'], ['bebidas', 'Bebidas'], ['congelados', 'Congelados'],
    ['limpieza', 'Limpieza'], ['higiene', 'Higiene y farmacia'], ['mascotas', 'Mascotas'], ['otros', 'Otros'],
];
export const ETIQUETA_SECCION = Object.fromEntries(SECCIONES);
export const seccionDe = id => (ETIQUETA_SECCION[id] ? id : 'otros');

const UNIDADES = 'kg|kgs|lb|lbs|g|gr|l|lt|lts|ml|paquetes?|cajas?|docenas?|bolsas?|botellas?|latas?|unidades?';
const INICIO = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${UNIDADES})?\\s+(?=\\S)`, 'i');

/* Ejemplos de lo que devuelve leerLinea (probados en tests/compras.test.mjs):
   '2 leche 3.50'  -> { name:'leche',  qty:'2',    price:3.5 }
   'leche x2'      -> { name:'leche',  qty:'2',    price:null }
   'leche 3,50'    -> { name:'leche',  qty:'',     price:3.5 }
   '3 kg arroz'    -> { name:'arroz',  qty:'3 kg', price:null }
   '3kg arroz 4.2' -> { name:'arroz',  qty:'3 kg', price:4.2 }
   'pan'           -> { name:'pan',    qty:'',     price:null }
   '   '           -> null
   'leche x 2 $3'  -> { name:'leche',  qty:'2',    price:3 }              */
export function leerLinea(texto) {
    let t = String(texto ?? '').replace(/\s+/g, ' ').trim();
    if (!t) return null;
    let price = null, qty = '';
    const p = /\s\$?(\d+(?:[.,]\d{1,2})?)\$?$/.exec(t);
    if (p && !/(^|\s)x$/i.test(t.slice(0, p.index)) && t.slice(0, p.index).trim()) {
        price = Number(p[1].replace(',', '.'));
        t = t.slice(0, p.index).trim();
    }
    const x = /\s+x\s*(\d+)$/i.exec(t);
    if (x && t.slice(0, x.index).trim()) { qty = x[1]; t = t.slice(0, x.index).trim(); }
    else {
        const m = INICIO.exec(t);
        if (m) {
            qty = m[1].replace(',', '.') + (m[2] ? ' ' + m[2].toLowerCase() : '');
            t = t.slice(m[0].length).trim();
        }
    }
    if (!t || /^\d+(?:[.,]\d+)?$/.test(t)) return null;   // «2 3.50» no dice qué comprar
    return { name: t.slice(0, 120), qty: qty.slice(0, 20), price };
}
export const leerLineas = texto => String(texto ?? '').split(/\r?\n/).map(leerLinea).filter(Boolean);
