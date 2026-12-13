(function(){
  'use strict';
  var cfg=window.CASITA_CONFIG||{}, grid=document.getElementById('apps'), message=document.getElementById('message'), tiles=[], settings=document.getElementById('settings'), edit=document.getElementById('edit'), configState={hidden:cfg.hidden||[],theme:cfg.background,wallpaper:cfg.wallpaper}, editing=false;
  try{var old=JSON.parse(localStorage.getItem('casita.launcher.preferences')||'null');if(old){configState.hidden=old.hidden||[];if(old.revision===cfg.revision)configState=old;}configState.revision=cfg.revision}catch(e){}
  function save(){try{localStorage.setItem('casita.launcher.preferences',JSON.stringify(configState))}catch(e){}}
  var backgrounds=['linear-gradient(145deg,#0b1d36,#1b5162 55%,#30406e)','linear-gradient(145deg,#0f172a,#24233b 65%,#492b5a)','linear-gradient(150deg,#3c173d,#8b4250 65%,#ed986b)','linear-gradient(145deg,#102c2a,#324f3b 65%,#486f56)'];
  var isImage=function(v){return typeof v==='string'&&/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(v)};
  function applyTheme(){document.body.style.backgroundImage=isImage(configState.wallpaper)?'url("'+configState.wallpaper+'")':backgrounds.indexOf(configState.theme)>=0?configState.theme:backgrounds[0]}
  applyTheme();
  var idleTimer, rotation, slide=0;
  var gallery=(cfg.gallery||[]).filter(isImage);
  if(!Array.isArray(configState.hiddenPhotos))configState.hiddenPhotos=cfg.hiddenPhotos||[];
  if(typeof configState.idleSeconds!=="number")configState.idleSeconds=cfg.idleSeconds==null?60:cfg.idleSeconds;
  function showSlide(){
    var selected=gallery.filter(function(_,i){return configState.hiddenPhotos.indexOf(i)<0});
    var image=selected.length?'url("'+selected[slide%selected.length]+'")':backgrounds[slide%backgrounds.length];
    document.body.style.backgroundImage=image;
    slide++;
  }
  function activity(event){
    clearTimeout(idleTimer);clearInterval(rotation);
    if(document.body.classList.contains('idle')){
      document.body.classList.remove('idle');applyTheme();
      if(event){event.preventDefault();event.stopImmediatePropagation()}
    }
    if(!configState.idleSeconds||document.hidden)return;
    idleTimer=setTimeout(function(){
      if(editing||document.hidden)return;
      document.body.classList.add('idle');showSlide();rotation=setInterval(showSlide,30000);
    },configState.idleSeconds*1000);
  }
  ['keydown','mousemove','click','visibilitychange','webOSRelaunch'].forEach(function(name){document.addEventListener(name,activity,true)});
  activity();
  function launch(app){
    if(!window.webOS||!webOS.service){message.textContent='Este lanzador debe instalarse como aplicación webOS.';return;}
    message.textContent='Abriendo '+app.name+'…';
    webOS.service.request('luna://com.webos.applicationManager',{method:'launch',parameters:{id:app.id},onSuccess:function(){message.textContent=''},onFailure:function(){message.textContent='No se pudo abrir '+app.name+'. Puede estar restringida por webOS.'}});
  }
  function render(){grid.innerHTML='';tiles=[];(cfg.apps||[]).forEach(function(app){
    if(!app.id||!app.name||configState.hidden.indexOf(app.id)>=0)return;
    var tile=document.createElement('button'), logo=document.createElement('span'), label=document.createElement('span');
    tile.className='tile';logo.className='logo';label.className='name';label.textContent=app.name;tile.setAttribute('aria-label',app.name);
    var brand=app.brand||['#26364b','#ffffff',app.name.slice(0,2)];
    logo.style.backgroundColor=brand[0];logo.style.color=brand[1];
    if(isImage(app.icon)){var img=document.createElement('img');img.src=app.icon;img.alt='';logo.appendChild(img)}else logo.textContent=brand[2];
    tile.appendChild(logo);tile.appendChild(label);tile.addEventListener('click',function(){launch(app)});grid.appendChild(tile);tiles.push(tile);
  });
  if(!tiles.length)message.textContent='No hay aplicaciones seleccionadas.';else message.textContent='';}
  render();
  function choice(label,onClick,parent){var button=document.createElement('button');button.className='action';button.textContent=label;button.addEventListener('click',onClick);parent.appendChild(button);return button}
  function renderSettings(){
    var themes=document.getElementById('themes'),choices=document.getElementById('choices');themes.innerHTML='';choices.innerHTML='';
    ['Aurora','Medianoche','Atardecer','Bosque'].forEach(function(name,i){choice(name,function(){configState.theme=backgrounds[i];configState.wallpaper='';save();applyTheme()},themes)});
    if(isImage(cfg.wallpaper))choice('Imagen personalizada',function(){configState.wallpaper=cfg.wallpaper;save();applyTheme()},themes);
    var idle=document.getElementById('idle-options'),photos=document.getElementById('photo-options');idle.innerHTML='';photos.innerHTML='';
    [0,30,60,120,300].forEach(function(seconds){choice((configState.idleSeconds===seconds?'✓ ':'')+(seconds===0?'Nunca':seconds<60?seconds+' s':seconds/60+' min'),function(){configState.idleSeconds=seconds;save();renderSettings();settings.focus()},idle)});
    gallery.forEach(function(photo,i){var b=choice((configState.hiddenPhotos.indexOf(i)<0?'✓ ':'○ ')+'Foto '+(i+1),function(){var idx=configState.hiddenPhotos.indexOf(i);if(idx<0)configState.hiddenPhotos.push(i);else configState.hiddenPhotos.splice(idx,1);save();renderSettings();settings.focus()},photos);var img=document.createElement('img');img.src=photo;img.alt='';b.insertBefore(img,b.firstChild)});
    if(!gallery.length)photos.textContent='Añade fotos desde Casita Hub en el móvil.';
    (cfg.apps||[]).forEach(function(app){var b=choice((configState.hidden.indexOf(app.id)<0?'✓ ':'○ ')+app.name,function(){var idx=configState.hidden.indexOf(app.id);if(idx<0)configState.hidden.push(app.id);else configState.hidden.splice(idx,1);b.textContent=(configState.hidden.indexOf(app.id)<0?'✓ ':'○ ')+app.name;save()},choices)});
  }
  settings.addEventListener('click',function(){editing=!editing;grid.hidden=editing;edit.hidden=!editing;settings.textContent=editing?'Listo':'Personalizar';if(editing)renderSettings();else render();settings.focus()});
  function focus(i){if(tiles[i])tiles[i].focus();else settings.focus()}
  document.addEventListener('keydown',function(e){
    if([37,38,39,40].indexOf(e.keyCode)<0)return;
    var buttons=editing?[settings].concat(Array.prototype.slice.call(edit.querySelectorAll('button'))):[settings].concat(tiles);
    var current=buttons.indexOf(document.activeElement);
    if(current<0){buttons[0].focus();return}
    var origin=buttons[current].getBoundingClientRect(), x=(origin.left+origin.right)/2, y=(origin.top+origin.bottom)/2;
    var vertical=e.keyCode===38||e.keyCode===40, sign=e.keyCode===37||e.keyCode===38?-1:1;
    var best=null,score=Infinity;
    buttons.forEach(function(button,i){
      if(i===current)return;
      var r=button.getBoundingClientRect(),cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2;
      var forward=sign*(vertical?cy-y:cx-x),across=Math.abs(vertical?cx-x:cy-y);
      if(forward<5)return;
      if(!vertical&&across>Math.max(12,origin.height/2))return;
      var distance=forward*100+across;
      if(distance<score){score=distance;best=button}
    });
    e.preventDefault();if(best){best.focus();best.scrollIntoView({block:'nearest',inline:'nearest'});}

  });
  function clock(){document.getElementById('clock').textContent=new Date().toLocaleTimeString('es-PA',{hour:'2-digit',minute:'2-digit'});}
  clock();setInterval(clock,15000);focus(0);
  document.addEventListener('webOSRelaunch',function(){focus(0)});
})();