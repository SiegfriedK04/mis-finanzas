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
    const red=createRedMonitor({ store, now:()=>time, ping:async()=>8, fetchImpl:async (url,options)=>{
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
    function request(who,path){
        return fetch('http://127.0.0.1:'+srv.address().port+'/api/'+path,{
            method:path.endsWith('velocidad')?'POST':'GET',
            headers:{'content-type':'application/json',cookie:withDevice(session,device(who)),
                'tailscale-user-login':who+'@example.org','x-forwarded-for':who==='owner'?'100.65.0.1':'100.65.0.2','x-forwarded-host':'test.ts.net'}});
    }
    for(const path of ['sistema','red','red/eventos?dias=30','red/velocidad']){
        assert.equal((await request('member',path)).status,403);
        if(!path.endsWith('velocidad')) assert.equal((await request('owner',path)).status,200);
    }
    const pending=request('owner','red/velocidad');
    await Promise.race([started,pending.then(r=>assert.fail('Respuesta anticipada '+r.status))]);
    assert.equal((await request('owner','red/velocidad')).status,409);
    release();
    assert.equal((await pending).status,200);
    assert.equal(bytes,25000000);
    assert.equal(red.snapshot().speeds[0].latency,8);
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
