import { createApp } from '../server/api.mjs';
import { createServer } from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { mkdtempSync,writeFileSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createAiRouter } from '../server/ai-router.mjs';
import { createAiProviders } from '../server/ai-providers.mjs';
import { armarFicha,revisarPrivacidad,validar } from '../server/asistente/investigar.mjs';

const dato=(clave,precio,nombre='Hotel Central',zona='Centro')=>({clave,precio,nombre,zona,detalle:'Disponible',horario:'sábado',fuente:'https://ejemplo.com/oferta',consultado:'2026-12-15'});
const viaje={datos:[dato('hospedaje',300),dato('hospedaje',400,'Hotel Norte','Norte'),dato('comida',100,'Café'),dato('lugares',0,'Museo')]};
test('La ficha excluye texto libre, identificadores y dinero de la casa',()=>{
    const f=armarFicha('compra',{articulo:'Lavadora',presupuesto:500,ingreso:9123,texto:'Gabriel 1234',saldo:846});
    assert.deepEqual(f,{tipo:'compra',articulo:'Lavadora',presupuesto:500});
    for(const marca of ['Gabriel','Gabo','a@b.com','10.1.2.3','AA:BB:CC:DD:EE:FF','6000-9999','saldo $876','123'])
        assert.throws(()=>revisarPrivacidad({...f,marca},{perfiles:['Gabriel'],apodos:['Gabo']}));
    assert.throws(()=>revisarPrivacidad({...f,saldo:999}));
});
test('Rechaza datos sin verificar o fuera de rango',()=>{
    for (const cambio of [{precio:'1'},{precio:-1},{precio:2e7},{fuente:''},{fuente:'http://ejemplo.com'},{nombre:'<script>'},{consultado:'ayer'}])
        assert.throws(()=>validar('viaje',{datos:[{...dato('hospedaje',200),...cambio}]}));
    assert.throws(()=>validar('viaje','{'));
});

async function casa(t,{respaldo=false,invalido=false}={}) {
    const dir=mkdtempSync(join(tmpdir(),'cli-falsa-'));
    for (const id of ['claude','codex']) writeFileSync(join(dir,id+(process.platform==='win32'?'.exe':'')),'',{mode:0o700});
    const store=openStore(':memory:'), entradas=[],avisos=[];
    t.after(()=>{store.db.close();rmSync(dir,{recursive:true,force:true});});
    let reloj=Date.parse('2026-12-15T15:00Z'),precio=420;
    const now=()=>reloj;
    store.summary=()=>({realBalance:777});
    function spawnImpl(cmd,args) {
        const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
        child.stdin.on('data',chunk=>{
            const codex=args.includes('exec');
            const ficha=JSON.parse(String(chunk).split('\n').at(-1));
            entradas.push({args,ficha});
            if (respaldo && !codex) return setImmediate(()=>child.emit('close',1));
            const json=invalido?{datos:[{...dato('tiendas',precio),fuente:''}]}:
                ficha.tipo==='viaje'?viaje:{datos:[dato('tiendas',precio,'Novey')]};
            if (codex) writeFileSync(args[args.indexOf('-o')+1],JSON.stringify(json));
            else child.stdout.end(JSON.stringify({structured_output:json}));
            setImmediate(()=>child.emit('close',0));
        });
        return child;
    }
    const providers=createAiProviders({store,now,spawnImpl,env:{PATH:dir}});
    await providers.refresh();
    providers.avisar=(...args)=>avisos.push(args);
    const assistant=createOllamaAssistant({store});
    const router=createAiRouter({store,assistant,providers,now});
    const inv=router.investigaciones;
    const ask=question=>store.asProfile('owner',()=>router.ask({profile:'owner',question}));
    async function esperar({id}) {
        for(let i=0;i<200;i++){
            const r=inv.resultado('owner',id);
            if(r.estado!=='buscando') {assert.equal(r.estado,'lista');return r.mensaje;}
            await new Promise(r=>setTimeout(r,5));
        }
        assert.fail('No terminó');
    }
    return {store,assistant,providers,ask,router,inv,entradas,avisos,esperar,semana(n){reloj+=7*864e5;precio=n;inv.pendientes();}};
}

