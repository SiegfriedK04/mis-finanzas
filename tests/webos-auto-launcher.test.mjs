import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutoLauncher } from '../server/webos-auto-launcher.mjs';

test('auto launcher starts once after a real off-on transition and does not steal focus on restart', async()=>{
    let clock=0, power='on', enabled=true, launches=0;
    const tv={id:'tv1',address:'192.168.1.20'};
    const watcher=createAutoLauncher({targets:()=>enabled?[tv]:[],powerState:async()=>power,launch:async()=>{launches++},now:()=>clock});
    await watcher.tick(); await watcher.tick(); assert.equal(launches,0);
    power='unreachable';await watcher.tick();clock=3000;power='on';await watcher.tick();assert.equal(launches,0);
    clock=5000;power='unreachable';await watcher.tick();clock=15000;await watcher.tick();
    power='on';await watcher.tick();await watcher.tick();assert.equal(launches,1);
    power='unknown';await watcher.tick();power='on';await watcher.tick();assert.equal(launches,1);
    power='off';await watcher.tick();power='on';await watcher.tick();assert.equal(launches,2);
    enabled=false;power='off';await watcher.tick();power='on';await watcher.tick();assert.equal(launches,2);
});
test('automatic launcher retries only briefly while TV boots',async()=>{
    let clock=0,power='off',attempts=0;
    const watcher=createAutoLauncher({targets:()=>[{id:'tv',address:'192.168.1.20'}],powerState:async()=>power,launch:async()=>{attempts++;throw Error('not installed')},now:()=>clock});
    await watcher.tick();power='on';await watcher.tick();clock+=2500;await watcher.tick();clock+=2500;await watcher.tick();clock+=2500;await watcher.tick();
    assert.equal(attempts,3);
});
import {validateGallery} from '../server/tv-gallery.mjs';
test('gallery limits screen time options, image count and formats',()=>{
 const data={idleSeconds:60,gallery:['data:image/jpeg;base64,AAAA'],wallpaper:'',background:'aurora'};
 validateGallery(data);
 for(const change of [{idleSeconds:1},{gallery:Array(9).fill(data.gallery[0])},{wallpaper:'https://example.org'},{gallery:['data:image/svg+xml;base64,AAAA']}])assert.throws(()=>validateGallery({...data,...change}));
});
test('wake uses the fast polling cadence until the first successful launch',async()=>{
 let t=0,state='unreachable',calls=0;
 const w=createAutoLauncher({targets:()=>[{id:'tv',address:'192.168.1.20'}],powerState:async()=>state,launch:async()=>{calls++},now:()=>t});
 await w.tick();assert.equal(w.waiting(),true);t=4200;await w.tick();state='on';await w.tick();assert.equal(calls,1);assert.equal(w.waiting(),false);
});
