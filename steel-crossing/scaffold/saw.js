(()=>{
'use strict';
const $=id=>document.getElementById(id),T=window.THREE,world=$('world'),canvas=$('diagram'),ctx=canvas.getContext('2d'),clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const JOBS=[{name:'作業台 A',src:[-2.55,1.90],type:'stand'},{name:'作業台 B',src:[2.55,1.90],type:'stand'},{name:'敷材 A',src:[-2.40,3.12],type:'bearer'},{name:'敷材 B',src:[2.40,3.12],type:'bearer'},{name:'切断材料',src:[-2.55,.65],type:'stock'}];
const STATION={x:3.68,z:-1.62,y:.78,yaw:0};
const DIM={ply:{label:'合板',w:1.8,d:.90,h:.012},timber:{label:'角材',w:1.25,d:.045,h:.045}};
let state,render3=false,renderer,scene,camera,rig,items=[],targetMark,markerLabel,pickMark,guideFrame,guideSprite,previewFrame,measuring,saw,sawHead,sawLinkFront,sawLinkRear,blade,lowerGuard,upperGuard,arms,clamps,ink,kerf,parts=[],cutDust=[],camPos,camLook,placementPreview=null,planMap=null,frameTime=performance.now(),msg='',msgT=0,viewYaw=0,viewPitch=0,pointer=null,frameN=0;
function reset(){wipeKey='';pointer=null;vrGrip=null;state={guide:true,sawHeld:false,toolZ:0,frontZ:0,target:null,material:$('material').value,phase:'prepare',job:0,holding:false,objects:JOBS.map(j=>({x:j.src[0],z:j.src[1],y:0,yaw:0})),x:-2.45,z:2.8,done:[],fixed:false,marked:false,checked:false,progress:0,motor:false,spin:0,offset:0,errors:0,stops:0,reason:'',lastAdvance:0};msg='';msgT=0;viewYaw=viewPitch=0;placementPreview=null;keys.clear();$('result').hidden=true;for(let id of ['ppe','tool','support'])$(id).checked=false;if(render3){rebuildItems();camPos.set(state.x,1.60,state.z);camLook.set(state.x,1.15,state.z-2)}refresh()}
const notify=t=>{msg=t;msgT=3};
const job=()=>JOBS[Math.min(state.job,JOBS.length-1)],dim=()=>DIM[state.material];
function distance(a,b){return Math.hypot(state.x-a,state.z-b)}
const config=i=>i<2?{w:.80,d:1.12,h:.7375}:i<4?{w:.14,d:.94,h:.055}:dim();
const pose=i=>state.objects[i],top=i=>pose(i).y+config(i).h;
function localPoint(o,x,z){let dx=x-o.x,dz=z-o.z,c=Math.cos(o.yaw),q=Math.sin(o.yaw);return [dx*c-dz*q,dx*q+dz*c]}
function worldPoint(o,x,z){let c=Math.cos(o.yaw),q=Math.sin(o.yaw);return [o.x+x*c+z*q,o.z-x*q+z*c]}
function inFoot(i,x,z,pad=0,o=pose(i)){let [a,b]=localPoint(o,x,z),d=config(i);return Math.abs(a)<=d.w/2+pad&&Math.abs(b)<=d.d/2+pad}
function corners(i,o=pose(i)){let d=config(i);return [[-d.w/2,-d.d/2],[d.w/2,-d.d/2],[d.w/2,d.d/2],[-d.w/2,d.d/2]].map(v=>worldPoint(o,...v))}
function overlap(i,a,j,b,eps=.004){let ac=corners(i,a),bc=corners(j,b);for(let q of [a.yaw,a.yaw+Math.PI/2,b.yaw,b.yaw+Math.PI/2]){let c=Math.cos(q),s=Math.sin(q),A=ac.map(v=>v[0]*c-v[1]*s),B=bc.map(v=>v[0]*c-v[1]*s);if(Math.max(...A)<=Math.min(...B)+eps||Math.max(...B)<=Math.min(...A)+eps)return false}return true}
function near(i){let o=pose(i),[a,b]=localPoint(o,state.x,state.z),d=config(i);return Math.hypot(Math.max(0,Math.abs(a)-d.w/2),Math.max(0,Math.abs(b)-d.d/2))<=1.05}
function loadAbove(i){return state.objects.some((o,j)=>j!==i&&o.y>pose(i).y+.004&&Math.abs(o.y-top(i))<.009&&overlap(i,pose(i),j,o))}
function pickup(i){if(state.phase!=='prepare'||state.holding||i<0||i>=JOBS.length)return false;if(!near(i)){notify('資材の近くへ移動してください。');return false}if(loadAbove(i)){notify('上に載っている資材を先に下ろしてください。');return false}state.job=i;state.holding=true;state.done=state.done.filter(j=>j!==i);placementPreview=null;notify(JOBS[i].name+'を持ちました。置きたい面をクリック、Q・Rで回転できます。');refresh();return true}
function setHeldAngle(a){if(!state.holding||state.phase!=='prepare')return;let o=pose(state.job);o.yaw=Math.atan2(Math.sin(a),Math.cos(a));if(placementPreview)placementPreview.yaw=o.yaw;refresh()}
function rotateHeld(a){if(state.phase!=='prepare'||!state.holding){notify('回転させる資材を先に持ってください。');return}setHeldAngle(pose(state.job).yaw+a)}
function validPlace(i,o){if(distance(o.x,o.z)>2.15)return '置きたい場所へ近づいてください。';if(corners(i,o).some(([x,z])=>x< -4.4||x>4.4||z< -2.35||z>4.65))return '作業場の範囲内に配置してください。';if(corners(i,o).some(([x,z])=>Math.abs(x-STATION.x)<.59&&Math.abs(z-STATION.z)<.53)||Math.abs(o.x-STATION.x)<.47&&Math.abs(o.z-STATION.z)<.42)return '工具置き場を空けてください。';if(i<2&&o.y>.005)return '作業台は床面に配置します。';if(i<2&&inFoot(i,state.x,state.z,.12,o))return '自分の足元から少し離して置いてください。';for(let j=0;j<JOBS.length;j++){if(j===i)continue;let q=pose(j);if(o.y<top(j)-.004&&o.y+config(i).h>q.y+.004&&overlap(i,o,j,q))return '他の資材と重なっています。'}return ''}
function drop(i,o){if(!state.holding||state.job!==i||state.phase!=='prepare')return false;let why=validPlace(i,o);if(why){notify(why);refresh();return false}Object.assign(pose(i),o);state.holding=false;state.done.push(i);placementPreview=null;notify(JOBS[i].name+'を配置しました。再度クリックして変更できます。');refresh();return true}
function supportCandidates(i){return state.objects.map((o,j)=>({j,y:top(j)})).filter(a=>a.j!==i&&(i===4?a.j<4:i>=2&&i<4?a.j<2:false))}
function dropAt(x,z){let i=state.job,o={x,z,y:0,yaw:pose(i).yaw};for(let a of supportCandidates(i))if(a.y>o.y&&overlap(i,o,a.j,pose(a.j)))o.y=a.y;return o}
function frontPlace(){const a=vrMode==='none'?viewYaw:0;return dropAt(state.x+Math.sin(a)*.9,state.z-Math.cos(a)*.9)}
function nextCarryJob(){return state.phase==='prepare'&&!state.holding?nextGuideJob():undefined}
function nextGuideJob(){return state.holding?state.job:[0,1,2,3,4].find(i=>!state.done.includes(i))}
function guidePose(i){if(i===undefined)return null;if(i<2){let j=1-i;if(state.done.includes(j)){let q=pose(j),[x,z]=worldPoint(q,i===0?-1.10:1.10,0);return {x,z,y:0,yaw:q.yaw}}return {x:i===0?-.55:.55,z:.18,y:0,yaw:0}}
 if(i<4){let j=i-2;if(!state.done.includes(j))return null;let q=pose(j);return {x:q.x,z:q.z,y:top(j),yaw:q.yaw}}
 if(![2,3].every(j=>state.done.includes(j)))return null;let a=pose(2),b=pose(3),dx=b.x-a.x,dz=b.z-a.z;return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,y:Math.max(top(2),top(3)),yaw:Math.atan2(-dz,dx)}}
function guideInfo(){let i=nextGuideJob(),o=guidePose(i);return state.phase==='prepare'&&state.guide&&o?{i,o,D:config(i),label:JOBS[i].name+' 配置例'}:null}
function surfaceName(i,o){if(o.y<.01)return '床面';let q=supportCandidates(i).filter(a=>Math.abs(a.y-o.y)<.012&&overlap(i,o,a.j,pose(a.j)));return q.length?q.map(x=>JOBS[x.j].name).join('・')+' の上':'支持面'}
function guideAim(){let g=guideInfo();if(!g)return;let dx=g.o.x-state.x,dz=g.o.z-state.z;viewYaw=Math.atan2(dx,-dz);viewPitch=clamp(Math.atan2(g.o.y+.06-1.60,Math.hypot(dx,dz))-Math.atan2(-.55,2),-1.35,1.55);placementPreview=null;refresh()}
function guideDrop(){let g=guideInfo();if(!g||!state.holding)return;drop(g.i,{...g.o})}
function closest(){let a=state.objects.map((o,i)=>({i,d:distance(o.x,o.z)})).filter(q=>near(q.i)).sort((a,b)=>a.d-b.d);return a.length?a[0].i:-1}
function verifyLayout(){
 if(state.holding)return '持っている資材を置いてください。';
 const board=pose(4),d=dim();if(board.y<.60)return '切断材料が作業台・敷材の上にありません。';
 const active=[2,3].filter(i=>Math.abs(top(i)-board.y)<.014&&overlap(4,board,i,pose(i)));
 if(active.length!==2)return '切断材料が2つの敷材に支えられていません。';
 // Each individual bearer must be supported by one distinct worktable, not suspended.
 let supports=[];for(let i of active){let n=[0,1].find(j=>Math.abs(pose(i).y-top(j))<.014&&corners(i).every(([x,z])=>inFoot(j,x,z,.015)));if(n===undefined)return '敷材が作業台の上に安定して載っていません。';supports.push(n)}
 if(supports[0]===supports[1])return '材料の両側を別々の作業台で支持してください。';
 let left=false,right=false;for(let i of active){let [x]=localPoint(board,pose(i).x,pose(i).z);if(x<-.10)left=true;if(x>.10)right=true}
 if(!left||!right)return '切断線の両側に敷材が必要です。';for(let side of [-1,1]){let hits=0;for(let j=0;j<5;j++){let z=(j/4-.5)*d.d*.76,contact=false;for(let k=1;k<=18;k++){let [x,Z]=worldPoint(board,side*d.w*.47*k/18,z);if(active.some(i=>inFoot(i,x,Z,.003)))contact=true}if(contact)hits++}if(hits<3)return '材料の支持範囲が不足しています。敷材の向きや位置を見直してください。';}
 // The complete simulated kerf needs air below it. This is a simplified geometry check, not a structural evaluation.
 for(let z=-d.d/2;z<=d.d/2+.001;z+=Math.max(.01,d.d/30)){let [x,Z]=worldPoint(board,0,z);if([0,1,2,3].some(i=>top(i)<board.y+.014&&top(i)>board.y-.095&&inFoot(i,x,Z,.012)))return '切断経路の下に作業台または敷材が重なっています。配置を見直してください。';}
 return ''
}
function review(){if(state.phase!=='prepare')return;let why=verifyLayout();if(why){state.errors++;notify(why);refresh();return}state.phase='mark';centerView();notify('仮想配置確認合格。切断位置に合わせて墨付け・固定に進みます。');refresh()}
function backToLayout(){if(!['mark','fix','check'].includes(state.phase))return;state.phase='prepare';state.marked=false;state.fixed=false;state.checked=false;for(let id of ['ppe','tool','support'])$(id).checked=false;notify('資材の配置を変更できます。');refresh()}
function turn(yaw,pitch){viewYaw=Math.atan2(Math.sin(viewYaw+yaw),Math.cos(viewYaw+yaw));viewPitch=clamp(viewPitch+pitch,-1.35,1.55);refresh()}
function centerView(){viewYaw=viewPitch=0;refresh()}
function moveRelative(dx,dz){let a=vrMode==='none'?viewYaw:0;walk(dx*Math.cos(a)-dz*Math.sin(a),dx*Math.sin(a)+dz*Math.cos(a))}
function walk(dx,dz){if(state.phase!=='prepare')return;let x=clamp(state.x+dx,-3.55,3.55),z=clamp(state.z+dz,-1.95,4.1);let blocked=(a,b)=>[0,1].some(i=>!(state.holding&&state.job===i)&&!inFoot(i,state.x,state.z,.12)&&inFoot(i,a,b,.12));if(!blocked(x,z)){state.x=x;state.z=z}else if(!blocked(x,state.z)){state.x=x}else if(!blocked(state.x,z)){state.z=z}placementPreview=null;refresh()}
function allChecks(){return ['ppe','tool','support'].every(id=>$(id).checked)}
function act(){
 switch(state.phase){
 case 'prepare':if(state.holding)drop(state.job,vrMode==='none'?frontPlace():(placementPreview||frontPlace()));else{let i=closest();if(i>=0)pickup(i);else notify('持ちたい資材に近づいてクリックしてください。')}break;
 case 'mark':state.marked=true;state.phase='fix';notify('指定寸法の墨線を表示しました。');break;
 case 'fix':state.fixed=true;state.phase='check';notify('教材内で材料を固定しました。作業前点検を行ってください。');break;
 case 'check':if(verifyLayout()){state.phase='prepare';state.fixed=false;state.marked=false;state.checked=false;notify('配置を見直してください。');break}if(!allChecks()){notify('すべての確認項目を確認してください。');break}state.checked=true;state.phase='tool';centerView();notify('工具台にある丸のこを直接クリックして持ち上げてください。');break;
 case 'finish':if(state.spin>.04||state.motor){notify('回転が止まるまで待ってください。');break}result('切断作業完了','作業台・敷材・材料の設置、けがき、固定、点検、切断、回転停止を完了しました。');break;
 }refresh()
}
const startZ=()=>dim().d/2+.10,endZ=()=>-dim().d/2-.10,frontier=()=>state.frontZ;
function pickupSaw(){if(state.phase!=='tool')return false;state.sawHeld=true;state.phase='position';state.toolZ=state.frontZ=startZ();centerView();notify('丸のこを持ちました。黄色い開始位置をクリックしてください。');refresh();return true}
function seatSaw(x,z){if(state.phase!=='position'||!state.sawHeld)return false;if(Math.abs(x)>.12||Math.abs(z-startZ())>.15){notify('黄色い開始位置を指してください。');return false}state.offset=0;state.toolZ=state.frontZ=startZ();state.phase='cut';centerView();notify('仮想スイッチ ON。丸のこを直接つかんで墨線に沿ってドラッグ。');refresh();return true}
function toggleMotor(){if(state.phase!=='cut'||!state.sawHeld||!state.fixed||!state.checked||!allChecks()){notify('点検と材料の固定、工具の配置を先に行ってください。');return}if(state.motor){state.motor=false;state.target=null;notify('仮想スイッチ OFF。回転停止を待つ。')}else{if(state.spin>.04){notify('回転停止を待ってください。');return}if(Math.abs(state.offset)>.018||Math.abs(state.toolZ-frontier())>.025){notify('停止状態で丸のこを墨線の切断再開位置に戻してください。');return}state.motor=true;notify('仮想運転中。丸のこをドラッグしてください。')}refresh()}
function safeStop(reason){state.motor=false;state.target=null;state.errors++;state.stops++;notify(reason);refresh()}
function setTarget(x,z){if(state.phase==='cut')state.target=[clamp(x,-.30,.30),clamp(z,endZ(),startZ())]}
function releaseTool(){vrGrip=null;state.target=null;if(state.motor){state.motor=false;notify('工具を離したため仮想停止しました。');refresh()}}
function moveTool(dt){if(state.phase!=='cut'||!state.target)return;let [x,z]=state.target;if(state.motor){if(state.spin<.75)return;if(Math.abs(x)>.028){safeStop('墨線からのずれを検出。仮想停止しました。');return}if(z>state.toolZ+.035){safeStop('逆向きの操作を検出。仮想停止しました。');return}}else if(state.spin>.04)return;let dx=x-state.offset,dz=z-state.toolZ,k=Math.min(1,dt*.65/Math.max(.00001,Math.hypot(dx,dz)));state.offset+=dx*k;state.toolZ+=dz*k;if(state.motor){state.frontZ=Math.min(state.frontZ,state.toolZ);state.progress=clamp((dim().d/2-state.frontZ)/dim().d,0,1);if(Math.abs(dz)>.0001)state.lastAdvance=.18;if(state.toolZ<=endZ()+.0001){state.progress=1;state.toolZ=endZ();state.motor=false;state.target=null;state.phase='finish';notify('切断完了。回転が停止するまで工具を動かさない。')}}}
function result(title,body){state.motor=false;state.phase='result';state.reason=title;$('resultTitle').textContent=title;$('resultText').textContent=body;$('resultStats').textContent=dim().label+' ／ 切断率 '+Math.round(state.progress*100)+'% ／ 操作上の注意 '+state.errors+' 回';$('result').hidden=false;refresh()}
function tick(dt){msgT=Math.max(0,msgT-dt);state.lastAdvance=Math.max(0,state.lastAdvance-dt);state.spin=clamp(state.spin+(state.motor?3.5:-2.5)*dt,0,1);moveTool(dt)}
// Reference wipe: fixed isometric completed example, with the current task highlighted.
let wipeKey='',wipeTexture=null,wipePlane=null;
function wipeVisible(){return ['prepare','mark','fix','check'].includes(state.phase)}
function wipeStage(){let i=state.phase==='prepare'?nextGuideJob():undefined;return {i,caption:i===undefined?(state.phase==='prepare'?'配置確認へ':'完成例を確認'):(state.holding?'設置中：':'次：')+(i===4?dim().label:JOBS[i].name)}}
function drawSetupWipe(){
 let c=$('setupWipe'),g=c.getContext('2d'),stage=wipeStage(),show=wipeVisible();$('setupWipeBox').hidden=!show;
 if(wipePlane)wipePlane.visible=show&&vrMode!=='none';
 if(!show)return;
 let key=[state.material,state.phase,state.holding,stage.i,stage.caption,state.done.join(',')].join('|');if(key===wipeKey)return;wipeKey=key;
 c.width=400;c.height=244;let W=c.width,H=c.height;const P=(x,y,z)=>[200+x*124+z*64,176-y*114+z*44];
 const path=pts=>{g.beginPath();pts.forEach((v,i)=>{let [x,y]=P(...v);i?g.lineTo(x,y):g.moveTo(x,y)});g.closePath()};
 const poly=(pts,fill,stroke='#32444b',width=1.1)=>{path(pts);g.fillStyle=fill;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}};
 const line=(a,b,color='#354a52',w=2.6)=>{let A=P(...a),B=P(...b);g.beginPath();g.moveTo(...A);g.lineTo(...B);g.strokeStyle=color;g.lineWidth=w;g.lineCap='round';g.stroke()};
 const prism=(x,y,z,w,h,d,colors,active=false,alpha=1)=>{let l=x-w/2,r=x+w/2,n=z-d/2,f=z+d/2,t=y+h;
  g.save();g.globalAlpha=alpha;let edge=active?'#ffe16a':'#334b53',ew=active?3:1.1;
  poly([[l,y,f],[r,y,f],[r,t,f],[l,t,f]],colors[1],edge,ew);
  poly([[l,y,n],[l,y,f],[l,t,f],[l,t,n]],colors[2],edge,ew);
  poly([[l,t,n],[r,t,n],[r,t,f],[l,t,f]],colors[0],edge,ew);g.restore()
 };
 g.fillStyle='#183440';g.fillRect(0,0,W,H);g.fillStyle='#dbe9ea';g.font='bold 18px sans-serif';g.textAlign='left';g.fillText('作業台の設置完成例',12,23);
 poly([[-1.18,0,-.72],[1.18,0,-.72],[1.18,0,.72],[-1.18,0,.72]],'#41535b','#687c82');
 // The source model uses two separate stands with an open central path.
 for(let i=0;i<2;i++){let x=i===0?-.55:.55,on=stage.i===i,col=on?'#ffe16a':'#aebdc0',dark=on?'#bd9d3b':'#596f76';
  for(let a of [-1,1])for(let b of [-1,1]){let X=x+a*.31,Z=b*.44,Y=x+a*.35,Q=b*.49;line([Y,.035,Q],[X,.70,Z],dark,7);line([Y,.035,Q],[X,.70,Z],col,3);prism(Y,0,Q,.10,.035,.13,['#5a676b','#39474d','#26363c'],on)}
  for(let b of [-1,1]){line([x-.35,.18,b*.49],[x+.35,.62,b*.44],col,2.8);line([x+.35,.18,b*.49],[x-.35,.62,b*.44],col,2.8)}
  for(let a of [-1,1])line([x+a*.35,.22,-.49],[x+a*.35,.22,.49],col,2.6);
  prism(x,.6925,0,.80,.045,1.12,['#c1aa80','#8d6c4a','#a6895d'],on);
  let pt=P(x,.75,.59);g.font='bold 15px sans-serif';g.textAlign='center';g.fillStyle=on?'#ffe16a':'#e5f0f0';g.fillText(i===0?'A':'B',pt[0],pt[1]+14);
 }
 for(let i=2;i<4;i++){let x=i===2?-.55:.55;prism(x,.7375,0,.14,.055,.94,['#d1af78','#9b7143','#b28b56'],stage.i===i)}
 let D=dim(),opacity=stage.i!==undefined&&stage.i<4?.35:1;
 prism(0,.7925,0,D.w,D.h,D.d,['#ead3a0','#ac8653','#c7a578'],stage.i===4,opacity);
 // Indicate the cut centerline. For plywood it is transparent in the preceding support stages so bearers remain readable.
 if(stage.i===undefined||stage.i===4){g.save();g.setLineDash([4,3]);line([0,.7925+D.h+.003,-D.d/2],[0,.7925+D.h+.003,D.d/2],'#493c2c',2);g.restore()}
 g.fillStyle='#112a36';g.fillRect(0,211,W,33);g.fillStyle=stage.i===undefined?'#dbe9ea':'#ffe16a';g.font='bold 18px sans-serif';g.textAlign='left';g.fillText(stage.caption,12,233);g.textAlign='right';g.font='14px sans-serif';g.fillStyle='#c1d8dc';g.fillText('作業台 → 敷材 → '+dim().label,W-10,233);
 c.setAttribute('aria-label','作業台2台、敷材2本、'+dim().label+'の設置完成例。'+stage.caption);
 if(wipeTexture)wipeTexture.needsUpdate=true;
}
function refresh(){
 const p=state.phase,pre=p==='prepare';$('hud').dataset.phase=p;drawSetupWipe();$('phase').textContent=({prepare:state.holding?'資材の運搬・配置':'資材を取りに行く',mark:'寸法・墨付け',fix:'材料の固定',check:'作業前点検',tool:'丸のこを持つ',position:'切断開始位置へ',cut:'丸のこ切断',finish:'回転停止・確認',result:'振り返り'})[p];$('detail').textContent=pre?(state.holding?'持っている資材を任意の位置へ':'作業台・敷材・材料を自由配置'):dim().label+'　指定された墨線で切断';$('held').textContent=pre?(state.holding?'手持ち：'+job().name:'手持ち：なし'):state.sawHeld?'手持ち：丸のこ':'手持ち：なし';$('distance').textContent=pre?(state.holding?'資材の向き：'+Math.round(pose(state.job).yaw*180/Math.PI)+'°':'資材をクリックして選択'):'墨線からのずれ：'+Math.round(state.offset*1000)+' mm（模式）';
 $('progress').textContent=Math.round(state.progress*100)+'%';$('bar').style.width=state.progress*100+'%';$('motorStatus').textContent=state.motor?'仮想運転中':state.spin>.04?'回転減速中':'停止';$('score').textContent='確認注意：'+state.errors+' 回';$('viewAngle').textContent=render3?'視点 '+Math.round(viewYaw*180/Math.PI)+'° ／ '+Math.round(viewPitch*180/Math.PI)+'°':'簡易平面図／向き '+Math.round(viewYaw*180/Math.PI)+'°';$('move').hidden=!pre;$('checks').hidden=p!=='check';$('cutControls').hidden=p!=='cut';$('material').disabled=state.done.length>0||state.holding||!pre;$('rotate').hidden=!pre||!state.holding;if(state.holding){let a=(Math.round(pose(state.job).yaw*180/Math.PI)+360)%360;$('rotAngle').textContent=a+'°';$('heading').value=String(a)}$('review').hidden=!pre;$('layoutBack').hidden=!['mark','fix','check'].includes(p);$('action').hidden=['tool','position','cut','result'].includes(p);$('action').textContent=pre?(state.holding?'手前に配置（補助）':'近くの資材を持つ（補助）'):({mark:'指定寸法をけがく',fix:'材料を固定する',check:'確認して工具台へ',finish:'作業結果を確認'})[p]||'';$('action').disabled=p==='finish'&&state.spin>.04;$('motor').textContent=state.motor?'仮想スイッチ OFF':'仮想スイッチ ON';$('stop').disabled=p==='result';
 let g=guideInfo(),held=pre&&state.holding,preview=held?(placementPreview||frontPlace()):null,why=preview?validPlace(state.job,preview):'';
 $('guideToggle').hidden=!pre;$('guideToggle').textContent=state.guide?'配置ガイド ON':'配置ガイド OFF';$('guideAim').hidden=!g;$('guideDrop').hidden=!g||!held;$('guideDrop').disabled=!g||!held||!!validPlace(g.i,g.o);$('guideStatus').hidden=!pre&&!['tool','position'].includes(p);
 $('guideStatus').textContent=pre?(g?g.label+'：'+distance(g.o.x,g.o.z).toFixed(1)+' m ／ '+surfaceName(g.i,g.o):state.guide?(held?'先に下の支持材を配置するか、任意の場所に置いてください。':'配置確認へ'):'自由配置'):p==='tool'?'黄色枠の工具をクリック':p==='position'?'黄色枠・開始位置に置く':'';
 $('placeStatus').hidden=!held;$('placeStatus').textContent=held?(why?'× '+why:'○ 配置可能：'+surfaceName(state.job,preview)):'';
 $('placeStatus').style.color=why?'#ffada8':'#86ffd6';
 $('hint').textContent=msgT>0?msg:pre?(state.holding?'置きたい床・作業台をクリック。Q/Rで回転できます。':'黄色く光る資材を直接クリック。配置が終わったら「配置を確認」。'):({mark:'教材の指定寸法を確認して墨を付けます。',fix:'材料がずれないように仮想固定します。',check:'点検項目を確認してから工具台へ。',tool:'工具台の丸のこ本体をクリックして持ち上げる。',position:'黄色い開始位置をクリックして丸のこを置く。',cut:'丸のこをドラッグして墨線に沿って動かす。離すと停止。',finish:'停止を確認し、結果を表示します。',result:''})[p];
}
// Original seamless material maps. Distances below are in model metres.
const materialMaps={};
function textureSet(kind){
 if(materialMaps[kind])return materialMaps[kind];
 const size=['wood','ply','concrete'].includes(kind)?512:256,W=size,H=kind==='tread'?256:512,N=W*H;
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
   let f=zinc(u,v),scuff=noise(u,v,110,12,7)-.5;let tint=(f.tone-.5)*27+f.facet*3-f.edge*2+(coarse-.5)*13+(fine-.5)*8+grain*8+scuff*5;
   base=(kind==='tread'?174:188)+tint;r=base-2;g=base+2;b=base+4;h=128+(fine-.5)*18+grain*12+f.facet*2;q=170+f.tone*44+(coarse-.5)*20;
   if(kind==='tread'){
    // Staggered punched apertures, raised rolled rims and darker edge recesses.
    const py=32,px=32,row=Math.floor(y/py),dy=mod(y,py)-py/2,dx=mod(x+(row%2)*16,px)-px/2,rr=Math.hypot(dx,dy);
    const lip=Math.exp(-((rr-8.0)*(rr-8.0))/5.5),recess=Math.max(0,1-Math.abs(rr-5.8)/1.8);
    r+=lip*25-recess*30;g+=lip*25-recess*30;b+=lip*24-recess*30;h+=lip*84-recess*46;q+=lip*14;
    if(rr<5.4)alpha=0;
   }
  }else if(kind==='wood'||kind==='ply'||kind==='edge'){
   let bands=noise(u,v,6,87,10),fibres=noise(u,v,30,212,11),wavy=v*33+(noise(u,v,5,6,12)-.5)*2.6;
   // Localised growth-ring deformation around two knots, periodic at texture edges.
   let knot=0;for(let [a,b0] of [[.23,.34],[.78,.78]]){let dx=Math.min(Math.abs(u-a),1-Math.abs(u-a))*1.2,dy=Math.min(Math.abs(v-b0),1-Math.abs(v-b0))*4,rad=Math.hypot(dx,dy);
    knot+=Math.exp(-rad*rad*65)*(.52+.48*Math.cos(rad*100));wavy+=Math.exp(-rad*rad*12)*Math.sin(rad*20)*2.5}
   let ring=Math.pow(.5+.5*Math.sin(wavy*Math.PI*2),9),shade=(bands-.5)*27+(fibres-.5)*22+grain*9-ring*27-knot*73+(coarse-.5)*24;
   if(kind==='ply'){r=196+shade*.66;g=158+shade*.61;b=109+shade*.53;h=128+(fibres-.5)*27-ring*21; q=202+fine*28}
   else if(kind==='edge'){let band=Math.floor(v*5)%2, seam=Math.pow(.5+.5*Math.cos(v*10*Math.PI),18);r=180+shade*.35-band*29-seam*26;g=133+shade*.3-band*24-seam*24;b=84+shade*.25-band*19-seam*17;h=130-seam*34+(fine-.5)*21;q=215+fine*35}
   else{r=160+shade;g=128+shade*.8;b=86+shade*.63;h=128+(fibres-.5)*43-ring*38-knot*28+grain*13;q=218+fine*30}
  }else if(kind==='plastic'||kind==='rubber'||kind==='blade'){
   let abrasion=noise(u,v,120,6,22),pores=Math.pow(fine,5), scratch=Math.pow(abrasion,12);
   if(kind==='plastic'){let c=232+(coarse-.5)*11+(fine-.5)*23+grain*11-scratch*25;r=c;g=c;b=c;h=128+(fine-.5)*46+grain*14;q=150+fine*48+scratch*32}
   else if(kind==='rubber'){let c=215+(fine-.5)*28+grain*15-pores*42;r=c;g=c;b=c;h=128+(fine-.5)*61+grain*16-pores*45;q=226+fine*26}
   else{let c=211+(noise(u,v,7,155,21)-.5)*34+grain*12-scratch*35;r=c;g=c+2;b=c+3;h=128+(fine-.5)*11-scratch*25;q=98+mid*33+scratch*42}
  }else if(kind==='roadplate'){
   let scratch=noise(u,v,9,185,13),scuff=noise(u,v,7,29,14),oxide=Math.max(0,(coarse*.67+mid*.33-.60)*3.3),worn=Math.max(0,(scuff-.67)*65),groove=Math.pow(scratch,7)*43;
   base=111+(coarse-.5)*26+(mid-.5)*24+(fine-.5)*17+grain*18+worn-groove;
   r=base+oxide*44;g=base-oxide*8;b=base-2-oxide*29;h=128+(fine-.5)*45+grain*20-groove*.8+oxide*17;q=190+oxide*50+(mid-.5)*35;
  }else if(kind==='soil'){
   let pebble=Math.max(0,(fine-.67)*3.4),fine2=noise(u,v,165,165,17),wetpatch=(coarse-.5)*26+(mid-.5)*19;
   r=158+wetpatch+pebble*37+grain*19;g=143+wetpatch+pebble*34+grain*19;b=114+wetpatch+pebble*29+grain*19;h=117+(fine2-.5)*42+pebble*80+grain*20;q=230+fine*23;
  }else if(kind==='fence'){
   let streak=noise(u,v,75,8,18),smudge=noise(u,v,6,17,19);
   base=185+(coarse-.5)*17+(streak-.5)*16+(smudge-.5)*15+grain*6;r=base;g=base+3;b=base+1;h=128+(fine-.5)*11+grain*7;q=190+mid*31;
  }else{
   let pore=Math.pow(1-fine,10)*170,agg=noise(u,v,143,143,20),stain=(coarse-.5)*22+(mid-.5)*13;
   base=176+stain+(agg-.5)*24+grain*18-pore;r=base+3;g=base+2;b=base-4;h=128+(agg-.5)*52+grain*21-pore*.65;q=216+fine*35;
  }
  col.data[k]=sat(r);col.data[k+1]=sat(g);col.data[k+2]=sat(b);col.data[k+3]=alpha;
  height.data[k]=height.data[k+1]=height.data[k+2]=sat(h);height.data[k+3]=255;
  rough.data[k]=rough.data[k+1]=rough.data[k+2]=sat(q);rough.data[k+3]=255;
 }
 cc.putImageData(col,0,0);hc.putImageData(height,0,0);rc.putImageData(rough,0,0);
 const tex=(a,color)=>{let t=new T.CanvasTexture(a);if(color)t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||4);return t};
 const scales={galv:[.29,.52],tread:[.64,.32],wood:[1.2,.24],ply:[1.45,.80],edge:[.9,.012],plastic:[.22,.22],rubber:[.12,.12],blade:[.19,.19],roadplate:[1.35,1.35],soil:[1.6,1.6],concrete:[1.15,1.15],fence:[.8,1.5]};
 const bumps={galv:.002,tread:.009,wood:.003,ply:.0015,edge:.001,plastic:.00065,rubber:.00095,blade:.00035,roadplate:.014,soil:.026,concrete:.0035,fence:.002};
 return materialMaps[kind]={map:tex(colorCanvas,true),bump:tex(heightCanvas,false),rough:tex(roughCanvas,false),scale:scales[kind],bumpScale:bumps[kind]};
}
function textured(color,rough,metal,kind){let m=mat(color,rough,metal),t=textureSet(kind);m.map=t.map;m.bumpMap=t.bump;m.roughnessMap=t.rough;m.bumpScale=t.bumpScale;m.userData.tile=t.scale;m.userData.kind=kind;return m}
function metricUV(g,m,w,h,d){if(!m.userData?.tile)return g;let uv=g.attributes.uv,n=g.attributes.normal,[a,b]=m.userData.tile;
 for(let i=0;i<uv.count;i++){let nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),U=nx>.9?d:w,V=ny>.9?d:h,u=uv.getX(i),v=uv.getY(i);
 if(m.userData.kind==='wood'&&V>U*1.4)uv.setXY(i,v*V/a,u*U/b);else uv.setXY(i,u*U/a,v*V/b)}
 return g}