test('Colombia, consentimiento, historial, selección y revisión genérica',async t=>{
    const {ask,router,inv,entradas,avisos,esperar}=await casa(t);
    let r=await ask('Quiero ir a Colombia en diciembre, del viernes 18 al lunes 21. Ayúdame a armar un plan.');
    assert.match(r.answer,/ciudad/);
    for (const q of ['Medellín','2','$1000','Medio','Comida','Recomiéndame','Todo']) r=await ask(q);
    assert.match(r.ficha.lineas.join(' '),/2026-12-18 al 2026-12-21 · 3 noches/);
    assert.equal(entradas.length,0);
    const {investigacion}=await ask(r.choices[0].text);
    assert.equal(investigacion.estado,'buscando');
    assert.equal(inv.resultado('member',investigacion.id),undefined);
    const {plan,choices}=await esperar(investigacion);
    assert.match((await ask(choices.find(b=>b.tipo==='agenda').text)).action.summary,/2026-12-18 al 2026-12-21/);
    assert.equal(plan.ahorro.mensual,777);
    assert.equal(plan.ahorro.quincenal,400);
    assert.equal(avisos[0][0],'owner');
    assert.equal(router.history('owner').findLast(m=>m.plan).plan.id,plan.id);
    assert.equal(router.history('owner').findLast(m=>m.investigacion).investigacion.estado,'lista');
    assert.equal(inv.revisar('member',plan.id),undefined);
    assert.match((await ask('¿qué hacemos el sábado?')).answer,/Museo/);
    assert.equal((await ask(plan.secciones[0].items[1].elegir.text)).plan.costos.total,500);
    await esperar(inv.revisar('owner',plan.id));
    assert.deepEqual(entradas[0].ficha,entradas[1].ficha);
    assert.ok(entradas[0].args.includes('WebSearch,WebFetch'));
    assert.doesNotMatch(JSON.stringify(entradas),/777|Gabriel|historial|<datos>/);
});

test('Lavadora, caché, seguimiento semanal y límite compartido',async t=>{
    const {ask,inv,avisos,entradas,semana,esperar,store}=await casa(t);
    let r;
    for(const q of ['Quiero comprar una lavadora','Carga frontal','$500','LG']) r=await ask(q);
    const {plan}=await esperar((await ask(r.choices[0].text)).investigacion);
    assert.equal(plan.costos.total,420);
    await esperar(inv.investigar('owner',entradas[0].ficha,{mes:'2027-01'}));
    assert.equal(entradas.length,1);
    await ask('avísame si baja');
    for(const precio of [430,380]){
        semana(precio);
        await esperar(store.db.prepare('SELECT id FROM ai_investigacion ORDER BY rowid DESC LIMIT 1').get());
    }
    assert.equal(avisos.length,3);
    await ask('deja de seguir');
    semana(300);
    assert.equal(entradas.length,3);
    for(let i=0;i<15;i++) await esperar(inv.revisar('owner',plan.id));
    assert.throws(()=>inv.investigar('member',{tipo:'compra',articulo:'Televisor'}),/15/);
});

test('Respaldo por Codex simulado y aislamiento de una guía posterior',async t=>{
    const {ask,entradas,esperar}=await casa(t,{respaldo:true});
    let r;
    for(const q of ['Quiero comprar una lavadora','18 kg','$500','LG']) r=await ask(q);
    const {investigacion}=await ask(r.choices[0].text);
    await ask('Quiero comprar una nevera');
    await esperar(investigacion);
    assert.deepEqual(entradas[0].ficha,entradas[1].ficha);
    for(const arg of ['--search','--output-schema','read-only','features.shell_tool=false','gpt-6-luna'])
        assert.ok(entradas[1].args.includes(arg));
    // Claude busca siempre con Haiku 5.5 (decisión de Gabriel)
    const model = entradas[0].args.indexOf('--model');
    assert.equal(entradas[0].args[model+1],'claude-haiku-5-5');
    assert.equal((await ask('sigamos con el plan')).guia.titulo,'Nevera');
});

