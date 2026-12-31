(()=>{
const root=new URL('.',document.currentScript.src), get=id=>document.getElementById(id);
const url=id=>new URL(id+'Board.webp?v=36',root).href;
const titles={Mu:'ムー大陸｜観光マップ',Yamatai:'邪馬台国｜観光パンフレット'};
const style=document.createElement('style');
style.textContent=`
#tourSheet{position:fixed;inset:0;margin:auto;border:0;padding:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#0b2030;color:white;font:600 15px system-ui;overflow:hidden}
#tourSheet[open]{display:flex;flex-direction:column}
#tourSheet *{box-sizing:border-box}
#tourSheet .tools{display:flex;align-items:center;gap:6px;padding:8px max(10px,env(safe-area-inset-right)) 8px max(10px,env(safe-area-inset-left));flex-wrap:wrap;background:#123044}
#tourSheet .tools span{flex:auto;font:600 15px system-ui;letter-spacing:0;color:white}
#tourSheet button,#soloBoard{position:static;transform:none;border:0;border-radius:9px;cursor:pointer;letter-spacing:0;background:#dce9ea;color:#123044;font:700 14px system-ui;min-width:42px;min-height:42px;padding:6px 10px;touch-action:manipulation}
#tourSheet button:last-child,#soloBoard{background:#ffd966}
#tourSheet .viewport{flex:1;min-height:0;overflow:auto;touch-action:none;cursor:grab;overscroll-behavior:contain}
#tourSheet .viewport img{display:block;margin:auto;max-width:none;pointer-events:none;user-select:none}
#soloBoard{position:fixed;top:116px;left:12px;z-index:6;font-size:13px}
#soloBoard.yayoi{top:calc(4% + 64px);left:4%}
#extraBox #tourBoard{background:white;color:#123044}
#extraBox:not(.hasBoard) #tourBoard,#extraBox.preview #tourBoard,#extraBox:not(.preview) #tourPanel{display:none}
#extraBox.playing.preview[open]{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
#extraBox.preview header{grid-column:1/-1}
#extraBox.playing.preview iframe{grid-column:1;grid-row:2;height:100%;min-width:0;pointer-events:none}
#tourPanel{display:flex;flex-direction:column;justify-content:center;padding:clamp(8px,2vw,25px);gap:12px;min-height:0;grid-column:2;grid-row:2}
#tourPanel #tourPoster{background:white;display:flex;flex-direction:column;gap:8px;align-items:center;min-height:0;padding:10px;box-shadow:0 2px 12px #1230441c}
#tourPoster img{width:100%;min-height:0;object-fit:contain}
#tourPanel #tourStart{font-size:17px;min-height:46px}
@media(max-width:650px) and (orientation:portrait){
 #extraBox.playing.preview[open]{grid-template-columns:100%;grid-template-rows:auto minmax(0,1fr) minmax(0,1.15fr)}
 #tourPanel{grid-column:1;grid-row:3;gap:8px}
}
@media(max-width:540px){
 #tourSheet .tools span{flex-basis:100%}
 #extraBox.hasBoard.playing header{flex-wrap:wrap;padding:5px 7px;gap:4px}
 #extraBox.hasBoard #extraActions{flex-wrap:wrap;gap:4px;margin-left:auto;max-width:100%}
 #extraBox.hasBoard header button{padding:7px 6px;font-size:clamp(11px,3.55vw,14px)}
 #extraBox.hasBoard.playing:not(.preview) #extraTitle{flex-basis:100%;font-size:13px;text-align:center}
}
@media(max-height:430px){#tourPanel{padding:6px;gap:5px}#soloBoard{top:92px;min-height:34px}}
html.tourOrbit #map,html.tourOrbit body> :not(canvas):not(script):not(style):not(#tourNotice){display:none!important}
#tourNotice{position:fixed;inset:0;z-index:12;display:grid;place-items:center;background:#123044 center/contain no-repeat;color:white;font:600 14px system-ui;text-shadow:0 1px 4px black}
#tourNotice span{align-self:end;margin:12px;background:#123044dd;padding:8px 12px;border-radius:10px}
`;
document.head.append(style);
const sheet=document.createElement('dialog');sheet.id='tourSheet';sheet.setAttribute('aria-labelledby','sheetTitle');
sheet.innerHTML='<div class="tools"><span id="sheetTitle"></span><button aria-label="縮小">−</button><button aria-label="全体表示">全体</button><button aria-label="拡大">＋</button><button autofocus>閉じる</button></div><div class="viewport"><img draggable="false"></div>';
document.body.append(sheet);
const view=sheet.lastElementChild,img=view.firstChild,[less,fit,more,close]=sheet.querySelectorAll('button');
let scale=1,focusTarget,activeTour;
function adjust(n,cx=view.clientWidth/2,cy=view.clientHeight/2){
 if(!img.naturalWidth||!sheet.open)return;
 const w=view.clientWidth,h=view.clientHeight,x=(cx+view.scrollLeft-img.offsetLeft)/img.width,y=(cy+view.scrollTop-img.offsetTop)/img.height;
 scale=Math.max(1,Math.min(8,n));
 const ratio=Math.min(w/img.naturalWidth,h/img.naturalHeight)*scale;
 img.width=Math.floor(img.naturalWidth*ratio);img.height=Math.floor(img.naturalHeight*ratio);
 img.style.marginTop=Math.max(0,(h-img.height)/2)+'px';
 view.scrollLeft=x*img.width-cx;view.scrollTop=y*img.height-cy;
}
view.style.position='relative';
fit.onclick=img.onload=()=>adjust(1);less.onclick=()=>adjust(scale/1.6);more.onclick=()=>adjust(scale*1.6);
close.onclick=()=>sheet.close();img.onerror=()=>get('sheetTitle').textContent='読み込めませんでした。再度開いてください';
addEventListener('resize',()=>adjust(scale));
const points=new Map(),distance=()=>{let [a,b]=points.values();return Math.hypot(a.x-b.x,a.y-b.y)};
view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);points.set(e.pointerId,e)};
view.onpointermove=e=>{let old=points.get(e.pointerId);if(!old)return;let d=points.size===2?distance():0;points.set(e.pointerId,e);
 if(d){let [a,b]=points.values();adjust(scale*distance()/d,(a.x+b.x)/2,(a.y+b.y)/2-view.getBoundingClientRect().top)}
 else view.scrollBy(old.x-e.x,old.y-e.y)};
