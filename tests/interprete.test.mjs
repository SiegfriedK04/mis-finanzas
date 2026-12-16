import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../server/db.mjs';
import {createAiRouter} from '../server/ai-router.mjs';
import {createOllamaAssistant} from '../server/ollama-assistant.mjs';
import {crearInterprete,entrada} from '../server/asistente/interprete.mjs';
import {aprendidas} from '../server/asistente/probar.mjs';
import {validar} from '../server/asistente/investigar.mjs';

const equipo={name:'Ultron',id:'ac1',type:'DEVICE_AIR_CONDITIONER',actions:[
    {id:'temperature',min:16,max:30,value:25},{id:'fan',options:['LOW','HIGH']}]};
const frase='Deja el aire fresquito';
const orden={intencion:'equipo_accion',equipo:'Ultron',atributo:'temperature',valor:22,cancion:'',artista:'',destino:'',cola:false,pregunta:'',confianza:0.9};
const c=entrada(frase,{},[equipo]);
function casa(t){
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    const llamadas=[],acciones=[];
    const cli=['claude','codex'].map(id=>({id,interpretar:async()=>{
        llamadas.push(id);
        return {orden:JSON.stringify(orden),usage:{input_tokens:12,output_tokens:6}};
    }}));
    const devices={entities:async()=>[equipo],act:async a=>{acciones.push(a);return {ok:true};}};
    const assistant=createOllamaAssistant({store,devices});
    const router=createAiRouter({store,assistant,providers:{cli},registroLento:{}});
    const interpretar=crearInterprete({store,cli,log:router.log,plazo:20});
    return {store,cli,router,llamadas,acciones,interpretar};
}

test('Usa Claude primero, registra tokens, evita cuotas bajas y respeta el tope diario',async t=>{
    const {store,interpretar,llamadas}=casa(t);
    for(let i=0;i<2;i++) assert.deepEqual((await interpretar('owner',c)).orden,orden);
    assert.equal(store.db.prepare("SELECT task FROM ai_call WHERE module='interprete'").get().task,'tokens=18');
    store.db.exec("CREATE TABLE ai_quota_snapshot(id INTEGER PRIMARY KEY,agent TEXT,window TEXT,resets_at INTEGER,used_percent REAL)");
    const baja=id=>store.db.prepare("INSERT INTO ai_quota_snapshot VALUES(NULL,?,'5h',?,76)").run(id,Date.now()+50000);
    baja('claude');
    await interpretar('owner',c);
    baja('codex');
    assert.ok((await interpretar('owner',c)).answer);
    store.db.exec('DELETE FROM ai_quota_snapshot');
    store.setSetting('interprete:tope',3);
    assert.ok((await interpretar('owner',c)).answer);
    assert.deepEqual(llamadas,['claude','claude','codex']);
});

test('Rechaza JSON inválido, equipo, rango, opción, intención, confianza, red y demora',async t=>{
    const {cli,interpretar}=casa(t);
    for(const fallo of ['{',{equipo:'otro'},{valor:32},{atributo:'fan',valor:'MED'},{intencion:'borrar_gasto'},{confianza:0.59},'red','plazo']){
        for(const p of cli) p.interpretar=async()=>{
            if (fallo==='red') throw Error('sin red');
            if (fallo==='plazo') return new Promise(()=>{});
            return {orden:fallo==='{'?fallo:{...orden,...fallo}};
        };
        assert.equal((await interpretar('owner',c)).answer,'¿Qué quisiste decir?');
    }
});

test('No comparte finanzas, red, identificadores ni turnos privados',()=>{
    for(const dato of ['gasté 35','192.168.1.1','AA:FF:EE:AA:DD:BB','mi red','saldo','22 dólares']) assert.equal(entrada(dato),null);
    const e=entrada(frase,{turnos:[{tema:'finanzas',pregunta:'ayer',respuesta:'veinte'}],musica:{uri:'privada'}},[equipo]);
    assert.doesNotMatch(JSON.stringify(e),/ayer|privada|ac1/);
});

test('Aprende por perfil después de dos minutos y olvida con el pulgar',async t=>{
    t.mock.timers.enable({apis:['Date'],now:Date.now()});
    const {router,store,acciones,llamadas}=casa(t);
    const pedir=()=>store.asProfile('owner',()=>router.ask({profile:'owner',question:frase}));
    const r=await pedir();
    assert.equal(r.hecho,true,r.answer);
    assert.equal(acciones[0].value,22);
    assert.equal(aprendidas(store,'owner').length,0);
    t.mock.timers.tick(120001);
    assert.equal(aprendidas(store,'member').length,0);
    assert.equal(aprendidas(store,'owner')[0].origen,'ia');
    await pedir();
    assert.equal(acciones.length,2);
    assert.equal(llamadas.length,1);
    router.feedback('owner',{messageId:r.messageId,valor:'mal'});
    assert.equal(aprendidas(store,'owner').length,0);
    const siguiente=await pedir();
    router.feedback('owner',{messageId:siguiente.messageId,valor:'mal'});
    t.mock.timers.tick(120001);
    assert.equal(aprendidas(store,'owner').length,0);
});

