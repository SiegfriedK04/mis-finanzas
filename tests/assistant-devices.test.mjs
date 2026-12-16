import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createThinQ } from '../server/thinq.mjs';

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('Ollama assistant receives calculated context and validates structured answers', async () => {
    const store = openStore(':memory:'), supermarket = store.categoryByName('Supermercado').id;
    store.setSetting('ollama:activo', true);
    store.setBudget(supermarket, 500);
    store.addExpense({ date: '2026-12-02', amount: 120, vendor: 'PriceSmart', category_id: supermarket });
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
        calls.push({ url, options });
        if (url.endsWith('/api/tags')) { return reply({ models: [{ name: 'qwen3:4b' }] }); }
        const payload = JSON.parse(options.body);
        assert.equal(payload.model, 'qwen3:4b');
        assert.equal(payload.think, false);
        assert.match(payload.messages[1].content, /"total":120/);
        assert.match(payload.messages[1].content, /"remaining_days":/);
        return reply({ message: { content: JSON.stringify({ answer: 'Has utilizado parte del presupuesto de supermercado.', evidence: ['$120 gastados de $500'], recommendations: ['Mantén el ritmo actual.'], caveat: null }) } });
    };
    const assistant = createOllamaAssistant({ store, fetchImpl });
    assert.equal((await assistant.status()).ok, true);
    const result = await assistant.ask({ question: '¿Vale la pena cambiar de supermercado este mes?', month: '2026-12' });
    assert.equal(result.answer, 'Has utilizado parte del presupuesto de supermercado.');
    assert.deepEqual(result.evidence, ['$120 gastados de $500']);
    assert.equal(calls.length, 2);
});

test('opening the assistant only checks Ollama and never starts repeated terminal processes', async () => {
    const store = openStore(':memory:');
    store.setSetting('ollama:activo', true);
    let starts = 0, online = false;
    const assistant = createOllamaAssistant({
        store,
        startService: () => { starts++; online = true; return true; },
        fetchImpl: async () => online ? reply({ models: [{ name: 'qwen3:4b' }] }) : Promise.reject(new Error('Ollama apagado')),
    });
    const passive = await assistant.status();
    assert.equal(passive.ok, false);
    assert.equal(starts, 0);
    const started = await assistant.status({ start: true });
    assert.equal(started.ok, true);
    assert.equal(starts, 1);
});

test('assistant prepares and confirms today payments without Ollama', async () => {
    const store = openStore(':memory:'), today = new Date().toLocaleDateString('en-CA');
    store.saveRecurring({ kind: 'bill', name: 'Agua', amount: 25, cadence: 'monthly', next_due: today });
    store.saveRecurring({ kind: 'bill', name: 'Internet', amount: 60, cadence: 'monthly', next_due: today });
    const assistant = createOllamaAssistant({ store, fetchImpl: async () => { throw new Error('Ollama apagado'); } });
    const preview = await assistant.ask({ question: 'Marca todos los pagos de hoy como pagados.', month: today.slice(0, 7) });
    assert.equal(preview.model, 'Acción local');
    assert.equal(preview.action.count, 2);
    assert.equal(preview.action.total, 85);
    const result = store.payRecurringToday();
    assert.equal(result.count, 2);
    assert.equal(store.expenses({ month: today.slice(0, 7) }).filter(x => x.source === 'recurring').length, 2);
});

test('assistant answers upcoming payments and prepares safe local changes without Ollama', async () => {
    const store=openStore(':memory:'), today=new Date().toLocaleDateString('en-CA'), soon=new Date(Date.now()+3*86400e3).toLocaleDateString('en-CA');
    store.saveRecurring({kind:'bill',name:'Internet',amount:60,cadence:'monthly',next_due:soon});
    const projectId=store.saveProject({name:'Pintar sala',target_amount:100,deadline:soon,priority:'medium',status:'active'});
    store.saveTask({project_id:projectId,title:'Comprar pintura',status:'pending',priority:'medium'});
    const assistant=createOllamaAssistant({store,fetchImpl:async()=>{throw new Error('Ollama apagado')},startService:null});
    const upcoming=await assistant.ask({question:'¿Qué pagos están próximos a vencer?',month:today.slice(0,7)});
    assert.equal(upcoming.model,'Casita');
    assert.match(upcoming.evidence[0],/Internet/);
    const expense=await assistant.ask({question:'Registra un gasto de $10 por hamburguesa',month:today.slice(0,7)});
    assert.equal(expense.action.type,'create_expenses');
    assert.equal(expense.action.items[0].amount,10);
    const task=await assistant.ask({question:'Marca la tarea comprar pintura como completada',month:today.slice(0,7)});
    assert.equal(task.action.type,'complete_task');
});

