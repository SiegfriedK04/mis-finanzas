// Compras: pasillo de cada artículo, sugerencias con lo que ya se compró y «te toca comprar».
// El historial sale de los gastos que hizo «Pagué esto» (source 'list', data.items) y de lo marcado en las listas.

export const SECCIONES = [
    ['frutas', 'Frutas y verduras'], ['carnes', 'Carnes y pescado'], ['lacteos', 'Lácteos y huevos'], ['panaderia', 'Panadería'],
    ['despensa', 'Despensa'], ['bebidas', 'Bebidas'], ['congelados', 'Congelados'], ['limpieza', 'Limpieza'], ['higiene', 'Higiene y farmacia'],
    ['mascotas', 'Mascotas'], ['otros', 'Otros'],
];
const IDS = new Set(SECCIONES.map(([id]) => id));

// Palabras en minúscula y sin tildes, separadas por comas. Gana la coincidencia más larga: «papel higienico» antes que «papel».
const PALABRAS = {
    frutas: 'fruta, verdura, manzana, banano, guineo, platano, naranja, limon, fresa, uva, pina, papaya, sandia, melon, aguacate, tomate, cebolla, ajo, papa, zanahoria, lechuga, pepino, pimenton, aji, culantro, cilantro, yuca, name, brocoli, repollo, apio, espinaca, mango, ensalada, mazorca, maiz, zapallo, calabaza, remolacha, perejil, hierbabuena, jengibre, kiwi, pera, durazno, mora',
    carnes: 'pollo, carne, res, cerdo, puerco, chuleta, pescado, corvina, camaron, salchicha, jamon, tocino, pavo, filete, carne molida, costilla, mariscos, salmon, tilapia, chorizo, pechuga, muslo, bistec',
    lacteos: 'leche, queso, yogur, yogurt, mantequilla, crema, huevo, natilla, requeson',
    panaderia: 'pan, tortilla, bollo, baguette, bagel, croissant, pan de molde, pan integral',
    despensa: 'arroz, frijol, poroto, lenteja, garbanzo, pasta, espagueti, macarron, harina, azucar, sal, aceite, cafe, te, avena, cereal, salsa, atun, sardina, sopa, mayonesa, ketchup, salsa de tomate, mostaza, vinagre, especia, oregano, pimienta, miel, mermelada, galleta, snack, papitas, mani, granola, consome, canela, levadura, polvo de hornear, chocolate',
    bebidas: 'agua, jugo, soda, refresco, cerveza, vino, gaseosa, coca cola, hielo, energizante, te frio, agua con gas',
    congelados: 'helado, congelado, nuggets, papas fritas, pizza congelada, vegetales congelados',
    limpieza: 'detergente, cloro, lavaplatos, jabon de platos, jabon de ropa, suavizante, desinfectante, esponja, escoba, trapeador, bolsa de basura, papel toalla, servilleta, ambientador, limpiador, fabuloso, lysol, multiuso, guantes, insecticida',
    higiene: 'papel higienico, papel de bano, champu, shampoo, acondicionador, jabon, pasta dental, crema dental, cepillo de dientes, desodorante, toalla sanitaria, toallitas, afeitadora, hilo dental, enjuague bucal, algodon, panal, protector solar, bloqueador, medicina, pastilla, vitamina, curita, alcohol',
    mascotas: 'mascota, arena para gato, comida de perro, comida de gato, croqueta, perrarina, gatarina',
};
export const normalizar = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const REGLAS = Object.entries(PALABRAS)
    .flatMap(([sec, texto]) => texto.split(',').map(p => p.trim()).filter(Boolean).map(p => [new RegExp(`(^| )${p}(es|s)?( |$)`), p.length, sec]))
    .sort((a, b) => b[1] - a[1]);
export function seccionDe(nombre) {
    const n = normalizar(nombre);
    return REGLAS.find(([regla]) => regla.test(n))?.[2] || 'otros';
}
export const seccionValida = s => IDS.has(s) ? s : null;

// Siri: «Agrega leche, huevos y 2 panes a la lista» → [{ name:'Leche' }, { name:'Huevos' }, { name:'Panes', qty:'2' }]
const NUMEROS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12 };
export function dictadoCompras(texto) {
    let t = String(texto || '').trim().slice(0, 500)
        .replace(/^(oye siri,?\s*)?(por favor\s*)?(agrega|agregar|añade|añadir|anota|anotar|pon|poner|apunta|compra|comprar)\s+/i, '')
        .replace(/\s+(a|en|para)\s+(la\s+)?(lista( de (las )?compras| del s[uú]per)?|compras|el s[uú]per)\s*\.?$/i, '')
        .replace(/[.!¡¿?]+$/g, '');
    const partes = t.split(/\s*(?:,|;|\n|\s+y\s+|\s+e\s+(?=[ih]))\s*/i).map(s => s.trim()).filter(Boolean);
    return partes.slice(0, 20).map(parte => {
        const m = /^(\d+(?:[.,]\d+)?|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce)\s+(?:(kg|kilos?|libras?|lb|litros?|paquetes?|cajas?|docenas?|latas?|bolsas?)\s+(?:de\s+)?)?(.+)$/i.exec(parte);
        const nombre = (m ? m[3] : parte).replace(/^(de|del)\s+/i, '').trim();
        const n = m ? NUMEROS[m[1].toLowerCase()] ?? Number(m[1].replace(',', '.')) : null;
        const qty = !m ? null : m[2] ? `${n} ${m[2].toLowerCase()}` : n === 1 ? null : String(n);   // «un pan» no lleva cantidad
        return { name: nombre.charAt(0).toUpperCase() + nombre.slice(1, 120), ...(qty ? { qty: qty.slice(0, 20) } : {}) };
    }).filter(x => x.name.length > 1);
}

