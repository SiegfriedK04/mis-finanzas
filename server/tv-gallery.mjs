import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root=fileURLToPath(new URL('../tv-launcher/',import.meta.url));
const cli=join(root,'tools/node_modules/@webos-tools/cli/bin');
const run=(...args)=>promisify(execFile)(process.execPath,args,{cwd:join(root,'..'),windowsHide:true,timeout:90000});
let pending=false;
export function validateGallery(data){
    const valid=v=>typeof v==='string'&&v.length<=2200000&&/^data:image[/](jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(v);
    if(!Array.isArray(data?.gallery)||data.gallery.length>8||!data.gallery.every(valid)||
        (data.wallpaper!==''&&!valid(data.wallpaper))||![0,30,60,120,300].includes(data.idleSeconds)||
        (data.hiddenPhotos!==undefined&&(!Array.isArray(data.hiddenPhotos)||!data.hiddenPhotos.every(i=>Number.isInteger(i)&&i>=0&&i<data.gallery.length)))||typeof data.background!=='string'||data.background.length>150)throw new Error('Revisa las imágenes y el intervalo del fondo.');
}
export async function applyGallery(data){
    validateGallery(data);
    if(pending)throw new Error('Ya se está actualizando la TV.');
    pending=true;
    const file=join(root,'personal-config.json'), temp=join(root,'build-gallery-'+randomUUID()+'.json');
    try {
        const config=JSON.parse(await readFile(file,'utf8'));
        Object.assign(config,{gallery:data.gallery,hiddenPhotos:data.hiddenPhotos||[],wallpaper:data.wallpaper,background:data.background,idleSeconds:data.idleSeconds,revision:randomUUID()});
        await writeFile(temp,JSON.stringify(config),{flag:'wx'});
        await run(join(root,'package.mjs'),temp);
        const {version,id}=JSON.parse(await readFile(join(root,'app/appinfo.json'),'utf8'));
        await run(join(cli,'ares-install.js'),'--device','casita-tv',join(root,'packages',id+'_'+version+'_all.ipk'));
        await rename(temp,file);
        try{await run(join(cli,'ares-launch.js'),'--device','casita-tv',id)}catch{return {opened:false}}
        return {opened:true};
    } catch {throw new Error('No se pudo actualizar el launcher. Comprueba que la TV esté encendida y Developer Mode siga activo.')}
    finally {pending=false;await unlink(temp).catch(()=>{});}
}
