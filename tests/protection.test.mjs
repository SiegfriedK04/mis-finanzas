import test from 'node:test';
import { enrollDevice } from '../server/household.mjs';
import assert from 'node:assert/strict';
import {createProtection,monthlyUsage} from '../server/protection.mjs';
import {openStore} from '../server/db.mjs';
import {createApp} from '../server/api.mjs';
import {createServer} from 'node:http';

test('private browser feed requires an authorized session, reflects toggles and rejects unsafe entries',async t=>{
    const store=openStore(':memory:');
    const app=createApp({store,env:{APP_SECRET:'test',TAILSCALE_USER:'owner@example.org'}});
    const srv=createServer(app.handle);
    await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
    t.after(()=>{srv.close();store.db.close()});
    const base='http://127.0.0.1:'+srv.address().port+'/api/';
    const headers={'content-type':'application/json','tailscale-user-login':'owner@example.org',cookie:enrollDevice(store.db,{login:'owner@example.org',profile:'owner'})};
    const post=(path,body)=>fetch(base+path,{method:'POST',headers:path==='auth/setup'?{'content-type':'application/json'}:headers,body:JSON.stringify(body)});
    const feed=()=>fetch(base+'network/casita.txt',{headers});
    assert.equal((await feed()).status,401);
    assert.equal((await post('auth/setup',{user:'test',password:'una-clave-larga'})).status,200);
    assert.equal((await fetch(base+'network/casita.txt')).status,401);
    const res=await feed();
    assert.match(res.headers.get('content-type'),/text\/plain/);
    assert.match(await res.text(),/footer\.js/);
    const data=await (await fetch(base+'network/content',{headers})).json();
    assert.equal(data.rules.length,7);
    assert.equal(data.feedUrl,null,'sin TAILSCALE_HOST no se inventa una dirección');
    for(const text of ['||a.com^\n! Redirect: other','example.org##+js(foo)','! Expires: 0','||*^','example.com##div:has(body)']){
        assert.equal((await post('network/content',{...data,rules:[{text,enabled:true}]})).status,400);
    }
    data.rules[0].enabled=false;
    assert.equal((await post('network/content',data)).status,200);
    assert.equal((await post('network/content',data)).status,400);
    const updated=await (await feed()).text();
    assert.doesNotMatch(updated,/footer\.js/);
    assert.match(updated,/humanOverlay/);
});
test('private DNS protects credentials, aggregates stats and preserves unrelated server settings',async t=>{
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    const key='fake-test-credential';
    const settings={protection_enabled:true,filter_lists_settings:{enabled:true,filter_list:[{filter_id:'1',enabled:true},{filter_id:'2',enabled:true}]}};
    const service=createProtection({store,secret:'testing',fetchImpl:async(url,opts)=>{
        assert.equal(opts.headers.Authorization,'ApiKey '+key);
        assert.equal(opts.redirect,'error');
        const path=url.split('oapi/v1/')[1];
        if(path==='dns_servers')return Response.json([{id:'a',name:'Test',default:true,settings}]);
        if(path==='account/limits')return Response.json({requests:{used:12,limit:100}});
        if(path==='filter_lists')return Response.json([{name:'Ads',filter_id:'1'}]);
        if(path.startsWith('stats/time?'))return Response.json({stats:[{value:{queries:10,blocked:2}},{value:{queries:2,blocked:1}}]});
        assert.equal(path,'dns_servers/a/settings');
        assert.equal(opts.method,'PUT');
        const body=JSON.parse(opts.body);
        assert.deepEqual(Object.keys(body),['filter_lists_settings']);
        settings.filter_lists_settings.filter_list=body.filter_lists_settings.filter_list;
        return new Response(null,{status:204});
    }});
    await service.connect({key});
    const data=await service.cloud();
    assert.ok(!JSON.stringify([data,store.getSetting('privateDNS')]).includes(key));
    assert.equal(data.limits.percent,12);
    assert.deepEqual(data.totals,{queries:12,blocked:3});
    const change={id:'1',revision:data.revision,enabled:false};
    await assert.rejects(service.toggle(change));
    const updated=await service.toggle({...change,confirmed:true});
    assert.deepEqual(updated.lists.map(x=>x.enabled),[false,true]);
    await assert.rejects(service.toggle({...change,confirmed:true}));
    service.disconnect();
    assert.deepEqual(await service.cloud(),{configured:false});
});

test('monthly requests use Panama calendar boundaries and keep quota separate from DNS blocking',()=>{
    const now=new Date('2027-01-01T04:59:59Z');
    assert.deepEqual(monthlyUsage({used:17000,limit:300000},now),{
        used:17000,limit:300000,percent:5.67,remaining:283000,renewal:'2027-01-01',at:now.getTime()
    });
    const next=monthlyUsage({used:0,limit:300000},new Date('2027-01-01T05:00:00Z'));
    assert.equal(next.renewal,'2027-02-01');
    assert.equal(next.percent,0);
    assert.equal(monthlyUsage({used:101,limit:100}).remaining,0);
    for(const invalid of [undefined,{used:1,limit:0},{used:-4,limit:1},{limit:300000}])
        assert.equal(monthlyUsage(invalid),null);
});