test('LG ThinQ keeps its token sealed and lists device states', async () => {
    const store = openStore(':memory:'), calls = [];
    const apiFactory = (token, country, clientId) => {
        calls.push({ token, country, clientId });
        return {
            asyncGetDeviceList: async () => ({ status:200, body:[{ deviceId:'washer-1', alias:'Lavadora', deviceInfo:{ deviceType:'DEVICE_WASHER', modelName:'WM-TEST' } }] }),
            asyncGetDeviceStatus: async id => ({ status:200, body:{ runState:{ currentState:'POWER_OFF' }, timer:{ remainMinute:0 }, id } }),
            asyncGetDeviceProfile: async () => ({ status:200, body:{ property:{} } }),
        };
    };
    const thinq = createThinQ({ store, secret:'test-secret', apiFactory, discoverLocal:async()=>[{ id:'webos:test', name:'TV sala', model:'43UA8000', type:'DEVICE_TV', type_name:'Televisor webOS', source:'local', online:true, state:'En línea', readings:[], actions:[] }] });
    await thinq.connect({ token:'thinqpat_abcdefghijklmnopqrstuvwxyz1234567890', country:'PA' });
    assert.equal(JSON.stringify(store.getSetting('thinQ')).includes('abcdefghijklmnopqrstuvwxyz'), false);
    assert.equal((await thinq.status()).ok, true);
    const devices = await thinq.entities();
    assert.equal(devices[0].name, 'Lavadora');
    assert.equal(devices[0].state, 'Apagado');
    assert.equal(devices[0].type_name, 'Lavadora');
    assert.equal(devices[1].name, 'TV sala');
    assert.equal(calls.at(-1).country, 'PA');
});

test('LG ThinQ exposes only profile-approved air conditioner controls', async () => {
    const store=openStore(':memory:'), controls=[];
    const profile={ property:{ operation:{ airConOperationMode:{ value:{ w:['POWER_ON','POWER_OFF'] } } }, temperature:{ targetTemperature:{ value:{ w:{ min:16,max:30,step:0.5 } } } }, airConJobMode:{ currentJobMode:{ value:{ w:['COOL','FAN'] } } }, airFlow:{ windStrength:{ value:{ w:['LOW','MID','HIGH'] } } } } };
    const apiFactory=()=>({
        asyncGetDeviceList:async()=>({status:200,body:[{deviceId:'ac-1',alias:'Ultron',deviceInfo:{deviceType:'DEVICE_AIR_CONDITIONER',modelName:'RAC'}}]}),
        asyncGetDeviceStatus:async()=>({status:200,body:{operation:{airConOperationMode:'POWER_ON'},temperature:{currentTemperature:27,targetTemperature:25},airConJobMode:{currentJobMode:'COOL'},airFlow:{windStrength:'MID'}}}),
        asyncGetDeviceProfile:async()=>({status:200,body:profile}),
        asyncPostDeviceControl:async(id,payload)=>{controls.push({id,payload});return {status:200,body:{}};},
    });
    const thinq=createThinQ({store,secret:'test-secret',apiFactory,discoverLocal:async()=>[]});
    await thinq.connect({token:'thinqpat_abcdefghijklmnopqrstuvwxyz1234567890',country:'PA'});
    const [device]=await thinq.entities();
    assert.equal(device.state,'Encendido');
    assert.deepEqual(device.actions.map(action=>action.id),['power','temperature','mode','fan']);
    await assert.rejects(thinq.act({entity_id:'ac-1',action:'power',value:'POWER_OFF'}),/Confirma/);
    await thinq.act({entity_id:'ac-1',action:'temperature',value:24.5,confirmed:true});
    assert.deepEqual(controls[0].payload,{temperature:{targetTemperature:24.5}});
    const rechazo = await thinq.act({entity_id:'ac-1',action:'temperature',value:50,confirmed:true});
    assert.equal(rechazo.motivo, 'valor');
    assert.match(rechazo.detalle, /no está disponible/);
});

test('LG ThinQ rejects invalid tokens and reports authentication errors', async () => {
    const store = openStore(':memory:');
    const thinq = createThinQ({ store, secret:'test-secret', apiFactory:() => ({ asyncGetDeviceList:async()=>({ status:401, errorCode:'1103', errorMessage:'invalid' }) }), discoverLocal:async()=>[] });
    await assert.rejects(thinq.connect({ token:'short', country:'PA' }), /token personal válido/);
    await assert.rejects(thinq.connect({ token:'thinqpat_abcdefghijklmnopqrstuvwxyz1234567890', country:'PA' }), /no es válido/);
});

