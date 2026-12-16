/** System Home cannot be changed on consumer webOS. This local observer launches once per confirmed wake. */
export function createAutoLauncher({ targets, powerState, launch, now=Date.now, offlineGrace=4000, retryWindow=20000 }) {
    const states=new Map();
    let running=false;
    async function tick(){
        if(running)return;
        running=true;
        try {
            const selected=targets(), enabled=new Set(selected.map(t=>t.id));
            for(const id of states.keys())if(!enabled.has(id))states.delete(id);
            await Promise.all(selected.map(async tv=>{
                let state=states.get(tv.id);
                if(!state||state.address!==tv.address){
                    state={address:tv.address,armed:false,offlineSince:null,wakeAt:null,launching:false,failures:0};
                    states.set(tv.id,state);
                }
                const result=await powerState(tv.address).catch(()=> 'unknown');
                if(result==='off'||result==='unreachable'){
                    state.offlineSince??=now();
                    state.wakeAt=null;
                    if(result==='off'||now()-state.offlineSince>=offlineGrace){state.armed=true;state.failures=0}
                    return;
                }
                if(result==='unknown'){state.offlineSince=null;return}
                state.offlineSince=null;
                if(result!=='on'||!state.armed)return;
                state.wakeAt??=now();
                if(now()-state.wakeAt>retryWindow||state.failures>=3){state.armed=false;return}
                // Recheck the saved opt-in before launching, in case it was changed during the network request.
                if(!targets().some(t=>t.id===tv.id&&t.address===tv.address))return;
                try {await launch(tv.address);state.armed=false;state.wakeAt=null;state.failures=0;}
                catch {state.failures++;}
            }));
        } finally {running=false;}
    }
    // Una orden de encendido ya es la señal de despertar: no hace falta haber visto la TV apagada.
    function armar(address){
        for(const tv of targets())if(tv.address===address){
            states.set(tv.id,{address,armed:true,offlineSince:null,wakeAt:null,launching:false,failures:0});
        }
    }
    return {tick, armar, waiting:()=>[...states.values()].some(s=>s.armed||s.offlineSince!==null)};
}
