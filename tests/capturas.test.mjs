import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDocument } from 'htmlparser2';
import { revisar } from '../tools/capturas.mjs';

// HTML sin motor de diseño. Los atributos data-* representan las medidas de Chrome en px.
function comprobar(html) {
    const cajas = [];
    function visitar(nodo) {
        if (!nodo.attribs) return;
        const a = nodo.attribs;
        const left = Number(a['data-x'] ?? 0), top = Number(a['data-y'] ?? 0);
        const width = Number(a['data-w'] ?? 100), height = Number(a['data-h'] ?? 40);
        cajas.push({
            selector: nodo.name, texto: nodo.children[0]?.data, left, top, height,
            right: left + width, bottom: top + height, clientWidth: width, clientHeight: height,
            scrollWidth: Number(a['data-sw'] ?? width), scrollHeight: Number(a['data-sh'] ?? height),
            boton: nodo.name === 'button', etiqueta: ['button','label','h1'].includes(nodo.name),
            elipsis: 'data-elipsis' in a, pregunta: nodo.name === 'textarea',
            fila: nodo.parent.name === 'header' || nodo.parent.attribs?.class === 'row' ? nodo.parent : null,
            oculto: 'hidden' in a, desplazable: nodo.parent.attribs?.class === 'scroll',
        });
        nodo.children.forEach(visitar);
    }
    parseDocument(html).children.forEach(visitar);
    return revisar(cajas).map(p => p.tipo);
}

test('capturas · detecta ambos bordes de la pantalla', () => {
    assert.deepEqual(comprobar('<div data-x="-2"></div><div data-x="293"></div>'), ['Desborde', 'Desborde']);
});

test('capturas · texto ancho y elipsis activa', () => {
    assert.deepEqual(comprobar('<button data-sw="102">Guardar todo</button><label data-elipsis data-sw="101">Destino</label>'),
        ['Texto cortado', 'Texto cortado']);
});

test('capturas · detecta cruces entre hermanos en cabeceras y filas', () => {
    const par = '<h1>Compras</h1><p data-x="90" data-y="30">Hoy</p>';
    assert.deepEqual(comprobar(`<header>${par}</header><div class="row">${par}</div>`), ['Encimado', 'Encimado']);
});

test('capturas · botones de menos de 40 px', () => {
    assert.deepEqual(comprobar('<button data-h="39">Editar</button>'), ['Botón pequeño']);
});

test('capturas · pregunta larga que no cabe', () => {
    assert.deepEqual(comprobar('<textarea data-sh="43">¿Cómo va el presupuesto?</textarea>'), ['Pregunta cortada']);
});

test('capturas · respeta límites, filas separadas, elementos ocultos y carruseles', () => {
    assert.deepEqual(comprobar(`
        <header><h1>Casa</h1><p data-x="100">Hoy</p></header>
        <div class="row"><label data-sw="101">Cuenta</label><button data-y="40">Abrir</button></div>
        <div class="scroll"><div data-x="400">Siguiente</div></div>
        <button hidden data-x="-300" data-h="10">Menú</button>
        <textarea data-x="290" data-sh="42">¿Qué falta?</textarea>`), []);
});