test('webOS migration collapses old and current identifiers for the same television', async () => {
    const store=openStore(':memory:');
    store.setSetting('webOsDevices',[
        {id:'webos:old-usn',name:'LG webOS TV UA8000PSB',model:'43UA8000PSB',address:'192.168.0.12',type:'DEVICE_TV',type_name:'Televisor webOS',source:'local'},
        {id:'webos:second-old-id',name:'LG webOS TV UA8000PSB',model:'43UA8000PSB',address:'192.168.0.12',type:'DEVICE_TV',type_name:'Televisor webOS',source:'local'},
    ]);
    const apiFactory=()=>({asyncGetDeviceList:async()=>({status:200,body:[]})});
    const remote={act:async()=>{},apps:async()=>[]};
    const thinq=createThinQ({store,secret:'test-secret',apiFactory,remote,discoverLocal:async()=>[{id:'webos:stable',name:'LG webOS TV UA8000PSB',model:'43UA8000PSB',address:'192.168.0.12',type:'DEVICE_TV',type_name:'Televisor webOS',source:'local',online:true,state:'En línea',readings:[],actions:[]}]});
    await thinq.connect({token:'thinqpat_abcdefghijklmnopqrstuvwxyz1234567890',country:'PA'});
    const devices=await thinq.entities();
    assert.equal(devices.length,1);
    assert.equal(devices[0].id,'webos:stable');
    assert.equal(store.getSetting('webOsDevices').length,1);
    await thinq.act({entity_id:'webos:stable',action:'volume_up',confirmed:true});
});

test('paired TV stays controllable without multicast or ThinQ, and wake waits for real power',async t=>{
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    const tv={id:'webos:sala',source:'local',type:'DEVICE_TV',address:'192.168.0.12',mac:'001122334455'};
    store.setSetting('webOsDevices',[tv]);
    store.setSetting('webOsClientKeys',{[tv.address]:'test'});
    store.setSetting('webOsLauncherAutoStart',{[tv.id]:true});
    let state='off',wakes=0,calls=0,advertised=false;
    const thinq=createThinQ({store,secret:'test',discoverLocal:async()=>advertised?[tv]:[],
        lookupMac:async()=>null,wake:async()=>{wakes++},
        remote:{powerState:async address=>{assert.equal(address,tv.address);calls++;return state}}});
    const before=await thinq.overview();
    assert.equal(before.cloudAvailable,false);
    assert.equal(before.devices[0].state,'Apagado');
    await thinq.act({entity_id:tv.id,confirmed:true,action:'power_on'});
    assert.equal(wakes,1);
    assert.equal((await thinq.tvStatus(tv.id)).online,false);
    state='on';
    const [device]=await thinq.entities();
    assert.equal(device.online,true);
    assert.equal(device.auto_launch,true);
    assert.equal(device.wake_available,true);
    assert.ok(device.actions.some(a=>a.id==='volume_up'));
    assert.ok(!('mac' in device));
    assert.equal(store.getSetting('webOsDevices')[0].mac,tv.mac);
    state='awake';
    assert.equal((await thinq.tvStatus(tv.id)).online,true);
    state='off';advertised=true;
    assert.equal((await thinq.entities())[0].online,false);
    advertised=false;state='unreachable';
    const previous=calls;
    const responses=await Promise.all([thinq.tvStatus(tv.id),thinq.tvStatus(tv.id)]);
    assert.equal(calls,previous+1);
    assert.ok(responses.every(d=>!d.online));
    await assert.rejects(thinq.tvStatus('192.168.0.9'),/disponible/);
    store.setSetting('webOsClientKeys',{});
    assert.equal((await thinq.tvStatus(tv.id)).online,false);
    assert.equal(calls,previous+1);
});

test('device overview recovers on the next authenticated read after a stale webOS socket', async t=>{
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    const tv={id:'webos:test',source:'local',address:'192.168.0.40'};
    store.setSetting('webOsDevices',[tv]);
    store.setSetting('webOsClientKeys',{[tv.address]:'test'});
    let calls=0,cloud=true;
    const thinq=createThinQ({store,secret:'test',discoverLocal:async()=>[],lookupMac:async()=>null,
        apiFactory:()=>({asyncGetDeviceList:async()=>{if(!cloud)throw Error('offline');return {status:200,body:[]}}}),
        remote:{powerState:async()=>{if(!calls++)throw Error('closed');return 'on'}}});
    await thinq.connect({token:'thinqpat_abcdefghijklmnopqrstuvwxyz1234567890'});
    cloud=false;
    const result=await thinq.overview();
    assert.equal(result.cloudAvailable,false);
    assert.equal(result.devices[0].online,true);
    assert.equal(calls,2);
});
