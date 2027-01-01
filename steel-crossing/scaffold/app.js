(()=>{
const $=id=>document.getElementById(id),T=window.THREE,keys=new Set();
const types={Frame:{label:'枠組足場',image:'frame.jpg',detail:'建わく・交差筋かい・下さん等に着目'},Wedge:{label:'くさび緊結式足場',image:'wedge.jpg',detail:'支柱・くさび緊結部・手すり・中さん等に着目'}};
const cases={edge:{title:'端部防護の不足',description:'最上層の外側の一部で墜落防止設備が外れています。作業床付近から確認してください。',message:'端部の防護が欠けた場所は立入を中止し、責任者へ報告します。'},gap:{title:'作業床の欠落',description:'最上層の一部に作業床がない箇所があります。床材の連続性と足元を確認してください。',message:'床材が欠けた箇所は立入を中止し、責任者へ報告します。'}};
const links=[['厚生労働省　労働安全衛生規則（第563条・第567条）','https://www.mhlw.go.jp/web/t_doc?dataId=74003000&dataType=0'],['滋賀労働局　確実に実施 安全対策（建築編）','https://jsite.mhlw.go.jp/shiga-roudoukyoku/content/contents/002566712.pdf'],['秋田労働局　足場からの墜落・転落防止','https://jsite.mhlw.go.jp/akita-roudoukyoku/content/contents/002686145.pdf']];
let renderer,scene,camera,model,ready=false,unavailable='',type='Frame',hazard='edge',safe=false,simulation=false,active=false,view='orbit',x=.85,y=.61,foot=6,pitch=-.15,yaw=0,orbitYaw=-.75,orbitPitch=.5,orbitDist=13,fall=null,last=performance.now(),quizQ=0,score=0,quizContext='',drag=null;
function el(tag,text,cls){let n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n}
function section(title,desc,kicker='職業訓練｜危険予知'){
 active=false;keys.clear();drag=null;fall=null;$('fade').style.opacity=0;$('overlay').hidden=false;
 ['info','controls','pad','aim','notice'].forEach(id=>$(id).classList.add('hidden'));
 let a=el('article',null,'card');a.append(el('div',kicker,'eyebrow'),el('h2',title),el('p',desc));$('overlay').replaceChildren(a);return a;
}
function button(a,title,desc,fn,primary=false){let b=el('button',title,'choice'+(primary?' primary':''));if(desc)b.append(el('small',desc));b.onclick=fn;a.append(b);return b}
function source(a){let box=el('div','参考資料','source');for(let [name,url] of links){let l=el('a',name);l.href=url;l.target='_blank';l.rel='noopener noreferrer';box.append(el('br'),l)}a.append(box)}
function returnLots(){if(parent!==window){parent.postMessage({type:'steel-return-lots'},location.origin)}else location.assign('../../polytech-bunjo-walk/#map')}
function menu(){
 let a=section('足場の種類を選択','作業床・墜落防止設備を確認し、不備のある箇所に立ち入らない判断を身につけます。');
 let cs=el('div',null,'cards');for(let key of Object.keys(types)){let t=types[key],b=el('button',null,'type'),img=el('img');img.src=t.image;img.alt=t.label+'の3Dモデル';let s=el('span',t.label);s.append(el('small',t.detail));b.append(img,s);b.onclick=()=>{type=key;chooseCase()};cs.append(b)}a.append(cs);
 a.append(el('p','どちらも実際の組立方法・設計寸法を示すものではなく、作業床と防護設備の比較用モデルです。','warning'));
 if(unavailable)a.append(el('p',unavailable+' 画像と確認問題で学習できます。','warning'));
 button(a,'分譲地に戻る',null,returnLots);source(a);
}
function chooseCase(){
 let a=section(types[type].label,'確認する危険要因を選択します。');
 let img=el('img',null,'thumb');img.src=types[type].image;img.alt=types[type].label+'の全景';a.append(img);
 button(a,'階段・往復昇降体験（基本）','地上から階段で最上層に上り、荷下ろし後は地上まで下ります。任意の転落・墜落再現あり。',()=>location.assign('carry.html?type='+type),true);
 let vrLink=el('a','別タブで階段昇降体験を開く（スマホ・スマホVR・Meta Quest）');vrLink.href='carry.html?type='+type;vrLink.target='_blank';vrLink.rel='noopener noreferrer';vrLink.style.cssText='display:block;font-size:12px;color:#b6e1f8;margin:6px 0 14px';a.append(vrLink);
 a.append(el('p','以下は危険箇所の比較に特化した短縮体験（最上層から開始）です。','warning'));
 for(let k of Object.keys(cases)){button(a,cases[k].title,cases[k].description,()=>{hazard=k;chooseMode()},false)}
 button(a,'足場の種類を選び直す',null,menu);source(a);
}
function chooseMode(){
 let a=section(types[type].label+'：'+cases[hazard].title,'危険予知モードでは危険箇所への進入前に停止します。任意の墜落体験は仮想空間に限ります。');
 let img=el('img',null,'thumb');img.src=types[type].image.replace('.jpg','-'+hazard+'.jpg');img.alt=types[type].label+'の'+cases[hazard].title;a.append(img);
 let compare=el('div',null,'toolbar');let before=el('button','不備のある状態','selected'),after=el('button','選択箇所の復旧状態');
 before.onclick=()=>{img.src=types[type].image.replace('.jpg','-'+hazard+'.jpg');before.classList.add('selected');after.classList.remove('selected')};
 after.onclick=()=>{img.src=types[type].image.replace('.jpg','-restored.jpg');after.classList.add('selected');before.classList.remove('selected')};compare.append(before,after);a.append(compare);
 a.append(el('p','復旧状態は選択した箇所の比較用です。実際の足場全体の適合性を示すものではありません。','warning'));
 if(ready){button(a,'点検・危険予知を開始','全景を見てから作業床目線で選択箇所の復旧状態と比較します。',()=>begin(false),true);button(a,'仮想墜落体験（任意）','一人称の落下表現があります。中止可能。',consent)}else{a.append(el('p',unavailable||'3Dモデルを読み込み中です。少し経ってから再度この画面を開いてください。','warning'));}
 button(a,'画像と確認問題で学習','3D表示なしでも学習できます。',()=>startQuiz('画像・確認問題モード'));
 button(a,'危険要因を選び直す',null,chooseCase);source(a);
}
function consent(){
 let a=section('仮想墜落について','仮想の足場から落下すると視点の下降と暗転が生じます。体調に不安がある場合は選択せず、点検モードに切り替えてください。実際の事故や傷害を再現するものではありません。');
 button(a,'任意の体験を開始する','画面上のシミュレーションとして行います。',()=>begin(true));button(a,'点検・危険予知に変更',null,()=>begin(false),true);button(a,'戻る',null,chooseMode);
}
function begin(sim){
 if(!ready){chooseMode();return;}simulation=sim;safe=false;view='orbit';x=.85;y=.61;foot=6;yaw=0;pitch=-.12;orbitYaw=-.70;orbitPitch=.55;orbitDist=13;
 active=true;keys.clear();fall=null;$('fade').style.opacity=0;$('overlay').hidden=true;
 ['info','controls','notice'].forEach(id=>$(id).classList.remove('hidden'));
 $('kind').textContent=types[type].label;$('scenario').textContent=cases[hazard].title+'：'+cases[hazard].description;updateModel();updateUI();
}
function updateModel(){
 if(!model)return;
 for(let k of Object.keys(types)){let root=model.getObjectByName(k);if(root)root.visible=k===type;
 for(let [id,visible] of [['EdgeProtection',safe||hazard!=='edge'],['GapDeck',safe||hazard!=='gap']]){let n=model.getObjectByName(k+'_'+id);if(n)n.visible=visible;}}
}
function updateUI(){
 $('height').childNodes[0].textContent=Math.max(0,foot).toFixed(1)+' ';
 $('status').textContent=fall?'仮想落下中':safe?'選択箇所の復旧状態との比較':simulation?'任意の仮想墜落体験':'点検・危険予知';
 $('orbit').textContent=view==='orbit'?'作業床目線に切替':'全景に切替';$('compare').textContent=safe?'不備のある状態に戻す':'選択箇所の復旧状態と比較';
 $('look').disabled=view==='orbit'||!!fall;
 for(let id of ['orbit','compare','report','retry'])$(id).disabled=!!fall;
 $('pad').classList.toggle('hidden',view==='orbit'||!!fall);$('aim').classList.toggle('hidden',view==='orbit'||!!fall);
}
function stopAtDanger(){let a=section('危険箇所で自動停止',cases[hazard].message);button(a,'危険を報告して確認問題へ',null,()=>startQuiz('危険箇所への立入りを中止'),true);button(a,'選択箇所の復旧状態を比較する',null,()=>{begin(false);safe=true;updateModel();updateUI()});button(a,'体験選択へ',null,menu);source(a)}
function beginFall(kind){
 fall={from:foot,to:kind==='gap'?4:0,t:0,v:0};keys.clear();drag=null;updateUI();
}
function endFall(){
 let dist=fall.from-fall.to;
 let a=section('仮想墜落：'+dist.toFixed(1)+' m','落下距離は模式モデルの結果です。実際の傷害を予測する数字ではありません。'+cases[hazard].message);
 button(a,'振り返りの確認問題へ',null,()=>startQuiz('仮想墜落体験の振り返り'),true);button(a,'体験選択へ',null,menu);source(a)
}
function step(dt){
 if(!active||view!=='walk')return;
 if(fall){fall.v-=9.81*dt;foot+=fall.v*dt;fall.t+=dt;$('fade').style.opacity=Math.min(.90,fall.t*1.5);if(foot<=fall.to){foot=fall.to;endFall()}return}
 let f=(keys.has('w')||keys.has('arrowup')?1:0)-(keys.has('s')||keys.has('arrowdown')?1:0);
 let r=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);
 let n=Math.max(1,Math.hypot(f,r)),speed=keys.has('shift')?.45:1.1;
 let nx=Math.max(.12,Math.min(7.08,x+(Math.cos(yaw)*f+Math.sin(yaw)*r)/n*speed*dt)),ny=y+(Math.sin(yaw)*f-Math.cos(yaw)*r)/n*speed*dt;
 ny=Math.max(.11,ny);
 let openEdge=!safe&&hazard==='edge'&&nx>1.84&&nx<3.56;
 if(!openEdge)ny=Math.min(1.08,ny);
 if(!safe&&hazard==='gap'&&nx>3.48&&nx<5.52&&!simulation){stopAtDanger();return}
 if(openEdge&&ny>1.08&&!simulation){stopAtDanger();return}
 x=nx;y=ny;
 if(!safe&&hazard==='gap'&&x>3.60&&x<5.40){beginFall('gap');return}
 if(openEdge&&y>1.20){y=1.26;beginFall('edge')}
}
function cam(){
 if(!camera)return;
 if(view==='orbit'){
 const target=new T.Vector3(3.6,3.9,-.15);const cp=Math.cos(orbitPitch);
 camera.position.set(target.x+orbitDist*Math.cos(orbitYaw)*cp,target.y+orbitDist*Math.sin(orbitPitch),target.z+orbitDist*Math.sin(orbitYaw)*cp);camera.lookAt(target);
 }else{let eye=fall?Math.min(1.58,Math.max(.12,foot-fall.to+.12)):1.58;camera.position.set(x,foot+eye,-y);let cp=Math.cos(pitch);camera.lookAt(camera.position.clone().add(new T.Vector3(Math.cos(yaw)*cp,Math.sin(pitch),-Math.sin(yaw)*cp)));}
}
function startQuiz(context){quizContext=context;quizQ=0;score=0;question()}
function quizItems(){return [
 {q:cases[hazard].title+'を発見しました。どうしますか？',opts:['注意しながらその箇所を通る','立入を中止し、危険箇所を責任者へ報告する','同僚が通ったので自分も通る'],correct:1,why:cases[hazard].message},
 {q:types[type].label+'の構造の特徴はどれですか？',opts:type==='Frame'?['建わく・交差筋かい等で構成される','支柱にくさびを緊結して構成される','足場板だけで自立する']:['建わくだけで構成される','支柱とくさび緊結部等で構成される','床材のみで自立する'],correct:type==='Frame'?0:1,why:types[type].detail+'。実際の部材と仕様は製品ごとに確認します。'},
 {q:'足場の作業を始める前に確認すべきことは？',opts:['以前使えた足場なら確認しない','自分の作業箇所の周囲だけ見ずに作業する','墜落防止設備の取り外し・脱落の有無を点検する'],correct:2,why:'労働安全衛生規則第567条に基づき、その日の作業開始前の点検等を実施します。異常があれば必要な補修が行われるまで作業を中止します。'}
]}
function question(){
 const item=quizItems()[quizQ];let a=section(item.q,types[type].label+'｜'+quizContext,'確認問題 '+(quizQ+1)+' / 3');
 const bs=item.opts.map((v,i)=>button(a,v,null,()=>{for(let b of bs)b.disabled=true;let ok=i===item.correct;if(ok)score++;a.append(el('div',(ok?'正解：':'振り返り：')+item.why,'feedback'+(ok?'':' bad')));button(a,quizQ===2?'結果を確認':'次の問題',null,()=>{quizQ++;if(quizQ===3)summary();else question()},true)}));
 button(a,'体験選択へ',null,menu);source(a);
}
function summary(){let a=section('正解 '+score+' / 3 問',score===3?'危険箇所の発見、立入中止・報告、点検に関する理解を確認しました。':'間違えた項目は指導員と振り返りましょう。','学習結果');button(a,'別の足場・危険要因を学習',null,menu,true);button(a,'もう一度確認問題',null,()=>startQuiz(quizContext));button(a,'分譲地に戻る',null,returnLots);source(a)}
function controls(){
 $('menu').onclick=menu;$('back').onclick=returnLots;
 $('orbit').onclick=()=>{view=view==='orbit'?'walk':'orbit';keys.clear();updateUI()};
 $('compare').onclick=()=>{safe=!safe;x=.85;y=.61;foot=6;keys.clear();updateModel();updateUI()};
 $('look').onclick=()=>{pitch=-1.05};
 $('report').onclick=()=>startQuiz(safe?'選択箇所の復旧状態との比較':'危険箇所の確認');
 $('retry').onclick=()=>{let sim=simulation;begin(sim)};
 window.addEventListener('keydown',e=>{let k=e.key.toLowerCase();if(active&&view==='walk'&&['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(k)){keys.add(k);e.preventDefault()}});
 window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>keys.clear());
 for(let b of document.querySelectorAll('#pad button')){let k=b.dataset.key;b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(k)});for(let ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>keys.delete(k))}
 let can=renderer?.domElement;if(!can)return;
 can.addEventListener('pointerdown',e=>{if(!active||fall)return;drag={x:e.clientX,y:e.clientY,id:e.pointerId};can.setPointerCapture(e.pointerId)});
 can.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId||!active||fall)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;if(view==='orbit'){orbitYaw-=dx*.008;orbitPitch=Math.max(.1,Math.min(1.42,orbitPitch+dy*.008))}else{yaw-=dx*.004;pitch=Math.max(-1.38,Math.min(1.3,pitch-dy*.004))}});
 for(let ev of ['pointerup','pointercancel','lostpointercapture'])can.addEventListener(ev,()=>drag=null);
 can.addEventListener('wheel',e=>{if(view==='orbit'){e.preventDefault();orbitDist=Math.max(5,Math.min(24,orbitDist*Math.exp(e.deltaY*.001)))}},{passive:false})
}
function resize(){if(!renderer)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight,false)}
function init(){
 try{renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})}catch(e){unavailable='この端末ではWebGLを開始できません。';controls();menu();return}
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;renderer.domElement.setAttribute('aria-label','足場3Dモデル');$('viewport').prepend(renderer.domElement);
 scene=new T.Scene();scene.background=new T.Color(0xc3dbe7);scene.fog=new T.Fog(0xc3dbe7,24,60);camera=new T.PerspectiveCamera(64,1,.045,100);
 scene.add(new T.HemisphereLight(0xe1f3ff,0x5b5145,2.35));let sun=new T.DirectionalLight(0xffeed0,2.15);sun.position.set(8,13,-10);scene.add(sun);resize();window.addEventListener('resize',resize);controls();menu();cam();
 const modelError=e=>{unavailable='3Dモデルを読み込めませんでした。';console.error(e);if(!active)menu()};
 (async()=>{const response=await fetch('scaffold.glb.gz');if(!response.ok)throw new Error('model HTTP '+response.status);let data=await response.arrayBuffer(),magic=new Uint8Array(data,0,4);if(magic[0]===31&&magic[1]===139){if(!window.DecompressionStream)throw new Error('このブラウザはモデルの展開に対応していません');let stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));data=await new Response(stream).arrayBuffer()}new window.GLTFLoader().parse(data,'',g=>{model=g.scene;scene.add(model);ready=!!model.getObjectByName('Frame')&&!!model.getObjectByName('Wedge');if(!ready)unavailable='3Dモデル内の足場データを確認できません。';updateModel();if(!active&&document.querySelector('.card h2')?.textContent===types[type].label+'：'+cases[hazard].title)chooseMode();},modelError);})().catch(modelError);
 function frame(t){requestAnimationFrame(frame);let dt=Math.min(.05,(t-last)/1000);last=t;if(active){step(dt);cam();if(fall||view==='walk')$('height').childNodes[0].textContent=Math.max(0,foot).toFixed(1)+' '};renderer.render(scene,camera)}
 requestAnimationFrame(frame);
}
init();
})();
