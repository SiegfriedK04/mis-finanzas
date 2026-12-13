import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

// Solo sustituye al modelo. La app crea y recupera el historial con sus rutas normales.
export function modeloDePrueba() {
    const content = JSON.stringify({
        answer: 'Resumen de la semana\n\n- Revisa las facturas antes del viernes.\n- Compara precios para el jardín de la terraza.\n- Confirma la entrega de las estanterías.\n\nEn resumen, prioriza los servicios y reserva algo para los proyectos.',
        evidence: ['Dos proyectos en curso'], recommendations: ['Prepara la lista del mercado'], caveat: null,
    });
    return createServer((req, res) => {
        req.resume();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(req.url === '/api/tags' ? { models: [{ name: 'qwen3:4b' }] } : { message: { content } }));
    });
}

export async function api(request, ruta, data, method = data ? 'POST' : 'GET') {
    const res = await request.fetch('/api/' + ruta, { method, data, maxRedirects: 0 });
    if (!res.ok()) throw Error(`Falló ${method} /api/${ruta} (HTTP ${res.status()})`);
    return res.json();
}

export async function poblar(request) {
    const enviar = (...args) => api(request, ...args);
    await enviar('auth/setup', { user: 'Luna Prado', password: randomUUID() });
    await enviar('profile', { name: 'Luna Prado', callMe: 'Luna', aiReady: true }, 'PATCH');
    const miembros = (await enviar('people')).filter(p => p.scope === 'member');
    for (const [i, p] of miembros.entries()) {
        await enviar('people/' + p.id, { name: i ? 'Teo Nube' : 'Luna Prado', color: p.color }, 'PATCH');
    }
    const fecha = (dias = 0) => {
        const d = new Date();
        d.setDate(d.getDate() + dias);
        return d.toLocaleDateString('sv-SE');
    };
    const categorias = await enviar('categories');
    const locales = ['Mercado artesanal de la Bahía Esmeralda', 'Ferretería y Jardinería Los Almendros',
        'Panadería y Cafetería Siete Luceros', 'Farmacia y Óptica Colinas de Sol', 'Almacén de Hogar Brisa Azul'];
    for (let i = 0; i < 15; i++) {
        await enviar('expenses', {
            vendor: locales[i % locales.length] + ' · Sucursal ' + (i + 1), amount: 8.55 + i * 3,
            date: fecha(-Math.min(i % 7, new Date().getDate() - 1)), category_id: categorias[i % categorias.length].id,
            method: 'Tarjeta de débito', note: 'Compra para la casa',
        });
    }
    await enviar('bank/import', { name: 'ejemplo.csv', movements: [
        { date: fecha(), kind: 'charge', description: 'Librería del Paseo de las Jacarandas', amount: 19.95 },
    ] });
    const pagos = ['Electricidad del Valle', 'Agua del Bosque', 'Fibra óptica Vía Coral',
        'Cine en casa Pantalla Azul', 'Música sin anuncios Melodía', 'Biblioteca digital Mil Páginas'];
    for (const [i, name] of pagos.entries()) {
        await enviar('recurring', { name, kind: i < 3 ? 'bill' : 'subscription', amount: 55 - i * 9,
            next_due: fecha(i + 1), cadence: 'monthly' });
    }
    await enviar('incomes', { name: 'Salario de Taller Estelar', amount: 1450, date: fecha() });
    await enviar('incomes', { name: 'Ilustraciones por encargo', amount: 240, date: fecha() });
    for (const [name, items] of [
        ['Mercado de la semana', ['Pan integral con semillas de girasol', 'Mandarinas']],
        ['Materiales para la terraza', ['Macetas de barro con drenaje', 'Tierra abonada']],
    ]) {
        const { id } = await enviar('lists', { name });
        for (const item of items) await enviar(`lists/${id}/items`, { name: item, qty: '2', price: 5.75 });
    }
    for (const [i, name] of ['Jardín de hierbas en la terraza', 'Estanterías para la biblioteca'].entries()) {
        const { id } = await enviar('projects', { name, target_amount: 420, deadline: fecha(28 + i) });
        await enviar(`projects/${id}/tasks`, { title: 'Comparar presupuestos para ' + name, due_date: fecha(i) });
        await enviar('agenda/events', { title: 'Visita del proveedor de ' + name, date: fecha(i), time: '16:30' });
    }
    const respuesta = await enviar('assistant/ask', { question: '¿Cómo organizo mis proyectos y mi presupuesto esta semana?' });
    if (!respuesta.answer?.includes('Resumen de la semana')) throw Error('Falta la conversación de prueba');
}