let mats={};
function mat(c,rough=.8,metal=0,map=null){return new T.MeshStandardMaterial({color:c,roughness:rough,metalness:metal,map})}
function box(gr,w,h,d,x,y,z,m){let o=new T.Mesh(metricUV(new T.BoxGeometry(w,h,d),m,w,h,d),m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;gr.add(o);return o}
function rod(gr,a,b,r,m,s=12){let A=new T.Vector3(...a),B=new T.Vector3(...b),D=B.clone().sub(A),o=new T.Mesh(new T.CylinderGeometry(r,r,D.length(),s),m);o.position.copy(A).add(B).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),D.normalize());o.castShadow=true;gr.add(o);return o}
function cylX(gr,r,length,x,y,z,m,s=32){let o=new T.Mesh(new T.CylinderGeometry(r,r,length,s),m);o.rotation.z=Math.PI/2;o.position.set(x,y,z);o.castShadow=true;gr.add(o);return o}
function group(parent){let g=new T.Group();parent.add(g);return g}
function stand(g){box(g,.78,.045,1.12,0,.715,0,mats.wood);for(let s of [-1,1])for(let t of [-1,1]){rod(g,[s*.31,.70,t*.44],[s*.35,.035,t*.49],.028,mats.steel);box(g,.10,.035,.13,s*.35,.018,t*.49,mats.rubber)}for(let t of [-1,1]){rod(g,[-.35,.18,t*.49],[.35,.62,t*.44],.018,mats.steel);rod(g,[.35,.18,t*.49],[-.35,.62,t*.44],.018,mats.steel)}for(let s of [-1,1])rod(g,[s*.35,.22,-.49],[s*.35,.22,.49],.021,mats.steel)}
function bearer(g){box(g,.14,.055,.94,0,.0275,0,mats.wood)}
function plywood(g,w,h,d){if(h>=.025){box(g,w,h,d,0,h/2,0,mats.wood);return}let geo=new T.BoxGeometry(w,h,d);metricUV(geo,mats.ply,w,h,d);let uv=geo.attributes.uv,normal=geo.attributes.normal;for(let i=0;i<uv.count;i++)if(Math.abs(normal.getY(i))<.9)uv.setXY(i,uv.getX(i),uv.getY(i)*(.8/.012));let o=new T.Mesh(geo,[mats.layer,mats.layer,mats.ply,mats.ply,mats.layer,mats.layer]);o.position.y=h/2;o.castShadow=o.receiveShadow=true;g.add(o)}
function stock(g){let d=dim();plywood(g,d.w,d.h,d.d)}
// Inverted hulls follow the actual geometry, rather than highlighting its placement footprint.
let carryOutlineMat,carryOutlineSets=[];
function attachCarryOutline(root){
 if(!carryOutlineMat)carryOutlineMat=new T.MeshBasicMaterial({color:0xffe52d,side:T.BackSide,toneMapped:false,depthWrite:false});
 const meshes=[];root.traverse(o=>{if(o.isMesh)meshes.push(o)});
 return meshes.map(o=>{o.geometry.computeBoundingBox();const size=o.geometry.boundingBox.getSize(new T.Vector3());
  const rim=new T.Mesh(o.geometry,carryOutlineMat);rim.name='carry target outline';rim.visible=false;rim.raycast=()=>{};rim.castShadow=rim.receiveShadow=false;
  rim.userData.size=size;rim.scale.set(1+.024/Math.max(.008,size.x),1+.024/Math.max(.008,size.y),1+.024/Math.max(.008,size.z));rim.renderOrder=2;o.add(rim);return rim});
}
function updateCarryOutline(){
 const active=nextCarryJob(),pulse=.5+.5*Math.sin(performance.now()*.003);
 if(carryOutlineMat)carryOutlineMat.color.setRGB(1,.70+.23*pulse,.018+.035*pulse);
 carryOutlineSets.forEach((set,i)=>set.forEach(rim=>{rim.visible=i===active;if(rim.visible){let d=.020+.009*pulse,v=rim.userData.size;rim.scale.set(1+d/Math.max(.008,v.x),1+d/Math.max(.008,v.y),1+d/Math.max(.008,v.z))}}));
}
function rebuildItems(){for(let o of items)scene.remove(o);items=[];carryOutlineSets=[];for(let j of JOBS){let g=group(scene);if(j.type==='stand')stand(g);else if(j.type==='bearer')bearer(g);else stock(g);items.push(g);carryOutlineSets.push(attachCarryOutline(g))}
 for(let g of parts)scene.remove(g);parts=[];let d=dim();for(let s of [-1,1]){let g=group(scene);plywood(g,d.w/2-.002,d.h,d.d);g.position.x=s*d.w/4;g.visible=false;parts.push(g)}
}
// HS631D is a dimensional and component reference, not a manufacturer CAD model.
const PARTS={
 base:['ベース（アルミ製）','材料に当てる平板。工具の姿勢と切断位置を確認する基準面。'],
 motor:['モーターハウジング','回転を生み出すモーターを収めた外装。通風口も再現。'],
 upper:['固定カバー','ノコ刃の上側を覆う固定された保護部。'],
 lower:['安全カバー','ノコ刃の下側を覆う可動式の保護部。'],
 blade:['ノコ刃（チップソー）','木材を切断する円形の刃。教材の直径は165 mm。'],
 grip:['ハンドル','丸のこを保持して操作する握り部。'],
 trigger:['スイッチの引金','モーターの運転操作部。教材では仮想スイッチを使用。'],
 lock:['ロックオフボタン','意図しないスイッチ操作を防ぐための部品。'],
 battery:['バッテリ','充電式工具の電源。教材モデルは18 Vタイプを参考にしている。'],
 depth:['切込み深さ調整部','刃の出量を調整する機構。教材内では自動調整。'],
 bevel:['角度調整部','ベースに対する刃の傾きを調整する機構。教材では固定角度。'],
 sight:['トップガイド','切断位置を墨線に合わせるための目印。'],
 shaft:['シャフトロック','ノコ刃の軸を固定する機構。'],
 led:['表示パネル・ライト','工具の状態表示や切断位置の照明を行う部品。']
};
function markPart(o,id){o.userData.part=id;return o}
function roundedRect(w,h,r){let x=-w/2,y=-h/2,q=new T.Shape();q.moveTo(x+r,y);q.lineTo(x+w-r,y);q.quadraticCurveTo(x+w,y,x+w,y+r);q.lineTo(x+w,y+h-r);q.quadraticCurveTo(x+w,y+h,x+w-r,y+h);q.lineTo(x+r,y+h);q.quadraticCurveTo(x,y+h,x,y+h-r);q.lineTo(x,y+r);q.quadraticCurveTo(x,y,x+r,y);return q}
function extrude(gr,shape,depth,x,y,z,m,id,bevel=.0015,side=false){let geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,steps:1,curveSegments:18});geo.translate(0,0,-depth/2);let o=markPart(new T.Mesh(geo,m),id);if(side)o.rotation.y=-Math.PI/2;o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;gr.add(o);return o}
function bevelBox(gr,w,h,d,x,y,z,m,id,r=.004){return extrude(gr,roundedRect(w,h,Math.min(r,w*.23,h*.23)),Math.max(.001,d-.002),x,y,z,m,id,.001,false)}
function arcShape(r,inner,a,b){let q=new T.Shape(),n=48;q.moveTo(Math.cos(a)*r,Math.sin(a)*r);for(let i=1;i<=n;i++){let t=a+(b-a)*i/n;q.lineTo(Math.cos(t)*r,Math.sin(t)*r)}if(inner){for(let i=n;i>=0;i--){let t=a+(b-a)*i/n;q.lineTo(Math.cos(t)*inner,Math.sin(t)*inner)}}else q.lineTo(0,0);q.closePath();return q}
function makeSaw(){
 saw=group(scene);saw.name='165mm cordless circular saw';sawHead=group(saw);let base=textured(0xe5eaeb,.51,.68,'blade'),body=textured(0x087c95,.65,0,'plastic'),black=mats.rubber,trim=mat(0x0f5365,.55,0),metal=mat(0xcdd5d7,.36,.75),dark=mat(0x1b2428,.75),orange=mat(0xf1a133,.56),white=mat(0xd5e1e4,.45,.37);
 const P=(o,id)=>markPart(o,id),B=(gr,w,h,d,x,y,z,m,id)=>P(box(gr,w,h,d,x,y,z,m),id),C=(gr,r,l,x,y,z,m,id,n=32)=>P(cylX(gr,r,l,x,y,z,m,n),id),R=(gr,a,b,r,m,id)=>P(rod(gr,a,b,r,m,16),id);
 // Base: broad stamped aluminium shoe, true blade slot, upturned perimeter and front sight.
 bevelBox(saw,.137,.006,.280,-.084,.003,0,base,'base',.003);
 bevelBox(saw,.028,.006,.280,.024,.003,0,base,'base',.002);
 for(let z of [-.121,.121])bevelBox(saw,.055,.006,.038,-.001,.003,z,base,'base',.002);
 for(let x of [-.150,.038])B(saw,.004,.008,.277,x,.009,0,metal,'base');
 for(let z of [-.139,.139])B(saw,.185,.008,.005,-.057,.009,z,metal,'base');
 B(saw,.026,.008,.023,.002,.012,-.129,orange,'sight');B(saw,.002,.002,.024,0,.017,-.131,dark,'sight');B(saw,.002,.002,.024,.010,.017,-.131,dark,'sight');
 // Front bevel bracket and rear depth bracket (pivoting geometry follows the saw head only).
 for(let z of [-.104,.106]){B(saw,.040,.008,.034,-.090,.014,z,base,'bevel');R(saw,[-.10,.016,z],[-.090,.050,z],.009,metal,'bevel');C(saw,.011,.018,-.087,.047,z,black,z<0?'bevel':'depth')}
 let bracket=arcShape(.045,.031,0,Math.PI*.57);extrude(saw,bracket,.006,-.053,.015,-.112,metal,'bevel',.001,true);
 for(let j=0;j<8;j++){let t=j*.18;let o=B(saw,.002,.005,.002,-.048,.015+.041*Math.sin(t),-.112+.041*Math.cos(t),dark,'bevel');o.rotation.x=-t;}
 R(saw,[-.06,.039,-.092],[-.025,.041,-.092],.006,black,'bevel');
 // Visible hinges joining the adjustable head and shoe. Their length/rotation follows the head.
 sawLinkFront=B(saw,.017,1,.018,-.09,.07,-.102,base,'bevel');
 sawLinkRear=B(saw,.019,1,.022,-.103,.07,.103,base,'depth');
 C(saw,.011,.021,-.099,.026,.103,metal,'depth');C(saw,.010,.024,-.090,.026,-.102,metal,'bevel');
 
 // Blade plane at local x=0; 45 individual tooth tips and hub.
 blade=group(sawHead);blade.name='blade rotor';C(blade,.0795,.002,0,0,0,mats.blade,'blade',72);
 C(blade,.068,.0006,.0014,0,0,white,'blade',72);C(blade,.021,.008,.006,0,0,metal,'blade');C(blade,.010,.012,.012,0,0,dark,'blade',6);
 for(let i=0;i<45;i++){let t=i*Math.PI*2/45,o=B(blade,.0032,.0036,.004,0,Math.cos(t)*.081,Math.sin(t)*.081,metal,'blade');o.rotation.x=t+.17}
 for(let i=0;i<5;i++){let t=i*Math.PI*2/5+.25,o=B(blade,.0008,.020,.0016,.002,Math.cos(t)*.059,Math.sin(t)*.059,dark,'blade');o.rotation.x=t-.17}
 // Cast upper guard and retracting lower guard; side plates are actual curved extrusions, not cylinders.
 upperGuard=group(sawHead);upperGuard.name='fixed upper guard';
 extrude(upperGuard,arcShape(.094,0,0,Math.PI),.022,.004,0,0,base,'upper',.001,true);
 extrude(upperGuard,arcShape(.091,.084,0,Math.PI),.004,.017,0,0,metal,'upper',.0007,true);
 extrude(upperGuard,arcShape(.080,.065,.24,Math.PI-.20),.002,.0175,0,0,white,'upper',.0005,true);
 B(upperGuard,.003,.004,.075,.019,.031,.002,trim,'upper');for(let z of [-.071,.071])C(upperGuard,.004,.004,.02,.035,z,dark,'upper',8);
 // At rest this opaque crescent shields the blade perimeter, including the tooth tips.
 lowerGuard=group(sawHead);lowerGuard.name='retracting safety guard';
 extrude(lowerGuard,arcShape(.088,.041,Math.PI,2*Math.PI),.010,.007,0,0,dark,'lower',.001,true);
 extrude(lowerGuard,arcShape(.089,.079,Math.PI,2*Math.PI),.016,.003,0,0,black,'lower',.0008,true);
 R(lowerGuard,[.015,.001,.076],[.026,.014,.102],.005,black,'lower');bevelBox(lowerGuard,.022,.010,.024,.030,.017,.108,black,'lower',.004);
 // Motor body on opposite side of the blade; sculpted housing, vent cap and fasteners.
 C(sawHead,.057,.111,-.066,.035,0,body,'motor',48);C(sawHead,.051,.014,-.129,.035,0,trim,'motor',48);
 C(sawHead,.047,.005,-.138,.035,0,body,'motor',48);C(sawHead,.018,.004,-.142,.035,0,trim,'motor');
 for(let i=-3;i<=3;i++){let y=.035+i*.010,w=2*Math.sqrt(Math.max(0,.042**2-(i*.010)**2))-.008;B(sawHead,.002,.005,w,-.142,y,0,dark,'motor')}
 for(let y of [.000,.072])for(let z of [-.026,.026])C(sawHead,.003,.003,-.142,y,z,metal,'motor',8);
 bevelBox(sawHead,.112,.079,.108,-.074,.047,.053,body,'motor',.018);
 bevelBox(sawHead,.034,.024,.050,-.045,.088,-.028,body,'motor',.007);
 for(let i=0;i<4;i++)B(sawHead,.0015,.006,.028,-.132,.042+i*.008,.050,trim,'motor');
 C(sawHead,.009,.010,-.047,.072,-.062,black,'shaft');
 // D-shaped molded ergonomic handle. Continuous sculpted outline, real grip opening and trigger.
 let handle=new T.Shape();handle.moveTo(-.066,.064);handle.quadraticCurveTo(-.086,.116,-.047,.146);handle.quadraticCurveTo(-.011,.177,.050,.162);handle.quadraticCurveTo(.108,.147,.121,.100);handle.lineTo(.122,.063);handle.lineTo(.078,.054);handle.quadraticCurveTo(.055,.075,.015,.075);handle.lineTo(-.066,.064);
 let hole=new T.Path();hole.moveTo(-.038,.082);hole.quadraticCurveTo(-.056,.115,-.028,.128);hole.quadraticCurveTo(.014,.144,.051,.127);hole.quadraticCurveTo(.071,.117,.079,.089);hole.lineTo(-.038,.082);handle.holes.push(hole);
 extrude(sawHead,handle,.037,-.085,0,0,black,'grip',.005,true);
 bevelBox(sawHead,.048,.049,.057,-.085,.079,.088,body,'grip',.009);
 bevelBox(sawHead,.040,.034,.037,-.085,.080,-.053,body,'grip',.006);
 for(let i=0;i<5;i++){let o=B(sawHead,.039,.003,.006,-.085,.149+.006*Math.sin(i*.5),-.013+i*.012,trim,'grip');o.rotation.x=.16}
 bevelBox(sawHead,.029,.014,.029,-.085,.109,-.038,dark,'trigger',.004);C(sawHead,.007,.008,-.108,.132,-.043,trim,'lock');
 // The detachable rear 18 V pack, guide rails, release tabs and panel.
 bevelBox(sawHead,.111,.047,.093,-.085,.048,.096,black,'battery',.008);
 bevelBox(sawHead,.106,.018,.090,-.085,.077,.096,body,'battery',.005);
 for(let i=0;i<4;i++)B(sawHead,.004,.022,.058,-.142,.045,.067+i*.013,trim,'battery');
 bevelBox(sawHead,.039,.009,.025,-.085,.078,.137,white,'battery',.004);B(sawHead,.069,.002,.027,-.085,.032,.142,dark,'battery');
 bevelBox(sawHead,.044,.006,.022,-.096,.092,.071,dark,'led',.004);for(let i=0;i<3;i++)B(sawHead,.006,.002,.007,-.109+i*.010,.096,.071,mat(0x79bd78,.55),'led');
 B(sawHead,.022,.011,.008,-.018,.013,-.099,white,'led');
 arms=group(scene);for(let k of [-1,1]){rod(arms,[k*.13,-.10,.34],[k*.10,.02,.10],.045,mats.sleeve);let hand=new T.Mesh(new T.SphereGeometry(.045,12,8),mats.skin);hand.scale.set(1,.7,1.1);hand.position.set(k*.10,.02,.10);arms.add(hand)}
}
function sceneReflections(){
 // Small generated panorama: sky, cloud streaks and muted reflected horizon.
 try{if(!renderer.compile)return;const c=document.createElement('canvas');c.width=256;c.height=128;const q=c.getContext('2d'),g=q.createLinearGradient(0,0,0,128);
 g.addColorStop(0,'#688eaf');g.addColorStop(.3,'#a5c6df');g.addColorStop(.48,'#e9e9df');g.addColorStop(.53,'#a2a398');g.addColorStop(.75,'#6d6c65');g.addColorStop(1,'#4e4c47');q.fillStyle=g;q.fillRect(0,0,256,128);
 for(let i=0;i<7;i++){q.fillStyle='rgba(243,247,249,.17)';q.beginPath();q.ellipse(17+i*39,34+(i%3)*6,22,5,0,0,Math.PI*2);q.fill()}
 let tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;tx.mapping=T.EquirectangularReflectionMapping;let pm=new T.PMREMGenerator(renderer);let out=pm.fromEquirectangular(tx);scene.environment=out.texture;pm.dispose();tx.dispose();
 }catch(e){console.warn('Reflection environment unavailable',e)}
}

