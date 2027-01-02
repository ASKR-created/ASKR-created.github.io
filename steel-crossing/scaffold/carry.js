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
let levels=3,lessonMode='walk',timeLimit=180,remaining=180,anchorPoint=null,hookVisual=null,railTargets=[],swayGroup=null,siteGroup=null,experimentReady=false,testDummy=null,observerExperiment=true;
const dim=()=>dims[type],topHeight=()=>levels*dim().h;
const loadLabel=()=>load==='empty'?'空荷':loads[load].name+' '+weight+' kg・'+grips[grip].label;
const harnessLabel=()=>({none:'なし',loose:'装着・未接続',linked:lessonMode==='harness'||lessonMode==='belt'?'実験用取付設備に接続（仮定）':'手すりに仮接続・強度未確認'})[harness];
const missingRail=()=>rail==='missing';
// Ver.8: fictional symptom profiles, independent from diagnoses or actual risk thresholds.
const profiles={
 alcohol:{label:'飲酒・酩酊',lat:.34,fore:.16,lag:.34,drift:.25,vision:.18},
 dizzy:{label:'めまい・ふらつき',lat:.48,fore:.18,lag:.13,drift:.23,vision:.10},
 sleep:{label:'睡眠不足',lat:.13,fore:.10,lag:.40,drift:.06,vision:.10},
 fatigue:{label:'疲労',lat:.19,fore:.28,lag:.22,drift:.10,vision:0},
 heat:{label:'暑熱による体調不良',lat:.23,fore:.32,lag:.24,drift:.12,vision:.13},
 sugar:{label:'低血糖に伴う症状',lat:.28,fore:.24,lag:.22,drift:.13,vision:.16},
 pressure:{label:'血圧異常に伴うめまい等',lat:.40,fore:.16,lag:.15,drift:.20,vision:.12},
 vision:{label:'視界不良',lat:.06,fore:.08,lag:.16,drift:.03,vision:.50}
};
let health=Object.fromEntries(Object.keys(profiles).map(k=>[k,0])),floorRisk='normal',weather='dry',wind='none',lighting='day',obstacles=false,fallingObjects=false,midrail=true,toeboard=true;
let simClock=0,velocity={x:0,z:0},previousYaw=null,runNow=false,crouchNow=false,leanNow=false,vrRun=false,vrCrouch=false,tripCooldown=0,dropEvent=null,dropMesh=null,weatherFX=null,skyLight=null,sunLight=null;
const healthEffect=()=>Object.keys(profiles).reduce((a,k)=>{let n=health[k]/3;for(let p of ['lat','fore','lag','drift','vision'])a[p]+=profiles[k][p]*n;return a},{lat:0,fore:0,lag:0,drift:0,vision:0});
const healthText=()=>Object.keys(profiles).filter(k=>health[k]>0).map(k=>profiles[k].label+'・'+['','軽度','中度','重度'][health[k]]).join('／')||'通常';
const wet=()=>weather==='rain'||weather==='snow'||weather==='ice';
const hazardRect=()=>({x0:geo.workEnd+.17,x1:geo.workEnd+dim().bay-.16,z0:.005,z1:.50,y:2*dim().h});
function inHazard(x,z,y){let a=hazardRect();return Math.abs(y-a.y)<.29&&x>a.x0&&x<a.x1&&z>a.z0&&z<a.z1}
const obstacleRect=()=>({x0:geo.workEnd+2*dim().bay+.10,x1:geo.workEnd+2*dim().bay+.65,z0:.15,z1:.58,y:dim().h});
function inObstacle(x,z,y){let a=obstacleRect();return obstacles&&Math.abs(y-a.y)<.22&&x>a.x0-.08&&x<a.x1+.08&&z>a.z0-.08&&z<a.z1+.08}
function resetMotion(){velocity={x:0,z:0};previousYaw=null;runNow=crouchNow=leanNow=vrRun=vrCrouch=false;tripCooldown=0;simClock=0;dropEvent=null;lookDrag=null;}
function halt(){keys.clear();vrInput.clear();vrTravel=false;velocity={x:0,z:0};runNow=false;}