test('Un hotel sin precio no descarta las demás fuentes',()=>{
    const d={clave:'avisos',nombre:'Horario',detalle:'',horario:'',zona:'',fuente:'https://example.org/',consultado:'2026-12-15',precio:null};
    assert.deepEqual(validar('viaje',{datos:[d,{...d,clave:'hospedaje'}]}).datos,[d]);
});

test('Las CLI traducen frases de la revisión sin herramientas y con esquema',async t=>{
    const {createAiProviders}=await import('../server/ai-providers.mjs');
    const {EventEmitter}=await import('node:events');
    const {PassThrough}=await import('node:stream');
    const {join}=await import('node:path');
    const {tmpdir}=await import('node:os');
    const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
    const dir=mkdtempSync(join(tmpdir(),'dobles-ia-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    for(const id of ['claude','codex']) writeFileSync(join(dir,id+(process.platform==='win32'?'.exe':'')),'',{mode:0o700});
    const {store,router}=casa(t);
    const frases=new Map([
        ['Pon Ultron en velocidad baja',{...orden,atributo:'fan',valor:'LOW'}],
        ['Reproduce Golden de K-Pop',{...orden,intencion:'musica_poner',equipo:'',atributo:'',valor:null,cancion:'Golden',artista:'HUNTR/X'}],
        ['Luego de esa canción, reproduce una de Justin Bieber',{...orden,intencion:'musica_poner',equipo:'',atributo:'',valor:null,artista:'Justin Bieber',cola:true}],
        ['Dime el estado de Ultron',{...orden,intencion:'equipo_estado',atributo:'',valor:null}]
    ]);
    const argsUsados=[];
    function spawnImpl(cmd,args) {
        argsUsados.push(args);
        const p=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
        p.stdin.on('data',chunk=>{
            const {frase}=JSON.parse(String(chunk).split('\n').at(-1));
            const usage={input_tokens:7,output_tokens:3};
            if (args.includes('exec')) {
                writeFileSync(args[args.indexOf('-o')+1],JSON.stringify(frases.get(frase)));
                p.stdout.end(JSON.stringify({type:'turn.completed',usage}));
            } else p.stdout.end(JSON.stringify({structured_output:frases.get(frase),usage}));
            setImmediate(()=>p.emit('close',0));
        });
        return p;
    }
    const {cli,refresh}=createAiProviders({store,spawnImpl,env:{PATH:dir}});
    await refresh();
    const interpretar=crearInterprete({store,cli,log:router.log});
    for(const [frase,esperada] of frases) assert.deepEqual((await interpretar('owner',entrada(frase,{},[equipo]))).orden,esperada);
    // con poca cuota de Claude, la misma frase va a Codex
    store.db.exec("CREATE TABLE IF NOT EXISTS ai_quota_snapshot(id INTEGER PRIMARY KEY,agent TEXT,window TEXT,resets_at INTEGER,used_percent REAL)");
    store.db.prepare("INSERT INTO ai_quota_snapshot VALUES(NULL,'claude','5h',?,90)").run(Date.now()+50000);
    const [primera,esperadaPrimera]=[...frases][0];
    assert.deepEqual((await interpretar('owner',entrada(primera,{},[equipo]))).orden,esperadaPrimera);
    const claude=argsUsados[0], codex=argsUsados.at(-1);
    assert.equal(claude[claude.indexOf('--tools')+1],'');
    assert.ok(claude.includes('--json-schema'));
    assert.ok(codex.includes('--output-schema') && codex.includes('features.shell_tool=false') && !codex.includes('--search'));
    assert.equal(store.db.prepare("SELECT COUNT(*) n FROM ai_call WHERE task='tokens=10'").get().n,5);
});

test('Las preguntas abiertas no consultan el intérprete',async t=>{
    const {llamadas,cli,store}=casa(t);
    const assistant=createOllamaAssistant({store});
    const interpretar=crearInterprete({store,cli,log:()=>{}});
    for (const pregunta of ['Dame una receta de sopa','Cuéntame un chiste','Explícame cómo se forma un arcoíris'])
        await assistant.motor.responder({pregunta,perfil:'owner',registro:{interpretar}});
    assert.deepEqual(llamadas,[]);
});