function makeGuides(){
 function frame(color){let g=new T.Group(),m=new T.MeshBasicMaterial({color,depthTest:false,transparent:true,opacity:.94});for(let x of [-.5,.5])box(g,.016,.009,1,x,0,0,m);for(let z of [-.5,.5])box(g,1,.009,.016,0,0,z,m);g.traverse(o=>{o.renderOrder=60;o.castShadow=o.receiveShadow=false});scene.add(g);return g}
 guideFrame=frame(0xffd55a);previewFrame=frame(0x45f1bb);
 let cv=document.createElement('canvas');cv.width=512;cv.height=128;let tx=new T.CanvasTexture(cv);tx.colorSpace=T.SRGBColorSpace;guideSprite=new T.Sprite(new T.SpriteMaterial({map:tx,depthTest:false,transparent:true}));guideSprite.scale.set(.83,.2075,1);guideSprite.renderOrder=65;guideSprite.userData={cv,tx,text:''};scene.add(guideSprite);
}
function showGuideFrame(o,w,d,label){guideFrame.visible=guideSprite.visible=true;guideFrame.position.set(o.x,o.y+.021,o.z);guideFrame.rotation.y=o.yaw;guideFrame.scale.set(Math.max(w,.17)+.08,1,Math.max(d,.16)+.08);guideSprite.position.set(o.x,o.y+.36,o.z);let a=guideSprite.userData;if(a.text!==label){a.text=label;let c=a.cv.getContext('2d');c.clearRect(0,0,512,128);c.fillStyle='#1a333e';c.fillRect(6,5,500,89);c.strokeStyle='#ffd55a';c.lineWidth=5;c.strokeRect(6,5,500,89);c.fillStyle='#ffda66';c.textAlign='center';c.font='bold 36px sans-serif';c.fillText(label,256,62);c.beginPath();c.moveTo(236,94);c.lineTo(276,94);c.lineTo(256,124);c.closePath();c.fill();a.tx.needsUpdate=true}}
function make3(){if(!T)return false;try{
 renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;world.prepend(renderer.domElement);scene=new T.Scene();scene.background=new T.Color(0xc3d7e1);scene.fog=new T.Fog(0xc3d7e1,17,35);camera=new T.PerspectiveCamera(67,1,.025,55);camera.position.set(-2.45,1.60,2.8);camPos=camera.position.clone();camLook=new T.Vector3(-2.45,1.15,.8);scene.add(new T.HemisphereLight(0xeaf5ff,0x696a60,2.0));let sun=new T.DirectionalLight(0xffedcf,2.2);sun.position.set(-4,7,4);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:.3,far:20});sun.shadow.bias=-.0003;scene.add(sun);
 mats={floor:textured(0xffffff,.95,0,'concrete'),wood:textured(0xffffff,.94,0,'wood'),ply:textured(0xffffff,.93,0,'ply'),layer:textured(0xffffff,.90,0,'edge'),steel:textured(0xffffff,.72,.50,'galv'),blade:textured(0xffffff,.49,.85,'blade'),guard:textured(0xe2e7e9,.62,.43,'galv'),green:textured(0x276c54,.88,0,'plastic'),rubber:textured(0x333a3c,.98,0,'rubber'),dark:mat(0x1c2426,.9),sleeve:mat(0x365f74),skin:mat(0xc59976),mark:mat(0x222c2a,.95),yellow:new T.MeshBasicMaterial({color:0xf1c84e,transparent:true,opacity:.65,depthWrite:false})};
 box(scene,18,.14,16,0,-.075,3,mats.floor);let wall=textured(0xb4bbb5,.94,0,'fence'),frame=textured(0x65777d,.72,.36,'galv');box(scene,12,3,.16,0,1.5,-2.8,wall);for(let x=-5.7;x<6;x+=.45)box(scene,.036,3,.07,x,1.5,-2.69,frame);for(let z of [-2.5,3.5])for(let x of [-4.6,4.6])box(scene,.12,2.4,.12,x,1.2,z,frame);for(let x of [-4.6,4.6])box(scene,.08,2.3,6,x,1.15,.5,wall);
 // Storage pallets and realistic environment details.
 for(let xy of [[-2.55,1.9],[2.55,1.9],[-2.4,3.12],[2.4,3.12],[-2.55,.65]]){for(let z of [-.31,.31])box(scene,.92,.065,.08,xy[0],.033,xy[1]+z,mats.wood)}
 targetMark=box(scene,.92,.009,1.15,0,.015,0,mats.yellow);pickMark=box(scene,.94,.009,1.0,0,.012,0,mats.yellow.clone());pickMark.material.color.set(0x83bfc9);
 ink=box(scene,.004,.001,.90,0,.81,0,mats.mark);kerf=box(scene,.004,.001,.001,0,.811,0,mats.dark);
 clamps=group(scene);for(let s of [-1,1]){let x=s*.42;rod(clamps,[x,.75,.14],[x,1.00,.14],.012,mats.steel);rod(clamps,[x,1.0,.14],[x,1.0,0],.014,mats.steel);box(clamps,.08,.035,.07,x,.82,0,mats.rubber);box(clamps,.10,.04,.04,x,1.025,.09,mats.green)}
 measuring=group(scene);let tape=mat(0xe8b93f,.65),pencil=mat(0xc77b37,.85);
 box(measuring,.88,.002,.024,-.45,.004,.31,tape);for(let i=0;i<=44;i++){let x=-.89+i*.02;box(measuring,.0012,.001,i%5===0?.018:.009,x,.006,.31,mats.dark)}
 box(measuring,.065,.042,.064,-.92,.022,.31,mats.dark);rod(measuring,[-.04,.006,.24],[-.04,.006,.36],.004,pencil,8);measuring.visible=false;
 box(scene,.87,.08,.69,STATION.x,STATION.y-.04,STATION.z,mats.wood);for(let dx of [-.36,.36])for(let dz of [-.27,.27])box(scene,.055,.70,.055,STATION.x+dx,.35,STATION.z+dz,mats.steel);makeSaw();sceneReflections();makeGuides();for(let i=0;i<28;i++){let o=box(scene,.006,.006,.006,0,0,0,mat(0xd4bb88));o.visible=false;cutDust.push(o)}
 canvas.hidden=true;return true
 }catch(e){console.warn('3D unavailable; diagram mode',e);renderer?.domElement?.remove();canvas.hidden=false;return false}}