view.onlostpointercapture=e=>points.delete(e.pointerId);
view.onwheel=e=>{e.preventDefault();adjust(scale*(e.deltaY<0?1.2:1/1.2),e.clientX,e.clientY-view.getBoundingClientRect().top)};
view.ondblclick=()=>adjust(scale>1?1:2.5);
function show(id,tour){
 focusTarget=document.activeElement;activeTour=tour;
 if(tour){tour.tourPaused=true;tour.dispatchEvent(new Event('blur'))}
 get('sheetTitle').textContent=img.alt=titles[id];sheet.showModal();img.src=url(id);adjust(1)
}
sheet.onclose=()=>{points.clear();if(activeTour){activeTour.tourPaused=false;if(activeTour===window)focusTarget?.focus();else activeTour.focus()}else focusTarget?.focus();activeTour=null};
addEventListener('keydown',e=>{if(sheet.open)e.stopImmediatePropagation()},true);
const box=get('extraBox');
if(!box){
 const id=location.pathname.endsWith('Mu_Walk.html')?'Mu':'Yamatai';
 window.tourOrbit=new URLSearchParams(location.search).has('preview');
 document.documentElement.classList.toggle('tourOrbit',window.tourOrbit);
 window.beginTour=()=>{window.tourOrbit=false;document.documentElement.classList.remove('tourOrbit');window.dispatchEvent(new Event('resize'))};
 if(window===parent){
  const btn=document.createElement('button');btn.id='soloBoard';btn.textContent='プレゼンボード';btn.classList.toggle('yayoi',id==='Yamatai');btn.onclick=()=>show(id,window);document.body.append(btn)
 }
 if(id==='Mu')window.addEventListener('error',e=>{if(/WebGL context/i.test(e.message)&&!get('tourNotice')){
 const notice=document.createElement('div');notice.id='tourNotice';notice.style.backgroundImage='url('+new URL('Mu.webp',root)+')';notice.innerHTML='<span>3D散策にはWebGLが必要です</span>';document.body.append(notice);if(get('soloBoard'))get('soloBoard').style.zIndex=15
 }});
 return
}
get('extraActions').insertAdjacentHTML('afterbegin','<button id="tourBoard">プレゼンボード</button>');
box.insertAdjacentHTML('beforeend','<div id="tourPanel"><button id="tourPoster"><img><span>プレゼンボードを拡大</span></button><button id="tourStart">散策する →</button></div>');
const poster=get('tourPoster'),start=get('tourStart'),board=get('tourBoard');
window.prepareTour=(frame,id)=>{
 box.classList.add('hasBoard','preview');
 frame.tabIndex=-1;frame.inert=true;poster.firstChild.alt=titles[id];poster.firstChild.src=url(id);
 poster.onclick=()=>show(id,null);board.onclick=()=>show(id,frame.contentWindow);
 start.disabled=true;start.textContent='読み込み中…';
 frame.onload=()=>{if(frame.isConnected){start.disabled=false;start.textContent='散策する →'}};
 start.onclick=()=>{box.classList.remove('preview');frame.inert=false;frame.tabIndex=0;frame.contentWindow.beginTour?.();frame.focus()};
}
})();
