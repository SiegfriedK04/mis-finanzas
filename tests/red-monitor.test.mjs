import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';
import { createRedMonitor } from '../server/red-monitor.mjs';

test('corte, recuperación, avisos privados, adaptador y latencia sostenida', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    let time = 0, ms = 12, connected = true;
    const messages = [];
    const red = createRedMonitor({ store, now:()=>time, ping:async () => ms,
        run:async () => JSON.stringify({ connected, gateway:connected?'router':null, plugged:connected }),
        notifier:{notify:(_,message)=>messages.push(message)} });
    async function step(n) { while(n--) { await red.tick(); time+=60000; } }
    await step(1);
    ms = null;
    connected = false;
    await step(2);
    assert.ok(!red.events().some(e=>e.kind==='internet_caido'));
    await step(5);
    connected = true;
    ms = 160;
    await step(5);
    const events = red.events();
    for (const kind of ['internet_vuelve','router_vuelve','adaptador_conectado','luz_vuelve'])
        assert.equal(events.find(e=>e.kind===kind).duration_ms,420000);
    assert.equal(events.filter(e=>e.kind==='latencia_alta').length,1);
    assert.equal(messages.length,2);
    assert.deepEqual(messages[0].profiles,['owner']);
    assert.match(messages[1].body,/7 min/);
});

test('el router cuenta como caído al tercer minuto seguido sin responder, no por un ping perdido', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    let time = 0, router = 3;
    const red = createRedMonitor({ store, now:()=>time, run:async () => '{"gateway":"router","connected":true}',
        ping:async host => host === 'router' ? router : 12 });
    async function step(n) { while(n--) { await red.tick(); time+=60000; } }
    await step(1);
    router = null; await step(1);
    router = 3; await step(1);
    assert.ok(!red.events().some(e=>e.kind==='router_caido'));     // un minuto sin respuesta y volvió: nada
    router = null; await step(3);
    const caida = red.events().find(e=>e.kind==='router_caido');
    assert.equal(caida.ts, 180000);                                // desde el primer minuto sin respuesta
    router = 3; await step(1);
    assert.equal(red.events().find(e=>e.kind==='router_vuelve').duration_ms, 180000);
});

test('pérdida, variación y respaldo de internet',async t=>{
    const store = openStore(':memory:');
    t.after(()=>store.db.close());
    const samples=[10,20,null,10];
    const red=createRedMonitor({store,run:async()=>'{"gateway":"router"}',
        ping:async host=>host==='router'?samples.shift():host==='8.8.8.8'?5:null});
    await red.tick();
    assert.equal(red.snapshot().online,true);
    assert.deepEqual(red.snapshot().router,{mean:13.3,jitter:10,loss:25});
});

test('rutas privadas y prueba de velocidad exclusiva con límite de tráfico',async t=>{
    const store=openStore(':memory:');
    let release, entered, bytes=0, time=0;
    const started=new Promise(r=>entered=r);
    const wait=new Promise(r=>release=r);
    const red=createRedMonitor({ store, now:()=>time, ping:async()=>8,
        completaCfg:{ conexiones:2, ms:1000, calentamiento:0, bajadaMax:1e6, subidaMax:5e5, trozo:5e5, trozoSubida:2.5e5 }, fetchImpl:async (url,options)=>{
        entered();
        await wait;
        const size=options.body?.length ?? Number(new URL(url).searchParams.get('bytes'));
        bytes+=size;
        time+=10;
        return { ok:true, arrayBuffer:async()=>({byteLength:size}) };
    } });
    const env={ APP_SECRET:'testing', TAILSCALE_USER:'owner@example.org', TAILSCALE_MEMBER:'member@example.org', TAILSCALE_HOST:'test.ts.net' };
    const app=createApp({store,env,red,sistema:{snapshot:async()=>({}),history:()=>[]}});
    const srv=createServer(app.handle);
    await new Promise(r=>srv.listen(0,'127.0.0.1',r));
    t.after(()=>{release();srv.close();store.db.close()});
    const device=deviceCookies(store);
    const setup=await fetch('http://127.0.0.1:'+srv.address().port+'/api/auth/setup',{
        method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({user:'local',password:'solo-pruebas-123'})});
    assert.equal(setup.status,200);
    const session=setup.headers.get('set-cookie').split(';')[0];
    function request(who,path,body){
        return fetch('http://127.0.0.1:'+srv.address().port+'/api/'+path,{
            method:path.endsWith('velocidad')?'POST':'GET', body:JSON.stringify(body),
            headers:{'content-type':'application/json',cookie:withDevice(session,device(who)),
                'tailscale-user-login':who+'@example.org','x-forwarded-for':who==='owner'?'100.65.0.1':'100.65.0.2','x-forwarded-host':'test.ts.net'}});
    }
    const ajuste = 'sistema/velocidad';
    assert.equal((await request('member',ajuste,{activa:false})).status,403);
    assert.equal((await request('owner',ajuste,{activa:'no'})).status,400);
    assert.deepEqual(await (await request('owner',ajuste,{activa:false})).json(),{activa:false});
    time += 3600000;
    assert.equal(red.puedeMedir(),false);
    await request('owner',ajuste,{activa:true});
    time += 3599999;
    assert.equal(red.puedeMedir(),false);
    time++;
    assert.equal(red.puedeMedir(),true);
    for(const path of ['sistema','red','red/eventos?dias=30','red/velocidad']){
        assert.equal((await request('member',path)).status,403);
        if(!path.endsWith('velocidad')) assert.equal((await request('owner',path)).status,200);
    }
    const pending=request('owner','red/velocidad');
    await Promise.race([started,pending.then(r=>assert.fail('Respuesta anticipada '+r.status))]);
    assert.equal((await request('owner','red/velocidad')).status,409);
    release();
    assert.equal((await pending).status,200);
    // «Medir ahora» hace la prueba completa y respeta los topes de tráfico
    // como mucho el tope más una petición en curso por conexión (con fetch real esas se cancelan)
    assert.ok(bytes<=1e6+2*5e5+5e5+2*2.5e5,'tráfico '+bytes);
    const hecha=red.snapshot().speeds[0];
    assert.equal(hecha.completa,true);
    assert.equal(hecha.conexiones,2);
    assert.equal(hecha.latency,8);
    assert.equal(hecha.latencyLoaded,8);
    assert.equal(hecha.datosMB,2);
});