function resize(){let w=world.clientWidth,h=world.clientHeight;canvas.width=Math.round(w*Math.min(devicePixelRatio,1.5));canvas.height=Math.round(h*Math.min(devicePixelRatio,1.5));if(render3){renderer.setSize(w,h,false);if(vrMode==='none')renderer.setViewport(0,0,w,h);camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix()}}
function updateScene(dt){
 let p=state.phase,pre=p==='prepare',d=dim(),board=pose(4),stockTop=board.y+d.h;
 const at=(o,x,y,z,yaw=0)=>{let [X,Z]=worldPoint(board,x,z);o.position.set(X,y,Z);o.rotation.y=board.yaw+yaw};
 items.forEach((g,i)=>{let o=pose(i),held=pre&&state.job===i&&state.holding;g.visible=!(i===4&&state.progress===1&&['finish','result'].includes(state.phase));if(held){let a=vrMode==='none'?viewYaw:0;g.position.set(state.x+Math.sin(a)*.68,i<2?.15:.85,state.z-Math.cos(a)*.68);g.rotation.set(i===4?.04:0,o.yaw,0)}else{g.position.set(o.x,o.y,o.z);g.rotation.set(0,o.yaw,0)}});
 updateCarryOutline();
 guideFrame.visible=guideSprite.visible=previewFrame.visible=false;let g=guideInfo();if(g)showGuideFrame(g.o,g.D.w,g.D.d,g.label);else if(p==='tool')showGuideFrame(STATION,.42,.40,'丸のこを持つ');else if(p==='position'){let [x,z]=worldPoint(board,0,startZ());showGuideFrame({x,z,y:stockTop,yaw:board.yaw},.23,.23,'ここに丸のこを置く')}targetMark.visible=pre&&state.holding;pickMark.visible=false;if(targetMark.visible){let o=placementPreview||frontPlace(),D=config(state.job);targetMark.position.set(o.x,o.y+.008,o.z);targetMark.rotation.y=o.yaw;targetMark.scale.set(D.w/.92,1,D.d/1.15);targetMark.material.color.set(validPlace(state.job,o)?0xd85543:0x65d3ab);targetMark.material.opacity=.24;previewFrame.visible=true;previewFrame.position.set(o.x,o.y+.027,o.z);previewFrame.rotation.y=o.yaw;previewFrame.scale.set(D.w+.025,1,D.d+.025);previewFrame.children.forEach(v=>v.material.color.set(validPlace(state.job,o)?0xff514d:0x44f2b4))}
 for(let [i,g] of parts.entries()){g.visible=state.progress===1&&['finish','result'].includes(state.phase);at(g,(i===0?-1:1)*(d.w/4+.007),board.y,0)}
 ink.visible=state.marked&&state.progress<1;at(ink,0,stockTop+.001,0);ink.scale.z=d.d/.90;
 let zz=state.toolZ,cut=clamp(d.d/2-frontier(),0,d.d);kerf.visible=state.sawHeld&&state.marked&&cut>.001&&state.progress<1;at(kerf,0,stockTop+.002,d.d/2-cut/2);kerf.scale.z=Math.max(.001,cut)/.001;
 clamps.visible=state.fixed;at(clamps,0,board.y-.795+d.h-.012,0);measuring.visible=p==='mark';at(measuring,0,stockTop,0);measuring.scale.set(d.w/1.8,1,Math.max(.04,d.d/.90));
 saw.visible=true;if(!state.sawHeld){saw.position.set(STATION.x,STATION.y,STATION.z);saw.rotation.y=0}else if(p==='position'){at(saw,-.29,stockTop+.26,startZ()+.31);pickMark.visible=true;at(pickMark,0,stockTop+.005,startZ());pickMark.scale.set(.22/.94,1,.20);pickMark.material.color.set(0xeec653)}else{at(saw,state.offset,stockTop,zz)}let centerY=(!state.sawHeld||p==='position')?.090:.0825-d.h-.005;sawHead.position.y=centerY;for(let [link,x,z,offset] of [[sawLinkFront,-.090,-.102,.027],[sawLinkRear,-.103,.103,.046]]){let a=new T.Vector3(x,.026,z),b=new T.Vector3(x+.018,centerY+offset,z*.73),v=b.clone().sub(a);link.position.copy(a).add(b).multiplyScalar(.5);link.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize());link.scale.y=v.length()}blade.rotation.x+=state.spin*dt*78;
 let contact=p==='cut'&&zz<d.d/2+.035&&zz>-d.d/2-.035;lowerGuard.rotation.x=contact?2.35:0;
 arms.visible=pre&&state.holding||p==='position'||p==='cut';if(pre){let a=vrMode==='none'?viewYaw:0;arms.position.set(state.x+Math.sin(a)*.48,.83,state.z-Math.cos(a)*.48);arms.rotation.y=-a}else{at(arms,p==='position'?-.43:state.offset-.14,stockTop+(p==='position'?.40:.14),p==='position'?startZ()+.37:zz+.06)}
 for(let [i,o] of cutDust.entries()){let v=((performance.now()/180+i*.227)%1),a=i*2.399;o.visible=contact&&state.lastAdvance>0;at(o,Math.cos(a)*v*.21,stockTop+.01+v*.10-v*v*.07,zz+Math.sin(a)*v*.28);o.rotation.set(i,v*6,i*.8)}
 let pos,look;if(pre){pos=new T.Vector3(state.x,1.60,state.z);look=new T.Vector3(state.x,1.05,state.z-2)}else if(p==='tool'){pos=new T.Vector3(STATION.x-.12,1.60,STATION.z+.92);look=new T.Vector3(STATION.x,STATION.y+.1,STATION.z)}else{let [X,Z]=worldPoint(board,-.48,d.d/2+.82),[lx,lz]=worldPoint(board,0,0);pos=new T.Vector3(X,stockTop+.82,Z);look=new T.Vector3(lx,stockTop+.04,lz)}if(vrMode!=='none'){renderVR(dt,pos,look);return}
 const k=1-Math.exp(-dt*10);camPos.lerp(pos,k);camera.position.copy(camPos);
 // Full yaw (360 degrees), pitch to near vertical; view remains available during every phase.
 const delta=look.clone().sub(pos),baseYaw=Math.atan2(delta.x,-delta.z),basePitch=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));let yaw=baseYaw+viewYaw,pitch=clamp(basePitch+viewPitch,-1.48,1.48);
 camLook.copy(camPos).add(new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)));camera.lookAt(camLook);renderer.render(scene,camera)
}
function draw2(){let W=canvas.width,H=canvas.height,pre=state.phase==='prepare',s=Math.min(W/10.2,H/8.2),cx=W/2,cy=H*.40;
 if(['position','cut','finish'].includes(state.phase)){s=Math.min(W/3.8,H/2.7);cx=W/2-pose(4).x*s;cy=H*.45-pose(4).z*s}else if(state.phase==='tool'){s=Math.min(W/3.5,H/2.6);cx=W/2-STATION.x*s;cy=H*.45-STATION.z*s}planMap={cx,cy,s};const X=x=>cx+x*s,Z=z=>cy+z*s;
 ctx.fillStyle='#adb6af';ctx.fillRect(0,0,W,H);ctx.strokeStyle='#96a29c';ctx.lineWidth=1;for(let i=-5;i<=5;i++){ctx.beginPath();ctx.moveTo(X(i),0);ctx.lineTo(X(i),H);ctx.stroke();ctx.beginPath();ctx.moveTo(0,Z(i));ctx.lineTo(W,Z(i));ctx.stroke()}
 function rect(o,w,d,c){ctx.save();ctx.translate(X(o.x),Z(o.z));ctx.rotate(-o.yaw);ctx.fillStyle=c;ctx.fillRect(-w*s/2,-d*s/2,w*s,d*s);ctx.restore()}
 function label(t,x,z,c='#233944'){ctx.fillStyle=c;ctx.textAlign='center';ctx.font='bold '+Math.max(11,Math.min(15,s*.15))+'px sans-serif';ctx.fillText(t,X(x),Z(z))}
 let d=dim(),board=pose(4);let order=state.objects.map((o,i)=>({o,i})).sort((a,b)=>a.o.y-b.o.y);
 for(let {o,i} of order){let hold=pre&&state.holding&&state.job===i,D=config(i);if(hold)o={...o,x:state.x+Math.sin(viewYaw)*.68,z:state.z-Math.cos(viewYaw)*.68};rect(o,D.w,D.d,i<2?'#8c9a90':i<4?'#9b6637':'#d4ae76');if(i<2)rect(o,D.w*.88,D.d*.91,'#c5b594');if(pre)label(JOBS[i].name,o.x,o.z+.17,hold?'#fff5c9':'#233944')}
 rect(STATION,.87,.69,'#ad9068');if(!state.sawHeld){rect(STATION,.32,.34,'#687b80');rect({...STATION,x:STATION.x-.07},.18,.23,'#296c55');label('丸のこ',STATION.x,STATION.z+.32);if(state.phase==='tool')outline(STATION,.40,.38,'#ffe066','丸のこを持つ')}
 function outline(o,w,d,c,t){ctx.save();ctx.translate(X(o.x),Z(o.z));ctx.rotate(-o.yaw);ctx.strokeStyle=c;ctx.lineWidth=3;ctx.setLineDash([8,5]);ctx.strokeRect(-Math.max(w*s/2,7),-Math.max(d*s/2,7),Math.max(w*s,14),Math.max(d*s,14));ctx.restore();if(t){ctx.fillStyle='#203c47';let L=Math.max(94,t.length*13);ctx.fillRect(X(o.x)-L/2,Z(o.z)-Math.max(d*s/2,7)-22,L,20);label(t,o.x,o.z-(Math.max(d*s/2,7)+7)/s,c)}}
 const active=nextCarryJob();if(active!==undefined){let o=pose(active),D=config(active),pulse=.5+.5*Math.sin(performance.now()*.003);
 ctx.save();ctx.translate(X(o.x),Z(o.z));ctx.rotate(-o.yaw);ctx.setLineDash([]);ctx.strokeStyle='#ffed35';ctx.shadowColor='#ffe000';ctx.shadowBlur=9+8*pulse;ctx.lineWidth=3.5+pulse;ctx.strokeRect(-D.w*s/2-2,-D.d*s/2-2,D.w*s+4,D.d*s+4);ctx.restore()}
 let guide=guideInfo();if(guide)outline(guide.o,guide.D.w+.08,guide.D.d+.08,'#ffe066',guide.label);
 if(pre&&state.holding){let o=placementPreview||frontPlace(),D=config(state.job);outline(o,D.w,D.d,validPlace(state.job,o)?'#ff5b54':'#58ffd1','');ctx.globalAlpha=.30;rect(o,D.w,D.d,validPlace(state.job,o)?'#dc5849':'#4ad2a2');ctx.globalAlpha=1}
 if(pre){ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(X(state.x),Z(state.z),7,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#f9d675';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(X(state.x),Z(state.z));ctx.lineTo(X(state.x+Math.sin(viewYaw)*.34),Z(state.z-Math.cos(viewYaw)*.34));ctx.stroke();label('自分',state.x,state.z+.25,'#fff')}
 else{const sub=(x,z)=>{let [X,Z]=worldPoint(board,x,z);return {x:X,z:Z,yaw:board.yaw}};if(state.marked)rect(sub(0,0),.009,d.d,'#333');if(state.fixed)for(let x of [-.42,.42])rect(sub(x,0),.09,.07,'#345e52');if(state.phase==='position'){outline(sub(0,startZ()),.25,.25,'#ffe066','丸のこ開始位置');rect(sub(0,startZ()),.22,.20,'#eec653');rect(sub(-.36,startZ()+.31),.30,.31,'#296c55')}if(['cut','finish','result'].includes(state.phase)&&state.sawHeld){let z=state.toolZ,cut=clamp(d.d/2-frontier(),0,d.d);if(cut>.001)rect(sub(0,d.d/2-cut/2),.018,cut,'#352b25');rect(sub(state.offset-.07,z),.30,.31,'#687b80');rect(sub(state.offset-.09,z),.18,.22,'#296c55')}}
}
const steps={left:[-.24,0],right:[.24,0],forward:[0,-.24],back:[0,.24]},keys=new Set();function command(id){
 if(steps[id]){if(state.phase==='prepare')moveRelative(...steps[id]);return}
 if(id==='guideToggle'){state.guide=!state.guide;refresh()}else if(id==='guideAim')guideAim();else if(id==='guideDrop')guideDrop();else if(id==='action')act();else if(id==='rotL')rotateHeld(-Math.PI/12);else if(id==='rotR')rotateHeld(Math.PI/12);else if(id==='review')review();else if(id==='layoutBack')backToLayout();else if(id==='motor')toggleMotor();else if(id==='release')releaseTool();else if(['ppe','tool','support'].includes(id)&&state.phase==='check'){$(id).checked=!$(id).checked;refresh()}else if(id==='report')report();else if(id==='again')reset();else if(id==='next'){ $('material').value=state.material==='ply'?'timber':'ply';reset()}else if(id==='center'){sensorZero=null;vrKey=''}else if(id==='exit')exitVR();
}
function report(){if(state.phase!=='result'){state.motor=false;result('作業中止・報告','危険または作業条件の不適合を確認した場合は、作業を中止して指導員・責任者に報告します。')}}
for(let b of document.querySelectorAll('[data-dir]'))b.onclick=()=>command(b.dataset.dir);const lookSteps={left:[-.22,0],right:[.22,0],up:[0,.18],down:[0,-.18]};for(let b of document.querySelectorAll('[data-look]'))b.onclick=()=>{if(b.dataset.look==='center')centerView();else turn(...lookSteps[b.dataset.look])};
for(let k of ['action','motor','again','next','center','exit','rotL','rotR','review','layoutBack','guideToggle','guideAim','guideDrop'])$(k).onclick=()=>command(k);
$('reset').onclick=()=>{if(vrMode!=='none')exitVR();reset()};$('material').onchange=reset;$('heading').oninput=()=>setHeldAngle(Number($('heading').value)*Math.PI/180);$('stop').onclick=report;for(let k of ['ppe','tool','support'])$(k).onchange=refresh;
window.addEventListener('keydown',e=>{if(vrMode!=='none'||['SELECT','INPUT'].includes(e.target?.tagName))return;let k=e.key.toLowerCase(),v={arrowleft:'left',arrowright:'right',arrowup:'up',arrowdown:'down'}[k];if(v){e.preventDefault();turn(...lookSteps[v]);return}if(k==='v'){e.preventDefault();centerView();return}if(state.phase==='prepare'&&(k==='q'||k==='r')){e.preventDefault();rotateHeld((k==='q'?-1:1)*Math.PI/12);return}let d={w:'forward',s:'back',a:'left',d:'right'}[k];if(d){e.preventDefault();command(d)}else if(k==='e'){e.preventDefault();if(!e.repeat)act()}else if(k===' '&&state.phase==='cut'){e.preventDefault();if(!e.repeat)toggleMotor()}});
window.addEventListener('keyup',e=>{if(e.key.toLowerCase()==='w')keys.delete('w')});window.addEventListener('blur',()=>{keys.clear();releaseTool()});
function rayFor(e){let b=renderer.domElement.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2),camera);return ray.ray}
function planPoint(e){let b=canvas.getBoundingClientRect(),m=planMap;if(!m)return null;return [( (e.clientX-b.left)/b.width*canvas.width-m.cx)/m.s,((e.clientY-b.top)/b.height*canvas.height-m.cy)/m.s]}
function rayPick(ray){let hits=new T.Raycaster(ray.origin,ray.direction).intersectObjects(items,true);for(let h of hits){let o=h.object;while(o&&!items.includes(o))o=o.parent;let i=items.indexOf(o);if(i>=0)return i}return -1}
function rayPlacement(ray){let i=state.job,o=pose(i),options=[{y:0,j:-1},...supportCandidates(i)],best=null;for(let a of options){let p=new T.Vector3();if(!ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-a.y),p))continue;let q={x:p.x,z:p.z,y:a.y,yaw:o.yaw},dist=p.distanceTo(ray.origin);if(a.j>=0&&!overlap(i,q,a.j,pose(a.j)))continue;if(!best||dist<best.dist)best={q,dist}}return best?.q||null}
function sawHit(ray){scene.updateMatrixWorld(true);return new T.Raycaster(ray.origin,ray.direction).intersectObject(saw,true).length>0}
function toolPoint(ray){let p=new T.Vector3();return ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-top(4)),p)?localPoint(pose(4),p.x,p.z):null}
function worldPick(ray){if(state.phase==='tool'){if(sawHit(ray))pickupSaw();return}if(state.phase==='position'){let q=toolPoint(ray);if(q)seatSaw(...q);return}if(state.phase!=='prepare')return;if(state.holding){let o=rayPlacement(ray);if(o)drop(state.job,o);else notify('床や作業面を指してください。')}else{let i=rayPick(ray);if(i>=0)pickup(i)}}
function clickPlan(e){let p=planPoint(e);if(!p)return;if(state.phase==='tool'){if(Math.abs(p[0]-STATION.x)<.25&&Math.abs(p[1]-STATION.z)<.24)pickupSaw();return}if(state.phase==='position'){seatSaw(...localPoint(pose(4),...p));return}if(state.phase!=='prepare')return;if(state.holding)drop(state.job,dropAt(...p));else{let a=state.objects.map((o,i)=>({i,y:top(i)})).filter(q=>inFoot(q.i,...p)).sort((a,b)=>b.y-a.y);if(a.length)pickup(a[0].i)}}
const itemDetails=i=>i<2?[JOBS[i].name,'材料を支える作業台。直接選択して運搬・配置できます。']:i<4?[JOBS[i].name,'切断材料の下に敷く支持材。切断線の両側に配置する教材です。']:[dim().label,'切断する材料。支持・固定と墨線を確認します。'];
const generalSaw=['充電式丸のこ（165 mm）','工具本体を選択して持ち上げ、墨線に沿って操作します。'];
function visibleMesh(o){while(o){if(o.visible===false)return false;o=o.parent}return true}
function hitHover(ray){if(!ray)return null;
 if(state.phase==='prepare'&&state.holding){let o=rayPlacement(ray);if(!o)return null;let why=validPlace(state.job,o);return [why?'配置不可':'配置可能',why||surfaceName(state.job,o)+'：クリックして置く'];}
 scene.updateMatrixWorld(true);let roots=[saw,...items,clamps,ink,guideFrame],hits=new T.Raycaster(ray.origin,ray.direction).intersectObjects(roots,true);for(let h of hits){if(!visibleMesh(h.object))continue;let o=h.object,part=null;while(o&&!roots.includes(o)){part=part||o.userData.part;o=o.parent;}if(o===saw){let v=part&&PARTS[part]?PARTS[part]:generalSaw;return state.phase==='tool'?[v[0],v[1]+' クリックして工具を持つ。']:v;}if(o===guideFrame)return ['黄色い配置ガイド','推奨位置を示す枠です。自由配置もできます。'];if(o===ink)return ['墨線','切断位置を示す線。'];if(o===clamps)return ['固定具','切断材料の移動を抑えるための教材上の固定具。'];let i=items.indexOf(o);if(i>=0)return itemDetails(i)}
 if(state.phase==='position'){let p=toolPoint(ray);if(p&&Math.abs(p[0])<.12&&Math.abs(p[1]-startZ())<.15)return ['切断開始位置','黄色い枠をクリックして丸のこを置く。']}
 return null;
}
function planHover(p){if(!p)return null;if(state.phase==='prepare'&&state.holding){let o=dropAt(...p),why=validPlace(state.job,o);return [why?'配置不可':'配置可能',why||surfaceName(state.job,o)+'：クリックして置く']}
 if(!state.sawHeld&&Math.abs(p[0]-STATION.x)<.19&&Math.abs(p[1]-STATION.z)<.19)return generalSaw;
 let q=localPoint(pose(4),...p);if(state.sawHeld&&Math.abs(q[0]-(state.offset-.07))<.15&&Math.abs(q[1]-state.toolZ)<.16)return generalSaw;
 if(state.phase==='position'&&Math.abs(q[0])<.12&&Math.abs(q[1]-startZ())<.15)return ['切断開始位置','黄色い枠をクリックして丸のこを置く。'];
 let g=guideInfo();if(g){let v=localPoint(g.o,...p);if(Math.abs(v[0])<g.D.w/2+.04&&Math.abs(v[1])<g.D.d/2+.04)return ['黄色い配置ガイド',g.label+'：任意で利用できます。']}
 let a=state.objects.map((o,i)=>({i,y:top(i)})).filter(o=>inFoot(o.i,...p)).sort((a,b)=>b.y-a.y);return a.length?itemDetails(a[0].i):null;
}
let hoverTimer=0,vrInfo=null;
function hideHover(){let t=$('hoverTip');t.hidden=true;clearTimeout(hoverTimer)}
function showHover(e){if(vrMode!=='none'||e.target.tagName!=='CANVAS'){hideHover();return}let info=render3?hitHover(rayFor(e)):planHover(planPoint(e)),tip=$('hoverTip');if(!info){hideHover();return}let [title,detail]=info;$('hoverTitle').textContent=title;$('hoverText').textContent=detail;tip.hidden=false;let w=tip.offsetWidth||230,h=tip.offsetHeight||80,ww=document.documentElement.clientWidth||1100,hh=document.documentElement.clientHeight||740;tip.style.left=clamp(e.clientX+16,5,ww-w-6)+'px';tip.style.top=clamp(e.clientY+16,5,hh-h-6)+'px';if(e.pointerType==='touch'){clearTimeout(hoverTimer);hoverTimer=setTimeout(hideHover,2200)}}
function eventToolPoint(e){let p=render3?toolPoint(rayFor(e)):planPoint(e);return render3||!p?p:localPoint(pose(4),...p)}
function eventSawHit(e){if(render3)return sawHit(rayFor(e));let p=eventToolPoint(e);return p&&Math.abs(p[0]-(state.offset-.07))<.19&&Math.abs(p[1]-state.toolZ)<.19}
world.addEventListener('pointerdown',e=>{if(vrMode!=='none'||e.target.tagName!=='CANVAS')return;e.preventDefault();if(e.pointerType==='touch')showHover(e);else hideHover();let p=state.phase==='cut'&&eventSawHit(e)?eventToolPoint(e):null;if(state.phase==='prepare'&&state.holding){if(render3)placementPreview=rayPlacement(rayFor(e));else{let q=planPoint(e);if(q)placementPreview=dropAt(...q)}}pointer={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,id:e.pointerId,grip:p?[state.offset-p[0],state.toolZ-p[1]]:null};e.target.setPointerCapture?.(e.pointerId)});
world.addEventListener('pointermove',e=>{if(vrMode!=='none')return;if(pointer?.id===e.pointerId){hideHover();if(pointer.grip){let p=eventToolPoint(e);if(p)setTarget(p[0]+pointer.grip[0],p[1]+pointer.grip[1]);e.preventDefault()}else if(Math.hypot(e.clientX-pointer.startX,e.clientY-pointer.startY)>7){e.preventDefault();turn((e.clientX-pointer.x)*.006,(pointer.y-e.clientY)*.006);placementPreview=null}pointer.x=e.clientX;pointer.y=e.clientY}else if(e.target.tagName==='CANVAS'){if(state.phase==='prepare'&&state.holding){if(render3)placementPreview=rayPlacement(rayFor(e));else{let p=planPoint(e);if(p)placementPreview=dropAt(...p)}}showHover(e)}else hideHover()});
function pointerEnd(e){if(pointer?.grip)releaseTool();else if(pointer&&e&&Math.hypot(e.clientX-pointer.startX,e.clientY-pointer.startY)<7){if(render3)worldPick(rayFor(e));else clickPlan(e)}pointer=null}
world.addEventListener('pointerleave',hideHover);world.addEventListener('pointerup',pointerEnd);world.addEventListener('pointercancel',()=>{if(pointer?.grip)releaseTool();pointer=null});world.addEventListener('lostpointercapture',()=>{if(pointer?.grip)releaseTool();pointer=null});
// Shared session and in-world controls for phone stereo and native Quest WebXR.
let vrMode='none',vrPanel,vrTexture,vrCtx,vrButtons=[],vrToken='',vrKey='',vrDwell=0,vrHover='',vrLatch='',vrFade=0,vrVeil,stereo,reticle,sensor=null,sensorZero=null,xrSession=null,questReady=false,controllers=[],vrGrip=null;
function makeVR(){if(!render3||!renderer.xr)return;rig=group(scene);rig.add(camera);wipeTexture=new T.CanvasTexture($('setupWipe'));wipeTexture.colorSpace=T.SRGBColorSpace;wipePlane=new T.Mesh(new T.PlaneGeometry(.67,.409),new T.MeshBasicMaterial({map:wipeTexture,depthTest:false,transparent:false,side:T.DoubleSide}));wipePlane.position.set(-.82,1.44,-1.42);wipePlane.rotation.y=.38;wipePlane.renderOrder=79;rig.add(wipePlane);wipePlane.visible=false;stereo=new T.StereoCamera();stereo.aspect=.5;let c=document.createElement('canvas');c.width=900;c.height=480;vrCtx=c.getContext('2d');vrTexture=new T.CanvasTexture(c);vrTexture.colorSpace=T.SRGBColorSpace;vrPanel=new T.Mesh(new T.PlaneGeometry(1.12,.60),new T.MeshBasicMaterial({map:vrTexture,depthTest:false,transparent:true,side:T.DoubleSide}));vrPanel.position.set(1.0,1.15,-1.18);vrPanel.rotation.y=-.50;vrPanel.renderOrder=80;rig.add(vrPanel);vrPanel.visible=false;
 reticle=new T.Mesh(new T.RingGeometry(.007,.011,24),new T.MeshBasicMaterial({color:0xf4c15b,depthTest:false}));reticle.position.set(0,0,-.9);reticle.renderOrder=100;camera.add(reticle);reticle.visible=false;vrVeil=new T.Mesh(new T.PlaneGeometry(5,5),new T.MeshBasicMaterial({color:0x152a32,transparent:true,opacity:0,depthTest:false}));vrVeil.position.set(0,0,-.10);vrVeil.renderOrder=200;camera.add(vrVeil);vrVeil.visible=false;
 renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local-floor');for(let i=0;i<2;i++){let o=renderer.xr.getController(i);rig.add(o);controllers.push(o);let line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3(0,0,-2.5)]),new T.LineBasicMaterial({color:0xffd479}));line.visible=false;o.add(line);o.addEventListener('connected',e=>{line.visible=true;o.userData.tracked=true;o.userData.hand=e.data?.handedness||''});o.addEventListener('disconnected',()=>{line.visible=false;o.userData.tracked=false});o.addEventListener('selectstart',()=>{if(vrMode!=='quest'||vrFade>.08)return;let a=new T.Vector3(),q=new T.Quaternion();o.getWorldPosition(a);o.getWorldQuaternion(q);let id=panelHit(new T.Ray(a,new T.Vector3(0,0,-1).applyQuaternion(q)));if(id)command(id);else{let ray=new T.Ray(a,new T.Vector3(0,0,-1).applyQuaternion(q));if(state.phase==='cut'&&sawHit(ray)){let p=toolPoint(ray);if(p)vrGrip={ctl:o,dx:state.offset-p[0],dz:state.toolZ-p[1]}}else worldPick(ray)}});o.addEventListener('selectend',()=>{if(vrGrip?.ctl===o)releaseTool()})}
 $('phone').disabled=typeof DeviceOrientationEvent==='undefined';if(navigator.xr?.isSessionSupported)navigator.xr.isSessionSupported('immersive-vr').then(v=>{$('quest').disabled=!v;questReady=v}).catch(()=>{});
}
function sensorEvent(e){if(e.alpha!=null&&e.beta!=null&&e.gamma!=null)sensor={a:e.alpha,b:e.beta,g:e.gamma}}
function sensorQuat(){let r=Math.PI/180,a=screen.orientation?.angle??window.orientation??0,q=new T.Quaternion().setFromEuler(new T.Euler(sensor.b*r,sensor.a*r,-sensor.g*r,'YXZ'));q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2));q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-a*r));return q}
function beginVR(m){vrWorldDirection=null;vrMode=m;hideHover();vrInfo=null;sensorZero=null;vrKey='';vrToken='';vrHover=vrLatch='';vrDwell=0;vrFade=.3;vrPanel.visible=reticle.visible=true;keys.clear();document.body.classList.toggle('phone-vr',m==='phone');$('vrbar').hidden=m!=='phone';resize();drawSetupWipe()}
async function enterPhone(){if(!render3||vrMode!=='none')return;try{if(typeof DeviceOrientationEvent.requestPermission==='function'&&await DeviceOrientationEvent.requestPermission()!=='granted'){notify('姿勢センサーが許可されていません。');return}}catch{notify('センサーを開始できません。');return}sensor=null;window.addEventListener('deviceorientation',sensorEvent);beginVR('phone');try{await document.documentElement.requestFullscreen?.();await screen.orientation?.lock?.('landscape')}catch{}setTimeout(()=>{if(vrMode==='phone'&&!sensor){exitVR();notify('姿勢センサーを確認してください。')}},4500)}
async function enterQuest(){if(!questReady||vrMode!=='none')return;try{let s=await navigator.xr.requestSession('immersive-vr',{requiredFeatures:['local-floor']});xrSession=s;s.addEventListener('end',()=>{xrSession=null;resetVR()},{once:true});s.addEventListener('visibilitychange',()=>{if(s.visibilityState!=='visible')state.motor=false});beginVR('quest');await renderer.xr.setSession(s)}catch(e){console.warn('XR start',e);resetVR();notify('Quest VRを開始できませんでした。')}}
function resetVR(){let old=vrMode;vrMode='none';vrInfo=null;centerView();releaseTool();window.removeEventListener?.('deviceorientation',sensorEvent);document.body.classList.remove('phone-vr');$('vrbar').hidden=true;if(rig){vrPanel.visible=reticle.visible=vrVeil.visible=false;rig.position.set(0,0,0);rig.quaternion.identity();camera.position.copy(camPos);renderer.setScissorTest(false);resize()}if(old==='phone'){try{screen.orientation?.unlock?.();document.exitFullscreen?.().catch(()=>{})}catch{}}refresh()}
function exitVR(){if(vrMode==='quest'&&xrSession)xrSession.end().catch(()=>resetVR());else resetVR()}
$('phone').onclick=enterPhone;$('quest').onclick=enterQuest;
function controls(){let p=state.phase,A=['action',$('action').textContent,true],S=['report','中止・報告',true],C=['center','視点調整',true],E=['exit','VR終了',true];
 if(p==='prepare')return [['left','左へ',true],['forward','前へ',true],['right','右へ',true],['back','後ろへ',true],['rotL','左回転',state.holding],['rotR','右回転',state.holding],[state.holding&&guideInfo()?'guideDrop':'action',state.holding&&guideInfo()?'配置例に置く':state.holding?'ここに配置':'資材を持つ',!state.holding||!guideInfo()||!validPlace(guideInfo().i,guideInfo().o)],['review','配置確認',!state.holding],E];
 if(p==='check')return [['ppe',($('ppe').checked?'✓ ':'')+'保護具',true],['tool',($('tool').checked?'✓ ':'')+'工具点検',true],['support',($('support').checked?'✓ ':'')+'材料・経路',true],A,S,C,E];
 if(p==='tool'||p==='position')return [S,C,E];if(p==='cut')return [['motor',state.motor?'スイッチ OFF':'スイッチ ON',true],['release','工具を離す',true],S,C,E];
 if(p==='result')return [['again','再体験',true],['next','別の材料',true],E];return [A,S,C,E]}
