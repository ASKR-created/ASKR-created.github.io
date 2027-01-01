(()=>{
'use strict';
const $=id=>document.getElementById(id),T=window.THREE,types={Frame:'枠組足場',Wedge:'くさび緊結式足場'},params=new URLSearchParams(location.search);
const loads={box:{name:'偏った資材箱',detail:'片側に重心が寄った箱を両手で持ちます。足元と手すりが使いにくくなる状況。',strength:1,width:.62,height:.40,depth:.42},large:{name:'大きな資材箱',detail:'視界を遮る大きな箱。足元が見えにくく、より大きな姿勢の変化を模擬。',strength:1.34,width:.90,height:.55,depth:.47},empty:{name:'空荷での昇降（比較）',detail:'資材は別の安全な運搬計画に委ね、荷物のない状態で違いを比較します。',strength:0,width:0,height:0,depth:0}};
let type=types[params.get('type')]?params.get('type'):'Frame',load='box',active=false,held=false,reached=false,done=false,dist=0,balance=0,peak=0,unstable=0,pauses=0,movePrev=false,elapsed=0,view='first',last=performance.now(),quizAt=0,score=0,resultReason='',render3=false,modelReady=false,baseModel=null,renderer,scene,camera,firstCargo,avatar,stageCargo,goalCargo,lookDir=0,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const keys=new Set(),clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function el(tag,label,cls){let n=document.createElement(tag);if(label!=null)n.textContent=label;if(cls)n.className=cls;return n}
function section(title,description,kicker='職業訓練｜資材運搬'){
 if(vrMode!=='none')exitVR();active=false;keys.clear();$('modal').hidden=false;['hud','actions','pad','msg'].forEach(id=>$(id).classList.add('hidden'));let a=el('article',null,'card');a.append(el('div',kicker,'eyebrow'),el('h2',title),el('p',description));$('modal').replaceChildren(a);return a
}
function btn(a,title,desc,fn,primary=false){let b=el('button',title,'choice'+(primary?' primary':''));if(desc)b.append(el('small',desc));b.onclick=fn;a.append(b);return b}
function sources(a){let box=el('div','参考資料','source');for(let [name,url] of [['厚生労働省：労働安全衛生規則（第564条：足場の組立て等の作業）','https://www.mhlw.go.jp/web/t_doc?dataId=74003000&dataType=0&pageNo=10'],['厚生労働省：階段昇降時などの墜落・転落防止のポイント','https://www.mhlw.go.jp/file/06-Seisakujouhou-11300000-Roudoukijunkyokuanzeneiseibu/syougyou2.pdf#page=60'],['職場のあんぜんサイト：足場上で資材受取り中によろめいた事例','https://anzeninfo.mhlw.go.jp/hiyari/hiy_0299.html']]){let l=el('a',name);l.href=url;l.target='_blank';l.rel='noopener noreferrer';box.append(el('br'),l)}a.append(box)}
function goBack(){location.assign('./?type='+type)}
function menu(){
 let a=section('資材を持ったまま最上層へ','地上の資材置場からスタートし、3層分の昇降を仮想体験します。荷物を持つと姿勢が不安定になり、足元が見えにくくなります。');
 a.append(el('p','足場の種類を選択','small'));let cs=el('div',null,'cols');for(let k of Object.keys(types))btn(cs,types[k],k==='Frame'?'建わく・交差筋かい':'支柱・くさび緊結部',()=>{type=k;choose()},type===k);a.append(cs);
 a.append(el('p','VRでは座った状態または障害物のない場所で体験し、実際に歩く必要はありません。気分が悪くなったらすぐに中止してください。','warn small'));
 a.append(el('p','この体験は危険な運搬を推奨するものではありません。実際の荷物・身体の重量や安全限界を計算するものでもありません。','warn small'));
 btn(a,'足場の危険体験に戻る',null,goBack);sources(a)
}
function choose(){
 let a=section(types[type]+'：運搬条件を選ぶ','比較のため、空荷と荷物を抱えた状態の両方が選べます。');for(let k of Object.keys(loads))btn(a,loads[k].name,loads[k].detail,()=>start(k),k==='box');let label=el('label',null,'small'),ck=el('input');ck.type='checkbox';ck.checked=reduce;ck.onchange=()=>reduce=ck.checked;label.append(ck,document.createTextNode(' 画面の揺れを抑える（姿勢判定は継続）'));a.append(label);btn(a,'足場の種類を選び直す',null,menu);sources(a)
}
// Route centerline follows three side-by-side switchback flights, with level landings.
const pts=[[11.42,0,-.56],[10.80,0,-.56],[7.80,2,-.56],[7.40,2,-.56],[7.40,2,-1.80],[7.80,2,-1.80],[10.80,4,-1.80],[11.22,4,-1.80],[11.22,4,-.56],[10.80,4,-.56],[7.80,6,-.56],[7.39,6,-.56]];
let segments=[],total=0;for(let i=1;i<pts.length;i++){let a=pts[i-1],b=pts[i],len=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);segments.push({a,b,len,start:total,end:total+len});total+=len}
function pos(d){d=clamp(d,0,total);let s=segments.find(q=>d<=q.end+.00001)||segments.at(-1),t=clamp((d-s.start)/s.len,0,1);return {x:s.a[0]+(s.b[0]-s.a[0])*t,y:s.a[1]+(s.b[1]-s.a[1])*t,z:s.a[2]+(s.b[2]-s.a[2])*t,t,stair:s.b[1]!==s.a[1]}}
function heading(d){let a=pos(Math.max(0,d-.32)),b=pos(Math.min(total,d+.50));return Math.atan2(b.z-a.z,b.x-a.x)}
function start(k){load=k;active=true;held=k==='empty';reached=false;done=false;dist=balance=peak=unstable=pauses=elapsed=0;movePrev=false;resultReason='';keys.clear();view='first';lookDir=heading(0);$('modal').hidden=true;['hud','actions','pad','msg'].forEach(id=>$(id).classList.remove('hidden'));$('kind').textContent=types[type];$('interact').textContent=held?'昇降を開始できます':'資材を持つ';$('interact').disabled=held;$('camera').disabled=!render3;$('camera').textContent='全景に切替';$('mode').textContent=render3?(modelReady?'一人称3D・運搬シミュレーション':'3D昇降設備・モデル読込中'):'図解モード・運搬シミュレーション';syncModel();updateHUD()}
function handleInteract(){
 if(!active||done)return;
 if(!held){held=true;keys.clear();syncModel();updateHUD();return}
 if(reached){done=true;held=false;syncModel();finish('最上層へ到達','仮想の荷受け場所で、運搬完了の振り返りへ進みます。最上層に着いたことは、現実の運搬方法が安全である証明にはなりません。')}
}
function updateHUD(){
 let p=pos(dist);$('height').textContent=p.y.toFixed(1);$('progress').style.width=(dist/total*100).toFixed(1)+'%';$('needle').style.left=(50+balance*48).toFixed(1)+'%';
 $('load').textContent=load==='empty'?'空荷（資材は別手段）':held?loads[load].name+'・両手がふさがっている':'地上の資材置場・まだ持っていない';
 let stage=!held&&!done?'地上で資材を持つ':reached?'最上層・荷受け場所':Math.abs(balance)>.67?'危険：バランスが大きく崩れています':p.stair?'階段を昇降中':p.y<.01?'地上・昇降口':p.y<5.9?'踊り場・方向転換':'最上層の踊り場';
 $('state').textContent=stage;$('state').className=Math.abs(balance)>.67?'danger':Math.abs(balance)>.38?'warn':'';
 let msg=!held?'資材を持つボタンを押してください。':reached?'指定場所に下ろし、確認問題へ。':Math.abs(balance)>.67?'危険なふらつき。前進を止め、運搬中止を検討しましょう。':load==='empty'?'前進を押して昇降。空荷との違いを確認します。':'荷物が視界を遮ります。前進を離すと停止。左右の姿勢補正は仮想操作です。';
 if($('msg').textContent!==msg)$('msg').textContent=msg;
 $('interact').disabled=held&&!reached;$('interact').textContent=!held?'資材を持つ':reached?(load==='empty'?'到達を確認':'指定場所に下ろす'):'運搬中';$('pad').classList.toggle('hidden',!active||!held||reached);
}
const pressed=k=>keys.has(k)||vrInput.has(k);
function simulate(dt){
 if(!active||!held||reached)return;let f=(pressed('w')?1:0)-(pressed('s')?1:0),cor=(pressed('e')?1:0)-(pressed('q')?1:0),strength=loads[load].strength;
 if(f){elapsed+=dt;let p=pos(dist);let speed=(load==='empty'?.97:.72)*(vrMode==='none'?1:.78);let drift=strength*(.25+.46*Math.sin(elapsed*1.68)+.26*Math.sin(elapsed*3.4)+.14*(p.stair?1:-.2)+.012*elapsed);balance+=dt*(drift+cor*1.32-.43*balance);dist=clamp(dist+f*speed*dt*(Math.abs(balance)>.75?.62:1),0,total)}
 else{if(movePrev)pauses++;balance+=dt*(cor*.8-balance*1.9)}
 movePrev=!!f;balance=clamp(balance,-1,1);peak=Math.max(peak,Math.abs(balance));unstable=Math.abs(balance)>.85&&f?unstable+dt:Math.max(0,unstable-dt*2);
 if(unstable>.48){finish('ヒヤリ・ハット：姿勢が大きく崩れた','資材を持ったままの昇降でふらつきが続いたため、仮想体験を中止しました。無理に運搬を続けず、責任者と運搬方法や作業環境を見直します。');return}
 if(dist>=total-.001){dist=total;reached=true;keys.clear();vrTravel=false;balance=0;syncModel()}
 updateHUD()
}
function finish(title,desc){resultReason=title;let p=pos(dist),a=section(title,desc,'運搬体験｜振り返り'),m=el('div',null,'metrics');for(let [value,label] of [[p.y.toFixed(1)+' m','到達高さ'],[Math.round(peak*100)+'%','最大ふらつき（模式）'],[pauses+' 回','移動中の停止']]){let n=el('div');n.append(el('strong',value),el('span',label));m.append(n)}a.append(m,el('p','ふらつきの数値は仮想操作による表示であり、人体の安定性や実作業の安全性を示すものではありません。','warn small'));btn(a,'確認問題へ','荷物を持った昇降の危険と、安全な運搬計画を考える。',()=>{quizAt=score=0;quiz()},true);if(load!=='empty')btn(a,'空荷での昇降と比較','資材は別の安全な運搬方法に委ねる想定です。',()=>start('empty'));btn(a,'同じ条件を地上から体験',null,()=>start(load));btn(a,'体験選択へ',null,menu);sources(a)}
const questions=[
 {q:'荷物を両手で抱えて階段を昇ると、何が起きやすくなりますか？',opts:['足元の確認や手すりの利用がしにくくなり、姿勢が不安定になる','荷物を持つことで姿勢が必ず安定する','足場の構造に違いがあれば危険はなくなる'],correct:0,why:'足元の視認や手すりの利用が難しくなることが危険要因です。'},
 {q:'昇降中に無理な荷物の運搬が必要と分かったら？',opts:['急いで上まで運ぶ','作業を止めて報告し、適切な荷揚げ方法・受渡し方法を検討する','周囲が見えなくても慣れればよい'],correct:1,why:'作業を中止して責任者と方法を検討します。運搬設備や作業計画は現場の条件・資格・法令に応じて選びます。'},
 {q:'仮想体験で荷物を最上層まで運べた場合の判断は？',opts:['現場でも同じ方法で運搬してよい','数値が低ければどの荷物でも安全','現実の運搬方法の安全性を証明するものではない'],correct:2,why:'体験結果は危険に気づくための教材です。実際の運搬は責任者の指示・現場ルール・安全設備に従います。'}
];
function quiz(){let item=questions[quizAt],a=section(item.q,types[type]+'｜資材運搬','確認問題 '+(quizAt+1)+' / '+questions.length),bs=item.opts.map((s,i)=>btn(a,s,null,()=>{let ok=i===item.correct;if(ok)score++;for(let b of bs)b.disabled=true;a.append(el('div',(ok?'正解：':'振り返り：')+item.why,'feedback'+(ok?'':' bad')));btn(a,quizAt===questions.length-1?'結果を確認':'次の問題',null,()=>{quizAt++;if(quizAt===questions.length)quizSummary();else quiz()},true)}));btn(a,'体験選択へ',null,menu);sources(a)}
function quizSummary(){let a=section(score+' / '+questions.length+' 問正解','運搬そのものを急ぐのではなく、危険の回避と作業方法の見直しを優先することを学習しました。','学習結果');btn(a,'別の荷物・足場で比較',null,menu,true);btn(a,'足場の危険体験に戻る',null,goBack);sources(a)}
// Real-time rendering uses the existing Blender GLB and additional schematic stair/landing geometry.
const diagram=$('diagram'),ctx=diagram.getContext('2d');
function setup3(){
 if(!T)return;try{renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;renderer.domElement.setAttribute('aria-label','一人称の資材運搬と足場階段');$('view').prepend(renderer.domElement);scene=new T.Scene();scene.background=new T.Color(0xc2dae7);scene.fog=new T.Fog(0xc2dae7,27,65);camera=new T.PerspectiveCamera(70,1,.045,90);scene.add(camera,new T.HemisphereLight(0xebf6ff,0x6b6458,2.2));let sun=new T.DirectionalLight(0xffedd0,2.1);sun.position.set(14,17,-12);scene.add(sun);buildTower();firstCargo=new T.Group();camera.add(firstCargo);stageCargo=new T.Group();goalCargo=new T.Group();avatar=new T.Group();scene.add(stageCargo,goalCargo,avatar);render3=true;diagram.hidden=true;makeVR();resize();syncModel();loadModel()}catch(e){console.warn('3D unavailable; diagram mode',e);renderer?.domElement.remove();diagram.hidden=false;render3=false}
}
const mats={};
function mat(n,c,metal=0,rough=.65){return mats[n]||(mats[n]=new T.MeshStandardMaterial({color:c,metalness:metal,roughness:rough}))}
function box(group,w,h,d,x,y,z,m){let o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);group.add(o);return o}
function pipe(group,a,b,r,m,radial=8){let A=new T.Vector3(...a),B=new T.Vector3(...b),d=B.clone().sub(A),o=new T.Mesh(new T.CylinderGeometry(r,r,d.length(),radial),m);o.position.copy(A).add(B).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());group.add(o);return o}
function ball(group,x,y,z,rx,ry,rz,m){let o=new T.Mesh(new T.SphereGeometry(1,12,8),m);o.position.set(x,y,z);o.scale.set(rx,ry,rz);group.add(o);return o}
// Batch static stair components by material to keep mobile/VR draw calls low.
function batchTower(group){
 const buckets=new Map(),signs=[];
 for(const o of [...group.children]){
  if(!o.isMesh||o.material.map){signs.push(o);continue}
  o.updateMatrix();let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();g.applyMatrix4(o.matrix);
  let a=g.getAttribute('position'),n=g.getAttribute('normal'),u=g.getAttribute('uv');
  let b=buckets.get(o.material.id);if(!b){b={m:o.material,p:[],n:[],u:[]};buckets.set(o.material.id,b)}
  for(let i=0;i<a.count;i++){b.p.push(a.getX(i),a.getY(i),a.getZ(i));b.n.push(n.getX(i),n.getY(i),n.getZ(i));b.u.push(u?u.getX(i):0,u?u.getY(i):0)}
  group.remove(o);o.geometry.dispose();g.dispose()
 }
 for(const b of buckets.values()){let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.u,2));g.computeBoundingSphere();group.add(new T.Mesh(g,b.m))}
}
function buildTower(){
 let g=new T.Group();scene.add(g);const steel=mat('steel',0x909aa1,.72,.37),dark=mat('dark',0x4a5c63,.5,.56),deck=mat('tread',0x78878c,.52,.48),stripe=mat('stripe',0xeab84e,.08,.65),ground=mat('ground',0x77776e,0,.9),wood=mat('wood',0x8c6642,0,.85);
 box(g,9,.22,7,11,-.13,-1,ground);
 for(let x of [7.16,11.58])for(let z of [.04,-2.42]){box(g,.39,.047,.37,x,.022,z,wood);box(g,.17,.05,.17,x,.074,z,dark);pipe(g,[x,.10,z],[x,7.08,z],.037,steel);for(let h=2;h<=6;h+=2)box(g,.11,.11,.11,x,h,z,dark)}
 for(let h of [.27,2,4,6]){for(let z of [.04,-2.42])pipe(g,[7.16,h,z],[11.58,h,z],.03,steel);for(let x of [7.16,11.58])pipe(g,[x,h,.04],[x,h,-2.42],.03,steel)}
 for(let i=0;i<3;i++){let a=pts[[1,5,9][i]],b=pts[[2,6,10][i]],z=a[2],sign=Math.sign(b[0]-a[0]);for(let j=0;j<12;j++){let t=(j+.5)/12;let x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*(j+1)/12;box(g,.25,.055,1.04,x,y-.028,z,deck);box(g,.043,.005,1.02,x+sign*.105,y+.001,z,stripe);for(let k=-3;k<=3;k++)box(g,.11,.007,.028,x,y+.004,z+k*.13,dark)}
 for(let side of [-.56,.56]){pipe(g,[a[0],a[1]-.16,z+side],[b[0],b[1]-.16,z+side],.055,dark);for(let h of [.57,1.02])pipe(g,[a[0],a[1]+h,z+side],[b[0],b[1]+h,z+side],.026,steel);for(let j=0;j<=3;j++){let t=j/3,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;pipe(g,[x,y-.15,z+side],[x,y+1.03,z+side],.027,steel)}}
 }
 // Ground pad and alternating landings. Clear the stair openings while guarding the remaining edges.
 box(g,.86,.055,1.13,11.23,.027,-.56,deck);
 for(let [x,h] of [[7.42,2],[11.20,4],[7.42,6]]){box(g,.78,.10,2.38,x,h-.05,-1.19,deck);let outer=x<9?x-.39:x+.39;for(let hh of [.54,1.03])pipe(g,[outer,h+hh,-2.38],[outer,h+hh,0],.026,steel);for(let z of [0,-1.19,-2.38])pipe(g,[outer,h,z],[outer,h+1.04,z],.028,steel);for(let z of [0,-2.38]){for(let hh of [.54,1.03])pipe(g,[x-.39,h+hh,z],[x+.39,h+hh,z],.026,steel);box(g,.78,.11,.034,x,h+.055,z,dark)}}
 for(let z of [0,-2.38]){pipe(g,[7.18,2,z],[11.55,4,z],.024,dark);pipe(g,[7.18,4,z],[11.55,6,z],.024,dark)}
 // Top receiving area, distinct from the main scaffold working floor.
 box(g,.66,.018,1.02,7.42,6.012,-.56,stripe);box(g,.66,.018,1.02,7.42,6.012,-1.80,deck);
 box(g,.45,.05,.64,7.42,6.04,-1.80,dark);
 const signCanvas=document.createElement('canvas');signCanvas.width=256;signCanvas.height=128;let c=signCanvas.getContext('2d');c.fillStyle='#234a48';c.fillRect(0,0,256,128);c.strokeStyle='#ffe298';c.lineWidth=6;c.strokeRect(4,4,248,120);c.font='bold 30px sans-serif';c.fillStyle='white';c.textAlign='center';c.fillText('最上層',128,49);c.font='23px sans-serif';c.fillText('荷受け場所 6m',128,90);let tex=new T.CanvasTexture(signCanvas);tex.colorSpace=T.SRGBColorSpace;let label=new T.Mesh(new T.PlaneGeometry(1.13,.57),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));label.rotation.y=Math.PI/2;label.position.set(7.18,7.22,-.56);g.add(label);batchTower(g)
}
function clearGroup(g){while(g&&g.children.length){let child=g.children[0];g.remove(child);child.traverse(o=>{if(o.geometry)o.geometry.dispose()})}}
function crate(g,w,h,d,loc){const board=mat('crate',0x9b6a3e,0,.9),edge=mat('crateEdge',0x6e4526,0,.83),strap=mat('strap',0x323c3e,.1,.6);let [x,y,z]=loc;box(g,w,h,d,x,y,z,board);for(let xx of [-w*.31,w*.31]){box(g,.033,.008,d+.012,x+xx,y+h/2+.005,z,strap);box(g,.033,h+.008,.009,x+xx,y,z+d/2+.005,strap);box(g,.033,h+.008,.009,x+xx,y,z-d/2-.005,strap)}
 for(let yy of [-h*.5,h*.5])box(g,w+.013,.018,d+.012,x,y+yy,z,edge);
 for(let xx of [-w*.48,w*.48])for(let zz of [-d*.49,d*.49])box(g,.027,h,.027,x+xx,y,z+zz,edge)
}
function syncModel(){
 if(!render3)return;
 let spec=loads[load];for(let k of Object.keys(types)){let g=baseModel?.getObjectByName(k);if(g)g.visible=k===type}for(let g of [firstCargo,stageCargo,goalCargo,avatar])clearGroup(g);
 const sleeve=mat('sleeve',0x356a88,0,.9),glove=mat('glove',0xe2d6bc,0,.93),boots=mat('boots',0x283238,0,.8),helmet=mat('helmet',0xf1c451,0,.36);
 // Upper-body first-person representation: both forearms reach around the two corners of the held crate.
 if(load!=='empty'&&held&&!done){
 let x=load==='box'?.10:0,y=load==='large'?-.31:-.39,z=-.84,w=spec.width,h=spec.height,d=spec.depth;crate(firstCargo,w,h,d,[x,y,z]);
 for(let side of [-1,1]){let hand=[x+side*(w/2-.02),y-h*.27,z+d*.38];pipe(firstCargo,[side*.36,-.77,-.19],hand,.077,sleeve,10);ball(firstCargo,...hand,.077,.06,.10,glove);let top=[hand[0]-side*.032,hand[1]+.055,hand[2]-.036];ball(firstCargo,...top,.046,.047,.07,glove)}
 }
 if(load!=='empty'&&!held&&!done)crate(stageCargo,spec.width,spec.height,spec.depth,[11.15,.06+spec.height/2,-.56]);
 if(load!=='empty'&&done)crate(goalCargo,spec.width,spec.height,spec.depth,[7.42,6.06+spec.height/2,-1.8]);
 // Avatar for overview: body, legs, helmet and held item.
 box(avatar,.42,.57,.27,0,1.15,0,sleeve);for(let side of [-1,1]){box(avatar,.16,.66,.16,side*.11,.48,0,sleeve);box(avatar,.18,.13,.31,side*.11,.07,-.04,boots)}ball(avatar,0,1.62,0,.13,.16,.13,glove);ball(avatar,0,1.73,0,.18,.10,.18,helmet);
 if(load!=='empty'&&held&&!done){crate(avatar,spec.width,spec.height,spec.depth,[0,1.14,-.36]);for(let side of [-1,1])pipe(avatar,[side*.22,1.35,0],[side*spec.width*.43,1.04,-.35],.07,sleeve)}
}
async function loadModel(){
 try{let r=await fetch('scaffold.glb.gz');if(!r.ok)throw Error('HTTP '+r.status);let data=await r.arrayBuffer();if(new Uint8Array(data,0,2)[0]===31){data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()}new window.GLTFLoader().parse(data,'',g=>{baseModel=g.scene;scene.add(baseModel);modelReady=true;syncModel();if(active&&vrMode==='none')$('mode').textContent='一人称3D・運搬シミュレーション'},e=>console.warn('scaffold GLB',e))}catch(e){console.warn('scaffold model unavailable',e)}
}
function resize(){let w=innerWidth,h=innerHeight;diagram.width=Math.round(w*Math.min(devicePixelRatio,1.5));diagram.height=Math.round(h*Math.min(devicePixelRatio,1.5));if(render3){camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);if(vrMode==='none')renderer.setViewport(0,0,w,h)}}
function draw3(dt){
 if(!render3)return;let p=pos(dist),target=heading(dist),diff=Math.atan2(Math.sin(target-lookDir),Math.cos(target-lookDir));lookDir+=diff*Math.min(1,dt*6.2);let ux=Math.cos(lookDir),uz=Math.sin(lookDir),rx=-uz,rz=ux;
 if(vrMode!=='none'){drawVR(dt,p,ux,uz);return}
 const roll=(reduce?0:balance*.17),bob=reduce||!movePrev?0:Math.sin(elapsed*11)*.026,offset=(load==='empty'?0:balance*.17);
 avatar.position.set(p.x+rx*offset,p.y,p.z+rz*offset);avatar.rotation.set(0,-lookDir-Math.PI/2,0);avatar.rotation.z=-roll*.7;
 firstCargo.visible=active&&view==='first'&&held&&!done&&load!=='empty';avatar.visible=active&&view==='overview';
 if(view==='overview'||!active){camera.position.set(14.7,10.9,-16);camera.up.set(0,1,0);camera.lookAt(8,3.5,-.7)}else{camera.position.set(p.x+rx*offset,p.y+1.60+bob,p.z+rz*offset);camera.up.set(Math.sin(roll)*rx,Math.cos(roll),Math.sin(roll)*rz);camera.lookAt(camera.position.x+ux,camera.position.y-.25,camera.position.z+uz);firstCargo.rotation.set(0,0,-roll*.5);firstCargo.position.y=bob*.5}
 renderer.render(scene,camera)
}
// 2D fallback is a live interactive sectional diagram, not a prerecorded movie.
function draw2(){
 if(render3||!ctx)return;let w=diagram.width,h=diagram.height,dpr=Math.min(devicePixelRatio,1.5);ctx.setTransform(dpr,0,0,dpr,0,0);let W=w/dpr,H=h/dpr;
 let bg=ctx.createLinearGradient(0,0,0,H);bg.addColorStop(0,'#b6d1e0');bg.addColorStop(1,'#e0e9e9');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 let available=Math.max(240,H-170),sc=Math.min((W-35)/11.2,available/7.6),originX=W/2-5.5*sc,groundY=H-118;const proj=(x,y,z)=>[originX+(x+z*.30-1.0)*sc,groundY-y*sc-z*.10*sc];
 function line(a,b,col,width=2){ctx.strokeStyle=col;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()}function rect(x,y,ww,hh,color){ctx.fillStyle=color;ctx.fillRect(x,y,ww,hh)}
 const left=proj(1.3,7.22,0),right=proj(7.12,0,0);rect(left[0],left[1],right[0]-left[0],groundY-left[1],'#c7c9bf');for(let y of [1,3,5])for(let x of [2,4.3,6.2]){let r=proj(x,y+1,0);rect(r[0],r[1],sc*.72,sc*.8,'#60798a')}
 for(let x of [1.35,3.15,4.95,6.75]){line(proj(x,0,-.7),proj(x,7.1,-.7),'#536b76',3);if(type==='Wedge')for(let k=1;k<=14;k++){let q=proj(x,k*.5,-.7);rect(q[0]-4,q[1]-1,8,3,'#364f5d')}}
 for(let y of [2,4,6]){line(proj(1.35,y,-.7),proj(7.17,y,-.7),'#435963',7);line(proj(1.35,y+1,-.7),proj(7.17,y+1,-.7),'#5f7581',2);for(let x of [1.35,3.15,4.95]){if(type==='Frame'){line(proj(x,y+.18,-.7),proj(x+1.8,y+1,-.7),'#526a76',1.8);line(proj(x,y+1,-.7),proj(x+1.8,y+.18,-.7),'#526a76',1.8)}else line(proj(x,y+.5,-.7),proj(x+1.8,y+.5,-.7),'#526a76',2)}}
 for(let x of [7.16,11.58])line(proj(x,0,0),proj(x,7.1,0),'#4d6775',3);
 for(let i=0;i<3;i++){let a=pts[[1,5,9][i]],b=pts[[2,6,10][i]],z=a[2];for(let j=0;j<12;j++){let t=j/12,t2=(j+1)/12,xx=a[0]+(b[0]-a[0])*t,xx2=a[0]+(b[0]-a[0])*t2,yy=a[1]+(b[1]-a[1])*(j+1)/12;line(proj(xx,yy,z),proj(xx2,yy,z),'#435a62',3)}line(proj(a[0],a[1]+1,z),proj(b[0],b[1]+1,z),'#829095',2)}
 for(let [xx,yy] of [[7.42,2],[11.2,4],[7.42,6]])line(proj(xx-.4,yy,0),proj(xx+.4,yy,-2.38),'#435a62',6);
 ctx.setLineDash([5,4]);for(let i=1;i<pts.length;i++)line(proj(...pts[i-1]),proj(...pts[i]),'#c38b27',2);ctx.setLineDash([]);
 let p=pos(dist);for(let s of segments){if(dist<=s.start)break;let en=pos(Math.min(dist,s.end));line(proj(...s.a),proj(en.x,en.y,en.z),'#1f846d',3)}
 for(let yy of [0,2,4,6]){let v=proj(11.64,yy,0);ctx.fillStyle='#214352';ctx.font='bold 12px sans-serif';ctx.textAlign='left';ctx.fillText(yy+'m',v[0]+5,v[1]-5)}
 let [px,py]=proj(p.x,p.y,p.z);let size=Math.max(26,Math.min(54,sc*1.52));ctx.save();ctx.translate(px,py);ctx.rotate(reduce?0:balance*.26);ctx.strokeStyle='#294956';ctx.lineWidth=6;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-5,-2);ctx.lineTo(-4,-size*.40);ctx.moveTo(5,-2);ctx.lineTo(4,-size*.4);ctx.stroke();rect(-size*.19,-size*.76,size*.38,size*.41,'#256482');ctx.beginPath();ctx.fillStyle='#efc15c';ctx.arc(0,-size*.88,size*.17,0,Math.PI*2);ctx.fill();
 if(held&&load!=='empty'&&!done){let bw=size*(load==='large'?.87:.68),bh=size*.38;rect(-bw/2+3,-size*.63,bw,bh,'#9b633b');ctx.strokeStyle='#60402d';ctx.lineWidth=2;ctx.strokeRect(-bw/2+3,-size*.63,bw,bh);line([-bw*.21+3,-size*.63],[-bw*.21+3,-size*.25],'#393f3f',2);line([bw*.21+3,-size*.63],[bw*.21+3,-size*.25],'#393f3f',2)}
 ctx.restore();ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.fillStyle='#1b4b55';ctx.fillText(active?'作業者':'地上の資材置場',px,py-size-8);
 if(!held&&load!=='empty'&&!done){let q=proj(11.06,0,-.56);rect(q[0]-10,q[1]-16,20,16,'#99653d')}
}
function onKey(e,on){let raw=e.key.toLowerCase(),map={arrowup:'w',arrowdown:'s',arrowleft:'q',arrowright:'e',a:'q',d:'e'},k=map[raw]||raw;if(!active)return;if(raw===' '){if(on)keys.clear();e.preventDefault();return}if(!['w','s','q','e'].includes(k))return;e.preventDefault();if(on)keys.add(k);else keys.delete(k)}
window.addEventListener('keydown',e=>onKey(e,true));window.addEventListener('keyup',e=>onKey(e,false));window.addEventListener('blur',()=>{keys.clear()});document.addEventListener('visibilitychange',()=>{if(document.hidden)keys.clear()});for(let b of document.querySelectorAll('#pad button')){let k=b.dataset.key;b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(k);b.classList.add('on')});for(let event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>{keys.delete(k);b.classList.remove('on')})}
$('menu').onclick=menu;$('back').onclick=goBack;$('interact').onclick=handleInteract;$('stop').onclick=()=>finish('運搬を中止・報告','危険に気づいて運搬を中止する判断は、実作業でも重要です。責任者へ状況を報告し、安全な方法を検討しましょう。');$('reset').onclick=()=>start(load);$('phone').onclick=phone;$('quest').onclick=quest;$('vrclose').onclick=exitVR;$('vrcenter').onclick=()=>{sensorZero=null};$('camera').onclick=()=>{view=view==='first'?'overview':'first';$('camera').textContent=view==='first'?'全景に切替':'作業者目線に切替'};
// Immersive WebXR and phone stereoscopic mode. Both suppress artificial camera roll.
let vrMode='none',xrSession=null,rig=null,stereo=null,vrPanel=null,vrTexture=null,vrCanvas=null,vrCtx=null,vrTargets=[],vrReticle=null,vrTravel=false,vrNudge=0,vrNudgeDir=0,vrDwell=0,vrHover='',vrLatch='',sensor=null,sensorZero=null,vrInput=new Set(),lastTrigger=false,lastCancel=false,vrSupport=false,lastPanel='',vrTouch=false,screenAngle=0;
const vrActions=[
 ['action',0,0,'持つ / 下ろす'],['travel',1,0,'前進 / 停止'],['report',2,0,'中止・報告'],
 ['left',0,1,'左補正'],['right',1,1,'右補正'],['exit',2,1,'VR終了']
];
function makeVR(){
 rig=new T.Group();scene.add(rig);scene.remove(camera);rig.add(camera);stereo=new T.StereoCamera();stereo.aspect=.5;
 vrCanvas=document.createElement('canvas');vrCanvas.width=768;vrCanvas.height=384;vrCtx=vrCanvas.getContext('2d');vrTexture=new T.CanvasTexture(vrCanvas);vrTexture.colorSpace=T.SRGBColorSpace;
 vrPanel=new T.Mesh(new T.PlaneGeometry(1.50,.75),new T.MeshBasicMaterial({map:vrTexture,transparent:true,side:T.DoubleSide,depthTest:false}));vrPanel.position.set(0,2.18,-1.48);vrPanel.renderOrder=80;vrPanel.visible=false;rig.add(vrPanel);
 vrReticle=new T.Mesh(new T.RingGeometry(.007,.010,24),new T.MeshBasicMaterial({color:0xffe092,depthTest:false}));vrReticle.position.set(0,0,-1);vrReticle.renderOrder=100;vrReticle.visible=false;camera.add(vrReticle);
 renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local-floor');
 navigator.xr?.isSessionSupported('immersive-vr').then(s=>{vrSupport=s;$('quest').disabled=!s;$('quest').title=s?'Meta Quest等のWebXRヘッドセットで開始':'このブラウザでは没入型WebXRを使用できません'}).catch(()=>{});
 $('phone').disabled=false;
}
function vrUI(){
 let state=pos(dist),value=Math.round(Math.abs(balance)*100),status=reached?'最上層に到達':!held?'地上・資材を持つ':Math.abs(balance)>.67?'ふらつき注意：中止を検討':state.stair?'階段を昇降中':'踊り場・方向転換';let token=[Math.floor(state.y*10),value,held,reached,vrMode,vrTravel,vrHover,Math.floor(vrDwell*5),status].join('|');if(token===lastPanel)return;lastPanel=token;
 let c=vrCtx;c.clearRect(0,0,768,384);c.fillStyle='rgba(12,37,48,.94)';c.fillRect(0,0,768,384);c.strokeStyle='#d3e5e8';c.lineWidth=4;c.strokeRect(2,2,764,380);c.fillStyle='#fbd284';c.font='bold 30px sans-serif';c.textAlign='left';c.fillText('高さ '+state.y.toFixed(1)+' / 6.0 m',26,42);c.fillStyle='#f2f8fa';c.font='24px sans-serif';c.fillText(status,26,78);c.fillStyle='#8fbdd0';c.font='19px sans-serif';c.fillText(load==='empty'?'空荷比較':held?'両手で資材箱を保持':'荷物を持つ前',26,110);c.fillText('バランス（模式）',455,42);
 const gx=455,gy=58,gw=270;for(let [start,end,col] of [[0,.17,'#bf5a4e'],[.17,.34,'#b38b47'],[.34,.66,'#508e76'],[.66,.83,'#b38b47'],[.83,1,'#bf5a4e']]){c.fillStyle=col;c.fillRect(gx+gw*start,gy,gw*(end-start),18)}c.fillStyle='white';c.fillRect(gx+gw*(.5+balance*.48)-3,gy-3,6,24);
 const labels={action:reached?(load==='empty'?'到達確認':'荷物を下ろす'):'資材を持つ',travel:vrTravel?'停止':'前進',report:'中止・報告',left:'左補正',right:'右補正',exit:'VR終了'};
 for(let [id,col,row] of vrActions){let x=24+col*244,y=133+row*102,w=232,h=88,selected=vrHover===id;c.fillStyle=selected?'#a56d2b':'#275063';c.fillRect(x,y,w,h);c.strokeStyle=selected?'#ffe1a0':'#7294a6';c.lineWidth=3;c.strokeRect(x,y,w,h);c.fillStyle='#ffffff';c.font='bold 25px sans-serif';c.textAlign='center';c.fillText(labels[id],x+w/2,y+51);if(selected){c.fillStyle='#ffcb67';c.fillRect(x+2,y+h-8,(w-4)*Math.min(1,vrDwell/1.05),6)}}
 c.font='20px sans-serif';c.textAlign='center';c.fillStyle='#d6e9ee';c.fillText(vrMode==='quest'?'スティックで移動・姿勢補正／トリガーで持つ・下ろす':'円形カーソルをボタンに約1秒合わせます',384,366);vrTexture.needsUpdate=true
}
function panelHit(){
 let eye=new T.Vector3(),dir=new T.Vector3();camera.getWorldPosition(eye);camera.getWorldDirection(dir);
 if(vrMode==='quest'&&renderer.xr.isPresenting){let xrCam=renderer.xr.getCamera();xrCam.getWorldPosition(eye);xrCam.getWorldDirection(dir)}
 let ray=new T.Raycaster(eye,dir),hits=ray.intersectObject(vrPanel,false);if(!hits.length||!hits[0].uv)return '';let u=hits[0].uv.x*768,v=(1-hits[0].uv.y)*384;for(let [id,col,row] of vrActions){let x=24+col*244,y=133+row*102;if(u>=x&&u<=x+232&&v>=y&&v<=y+88)return id}return ''
}
function vrAction(id){
 if(!active)return;
 if(id==='action'){handleInteract();return}
 if(id==='report'){vrTravel=false;finish('運搬を中止・報告','危険に気づいて仮想運搬を中止しました。現場では作業を停止し、責任者に報告して運搬方法を再検討します。');return}
 if(id==='exit'){exitVR();return}
 if(id==='travel'){vrTravel=held&&!reached&&!vrTravel;return}
 if(id==='left'||id==='right'){vrNudge=.65;vrNudgeDir=id==='left'?-1:1}
}
function updateVRInput(dt){
 vrInput.clear();if(vrMode==='none')return;
 if(vrMode==='quest'&&xrSession){
  if(xrSession.visibilityState&&xrSession.visibilityState!=='visible')return;
  let trig=false,cancel=false;
  for(let source of xrSession.inputSources||[]){let gp=source.gamepad;if(!gp)continue;let axes=gp.axes||[],off=axes.length>=4?2:0,xx=axes[off]||0,yy=axes[off+1]||0;
   if(yy<-.28)vrInput.add('w');else if(yy>.28)vrInput.add('s');if(xx<-.3)vrInput.add('q');else if(xx>.3)vrInput.add('e');
   trig=trig||!!gp.buttons?.[0]?.pressed;cancel=cancel||!!gp.buttons?.[1]?.pressed
  }
  if(trig&&!lastTrigger){if(!held||reached)handleInteract();else if(vrHover)vrAction(vrHover);else vrTravel=!vrTravel}if(cancel&&!lastCancel){vrTravel=false;keys.clear()};lastTrigger=trig;lastCancel=cancel;
 }
 // Bluetooth gamepad is optional on both devices.
 if(vrMode==='phone')for(let gp of (navigator.getGamepads?.()||[])){if(!gp)continue;const x=gp.axes[0]||0,y=gp.axes[1]||0;if(y<-.3)vrInput.add('w');else if(y>.3)vrInput.add('s');if(x<-.3)vrInput.add('q');else if(x>.3)vrInput.add('e');let pressed=!!gp.buttons?.[0]?.pressed;if(pressed&&!lastTrigger){if(!held||reached)handleInteract();else vrTravel=!vrTravel}lastTrigger=pressed}
 if(vrTravel&&held&&!reached&&!vrInput.has('s'))vrInput.add('w');
 if(vrNudge>0){vrNudge=Math.max(0,vrNudge-dt);vrInput.add(vrNudgeDir<0?'q':'e')}
}
function gaze(dt){
 if(vrMode==='none'||!active)return;let id=panelHit();if(id!==vrHover){vrHover=id;vrDwell=0;vrLatch=''}else if(id&&vrLatch!==id){vrDwell+=dt;if(vrDwell>=1.05){vrLatch=id;vrAction(id)}}vrUI()
}
function enterVRMode(mode){
 vrMode=mode;vrTravel=false;vrNudge=0;vrHover=vrLatch='';vrDwell=0;lastTrigger=lastCancel=false;keys.clear();view='first';$('camera').disabled=true;vrPanel.visible=true;vrReticle.visible=true;rig.add(firstCargo);firstCargo.position.set(0,1.60,0);firstCargo.rotation.set(0,0,0);document.documentElement.classList.toggle('phoneVR',mode==='phone');$('mode').textContent=mode==='quest'?'Meta Quest VR':'スマホVR・左右分割';lastPanel='';resize();vrUI()
}
async function quest(){
 if(!render3||!navigator.xr)return;try{
  let session=await navigator.xr.requestSession('immersive-vr',{requiredFeatures:['local-floor'],optionalFeatures:['bounded-floor']});xrSession=session;session.addEventListener('end',()=>{xrSession=null;resetVR()},{once:true});session.addEventListener('visibilitychange',()=>{if(session.visibilityState!=='visible'){vrTravel=false;keys.clear();vrInput.clear()}});enterVRMode('quest');camera.position.set(0,0,0);camera.quaternion.identity();await renderer.xr.setSession(session)
 }catch(e){console.warn('WebXR start',e);xrSession=null;resetVR();$('msg').textContent='Meta Quest VRを開始できません。Questブラウザで直接開いてお試しください。';$('mode').textContent='WebXR開始不可・通常表示'}
}
function orientationEvent(e){if(e.alpha==null||e.beta==null||e.gamma==null)return;sensor={a:e.alpha,b:e.beta,g:e.gamma};}
function rawSensor(){let d=Math.PI/180,a=screen.orientation?.angle??window.orientation??0,q=new T.Quaternion();q.setFromEuler(new T.Euler(sensor.b*d,sensor.a*d,-sensor.g*d,'YXZ'));q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2));q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-a*d));return q}
async function phone(){
 if(!render3)return;if(vrMode==='phone'){exitVR();return}
 try{if(typeof DeviceOrientationEvent!=='undefined'&&typeof DeviceOrientationEvent.requestPermission==='function'){let granted=await DeviceOrientationEvent.requestPermission();if(granted!=='granted'){ $('msg').textContent='姿勢センサーの許可がありません。スマホ通常モードを使用してください。';return}}}catch(e){$('msg').textContent='姿勢センサーを開始できません。';return}
 sensor=null;sensorZero=null;window.addEventListener('deviceorientation',orientationEvent);enterVRMode('phone');try{if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch{}try{await screen.orientation?.lock?.('landscape')}catch{}
 setTimeout(()=>{if(vrMode==='phone'&&!sensor){exitVR();$('mode').textContent='スマホVR：姿勢センサー未取得（通常表示）';$('msg').textContent='横向きにしてセンサーを許可できる端末で実行してください。'}},4000)
}
function resetVR(){
 vrMode='none';vrInput.clear();vrTravel=false;vrNudge=0;vrHover=vrLatch='';keys.clear();window.removeEventListener('deviceorientation',orientationEvent);document.documentElement.classList.remove('phoneVR');if(!render3)return;$('mode').textContent=modelReady?'一人称3D・運搬シミュレーション':'3D昇降設備';rig.position.set(0,0,0);rig.quaternion.identity();camera.position.set(0,0,0);camera.quaternion.identity();camera.up.set(0,1,0);camera.add(firstCargo);firstCargo.position.set(0,0,0);vrPanel.visible=false;vrReticle.visible=false;renderer.setScissorTest(false);$('camera').disabled=false;resize()
}
function exitVR(){
 let mode=vrMode;if(mode==='quest'&&xrSession){let s=xrSession;vrTravel=false;s.end().catch(()=>{xrSession=null;resetVR()});return}
 resetVR();if(mode==='phone'){try{screen.orientation?.unlock?.()}catch{}if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{})}
}
function drawVR(dt,p,ux,uz){
 rig.position.set(p.x,p.y,p.z);rig.rotation.set(0,-lookDir-Math.PI/2,0);firstCargo.rotation.z=balance*.20;firstCargo.position.set(balance*.10,1.60,0);firstCargo.visible=held&&!done&&load!=='empty';avatar.visible=false;
 if(vrMode==='quest'){
  // WebXR supplies the room-relative eye pose and stereo projection.
  camera.position.set(0,0,0);camera.quaternion.identity();camera.up.set(0,1,0);renderer.render(scene,camera);gaze(dt);return
 }
 camera.position.set(0,1.60,0);if(sensor){let q=rawSensor();if(!sensorZero)sensorZero=q.clone().invert();camera.quaternion.copy(sensorZero).multiply(q)}else camera.quaternion.identity();
 camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);gaze(dt);if(vrMode!=='phone')return;
 stereo.update(camera);let w=innerWidth,h=innerHeight;renderer.setScissorTest(true);renderer.setViewport(0,0,w/2,h);renderer.setScissor(0,0,w/2,h);renderer.render(scene,stereo.cameraL);renderer.setViewport(w/2,0,w/2,h);renderer.setScissor(w/2,0,w/2,h);renderer.render(scene,stereo.cameraR);renderer.setScissorTest(false)
}

function frame(t){let dt=clamp((t-last)/1000,0,.05);last=t;updateVRInput(dt);simulate(dt);if(render3)draw3(dt);else{draw2();requestAnimationFrame(frame)}}
setup3();resize();window.addEventListener('resize',resize);if(params.get('type')&&types[params.get('type')])choose();else menu();if(render3)renderer.setAnimationLoop(frame);else requestAnimationFrame(frame)
})();
