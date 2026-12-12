import { cp, mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root=resolve('tv-launcher'), build=resolve(root,'build'), output=resolve(root,'packages');
const isImage=v=>typeof v==='string'&&v.length<=2_200_000&&/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(v);
const configPath=process.argv[2] || resolve(root,'personal-config.json');
let config=null;
try { config=JSON.parse(await readFile(configPath,'utf8')); }
catch(e) { if(process.argv[2]||e.code!=='ENOENT') throw e; }
if(config){
    if(!Array.isArray(config.apps)||config.apps.length>100)throw new Error('Configuración de aplicaciones inválida');
    const apps=config.apps.map(app=>{
        if(!/^[a-z0-9_.-]{1,160}$/i.test(app.id)||typeof app.name!=='string')throw new Error('Identificador de aplicación inválido');
        const brand=Array.isArray(app.brand)?app.brand:[];
        return {id:app.id,name:app.name.slice(0,120),icon:isImage(app.icon)?app.icon:null,brand:[/^#[0-9a-f]{6}$/i.test(brand[0])?brand[0]:'#344759',/^#[0-9a-f]{6}$/i.test(brand[1])?brand[1]:'#ffffff',String(brand[2]||app.name).slice(0,50)]};
    });
    config={title:'Casita Hub',apps,revision:config.revision,gallery:(config.gallery||[]).filter(isImage).slice(0,8),hiddenPhotos:Array.isArray(config.hiddenPhotos)?config.hiddenPhotos.filter(i=>Number.isInteger(i)&&i>=0&&i<(config.gallery||[]).length):[],idleSeconds:[0,30,60,120,300].includes(config.idleSeconds)?config.idleSeconds:60,hidden:Array.isArray(config.hidden)?config.hidden.filter(x=>apps.some(a=>a.id===x)):[],background:String(config.background||''),wallpaper:isImage(config.wallpaper)?config.wallpaper:''};
}
try { await access(resolve(root,'sdk','webOSTV.js')); } catch { throw new Error('Descarga primero webOSTV.js desde la documentación oficial de LG indicada en tv-launcher/README.md'); }
await mkdir(build,{recursive:true});await mkdir(output,{recursive:true});
await cp(resolve(root,'app'),build,{recursive:true,force:true});
await cp(resolve(root,'sdk','webOSTV.js'),resolve(build,'webOSTV.js'));
if(config)await writeFile(resolve(build,'config.js'),'window.CASITA_CONFIG = '+JSON.stringify(config)+';\n','utf8');
const cli=resolve(root,'tools/node_modules/@webos-tools/cli/bin/ares-package.js');
const result=spawnSync(process.execPath,[cli,build,'-o',output],{windowsHide:true,stdio:'inherit'});
if(result.status!==0)process.exit(result.status||1);