function panel(){let a=controls(),token=[state.phase,state.job,state.holding,vrInfo?.join(':'),state.progress.toFixed(2),state.motor,state.offset,Math.floor(state.spin*10),vrHover,Math.floor(vrDwell*10),a.map(x=>x.join(':')).join('|')].join('|');if(token===vrToken)return;vrToken=token;let g=vrCtx;g.clearRect(0,0,900,480);g.fillStyle='#143649';g.fillRect(0,0,900,480);g.strokeStyle='#87a9ba';g.lineWidth=4;g.strokeRect(2,2,896,476);g.fillStyle='#ffd17d';g.font='bold 30px sans-serif';g.textAlign='left';g.fillText($('phase').textContent+' ／ '+dim().label,20,39);g.fillStyle='#e7f3f7';g.font='22px sans-serif';g.fillText(state.phase==='prepare'?(state.holding?job().name+'　運搬中':'資材を自由に配置'):('切断 '+Math.round(state.progress*100)+'%　'+$('motorStatus').textContent),20,73);g.fillText(vrInfo?(vrInfo[0]+'：'+vrInfo[1]).slice(0,39):state.phase==='prepare'?$('distance').textContent:'墨線からのずれ '+Math.round(state.offset*1000)+' mm（模式）',20,103);vrButtons=[];a.forEach(([id,label,on],i)=>{let x=20+(i%3)*287,y=120+Math.floor(i/3)*103,w=276,h=91;g.fillStyle=id===vrHover&&on?'#8f7137':on?'#254e60':'#2d4148';g.fillRect(x,y,w,h);g.strokeStyle='#7799a9';g.strokeRect(x,y,w,h);g.fillStyle=on?'#fff':'#a6b7be';g.textAlign='center';g.font='bold 25px sans-serif';g.fillText(label,x+w/2,y+54);if(on)vrButtons.push({id,x,y,w,h});if(on&&id===vrHover){g.fillStyle='#e9c16b';g.fillRect(x+3,y+h-7,(w-6)*clamp(vrDwell/.85,0,1),5)}});g.font='18px sans-serif';g.fillStyle='#bcd8e2';g.textAlign='center';g.fillText(vrMode==='quest'?'コントローラーで操作':'操作ボタンを約1秒見つめて選択',450,461);vrTexture.needsUpdate=true}
function panelHit(ray){let h=new T.Raycaster(ray.origin,ray.direction).intersectObject(vrPanel,false)[0];if(!h?.uv)return '';let x=h.uv.x*900,y=(1-h.uv.y)*480;return vrButtons.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)?.id||''}
let vrWorldDirection=null;
function gaze(dt){if(vrFade>.08)return;if(vrMode==='quest'&&Array.from(xrSession?.inputSources||[]).some(s=>s.targetRayMode==='tracked-pointer'))return;let c=vrMode==='quest'&&renderer.xr.isPresenting?renderer.xr.getCamera():camera,p=new T.Vector3(),d=new T.Vector3();c.getWorldPosition(p);c.getWorldDirection(d);let ray=new T.Ray(p,d),id=panelHit(ray),worldAction=false;if(frameN%6===0)vrInfo=id?null:hitHover(ray);if(!id&&state.phase==='prepare'){if(vrWorldDirection&&vrWorldDirection.dot(d)>.985)return;vrWorldDirection=null;if(state.holding){let o=rayPlacement(ray);if(o){placementPreview=o;id='place:'+Math.round(o.x*5)+':'+Math.round(o.z*5)+':'+o.y.toFixed(2);worldAction=true}}else{let i=rayPick(ray);if(i>=0&&near(i)){id='pick:'+i;worldAction=true}}}
 if(!id&&state.phase==='tool'&&sawHit(ray)){id='tool-pick';worldAction=true}
 if(!id&&state.phase==='position'){let p=toolPoint(ray);if(p&&Math.abs(p[0])<.12&&Math.abs(p[1]-startZ())<.15){id='tool-seat';worldAction=true}}
 if(id&&vrGrip?.gaze)state.target=null;if(!id&&state.phase==='cut'){let p=toolPoint(ray);if(vrGrip?.gaze&&p){setTarget(p[0]+vrGrip.dx,p[1]+vrGrip.dz);return}if(p&&sawHit(ray))id='tool-grip'}
 if(id!==vrHover){vrHover=id;vrLatch='';vrDwell=0}else if(id){vrDwell+=dt;if(vrDwell>=.85&&id!==vrLatch){vrLatch=id;if(id==='tool-grip'){let q=toolPoint(ray);if(q)vrGrip={gaze:true,dx:state.offset-q[0],dz:state.toolZ-q[1]}}else if(worldAction){vrWorldDirection=d.clone();worldPick(ray)}else command(id)}}}