let type=types[params.get('type')]?params.get('type'):'Frame',load='empty',active=false,held=false,reached=false,done=false,dist=0,balance=0,peak=0,unstable=0,pauses=0,movePrev=false,elapsed=0,view='first',last=performance.now(),quizAt=0,score=0,resultReason='',render3=false,modelReady=false,baseModel=null,renderer,scene,camera,firstCargo,avatar,stageCargo,goalCargo,lookDir=0,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let phase='up',fallStyle='stair',fall=null,maxHeight=0,fallCargo=null,edgeRailGroup=null,deckRailGroup=null;
const keys=new Set(),clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function el(tag,label,cls){let n=document.createElement(tag);if(label!=null)n.textContent=label;if(cls)n.className=cls;return n}
function section(title,description,kicker='職業訓練｜資材運搬'){
 if(vrMode!=='none')exitVR();$('doubleVision').style.opacity='0';if(renderer)renderer.domElement.style.filter='';active=false;keys.clear();$('modal').hidden=false;['hud','actions','pad','msg'].forEach(id=>$(id).classList.add('hidden'));let a=el('article',null,'card');a.append(el('div',kicker,'eyebrow'),el('h2',title),el('p',description));$('modal').replaceChildren(a);return a
}
function btn(a,title,desc,fn,primary=false){let b=el('button',title,'choice'+(primary?' primary':''));if(desc)b.append(el('small',desc));b.onclick=fn;a.append(b);return b}
function sources(a){let box=el('div','参考資料','source');for(let [name,url] of [['インボックス：足場工事・施工写真','https://www.inbox2012.com/about/'],['石田工業：階段・足場施工写真','https://www.k--ishida.com/2025/07/09/how-to-assemble-wedge-scaffolding-safe-construction-procedures-and-precautions/'],['日鉄建材：枠組足場','https://www.ns-kenzai.co.jp/h2tatewaku.html'],['旭機材：枠組足場・階段枠の規格寸法','https://asahikizai.com/sogo5/book/pdf/84.pdf'],['アルインコ：くさび緊結式足場・支柱規格','https://alinco.co.jp/lease/product/detail/supports/'],['ULU KAS：くさび式アルミ階段規格','https://www.ulukas.jp/product/product01-3/'],['秋田労働局：足場からの墜落・転落防止','https://jsite.mhlw.go.jp/akita-roudoukyoku/content/contents/002686148.pdf'],['厚生労働省：労働安全衛生規則（第564条：足場の組立て等の作業）','https://www.mhlw.go.jp/web/t_doc?dataId=74003000&dataType=0&pageNo=10'],['厚生労働省：階段昇降時などの墜落・転落防止のポイント','https://www.mhlw.go.jp/file/06-Seisakujouhou-11300000-Roudoukijunkyokuanzeneiseibu/syougyou2.pdf#page=60'],['厚生労働省：墜落制止用器具の安全な使用ガイドライン','https://www.mhlw.go.jp/content/11302000/000473567.pdf'],['職場のあんぜんサイト：足場上で資材受取り中によろめいた事例','https://anzeninfo.mhlw.go.jp/hiyari/hiy_0299.html']]){let l=el('a',name);l.href=url;l.target='_blank';l.rel='noopener noreferrer';box.append(el('br'),l)}a.append(box)}
function goBack(){if(parent!==window)parent.postMessage({type:'steel-return-lots'},location.origin);else location.assign('../../polytech-bunjo-walk/#map')}
function selectField(a,title,options,current){
 let row=el('label',null,'condition');row.append(el('strong',title));let input=el('select');for(let [val,label] of options){let o=el('option',label);o.value=val;input.append(o)}input.value=String(current);row.append(input);a.append(row);return input
}
function resumeWalk(){if(fall)return;halt();active=true;$('modal').hidden=true;['hud','actions','pad','msg'].forEach(id=>$(id).classList.remove('hidden'));keys.clear();updateHUD()}
function menu(){
 if(fall&&active)return;menuResume=active&&!fall;halt();let a=section('体験条件','条件変更はここだけで行います。適用すると地上から再開します。','足場｜設定');
 let group=el('div',null,'setting-grid');a.append(group);
 let modeSelect=selectField(group,'体験モード',[['walk','自由歩行'],['timed','時間内に最上層へ資材運搬'],['harness','フルハーネス落下実験'],['belt','胴ベルト落下実験']],lessonMode);
 let lv=selectField(group,'足場の層数',[[1,'1層'],[2,'2層'],[3,'3層']],levels),tm=selectField(group,'制限時間（仮想）',[[60,'1分'],[120,'2分'],[180,'3分'],[300,'5分']],timeLimit);
 let ty=selectField(group,'足場の種類',Object.entries(types),type);
 let rr=selectField(group,'手すり',[['full','あり（標準）'],['missing','なし（中段階段外側の一部）'],['deck','なし（2層作業床外側の一部）'],['none','なし（全て撤去・事故状況再現）']],rail);
 let lo=selectField(group,'運搬する資材',Object.entries(loads).map(([k,v])=>[k,k==='empty'?'荷物なし（空荷）':v.name]),load);
 let wt=selectField(group,'資材の質量（仮想）',[3,5,10,15,20,25].map(v=>[v,v+' kg']),weight);
 let gr=selectField(group,'持ち方',Object.entries(grips).map(([k,v])=>[k,v.label]),grip);
 let ha=selectField(group,'フルハーネス型墜落制止用器具',[['none','なし'],['loose','あり・手すりをクリックして仮接続']],harness);
 let advanced=el('details');advanced.append(el('summary','詳細条件（安全設備・環境・身体）'));a.append(advanced);let mainGroup=group;group=el('div',null,'setting-grid');advanced.append(group);
 let fs=selectField(group,'姿勢を崩した場合',[['stair','転倒・転落・墜落を再現'],['stop','危険予知：転落前に自動停止']],fallStyle==='stop'?'stop':'stair');
 let mr=selectField(group,'中桟',[['true','あり'],['false','なし']],String(midrail));let tb=selectField(group,'幅木',[['true','あり'],['false','なし']],String(toeboard));
 let fr=selectField(group,'作業床',[['normal','標準'],['gap','2層：布板1枚欠落'],['loose','2層：布板の固定不良（模式）']],floorRisk);
 let we=selectField(group,'天候・床面',[['dry','晴天・乾燥'],['rain','雨・濡れ'],['snow','雪・積雪'],['ice','凍結']],weather);
 let wi=selectField(group,'風',[['none','弱い／なし'],['strong','強風']],wind);
 let li=selectField(group,'時間帯',[['day','昼'],['night','夜間']],lighting);
 let ob=selectField(group,'整理整頓',[['false','障害物なし'],['true','1層：通路に資材']],String(obstacles));
 let dr=selectField(group,'上層からの落下物',[['false','なし'],['true','落下物の危険を再現']],String(fallingObjects));
 advanced.append(el('h3','身体・健康状態（仮想）'));let hg=el('div',null,'setting-grid');advanced.append(hg);let hs={};
 for(let [k,p] of Object.entries(profiles))hs[k]=selectField(hg,p.label,[[0,'なし'],[1,'軽度'],[2,'中度'],[3,'重度']],health[k]);
 a.append(el('p','身体状態は複数選択できます。酩酊時のぼけ・二重像・ふらつきには個人差があり、この仮想表現は医学的な再現ではありません。病名・血圧値・飲酒量と症状の強さは対応付けません。血圧が高いだけではふらつくとは限らず、症状のある場面の模式的再現です。体調不良時は実作業を中止して報告することを学びます。','warn small'));
 let label=el('label',null,'small'),ck=el('input');ck.type='checkbox';ck.checked=reduce;label.append(ck,document.createTextNode(' 画面の揺れを抑える（VR落下時は暗転を優先）'));hg.append(label);
 let sync=()=>{let exp=['harness','belt'].includes(modeSelect.value);tm.disabled=modeSelect.value!=='timed';if(modeSelect.value==='timed'&&lo.value==='empty')lo.value='box';wt.disabled=gr.disabled=lo.value==='empty'||exp;lo.disabled=ha.disabled=rr.disabled=exp;};lo.onchange=modeSelect.onchange=sync;sync();
 a.append(el('p','VRは座位または十分に障害物のない場所で、実際に歩かずスティックや視線で操作してください。気分が悪くなったら中止します。','warn small'));
 a.append(el('p','質量・持ち方・重心は仮想比較用。表示値は安全限界ではありません。代表規格：枠組 H1700／L1829／幅1219 mm、くさび H1800／L1800／幅1200 mm。手すりなし・未接続は不安全状態の学習用です。接続時も落下距離や取付設備などの条件により結果は異なります。','warn small'));
 btn(a,'条件を適用して地上から開始',null,()=>{let change=type!==ty.value||levels!==Number(lv.value);levels=Number(lv.value);lessonMode=modeSelect.value;timeLimit=Number(tm.value);type=ty.value;rail=rr.value;load=lo.value;weight=Number(wt.value);grip=gr.value;harness=ha.value;fallStyle=fs.value;reduce=ck.checked;midrail=mr.value==='true';toeboard=tb.value==='true';floorRisk=fr.value;weather=we.value;wind=wi.value;lighting=li.value;obstacles=ob.value==='true';fallingObjects=dr.value==='true';health=Object.fromEntries(Object.entries(hs).map(([k,v])=>[k,Number(v.value)]));if(lessonMode==='harness'||lessonMode==='belt'){load='empty';harness='linked';rail='full';fallStyle='stair';floorRisk='normal';fallingObjects=false}else if(harness==='linked')harness='loose';if(levels<2){floorRisk='normal';if(rail==='deck'||rail==='missing')rail='full';fallingObjects=false}if(change)makeRoute();swCache=null;if(render3)buildTower();start(load)},true);
 if(menuResume)btn(a,'変更せず歩行に戻る',null,resumeWalk);
 btn(a,'脚立・塗装作業体験','設置位置の指示・ローラー塗装・またがり姿勢の危険再現',()=>location.assign('./ladder.html?v=3-20270102'));btn(a,'丸のこ・木材切断体験','合板・角材／作業台と敷材の自由配置・切断体験',()=>location.assign('./saw.html?v=6-detail-hover-20270102'));btn(a,'分譲地に戻る',null,goBack);let refs=el('details');refs.append(el('summary','参考資料・関連教材'));a.append(refs);btn(refs,'危険箇所の短縮教材',null,()=>location.assign('./?lesson=1'));sources(refs)
}
function choose(){menu()}
// Continuous, meter-scale world. Every floor and landing uses the same bounds as the render mesh.
let geo={},site={},surfaces=[],stairs=[],player={},visited=new Set(),dropPoint=null,lookYaw=Math.PI,lookPitch=-.16,fallSeed=null,walkTime=0,turnLatch=false,motion={x:0,z:0};
const bodyRadius=.105;
function makeRoute(){
 const d=dim(),l=1.00,r=l+d.bay,z1=-d.width*.25,z2=-d.width*.75,land=.72,left=l-land,right=r+land,workEnd=left-4*d.bay,returnEnd=d.width+3*d.bay,front=-d.width,back=0,w=d.width;
 geo={l,r,z1,z2,land,left,right,workEnd,returnEnd,front,back,w,outer:workEnd-w,blockMinX:workEnd+.16,blockMaxX:right+.45,blockMinZ:w+.18,blockMaxZ:returnEnd+.75};
 site=siteLayout();surfaces=[];stairs=[];
 const rect=(id,x0,x1,z0,z1,y,level,kind)=>{let s={id,x0,x1,z0,z1,y,level,kind};surfaces.push(s);return s};
 rect('ground',workEnd-w-3.5,right+4.5,front-5,returnEnd+3,0,0,'ground');
 for(let lev=1;lev<=levels;lev++){
  let y=lev*d.h;rect('main'+lev,geo.outer,right,0,w,y,lev,'deck');rect('return'+lev,geo.outer,workEnd,w,returnEnd,y,lev,'deck');
  let atLeft=lev!==2;rect('land'+lev,atLeft?left:r,atLeft?l:right,front,0,y,lev,'landing')
 }
 for(let i=0;i<levels;i++){let z=i===1?z2:z1,startX=i===1?l:r,endX=i===1?r:l;
  let st=rect('stair'+i,l,r,z-d.tread/2,z+d.tread/2,i*d.h,i,'stair');Object.assign(st,{i,startX,endX,z,rise:d.h,sign:Math.sign(endX-startX),length:d.bay});stairs.push(st)}
 dropPoint={x:workEnd+.65,y:topHeight(),z:w*.55}; 
}
// A single site plan is used for geometry, walking collisions and the low-power renderer.
function siteLayout(){
 const x0=geo.outer-2.65,x1=geo.right+2.65,z0=geo.front-4.25,z1=geo.returnEnd+2.1,gate=geo.z1,g0=gate-1.55,g1=gate+1.55;
 const fences=[],plates=[];
 function split(ax,az,bx,bz,mesh=false){let n=Math.ceil(Math.hypot(bx-ax,bz-az)/2.0);for(let i=0;i<n;i++)fences.push({ax:ax+(bx-ax)*i/n,az:az+(bz-az)*i/n,bx:ax+(bx-ax)*(i+1)/n,bz:az+(bz-az)*(i+1)/n,mesh})}
 split(x0,z0,x1,z0);split(x0,z1,x1,z1);split(x0,z0,x0,z1);
 split(x1,z0,x1,g0-1.65);split(x1,g0-1.65,x1,g0,true);split(x1,g1,x1,g1+1.65,true);split(x1,g1+1.65,x1,z1);
 // 3 x 1.5 m road-plate modules, laid from gate towards the work area, with visible joints.
 let end=x1+1.7;
 for(let ix=0;ix<Math.ceil((end-geo.workEnd+1.25)/3);ix++)for(let iz=0;iz<3;iz++){let b=end-ix*3,a=b-2.975,z=gate-2.25+iz*1.5;plates.push({a,b,z0:z,z1:z+1.475,i:ix*3+iz})}
 return {x0,x1,z0,z1,gate,g0,g1,fences,plates};
}
function siteBlocked(x,z,r){
 for(let f of site.fences){let dx=f.bx-f.ax,dz=f.bz-f.az,t=clamp(((x-f.ax)*dx+(z-f.az)*dz)/(dx*dx+dz*dz),0,1);if(Math.hypot(x-f.ax-t*dx,z-f.az-t*dz)<r+.065)return true}
 return false
}
function surfaceHeight(s,x){return s.kind==='stair'?s.y+clamp((x-s.startX)/(s.endX-s.startX),0,1)*s.rise:s.y}
function contains(s,x,z,pad=0){return x>=s.x0-pad&&x<=s.x1+pad&&z>=s.z0-pad&&z<=s.z1+pad}
function insideHouse(x,z,r=bodyRadius){return x>geo.blockMinX-r&&x<geo.blockMaxX+r&&z>geo.blockMinZ-r&&z<geo.blockMaxZ+r}
function support(x,z,y,prior,probe=false){
 let matches=[];for(let s of surfaces){if(!contains(s,x,z,.001))continue;if(floorRisk==='gap'&&s.id==='main2'&&inHazard(x,z,y))continue;if(s.kind==='ground'&&(insideHouse(x,z,probe?0:bodyRadius)||siteBlocked(x,z,probe?0:bodyRadius)))continue;let sy=surfaceHeight(s,x),dh=sy-y;if(dh>.27||dh<-.27)continue;
  if(s.kind==='stair'&&s!==prior&&!probe){let end=Math.min(Math.abs(x-s.startX),Math.abs(x-s.endX));if(end>.24&&prior?.kind!=='stair')continue}
  matches.push({s,y:sy})}
 // The stair wins over the ground near its entrance; elevated floors win at their own height.
 return matches.sort((a,b)=>{let rank=q=>Math.abs(q.y-y)-(q.s.kind==='stair'&&q.s.y===0&&y<.22?.34:0)-(q.s===prior ? .02 : 0);return rank(a)-rank(b)})[0]||null
}
function currentPoint(){return {x:player.x,y:player.y,z:player.z,stair:player.surface?.kind==='stair',level:player.surface?.level||0,segment:player.surface?.i??-1}}
function openEdge(s,x,z){
 if(!s)return false;
 if(floorRisk==='gap'&&s.id==='main2'&&inHazard(x,z,s.y))return true;
 if(rail==='none'&&s.kind!=='ground')return true;
 if(rail==='missing'&&s.kind==='stair'&&s.i===1&&x>geo.l+dim().bay*.10&&x<geo.r-dim().bay*.10&&z<=s.z0+.005)return true;
 if(rail==='deck'&&s.id==='main2'&&x>geo.workEnd+.25&&x<geo.workEnd+dim().bay-.25&&z<=.004)return true;
 return false
}
function safeSupport(x,z,y,current){
 const hit=support(x,z,y,current);if(!hit)return null;
 if(hit.s.kind==='ground')return hit;
 // Swept body radius stops against intact guardrails; adjacent deck/landing is treated as one walkable surface.
 for(let [dx,dz] of [[bodyRadius,0],[-bodyRadius,0],[0,bodyRadius],[0,-bodyRadius]]){
  let xx=x+dx,zz=z+dz;if(!support(xx,zz,hit.y,hit.s,true)&&!openEdge(hit.s,xx,zz))return null
 }return hit
}
function moveTry(vx,vz,dt){
 let dx=vx*dt,dz=vz*dt,xx=player.x+dx,zz=player.z+dz,p=player.surface;
 let hit=safeSupport(xx,zz,player.y,p);
 if(!hit&&openEdge(p,xx,zz)&&!support(xx,zz,player.y,p,true)){beginFall('edge',{x:dx,z:dz});return false}
 if(!hit){let h1=safeSupport(xx,player.z,player.y,p);if(h1){hit=h1;zz=player.z}else{let h2=safeSupport(player.x,zz,player.y,p);if(h2){hit=h2;xx=player.x}else return false}}
 if(inObstacle(xx,zz,hit.y)&&!inObstacle(player.x,player.z,player.y)||floorRisk==='loose'&&inHazard(xx,zz,hit.y)&&!inHazard(player.x,player.z,player.y)){if(tripCooldown<=0){tripCooldown=1.4;longBalance=clamp(longBalance+(runNow?.87:.45),-1,1);balance=clamp(balance+.30,-1,1);if(runNow||Math.hypot(balance,longBalance)>.95){beginFall('landing');return false}}}
 player.x=xx;player.z=zz;player.y=hit.y;player.surface=hit.s;return true
}
function start(k){
 load=k;active=true;held=k!=='empty';reached=false;done=false;phase='up';fall=null;fallSeed=null;maxHeight=0;dist=balance=longBalance=fatigue=peak=unstable=pauses=elapsed=walkTime=0;movePrev=false;resultReason='';keys.clear();view='first';lookYaw=Math.PI;lookPitch=-.16;player={x:site.x1+1.15,y:0,z:geo.z1,surface:surfaces[0]};visited=new Set([0]);motion={x:0,z:0};resetMotion();remaining=timeLimit;anchorPoint=null;observerExperiment=true;experimentReady=['harness','belt'].includes(lessonMode);if(experimentReady){harness='linked';player={x:dropPoint.x,y:topHeight(),z:.20,surface:surfaces.find(s=>s.id==='main'+levels)};anchorPoint={x:player.x,y:player.y+1.65,z:.05,verified:true};visited=new Set([0,levels]);maxHeight=player.y;lookYaw=-Math.PI/2;lookPitch=-.20}else if(harness==='linked')harness='loose';$('modal').hidden=true;
 ['hud','actions','pad','msg'].forEach(id=>$(id).classList.remove('hidden'));$('kind').textContent=types[type];$('mode').textContent=render3?'一人称3D・自由歩行':'一人称簡易表示（WebGL非対応）';$('phone').disabled=!render3;$('quest').disabled=!render3||!vrSupport;$('fallShade').style.opacity=0;syncModel();updateHUD()
}
function canMove(){return active&&!fall}
function nearDrop(){return player.y>topHeight()-.12&&Math.hypot(player.x-dropPoint.x,player.z-dropPoint.z)<.85}
function handleInteract(){
 if(!active||fall)return;
 if(experimentReady){experimentReady=false;beginFall('edge',{x:0,z:-1});return}
 if(nearDrop()&&held){done=true;held=false;if(lessonMode==='timed'){finish('資材運搬完了','残り '+Math.ceil(remaining)+' 秒。安全な作業方法を優先し、危険時は中止・報告することが重要です。');return}balance=longBalance=unstable=0;keys.clear();vrTravel=false;syncModel();updateHUD()}
 else if(visited.has(levels)&&player.y<.01&&!held){finish('往復昇降完了','地上から最上層まで歩き、地上へ戻りました。実際の作業では計画された昇降設備と適切な荷揚げ方法を使用します。')}
}
function fallPoint(){return fall?fall.visual:currentPoint()}
function updateHUD(){
 let p=fallPoint(),mag=Math.max(Math.abs(balance),Math.abs(longBalance)),current=player.surface;
 $('height').textContent=Math.max(0,p.y).toFixed(2);$('max').textContent=topHeight().toFixed(2);$('progress').style.width=(Math.max(0,Math.min(1,player.y/topHeight()))*100).toFixed(1)+'%';$('needle').style.left=(50+balance*48).toFixed(1)+'%';$('foreNeedle').style.left=(50+longBalance*48).toFixed(1)+'%';
 $('route').textContent=fall?'仮想の落下':current?.kind==='stair'?'階段・自由昇降':current?.level?current.level+'層｜作業床を自由に移動':'地上｜足場の入口';
 $('load').textContent=done?'荷下ろし済み・空荷':loadLabel();$('equipment').textContent='手すり：'+(rail==='full'?'あり':rail==='none'?'全てなし（事故再現）':'一部なし')+'｜ハーネス：'+harnessLabel();
 $('conditions').textContent='身体：'+healthText()+'｜'+({dry:'乾燥',rain:'雨',snow:'雪',ice:'凍結'})[weather]+(wind==='strong'?'・強風':'')+(lighting==='night'?'・夜間':'')+(floorRisk!=='normal'?'・布板異常':'')+(obstacles?'・障害物':'')+(fallingObjects?'・落下物':'')+(!midrail?'・中桟なし':'')+(!toeboard?'・幅木なし':'');$('moveMode').textContent=crouchNow?'しゃがみ':runNow?'走行（不安全）':leanNow?'身を乗り出す':'通常歩行';
 $('dims').textContent='層高 '+dim().h.toFixed(2)+' m ・階段幅 '+(dim().tread*1000).toFixed(0)+' mm';
 $('state').textContent=fall?(fall.contact?'接触・停止':'落下の再現中'):mag>.67?'危険：バランスが崩れています':nearDrop()&&held?'荷受け場所に到着':current?.kind==='stair'?'階段上':current?.level?current.level+'層の作業床':'地上・昇降口';
 $('state').className=fall||mag>.67?'danger':mag>.38?'warn':'';
 let msg=fall?(fall.contact?'落下動作が停止しました。':'仮想の落下を表示中。'):mag>.67?'ふらつきが大きい。移動を止め、運搬方法を見直しましょう。':nearDrop()&&held?'荷受け場所です。荷下ろしできます。':visited.has(levels)&&player.y<.01&&!held?'地上へ戻りました。続けて歩くか体験を終了できます。':'自由歩行：WASD / 方向ボタン、ドラッグで視点移動。';
 if(!fall&&rail==='none')msg='全ての手すりを撤去した事故状況の再現です。現場では立入を中止します。';
 if(!fall&&rail==='missing'&&current?.i===1)msg='外側手すり欠落。現場では立入を中止し責任者に報告します。';
 if(!fall&&rail==='deck'&&current?.id==='main2'&&player.x<geo.workEnd+dim().bay)msg='作業床端部の手すり欠落。現場では立入を中止します。';
 if(!fall&&harness==='linked'&&anchorPoint&&!anchorPoint.verified)msg='手すり仮接続：取付強度未確認。墜落制止を保証しません。もう一度クリックで解除。';
 if(!fall&&held&&current?.kind==='stair'&&loads[load].width>dim().tread+.015&&rail==='full')msg='資材幅が階段幅を超えています。現場では無理に通行せず運搬方法を変更します。';
 if(!fall&&(!midrail||!toeboard))msg='中桟・幅木の欠落は危険です。手すりがあっても現場では立入を中止します。';if(!fall&&healthText()!=='通常'&&mag<.67&&!runNow)msg='体調不良の仮想再現。現場では作業を中止し、責任者に報告します。';if(!fall&&runNow)msg='走行は不安全行動です。急停止・急旋回で姿勢が崩れやすくなります。';if(!fall&&dropEvent&&!dropEvent.hit)msg='上層から落下物！ 作業を停止し危険区域から退避・報告。';if(experimentReady)msg='実験用の仮想取付設備に接続。落下実験開始を押して比較します。';else if(lessonMode==='timed')msg='残り '+Math.ceil(remaining)+' 秒｜'+msg;if($('msg').textContent!==msg)$('msg').textContent=msg;
 let canAct=!fall&&(experimentReady||nearDrop()&&held||visited.has(levels)&&player.y<.01&&!held);
 $('interact').classList.toggle('hidden',!canAct);$('interact').disabled=!canAct;$('interact').textContent=experimentReady?'落下実験開始':held?'荷物を下ろす':'往復体験を終了';$('timer').textContent=lessonMode==='timed'?'残り '+Math.ceil(remaining)+' 秒':experimentReady?'落下実験：'+(lessonMode==='belt'?'胴ベルト':'フルハーネス'):'';
 $('pad').classList.toggle('hidden',!canMove());$('reset').disabled=!!fall;$('stop').disabled=!!fall;$('phone').disabled=!render3||!!fall;$('quest').disabled=!render3||!vrSupport||!!fall
}
const pressed=k=>keys.has(k)||vrInput.has(k);
function massModel(){let m=held&&load!=='empty'?weight:0,g=grips[grip],ratio=m/(70+m),scale=m/20;return {m,g,sx:ratio*g.x,sz:ratio*g.reach,obsc:m?g.occlusion*(load==='large'?1.35:load==='timber'?.50:1):0,scale}}
function travelYaw(){
 if(vrMode==='none'||!render3)return lookYaw;
 // Use headset or gyroscope orientation relative to the stationary virtual rig, never a route heading.
 try{let dir=new T.Vector3();(vrMode==='quest'&&renderer.xr.isPresenting?renderer.xr.getCamera():camera).getWorldDirection(dir);if(Math.hypot(dir.x,dir.z)>.05)return Math.atan2(dir.z,dir.x)}catch{}return lookYaw
}
function simulate(dt){
 if(!active)return;if(fall){stepFall(dt);return}
 simClock+=dt;if(experimentReady){updateHUD();return}if(lessonMode==='timed'){remaining=Math.max(0,remaining-dt);if(remaining<=0){finish('制限時間終了','無理に急がず、運搬を中止して安全な方法を見直しましょう。');return}}tripCooldown=Math.max(0,tripCooldown-dt);
 if(pressed('tl'))lookYaw-=dt*1.8;if(pressed('tr'))lookYaw+=dt*1.8;
 let f=(pressed('w')?1:0)-(pressed('s')?1:0),side=(pressed('d')?1:0)-(pressed('a')?1:0),cor=(pressed('e')?1:0)-(pressed('q')?1:0),moving=!!(f||side),m=massModel(),p=player.surface,stair=p?.kind==='stair',yaw=travelYaw(),norm=Math.max(1,Math.hypot(f,side)),eff=healthEffect();
 crouchNow=pressed('c')||vrCrouch;leanNow=pressed('f');runNow=(pressed('shift')||vrRun)&&!crouchNow&&moving;
 let deltaYaw=previousYaw===null?0:Math.atan2(Math.sin(yaw-previousYaw),Math.cos(yaw-previousYaw));previousYaw=yaw;
 let turn=clamp(deltaYaw/Math.max(.01,dt),-4,4),gust=wind==='strong'?(Math.sin(simClock*1.7)*.22+Math.sin(simClock*.51)*.17):0;
 let sway=clamp(eff.lat,0,.85)*(.70*Math.sin(simClock*2.1)+.30*Math.sin(simClock*4.7)),foreSway=clamp(eff.fore,0,.75)*(.65+.35*Math.sin(simClock*2.6));
 let speed=.98/(1+m.scale*.58)*(stair?.72:1)*(vrMode==='none'?1:.85)*(crouchNow?.55:runNow?2.15:1)*(Math.max(Math.abs(balance),Math.abs(longBalance))>.75?.62:1);
 let sideDrift=(sway*.42+gust*.35)*clamp(eff.drift*2+(wind==='strong'?.5:0),0,1);
 let tx=moving?(Math.cos(yaw)*f-Math.sin(yaw)*side)*speed/norm-Math.sin(yaw)*sideDrift:leanNow?Math.cos(yaw)*.14:0;
 let tz=moving?(Math.sin(yaw)*f+Math.cos(yaw)*side)*speed/norm+Math.cos(yaw)*sideDrift:leanNow?Math.sin(yaw)*.14:0;
 let friction=weather==='ice'?.75:wet()?.42:.10,lag=clamp(.08+eff.lag*.55+friction+(runNow?.14:0),.08,1.3),a=1-Math.exp(-dt/lag),oldX=velocity.x,oldZ=velocity.z;
 velocity.x+=(tx-velocity.x)*a;velocity.z+=(tz-velocity.z)*a;
 let accelX=(velocity.x-oldX)/Math.max(.01,dt),accelZ=(velocity.z-oldZ)/Math.max(.01,dt);
 if(moving){elapsed+=dt;fatigue=clamp(fatigue+dt*(m.scale*.019+(runNow?.018:0)),0,1)}else{if(movePrev)pauses++;fatigue=Math.max(0,fatigue-dt*.035)}
 let assist=rail==='full'&&(m.m===0||m.g.hands===1)?.72:1,osc=Math.sin(simClock*(runNow?5.8:3))*(.045+.24*m.scale+(runNow?.14:0))+Math.sin(simClock*5.5)*.075*m.scale;
 let lat=(moving?(m.sx/.105+osc+(.50/dim().tread)*(.075*m.scale+.11*fatigue))*assist:0)+sway+gust+(moving?turn*(runNow?.14:.05):0)+clamp((-Math.sin(yaw)*accelX+Math.cos(yaw)*accelZ)*.035,-.27,.27);
 let widthPenalty=m.m&&stair?Math.max(0,(loads[load].width-dim().tread)/dim().tread)*.14:0;
 let fore=(moving?(m.sz/.115+.32*m.scale*m.obsc*(stair?1:0)+widthPenalty+.12*fatigue+.10*m.scale*Math.sin(elapsed*2.8))*(stair?1.18:1)*assist:0)+foreSway+(leanNow?.62:0)+(runNow?.15:0)+clamp(-(Math.cos(yaw)*accelX+Math.sin(yaw)*accelZ)*.055,-.35,.42);
 if(crouchNow){lat*=.75;fore*=.75}
 balance+=dt*((lat-balance)*1.8+cor*1.50);longBalance+=dt*((fore-longBalance)*1.65-Math.abs(cor)*.10);
 if(anchorPoint&&!anchorPoint.verified&&Math.hypot(player.x-anchorPoint.x,player.y+1.25-anchorPoint.y,player.z-anchorPoint.z)>1.9){anchorPoint=null;harness='loose'}
 motion={x:velocity.x,z:velocity.z};let vmax=Math.hypot(velocity.x,velocity.z);if(vmax>.025){let actual=moveTry(velocity.x,velocity.z,dt);if(fall||!active)return;if(actual){walkTime+=dt;dist+=vmax*dt}else{velocity.x*=.5;velocity.z*=.5}}
 movePrev=moving;balance=clamp(balance,-1,1);longBalance=clamp(longBalance,-1,1);let mag=Math.hypot(balance,longBalance*.9);peak=Math.max(peak,Math.min(1,mag));maxHeight=Math.max(maxHeight,player.y);if(player.surface.kind!=='stair')visited.add(player.surface.level);if(player.y>topHeight()-.03)visited.add(levels);
 unstable=mag>.92&&(moving||leanNow||eff.lat>.4)?unstable+dt:Math.max(0,unstable-dt*2);
 if(unstable>.55){beginFall();return}
 // Illustrative overhead falling item, triggered once in an exposed section of level 1.
 if(fallingObjects&&!dropEvent&&player.surface.id==='main1'&&player.x<geo.workEnd+dim().bay&&player.x>geo.workEnd){dropEvent={x:player.x+.22,z:player.z,t:0,hit:false};}
 if(dropEvent&&!dropEvent.hit){dropEvent.t+=dt;if(dropEvent.t>=1.1){dropEvent.hit=true;if(player.surface.level===1&&Math.hypot(player.x-dropEvent.x,player.z-dropEvent.z)<.66){finish('落下物の危険：仮想体験停止','上層作業との調整、立入制限、落下防止措置を確認し、責任者に報告します。実際の衝撃や傷害は再現していません。');return}}}
 updateHUD()
}
function beginFall(forceKind=null,vec=null){
 if(fallStyle==='stop'){finish('ヒヤリ・ハット：姿勢が不安定','危険な状態を検出し、体験を停止しました。責任者と作業方法を見直しましょう。');return}
 const p=currentPoint(),s=player.surface,yaw=travelYaw(),sideX=-Math.sin(yaw)*Math.sign(balance),sideZ=Math.cos(yaw)*Math.sign(balance);
 let kind=forceKind||(openEdge(s,player.x,player.z-.14)&&sideZ<-.3&&Math.abs(balance)>.45?'edge':s.kind==='stair'?'stair':'landing');
 if(kind==='edge'&&harness==='linked'&&anchorPoint?.verified)kind='arrest';
 let direction=kind==='stair'?(s.sign>0?Math.PI:0):vec&&Math.hypot(vec.x,vec.z)>.001?Math.atan2(vec.z,vec.x):Math.abs(balance)>.45?Math.atan2(sideZ,sideX):yaw;
 fallSeed={kind,origin:{x:p.x,y:p.y,z:p.z},surface:s,dir:direction,yaw,hadLoad:held&&load!=='empty'};
 createFall(fallSeed)
}
function createFall(seed){
 let o=seed.origin;fall={...seed,t:0,visual:{...o},bodyY:o.y+.88,rotation:0,contact:false,contactT:0,toHeight:o.y,fromHeight:o.y,crate:{x:o.x+Math.cos(seed.yaw)*.42,y:o.y+1.08,z:o.z+Math.sin(seed.yaw)*.42,r:0},anchor:anchorPoint?{...anchorPoint}:{x:o.x,y:o.y+2,z:o.z}};
 halt();movePrev=false;held=false;if(render3){syncModel();if(fallCargo&&fall.hadLoad){let spec=loads[load];clearGroup(fallCargo);crate(fallCargo,spec.width,spec.height,spec.depth,[0,0,0]);fallCargo.visible=true}}if(vrMode!=='none'){vrPanel.visible=false;vrReticle.visible=false}updateHUD()
}
function stepFall(dt){
 let f=fall,o=f.origin;f.t+=dt;
 if(!f.contact){
  if(f.kind==='edge'||f.kind==='arrest'){
   let a=clamp(f.t/.32,0,1),air=Math.max(0,f.t-.32),distance=.20*a+.75*air,drop=4.905*air*air,limit=f.kind==='arrest'?Math.min(o.y,.82):o.y;
   f.visual.x=o.x+Math.cos(f.dir)*distance;f.visual.z=o.z+Math.sin(f.dir)*distance;f.visual.y=Math.max(0,o.y-Math.min(drop,limit));f.bodyY=f.visual.y+.88-.15*a;f.rotation=clamp(f.t/.65,0,1)*1.45;
   f.crate.x=o.x+Math.cos(f.dir)*(distance+.18);f.crate.z=o.z+Math.sin(f.dir)*(distance+.18);f.crate.y=Math.max(loads[load].height/2,o.y+1.0-drop);f.crate.r=f.t*3.4;
   if(drop>=limit&&air>.05){f.contact=true;f.toHeight=f.visual.y;f.bodyY=f.toHeight+(f.kind==='arrest'?.72:.34);f.rotation=f.kind==='arrest'?(lessonMode==='belt'?1.08:.15):1.5}
  }else if(f.kind==='stair'){
   let st=f.surface,travel=.35*f.t+1.7*f.t*f.t,x=o.x+Math.cos(f.dir)*travel,edge=st.startX;
   x=st.sign>0?Math.max(edge,x):Math.min(edge,x);let y=surfaceHeight(st,x),roll=clamp(f.t/.55,0,1);f.visual={x,y,z:o.z};f.bodyY=y+.88*(1-roll)+.34*roll+Math.max(0,Math.sin(f.t*13))*.08*(1-roll);f.rotation=roll*1.48+.10*Math.sin(f.t*10)*roll;
   let xx=x+Math.cos(f.dir)*.18;xx=clamp(xx,st.x0,st.x1);f.crate.x=xx;f.crate.z=o.z;f.crate.y=surfaceHeight(st,xx)+Math.max(.12,loads[load].height/2);f.crate.r=f.t*4;
   if(Math.abs(x-edge)<.001&&f.t>.45){f.contact=true;f.toHeight=y;f.bodyY=y+.34}
  }else{let t=clamp(f.t/.75,0,1);f.visual={...o};f.bodyY=o.y+.88-.54*t*t;f.rotation=t*1.48;f.crate.x=o.x+Math.cos(f.dir)*.24*t;f.crate.z=o.z+Math.sin(f.dir)*.24*t;f.crate.y=o.y+Math.max(loads[load].height/2,1.05-.74*t*t);f.crate.r=t*1.6;if(t===1){f.contact=true;f.toHeight=o.y}}
 }
 if(f.contact){f.contactT+=dt;if(f.hadLoad)f.crate.y=Math.max((f.kind==='arrest'?0:f.toHeight)+loads[load].height/2,f.crate.y-dt*(f.kind==='arrest'?4:1.4));if(vrMode==='none')$('fallShade').style.opacity=Math.min(.50,f.contactT*.40);
  if(f.contactT>=1.10){let title=f.kind==='arrest'?'仮想墜落制止：接続した器具で停止':f.kind==='edge'?'仮想墜落：足場外へ落下':f.kind==='stair'?'仮想転落：階段を転落':'仮想転倒：作業床・地上';finish(title,'高さの変化 '+Math.max(0,f.fromHeight-f.toHeight).toFixed(2)+' m（模式）。'+(f.kind==='arrest'?(lessonMode==='belt'?'胴部で支持される姿勢の模式表現。':'肩・大腿部などに支持が分散する姿勢の模式表現。')+' 適切な取付設備と落下空間を仮定しています。実測の落下距離、荷重、適否判定ではありません。':'実際の傷害を予測するものではありません。')+' 危険箇所への立入や無理な運搬をせず、安全な方法を検討します。');return}}
 updateHUD()
}
makeRoute();
function finish(title,desc){halt();resultReason=title;let a=section(title,desc,'昇降体験｜振り返り'),m=el('div',null,'metrics');for(let [value,label] of [[maxHeight.toFixed(1)+' m','最高到達高さ'],[Math.round(peak*100)+'%','最大ふらつき（模式）'],[pauses+' 回','移動中の停止']]){let n=el('div');n.append(el('strong',value),el('span',label));m.append(n)}a.append(m,el('p','高さ・ふらつき・落下の動きは仮想教材上の模式値で、人体の安定性や実際の安全性・傷害を示すものではありません。','warn small'));a.append(el('p','設定：'+healthText()+'／'+weather+'／'+wind+'／'+floorRisk,'small'));if(['belt','harness'].includes(lessonMode))a.append(el('p','この実験は姿勢・支持位置の比較用です。胴ベルト型の使用可否を示すものではありません。実物で落下実験を行わないでください。','warn small'));if(lessonMode==='timed')a.append(el('p','残り時間：'+Math.ceil(remaining)+' 秒','small'));if(fall)btn(a,'落下を一人称でもう一度再現','同じ落下を自分の視点から確認する。',replayFall);btn(a,'同じ条件を地上から体験',null,()=>start(load));btn(a,'メニューで条件を変更',null,menu);sources(a)}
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
 if(!T)return;try{renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;renderer.domElement.setAttribute('aria-label','足場と作業床の一人称自由歩行');$('view').prepend(renderer.domElement);scene=new T.Scene();scene.background=new T.Color(0xc2dae7);scene.fog=new T.Fog(0xc2dae7,27,65);camera=new T.PerspectiveCamera(70,1,.045,90);scene.add(camera,new T.HemisphereLight(0xebf6ff,0x6b6458,2.2));skyLight=scene.children.find(o=>o.isHemisphereLight);let sun=sunLight=new T.DirectionalLight(0xffedd0,2.1);sun.position.set(-9,15,-8);sun.intensity=2.25;scene.add(sun);if(!matchMedia('(pointer: coarse)').matches){renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-15;sun.shadow.camera.right=15;sun.shadow.camera.top=16;sun.shadow.camera.bottom=-16;sun.shadow.camera.near=.5;sun.shadow.camera.far=42;sun.shadow.bias=-.0003;sun.shadow.normalBias=.018;}sceneReflections();buildTower();firstCargo=new T.Group();scene.add(firstCargo);stageCargo=new T.Group();goalCargo=new T.Group();avatar=new T.Group();fallCargo=new T.Group();fallCargo.visible=false;scene.add(stageCargo,goalCargo,avatar,fallCargo);render3=true;diagram.hidden=true;makeVR();makeFeet();resize();syncModel();modelReady=true}catch(e){console.warn('3D unavailable; diagram mode',e);renderer?.domElement?.remove();diagram.hidden=false;render3=false}
}
const mats={};
function mat(n,c,metal=0,rough=.65){return mats[n]||(mats[n]=new T.MeshStandardMaterial({color:c,metalness:metal,roughness:rough}))}
function box(group,w,h,d,x,y,z,m){let o=new T.Mesh(metricUV(new T.BoxGeometry(w,h,d),m,w,h,d),m);o.position.set(x,y,z);group.add(o);return o}
function pipe(group,a,b,r,m,radial=8){let A=new T.Vector3(...a),B=new T.Vector3(...b),d=B.clone().sub(A),geom=new T.CylinderGeometry(r,r,d.length(),radial),o=new T.Mesh(geom,m);if(m.userData?.tile){const uv=geom.attributes.uv,[a,b]=m.userData.tile;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*Math.PI*2*r/a,uv.getY(i)*d.length()/b)}o.position.copy(A).add(B).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());group.add(o);return o}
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
// Original seamless material maps. Distances below are in model metres.
const materialMaps={};
function textureSet(kind){
 if(materialMaps[kind])return materialMaps[kind];
 const size=512,W=size,H=kind==='tread'?256:512,N=W*H;
 const cv=()=>{let a=document.createElement('canvas');a.width=W;a.height=H;return a};
 const colorCanvas=cv(),heightCanvas=cv(),roughCanvas=cv(),cc=colorCanvas.getContext('2d'),hc=heightCanvas.getContext('2d'),rc=roughCanvas.getContext('2d');
 const col=cc.createImageData(W,H),height=hc.createImageData(W,H),rough=rc.createImageData(W,H);
 const hash=(x,y,s=0)=>{let n=Math.imul(x+1099,374761393)+Math.imul(y+2009,668265263)+Math.imul(s+31,1274126177);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295};
 const mod=(a,b)=>((a%b)+b)%b,blend=(a,b,t)=>a+(b-a)*t,sm=t=>t*t*(3-2*t),sat=v=>Math.max(0,Math.min(255,v));
 function noise(u,v,nx,ny,seed=1){let x=u*nx,y=v*ny,i=Math.floor(x),j=Math.floor(y),a=sm(x-i),b=sm(y-j);return blend(blend(hash(mod(i,nx),mod(j,ny),seed),hash(mod(i+1,nx),mod(j,ny),seed),a),blend(hash(mod(i,nx),mod(j+1,ny),seed),hash(mod(i+1,nx),mod(j+1,ny),seed),a),b)}
 function zinc(u,v){const n=17,xx=u*n,yy=v*n,ix=Math.floor(xx),iy=Math.floor(yy);let best=99,second=99,tone=0,dx=0,dy=0;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){let a=ix+i,b=iy+j,sa=mod(a,n),sb=mod(b,n),X=xx-(a+.18+hash(sa,sb,8)*.64),Y=yy-(b+.18+hash(sa,sb,9)*.64),d=X*X+Y*Y;if(d<best){second=best;best=d;tone=hash(sa,sb,10);dx=X;dy=Y}else if(d<second)second=d}
  let edge=Math.max(0,1-(Math.sqrt(second)-Math.sqrt(best))*28),facet=Math.cos(Math.atan2(dy,dx)*3+tone*12);return {tone,facet,edge}
 }
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let u=x/W,v=y/H,k=(y*W+x)*4,coarse=noise(u,v,5,5,2),mid=noise(u,v,24,24,3),fine=noise(u,v,91,91,4),grain=hash(x,y,5)-.5,base=0,r=0,g=0,b=0,h=128,q=205,alpha=255;
  if(kind==='galv'||kind==='tread'){
   let f=zinc(u,v),scuff=noise(u,v,110,12,7)-.5;let tint=(f.tone-.5)*23+f.facet*3-f.edge*2+(coarse-.5)*13+(fine-.5)*8+grain*8+scuff*5;
   base=(kind==='tread'?174:188)+tint;r=base-2;g=base+2;b=base+4;h=128+(fine-.5)*18+grain*12+f.facet*2;q=170+f.tone*44+(coarse-.5)*20;
   if(kind==='tread'){
    // Staggered punched apertures, raised rolled rims and darker edge recesses.
    const py=32,px=32,row=Math.floor(y/py),dy=mod(y,py)-py/2,dx=mod(x+(row%2)*16,px)-px/2,rr=Math.hypot(dx,dy);
    const lip=Math.exp(-((rr-8.0)*(rr-8.0))/5.5),recess=Math.max(0,1-Math.abs(rr-5.8)/1.8);
    r+=lip*25-recess*30;g+=lip*25-recess*30;b+=lip*24-recess*30;h+=lip*84-recess*46;q+=lip*14;
    if(rr<5.4)alpha=0;
   }
  }else if(kind==='wood'){
   let bands=noise(u,v,6,87,10),fibres=noise(u,v,30,212,11),wavy=v*33+(noise(u,v,5,6,12)-.5)*2.6;
   // Localised growth-ring deformation around two knots, periodic at texture edges.
   let knot=0;for(let [a,b0] of [[.23,.34],[.78,.78]]){let dx=Math.min(Math.abs(u-a),1-Math.abs(u-a))*1.2,dy=Math.min(Math.abs(v-b0),1-Math.abs(v-b0))*4,rad=Math.hypot(dx,dy);
    knot+=Math.exp(-rad*rad*65)*(.52+.48*Math.cos(rad*100));wavy+=Math.exp(-rad*rad*12)*Math.sin(rad*20)*2.5}
   let ring=Math.pow(.5+.5*Math.sin(wavy*Math.PI*2),9),shade=(bands-.5)*27+(fibres-.5)*22+grain*9-ring*27-knot*73+(coarse-.5)*24;
   r=160+shade;g=128+shade*.8;b=86+shade*.63;h=128+(fibres-.5)*43-ring*38-knot*28+grain*13;q=218+fine*30;
  }else if(kind==='roadplate'){
   let scratch=noise(u,v,9,185,13),scuff=noise(u,v,7,29,14),oxide=Math.max(0,(coarse*.67+mid*.33-.60)*3.3),worn=Math.max(0,(scuff-.67)*65),groove=Math.pow(scratch,7)*43;
   base=111+(coarse-.5)*26+(mid-.5)*24+(fine-.5)*17+grain*18+worn-groove;
   r=base+oxide*32;g=base-oxide*7;b=base-2-oxide*21;h=128+(fine-.5)*45+grain*20-groove*.8+oxide*17;q=190+oxide*50+(mid-.5)*35;
  }else if(kind==='soil'){
   let pebble=Math.max(0,(fine-.67)*3.4),fine2=noise(u,v,165,165,17),wetpatch=(coarse-.5)*26+(mid-.5)*19;
   r=158+wetpatch+pebble*37+grain*19;g=143+wetpatch+pebble*34+grain*19;b=114+wetpatch+pebble*29+grain*19;h=117+(fine2-.5)*42+pebble*80+grain*20;q=230+fine*23;
  }else if(kind==='fence'){
   let streak=noise(u,v,75,8,18),smudge=noise(u,v,6,17,19);
   base=185+(coarse-.5)*17+(streak-.5)*16+(smudge-.5)*15+grain*6;r=base;g=base+3;b=base+1;h=128+(fine-.5)*11+grain*7;q=190+mid*31;
  }else{
   let pore=Math.pow(1-fine,10)*76,agg=noise(u,v,143,143,20),stain=(coarse-.5)*22+(mid-.5)*13;
   base=176+stain+(agg-.5)*24+grain*18-pore;r=base+3;g=base+2;b=base-4;h=128+(agg-.5)*52+grain*21-pore*.65;q=216+fine*35;
  }
  col.data[k]=sat(r);col.data[k+1]=sat(g);col.data[k+2]=sat(b);col.data[k+3]=alpha;
  height.data[k]=height.data[k+1]=height.data[k+2]=sat(h);height.data[k+3]=255;
  rough.data[k]=rough.data[k+1]=rough.data[k+2]=sat(q);rough.data[k+3]=255;
 }
 cc.putImageData(col,0,0);hc.putImageData(height,0,0);rc.putImageData(rough,0,0);
 const tex=(a,color)=>{let t=new T.CanvasTexture(a);if(color)t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||4);return t};
 const scales={galv:[.25,.36],tread:[.64,.32],wood:[1.2,.24],roadplate:[1.35,1.35],soil:[1.6,1.6],concrete:[1.15,1.15],fence:[.8,1.5]};
 const bumps={galv:.002,tread:.009,wood:.009,roadplate:.014,soil:.026,concrete:.012,fence:.002};
 return materialMaps[kind]={map:tex(colorCanvas,true),bump:tex(heightCanvas,false),rough:tex(roughCanvas,false),scale:scales[kind],bumpScale:bumps[kind]};
}
function surface(name,color,metal,rough,kind){
 let m=mat(name,color,metal,rough);if(!m.map){let v=textureSet(kind);m.map=v.map;m.bumpMap=v.bump;m.roughnessMap=v.rough;m.bumpScale=v.bumpScale;m.userData.tile=v.scale;m.userData.kind=kind;
 if(kind==='tread'){m.alphaTest=.48;m.side=T.DoubleSide}m.needsUpdate=true}return m;
}
function metricUV(g,m,w,h,d){
 if(!m.userData?.tile)return g;
 let uv=g.attributes.uv,n=g.attributes.normal,[a,b]=m.userData.tile;
 for(let i=0;i<uv.count;i++){const nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i));let U=nx>.9?d:w,V=ny>.9?d:h,u=uv.getX(i),v=uv.getY(i);
  if(m.userData.kind==='wood'&&V>U*1.4){uv.setXY(i,v*V/a,u*U/b)}else uv.setXY(i,u*U/a,v*V/b);
 }
 return g;
}
function sceneReflections(){
 // Small generated panorama: sky, cloud streaks and muted reflected horizon.
 try{const c=document.createElement('canvas');c.width=256;c.height=128;const q=c.getContext('2d'),g=q.createLinearGradient(0,0,0,128);
 g.addColorStop(0,'#688eaf');g.addColorStop(.3,'#a5c6df');g.addColorStop(.48,'#e9e9df');g.addColorStop(.53,'#a2a398');g.addColorStop(.75,'#6d6c65');g.addColorStop(1,'#4e4c47');q.fillStyle=g;q.fillRect(0,0,256,128);
 for(let i=0;i<7;i++){q.fillStyle='rgba(243,247,249,.17)';q.beginPath();q.ellipse(17+i*39,34+(i%3)*6,22,5,0,0,Math.PI*2);q.fill()}
 let tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;tx.mapping=T.EquirectangularReflectionMapping;let pm=new T.PMREMGenerator(renderer);let out=pm.fromEquirectangular(tx);scene.environment=out.texture;pm.dispose();tx.dispose();
 }catch(e){console.warn('Reflection environment unavailable',e)}
}
function plate(g,x0,x1,z0,z1,y,perforated,steel,dark){
 let len=x1-x0,wide=z1-z0;if(len<.015||wide<.015)return;let x=(x0+x1)/2,z=(z0+z1)/2;
 let geom=new T.PlaneGeometry(len,wide),uv=geom.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*len/perforated.userData.tile[0],uv.getY(i)*wide/perforated.userData.tile[1]);let top=new T.Mesh(geom,perforated);top.rotation.x=-Math.PI/2;top.position.set(x,y,z);g.add(top);
 for(let zz of [z0+.016,z1-.016]){box(g,len,.045,.032,x,y-.023,zz,steel);box(g,len,.009,.045,x,y-.046,zz,dark)}
 for(let xx of [x0+.024,x1-.024]){box(g,.048,.06,wide,xx,y-.03,z,steel);for(let zz of [z0+.06,z1-.06]){box(g,.075,.025,.054,xx,y-.045,zz,dark)}}
 for(let zz of [z-wide*.24,z+wide*.24])box(g,len,.022,.025,x,y-.035,zz,steel);
}
function buildTower(){
 if(towerGroup){scene.remove(towerGroup);clearGroup(towerGroup)}
 towerGroup=new T.Group();const g=new T.Group();siteGroup=new T.Group();swayGroup=new T.Group();edgeRailGroup=new T.Group();deckRailGroup=new T.Group();towerGroup.add(siteGroup,swayGroup);swayGroup.add(g,edgeRailGroup,deckRailGroup);scene.add(towerGroup);railTargets=[];
 const d=dim(),h=d.h,bay=d.bay,w=d.width,{l,r,z1,z2,land,left,right,front,workEnd,returnEnd,outer,blockMinX,blockMaxX,blockMinZ,blockMaxZ}=geo,top=topHeight(),radius=d.post/2;
 const steel=surface('galv',0xffffff,.72,.66,'galv'),dark=surface('joint',0xa9b2b4,.62,.79,'galv'),deck=surface('nonSlip',0xffffff,.58,.75,'tread'),stripe=mat('mark',0xf5c14b,.05,.62),blue=mat('bluePaint',0x3d6e8d,.05,.58),ground=surface('soil',0xffffff,.0,1,'soil'),wood=surface('woodGrain',0xffffff,.02,1,'wood'),wall=surface('building',0xffffff,.01,1,'concrete'),concrete=surface('cement',0xdfdfda,.01,1,'concrete'),glass=mat('window',0x557a91,.20,.20),shadow=mat('footplate',0x444a47,.1,.83),anchorMat=mat('lifeline',0xb74330,.25,.56);
 // Worksite entrance, continuous temporary hoarding and retracted double mesh gate.
 box(g,50,.18,40,-2,-.13,2,ground);
 deck.roughness=weather==='ice'?.24:wet()?.43:.75;deck.color.set(weather==='snow'?0xffffff:wet()?0xc0d4dc:0xffffff);
 if(scene){scene.background.set(lighting==='night'?0x17283f:wet()?0x9baeb9:0xc2dae7);scene.fog.color.copy(scene.background);scene.fog.near=weather==='snow'?12:27;scene.fog.far=weather==='snow'?30:65;if(skyLight)skyLight.intensity=lighting==='night'?.55:wet()?1.45:2.2;if(sunLight){sunLight.intensity=lighting==='night'?.48:wet()?1.0:2.25}}
 if(wet()){let puddle=mat('water',0x6f8790,.35,.14);for(let k=0;k<14;k++){let x=site.x0+.7+(k*3.71)%(site.x1-site.x0-1.4),z=site.z0+.7+(k*2.19)%(site.z1-site.z0-1.4);if(!insideHouse(x,z,0))ball(g,x,-.035,z,.24+(k%4)*.11,.003,.14+(k%3)*.09,puddle)}}
 if(lighting==='night'){let lamp=mat('nightLamp',0xffe8ad,.1,.4);lamp.emissive.set(0xffbe58);lamp.emissiveIntensity=1.5;for(let x of [left,right,workEnd]){pipe(g,[x,.0,front-.7],[x,3.4,front-.7],.025,dark);box(g,.25,.08,.18,x,3.36,front-.7,lamp)}}

 const road=surface('roadplate',0xffffff,.52,.94,'roadplate'),roadDark=mat('roadEdge',0x585b5b,.32,.77),fence=surface('hoarding',0xffffff,.38,.84,'fence'),fenceRib=surface('fenceRib',0xe0e4e2,.38,.84,'fence'),gateFrame=mat('gateFrame',0x4d6265,.40,.6),hole=mat('liftingSlot',0x343739,.18,.9);
 for(const m of Object.values(mats))if(m.map)m.envMapIntensity=lighting==='night'?.16:wet()?.45:.70;
 for(let p of site.plates){let x=(p.a+p.b)/2,z=(p.z0+p.z1)/2;box(g,p.b-p.a,.025,p.z1-p.z0,x,-.005,z,road);for(let a of [p.a+.13,p.b-.13]){box(g,.10,.001,.053,a,.008,z,hole);box(g,.105,.002,.012,a,.009,z+.028,roadDark)}}
 const postsSite=new Set();
 for(let f of site.fences){
  let dx=f.bx-f.ax,dz=f.bz-f.az,n=Math.hypot(dx,dz),x=(f.ax+f.bx)/2,z=(f.az+f.bz)/2,alongX=Math.abs(dx)>Math.abs(dz),h=2.0;
  for(let [px,pz] of [[f.ax,f.az],[f.bx,f.bz]]){let key=px.toFixed(3)+','+pz.toFixed(3);if(postsSite.has(key))continue;postsSite.add(key);box(g,.17,.09,.17,px,.04,pz,shadow);box(g,.075,2.13,.075,px,1.065,pz,gateFrame);box(g,.086,.035,.086,px,2.137,pz,dark)}
  if(!f.mesh){
   box(g,alongX?n-.027:.055,1.94,alongX?.055:n-.027,x,1.01,z,fence);
   for(let i=.12;i<n-.06;i+=.16){let px=f.ax+dx*i/n,pz=f.az+dz*i/n;box(g,alongX?.025:.068,1.9,alongX?.068:.025,px,1.02,pz,fenceRib)}
   for(let y of [.16,1.95])box(g,alongX?n:.083,.06,alongX?.083:n,x,y,z,dark)
  }else{
   for(let y of [.15,1.04,1.94])pipe(g,[f.ax,y,f.az],[f.bx,y,f.bz],.025,gateFrame,6);
   for(let i=.085;i<n-.025;i+=.10){let px=f.ax+dx*i/n,pz=f.az+dz*i/n;pipe(g,[px,.17,pz],[px,1.92,pz],.006,steel,4)}
   for(let y=.25;y<1.91;y+=.12)pipe(g,[f.ax,y,f.az],[f.bx,y,f.bz],.006,steel,4);
   pipe(g,[f.ax,.16,f.az],[f.bx,1.94,f.bz],.016,gateFrame,6);box(g,.12,.08,.18,f.ax,.07,f.az,gateFrame);box(g,.12,.08,.18,f.bx,.07,f.bz,gateFrame)
  }
 }
 // Japanese entrance sign, original canvas lettering (no photo texture required).
 const signMat=mat('siteSign',0xffffff,0,.85);
 if(!signMat.map){let c=document.createElement('canvas');c.width=512;c.height=256;let t=c.getContext('2d');t.fillStyle='#efefe8';t.fillRect(0,0,512,256);t.fillStyle='#176c49';t.fillRect(0,0,512,57);t.fillStyle='#ffffff';t.font='bold 39px sans-serif';t.textAlign='center';t.fillText('安全第一',256,43);t.fillStyle='#b82d25';t.font='bold 37px sans-serif';t.fillText('工事関係者以外',256,124);t.font='bold 68px sans-serif';t.fillText('立入禁止',256,205);let tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;signMat.map=tx;signMat.side=T.DoubleSide;signMat.needsUpdate=true}
 for(let side of [-1,1]){let sign=new T.Mesh(new T.PlaneGeometry(.95,.475),signMat);sign.rotation.y=Math.PI/2;sign.position.set(site.x1+.055,1.52,side<0?site.g0-.78:site.g1+.78);g.add(sign)}
 for(let k=0;k<4;k++){let xx=right+1.7+k*.33;box(g,.18,.09,.68,xx,.045,-3.6,wood);for(let i=0;i<3;i++)pipe(g,[xx,.13+i*.075,-4.05],[xx,.13+i*.075,-2.50],.024,steel)}
 for(let i=0;i<3;i++){let x=workEnd-1.7-i*.39;box(g,.34,.10,1.15,x,.07,-2.85,wood);box(g,.27,.10,1.00,x,.17,-2.85,dark)}
 // RC exterior with realistic wall seams, reveals, window mullions and slab edges.
 let bx=(blockMinX+blockMaxX)/2,bz=(blockMinZ+blockMaxZ)/2,bw=blockMaxX-blockMinX,bd=blockMaxZ-blockMinZ,bh=top+1.7;
 box(g,bw,bh,bd,bx,bh/2,bz,wall);box(g,bw+.10,.15,bd+.10,bx,bh,bz,concrete);
 for(let lev=0;lev<4;lev++){let y=.10+lev*h;box(g,bw,.045,.025,bx,y,blockMinZ-.012,dark);box(g,.025,.045,bd,blockMinX-.012,y,bz,dark)}
 for(let x=blockMinX+.7;x<blockMaxX-.5;x+=1.8)for(let y=.80;y<bh-1;y+=1.92){box(g,.96,1.03,.08,x,y,blockMinZ-.037,dark);box(g,.88,.93,.032,x,y,blockMinZ-.086,glass);box(g,.034,.93,.04,x,y,blockMinZ-.11,steel);box(g,.88,.032,.04,x,y,blockMinZ-.11,steel);box(g,1.05,.045,.13,x,y-.51,blockMinZ-.065,concrete)}
 for(let z=blockMinZ+.9;z<blockMaxZ-.5;z+=1.8)for(let y=.85;y<bh-1;y+=1.92){box(g,.06,.99,.95,blockMinX-.028,y,z,dark);box(g,.03,.90,.85,blockMinX-.071,y,z,glass);box(g,.034,.91,.028,blockMinX-.09,y,z,steel)}
 // The surrounding scene is deliberately generic, not a copied site photograph.
 for(let i=0;i<4;i++){let x=workEnd-5+i*5,z=-11-i%2;box(g,3.8,2.8,3.4,x,1.4,z,mat('distant'+i,[0xc1c4bd,0xbec8cb,0xb2b5ac,0xd2cbc0][i],0,.93));box(g,4.0,.16,3.6,x,2.86,z,shadow)}
 for(let child of [...g.children])siteGroup.add(child);
 const xStations=[outer,workEnd,workEnd+bay,workEnd+2*bay,workEnd+3*bay,left,l,r,right],zStations=[w,w+bay,w+2*bay,returnEnd];
 let posts=new Set();
 function post(x,z){
  let key=x.toFixed(3)+','+z.toFixed(3);if(posts.has(key))return;posts.add(key);
  box(g,.30,.047,.26,x,.024,z,wood);box(g,.15,.018,.15,x,.060,z,shadow);pipe(g,[x,.067,z],[x,.22,z],.017,dark,10);box(g,.12,.018,.042,x,.13,z,steel);for(let yy=.083;yy<.16;yy+=.012){let ring=new T.Mesh(new T.TorusGeometry(.019,.0025,4,10),dark);ring.rotation.x=Math.PI/2;ring.position.set(x,yy,z);g.add(ring)}for(let sx of [-1,1])for(let sz of [-1,1])box(g,.014,.009,.014,x+sx*.057,.073,z+sz*.057,dark);pipe(g,[x,.17,z],[x,top+1.06,z],radius,steel,12);
  if(type==='Wedge'){
   for(let yy=.45;yy<=top+1;yy+=.45){let disk=new T.Mesh(new T.CylinderGeometry(.046,.046,.008,12),dark);disk.position.set(x,yy,z);g.add(disk);for(let a of [-1,1]){box(g,.025,.055,.023,x+a*.040,yy+.015,z,steel);box(g,.018,.027,.035,x,yy+.019,z+a*.043,steel);box(g,.014,.078,.017,x+a*.055,yy+.015,z,dark)}}
  }else for(let yy=h;yy<=top+.03;yy+=h){pipe(g,[x,yy-.08,z],[x,yy+.07,z],radius+.004,dark,12);box(g,.032,.018,.069,x,yy-.09,z,steel);pipe(g,[x-.038,yy-.075,z],[x+.038,yy-.075,z],.005,dark,8);box(g,.048,.05,.045,x,yy+.16,z,blue)}
 }
 for(let x of xStations){post(x,0);post(x,w)}
 for(let z of zStations){post(outer,z);post(workEnd,z)}
 for(let x of [left,l,r,right])for(let z of [front,0])post(x,z)
 function railSeg(group,a,b,y,lower=true){if(rail==='none')return;for(let ht of (lower&&midrail?[.5,1.0]:[1.0])){let aa=[a[0],y+ht,a[1]],bb=[b[0],y+ht,b[1]];pipe(group,aa,bb,.021,steel,10);if(ht===1)railTargets.push({a:aa,b:bb,group})}const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len>.10&&toeboard){let o=box(group,len,.12,.023,(a[0]+b[0])/2,y+.06,(a[1]+b[1])/2,steel);o.rotation.y=-Math.atan2(dz,dx)}}
 function brace(a,b,y0,y1,cross=true){pipe(g,[a[0],y0+.12,a[1]],[b[0],y1-.12,b[1]],.0125,steel,8);if(cross)pipe(g,[b[0],y0+.12,b[1]],[a[0],y1-.12,a[1]],.0125,steel,8);for(let j of [a,b]){ball(g,j[0],y1-.12,j[1],.027,.027,.027,dark)}}
 function deckRect(xa,xb,za,zb,y,orient='x'){
  let span=orient==='x'?zb-za:xb-xa,n=Math.ceil(span/.50);
  for(let k=0;k<n;k++){let beg=k*.50,end=Math.min(span,(k+1)*.50);if(end-beg<.015)continue;
   if(orient==='x'&&Math.abs(y-2*h)<.01&&Math.abs(xa-workEnd)<.01&&k===0&&za===0&&floorRisk!=='normal'){
    let a=hazardRect();if(floorRisk==='gap'){plate(g,xa+.005,a.x0,za+.004,za+end-.004,y,deck,steel,dark);plate(g,a.x1,xb-.005,za+.004,za+end-.004,y,deck,steel,dark);continue}
    plate(g,xa+.005,xb-.005,za+.004,za+end-.004,y+.045,deck,steel,dark);continue
   }
   if(orient==='x')plate(g,xa+.005,xb-.005,za+beg+.004,za+end-.004,y,deck,steel,dark);else{
   // Return bays have their boards rotated along the other facade.
   let sub=new T.Group();plate(sub,-zb+.005,-za-.005,(xa+beg)+.004,(xa+end)-.004,y,deck,steel,dark);sub.rotation.y=Math.PI/2;sub.updateMatrix();for(let o of [...sub.children]){o.applyMatrix4(sub.matrix);g.add(o)}
  }}
 }
 for(let level=1;level<=levels;level++){
  let y=level*h,atLeft=level!==2,access0=atLeft?left:r,access1=atLeft?l:right;
  for(let j=0;j<xStations.length-1;j++){
   let xa=xStations[j],xb=xStations[j+1];deckRect(xa,xb,0,w,y);
   pipe(g,[xa,y-.055,0],[xb,y-.055,0],.021,steel);pipe(g,[xa,y-.055,w],[xb,y-.055,w],.021,steel);
   pipe(g,[xa,y-.072,0],[xa,y-.072,w],.022,steel);
   // Avoid placing a rail across the entrance of any landing; retain the physical opening only there.
   let outerRail=!(xa>=access0-.009&&xb<=access1+.009);
   if(outerRail){let isHazard=level===2&&xa>=workEnd-.01&&xb<=workEnd+bay+.01;railSeg(isHazard?deckRailGroup:g,[xa,0],[xb,0],y);if(isHazard&&rail!=='deck'){/* normal rail appears in edge group */}}
   if(xa>=workEnd-.01)railSeg(g,[xa,w],[xb,w],y);
   if(type==='Frame'&&xb-xa>1.2){if(!(rail==='deck'&&level===3&&xa>=workEnd-.01&&xb<=workEnd+bay+.01))brace([xa,0],[xb,0],y-h,y,true);brace([xa,w],[xb,w],y-h,y,true)}
   else if(xb-xa>1.2&&j%2===0)brace([xa,w],[xb,w],y-h,y,false);
   if(j%2===0&&xa>workEnd)pipe(g,[xa,y+.24,w],[xa,y+.24,blockMinZ],.021,dark)
  }
  for(let j=0;j<zStations.length-1;j++){let za=zStations[j],zb=zStations[j+1];deckRect(outer,workEnd,za,zb,y,'z');railSeg(g,[outer,za],[outer,zb],y);railSeg(g,[workEnd,za],[workEnd,zb],y);if(type==='Frame')brace([outer,za],[outer,zb],y-h,y,true);else if(j===0)brace([outer,za],[outer,zb],y-h,y,false);pipe(g,[outer,y-.055,za],[workEnd,y-.055,za],.022,steel)}
  railSeg(g,[outer,0],[outer,w],y);railSeg(g,[outer,returnEnd],[workEnd,returnEnd],y);railSeg(g,[right,0],[right,w],y);
  deckRect(access0,access1,front,0,y);let outerX=atLeft?left:right;railSeg(g,[outerX,front],[outerX,0],y);railSeg(g,[access0,front],[access1,front],y);
  // Close the unused stair lane at the landing edge, leave the entering/leaving openings unobstructed.
  if(level===levels){if(atLeft)railSeg(g,[l,front],[l,z1-d.tread/2-.02],y);else railSeg(g,[r,z2+d.tread/2+.02],[r,0],y);}
 }
 // Stairs with individual light metal tread plates, thick side stringers and hook brackets.
 for(let st of stairs){
  let i=st.i,z=st.z,run=st.length/d.steps;
  for(let j=0;j<d.steps;j++){let t=(j+.5)/d.steps,x=st.startX+(st.endX-st.startX)*t,y=st.y+h*(j+1)/d.steps;plate(g,x-run*.47,x+run*.47,z-d.tread*.5,z+d.tread*.5,y,deck,steel,dark);for(let sg of [-1,1]){box(g,.058,.061,.028,x,y-.039,z+sg*d.tread*.50,steel)}}
  for(let sg of [-1,1]){
   let zz=z+sg*(d.tread*.50+.018),a=[st.startX,st.y,zz],b=[st.endX,st.y+h,zz],outerSide=i===1&&sg<0;
   let A=new T.Vector3(...a),B=new T.Vector3(...b),v=B.clone().sub(A),stringer=box(g,v.length(),.10,.036,(a[0]+b[0])/2,(a[1]+b[1])/2-.075,zz,steel);stringer.rotation.z=Math.atan2(v.y,v.x);
   if(rail!=='none'){
    for(let ht of (midrail?[.50,1.0]:[1.0])){for(let [t0,t1,grp] of (outerSide?[[0,.10,g],[.10,.90,edgeRailGroup],[.90,1,g]]:[[0,1,g]])){let aa=[a[0]+v.x*t0,a[1]+h*t0+ht,zz],bb=[a[0]+v.x*t1,a[1]+h*t1+ht,zz];pipe(grp,aa,bb,.021,steel,10);if(ht===1)railTargets.push({a:aa,b:bb,group:grp})}}
    for(let t of [0,.10,.50,.90,1]){if(!outerSide&&[.10,.90].includes(t))continue;let x=a[0]+v.x*t,y=a[1]+h*t,grp=outerSide&&t===.50?edgeRailGroup:g;pipe(grp,[x,y-.09,zz],[x,y+1.01,zz],.022,steel,10);box(grp,.063,.037,.063,x,y+.51,zz,blue)}
   }
  }

 }
 // Dedicated hazard groups are independently toggled by lesson condition.
 // The selected hazard includes rails only; the deck and stair treads remain in place.
 // Each group is split in the mesh pass to preserve visibility without re-rendering.
 if(obstacles){let a=obstacleRect();for(let n=0;n<3;n++)box(g,a.x1-a.x0,.08,a.z1-a.z0,(a.x0+a.x1)/2,a.y+.04+n*.08,(a.z0+a.z1)/2,wood);box(g,.09,.08,.19,a.x0+.08,a.y+.28,a.z0+.15,dark)}
 let at=dropPoint;box(g,.72,.007,.43,at.x,at.y+.006,at.z,stripe);if(['belt','harness'].includes(lessonMode)){pipe(g,[at.x-.48,top,.05],[at.x-.48,top+1.65,.05],.034,anchorMat);pipe(g,[at.x+.48,top,.05],[at.x+.48,top+1.65,.05],.034,anchorMat);pipe(g,[at.x-.48,top+1.65,.05],[at.x+.48,top+1.65,.05],.030,anchorMat);}
 function sign(text1,text2,x,y,z,rot=0){let c=document.createElement('canvas');c.width=256;c.height=128;let q=c.getContext('2d');q.fillStyle='#23564c';q.fillRect(0,0,256,128);q.strokeStyle='#f1e7c8';q.lineWidth=5;q.strokeRect(5,5,246,118);q.fillStyle='white';q.textAlign='center';q.font='bold 31px sans-serif';q.fillText(text1,128,49);q.font='22px sans-serif';q.fillText(text2,128,94);let tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;let m=new T.Mesh(new T.PlaneGeometry(.58,.29),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));m.position.set(x,y,z);m.rotation.y=rot;g.add(m)}
 // パイロンは足場の周囲を囲い、事故再現時も立入禁止区域を視覚的に示す。
 const coneOrange=mat('trafficCone',0xf06a27,.03,.68),coneWhite=mat('trafficConeBand',0xf4f1dc,.02,.72);
 const conePoints=[[outer-.32,front-.72],[workEnd-.32,front-.72],[left-.34,front-.72],[right+.34,front-.72],[right+.38,w+.55],[right+.38,returnEnd+.46],[workEnd-.30,returnEnd+.46],[outer-.32,returnEnd+.46]];
 for(let [x,z] of conePoints){box(siteGroup,.36,.038,.36,x,.019,z,mat('coneBase',0x343638,.02,.9));let profile=[[.146,.038],[.144,.065],[.105,.235],[.084,.335],[.026,.66],[.016,.69]];for(let i=0;i<profile.length-1;i++){let [rb,y0]=profile[i],[rt,y1]=profile[i+1];let c=new T.Mesh(new T.CylinderGeometry(rt,rb,y1-y0,24,1,false),i===2?coneWhite:coneOrange);c.position.set(x,(y0+y1)/2,z);siteGroup.add(c)}}
 for(let i of [0,1,2,4,6]){let a=conePoints[i],b=conePoints[i+1];if(!b||Math.hypot(a[0]-b[0],a[1]-b[1])>3.1)continue;for(let k=0;k<8;k++){let t=k/8,u=(k+1)/8;pipe(siteGroup,[a[0]+(b[0]-a[0])*t,.43,a[1]+(b[1]-a[1])*t],[a[0]+(b[0]-a[0])*u,.43,a[1]+(b[1]-a[1])*u],.018,k%2?dark:stripe,6)}}
 sign('昇降口','階段を使用',r+.22,1.14,z1+.24,Math.PI/2);
 for(let lev=1;lev<=levels;lev++)sign(lev+'層','作業床',lev===2?r+.22:l-.22,lev*h+1.34,.10,Math.PI);
 sign('荷受け場所','最上層 '+top.toFixed(2)+'m',at.x,top+1.37,w+.12,Math.PI);
 // Batching keeps standalone draw calls low on phones and Quest.
 batchTower(siteGroup);batchTower(g);batchTower(edgeRailGroup);batchTower(deckRailGroup);edgeRailGroup.visible=rail!=='missing'&&rail!=='none';deckRailGroup.visible=rail!=='deck'&&rail!=='none';
 for(let o of [...g.children,...siteGroup.children])if(o.isMesh&&!o.material.isMeshBasicMaterial){o.castShadow=true;o.receiveShadow=true}
 if(renderer?.shadowMap){renderer.shadowMap.needsUpdate=true}setupEffects();
}
function setupEffects(){if(!scene||!T)return;if(weatherFX){scene.remove(weatherFX);weatherFX.geometry.dispose();weatherFX.material.dispose();weatherFX=null}if(dropMesh){scene.remove(dropMesh);dropMesh.geometry.dispose();dropMesh.material.dispose();dropMesh=null}if(weather==='rain'||weather==='snow'){let pos=new Float32Array(240*3);for(let i=0;i<240;i++){pos[i*3]=(Math.random()-.5)*16;pos[i*3+1]=Math.random()*8;pos[i*3+2]=(Math.random()-.5)*16}let geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));weatherFX=new T.Points(geo,new T.PointsMaterial({color:weather==='snow'?0xffffff:0xacc8dc,size:weather==='snow'?.045:.026,transparent:true,opacity:.75}));weatherFX.frustumCulled=false;scene.add(weatherFX)}if(fallingObjects){dropMesh=new T.Mesh(new T.BoxGeometry(.22,.11,.15),new T.MeshStandardMaterial({color:0x8a6748,roughness:.8}));dropMesh.visible=false;scene.add(dropMesh)}}
function updateEffects(dt,p){if(weatherFX){weatherFX.position.set(p.x,p.y,p.z);let a=weatherFX.geometry.attributes.position;for(let i=0;i<a.count;i++){let y=a.getY(i)-dt*(weather==='rain'?6:.75);if(y<0)y+=8;a.setY(i,y)}a.needsUpdate=true}if(dropMesh){dropMesh.visible=!!dropEvent&&!dropEvent.hit;if(dropMesh.visible){dropMesh.position.set(dropEvent.x,dim().h+Math.max(.05,dim().h+1-2.7*dropEvent.t*dropEvent.t),dropEvent.z);dropMesh.rotation.x=dropEvent.t*4}}}
function clearGroup(g){while(g&&g.children.length){let child=g.children[0];g.remove(child);child.traverse(o=>{if(o.geometry)o.geometry.dispose()})}}
function crate(g,w,h,d,loc){const board=surface('crate',0xffffff,0,1,'wood'),edge=mat('crateEdge',0x6e4526,0,.83),strap=mat('strap',0x323c3e,.1,.6);let [x,y,z]=loc;if(load==='timber'){for(let a of [-1,0,1])for(let b of [-1,1])box(g,w,.047,d/2-.005,x,y+a*.049,z+b*d/4,board);for(let xx of [-w*.31,w*.31]){box(g,.028,h+.008,d+.009,x+xx,y,z,strap)}return}box(g,w,h,d,x,y,z,board);for(let xx of [-w*.31,w*.31]){box(g,.033,.008,d+.012,x+xx,y+h/2+.005,z,strap);box(g,.033,h+.008,.009,x+xx,y,z+d/2+.005,strap);box(g,.033,h+.008,.009,x+xx,y,z-d/2-.005,strap)}
 for(let yy of [-h*.5,h*.5])box(g,w+.013,.018,d+.012,x,y+yy,z,edge);
 for(let xx of [-w*.48,w*.48])for(let zz of [-d*.49,d*.49])box(g,.027,h,.027,x+xx,y,z+zz,edge)
}
function syncModel(){
 if(!render3)return;
 let spec=loads[load];if(edgeRailGroup)edgeRailGroup.visible=rail!=='missing'&&rail!=='none';if(deckRailGroup)deckRailGroup.visible=rail!=='deck'&&rail!=='none';if(fallCargo&&!fall){clearGroup(fallCargo);fallCargo.visible=false}for(let k of Object.keys(types)){let g=baseModel?.getObjectByName(k);if(g)g.visible=k===type}for(let g of [firstCargo,stageCargo,goalCargo,avatar])clearGroup(g);
 const sleeve=mat('sleeve',0x356a88,0,.9),glove=mat('glove',0xe2d6bc,0,.93),boots=mat('boots',0x283238,0,.8),helmet=mat('helmet',0xf1c451,0,.36);
 // Upper-body first-person representation: both forearms reach around the two corners of the held crate.
 if(load!=='empty'&&held&&!done&&!fall){
 let gp=grips[grip],x=gp.x,y=gp.y-1.60,z=-(gp.z+.19),w=spec.width,h=spec.height,d=spec.depth;crate(firstCargo,w,h,d,[x,y,z]);
 for(let side of [-1,1]){if(gp.hands===1&&Math.sign(gp.x)!==side){let hand=[side*.34,-.72,-.27];pipe(firstCargo,[side*.36,-.77,-.19],hand,.077,sleeve,10);ball(firstCargo,...hand,.077,.06,.10,glove);continue}let hand=[x+(gp.hands===1?0:side*(w/2-.02)),y-h*.27,z+d*.38];pipe(firstCargo,[side*.36,-.77,-.19],hand,.077,sleeve,10);ball(firstCargo,...hand,.077,.06,.10,glove);let top=[hand[0]-side*.032,hand[1]+.055,hand[2]-.036];ball(firstCargo,...top,.046,.047,.07,glove)}
 }
 
 if(load!=='empty'&&done)crate(goalCargo,spec.width,spec.height,spec.depth,[dropPoint.x,topHeight()+.06+spec.height/2,dropPoint.z]);
 // Free hands and harness are visible only from the wearer's first-person body.
 if(!held&&!fall){for(let side of [-1,1]){let hand=[side*.24,-.72,-.17];pipe(firstCargo,[side*.23,-.38,.06],hand,.063,sleeve,10);ball(firstCargo,...hand,.058,.065,.085,glove)}}
 if(harness!=='none'){let web=mat('webbing',0xc44329,0,.72),buckle=mat('buckle',0x7b8487,.65,.35);for(let side of [-1,1]){pipe(firstCargo,[side*.14,-.33,.035],[side*.08,-.73,-.08],.023,web,8)}box(firstCargo,.38,.047,.045,0,-.68,-.075,web);box(firstCargo,.067,.047,.025,0,-.68,-.10,buckle)}
 avatar.visible=false;
}
function resize(){let w=innerWidth,h=innerHeight;diagram.width=Math.round(w*Math.min(devicePixelRatio,1.5));diagram.height=Math.round(h*Math.min(devicePixelRatio,1.5));if(render3){camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);if(vrMode==='none')renderer.setViewport(0,0,w,h)}}
function replayFall(){
 if(!fallSeed)return;observerExperiment=false;active=true;view='first';$('modal').hidden=true;['hud','actions','msg'].forEach(id=>$(id).classList.remove('hidden'));$('fallShade').style.opacity=0;createFall(fallSeed)
}
let firstFeet=null,vrVeil=null;
function makeFeet(){
 if(firstFeet){scene.remove(firstFeet);clearGroup(firstFeet)}firstFeet=new T.Group();scene.add(firstFeet);const pants=mat('sleeve',0x356a88,0,.85),boots=mat('boots',0x283238,0,.8);
 for(let s of [-1,1]){let g=new T.Group();g.position.x=s*.085;pipe(g,[0,.15,0],[0,.64,.03],.069,pants,10);box(g,.154,.115,.26,0,.071,-.056,boots);box(g,.158,.026,.27,0,.021,-.056,mat('sole',0x151c20,.05,.93));box(g,.146,.045,.095,0,.127,-.123,boots);let lace=mat('bootLace',0x6c777a,0,.9);for(let k=0;k<4;k++)pipe(g,[-.047,.137,-.045-k*.025],[.047,.137,-.06-k*.025],.004,lace,5);for(let k=0;k<5;k++)box(g,.14,.007,.018,0,.005,.05-k*.052,boots);firstFeet.add(g)}
}
function setBody(p,yaw,bob=0){
 if(!render3)return;avatar.visible=false;firstCargo.visible=!fall&&active;firstCargo.position.set(p.x,p.y+(crouchNow&&vrMode==='none'?1.08:1.60)+bob*.4,p.z);firstCargo.rotation.set(longBalance*.09,-yaw-Math.PI/2,-balance*.13,'YXZ');
 if(firstFeet){firstFeet.visible=active&&!fall;firstFeet.position.set(p.x,p.y,p.z);firstFeet.rotation.y=-yaw-Math.PI/2;for(let [i,g] of firstFeet.children.entries()){let swing=movePrev?Math.sin(walkTime*9+i*Math.PI):0;g.position.z=swing*.06;g.position.y=Math.max(0,swing)*.028}}
}
function drawDummy(f){if(!testDummy||testDummy.userData.mode!==lessonMode){if(testDummy){scene.remove(testDummy);clearGroup(testDummy)}testDummy=new T.Group();testDummy.userData.mode=lessonMode;scene.add(testDummy);let suit=mat('dummySuit',0x697b89,.02,.8),skin=mat('dummyHead',0xd9b386,0,.8),web=mat('dummyWeb',0xf39126,0,.7),helmet=mat('dummyHelmet',0xf5d449,0,.6);ball(testDummy,0,.73,0,.105,.13,.10,skin);ball(testDummy,0,.82,0,.13,.075,.13,helmet);box(testDummy,.31,.42,.20,0,.39,0,suit);for(let side of [-1,1]){pipe(testDummy,[side*.17,.54,0],[side*.24,.14,.04],.053,suit,10);pipe(testDummy,[side*.085,.18,0],[side*.095,-.44,0],.066,suit,10);box(testDummy,.15,.11,.21,side*.095,-.48,.04,mat('dummyBoot',0x292d30,0,.8));if(lessonMode==='harness'){pipe(testDummy,[side*.12,.60,.115],[side*.08,.19,.115],.018,web);pipe(testDummy,[side*.12,.60,-.115],[side*.08,.19,-.115],.018,web);let ring=new T.Mesh(new T.TorusGeometry(.073,.015,8,20),web);ring.rotation.x=Math.PI/2;ring.position.set(side*.09,.04,0);testDummy.add(ring)}}box(testDummy,.34,.055,.23,0,.17,0,web)}testDummy.visible=true;testDummy.position.set(f.visual.x,f.bodyY-.36,f.visual.z);testDummy.rotation.set(f.rotation*.72,0,0);camera.position.set(f.origin.x+2.6,f.origin.y+1.25,f.origin.z-3.0);camera.up.set(0,1,0);camera.lookAt(f.visual.x,f.bodyY+.1,f.visual.z);renderer.render(scene,camera)}
function drawFall3(dt){
 let f=fall,tilt=Math.min(1,f.rotation/1.48),ux=Math.cos(f.dir),uz=Math.sin(f.dir);
 avatar.visible=false;firstCargo.visible=false;if(firstFeet)firstFeet.visible=false;
 if(['harness','belt'].includes(lessonMode)&&observerExperiment&&vrMode==='none'){drawDummy(f);return}if(testDummy)testDummy.visible=false;
 if(fallCargo){fallCargo.visible=f.hadLoad;fallCargo.position.set(f.crate.x,f.crate.y,f.crate.z);fallCargo.rotation.set(f.crate.r*.67,f.crate.r*.21,f.crate.r)}
 let eyeY=f.bodyY+.64*(1-tilt)+.09,eyeX=f.visual.x+ux*.16*tilt,eyeZ=f.visual.z+uz*.16*tilt;
 if(vrMode!=='none'){
  vrPanel.visible=false;vrReticle.visible=false;
  // Retain an unrestricted, first-person head pose. No imposed roll or pitch in a headset.
  rig.position.set(eyeX,Math.max(.15,eyeY)-1.60,eyeZ);
  if(vrVeil){vrVeil.visible=reduce||f.contact;vrVeil.material.opacity=reduce?Math.min(.95,f.t*3):Math.min(.82,f.contactT*1.3)}
  if(vrMode==='quest'){camera.position.set(0,0,0);camera.quaternion.identity();renderer.render(scene,camera);return}
  camera.position.set(0,1.60,0);if(sensor){let q=rawSensor();if(!sensorZero)sensorZero=q.clone().invert();camera.quaternion.copy(sensorZero).multiply(q)}else camera.quaternion.identity();camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);renderStereo();return
 }
 camera.position.set(eyeX,Math.max(.14,eyeY),eyeZ);let yaw=f.yaw,pi=reduce?lookPitch:Math.max(-1.18,lookPitch-tilt*.65),roll=reduce?0:.23*Math.sin(tilt*Math.PI/2);camera.up.set(-Math.sin(yaw)*Math.sin(roll),Math.cos(roll),Math.cos(yaw)*Math.sin(roll));camera.lookAt(eyeX+Math.cos(yaw)*Math.cos(pi),camera.position.y+Math.sin(pi),eyeZ+Math.sin(yaw)*Math.cos(pi));renderer.render(scene,camera)
}
function renderStereo(){stereo.update(camera);let w=innerWidth,h=innerHeight;renderer.setScissorTest(true);renderer.setViewport(0,0,w/2,h);renderer.setScissor(0,0,w/2,h);renderer.render(scene,stereo.cameraL);renderer.setViewport(w/2,0,w/2,h);renderer.setScissor(w/2,0,w/2,h);renderer.render(scene,stereo.cameraR);renderer.setScissorTest(false)}
function draw3(dt){
 if(!render3)return;updateSway();updateHook();if(!fall&&testDummy)testDummy.visible=false;if(fall){$('doubleVision').style.opacity='0';renderer.domElement.style.filter='';drawFall3(dt);return}let p=currentPoint();if(vrVeil)vrVeil.visible=false;
 updateEffects(dt,p);let ux=Math.cos(lookYaw),uz=Math.sin(lookYaw),bob=reduce||!movePrev?0:Math.sin(walkTime*(runNow?16:11))*(runNow?.033:.018);
 setBody(p,vrMode==='none'?lookYaw:travelYaw(),bob);
 if(vrMode!=='none'){$('doubleVision').style.opacity='0';renderer.domElement.style.filter='';drawVR(dt,p,ux,uz);return}
 let alc=reduce?0:health.alcohol/3,roll=reduce?0:balance*.16+alc*.085*Math.sin(simClock*1.6),offset=reduce?0:balance*.055+alc*.035*Math.sin(simClock*2.3),pi=clamp(lookPitch-(reduce?0:longBalance*.17)+alc*.045*Math.sin(simClock*2.1),-1.36,1.26),ey=p.y+(crouchNow?1.08:1.60)+bob;
 camera.position.set(p.x-uz*offset,ey,p.z+ux*offset);camera.up.set(-uz*Math.sin(roll),Math.cos(roll),ux*Math.sin(roll));camera.lookAt(camera.position.x+ux*Math.cos(pi),ey+Math.sin(pi),camera.position.z+uz*Math.cos(pi));renderer.render(scene,camera);if(health.alcohol&&!reduce){let ghost=$('doubleVision'),cx=ghost.getContext('2d');if(ghost.width!==renderer.domElement.width||ghost.height!==renderer.domElement.height){ghost.width=renderer.domElement.width;ghost.height=renderer.domElement.height}cx.clearRect(0,0,ghost.width,ghost.height);cx.drawImage(renderer.domElement,0,0);ghost.style.opacity=String(.12+.07*health.alcohol);ghost.style.transform='translate('+((5+health.alcohol*5)*Math.sin(simClock*1.3))+'px,'+(health.alcohol*3*Math.cos(simClock*1.7))+'px)';}else $('doubleVision').style.opacity='0';$('visionShade').style.opacity=String(reduce?0:Math.min(.70,healthEffect().vision*.55+health.alcohol*.075));renderer.domElement.style.filter=health.alcohol&&!reduce?'blur('+(health.alcohol*.65)+'px) saturate(.82)':'';
}
// Fallback: render the SAME world and camera in a simplified perspective view, never an overhead map.
let swCache=null;
function makeSoftwareWorld(){
 let list=[],{front,back,w,l,r,left,right,workEnd,outer,returnEnd,blockMinX,blockMaxX,blockMinZ,blockMaxZ}=geo,top=topHeight(),d=dim();
 const face=(v,c)=>list.push({v,c}),line=(a,b,c,width=.028)=>list.push({v:[a,b],c,width});
 const horizontal=(xa,xb,za,zb,y,c)=>face([[xa,y,za],[xb,y,za],[xb,y,zb],[xa,y,zb]],c);
 const railSeg=(a,b,y)=>{if(rail==='none')return;for(let ht of (midrail?[.5,1]:[1]))line([a[0],y+ht,a[1]],[b[0],y+ht,b[1]],'#71848b',.042);if(toeboard)face([[a[0],y,a[1]],[b[0],y,b[1]],[b[0],y+.12,b[1]],[a[0],y+.12,a[1]]],'#87989d')};
 horizontal(outer-5,right+5,front-7,returnEnd+5,-.035,'#9b9485');list[list.length-1].ground=true;
 for(let p of site.plates){horizontal(p.a,p.b,p.z0,p.z1,.008,['#737a7b','#7b7e7d','#666c6e'][p.i%3]);let z=(p.z0+p.z1)/2;for(let x of [p.a+.13,p.b-.13])horizontal(x-.05,x+.05,z-.026,z+.026,.011,'#3f4140');line([p.a+.04,.011,p.z0+.04],[p.b-.04,.011,p.z0+.04],'#66605a',.009);line([p.a+.30,.010,p.z0+.30],[p.b-.45,.010,p.z0+.37],'#919390',.008)}
 for(let f of site.fences){let dx=f.bx-f.ax,dz=f.bz-f.az,n=Math.hypot(dx,dz);if(!f.mesh){face([[f.ax,.05,f.az],[f.bx,.05,f.bz],[f.bx,1.98,f.bz],[f.ax,1.98,f.az]],'#d0d3cd');for(let i=.15;i<n;i+=.16){let x=f.ax+dx*i/n,z=f.az+dz*i/n;line([x,.08,z],[x,1.97,z],'#aab4b1',.015)}}else{for(let i=.1;i<n;i+=.12){let x=f.ax+dx*i/n,z=f.az+dz*i/n;line([x,.17,z],[x,1.92,z],'#829497',.008)}for(let y=.25;y<1.93;y+=.14)line([f.ax,y,f.az],[f.bx,y,f.bz],'#829497',.008);line([f.ax,.17,f.az],[f.bx,1.94,f.bz],'#53696c',.032)}
  for(let y of [.15,1.95])line([f.ax,y,f.az],[f.bx,y,f.bz],'#637579',.052);for(let [x,z] of [[f.ax,f.az],[f.bx,f.bz]])line([x,0,z],[x,2.14,z],'#53696c',.075)
 }
 for(let z of [site.g0-.78,site.g1+.78]){let x=site.x1+.06;face([[x,1.28,z-.475],[x,1.28,z+.475],[x,1.755,z+.475],[x,1.755,z-.475]],'#efefe8');face([[x+.002,1.65,z-.475],[x+.002,1.65,z+.475],[x+.002,1.755,z+.475],[x+.002,1.755,z-.475]],'#176c49');for(let y of [1.43,1.52])line([x+.004,y,z-.33],[x+.004,y,z+.33],'#a3302c',.025)}
 const conePoints=[[outer-.32,front-.72],[workEnd-.32,front-.72],[left-.34,front-.72],[right+.34,front-.72],[right+.38,w+.55],[right+.38,returnEnd+.46],[workEnd-.30,returnEnd+.46],[outer-.32,returnEnd+.46]];
 for(let [x,z] of conePoints){horizontal(x-.18,x+.18,z-.18,z+.18,.04,'#343638');for(let i=0;i<12;i++){let a=i*Math.PI/6,b=(i+1)*Math.PI/6;for(let [y0,y1,r0,r1,c] of [[.04,.235,.146,.105,'#ed6829'],[.235,.335,.105,.084,'#f1eee2'],[.335,.69,.084,.016,'#ed6829']])face([[x+r0*Math.cos(a),y0,z+r0*Math.sin(a)],[x+r0*Math.cos(b),y0,z+r0*Math.sin(b)],[x+r1*Math.cos(b),y1,z+r1*Math.sin(b)],[x+r1*Math.cos(a),y1,z+r1*Math.sin(a)]],c)}}
 let swSwayBegin=list.length;let xs=[outer,workEnd,workEnd+d.bay,workEnd+2*d.bay,workEnd+3*d.bay,left,l,r,right];
 for(let x of xs)for(let z of [0,w,front]){if(z===front&&x<left)continue;line([x,.03,z],[x,top+1.05,z],'#829398',d.post);if(type==='Wedge')for(let y=.45;y<top+1;y+=.45)line([x-.043,y,z],[x+.043,y,z],'#4d6268',.065)}
 let swPostEnd=list.length;let solid=[[[blockMinX,0,blockMinZ],[blockMaxX,0,blockMinZ],[blockMaxX,top+1.7,blockMinZ],[blockMinX,top+1.7,blockMinZ]],[[blockMinX,0,blockMinZ],[blockMinX,0,blockMaxZ],[blockMinX,top+1.7,blockMaxZ],[blockMinX,top+1.7,blockMinZ]]];for(let a of solid)face(a,'#c3c1b6');
 for(let x=blockMinX+.7;x<blockMaxX-.5;x+=1.8)for(let y=.8;y<top+1;y+=1.92){face([[x-.48,y-.48,blockMinZ-.02],[x+.48,y-.48,blockMinZ-.02],[x+.48,y+.48,blockMinZ-.02],[x-.48,y+.48,blockMinZ-.02]],'#627e8f');line([x,y-.48,blockMinZ-.024],[x,y+.48,blockMinZ-.024],'#a3b5b9',.025)}
 let swDeckBegin=list.length;for(let lev=1;lev<=levels;lev++){let y=lev*d.h,xa=lev===2?r:left,xb=lev===2?right:l;
  for(let j=0;j<xs.length-1;j++){let a=xs[j],b=xs[j+1];for(let zz=0;zz<w-.015;zz+=.5){let end=Math.min(w,zz+.5);if(floorRisk==='gap'&&lev===2&&Math.abs(a-workEnd)<.01&&zz===0){let h=hazardRect();horizontal(a+.005,h.x0,zz+.008,end-.008,y,'#a0afb2');horizontal(h.x1,b-.005,zz+.008,end-.008,y,'#a0afb2');continue}horizontal(a+.005,b-.005,zz+.008,end-.008,y+(floorRisk==='loose'&&lev===2&&Math.abs(a-workEnd)<.01&&zz===0?.045:0),wet()?'#829ca8':(j%2?'#a0afb2':'#aab7b8'));for(let x=a+.12;x<b-.05;x+=.15)line([x,y+.002,zz+.055],[x,y+.002,end-.055],'#72878b',.005)}
   let access=a>=xa-.009&&b<=xb+.009,hazard=lev===2&&a>=workEnd-.009&&b<=workEnd+d.bay+.009;if(!access&&!(hazard&&rail==='deck'))railSeg([a,0],[b,0],y);if(a>=workEnd)railSeg([a,w],[b,w],y);
   if(type==='Frame'&&b-a>1.2&&!(rail==='deck'&&lev===3&&a>=workEnd-.009&&b<=workEnd+d.bay+.009)){line([a,y-d.h+.12,0],[b,y-.12,0],'#60757c',.026);line([b,y-d.h+.12,0],[a,y-.12,0],'#60757c',.026)}}
  for(let z=w;z<returnEnd-.02;z+=d.bay){let end=Math.min(z+d.bay,returnEnd);horizontal(outer,workEnd,z,end,y,'#a6b4b7');railSeg([outer,z],[outer,end],y);railSeg([workEnd,z],[workEnd,end],y);line([outer,.03,z],[outer,top+1,z],'#829398',d.post);line([workEnd,.03,z],[workEnd,top+1,z],'#829398',d.post)}
  railSeg([outer,returnEnd],[workEnd,returnEnd],y);railSeg([right,0],[right,w],y);railSeg([outer,0],[outer,w],y);
  horizontal(xa,xb,front,0,y,'#a7b5b9');railSeg([xa,front],[xb,front],y);railSeg([lev===2?right:left,front],[lev===2?right:left,0],y)
 }
 for(let st of stairs){let run=st.length/d.steps;for(let j=0;j<d.steps;j++){let x=st.startX+(st.endX-st.startX)*(j+.5)/d.steps,y=st.y+st.rise*(j+1)/d.steps;horizontal(x-run*.47,x+run*.47,st.z-d.tread*.5,st.z+d.tread*.5,y,'#b8c5c7');line([x+st.sign*run*.44,y+.006,st.z-d.tread*.49],[x+st.sign*run*.44,y+.006,st.z+d.tread*.49],'#dce1d9',.01)}
  for(let sg of [-1,1]){let zz=st.z+sg*(d.tread*.5+.018);line([st.startX,st.y-.09,zz],[st.endX,st.y+hyp(st),zz],'#62757c',.062);for(let ht of (rail==='none'?[]:midrail?[.5,1]:[1])){if(st.i===1&&sg<0&&rail==='missing'){for(let [a,b] of [[0,.10],[.90,1]])line([st.startX+(st.endX-st.startX)*a,st.y+st.rise*a+ht,zz],[st.startX+(st.endX-st.startX)*b,st.y+st.rise*b+ht,zz],'#819398',.042)}else line([st.startX,st.y+ht,zz],[st.endX,st.y+st.rise+ht,zz],'#819398',.042)}for(let t of (rail==='none'?[]:[0,.5,1]))if(!(st.i===1&&sg<0&&rail==='missing'&&t===.5)){let x=st.startX+(st.endX-st.startX)*t,y=st.y+st.rise*t;line([x,y,zz],[x,y+1,zz],'#819398',.044)}}
 }
 if(obstacles){let a=obstacleRect();horizontal(a.x0,a.x1,a.z0,a.z1,a.y+.24,'#aa8457');face([[a.x0,a.y,a.z0],[a.x1,a.y,a.z0],[a.x1,a.y+.24,a.z0],[a.x0,a.y+.24,a.z0]],'#765737')}
 horizontal(dropPoint.x-.36,dropPoint.x+.36,dropPoint.z-.22,dropPoint.z+.22,dropPoint.y+.002,'#d9b04c');list.forEach((item,i)=>item.sway=i>=swSwayBegin&&i<swPostEnd||i>=swDeckBegin);swCache=list
}
function hyp(st){return st.rise-.09}
function draw2(){
 if(render3||!ctx)return;if(!swCache)makeSoftwareWorld();let dpr=Math.min(devicePixelRatio,1.5);ctx.setTransform(dpr,0,0,dpr,0,0);let W=diagram.width/dpr,H=diagram.height/dpr;
 let bg=ctx.createLinearGradient(0,0,0,H);bg.addColorStop(0,lighting==='night'?'#142438':wet()?'#80939e':'#94b8d1');bg.addColorStop(.55,lighting==='night'?'#36465d':wet()?'#aebdc5':'#dce6e8');bg.addColorStop(1,'#a29a8a');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 let p=fall?fall.visual:player,yaw=fall?fall.yaw:lookYaw,pitch=fall&&!reduce?Math.max(-1.2,lookPitch-fall.rotation*.47):lookPitch,eye={x:p.x,y:fall?fall.bodyY+.64*(1-Math.min(1,fall.rotation/1.48))+.09:p.y+(crouchNow?1.08:1.60),z:p.z},f=H*.5/Math.tan(Math.PI*35/180),cx=W/2,cy=H/2,ux=Math.cos(yaw),uz=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
 function cam(v){let x=v[0]-eye.x,y=v[1]-eye.y,z=v[2]-eye.z,a=x*ux+z*uz;return [-x*uz+z*ux,y*cp-a*sp,a*cp+y*sp]}
 const near=.065,queue=[];
 function clip(vs){let out=[];for(let i=0;i<vs.length;i++){let a=vs[i],b=vs[(i+1)%vs.length],aa=a[2]>near,bb=b[2]>near;if(aa)out.push(a);if(aa!==bb){let t=(near-a[2])/(b[2]-a[2]);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,near])}}return out}
 for(let q of swCache){let v=q.v.map(p=>cam(q.sway&&wind==='strong'&&!reduce?[p[0]+p[1]*.005*Math.sin(simClock*1.7),p[1],p[2]+p[1]*.004*Math.sin(simClock*2.05)]:p)),isLine=v.length===2;if(isLine){if(v[0][2]<near&&v[1][2]<near)continue;if(v[0][2]<near||v[1][2]<near){let i=v[0][2]<near?0:1,j=1-i,t=(near-v[i][2])/(v[j][2]-v[i][2]);v[i]=[v[i][0]+(v[j][0]-v[i][0])*t,v[i][1]+(v[j][1]-v[i][1])*t,near]}}else {v=clip(v);if(v.length<3)continue}let depth=v.reduce((a,b)=>a+b[2],0)/v.length;if(depth>40)continue;queue.push({q,v,depth,isLine})}
 queue.sort((a,b)=>(b.q.ground?1:0)-(a.q.ground?1:0)||b.depth-a.depth);for(let {q,v,depth,isLine} of queue){ctx.beginPath();for(let i=0;i<v.length;i++){let s=v[i],x=cx+s[0]*f/s[2],y=cy-s[1]*f/s[2];i?ctx.lineTo(x,y):ctx.moveTo(x,y)}if(isLine){ctx.strokeStyle=q.c;ctx.lineWidth=clamp(q.width*f/Math.max(near,depth),.65,32);ctx.lineCap='round';ctx.stroke()}else{ctx.fillStyle=q.c;ctx.closePath();ctx.fill()}}
 // Visible first-person load stays low/close or shifts toward the selected hand.
 if(held&&!fall){let gp=grips[grip],spc=loads[load],xx=cx+gp.x*f*.9,yy=cy+(1.6-gp.y)*f*.90,ww=Math.min(W*.80,spc.width*f/.70),hh=Math.min(H*.58,spc.height*f/.70);ctx.fillStyle='#9b7750';ctx.fillRect(xx-ww/2,yy-hh/2,ww,hh);ctx.strokeStyle='#634a38';ctx.lineWidth=3;ctx.strokeRect(xx-ww/2,yy-hh/2,ww,hh);for(let sx of [-.32,.32]){ctx.fillStyle='#303a3c';ctx.fillRect(xx+ww*sx-2,yy-hh/2,5,hh)}}
 if(fall&&fall.hadLoad){let v=cam([fall.crate.x,fall.crate.y,fall.crate.z]);if(v[2]>near){let x=cx+v[0]*f/v[2],y=cy-v[1]*f/v[2],ww=clamp(.30*f/v[2],5,W*.5);ctx.save();ctx.translate(x,y);ctx.rotate(fall.crate.r);ctx.fillStyle='#9b7750';ctx.fillRect(-ww*.5,-ww*.35,ww,ww*.7);ctx.restore()}}
}
function onKey(e,on){let raw=e.key.toLowerCase(),map={arrowup:'w',arrowdown:'s',arrowleft:'tl',arrowright:'tr'},k=map[raw]||raw;if(!active||fall)return;if(raw===' '){if(on){halt()}e.preventDefault();return}if(!['w','s','a','d','q','e','tl','tr','shift','c','f'].includes(k))return;e.preventDefault();if(on)keys.add(k);else keys.delete(k)}
window.addEventListener('keydown',e=>onKey(e,true));window.addEventListener('keyup',e=>onKey(e,false));window.addEventListener('blur',halt);document.addEventListener('visibilitychange',()=>{if(document.hidden)halt()});
for(let b of document.querySelectorAll('#pad button')){let k=b.dataset.key;b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(k);b.classList.add('on')});for(let event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>{keys.delete(k);b.classList.remove('on')})}
function updateSway(){if(!swayGroup)return;let a=wind==='strong'&&!reduce?.005:0;swayGroup.rotation.set(a*Math.sin(simClock*2.05),0,a*.72*Math.sin(simClock*1.7+.6));swayGroup.updateMatrixWorld(true)}
function hookAtRay(ray){if(!render3||!active||fall||experimentReady||harness==='none')return false;let best=null;for(let r of railTargets){if(!r.group.visible)continue;let a=new T.Vector3(...r.a).applyMatrix4(r.group.matrixWorld),b=new T.Vector3(...r.b).applyMatrix4(r.group.matrixWorld),q=new T.Vector3(),p=new T.Vector3();let d=ray.distanceSqToSegment(a,b,p,q),dist=p.distanceTo(ray.origin);if(d<.011&&dist<2.1&&Math.abs(q.y-player.y)<1.8&&(!best||dist<best.dist)){best={q,dist}}}if(!best)return false;if(anchorPoint&&new T.Vector3(anchorPoint.x,anchorPoint.y,anchorPoint.z).distanceTo(best.q)<.20){anchorPoint=null;harness='loose'}else{anchorPoint={x:best.q.x,y:best.q.y,z:best.q.z,verified:false};harness='linked'}updateHUD();return true}
function updateHook(){if(!render3)return;if(!hookVisual){hookVisual=new T.Group();scene.add(hookVisual);let ring=new T.Mesh(new T.TorusGeometry(.055,.012,8,20),new T.MeshStandardMaterial({color:0xf0ba36,metalness:.6,roughness:.32}));ring.rotation.y=Math.PI/2;hookVisual.add(ring);let line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3()]),new T.LineBasicMaterial({color:0xe4ad34}));hookVisual.add(line)}let a=fall?.anchor||anchorPoint;hookVisual.visible=!!a&&harness==='linked';if(!hookVisual.visible)return;let p=fall?fall.visual:player,ring=hookVisual.children[0];ring.position.set(a.x,a.y,a.z);let line=hookVisual.children[1],v=line.geometry.attributes.position;v.setXYZ(0,a.x,a.y,a.z);v.setXYZ(1,p.x,p.y+(lessonMode==='belt'?.90:1.35),p.z);v.needsUpdate=true;line.frustumCulled=false;}
let lookDrag=null;const backdrop=$('view');
backdrop.addEventListener('pointerdown',e=>{if(!active||fall||vrMode!=='none'||e.target.tagName!=='CANVAS')return;lookDrag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};e.target.setPointerCapture?.(e.pointerId);e.preventDefault()});
backdrop.addEventListener('pointermove',e=>{if(!active||fall||!lookDrag||lookDrag.id!==e.pointerId)return;let dx=e.clientX-lookDrag.x,dy=e.clientY-lookDrag.y;if(Math.hypot(e.clientX-lookDrag.startX,e.clientY-lookDrag.startY)>5)lookDrag.moved=true;lookDrag.x=e.clientX;lookDrag.y=e.clientY;lookYaw+=dx*.0045;lookPitch=clamp(lookPitch-dy*.0042,-1.40,1.32)});
backdrop.addEventListener('pointerup',e=>{if(lookDrag&&!lookDrag.moved&&render3){let rc=renderer.domElement.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-rc.left)/rc.width*2-1,1-(e.clientY-rc.top)/rc.height*2),camera);hookAtRay(ray.ray)}lookDrag=null});for(let event of ['pointercancel','lostpointercapture'])backdrop.addEventListener(event,()=>{lookDrag=null});
$('menu').onclick=menu;$('back').onclick=goBack;$('interact').onclick=handleInteract;$('stop').onclick=()=>{if(fall)return;finish('運搬を中止・報告','危険に気づいて運搬を中止する判断は、実作業でも重要です。責任者へ状況を報告し、安全な方法を検討しましょう。')};
$('reset').onclick=()=>{if(!fall)start(load)};$('phone').onclick=phone;$('quest').onclick=quest;$('vrclose').onclick=exitVR;$('vrcenter').onclick=()=>{sensorZero=null;vrTravel=false};$('vrstop').onclick=halt;$('vrrun').onclick=()=>{vrRun=!vrRun;$('vrrun').textContent=vrRun?'走行中':'走行切替'};
// Immersive WebXR and phone stereoscopic mode. Both suppress artificial camera roll.
let vrMode='none',xrSession=null,rig=null,stereo=null,vrPanel=null,vrTexture=null,vrCanvas=null,vrCtx=null,vrTargets=[],vrReticle=null,vrTravel=false,vrNudge=0,vrNudgeDir=0,vrDwell=0,vrHover='',vrLatch='',sensor=null,sensorZero=null,vrInput=new Set(),lastTrigger=false,lastCancel=false,vrSupport=false,lastPanel='',vrTouch=false,screenAngle=0;
const vrActions=[
 ['action',0,0,'荷下ろし・終了'],['travel',1,0,'前進 / 停止'],['report',2,0,'中止・報告'],['run',3,0,'走行切替'],
 ['left',0,1,'左補正'],['right',1,1,'右補正'],['exit',2,1,'VR終了'],['crouch',3,1,'しゃがみ切替']
];
function makeVR(){
 rig=new T.Group();scene.add(rig);scene.remove(camera);rig.add(camera);stereo=new T.StereoCamera();stereo.aspect=.5;
 vrCanvas=document.createElement('canvas');vrCanvas.width=768;vrCanvas.height=384;vrCtx=vrCanvas.getContext('2d');vrTexture=new T.CanvasTexture(vrCanvas);vrTexture.colorSpace=T.SRGBColorSpace;
 vrPanel=new T.Mesh(new T.PlaneGeometry(1.34,.67),new T.MeshBasicMaterial({map:vrTexture,transparent:true,side:T.DoubleSide,depthTest:false}));vrPanel.position.set(0,1.10,-1.58);vrPanel.renderOrder=80;vrPanel.visible=false;rig.add(vrPanel);
 vrReticle=new T.Mesh(new T.RingGeometry(.007,.010,24),new T.MeshBasicMaterial({color:0xffe092,depthTest:false}));vrReticle.position.set(0,0,-1);vrReticle.renderOrder=100;vrReticle.visible=false;camera.add(vrReticle);
 vrVeil=new T.Mesh(new T.PlaneGeometry(1.8,1.8),new T.MeshBasicMaterial({color:0x12232d,transparent:true,opacity:0,depthTest:false}));vrVeil.position.set(0,0,-.10);vrVeil.renderOrder=200;vrVeil.visible=false;camera.add(vrVeil);renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local-floor');
 navigator.xr?.isSessionSupported('immersive-vr').then(s=>{vrSupport=s;$('quest').disabled=!s;$('quest').title=s?'Meta Quest等のWebXRヘッドセットで開始':'このブラウザでは没入型WebXRを使用できません'}).catch(()=>{});
 $('phone').disabled=false;
}
function vrUI(){
 let state=currentPoint(),value=Math.round(Math.abs(balance)*100),status=nearDrop()&&held?'荷受け場所':Math.abs(balance)>.67?'ふらつき注意':state.stair?'階段を昇降中':state.level?state.level+'層の作業床':'地上・自由移動';
 let token=[Math.floor(state.y*10),Math.ceil(remaining),experimentReady,value,held,vrMode,vrTravel,vrRun,vrCrouch,vrHover,Math.floor(vrDwell*5),status].join('|');if(token===lastPanel)return;lastPanel=token;
 let c=vrCtx;c.clearRect(0,0,768,384);c.fillStyle='rgba(12,37,48,.94)';c.fillRect(0,0,768,384);c.strokeStyle='#d3e5e8';c.lineWidth=4;c.strokeRect(2,2,764,380);c.fillStyle='#fbd284';c.font='bold 30px sans-serif';c.textAlign='left';c.fillText('高さ '+state.y.toFixed(2)+' / '+topHeight().toFixed(2)+' m',26,42);c.fillStyle='#f2f8fa';c.font='24px sans-serif';c.fillText(lessonMode==='timed'?'残り '+Math.ceil(remaining)+' 秒 '+status:status,26,78);c.fillStyle='#8fbdd0';c.font='19px sans-serif';c.fillText(done?'荷下ろし済み・空荷':held?loads[load].name+' '+weight+' kg':'空荷',26,110);c.fillText('左右バランス（模式）',455,42);
 const gx=455,gy=58,gw=270;for(let [start,end,col] of [[0,.17,'#bf5a4e'],[.17,.34,'#b38b47'],[.34,.66,'#508e76'],[.66,.83,'#b38b47'],[.83,1,'#bf5a4e']]){c.fillStyle=col;c.fillRect(gx+gw*start,gy,gw*(end-start),18)}c.fillStyle='white';c.fillRect(gx+gw*(.5+balance*.48)-3,gy-3,6,24);
 const labels={action:experimentReady?'落下実験開始':nearDrop()&&held?'荷下ろし':visited.has(levels)&&state.y<.01&&!held?'往復終了':'荷受け場所へ',travel:vrTravel?'停止':'前進',report:'中止・報告',left:'左補正',right:'右補正',exit:'VR終了',run:vrRun?'走行中':'走行切替',crouch:vrCrouch?'しゃがみ中':'しゃがむ'};
 for(let [id,col,row] of vrActions){let x=18+col*184,y=133+row*102,w=174,h=88,selected=vrHover===id;c.fillStyle=selected?'#a56d2b':'#275063';c.fillRect(x,y,w,h);c.strokeStyle=selected?'#ffe1a0':'#7294a6';c.lineWidth=3;c.strokeRect(x,y,w,h);c.fillStyle='#ffffff';c.font='bold 20px sans-serif';c.textAlign='center';c.fillText(labels[id],x+w/2,y+51);if(selected){c.fillStyle='#ffcb67';c.fillRect(x+2,y+h-8,(w-4)*Math.min(1,vrDwell/1.05),6)}}
 c.font='19px sans-serif';c.textAlign='center';c.fillStyle='#d6e9ee';c.fillText(vrMode==='quest'?'左スティック移動／右スティック旋回／トリガー操作':'見る方向に移動・ボタンを約1秒見つめると選択',384,366);vrTexture.needsUpdate=true
}
function panelHit(){
 let eye=new T.Vector3(),dir=new T.Vector3();camera.getWorldPosition(eye);camera.getWorldDirection(dir);
 if(vrMode==='quest'&&renderer.xr.isPresenting){let xrCam=renderer.xr.getCamera();xrCam.getWorldPosition(eye);xrCam.getWorldDirection(dir)}
 let ray=new T.Raycaster(eye,dir),hits=ray.intersectObject(vrPanel,false);if(!hits.length||!hits[0].uv)return '';let u=hits[0].uv.x*768,v=(1-hits[0].uv.y)*384;for(let [id,col,row] of vrActions){let x=18+col*184,y=133+row*102;if(u>=x&&u<=x+174&&v>=y&&v<=y+88)return id}return ''
}
function vrAction(id){
 if(!active||fall)return;
 if(id==='action'){handleInteract();return}
 if(id==='report'){vrTravel=false;finish('運搬を中止・報告','危険に気づいて仮想運搬を中止しました。現場では作業を停止し、責任者に報告して運搬方法を再検討します。');return}
 if(id==='exit'){exitVR();return}
 if(id==='travel'){vrTravel=canMove()&&!vrTravel;if(!vrTravel)velocity={x:0,z:0};return}
  if(id==='run'){vrRun=!vrRun;vrCrouch=false;return}if(id==='crouch'){vrCrouch=!vrCrouch;vrRun=false;return}
 if(id==='left'||id==='right'){vrNudge=.65;vrNudgeDir=id==='left'?-1:1}
}
function updateVRInput(dt){
 vrInput.clear();if(vrMode==='none'||fall)return;
 if(vrMode==='quest'&&xrSession){
  if(xrSession.visibilityState&&xrSession.visibilityState!=='visible')return;
  let trig=false,cancel=false,turn=0;
  for(let source of xrSession.inputSources||[]){let gp=source.gamepad;if(!gp)continue;let axes=gp.axes||[],off=axes.length>=4?2:0,xx=axes[off]||0,yy=axes[off+1]||0;
   if(source.handedness==='right'){if(gp.buttons?.[3]?.pressed)vrInput.add('shift');turn=xx;if(yy<-.55)vrInput.add('q');if(yy>.55)vrInput.add('e')}
   else {if(yy<-.28)vrInput.add('w');else if(yy>.28)vrInput.add('s');if(xx<-.30)vrInput.add('a');else if(xx>.30)vrInput.add('d')}
   trig=trig||!!gp.buttons?.[0]?.pressed;cancel=cancel||!!gp.buttons?.[1]?.pressed
  }
  if(Math.abs(turn)>.58&&!turnLatch){lookYaw+=Math.sign(turn)*Math.PI/6;turnLatch=true}else if(Math.abs(turn)<.25)turnLatch=false;
  if(trig&&!lastTrigger){if(vrHover)vrAction(vrHover);else if(experimentReady||nearDrop()&&held||visited.has(levels)&&player.y<.01&&!held)handleInteract();else {let c=renderer.xr.getCamera(),o=new T.Vector3(),d=new T.Vector3();c.getWorldPosition(o);c.getWorldDirection(d);if(!hookAtRay(new T.Ray(o,d)))vrTravel=!vrTravel}}
  if(cancel&&!lastCancel){vrTravel=false;keys.clear()};lastTrigger=trig;lastCancel=cancel;
 }
 if(vrMode==='phone')for(let gp of (navigator.getGamepads?.()||[])){if(!gp)continue;const x=gp.axes[0]||0,y=gp.axes[1]||0;if(y<-.3)vrInput.add('w');else if(y>.3)vrInput.add('s');if(x<-.3)vrInput.add('a');else if(x>.3)vrInput.add('d');if(gp.buttons?.[3]?.pressed||gp.buttons?.[10]?.pressed)vrInput.add('shift');let push=!!gp.buttons?.[0]?.pressed;if(push&&!lastTrigger){if(nearDrop()&&held)handleInteract();else vrTravel=!vrTravel}lastTrigger=push}
 if(vrTravel&&canMove()&&!vrInput.has('s'))vrInput.add('w');if(vrNudge>0){vrNudge=Math.max(0,vrNudge-dt);vrInput.add(vrNudgeDir<0?'q':'e')}
}
function gaze(dt){
 if(vrMode==='none'||!active||fall)return;let id=panelHit();if(id!==vrHover){vrHover=id;vrDwell=0;vrLatch=''}else if(id&&vrLatch!==id){vrDwell+=dt;if(vrDwell>=1.05){vrLatch=id;vrAction(id)}}vrUI()
}
function enterVRMode(mode){
 if(fall)return;vrMode=mode;vrRun=vrCrouch=false;vrTravel=false;vrNudge=0;vrHover=vrLatch='';vrDwell=0;lastTrigger=lastCancel=false;keys.clear();view='first';vrPanel.visible=true;vrReticle.visible=true;document.documentElement.classList.toggle('phoneVR',mode==='phone');$('mode').textContent=mode==='quest'?'Meta Quest VR':'スマホVR・左右分割';lastPanel='';resize();vrUI()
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
 vrMode='none';vrRun=vrCrouch=false;vrInput.clear();vrTravel=false;vrNudge=0;vrHover=vrLatch='';keys.clear();window.removeEventListener('deviceorientation',orientationEvent);document.documentElement.classList.remove('phoneVR');if(!render3)return;$('mode').textContent='一人称3D・自由歩行';rig.position.set(0,0,0);rig.quaternion.identity();camera.position.set(0,0,0);camera.quaternion.identity();camera.up.set(0,1,0);vrPanel.visible=false;vrReticle.visible=false;if(vrVeil)vrVeil.visible=false;renderer.setScissorTest(false);resize()
}
function exitVR(){
 let mode=vrMode;if(mode==='quest'&&xrSession){let s=xrSession;vrTravel=false;s.end().catch(()=>{xrSession=null;resetVR()});return}
 resetVR();if(mode==='phone'){try{screen.orientation?.unlock?.()}catch{}if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{})}
}
function drawVR(dt,p,ux,uz){
 $('visionShade').style.opacity='0';
 rig.position.set(p.x,p.y-(crouchNow?.40:0),p.z);rig.rotation.set(0,-lookYaw-Math.PI/2,0);avatar.visible=false;
 if(vrMode==='quest'){camera.position.set(0,0,0);camera.quaternion.identity();camera.up.set(0,1,0);renderer.render(scene,camera);gaze(dt);return}
 camera.position.set(0,1.60,0);if(sensor){let q=rawSensor();if(!sensorZero)sensorZero=q.clone().invert();camera.quaternion.copy(sensorZero).multiply(q)}else camera.quaternion.identity();
 camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);gaze(dt);if(vrMode==='phone')renderStereo()
}
function frame(t){let dt=clamp((t-last)/1000,0,.05);last=t;updateVRInput(dt);simulate(dt);if(render3)draw3(dt);else{$('visionShade').style.opacity=String(reduce?0:Math.min(.65,healthEffect().vision*.55));draw2();let alc=health.alcohol&&!reduce&&!fall;diagram.style.filter=alc?'blur('+(health.alcohol*.65)+'px)':'';let ghost=$('doubleVision');if(alc){if(ghost.width!==diagram.width||ghost.height!==diagram.height){ghost.width=diagram.width;ghost.height=diagram.height}let cx=ghost.getContext('2d');cx.clearRect(0,0,ghost.width,ghost.height);cx.drawImage(diagram,0,0);ghost.style.opacity=String(.12+.07*health.alcohol);ghost.style.transform='translate('+((5+health.alcohol*5)*Math.sin(simClock*1.3))+'px,'+(health.alcohol*3*Math.cos(simClock*1.7))+'px)'}else ghost.style.opacity='0';requestAnimationFrame(frame)}}
setup3();resize();window.addEventListener('resize',resize);start('empty');if(render3)renderer.setAnimationLoop(frame);else requestAnimationFrame(frame)
})();

