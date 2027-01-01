(()=>{
'use strict';
const $=id=>document.getElementById(id),T=window.THREE,types={Frame:'枠組足場',Wedge:'くさび緊結式足場'},params=new URLSearchParams(location.search);
const loads={
 empty:{name:'空荷',width:0,height:0,depth:0},
 box:{name:'資材箱',width:.42,height:.30,depth:.30},
 large:{name:'大型資材箱',width:.65,height:.48,depth:.35},
 timber:{name:'長尺資材（木材束）',width:1.18,height:.15,depth:.19}
};
const grips={
 close:{label:'両手・身体に引き寄せる',x:0,y:1.02,z:.29,reach:.20,occlusion:.18,hands:0},
 forward:{label:'両手・身体から離して持つ',x:0,y:1.14,z:.55,reach:.53,occlusion:.46,hands:0},
 high:{label:'両手・胸の高さで抱える',x:0,y:1.40,z:.40,reach:.37,occlusion:.85,hands:0},
 right:{label:'右手・身体の右側に持つ',x:.31,y:.88,z:.14,reach:.10,occlusion:.10,hands:1},
 left:{label:'左手・身体の左側に持つ',x:-.31,y:.88,z:.14,reach:.10,occlusion:.10,hands:1}
};
// Nominal training dimensions in metres. No structural certification.
const dims={Frame:{h:1.7,bay:1.829,width:1.219,tread:.45,steps:9,post:.0427,name:'建わく'},Wedge:{h:1.8,bay:1.8,width:1.2,tread:.50,steps:10,post:.0486,name:'支柱'}};
let weight=10,grip='close',rail='full',harness='none',longBalance=0,fatigue=0,menuResume=false,towerGroup=null,tether=null;
const dim=()=>dims[type],topHeight=()=>3*dim().h;
const loadLabel=()=>load==='empty'?'空荷':loads[load].name+' '+weight+' kg・'+grips[grip].label;
const harnessLabel=()=>({none:'なし',loose:'装着・未接続',linked:'装着・接続（仮定）'})[harness];
const missingRail=()=>rail==='missing';

let type=types[params.get('type')]?params.get('type'):'Frame',load='empty',active=false,held=false,reached=false,done=false,dist=0,balance=0,peak=0,unstable=0,pauses=0,movePrev=false,elapsed=0,view='first',last=performance.now(),quizAt=0,score=0,resultReason='',render3=false,modelReady=false,baseModel=null,renderer,scene,camera,firstCargo,avatar,stageCargo,goalCargo,lookDir=0,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let phase='up',fallStyle='stair',fall=null,maxHeight=0,fallCargo=null,edgeRailGroup=null;
const keys=new Set(),clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function el(tag,label,cls){let n=document.createElement(tag);if(label!=null)n.textContent=label;if(cls)n.className=cls;return n}
function section(title,description,kicker='職業訓練｜資材運搬'){
 if(vrMode!=='none')exitVR();active=false;keys.clear();$('modal').hidden=false;['hud','actions','pad','msg'].forEach(id=>$(id).classList.add('hidden'));let a=el('article',null,'card');a.append(el('div',kicker,'eyebrow'),el('h2',title),el('p',description));$('modal').replaceChildren(a);return a
}
function btn(a,title,desc,fn,primary=false){let b=el('button',title,'choice'+(primary?' primary':''));if(desc)b.append(el('small',desc));b.onclick=fn;a.append(b);return b}
function sources(a){let box=el('div','参考資料','source');for(let [name,url] of [['旭機材：枠組足場・階段枠の規格寸法','https://asahikizai.com/sogo5/book/pdf/84.pdf'],['アルインコ：くさび緊結式足場・支柱規格','https://alinco.co.jp/lease/product/detail/supports/'],['ULU KAS：くさび式アルミ階段規格','https://www.ulukas.jp/product/product01-3/'],['秋田労働局：足場からの墜落・転落防止','https://jsite.mhlw.go.jp/akita-roudoukyoku/content/contents/002686148.pdf'],['厚生労働省：労働安全衛生規則（第564条：足場の組立て等の作業）','https://www.mhlw.go.jp/web/t_doc?dataId=74003000&dataType=0&pageNo=10'],['厚生労働省：階段昇降時などの墜落・転落防止のポイント','https://www.mhlw.go.jp/file/06-Seisakujouhou-11300000-Roudoukijunkyokuanzeneiseibu/syougyou2.pdf#page=60'],['職場のあんぜんサイト：足場上で資材受取り中によろめいた事例','https://anzeninfo.mhlw.go.jp/hiyari/hiy_0299.html']]){let l=el('a',name);l.href=url;l.target='_blank';l.rel='noopener noreferrer';box.append(el('br'),l)}a.append(box)}
function goBack(){if(parent!==window)parent.postMessage({type:'steel-return-lots'},location.origin);else location.assign('../../polytech-bunjo-walk/#map')}
function selectField(a,title,options,current){
 let row=el('label',null,'condition');row.append(el('strong',title));let input=el('select');for(let [val,label] of options){let o=el('option',label);o.value=val;input.append(o)}input.value=String(current);row.append(input);a.append(row);return input
}
function resumeWalk(){if(fall)return;active=true;$('modal').hidden=true;['hud','actions','pad','msg'].forEach(id=>$(id).classList.remove('hidden'));keys.clear();updateHUD()}
function menu(){
 menuResume=active&&!fall;let a=section('体験条件','条件変更はここだけで行います。適用すると地上から再開します。','足場｜設定');
 let group=el('div',null,'setting-grid');a.append(group);
 let ty=selectField(group,'足場の種類',Object.entries(types),type);
 let rr=selectField(group,'手すり',[['full','あり（標準）'],['missing','なし（中段階段外側の一部）']],rail);
 let lo=selectField(group,'運搬する資材',Object.entries(loads).map(([k,v])=>[k,k==='empty'?'荷物なし（空荷）':v.name]),load);
 let wt=selectField(group,'資材の質量（仮想）',[3,5,10,15,20,25].map(v=>[v,v+' kg']),weight);
 let gr=selectField(group,'持ち方',Object.entries(grips).map(([k,v])=>[k,v.label]),grip);
 let ha=selectField(group,'フルハーネス型墜落制止用器具',[['none','なし'],['loose','あり・未接続'],['linked','あり・指定取付設備に接続（仮定）']],harness);
 let fs=selectField(group,'姿勢を崩した場合',[['stair','転倒・転落・墜落を再現'],['stop','危険予知：転落前に自動停止']],fallStyle==='stop'?'stop':'stair');
 let label=el('label',null,'small'),ck=el('input');ck.type='checkbox';ck.checked=reduce;label.append(ck,document.createTextNode(' 画面の揺れを抑える（落下時は観察視点）'));group.append(label);
 let sync=()=>{wt.disabled=gr.disabled=lo.value==='empty'};lo.onchange=sync;sync();
 a.append(el('p','質量・持ち方・重心は仮想比較用。表示値は安全限界ではありません。代表規格：枠組 H1700／L1829／幅1219 mm、くさび H1800／L1800／幅1200 mm。手すりなし・未接続は不安全状態の学習用です。接続時も落下距離や取付設備などの条件により結果は異なります。','warn small'));
 btn(a,'条件を適用して地上から開始',null,()=>{let change=type!==ty.value;type=ty.value;rail=rr.value;load=lo.value;weight=Number(wt.value);grip=gr.value;harness=ha.value;fallStyle=fs.value;reduce=ck.checked;if(change)makeRoute();if(render3)buildTower();start(load)},true);
 if(menuResume)btn(a,'変更せず歩行に戻る',null,resumeWalk);
 btn(a,'危険箇所の短縮教材を開く',null,()=>location.assign('./?lesson=1'));
 btn(a,'分譲地に戻る',null,goBack);sources(a)
}
function choose(){menu()}
// Switchback staircase: the physical route and geometry use the same dimensions.
let pts=[],segments=[],total=0,geo={};
function makeRoute(){
 const d=dim(),l=1.00,r=l+d.bay,z1=-d.width*.25,z2=-d.width*.75,land=.67;
 geo={l,r,z1,z2,land,left:l-land,right:r+land,front:-d.width,back:0};
 pts=[[r+land+1.2,0,z1],[r,0,z1],[l,d.h,z1],[l-land*.52,d.h,z1],[l-land*.52,d.h,z2],[l,d.h,z2],[r,2*d.h,z2],[r+land*.52,2*d.h,z2],[r+land*.52,2*d.h,z1],[r,2*d.h,z1],[l,3*d.h,z1],[l-land*.52,3*d.h,z1],[-.92,3*d.h,z1]];
 segments=[];total=0;for(let i=1;i<pts.length;i++){let a=pts[i-1],b=pts[i],len=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);segments.push({a,b,len,start:total,end:total+len});total+=len}
}
makeRoute();

function pos(d){d=clamp(d,0,total);let s=segments.find(q=>d<=q.end+.00001)||segments.at(-1),t=clamp((d-s.start)/s.len,0,1);return {x:s.a[0]+(s.b[0]-s.a[0])*t,y:s.a[1]+(s.b[1]-s.a[1])*t,z:s.a[2]+(s.b[2]-s.a[2])*t,t,segment:segments.indexOf(s),stair:s.b[1]!==s.a[1]}}
function heading(d){let a=pos(Math.max(0,d-.32)),b=pos(Math.min(total,d+.50));return Math.atan2(b.z-a.z,b.x-a.x)}
function start(k){
 load=k;active=true;held=k!=='empty';reached=false;done=false;phase='up';fall=null;maxHeight=0;dist=balance=longBalance=fatigue=peak=unstable=pauses=elapsed=0;movePrev=false;resultReason='';keys.clear();view='first';lookDir=heading(0);$('modal').hidden=true;['hud','actions','pad','msg'].forEach(id=>$(id).classList.remove('hidden'));
 $('kind').textContent=types[type];$('camera').disabled=!render3;$('camera').textContent='全景に切替';$('mode').textContent=render3?'一人称3D・階段昇降体験':'図解モード・階段昇降体験';
 $('phone').disabled=!render3;$('quest').disabled=!render3||!vrSupport;$('fallShade').style.opacity=0;syncModel();updateHUD()
}
function canMove(){return active&&!fall&&(phase==='down'||phase==='up')}
function handleInteract(){
 if(!active||fall)return;
 if(phase==='top'){done=true;held=false;reached=false;phase='down';dist=total;balance=longBalance=unstable=0;keys.clear();vrTravel=false;syncModel();updateHUD()}
}

function fallPoint(){return fall?fall.visual:pos(dist)}
function updateHUD(){
 let p=fallPoint(),completed=phase==='down'?total+(total-dist):phase==='top'?total:dist;
 $('height').textContent=Math.max(0,fall?p.y:pos(dist).y).toFixed(2);$('max').textContent=topHeight().toFixed(2);$('progress').style.width=(completed/(2*total)*100).toFixed(1)+'%';$('needle').style.left=(50+balance*48).toFixed(1)+'%';$('foreNeedle').style.left=(50+longBalance*48).toFixed(1)+'%';
 $('route').textContent=fall?'落下・転落の再現':phase==='top'?'最上層・折返し':phase==='down'?'下り：最上層 → 地上':'上り：地上 → 最上層';
 $('load').textContent=phase==='down'?'荷下ろし済み・空荷':loadLabel();$('equipment').textContent='手すり：'+(missingRail()?'一部なし':'あり')+'｜ハーネス：'+harnessLabel();
 $('dims').textContent='層高 '+dim().h.toFixed(2)+' m ・階段幅 '+(dim().tread*1000).toFixed(0)+' mm';
 let magnitude=Math.max(Math.abs(balance),Math.abs(longBalance));
 let stage=fall?(fall.contact?'接触・停止':fall.kind==='arrest'?'墜落制止の模式再現':'仮想の転落・墜落中'):phase==='top'?'最上層・荷受け場所':magnitude>.67?'危険：バランスが大きく崩れています':pos(dist).stair?(phase==='down'?'階段を下りている':'階段を上っている'):pos(dist).y<.01?'地上・昇降口':'踊り場・方向転換';
 $('state').textContent=stage;$('state').className=fall||magnitude>.67?'danger':magnitude>.38?'warn':'';
 let msg=fall?(fall.contact?'仮想の動作が停止しました。':'仮想の落下を表示中。'):phase==='top'?'折返しボタンで階段を下ります。':magnitude>.67?'危険なふらつき。前進を止め、運搬中止を検討しましょう。':phase==='down'?'前進で階段を下り、地上まで戻ります。':held?'前進／後退と姿勢補正。荷物の重さ・持ち方で重心が変化します。':'W / ↑ または前進ボタンで歩行。条件はメニューから変更。';
 if(!fall&&missingRail()&&pos(dist).segment===5&&pos(dist).t>.10&&pos(dist).t<.90)msg='注意：外側の手すりが欠落。現場では進入せず、責任者へ報告します。';
 if(!fall&&held&&pos(dist).stair&&loads[load].width>dim().tread+.015&&!missingRail())msg='注意：資材幅が階段幅を超えています。現場では無理に進まず運搬方法を変更します。';
 if($('msg').textContent!==msg)$('msg').textContent=msg;
 $('interact').classList.toggle('hidden',phase!=='top'||!!fall);$('interact').disabled=phase!=='top'||!!fall;$('interact').textContent=held?'荷下ろし・下りへ':'下りへ';
 $('pad').classList.toggle('hidden',!canMove());$('camera').disabled=!render3||!!fall||vrMode!=='none';$('reset').disabled=!!fall;$('stop').disabled=!!fall;$('phone').disabled=!render3||!!fall;$('quest').disabled=!render3||!vrSupport||!!fall
}
const pressed=k=>keys.has(k)||vrInput.has(k);
// Combined body/load COM; feet support, reach, stair slope, visibility and accumulated effort.
// Dimensionless dynamic index for learning, not a load capacity or injury model.
function massModel(){
 let m=held&&load!=='empty'?weight:0,g=grips[grip],ratio=m/(70+m),scale=m/20;
 let sx=ratio*g.x,sz=ratio*g.reach,obsc=m?g.occlusion*(load==='large'?1.35:load==='timber'?.50:1):0;
 return {m,g,sx,sz,obsc,scale}
}
function simulate(dt){
 if(!active)return;if(fall){stepFall(dt);return}if(!canMove())return;let f=(pressed('w')?1:0)-(pressed('s')?1:0),cor=(pressed('e')?1:0)-(pressed('q')?1:0),descending=phase==='down',m=massModel(),p=pos(dist);
 if(f){elapsed+=dt;fatigue=clamp(fatigue+dt*m.scale*.019,0,1);let narrow=(.50/dim().tread),stair=p.stair?1:0,turn=(!p.stair&&p.y>.02)?1:0,freeHand=m.m===0||m.g.hands===1,assist=rail==='full'&&freeHand?.72:1;
  let speed=(.96/(1+m.scale*.58))*(p.stair?.72:1)*(descending?.88:1)*(vrMode==='none'?1:.85);
  let oscillation=Math.sin(elapsed*3.0)*(.045+.24*m.scale)+Math.sin(elapsed*5.5)*.075*m.scale;
  let lat=(m.sx/.105+oscillation+narrow*(.075*m.scale+.11*fatigue)*(turn?1.7:1))*assist;
  let widthPenalty=m.m&&stair?Math.max(0,(loads[load].width-dim().tread)/dim().tread)*.14:0;let fore=(m.sz/.115+.32*m.scale*m.obsc*stair+widthPenalty+.12*fatigue+.10*m.scale*Math.sin(elapsed*2.8))*(stair?1.18:1)*(descending?1.13:1)*assist;
  balance+=dt*((lat-balance)*1.8+cor*1.50);
  longBalance+=dt*((fore-longBalance)*1.65-(Math.abs(cor)*.10));
  dist=clamp(dist+f*(descending?-1:1)*speed*dt*(Math.max(Math.abs(balance),Math.abs(longBalance))>.75?.62:1),0,total);
 }else{if(movePrev)pauses++;balance+=dt*(cor*.72-balance*2.3);longBalance+=dt*(-longBalance*2.7);fatigue=Math.max(0,fatigue-dt*.035)}
 movePrev=!!f;balance=clamp(balance,-1,1);longBalance=clamp(longBalance,-1,1);let magnitude=Math.hypot(balance,longBalance*.9);peak=Math.max(peak,Math.min(1,magnitude));maxHeight=Math.max(maxHeight,pos(dist).y);unstable=magnitude>.92&&f?unstable+dt:Math.max(0,unstable-dt*2);
 if(unstable>.55){if(fallStyle==='stop'){finish('ヒヤリ・ハット：姿勢が大きく崩れた','危険なふらつきを検出し、転落前に体験を停止しました。責任者と作業方法を見直しましょう。');return}beginFall();return}
 if(!descending&&dist>=total-.001){dist=total;reached=true;phase='top';keys.clear();vrTravel=false;balance=longBalance=0;maxHeight=topHeight();syncModel()}
 if(descending&&dist<=.001){dist=0;phase='complete';keys.clear();finish('往復昇降完了','地上から最上層へ上り、荷受け場所を経由して階段で地上に戻りました。仮想体験で往復できても、実際に危険な運搬が安全になるわけではありません。');return}
 updateHUD()
}

function beginFall(){
 let p=pos(dist),s=segments[p.segment],down=phase==='down',edge=missingRail()&&p.stair&&p.segment===5&&p.t>.10&&p.t<.90&&((!down&&balance<-.40)||(down&&balance>.40));
 let kind=edge?(harness==='linked'&&p.y>1.55?'arrest':'edge'):p.stair?'stair':'landing',lower=p.stair?s.start:dist,dir=heading(dist)+(down?Math.PI:0),hadLoad=held&&load!=='empty',direction=kind==='stair'?heading((s.start+s.end)/2)+Math.PI:dir+Math.sign(balance)*Math.PI/2;
 let offset=balance*Math.min(.13,dim().tread*.27),rx=-Math.sin(dir),rz=Math.cos(dir),start={x:p.x+rx*offset,y:p.y,z:p.z+rz*offset};
 fall={kind,t:0,origin:dist,lower,originPoint:start,fromHeight:p.y,visual:{...start},bodyY:p.y+.88,rotation:0,heading:direction,hadLoad,contact:false,contactT:0,toHeight:p.y,crate:{x:start.x+Math.cos(dir)*.4,y:p.y+1.08,z:start.z+Math.sin(dir)*.4,r:0},camera:{x:start.x+3.1,y:p.y+2.05,z:start.z-4.0},anchor:{x:start.x,y:p.y+2.0,z:geo.z2}};
 keys.clear();vrInput.clear();vrTravel=false;vrNudge=0;movePrev=false;hadLoad&& (held=false);if(render3){syncModel();if(fallCargo&&hadLoad){let spec=loads[load];clearGroup(fallCargo);crate(fallCargo,spec.width,spec.height,spec.depth,[0,0,0]);fallCargo.visible=true}}if(vrMode!=='none'){vrPanel.visible=false;vrReticle.visible=false}
 updateHUD()
}
function stepFall(dt){
 let f=fall;f.t+=dt;
 if(!f.contact){
 if(f.kind==='edge'||f.kind==='arrest'){
  // A visible lateral stumble leads through the intentionally missing outer rail. Free fall starts only after leaving the stair.
  let a=clamp(f.t/.42,0,1),flight=Math.max(0,f.t-.42),z=f.originPoint.z+(geo.front-.20-f.originPoint.z)*a-.76*flight;
  let drop=4.905*flight*flight,limit=f.kind==='arrest'?.82:f.fromHeight;drop=Math.min(drop,limit);f.visual.x=f.originPoint.x+.12*flight;f.visual.z=z;f.bodyY=Math.max(.34,f.fromHeight+.88-drop-.16*a);f.visual.y=Math.max(0,f.fromHeight-drop);
  f.rotation=clamp(f.t/.62,0,1)*1.50+Math.min(.35,flight*.28);
  f.crate.x=f.originPoint.x+.25+.24*flight;f.crate.z=z-.25;f.crate.y=Math.max(loads[load].height/2,f.fromHeight+1.03-4.905*flight*flight);f.crate.r=f.t*3.5;
  if(f.kind==='arrest'&&drop>=limit){f.contact=true;f.toHeight=f.fromHeight-limit;f.visual.y=f.toHeight;f.rotation=.42;f.bodyY=f.toHeight+.72}else if(f.kind==='edge'&&drop>=limit&&flight>.1){f.contact=true;f.toHeight=0;f.visual.y=0;f.bodyY=.34}
 }else if(f.kind==='stair'){
  // Slide/tumble down the same stair flight rather than passing through intact rails or floors.
  let travel=.40*f.t+2.15*f.t*f.t,d=Math.max(f.lower,f.origin-travel),p=pos(d),roll=clamp(f.t/.46,0,1),bump=Math.max(0,Math.sin(f.t*13))*.11*(1-roll*.55);
  f.visual={x:p.x,y:p.y,z:p.z+.10*Math.sin(f.t*5)};f.bodyY=p.y+.88*(1-roll)+.34*roll+bump;f.rotation=roll*1.48+.14*Math.sin(f.t*10)*roll;
  let d2=Math.max(f.lower,f.origin-.26-(.52*f.t+2.7*f.t*f.t)),q=pos(d2);f.crate.x=q.x;f.crate.z=q.z-.20;f.crate.y=q.y+Math.max(loads[load].height/2,.15)+Math.max(0,Math.sin(f.t*10))*.17;f.crate.r=f.t*4;
  if(d<=f.lower+.002&&f.t>.45){f.contact=true;f.toHeight=p.y;f.rotation=1.49;f.bodyY=p.y+.34}
 }else{
  let t=clamp(f.t/.75,0,1),shift=.30*Math.sin(t*Math.PI/2);f.visual={x:f.originPoint.x,y:f.fromHeight,z:f.originPoint.z};f.bodyY=f.fromHeight+.88-.54*t*t;f.rotation=t*1.48;f.crate.x=f.originPoint.x+Math.cos(f.heading)*shift;f.crate.z=f.originPoint.z+Math.sin(f.heading)*shift;f.crate.y=f.fromHeight+Math.max(loads[load].height/2,1.05-.74*t*t);f.crate.r=t*1.6;if(t===1){f.contact=true;f.toHeight=f.fromHeight}
 }
 }
 if(f.contact){f.contactT+=dt;if(f.hadLoad)f.crate.y=Math.max((f.kind==='arrest'?0:f.toHeight)+loads[load].height/2,f.crate.y-dt*(f.kind==='arrest'?4.0:1.4));if(vrMode==='none')$('fallShade').style.opacity=Math.min(.45,f.contactT*.36);
 if(f.contactT>=1.25){let amount=Math.max(0,f.fromHeight-f.toHeight),title=f.kind==='arrest'?'仮想墜落制止：接続した器具で停止':f.kind==='edge'?'仮想墜落：足場外へ落下':f.kind==='stair'?'仮想転落：階段を転落':'仮想転倒：踊り場・地上';finish(title,'高さの変化 '+amount.toFixed(1)+' m（模式）。'+(f.kind==='arrest'?'適切な強度の取付設備・必要な落下空間等が確保された仮定で制止を模式再現しました。器具を使っても必ず無傷とは限りません。':f.kind==='edge'?'防護が欠落した箇所から足場外に落下した状況です。':f.kind==='stair'?'ふらつき、階段の踏面を経て下側の踊り場に至る状況です。':'姿勢を崩し、その床面で転倒した状況です。')+' 実際の傷害を予測するものではありません。作業方法を見直しましょう。');return}}
 updateHUD()
}
function finish(title,desc){resultReason=title;let a=section(title,desc,'昇降体験｜振り返り'),m=el('div',null,'metrics');for(let [value,label] of [[maxHeight.toFixed(1)+' m','最高到達高さ'],[Math.round(peak*100)+'%','最大ふらつき（模式）'],[pauses+' 回','移動中の停止']]){let n=el('div');n.append(el('strong',value),el('span',label));m.append(n)}a.append(m,el('p','高さ・ふらつき・落下の動きは仮想教材上の模式値で、人体の安定性や実際の安全性・傷害を示すものではありません。','warn small'));btn(a,'確認問題へ','階段の昇降や荷物運搬時の危険を振り返る。',()=>{quizAt=score=0;quiz()},true);if(fall)btn(a,'落下を観察視点でもう一度再現','落下した作業者と荷物を横から確認する。',replayFall);btn(a,'同じ条件を地上から体験',null,()=>start(load));btn(a,'メニューで条件を変更',null,menu);sources(a)}
const questions=[
 {q:'荷物を両手で抱えて階段を昇ると、何が起きやすくなりますか？',opts:['足元の確認や手すりの利用がしにくくなり、姿勢が不安定になる','荷物を持つことで姿勢が必ず安定する','足場の構造に違いがあれば危険はなくなる'],correct:0,why:'足元の視認や手すりの利用が難しくなることが危険要因です。'},
 {q:'昇降中に無理な荷物の運搬が必要と分かったら？',opts:['急いで上まで運ぶ','作業を止めて報告し、適切な荷揚げ方法・受渡し方法を検討する','周囲が見えなくても慣れればよい'],correct:1,why:'作業を中止して責任者と方法を検討します。運搬設備や作業計画は現場の条件・資格・法令に応じて選びます。'},
 {q:'荷下ろし後、足場を下りるときの判断は？',opts:['足場の外側を伝って近道する','階段から飛び降りる','所定の昇降設備を使い、足元を確認して下りる'],correct:2,why:'昇降設備を利用し、飛び降りや近道を避けます。実際の作業は責任者の指示・現場ルール・安全設備に従います。'}
];
function quiz(){let item=questions[quizAt],a=section(item.q,types[type]+'｜資材運搬','確認問題 '+(quizAt+1)+' / '+questions.length),bs=item.opts.map((s,i)=>btn(a,s,null,()=>{let ok=i===item.correct;if(ok)score++;for(let b of bs)b.disabled=true;a.append(el('div',(ok?'正解：':'振り返り：')+item.why,'feedback'+(ok?'':' bad')));btn(a,quizAt===questions.length-1?'結果を確認':'次の問題',null,()=>{quizAt++;if(quizAt===questions.length)quizSummary();else quiz()},true)}));btn(a,'メニューで条件を変更',null,menu);sources(a)}
function quizSummary(){let a=section(score+' / '+questions.length+' 問正解','運搬そのものを急ぐのではなく、危険の回避と作業方法の見直しを優先することを学習しました。','学習結果');btn(a,'別の荷物・足場で比較',null,menu,true);btn(a,'足場の危険体験に戻る',null,goBack);sources(a)}
// Real-time rendering uses the existing Blender GLB and additional schematic stair/landing geometry.
const diagram=$('diagram'),ctx=diagram.getContext('2d');
function setup3(){
 if(!T)return;try{renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;renderer.domElement.setAttribute('aria-label','一人称の資材運搬と足場階段');$('view').prepend(renderer.domElement);scene=new T.Scene();scene.background=new T.Color(0xc2dae7);scene.fog=new T.Fog(0xc2dae7,27,65);camera=new T.PerspectiveCamera(70,1,.045,90);scene.add(camera,new T.HemisphereLight(0xebf6ff,0x6b6458,2.2));let sun=new T.DirectionalLight(0xffedd0,2.1);sun.position.set(14,17,-12);scene.add(sun);buildTower();firstCargo=new T.Group();camera.add(firstCargo);stageCargo=new T.Group();goalCargo=new T.Group();avatar=new T.Group();fallCargo=new T.Group();fallCargo.visible=false;scene.add(stageCargo,goalCargo,avatar,fallCargo);render3=true;diagram.hidden=true;makeVR();resize();syncModel();modelReady=true}catch(e){console.warn('3D unavailable; diagram mode',e);renderer?.domElement.remove();diagram.hidden=false;render3=false}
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
  if(!o.isMesh||o.material.isMeshBasicMaterial){signs.push(o);continue}
  o.updateMatrix();let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();g.applyMatrix4(o.matrix);
  let a=g.getAttribute('position'),n=g.getAttribute('normal'),u=g.getAttribute('uv');
  let b=buckets.get(o.material.id);if(!b){b={m:o.material,p:[],n:[],u:[]};buckets.set(o.material.id,b)}
  for(let i=0;i<a.count;i++){b.p.push(a.getX(i),a.getY(i),a.getZ(i));b.n.push(n.getX(i),n.getY(i),n.getZ(i));b.u.push(u?u.getX(i):0,u?u.getY(i):0)}
  group.remove(o);o.geometry.dispose();g.dispose()
 }
 for(const b of buckets.values()){let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.u,2));g.computeBoundingSphere();group.add(new T.Mesh(g,b.m))}
}
function texture(kind){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128;let c=canvas.getContext('2d'),seed=331;function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
 c.fillStyle=kind==='wood'?'#ab825c':kind==='concrete'?'#a6aaa7':kind==='tread'?'#a6b1b5':'#a0adb1';c.fillRect(0,0,128,128);
 for(let i=0;i<850;i++){let x=rand()*128,y=rand()*128,grey=rand()<.5?'0,0,0':'255,255,255';c.fillStyle='rgba('+grey+','+(.03+rand()*.13)+')';c.fillRect(x,y,kind==='wood'?1+rand()*28:1+rand()*5,kind==='wood'?1:1+rand()*3)}
 if(kind==='tread'){for(let y=5;y<128;y+=12)for(let x=5;x<128;x+=12){c.fillStyle='#56666c';c.fillRect(x,y,6,2);c.fillStyle='#d8e0de';c.fillRect(x,y+2,6,1)}}
 if(kind==='wood'){for(let i=0;i<12;i++){let y=rand()*128;c.fillStyle='#76533a55';c.fillRect(0,y,128,.7)}}
 let t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t
}
function surface(name,color,metal,rough,kind){let m=mat(name,color,metal,rough);if(!m.map){m.map=texture(kind);m.needsUpdate=true}return m}
function buildTower(){
 if(towerGroup){scene.remove(towerGroup);clearGroup(towerGroup)}
 let g=new T.Group();towerGroup=new T.Group();edgeRailGroup=new T.Group();towerGroup.add(g,edgeRailGroup);scene.add(towerGroup);
 const d=dim(),h=d.h,bay=d.bay,w=d.width,{l,r,z1,z2,land,left,right,front,back}=geo,top=topHeight(),radius=d.post/2;
 const steel=surface('galv',0xe2e7e8,.63,.47,'galv'),dark=mat('joint',0x526369,.5,.53),deck=surface('nonSlip',0xc6d2d5,.47,.52,'tread'),stripe=mat('mark',0xeebf4e,.05,.73),ground=surface('concrete',0xc4c2b5,.02,.93,'concrete'),wood=surface('woodGrain',0xd2af83,.02,.9,'wood'),wall=surface('building',0xe2ded0,.01,.92,'concrete'),glass=mat('window',0x5a8194,.28,.33),anchorMat=mat('lifeline',0xb74531,.42,.55);
 box(g,24,.20,17,-1,-.13,-4,ground);
 // Building facade, setback from inside scaffold posts. Three separate work bays.
 let workEnd=left-3*bay;box(g,3*bay+.7,top+1.55,.55,(workEnd+left)/2,(top+1.55)/2,.70,wall);
 for(let y of [.95,2.85,4.72])for(let x=left-bay*.5;x>workEnd;x-=bay){box(g,bay*.57,.92,.025,x,y,.41,dark);box(g,bay*.52,.85,.025,x,y,.39,glass);box(g,.028,.85,.035,x,y,.37,steel)}
 // Base plates, adjustable screw jacks and tubes. Frame and wedge have different components.
 let xs=[workEnd,workEnd+bay,workEnd+2*bay,left,l,r,right],zPosts=[back,front];
 for(let x of xs)for(let z of zPosts){
  box(g,.30,.045,.25,x,.023,z,wood);box(g,.15,.015,.15,x,.055,z,dark);pipe(g,[x,.06,z],[x,.23,z],.018,dark);box(g,.105,.024,.105,x,.15,z,steel);
  pipe(g,[x,.17,z],[x,top+1.0,z],radius,steel,10);
  if(type==='Wedge')for(let yy=.45;yy<=top+.91;yy+=.45){box(g,.092,.024,.092,x,yy,z,dark);for(let a of [-1,1])box(g,.032,.065,.027,x+a*.041,yy+.018,z,steel)}
  else for(let yy=h;yy<=top+.02;yy+=h){pipe(g,[x,yy-.08,z],[x,yy+.08,z],radius+.004,dark);box(g,.075,.021,.07,x,yy-.10,z,steel)}
 }
 // Cross members, toe boards and working-deck boards. Open staircase bays have no blocking deck.
 for(let level=0;level<=3;level++){
  let y=level*h;
  for(let j=0;j<xs.length-1;j++)for(let z of zPosts)pipe(g,[xs[j],y+.12*(level===0)-.035,z],[xs[j+1],y+.12*(level===0)-.035,z],.021,steel);
  for(let x of xs)pipe(g,[x,y-.055,back],[x,y-.055,front],.023,steel);
  if(level===0)continue;
  for(let j=0;j<3;j++){
   let xa=workEnd+j*bay,xb=xa+bay;
   for(let [z,ww] of [[-.25,.50],[-.76,.50],[-w+.08,.15]]){if(z-ww/2<front-.01)continue;box(g,bay-.014,.055,ww-.012,(xa+xb)/2,y-.028,z,deck);for(let xx of [xa+.033,xb-.033])box(g,.052,.016,ww,xx,y-.007,z,dark)}
   // X braces (frames) vs ledger/midrail and wedge joint heads (wedge). Independent of removable stair rails.
   if(type==='Frame'){pipe(g,[xa,y-.12,front],[xb,y-h+.14,front],.013,steel);pipe(g,[xa,y-h+.14,front],[xb,y-.12,front],.013,steel)}
   else {pipe(g,[xa,y+.45,front],[xb,y+.45,front],.021,steel);if(j===0)pipe(g,[xa,y-h+.14,front],[xb,y-.12,front],.014,dark)}
   for(let hh of [.50,1.0])pipe(g,[xa,y+hh,front],[xb,y+hh,front],.021,steel);
   box(g,bay,.12,.028,(xa+xb)/2,y+.06,front,steel);
   // Wall ties indicated by short transverse tubes at the inside line.
   if(j%2===0)pipe(g,[xa,y+.22,0],[xa,y+.22,.42],.021,dark)
  }
  for(let hh of [.50,1])pipe(g,[workEnd,y+hh,0],[workEnd,y+hh,front],.021,steel);
 }
 // Main frame transverse braces on building side of the stair tower.
 for(let i=0;i<3;i++){let yy=i*h;pipe(g,[l,yy+.12,back],[r,yy+h-.12,back],.014,steel);if(type==='Frame')pipe(g,[r,yy+.12,back],[l,yy+h-.12,back],.014,steel)}
 // Ground walk begins well outside the tower. Landing slabs span both stair lanes.
 box(g,land+.90,.05,d.tread+.10,r+land*.32,.001,z1,deck);
 for(let [x,y] of [[l-land/2,h],[r+land/2,2*h],[l-land/2,top]]){
  box(g,land,.065,w,x,y-.0325,(front+back)/2,deck);
  let outer=x<l?left:right;
  // at the top landing the workfloor connection at left remains open.
  if(y<top-.01){for(let hh of [.50,1.0])pipe(g,[outer,y+hh,front],[outer,y+hh,back],.021,steel);box(g,.025,.12,w,outer,y+.06,(front+back)/2,steel)}
  for(let z of [front,back]){for(let hh of [.50,1.0])pipe(g,[x-land/2,y+hh,z],[x+land/2,y+hh,z],.021,steel);box(g,land,.12,.025,x,y+.06,z,steel)}
  if(y===top)box(g,.35,.01,d.tread,l-land*.54,y+.005,z1,stripe)
 }
 for(let i=0;i<3;i++){
  let a=pts[[1,5,9][i]],b=pts[[2,6,10][i]],z=a[2],sign=Math.sign(b[0]-a[0]),n=d.steps,run=d.bay/n;
  for(let j=0;j<n;j++){
   let t=(j+.5)/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+h*(j+1)/n;
   box(g,run*.93,.042,d.tread,x,y-.021,z,deck);
   box(g,.019,.006,d.tread,x+sign*run*.42,y+.001,z,stripe);
   // Stair tread end plates and metal side brackets.
   for(let sg of [-1,1])box(g,.055,.07,.027,x,y-.047,z+sg*d.tread*.50,dark)
  }
  for(let sg of [-1,1]){
   let zz=z+sg*(d.tread*.5+.025),isOuter=i===1&&sg<0;
   pipe(g,[a[0],a[1]-.10,zz],[b[0],b[1]-.10,zz],.035,dark);
   for(let ht of [.50,1.0]){
    if(isOuter){for(let [t0,t1,grp] of [[0,.10,g],[.10,.90,edgeRailGroup],[.90,1,g]])pipe(grp,[a[0]+(b[0]-a[0])*t0,a[1]+h*t0+ht,zz],[a[0]+(b[0]-a[0])*t1,a[1]+h*t1+ht,zz],.021,steel)}
    else pipe(g,[a[0],a[1]+ht,zz],[b[0],b[1]+ht,zz],.021,steel)
   }
   for(let t of [0,.10,.50,.90,1]){if(!isOuter&&[.10,.90].includes(t))continue;let x=a[0]+(b[0]-a[0])*t,y=a[1]+h*t;pipe(isOuter&&t===.50?edgeRailGroup:g,[x,y-.06,zz],[x,y+1.01,zz],.021,steel);box(g,.069,.045,.069,x,y+.42,zz,dark)}
  }
  // Dedicated modelled overhead anchor/lifeline, separate from the stair rails.
  if(harness==='linked'){
   pipe(g,[a[0],a[1]+2.0,z],[b[0],b[1]+2.0,z],.009,anchorMat);
   for(let node of [a,b]){let zSide=z===z1?back:front;pipe(g,[node[0],node[1]+.10,zSide],[node[0],node[1]+2.0,zSide],.024,dark);pipe(g,[node[0],node[1]+2.0,zSide],[node[0],node[1]+2.0,z],.022,dark)}
  }
 }
 // Receiving zone is connected to actual top work deck.
 box(g,.62,.006,.38,-.92,top+.004,z1,stripe);
 const signCanvas=document.createElement('canvas');signCanvas.width=256;signCanvas.height=128;let c=signCanvas.getContext('2d');c.fillStyle='#234a48';c.fillRect(0,0,256,128);c.strokeStyle='#ffe298';c.lineWidth=6;c.strokeRect(4,4,248,120);c.font='bold 30px sans-serif';c.fillStyle='white';c.textAlign='center';c.fillText('荷受け場所',128,49);c.font='23px sans-serif';c.fillText(top.toFixed(2)+' m',128,90);let tex=new T.CanvasTexture(signCanvas);tex.colorSpace=T.SRGBColorSpace;let label=new T.Mesh(new T.PlaneGeometry(.77,.39),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));label.position.set(-1.1,top+1.33,.20);label.rotation.y=Math.PI;g.add(label);
 batchTower(g);batchTower(edgeRailGroup);edgeRailGroup.visible=!missingRail()
}
function clearGroup(g){while(g&&g.children.length){let child=g.children[0];g.remove(child);child.traverse(o=>{if(o.geometry)o.geometry.dispose()})}}
function crate(g,w,h,d,loc){const board=surface('crate',0xddb68a,0,.88,'wood'),edge=mat('crateEdge',0x6e4526,0,.83),strap=mat('strap',0x323c3e,.1,.6);let [x,y,z]=loc;box(g,w,h,d,x,y,z,board);for(let xx of [-w*.31,w*.31]){box(g,.033,.008,d+.012,x+xx,y+h/2+.005,z,strap);box(g,.033,h+.008,.009,x+xx,y,z+d/2+.005,strap);box(g,.033,h+.008,.009,x+xx,y,z-d/2-.005,strap)}
 for(let yy of [-h*.5,h*.5])box(g,w+.013,.018,d+.012,x,y+yy,z,edge);
 for(let xx of [-w*.48,w*.48])for(let zz of [-d*.49,d*.49])box(g,.027,h,.027,x+xx,y,z+zz,edge)
}
function syncModel(){
 if(!render3)return;
 let spec=loads[load];if(edgeRailGroup)edgeRailGroup.visible=!missingRail();if(fallCargo&&!fall){clearGroup(fallCargo);fallCargo.visible=false}for(let k of Object.keys(types)){let g=baseModel?.getObjectByName(k);if(g)g.visible=k===type}for(let g of [firstCargo,stageCargo,goalCargo,avatar])clearGroup(g);
 const sleeve=mat('sleeve',0x356a88,0,.9),glove=mat('glove',0xe2d6bc,0,.93),boots=mat('boots',0x283238,0,.8),helmet=mat('helmet',0xf1c451,0,.36);
 // Upper-body first-person representation: both forearms reach around the two corners of the held crate.
 if(load!=='empty'&&held&&!done&&!fall){
 let gp=grips[grip],x=gp.x,y=gp.y-1.60,z=-(gp.z+.19),w=spec.width,h=spec.height,d=spec.depth;crate(firstCargo,w,h,d,[x,y,z]);
 for(let side of [-1,1]){if(gp.hands===1&&Math.sign(gp.x)!==side){let hand=[side*.34,-.72,-.27];pipe(firstCargo,[side*.36,-.77,-.19],hand,.077,sleeve,10);ball(firstCargo,...hand,.077,.06,.10,glove);continue}let hand=[x+(gp.hands===1?0:side*(w/2-.02)),y-h*.27,z+d*.38];pipe(firstCargo,[side*.36,-.77,-.19],hand,.077,sleeve,10);ball(firstCargo,...hand,.077,.06,.10,glove);let top=[hand[0]-side*.032,hand[1]+.055,hand[2]-.036];ball(firstCargo,...top,.046,.047,.07,glove)}
 }
 if(load!=='empty'&&!held&&!done&&!fall)crate(stageCargo,spec.width,spec.height,spec.depth,[geo.r+.4,.06+spec.height/2,geo.z1]);
 if(load!=='empty'&&done)crate(goalCargo,spec.width,spec.height,spec.depth,[-.92,topHeight()+.06+spec.height/2,geo.z2]);
 // Avatar for overview: body, legs, helmet and held item.
 box(avatar,.40,.50,.28,0,1.14,0,sleeve);ball(avatar,0,1.35,0,.22,.12,.15,sleeve);box(avatar,.34,.16,.24,0,.88,0,sleeve);avatar.userData.legs=[];
 for(let side of [-1,1]){let thigh=new T.Group(),shin=new T.Group();thigh.position.set(side*.105,.84,0);pipe(thigh,[0,0,0],[0,-.36,0],.083,sleeve,10);ball(thigh,0,-.36,0,.078,.078,.078,sleeve);shin.position.set(0,-.36,0);pipe(shin,[0,0,0],[0,-.34,0],.075,sleeve,10);box(shin,.17,.14,.28,0,-.39,-.047,boots);thigh.add(shin);avatar.add(thigh);avatar.userData.legs.push({thigh,shin,side})}ball(avatar,0,1.61,0,.12,.145,.12,glove);ball(avatar,0,1.725,0,.166,.105,.166,helmet);box(avatar,.34,.025,.32,0,1.66,-.018,helmet);
 if(load!=='empty'&&held&&!done&&!fall){let gp=grips[grip];crate(avatar,spec.width,spec.height,spec.depth,[gp.x,gp.y,-gp.z]);for(let side of [-1,1]){let end=gp.hands===1&&Math.sign(gp.x)!==side?[side*.27,.82,.02]:[gp.x+(gp.hands===1?0:side*spec.width*.43),gp.y-.10,-gp.z];pipe(avatar,[side*.22,1.35,0],end,.07,sleeve);ball(avatar,...end,.065,.06,.075,glove)}}else for(let side of [-1,1]){let end=fall?[side*.42,.98,-.25]:[side*.27,.82,.02];pipe(avatar,[side*.23,1.38,0],end,.072,sleeve);ball(avatar,...end,.075,.075,.075,glove)}
 if(harness!=='none'){let web=mat('webbing',0xc44329,0,.72),buckle=mat('buckle',0x7b8487,.65,.35);for(let side of [-1,1]){box(avatar,.048,.48,.019,side*.115,1.15,-.15,web);box(avatar,.048,.48,.019,side*.115,1.15,.15,web);pipe(avatar,[side*.08,.86,-.12],[side*.16,.77,.13],.023,web)}box(avatar,.39,.05,.30,0,1.13,0,web);box(avatar,.08,.06,.024,0,1.13,-.18,buckle);ball(avatar,0,1.36,.17,.038,.038,.022,buckle)}
 for(let o of avatar.children)o.position.y-=.88;
}
function resize(){let w=innerWidth,h=innerHeight;diagram.width=Math.round(w*Math.min(devicePixelRatio,1.5));diagram.height=Math.round(h*Math.min(devicePixelRatio,1.5));if(render3){camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);if(vrMode==='none')renderer.setViewport(0,0,w,h)}}
function replayFall(){
 if(!fall)return;let f=fall;dist=f.origin;held=f.hadLoad;fall=null;active=true;view='overview';$('modal').hidden=true;['hud','actions','msg'].forEach(id=>$(id).classList.remove('hidden'));$('fallShade').style.opacity=0;beginFall();updateHUD()
}
function drawTether(point,anchor,visible){
 if(!render3)return;if(!tether){tether=new T.Mesh(new T.CylinderGeometry(.011,.011,1,8),mat('tether',0xc74029,.05,.63));scene.add(tether)}
 tether.visible=visible;if(!visible)return;let a=new T.Vector3(...point),b=new T.Vector3(...anchor),v=b.clone().sub(a);tether.position.copy(a).add(b).multiplyScalar(.5);tether.scale.y=Math.max(.001,v.length());tether.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize())
}
function drawFall3(dt){
 let f=fall,dir=f.heading,ux=Math.cos(dir),uz=Math.sin(dir),tilt=Math.min(1,f.rotation/1.48);
 avatar.position.set(f.visual.x,f.bodyY,f.visual.z);avatar.rotation.set(-f.rotation,-dir-Math.PI/2,0,'YXZ');for(let limb of avatar.userData.legs||[]){limb.thigh.rotation.x=f.rotation*.17+limb.side*.16*Math.sin(f.t*8);limb.shin.rotation.x=-Math.min(.70,f.rotation*.37)}avatar.visible=true;firstCargo.visible=false;drawTether([f.visual.x,f.bodyY+.40,f.visual.z],[f.anchor.x,f.anchor.y,f.anchor.z],harness==='linked'&&f.kind==='arrest');
 if(fallCargo){fallCargo.visible=f.hadLoad;fallCargo.position.set(f.crate.x,f.crate.y,f.crate.z);fallCargo.rotation.set(f.crate.r*.67,f.crate.r*.21,f.crate.r)}
 if(vrMode!=='none'){
  // Comfort: hold the headset's viewpoint stationary at a side observation position, instead of dropping or rolling the virtual head.
  vrPanel.visible=false;vrReticle.visible=false;let angle=Math.atan2(f.originPoint.z-f.camera.z,f.originPoint.x-f.camera.x);
  rig.position.set(f.camera.x,f.camera.y-1.60,f.camera.z);rig.rotation.set(0,-angle-Math.PI/2,0);camera.up.set(0,1,0);
  if(vrMode==='quest'){camera.position.set(0,0,0);camera.quaternion.identity();renderer.render(scene,camera);return}
  camera.position.set(0,1.60,0);if(sensor){let q=rawSensor();if(!sensorZero)sensorZero=q.clone().invert();camera.quaternion.copy(sensorZero).multiply(q)}else camera.quaternion.identity();camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);renderStereo();return
 }
 if(view==='overview'||reduce||f.contact){
  camera.position.set(f.camera.x,f.camera.y,f.camera.z);camera.up.set(0,1,0);camera.lookAt(f.visual.x,f.bodyY,f.visual.z)
 }else{
  avatar.visible=false;let eyeY=f.bodyY+.63*(1-tilt)+.09,eyeX=f.visual.x+ux*.20*tilt,eyeZ=f.visual.z+uz*.20*tilt;camera.position.set(eyeX,Math.max(.13,eyeY),eyeZ);
  let roll=.29*Math.sin(Math.min(1,f.t/.7)*Math.PI/2);camera.up.set(-uz*Math.sin(roll),Math.cos(roll),ux*Math.sin(roll));camera.lookAt(eyeX+ux,Math.max(.09,eyeY-.26-tilt*.73),eyeZ+uz)
 }
 renderer.render(scene,camera)
}
function renderStereo(){stereo.update(camera);let w=innerWidth,h=innerHeight;renderer.setScissorTest(true);renderer.setViewport(0,0,w/2,h);renderer.setScissor(0,0,w/2,h);renderer.render(scene,stereo.cameraL);renderer.setViewport(w/2,0,w/2,h);renderer.setScissor(w/2,0,w/2,h);renderer.render(scene,stereo.cameraR);renderer.setScissorTest(false)}
function draw3(dt){
 if(!render3)return;if(fall){drawFall3(dt);return}let p=pos(dist),target=heading(dist)+(phase==='down'?Math.PI:0),diff=Math.atan2(Math.sin(target-lookDir),Math.cos(target-lookDir));lookDir+=diff*Math.min(1,dt*6.2);let ux=Math.cos(lookDir),uz=Math.sin(lookDir),rx=-uz,rz=ux;
 if(vrMode!=='none'){drawVR(dt,p,ux,uz);return}
 const roll=(reduce?0:balance*.20),bob=reduce||!movePrev?0:Math.sin(elapsed*11)*.018,offset=balance*Math.min(.13,dim().tread*.27);
 let treadY=p.stair?segments[p.segment].a[1]+Math.ceil(p.t*dim().steps-.000001)/dim().steps*(segments[p.segment].b[1]-segments[p.segment].a[1]):p.y;avatar.position.set(p.x+rx*offset,treadY+.88,p.z+rz*offset);for(let limb of avatar.userData.legs||[]){let swing=movePrev?Math.sin(elapsed*9)*limb.side*.32:0;limb.thigh.rotation.x=swing;limb.shin.rotation.x=-Math.max(0,swing)*.8}avatar.rotation.set(0,-lookDir-Math.PI/2,0);avatar.rotation.z=-roll*.7;avatar.rotation.x=longBalance*.13;drawTether([p.x,p.y+1.37,p.z],[p.x,p.y+2.0,p.z],harness==='linked'&&view==='overview');
 firstCargo.visible=active&&view==='first'&&held&&!done&&load!=='empty';avatar.visible=active&&view==='overview';
 if(view==='overview'||!active){camera.position.set(5.6,8.2,-10.8);camera.up.set(0,1,0);camera.lookAt(-.7,2.7,-.3)}else{camera.position.set(p.x+rx*offset,p.y+1.60+bob,p.z+rz*offset);camera.up.set(Math.sin(roll)*rx,Math.cos(roll),Math.sin(roll)*rz);camera.lookAt(camera.position.x+ux,camera.position.y-(phase==='down'?.63:.32)-longBalance*.28,camera.position.z+uz);firstCargo.rotation.set(0,0,-roll*.5);firstCargo.position.y=bob*.5-longBalance*.07}
 renderer.render(scene,camera)
}
// Interactive sectional diagram when WebGL is unavailable.
function draw2(){
 if(render3||!ctx)return;let dpr=Math.min(devicePixelRatio,1.5);ctx.setTransform(dpr,0,0,dpr,0,0);let W=diagram.width/dpr,H=diagram.height/dpr,{l,r,z1,z2,left,right,front,back}=geo,d=dim(),top=topHeight(),workEnd=left-3*d.bay;
 let bg=ctx.createLinearGradient(0,0,0,H);bg.addColorStop(0,'#b6d1e0');bg.addColorStop(1,'#e0e9e9');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 let sc=Math.max(12,Math.min((W-34)/(right-workEnd+2.5),(H-156)/(top+2.1))),originX=W/2-(workEnd+right+1)*sc/2,groundY=H-112;
 const proj=(x,y,z)=>[originX+(x+z*.31)*sc,groundY-y*sc-z*.10*sc];
 function line(a,b,col,width=2){ctx.strokeStyle=col;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()}
 function rect(x,y,ww,hh,color){ctx.fillStyle=color;ctx.fillRect(x,y,ww,hh)}
 let a=proj(workEnd,top+1.4,0),b=proj(left,0,0);rect(a[0],a[1],b[0]-a[0],groundY-a[1],'#c7c9bf');
 for(let k=0;k<3;k++)for(let lev=0;lev<3;lev++){let q=proj(workEnd+d.bay*(k+.23),d.h*(lev+.8),0);rect(q[0],q[1],d.bay*.55*sc,.66*sc,'#60798a')}
 for(let x of [workEnd,workEnd+d.bay,workEnd+2*d.bay,left,l,r,right]){line(proj(x,0,front),proj(x,top+1,front),'#536b76',3);let q=proj(x,0,front);rect(q[0]-6,q[1]-2,12,4,'#9a7857');if(type==='Wedge')for(let k=.45;k<=top+.8;k+=.45){let p=proj(x,k,front);rect(p[0]-4,p[1]-1,8,3,'#364f5d')}}
 for(let y=d.h;y<=top+.01;y+=d.h){line(proj(workEnd,y,front),proj(left,y,front),'#435963',5);line(proj(workEnd,y+1,front),proj(left,y+1,front),'#5f7581',2);for(let x=workEnd;x<left-.01;x+=d.bay){if(type==='Frame'){line(proj(x,y-d.h+.13,front),proj(x+d.bay,y-.10,front),'#526a76',1.5);line(proj(x+d.bay,y-d.h+.13,front),proj(x,y-.10,front),'#526a76',1.5)}else line(proj(x,y+.5,front),proj(x+d.bay,y+.5,front),'#526a76',2)}}
 for(let i=0;i<3;i++){let a=pts[[1,5,9][i]],b=pts[[2,6,10][i]],z=a[2];for(let j=0;j<d.steps;j++){let t=j/d.steps,t2=(j+1)/d.steps,xx=a[0]+(b[0]-a[0])*t,xx2=a[0]+(b[0]-a[0])*t2,yy=a[1]+d.h*(j+1)/d.steps;line(proj(xx,yy,z),proj(xx2,yy,z),'#435a62',3)}if(i===1&&missingRail()){for(let [t0,t1] of [[0,.10],[.90,1]])line(proj(a[0]+(b[0]-a[0])*t0,a[1]+d.h*t0+1,z),proj(a[0]+(b[0]-a[0])*t1,a[1]+d.h*t1+1,z),'#829095',2);ctx.fillStyle='#b5422c';ctx.font='bold 12px sans-serif';let q=proj((l+r)/2,2*d.h+.25,z);ctx.fillText('手すり欠落',q[0],q[1])}else line(proj(a[0],a[1]+1,z),proj(b[0],b[1]+1,z),'#829095',2);
 if(harness==='linked')line(proj(a[0],a[1]+2,z),proj(b[0],b[1]+2,z),'#b74531',1.5)
 }
 for(let [x,y] of [[left,d.h],[r,2*d.h],[left,top]])line(proj(x,y,0),proj(x+geo.land,y,front),'#435a62',5);
 ctx.setLineDash([5,4]);for(let i=1;i<pts.length;i++)line(proj(...pts[i-1]),proj(...pts[i]),'#c38b27',2);ctx.setLineDash([]);
 for(let s of segments){if((phase==='up'?dist:total)<=s.start)break;let en=pos(Math.min(phase==='up'?dist:total,s.end));line(proj(...s.a),proj(en.x,en.y,en.z),'#1f846d',3);if(phase==='down'&&dist<s.end){let lower=pos(Math.max(dist,s.start));line(proj(lower.x,lower.y,lower.z),proj(...s.b),'#376fb9',3)}}
 for(let y=0;y<=top+.01;y+=d.h){let v=proj(right,y,0);ctx.fillStyle='#214352';ctx.font='bold 12px sans-serif';ctx.textAlign='left';ctx.fillText(y.toFixed(2)+'m',v[0]+4,v[1]-5)}
 let p=fall?fall.visual:pos(dist),[px,py]=proj(p.x,p.y,p.z),size=Math.max(24,Math.min(62,sc*1.55));ctx.save();ctx.translate(px,py);
 if(fall){ctx.translate(0,-size*.54);ctx.rotate(fall.rotation*((fall.kind==='edge'||fall.kind==='arrest')?-1:1));ctx.translate(0,size*.43)}else ctx.rotate(reduce?0:balance*.29+longBalance*.17);
 ctx.strokeStyle='#294956';ctx.lineWidth=6;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-5,-2);ctx.lineTo(-4,-size*.40);ctx.moveTo(5,-2);ctx.lineTo(4,-size*.4);ctx.stroke();rect(-size*.19,-size*.76,size*.38,size*.41,'#256482');ctx.beginPath();ctx.fillStyle='#efc15c';ctx.arc(0,-size*.88,size*.17,0,Math.PI*2);ctx.fill();
 if(harness!=='none'){line([-size*.1,-size*.75],[-size*.10,-size*.36],'#d04430',3);line([size*.1,-size*.75],[size*.1,-size*.36],'#d04430',3);line([-size*.16,-size*.59],[size*.16,-size*.59],'#d04430',3)}
 if(held&&load!=='empty'&&!done){let gp=grips[grip],bw=size*Math.min(.98,loads[load].width/.9),bh=Math.max(7,size*loads[load].height/.94),cx=gp.x*size*.9+3,cy=-size*gp.y/1.7;rect(cx-bw/2,cy-bh/2,bw,bh,'#9b633b');ctx.strokeStyle='#60402d';ctx.lineWidth=1.5;ctx.strokeRect(cx-bw/2,cy-bh/2,bw,bh)}
 ctx.restore();ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.fillStyle='#1b4b55';ctx.fillText(fall?'仮想落下':active?'作業者':'停止',px,py-size-8);
 if(harness==='linked'){let target=fall&&fall.kind==='arrest'?fall.anchor:{x:p.x,y:p.y+2,z:p.z};line(proj(p.x,p.y+1.2,p.z),proj(target.x,target.y,target.z),'#b74531',2)}
 if(fall&&fall.hadLoad){let q=proj(fall.crate.x,fall.crate.y,fall.crate.z);ctx.save();ctx.translate(...q);ctx.rotate(fall.crate.r);rect(-12,-9,24,18,'#99653d');ctx.restore()}
 if(done&&load!=='empty'){let q=proj(-.92,top,geo.z2);rect(q[0]-10,q[1]-16,20,16,'#99653d')}
}
function onKey(e,on){let raw=e.key.toLowerCase(),map={arrowup:'w',arrowdown:'s',arrowleft:'q',arrowright:'e',a:'q',d:'e'},k=map[raw]||raw;if(!active||fall)return;if(raw===' '){if(on)keys.clear();e.preventDefault();return}if(!['w','s','q','e'].includes(k))return;e.preventDefault();if(on)keys.add(k);else keys.delete(k)}
window.addEventListener('keydown',e=>onKey(e,true));window.addEventListener('keyup',e=>onKey(e,false));window.addEventListener('blur',()=>{keys.clear()});document.addEventListener('visibilitychange',()=>{if(document.hidden)keys.clear()});for(let b of document.querySelectorAll('#pad button')){let k=b.dataset.key;b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(k);b.classList.add('on')});for(let event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>{keys.delete(k);b.classList.remove('on')})}
$('menu').onclick=menu;$('back').onclick=goBack;$('interact').onclick=handleInteract;$('stop').onclick=()=>{if(fall)return;finish('運搬を中止・報告','危険に気づいて運搬を中止する判断は、実作業でも重要です。責任者へ状況を報告し、安全な方法を検討しましょう。')};$('reset').onclick=()=>{if(!fall)start(load)};$('phone').onclick=phone;$('quest').onclick=quest;$('vrclose').onclick=exitVR;$('vrcenter').onclick=()=>{sensorZero=null};$('camera').onclick=()=>{view=view==='first'?'overview':'first';$('camera').textContent=view==='first'?'全景に切替':'作業者目線に切替'};
// Immersive WebXR and phone stereoscopic mode. Both suppress artificial camera roll.
let vrMode='none',xrSession=null,rig=null,stereo=null,vrPanel=null,vrTexture=null,vrCanvas=null,vrCtx=null,vrTargets=[],vrReticle=null,vrTravel=false,vrNudge=0,vrNudgeDir=0,vrDwell=0,vrHover='',vrLatch='',sensor=null,sensorZero=null,vrInput=new Set(),lastTrigger=false,lastCancel=false,vrSupport=false,lastPanel='',vrTouch=false,screenAngle=0;
const vrActions=[
 ['action',0,0,'折返し'],['travel',1,0,'前進 / 停止'],['report',2,0,'中止・報告'],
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
 let state=pos(dist),value=Math.round(Math.abs(balance)*100),status=phase==='top'?'最上層：荷下ろし':phase==='down'?'階段で地上へ下降':Math.abs(balance)>.67?'ふらつき注意：中止を検討':state.stair?'階段を昇降中':'踊り場・方向転換';let token=[Math.floor(state.y*10),value,held,reached,phase,vrMode,vrTravel,vrHover,Math.floor(vrDwell*5),status].join('|');if(token===lastPanel)return;lastPanel=token;
 let c=vrCtx;c.clearRect(0,0,768,384);c.fillStyle='rgba(12,37,48,.94)';c.fillRect(0,0,768,384);c.strokeStyle='#d3e5e8';c.lineWidth=4;c.strokeRect(2,2,764,380);c.fillStyle='#fbd284';c.font='bold 30px sans-serif';c.textAlign='left';c.fillText('高さ '+state.y.toFixed(1)+' / '+topHeight().toFixed(2)+' m',26,42);c.fillStyle='#f2f8fa';c.font='24px sans-serif';c.fillText(status,26,78);c.fillStyle='#8fbdd0';c.font='19px sans-serif';c.fillText(phase==='down'?'荷下ろし済み・空荷':load==='empty'?'空荷':loads[load].name+' '+weight+'kg',26,110);c.fillText('バランス（模式）',455,42);
 const gx=455,gy=58,gw=270;for(let [start,end,col] of [[0,.17,'#bf5a4e'],[.17,.34,'#b38b47'],[.34,.66,'#508e76'],[.66,.83,'#b38b47'],[.83,1,'#bf5a4e']]){c.fillStyle=col;c.fillRect(gx+gw*start,gy,gw*(end-start),18)}c.fillStyle='white';c.fillRect(gx+gw*(.5+balance*.48)-3,gy-3,6,24);
 const labels={action:phase==='top'?(load==='empty'?'下りへ':'下ろす・下りへ'):phase==='down'?'下り中':'折返し待ち',travel:vrTravel?'停止':'前進',report:'中止・報告',left:'左補正',right:'右補正',exit:'VR終了'};
 for(let [id,col,row] of vrActions){let x=24+col*244,y=133+row*102,w=232,h=88,selected=vrHover===id;c.fillStyle=selected?'#a56d2b':'#275063';c.fillRect(x,y,w,h);c.strokeStyle=selected?'#ffe1a0':'#7294a6';c.lineWidth=3;c.strokeRect(x,y,w,h);c.fillStyle='#ffffff';c.font='bold 25px sans-serif';c.textAlign='center';c.fillText(labels[id],x+w/2,y+51);if(selected){c.fillStyle='#ffcb67';c.fillRect(x+2,y+h-8,(w-4)*Math.min(1,vrDwell/1.05),6)}}
 c.font='20px sans-serif';c.textAlign='center';c.fillStyle='#d6e9ee';c.fillText(vrMode==='quest'?'スティックで移動・姿勢補正／トリガーで折返し':'円形カーソルをボタンに約1秒合わせます',384,366);vrTexture.needsUpdate=true
}
function panelHit(){
 let eye=new T.Vector3(),dir=new T.Vector3();camera.getWorldPosition(eye);camera.getWorldDirection(dir);
 if(vrMode==='quest'&&renderer.xr.isPresenting){let xrCam=renderer.xr.getCamera();xrCam.getWorldPosition(eye);xrCam.getWorldDirection(dir)}
 let ray=new T.Raycaster(eye,dir),hits=ray.intersectObject(vrPanel,false);if(!hits.length||!hits[0].uv)return '';let u=hits[0].uv.x*768,v=(1-hits[0].uv.y)*384;for(let [id,col,row] of vrActions){let x=24+col*244,y=133+row*102;if(u>=x&&u<=x+232&&v>=y&&v<=y+88)return id}return ''
}
function vrAction(id){
 if(!active||fall)return;
 if(id==='action'){handleInteract();return}
 if(id==='report'){vrTravel=false;finish('運搬を中止・報告','危険に気づいて仮想運搬を中止しました。現場では作業を停止し、責任者に報告して運搬方法を再検討します。');return}
 if(id==='exit'){exitVR();return}
 if(id==='travel'){vrTravel=canMove()&&!vrTravel;return}
 if(id==='left'||id==='right'){vrNudge=.65;vrNudgeDir=id==='left'?-1:1}
}
function updateVRInput(dt){
 vrInput.clear();if(vrMode==='none'||fall)return;
 if(vrMode==='quest'&&xrSession){
  if(xrSession.visibilityState&&xrSession.visibilityState!=='visible')return;
  let trig=false,cancel=false;
  for(let source of xrSession.inputSources||[]){let gp=source.gamepad;if(!gp)continue;let axes=gp.axes||[],off=axes.length>=4?2:0,xx=axes[off]||0,yy=axes[off+1]||0;
   if(yy<-.28)vrInput.add('w');else if(yy>.28)vrInput.add('s');if(xx<-.3)vrInput.add('q');else if(xx>.3)vrInput.add('e');
   trig=trig||!!gp.buttons?.[0]?.pressed;cancel=cancel||!!gp.buttons?.[1]?.pressed
  }
  if(trig&&!lastTrigger){if(phase==='top')handleInteract();else if(vrHover)vrAction(vrHover);else vrTravel=!vrTravel}if(cancel&&!lastCancel){vrTravel=false;keys.clear()};lastTrigger=trig;lastCancel=cancel;
 }
 // Bluetooth gamepad is optional on both devices.
 if(vrMode==='phone')for(let gp of (navigator.getGamepads?.()||[])){if(!gp)continue;const x=gp.axes[0]||0,y=gp.axes[1]||0;if(y<-.3)vrInput.add('w');else if(y>.3)vrInput.add('s');if(x<-.3)vrInput.add('q');else if(x>.3)vrInput.add('e');let pressed=!!gp.buttons?.[0]?.pressed;if(pressed&&!lastTrigger){if(phase==='top')handleInteract();else vrTravel=!vrTravel}lastTrigger=pressed}
 if(vrTravel&&canMove()&&!vrInput.has('s'))vrInput.add('w');
 if(vrNudge>0){vrNudge=Math.max(0,vrNudge-dt);vrInput.add(vrNudgeDir<0?'q':'e')}
}
function gaze(dt){
 if(vrMode==='none'||!active||fall)return;let id=panelHit();if(id!==vrHover){vrHover=id;vrDwell=0;vrLatch=''}else if(id&&vrLatch!==id){vrDwell+=dt;if(vrDwell>=1.05){vrLatch=id;vrAction(id)}}vrUI()
}
function enterVRMode(mode){
 if(fall)return;vrMode=mode;vrTravel=false;vrNudge=0;vrHover=vrLatch='';vrDwell=0;lastTrigger=lastCancel=false;keys.clear();view='first';$('camera').disabled=true;vrPanel.visible=true;vrReticle.visible=true;rig.add(firstCargo);firstCargo.position.set(0,1.60,0);firstCargo.rotation.set(0,0,0);document.documentElement.classList.toggle('phoneVR',mode==='phone');$('mode').textContent=mode==='quest'?'Meta Quest VR':'スマホVR・左右分割';lastPanel='';resize();vrUI()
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
 vrMode='none';vrInput.clear();vrTravel=false;vrNudge=0;vrHover=vrLatch='';keys.clear();window.removeEventListener('deviceorientation',orientationEvent);document.documentElement.classList.remove('phoneVR');if(!render3)return;$('mode').textContent=modelReady?'一人称3D・運搬シミュレーション':'3D昇降設備';rig.position.set(0,0,0);rig.quaternion.identity();camera.position.set(0,0,0);camera.quaternion.identity();camera.up.set(0,1,0);camera.add(firstCargo);firstCargo.position.set(0,0,0);vrPanel.visible=false;vrReticle.visible=false;renderer.setScissorTest(false);$('camera').disabled=!!fall;resize()
}
function exitVR(){
 let mode=vrMode;if(mode==='quest'&&xrSession){let s=xrSession;vrTravel=false;s.end().catch(()=>{xrSession=null;resetVR()});return}
 resetVR();if(mode==='phone'){try{screen.orientation?.unlock?.()}catch{}if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{})}
}
function drawVR(dt,p,ux,uz){
 drawTether([p.x,p.y+1.37,p.z],[p.x,p.y+2.0,p.z],false);rig.position.set(p.x,p.y,p.z);rig.rotation.set(0,-lookDir-Math.PI/2,0);firstCargo.rotation.z=balance*.20;firstCargo.rotation.x=longBalance*.14;firstCargo.position.set(balance*.10,1.60,0);firstCargo.visible=held&&!done&&load!=='empty';avatar.visible=false;
 if(vrMode==='quest'){
  // WebXR supplies the room-relative eye pose and stereo projection.
  camera.position.set(0,0,0);camera.quaternion.identity();camera.up.set(0,1,0);renderer.render(scene,camera);gaze(dt);return
 }
 camera.position.set(0,1.60,0);if(sensor){let q=rawSensor();if(!sensorZero)sensorZero=q.clone().invert();camera.quaternion.copy(sensorZero).multiply(q)}else camera.quaternion.identity();
 camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);gaze(dt);if(vrMode!=='phone')return;
 renderStereo()
}

function frame(t){let dt=clamp((t-last)/1000,0,.05);last=t;updateVRInput(dt);simulate(dt);if(render3)draw3(dt);else{draw2();requestAnimationFrame(frame)}}
setup3();resize();window.addEventListener('resize',resize);start('empty');if(render3)renderer.setAnimationLoop(frame);else requestAnimationFrame(frame)
})();