test('arranque, depuración a los 90 días y recuperación de un corte anterior', async t => {
    const store = openStore(':memory:');
    const day = 86400000, ts = 100*day;
    const insert = store.db.prepare('INSERT INTO net_event(ts,kind) VALUES (?,?)');
    insert.run(ts-91*day,'router_caido');
    insert.run(ts-9*day,'latencia_alta');
    insert.run(ts-300000,'internet_caido');
    store.setSetting('red:ultimo',ts-120000);
    const red = createRedMonitor({store, now:()=>ts, ping:async()=>10, run:async()=>'{}'});
    t.after(()=>{ red.stop(); store.db.close(); });
    red.start();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(red.events().find(e=>e.kind==='servidor_arranca').duration_ms,120000);
    assert.equal(red.events().find(e=>e.kind==='internet_vuelve').duration_ms,300000);
    assert.equal(red.events().length,3);
    assert.equal(red.events(30).length,4);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM net_event').get().n,4);
});

test('se conservan solo las 30 últimas mediciones y se libera el bloqueo tras un error', async t => {
    const store = openStore(':memory:');
    t.after(()=>store.db.close());
    let ts=0;
    store.setSetting('red:velocidad',Array.from({length:30},(_,i)=>({ts:-i})));
    const red=createRedMonitor({store, now:()=>ts, ping:async()=>1,fetchImpl:async()=>{
        if (!ts++) throw Error();
        return {ok:true,arrayBuffer:async()=>({byteLength:250000})};
    }});
    await assert.rejects(red.speed());
    assert.equal(red.busy(),false);
    await red.speed();
    assert.equal(red.snapshot().speeds.length,30);
    assert.equal(red.snapshot().speeds.at(-1).ts,-28);
});

test('historial de la red: resumen cada 5 minutos, cortes por día y patrón por hora', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const base = Date.UTC(2026, 11, 14, 15); // 10:00 en Panamá
    let time = base, ms = 20;
    const red = createRedMonitor({ store, now:()=>time, ping:async () => ms,
        run:async () => JSON.stringify({ connected:true, gateway:'router', plugged:true }) });
    for (let i = 0; i < 16; i++) { if (i === 8) ms = null; if (i === 13) ms = 30; await red.tick(); time += 60000; }
    const h = red.historial('24h');
    assert.equal(h.rango, '24h');
    assert.ok(h.muestras >= 2);
    assert.equal(h.puntos[0].internet, 20);
    assert.ok(h.puntos.some(p => p.offline > 0));
    const lunes10 = h.patron.internet.dias[0][10]; // lunes 14-dic, 10 a. m.
    assert.ok(lunes10 >= 20 && lunes10 <= 30);
    assert.equal(h.patron.internet.dias[0][9], null);
    assert.equal(h.cortes.length, 1);
    assert.equal(h.cortes[0].fecha, '2026-12-14');
    assert.equal(h.cortes[0].internet, 1);
    assert.equal(red.historial('otro').rango, '24h');
});

test('prueba completa: varias conexiones, sin contar el arranque y medida en el tiempo útil', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    let time = 0, conexiones = 0, abiertas = 0;
    const red = createRedMonitor({ store, now:()=>time, ping:async()=>5,
        completaCfg:{ conexiones:3, ms:1000, calentamiento:500, bajadaMax:1e9, subidaMax:1e9, trozo:1e6, trozoSubida:4e4 },
        fetchImpl:async (url, options) => {
            if (options.method === 'POST') { time += 100; return { ok:true, arrayBuffer:async()=>new ArrayBuffer(0) }; }
            conexiones++; abiertas++;
            let quedan = 10;
            return { ok:true, body:{ getReader:() => ({ read:async () => {
                if (options.signal.aborted) { abiertas--; throw Object.assign(Error('abortado'),{ name:'AbortError' }); }
                if (!quedan--) { abiertas--; return { done:true }; }
                time += 100;
                return { done:false, value:new Uint8Array(1e5) };
            } }) } };
        } });
    const r = await red.speed({ completa:true });
    assert.equal(r.completa, true);
    assert.ok(conexiones >= 3);
    // 3 conexiones; cada lectura avanza el reloj común 100 ms con 100 kB: 3 × 8 Mbps entre todas, contando solo después del arranque
    assert.ok(r.down > 0 && r.down <= 8.1, 'bajada ' + r.down);
    assert.ok(r.up > 0, 'subida ' + r.up);
    assert.equal(red.busy(), false);
    assert.equal(red.snapshot().speeds[0].ts, r.ts);
});