function renderVR(dt,pos,look){let pre=state.phase==='prepare',key=pre?[state.x,state.z].join('|'):state.phase==='cut'?'cut':state.phase;let z=pos.z,x=pos.x,eye=pos.y;if(key!==vrKey){vrKey=key;vrFade=.24;rig.position.set(x,eye-1.60,z);rig.rotation.set(0,pre?0:-Math.atan2(look.x-pos.x,-(look.z-pos.z)),0)}vrFade=Math.max(0,vrFade-dt);vrVeil.visible=vrFade>0;vrVeil.material.opacity=vrFade*3.3;vrPanel.visible=true;panel();if(vrMode==='quest'){camera.position.set(0,0,0);camera.quaternion.identity();scene.updateMatrixWorld(true);if(frameN%6===0){let ctl=controllers.find(c=>c.userData.tracked&&c.userData.hand==='right')||controllers.find(c=>c.userData.tracked);if(ctl){let a=new T.Vector3(),q=new T.Quaternion();ctl.getWorldPosition(a);ctl.getWorldQuaternion(q);let ray=new T.Ray(a,new T.Vector3(0,0,-1).applyQuaternion(q));vrInfo=panelHit(ray)?null:hitHover(ray)}else vrInfo=null}if(state.phase==='prepare'&&state.holding){let ctl=controllers.find(c=>c.userData.tracked&&c.userData.hand==='right')||controllers.find(c=>c.userData.tracked);if(ctl){let a=new T.Vector3(),q=new T.Quaternion();ctl.getWorldPosition(a);ctl.getWorldQuaternion(q);let ray=new T.Ray(a,new T.Vector3(0,0,-1).applyQuaternion(q));if(!panelHit(ray))placementPreview=rayPlacement(ray)}}if(vrGrip?.ctl&&state.phase==='cut'){let a=new T.Vector3(),q=new T.Quaternion();vrGrip.ctl.getWorldPosition(a);vrGrip.ctl.getWorldQuaternion(q);let ray=new T.Ray(a,new T.Vector3(0,0,-1).applyQuaternion(q)),p=toolPoint(ray);if(p&&!panelHit(ray))setTarget(p[0]+vrGrip.dx,p[1]+vrGrip.dz);else state.target=null}renderer.render(scene,camera);gaze(dt);return}camera.position.set(0,1.60,0);if(sensor){let q=sensorQuat();if(!sensorZero)sensorZero=q.clone().invert();camera.quaternion.copy(sensorZero).multiply(q)}else camera.quaternion.identity();scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);stereo.update(camera);let w=world.clientWidth,h=world.clientHeight;renderer.setScissorTest(true);renderer.setViewport(0,0,w/2,h);renderer.setScissor(0,0,w/2,h);renderer.render(scene,stereo.cameraL);renderer.setViewport(w/2,0,w/2,h);renderer.setScissor(w/2,0,w/2,h);renderer.render(scene,stereo.cameraR);renderer.setScissorTest(false);gaze(dt)}
function loop(t){let dt=clamp((t-frameTime)/1000,0,.06);frameTime=t;tick(dt);if(render3)updateScene(dt);else draw2();if(++frameN%3===0)refresh();if(!render3)requestAnimationFrame(loop)}
render3=make3();$('mode').textContent=render3?'一人称 3D・作業シミュレーション':'簡易表示（WebGL非対応）';reset();if(render3)makeVR();resize();window.addEventListener('resize',resize);if(render3&&renderer.setAnimationLoop)renderer.setAnimationLoop(loop);else requestAnimationFrame(loop);
})();
