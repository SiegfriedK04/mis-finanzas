import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {openStore} from '../server/db.mjs';
import {createApp} from '../server/api.mjs';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';

async function setup(t){
    const store=openStore(':memory:');
    const env={APP_SECRET:'testing',TAILSCALE_USER:'owner@example.org',TAILSCALE_MEMBER:'member@example.org',HOME_EMAIL:'home@example.org',TAILSCALE_HOST:'test.ts.net'};
    const app=createApp({store,env,assistant:{ask:async()=>({answer:'Answer'})}});
    const srv=createServer(app.handle);
    await new Promise(r=>srv.listen(0,'127.0.0.1',r));
    t.after(()=>{srv.close();store.db.close()});
    const base='http://127.0.0.1:'+srv.address().port+'/api/';
    let cookie='';
    const device=deviceCookies(store);
    async function request(who,path,method='GET',body,extra={}){
        const headers={'content-type':'application/json',cookie:withDevice(cookie,who&&device(who)),...(who?{'tailscale-user-login':who+'@example.org','x-forwarded-for':who==='owner'?'100.65.0.1':'100.65.0.2','x-forwarded-host':'test.ts.net'}:{}),...extra};
        const res=await fetch(base+path,{method,headers,body:JSON.stringify(body)});
        if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
        return {status:res.status,body:await res.json()};
    }
    const a={user:'local',password:'testing-only-123'};
    assert.equal((await request('owner','auth/setup','POST',a)).status,403);
    assert.equal((await request(null,'auth/setup','POST',a)).status,200);
    assert.equal((await request('member','auth/login','POST',a)).status,403);
    return {store,request,base};
}
test('allowlist, recovery, profile isolation, device revocation and least privilege',async t=>{
    const {request}=await setup(t);
    for(const id of ['home','uninvited'])assert.equal((await request(id,'summary')).status,401);
    assert.equal((await request('member','summary','GET',undefined,{'x-forwarded-host':'another.test'})).status,421);
    assert.equal((await request('member','summary','GET',undefined,{'x-casita-profile':'owner'})).status,401);
    const owner=(await request('owner','auth/state')).body,member=(await request('member','auth/state')).body;
    assert.equal(owner.admin,true);assert.equal(member.admin,false);
    assert.ok(owner.personId && member.personId && member.personId!==owner.personId);
    assert.equal((await request('member','profile','PATCH',{admin:true})).status,400);
    assert.equal((await request('owner','profile','PATCH',{views:{gastos:true},primary:'#007aff'})).status,200);
    assert.deepEqual((await request('member','auth/state')).body.preferences,{});
    for(const path of ['security','network/private/list','network/content','network/connect','devices/connect','settings','gmail','assistant/model']){
        assert.equal((await request('member',path,'POST',{})).status,403,path);
    }
    for (const path of ['network/private', 'network/content']) {
        assert.equal((await request('member', path)).status, 403);
    }
    assert.equal((await request('member','home/today')).status,200);
    assert.equal((await request('member','home/dns')).status,200);
    assert.equal((await request('member','home/devices')).status,200);
    const admin=body=>request('owner','security','POST',{confirmed:true,...body});
    await admin({permissions:{dns:true,enabled:true,integrations:false}});
    assert.equal((await request('member','auth/state')).body.dns,true);
    for (const path of ['network/private', 'network/content']) {
        assert.equal((await request('member', path)).status, 200);
    }
    assert.equal((await request('member','network/private','DELETE',{})).status,403);
    await admin({device:member.session,blocked:true});
    assert.equal((await request('member','summary')).status,401);
    await admin({device:member.session,blocked:false});
    assert.equal((await request('member','summary')).status,200);
    const local=(await request(null,'auth/state')).body;
    await admin({device:local.session,blocked:true,local:true});
    assert.equal((await request(null,'summary')).status,401);
    assert.equal((await request('owner','summary')).status,200);
});
test('private events, tasks, alerts and chat stay with their author across entry points',async t=>{
    const {request,store}=await setup(t);
    const date=new Date().toLocaleDateString('en-CA');
    const id=store.saveProject({name:'Compartido',target_amount:100});
    const body={title:'Solo para mí',date,due_date:date,isPrivate:true,project_id:id};
    const event=await request('member','agenda/events','POST',body);
    const task=await request('member','projects/'+id+'/tasks','POST',body);
    assert.equal(task.status,200);assert.equal(event.status,200);
    assert.equal((await request('member','agenda')).body.events.length,2);
    assert.equal((await request('owner','agenda')).body.events.length,0);
    assert.equal((await request('owner','projects/'+id)).body.tasks.length,0);
    assert.equal((await request('owner','summary')).body.alerts.count,0);
    assert.equal((await request('owner','home/today')).body.events.length,0);
    assert.equal(store.openTasks().length,0);
    for(const path of ['tasks/'+task.body.id,'agenda/events/event/'+event.body.id,'agenda/events/task/'+task.body.id])
        assert.notEqual((await request('owner',path,'PATCH',{...body,isPrivate:false})).status,200);
    await request('owner','agenda/events/event/'+event.body.id,'DELETE',{});
    assert.equal((await request('member','agenda')).body.events.length,2);
    await request('member','assistant/ask','POST',{question:'private'});
    assert.equal((await request('owner','assistant/history')).body.length,0);
    assert.equal((await request('member','assistant/history')).body.length,2);
});
test('extra income counts once and matched receipts keep origin and become fixed',t=>{
    const s=openStore(':memory:');t.after(()=>s.db.close());
    const date='2027-03-05',month='2027-03';
    s.asProfile('member',()=>{
        s.addIncome({name:'Extra',amount:200,date});
        const bill=s.saveRecurring({name:'Internet',amount:40,next_due:date,cadence:'monthly',kind:'bill'});
        const id=s.addExpense({vendor:'Internet',amount:40,date,source:'email',status:'draft'});
        const row=s.updateExpense(id,{status:'confirmed'});
        assert.equal(row.recurring_id,bill);assert.equal(row.source,'email');assert.equal(row.updated_by,'member');
        const result=s.summary(month);
        assert.equal(result.incomesExpected,200);assert.equal(result.fixedPaid,40);assert.equal(result.variableSpent,0);
        assert.equal(result.cashAvailable,160);assert.equal(result.scheduledRecurring,0);
        assert.throws(()=>s.payRecurring(bill,{due:date,date}),/vencimiento/);
    });
});
test('equipos: solicitudes con tope, tres códigos malos cancelan y la miembro no reinstala la TV',async t=>{
    const {store,request,base}=await setup(t);
    assert.equal((await request('member','devices/tv/gallery','POST',{})).status,403);
    // 12 solicitudes falsas de la cuenta de Gabriel: quedan como mucho 10 abiertas
    const pendingRows=()=>store.db.prepare('SELECT COUNT(*) n FROM hub_access WHERE approved=0').get().n;
    const asked=[];
    for(let i=0;i<12;i++)asked.push({body:await (await fetch(base+'auth/state',{headers:{'tailscale-user-login':'owner@example.org','x-forwarded-host':'test.ts.net'}})).json()});
    assert.ok(asked.every(r=>r.body.pending&&/^\d{4}$/.test(r.body.pending.code)));
    assert.ok(pendingRows()<=10);
    const row=store.db.prepare('SELECT id,code FROM hub_access WHERE approved=0 ORDER BY created DESC').get();
    const wrong=row.code==='0000'?'1111':'0000';
    for(let i=0;i<3;i++)assert.equal((await request('owner','security','POST',{confirmed:true,approve:row.id,code:wrong})).status,400);
    assert.equal(store.db.prepare('SELECT 1 FROM hub_access WHERE id=?').get(row.id),undefined);
    // la miembro no puede aprobar equipos
    const other=store.db.prepare('SELECT id,code FROM hub_access WHERE approved=0').get();
    assert.equal((await request('member','security','POST',{confirmed:true,approve:other.id,code:other.code})).status,403);
});
