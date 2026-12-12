import test from 'node:test';
import assert from 'node:assert/strict';
import {createNetwork} from '../server/network.mjs';

test('network integration encrypts credentials, limits requests to local AdGuard and provides bounded pauses',async()=>{
    const settings=new Map(),requests=[];
    const store={getSetting:(key,def)=>settings.get(key)??def,setSetting:(key,val)=>settings.set(key,val)};
    const network=createNetwork({store,secret:'test-secret',discover:async()=>[],fetchImpl:async(url,opts)=>{
        requests.push({url,opts});
        const path=url.split('/control/')[1];
        const response=path==='status'?{protection_enabled:true,version:'test'}:path==='stats'?{num_dns_queries:10,num_blocked_filtering:3,top_clients:[{'192.168.0.2':10}],top_blocked_domains:[{'example.com':3}]}:path==='filtering/status'?{filters:[{id:1,name:'Test',enabled:true,rules_count:10}]}:{};
        return new Response(JSON.stringify(response),{status:200});
    }});
    assert.deepEqual(await network.status(),{configured:false});
    await network.connect({user:'owner',password:'secret-pass'});
    assert.ok(!JSON.stringify(settings.get('adGuardHome')).includes('secret-pass'));
    const status=await network.status();
    assert.equal(status.online,true);assert.equal(status.stats.blocked,3);assert.equal(status.filters[0].name,'Test');
    await assert.rejects(network.protection({enabled:false,minutes:999}),/pausa/);
    await network.protection({enabled:false,minutes:5});
    const request=requests.find(x=>x.url.endsWith('/protection'));assert.deepEqual(JSON.parse(request.opts.body),{enabled:false,duration:300000});
    assert.ok(requests.every(x=>x.url.startsWith('http://127.0.0.1:3080/control/')));
    assert.ok(!JSON.stringify(status).includes('secret-pass'));network.disconnect();assert.equal((await network.status()).configured,false);
});

test('LAN inventory merges names and restricts only the selected DNS client, preserving existing rules',async()=>{
    const values=new Map(),ip='192.168.0.15',key='11-22-33-44-55-66';
    const store={getSetting:(k,d)=>values.get(k)??d,setSetting:(k,v)=>values.set(k,v)};
    const filters={enabled:true,user_rules:['||example.com^']};
    const responses={status:{protection_enabled:true},stats:{top_clients:[{[ip]:5},{'192.168.0.1':1}]},
        clients:{auto_clients:[{ip,name:'Phone'},{ip:'192.168.0.20'},{ip:'192.168.0.18'}]},'filtering/status':filters};
    const n=createNetwork({store,secret:'test',discover:async()=>[{IPAddress:ip,LinkLayerAddress:key,active:true}],fetchImpl:async(url,options)=>{
        const path=url.split('/control/')[1];
        if(path==='filtering/set_rules')filters.user_rules=JSON.parse(options.body).rules;
        return Response.json(responses[path]||{});
    }});
    await n.connect({user:'test',password:'test'});
    const s=await n.status();
    assert.equal(s.devices.length,4);
    assert.equal(s.devices[0].name,'Phone');
    assert.equal(s.devices[0].count,5);
    assert.equal((await n.device({ip,key,name:'Sala'})).devices[0].name,'Sala');
    await assert.rejects(n.device({ip,key,blocked:true}));
    for(const address of ['192.168.0.1','192.168.0.20','8.8.8.8',ip])
        await assert.rejects(n.device({ip:address,key:address,blocked:true,confirmed:true}));
    assert.equal((await n.device({ip,key,blocked:true,confirmed:true})).devices[0].blocked,true);
    assert.equal(filters.user_rules.at(-1),'||*^$client='+ip);
    await n.device({ip,key,blocked:false,confirmed:true});
    assert.deepEqual(filters.user_rules,['||example.com^']);
});