test('Ficha bloqueada antes de la CLI y resultado sin fuente descartado',async t=>{
    const {inv,store,entradas,avisos}=await casa(t,{invalido:true});
    store.setSetting('profile:member',{callMe:'Pepita'});
    assert.throws(()=>inv.investigar('owner',{tipo:'compra',articulo:'Lavadora',marca:'Pepita'}),/genéricos/);
    assert.equal(entradas.length,0);
    const {id}=inv.investigar('owner',{tipo:'compra',articulo:'Lavadora'});
    for(let i=0;i<100 && inv.resultado('owner',id).estado==='buscando';i++) await new Promise(r=>setTimeout(r,5));
    assert.equal(inv.resultado('owner',id).estado,'error');
    assert.equal(store.db.prepare('SELECT resultado FROM ai_investigacion WHERE id=?').get(id).resultado,null);
    assert.equal(inv.listar('owner').length,0);
    assert.equal(avisos.length,0);
});

test('Contrato HTTP de ficha, sondeo, Mis planes y revisión',async t=>{
    const {store,assistant,providers,esperar}=await casa(t);
    const app=createApp({store,assistant,aiProviders:providers,env:{APP_SECRET:'prueba-local'}});
    const srv=createServer(app.handle);
    await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
    t.after(()=>{srv.close();app.cerrarVoz();});
    let sesion='';
    async function llamar(ruta,body) {
        const res=await fetch('http://127.0.0.1:'+srv.address().port+'/api/'+ruta,{
            method:body?'POST':'GET',headers:{'Content-Type':'application/json',Cookie:sesion},
            body:JSON.stringify(body)});
        if (!sesion) sesion=res.headers.get('set-cookie')?.split(';')[0];
        assert.equal(res.status,200,ruta);
        return res.json();
    }
    await llamar('auth/setup',{user:'pruebas',password:'solo-para-esta-prueba'});
    const ask=question=>llamar('assistant/ask',{question});
    let r;
    for(const q of ['Quiero comprar una lavadora','18 kg','$500','LG']) r=await ask(q);
    const {investigacion}=await ask(r.choices[0].text);
    await esperar(investigacion);
    const fin=await llamar('assistant/investigacion/'+investigacion.id);
    const [fila]=await llamar('assistant/planes');
    const ruta='assistant/planes/'+fila.id;
    assert.deepEqual((await llamar(ruta)).plan,fin.mensaje.plan);
    const revision=await llamar(ruta+'/revisar',{});
    assert.equal((await esperar(revision.investigacion)).plan.id,fila.id);
});


test('Una búsqueda sigue vigente 5 min y, al arrancar, las que quedaron buscando pasan a error',async t=>{
    const {crearInvestigador}=await import('../server/asistente/investigar.mjs');
    const {openStore}=await import('../server/db.mjs');
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    let reloj=Date.parse('2026-12-15T12:00:00-05:00');
    const fila=(id,creado)=>store.db.prepare("INSERT INTO ai_investigacion(id,perfil,tipo,ficha,estado,creado,plan_id,cache) VALUES(?,?,?,?,?,?,?,0)")
        .run(id,'owner','compra','{}','buscando',creado,id);
    const estado=id=>store.db.prepare('SELECT estado,error FROM ai_investigacion WHERE id=?').get(id);
    fila('a',reloj-240000);   // 4 min: todavía vigente
    fila('b',reloj-400000);   // más de 5 min: se cierra
    const inv=crearInvestigador({store,now:()=>reloj,consultar:async()=>{},nombres:()=>[],publicar(){}});
    assert.equal(estado('a').estado,'buscando');
    assert.equal(estado('b').estado,'error');
    assert.equal(inv.alArrancar(),1);
    assert.deepEqual({...estado('a')},{estado:'error',error:'Se interrumpió por un reinicio; vuelve a pedirla.'});
    assert.equal(inv.alArrancar(),0);
    assert.equal(inv.resultado('owner','a').mensaje.answer,'Se interrumpió por un reinicio; vuelve a pedirla.');
});