const DIA = 86400000;
const fecha = d => Date.parse(String(d).slice(0, 10) + 'T12:00:00');

// Cada compra: { nombre, clave, qty, price, date }. De los gastos «Pagué esto» y de lo marcado hoy en las listas.
function compras(db) {
    const filas = [];
    for (const e of db.prepare("SELECT date, data FROM expense WHERE source = 'list' AND status = 'confirmed' AND data IS NOT NULL ORDER BY date").all()) {
        let items;
        try { items = JSON.parse(e.data)?.items; } catch { continue; }
        for (const it of Array.isArray(items) ? items : []) {
            const clave = normalizar(it?.name);
            if (clave) filas.push({ nombre: String(it.name).trim().slice(0, 120), clave, qty: it.qty || null, price: Number.isFinite(it.price) ? it.price : null, date: e.date });
        }
    }
    return filas;
}

function agrupar(db) {
    const porClave = new Map();
    for (const c of compras(db)) {
        const g = porClave.get(c.clave) || { nombre: c.nombre, clave: c.clave, qty: null, price: null, fechas: [], veces: 0 };
        g.nombre = c.nombre; g.veces++;
        if (c.qty) g.qty = c.qty;
        if (c.price != null) g.price = c.price;
        if (!g.fechas.includes(c.date)) g.fechas.push(c.date);
        porClave.set(c.clave, g);
    }
    // lo que está en las listas también se sugiere, aunque nunca se haya pagado con «Pagué esto»
    for (const it of db.prepare('SELECT name, qty, price FROM shop_item ORDER BY id').all()) {
        const clave = normalizar(it.name);
        if (!clave) continue;
        const g = porClave.get(clave) || { nombre: it.name, clave, qty: it.qty, price: it.price, fechas: [], veces: 0 };
        g.qty ??= it.qty; g.price ??= it.price;
        porClave.set(clave, g);
    }
    return porClave;
}

const pendientes = (db, listId) => new Set(listId ? db.prepare('SELECT name FROM shop_item WHERE list_id = ? AND done = 0').all(Number(listId)).map(r => normalizar(r.name)) : []);

// Autocompletar: lo que empieza igual primero, después lo que más se compra. Sin lo que ya está pendiente en la lista.
export function sugerencias(db, { q = '', listId = null, limite = 8 } = {}) {
    const buscado = normalizar(q);
    if (!buscado) return [];
    const yaEsta = pendientes(db, listId);
    return [...agrupar(db).values()]
        .filter(g => !yaEsta.has(g.clave) && g.clave.includes(buscado))
        .sort((a, b) => (b.clave.startsWith(buscado) - a.clave.startsWith(buscado)) || (b.veces - a.veces) || a.nombre.localeCompare(b.nombre, 'es'))
        .slice(0, limite)
        .map(g => ({ name: g.nombre, qty: g.qty, price: g.price, section: seccionDe(g.nombre), veces: g.veces, last: g.fechas.at(-1) || null }));
}

// «Te toca comprar»: lo comprado al menos 3 veces en días distintos, cuando ya pasó su intervalo habitual (la mediana).
export function toca(db, { listId = null, hoy = Date.now(), limite = 8 } = {}) {
    const yaEsta = pendientes(db, listId);
    const lista = [];
    for (const g of agrupar(db).values()) {
        if (yaEsta.has(g.clave) || g.fechas.length < 3) continue;
        const dias = g.fechas.map(fecha).sort((a, b) => a - b);
        const pasos = dias.slice(1).map((d, i) => (d - dias[i]) / DIA).sort((a, b) => a - b);
        const cada = Math.round(pasos[Math.floor(pasos.length / 2)]);
        const desde = Math.floor((hoy - dias.at(-1)) / DIA);
        if (cada >= 2 && desde >= Math.ceil(cada * 0.9)) lista.push({ name: g.nombre, qty: g.qty, price: g.price, section: seccionDe(g.nombre), cada, desde });
    }
    return lista.sort((a, b) => (b.desde / b.cada) - (a.desde / a.cada)).slice(0, limite);
}
