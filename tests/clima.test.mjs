import test from 'node:test';
import assert from 'node:assert/strict';
import { crearClima } from '../server/asistente/clima.mjs';

test('Clima histórico por coordenadas sin el mes del viaje, con caché de 30 días', async ()=>{
    let n=0, reloj=0;
    const clima = crearClima({now:()=>reloj,fetchImpl:async url=>{
        n++;
        assert.equal(url.hostname,'archive-api.open-meteo.com');
        assert.equal(url.searchParams.get('latitude'),'40');
        assert.doesNotMatch(url.href,/2028|privado/);
        return Response.json({daily:{time:['2023-07-01','2023-07-02','2024-07-01','2024-08-01'],
            temperature_2m_min:[12,14,16,20],temperature_2m_max:[20,22,24,30],precipitation_sum:[10,12,8,4]}});
    }});
    const lugar = {lat:40,lon:-74,nombre:'privado'};
    const r = await clima(lugar,'2028-07');
    assert.deepEqual([r.minC,r.maxC,r.lluviaMm],[14,22,15]);
    reloj+=29*864e5;
    assert.equal((await clima(lugar,'2028-08')).minC,20);
    assert.equal(n,1);
    reloj+=864e5;
    await clima(lugar,'2028-07');
    assert.equal(n,2);
});
test('Sin red o con datos incompletos no inventa clima',async()=>{
    for (const fetchImpl of [async()=>{throw Error('sin red')},async()=>Response.json({daily:{}}),async()=>new Response('',{status:500})])
        assert.equal(await crearClima({fetchImpl})({lat:40,lon:-74},'2027-07'),null);
});
