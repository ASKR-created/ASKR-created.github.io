(()=>{
'use strict';
const $=id=>document.getElementById(id),T=window.THREE,world=$('world'),canvas=$('diagram'),ctx=canvas.getContext('2d'),clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const JOBS=[{name:'左の作業台',src:[-2.55,1.90],dst:[-.55,0],y:0,type:'stand'},{name:'右の作業台',src:[2.55,1.90],dst:[.55,0],y:0,type:'stand'},{name:'左の敷材',src:[-2.40,3.12],dst:[-.55,0],y:.74,type:'bearer'},{name:'右の敷材',src:[2.40,3.12],dst:[.55,0],y:.74,type:'bearer'},{name:'切断材料',src:[-2.55,.95],dst:[0,0],y:.795,type:'stock'}];
const DIM={ply:{label:'合板',w:1.8,d:.90,h:.012},timber:{label:'角材',w:1.25,d:.045,h:.045}};
let state,render3=false,renderer,scene,camera,rig,items=[],targetMark,markerLabel,pickMark,measuring,saw,blade,lowerGuard,upperGuard,arms,clamps,ink,kerf,parts=[],cutDust=[],camPos,camLook,frameTime=performance.now(),msg='',msgT=0,viewYaw=0,viewPitch=0,pointer=null,frameN=0;
function reset(){state={material:$('material').value,phase:'prepare',job:0,holding:false,x:-2.45,z:2.8,done:[],fixed:false,marked:false,checked:false,progress:0,motor:false,spin:0,offset:0,errors:0,stops:0,reason:'',lastAdvance:0};msg='';msgT=0;viewYaw=viewPitch=0;keys.clear();$('result').hidden=true;for(let id of ['ppe','tool','support'])$(id).checked=false;if(render3){rebuildItems();camPos.set(state.x,1.60,state.z);camLook.set(state.x,1.15,state.z-2)}refresh()}
const notify=t=>{msg=t;msgT=3};
const job=()=>JOBS[Math.min(state.job,JOBS.length-1)],dim=()=>DIM[state.material];
function distance(a,b){return Math.hypot(state.x-a,state.z-b)}
function nearPick(){return distance(...job().src)<=1.18}
function nearPlace(){return Math.abs(state.x-job().dst[0])<.39&&Math.abs(state.z-1.04)<.34}
function turn(yaw,pitch){viewYaw=Math.atan2(Math.sin(viewYaw+yaw),Math.cos(viewYaw+yaw));viewPitch=clamp(viewPitch+pitch,-1.35,1.55);refresh()}
function centerView(){viewYaw=viewPitch=0;refresh()}
function moveRelative(dx,dz){let a=vrMode==='none'?viewYaw:0;walk(dx*Math.cos(a)-dz*Math.sin(a),dx*Math.sin(a)+dz*Math.cos(a))}
function walk(dx,dz){if(state.phase!=='prepare')return;state.x=clamp(state.x+dx,-3.55,3.55);state.z=clamp(state.z+dz,.89,4.1);refresh()}
function allChecks(){return ['ppe','tool','support'].every(id=>$(id).checked)}
function act(){
 switch(state.phase){
 case 'prepare':
  if(!state.holding){if(!nearPick()){notify(job().name+'の近くまで歩いてください。');break}state.holding=true;notify(job().name+'を持ちました。黄色い設置位置まで運びます。');break}
  if(!nearPlace()){notify('指定位置の手前まで運んでください。');break}
  state.holding=false;state.done.push(state.job++);if(state.job===JOBS.length){state.phase='mark';state.x=-.58;state.z=1.05;centerView();notify('作業台・敷材・材料を設置しました。')}else notify('設置完了。次の資材を取りに行きます。');break;
 case 'mark':state.marked=true;state.phase='fix';notify('指定寸法の墨線を表示しました。');break;
 case 'fix':state.fixed=true;state.phase='check';notify('教材内で材料を固定しました。作業前点検を行ってください。');break;
 case 'check':if(!allChecks()){notify('すべての確認項目を確認してください。');break}state.checked=true;state.phase='cut';state.offset=0;notify('切断の開始位置です。仮想スイッチと前進操作で切断します。');break;
 case 'finish':if(state.spin>.04||state.motor){notify('回転が止まるまで待ってください。');break}result('切断作業完了','作業台・敷材・材料の設置、けがき、固定、点検、切断、回転停止を完了しました。');break;
 }refresh()
}
function toggleMotor(){if(state.phase!=='cut'||!state.fixed||!state.checked||!allChecks()){notify('点検と材料の固定を先に行ってください。');return}state.motor=!state.motor;if(!state.motor)notify('仮想スイッチ OFF。回転停止を待つ。');else notify('仮想運転中。墨線に沿って前進してください。');refresh()}
function align(dx){if(state.phase!=='cut')return;if(state.motor){state.motor=false;state.errors++;state.stops++;notify('横方向への無理な操作を検出。仮想停止しました。');refresh();return}if(state.spin>.04){notify('回転停止を待ってください。');return}state.offset=clamp(state.offset+dx,-.085,.085);refresh()}
function advance(step=.075){if(state.phase!=='cut')return;if(!state.motor||state.spin<.75){notify('運転状態と回転を確認してから進めます。');return}if(Math.abs(state.offset)>.012){state.motor=false;state.errors++;state.stops++;notify('墨線からのずれを検出。仮想停止しました。');refresh();return}state.progress=Math.min(1,state.progress+step);state.lastAdvance=.28;if(state.progress>=.9999){state.progress=1;state.motor=false;state.phase='finish';notify('切断完了。回転が停止するまで工具を動かさない。')}refresh()}
function result(title,body){state.motor=false;state.phase='result';state.reason=title;$('resultTitle').textContent=title;$('resultText').textContent=body;$('resultStats').textContent=dim().label+' ／ 切断率 '+Math.round(state.progress*100)+'% ／ 操作上の注意 '+state.errors+' 回';$('result').hidden=false;refresh()}
function tick(dt){msgT=Math.max(0,msgT-dt);state.lastAdvance=Math.max(0,state.lastAdvance-dt);state.spin=clamp(state.spin+(state.motor?3.5:-2.5)*dt,0,1);if(state.phase==='cut'&&keys.has('w')){advance(dt*.55)}}
function refresh(){
 const p=state.phase,pre=p==='prepare';$('phase').textContent=({prepare:state.holding?'資材の運搬・配置':'資材を取りに行く',mark:'寸法・墨付け',fix:'材料の固定',check:'作業前点検',cut:'丸のこ切断',finish:'回転停止・確認',result:'振り返り'})[p];$('detail').textContent=pre?(state.job+1)+' / '+JOBS.length+'　'+job().name:dim().label+'　指定された墨線で切断';$('held').textContent=pre?(state.holding?'手持ち：'+job().name:'手持ち：なし'):'作業設備設置済み';$('distance').textContent=pre?(state.holding?'設置位置まで '+distance(job().dst[0],1.04).toFixed(1):'資材まで '+distance(...job().src).toFixed(1))+' m':'墨線からのずれ：'+Math.round(state.offset*1000)+' mm（模式）';
 $('progress').textContent=Math.round(state.progress*100)+'%';$('bar').style.width=state.progress*100+'%';$('motorStatus').textContent=state.motor?'仮想運転中':state.spin>.04?'回転減速中':'停止';$('score').textContent='確認注意：'+state.errors+' 回';$('viewAngle').textContent=render3?'視点 '+Math.round(viewYaw*180/Math.PI)+'° ／ '+Math.round(viewPitch*180/Math.PI)+'°':'簡易平面図／向き '+Math.round(viewYaw*180/Math.PI)+'°';$('move').hidden=!pre;$('checks').hidden=p!=='check';$('cutControls').hidden=p!=='cut';$('material').disabled=state.job>0||state.holding||!pre;$('action').hidden=p==='cut'||p==='result';$('action').textContent=pre?(state.holding?'ここに配置':'資材を持つ'):({mark:'指定寸法をけがく',fix:'材料を固定する',check:'確認して切断位置へ',finish:'作業結果を確認'})[p]||'';$('action').disabled=p==='finish'&&state.spin>.04;$('motor').textContent=state.motor?'仮想スイッチ OFF':'仮想スイッチ ON';$('advance').disabled=!state.motor||state.spin<.75;$('stop').disabled=p==='result';
 $('hint').textContent=msgT>0?msg:pre?(state.holding?(nearPlace()?'指定位置に到着。配置してください。':'黄色の指示場所まで歩く。'):'黄色で示した資材まで歩く。'):({mark:'教材の指定寸法を確認して墨を付けます。',fix:'材料がずれないように仮想固定します。',check:'点検項目を確認してから切断へ。',cut:'墨線に合わせて、仮想スイッチと前進操作。',finish:'停止を確認し、結果を表示します。',result:''})[p];
}
function texture(kind){
 let c=document.createElement('canvas');c.width=c.height=256;let q=c.getContext('2d'),d=q.createImageData(256,256),seed=37,rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){let i=(y*256+x)*4,k=rand()-.5,r,g,b;
  if(kind==='wood'||kind==='ply'){let w=y/256*38+Math.sin(x/256*7.2)*.65+Math.sin(y/256*9+x/256*4)*.28,s=Math.pow(.5+.5*Math.sin(w*6.283),8)*17+Math.sin(y*.66+x*.014)*4+k*12;r=191-s;g=151-s*.8;b=99-s*.5;if(kind==='ply'){r+=21;g+=24;b+=24}}
  else if(kind==='floor'){let a=Math.sin(x*.018)*Math.cos(y*.019)*10+k*26;r=145+a;g=146+a;b=139+a}
  else {let a=Math.sin(x*.74)*1.7+k*18;r=174+a;g=180+a;b=181+a}
  d.data[i]=r;d.data[i+1]=g;d.data[i+2]=b;d.data[i+3]=255}
 q.putImageData(d,0,0);let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;
}
let mats={};
function mat(c,rough=.8,metal=0,map=null){return new T.MeshStandardMaterial({color:c,roughness:rough,metalness:metal,map})}
function box(gr,w,h,d,x,y,z,m){let o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;gr.add(o);return o}
function rod(gr,a,b,r,m,s=12){let A=new T.Vector3(...a),B=new T.Vector3(...b),D=B.clone().sub(A),o=new T.Mesh(new T.CylinderGeometry(r,r,D.length(),s),m);o.position.copy(A).add(B).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),D.normalize());o.castShadow=true;gr.add(o);return o}
function cylX(gr,r,length,x,y,z,m,s=32){let o=new T.Mesh(new T.CylinderGeometry(r,r,length,s),m);o.rotation.z=Math.PI/2;o.position.set(x,y,z);o.castShadow=true;gr.add(o);return o}
function group(parent){let g=new T.Group();parent.add(g);return g}
function stand(g){box(g,.78,.045,1.12,0,.715,0,mats.wood);for(let s of [-1,1])for(let t of [-1,1]){rod(g,[s*.31,.70,t*.44],[s*.35,.035,t*.49],.028,mats.steel);box(g,.10,.035,.13,s*.35,.018,t*.49,mats.rubber)}for(let t of [-1,1]){rod(g,[-.35,.18,t*.49],[.35,.62,t*.44],.018,mats.steel);rod(g,[.35,.18,t*.49],[-.35,.62,t*.44],.018,mats.steel)}for(let s of [-1,1])rod(g,[s*.35,.22,-.49],[s*.35,.22,.49],.021,mats.steel)}
function bearer(g){for(let z of (state.material==='timber'?[0]:[-.32,.32]))box(g,.66,.055,.105,0,.0275,z,mats.wood)}
function plywood(g,w,h,d){box(g,w,h,d,0,h/2,0,mats.ply);if(h<.025)for(let k=1;k<5;k++)for(let s of [-1,1])box(g,w,.001,d*.001,0,h*k/5,s*d/2,mats.layer)}
function stock(g){let d=dim();plywood(g,d.w,d.h,d.d)}
function rebuildItems(){for(let o of items)scene.remove(o);items=[];for(let j of JOBS){let g=group(scene);if(j.type==='stand')stand(g);else if(j.type==='bearer')bearer(g);else stock(g);items.push(g)}
 for(let g of parts)scene.remove(g);parts=[];let d=dim();for(let s of [-1,1]){let g=group(scene);plywood(g,d.w/2-.002,d.h,d.d);g.position.x=s*d.w/4;g.visible=false;parts.push(g)}
}
function makeSaw(){
 saw=group(scene);let base=mats.steel,body=mats.green,black=mats.rubber;box(saw,.29,.009,.31,-.090,.005,0,base);box(saw,.035,.012,.31,.06,.005,0,base);box(saw,.025,.008,.065,0,.005,.125,base);box(saw,.025,.008,.065,0,.005,-.125,base);
 blade=group(saw);let disc=cylX(blade,.0825,.002,0,0,0,mats.blade,64);cylX(blade,.021,.012,0,0,0,mats.steel);for(let i=0;i<36;i++){let a=i*Math.PI*2/36,o=box(blade,.003,.008,.007,0,Math.cos(a)*.083,Math.sin(a)*.083,mats.blade);o.rotation.x=a}
 // Fixed upper cover and lower guard. Blade mesh remains visible through the appropriate lower opening only.
 function cover(gr,start,len,m){let g=new T.CylinderGeometry(.091,.091,.025,48,1,false,start,len),o=new T.Mesh(g,m);o.rotation.z=Math.PI/2;o.position.x=.004;gr.add(o);return o}
 upperGuard=group(saw);upperGuard.position.y=.071;cover(upperGuard,0,Math.PI,mats.steel);
 lowerGuard=group(saw);cover(lowerGuard,Math.PI,Math.PI,mats.guard);
 cylX(saw,.064,.145,-.087,.078,0,body);cylX(saw,.057,.016,-.162,.078,0,black);
 for(let i=0;i<7;i++)box(saw,.006,.008,.062,-.172,.047+i*.010,0,mats.dark);
 rod(saw,[-.12,.116,.045],[-.15,.180,-.02],.025,black);rod(saw,[-.15,.180,-.02],[-.15,.18,.12],.021,body);rod(saw,[-.15,.18,.12],[-.15,.111,.15],.025,black);box(saw,.065,.033,.052,-.15,.155,.08,black);
 rod(saw,[-.04,.116,-.09],[-.07,.15,-.14],.024,body);rod(saw,[-.07,.15,-.14],[-.14,.15,-.14],.021,black);
 box(saw,.115,.054,.110,-.115,.044,.135,black);box(saw,.099,.014,.095,-.115,.075,.135,body);
 arms=group(scene);for(let s of [-1,1]){rod(arms,[s*.13,-.10,.34],[s*.10,.02,.10],.045,mats.sleeve);let hand=new T.Mesh(new T.SphereGeometry(.045,12,8),mats.skin);hand.scale.set(1, .7,1.1);hand.position.set(s*.10,.02,.10);arms.add(hand)}
}
function make3(){if(!T)return false;try{
 renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;world.prepend(renderer.domElement);scene=new T.Scene();scene.background=new T.Color(0xc3d7e1);scene.fog=new T.Fog(0xc3d7e1,17,35);camera=new T.PerspectiveCamera(67,1,.025,55);camera.position.set(-2.45,1.60,2.8);camPos=camera.position.clone();camLook=new T.Vector3(-2.45,1.15,.8);scene.add(new T.HemisphereLight(0xeaf5ff,0x696a60,2.0));let sun=new T.DirectionalLight(0xffedcf,2.2);sun.position.set(-4,7,4);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:.3,far:20});sun.shadow.bias=-.0003;scene.add(sun);
 let floor=texture('floor');floor.repeat.set(12,12);let wood=texture('wood'),ply=texture('ply'),steel=texture('metal');
 mats={floor:mat(0xffffff,1,0,floor),wood:mat(0xffffff,.94,0,wood),ply:mat(0xffffff,.93,0,ply),layer:mat(0xb29266),steel:mat(0xffffff,.47,.55,steel),blade:mat(0xb8c3c6,.28,.75),guard:mat(0x9da8ae,.48,.42),green:mat(0x276c54,.62),rubber:mat(0x232b2c,.94),dark:mat(0x1c2426,.9),sleeve:mat(0x365f74),skin:mat(0xc59976),mark:mat(0x222c2a,.95),yellow:new T.MeshBasicMaterial({color:0xf1c84e,transparent:true,opacity:.65,depthWrite:false})};
 box(scene,18,.14,16,0,-.075,3,mats.floor);let wall=mat(0xb4bbb5),frame=mat(0x394b50,.7,.3);box(scene,12,3,.16,0,1.5,-2.8,wall);for(let x=-5.7;x<6;x+=.45)box(scene,.036,3,.07,x,1.5,-2.69,frame);for(let z of [-2.5,3.5])for(let x of [-4.6,4.6])box(scene,.12,2.4,.12,x,1.2,z,frame);for(let x of [-4.6,4.6])box(scene,.08,2.3,6,x,1.15,.5,wall);
 // Storage pallets and realistic environment details.
 for(let xy of [[-2.55,1.9],[2.55,1.9],[-2.4,3.12],[2.4,3.12],[-2.55,.95]]){for(let z of [-.31,.31])box(scene,.92,.065,.08,xy[0],.033,xy[1]+z,mats.wood)}
 targetMark=box(scene,.92,.009,1.15,0,.015,0,mats.yellow);pickMark=box(scene,.94,.009,1.0,0,.012,0,mats.yellow.clone());pickMark.material.color.set(0x83bfc9);
 ink=box(scene,.004,.001,.90,0,.81,0,mats.mark);kerf=box(scene,.004,.001,.001,0,.811,0,mats.dark);
 clamps=group(scene);for(let s of [-1,1]){let x=s*.42;rod(clamps,[x,.75,.14],[x,1.00,.14],.012,mats.steel);rod(clamps,[x,1.0,.14],[x,1.0,0],.014,mats.steel);box(clamps,.08,.035,.07,x,.82,0,mats.rubber);box(clamps,.10,.04,.04,x,1.025,.09,mats.green)}
 measuring=group(scene);let tape=mat(0xe8b93f,.65),pencil=mat(0xc77b37,.85);
 box(measuring,.88,.002,.024,-.45,.004,.31,tape);for(let i=0;i<=44;i++){let x=-.89+i*.02;box(measuring,.0012,.001,i%5===0?.018:.009,x,.006,.31,mats.dark)}
 box(measuring,.065,.042,.064,-.92,.022,.31,mats.dark);rod(measuring,[-.04,.006,.24],[-.04,.006,.36],.004,pencil,8);measuring.visible=false;
 makeSaw();for(let i=0;i<28;i++){let o=box(scene,.006,.006,.006,0,0,0,mat(0xd4bb88));o.visible=false;cutDust.push(o)}
 canvas.hidden=true;return true
 }catch(e){console.warn('3D unavailable; diagram mode',e);renderer?.domElement?.remove();canvas.hidden=false;return false}}
function resize(){let w=world.clientWidth,h=world.clientHeight;canvas.width=Math.round(w*Math.min(devicePixelRatio,1.5));canvas.height=Math.round(h*Math.min(devicePixelRatio,1.5));if(render3){renderer.setSize(w,h,false);if(vrMode==='none')renderer.setViewport(0,0,w,h);camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix()}}
function updateScene(dt){
 let p=state.phase,pre=p==='prepare',d=dim(),current=job(),stockTop=.795+d.h;
 items.forEach((g,i)=>{let j=JOBS[i],placed=state.done.includes(i),held=pre&&state.job===i&&state.holding;g.visible=!(j.type==='stock'&&state.progress===1);if(held){let a=vrMode==='none'?viewYaw:0;g.position.set(state.x+Math.sin(a)*.63,j.type==='stand'?.15:.82,state.z-Math.cos(a)*.63);g.rotation.set(j.type==='stock'?.09:0,-a,0)}else{g.position.set(placed?j.dst[0]:j.src[0],placed?j.y:.066,placed?j.dst[1]:j.src[1]);g.rotation.set(0,0,0)}});
 targetMark.visible=pre;targetMark.position.set(current.dst[0],.02,current.dst[1]);pickMark.visible=pre&&!state.holding;pickMark.position.set(current.src[0],.02,current.src[1]);targetMark.material.opacity=state.holding?.65:.30;
 for(let [i,g] of parts.entries()){g.visible=state.progress===1;g.position.set((i===0?-1:1)*(d.w/4+.007),.795,0)}
 ink.visible=state.marked&&state.progress<1;ink.position.y=stockTop+.001;ink.scale.z=d.d/.90;
 let zz=d.d/2+.125-state.progress*(d.d+.25),cut=clamp(d.d/2-zz,0,d.d);kerf.visible=cut>.001&&state.progress<1;kerf.position.set(0,stockTop+.002,d.d/2-cut/2);kerf.scale.z=Math.max(.001,cut)/.001;
 clamps.visible=state.fixed;clamps.position.y=d.h-.012;measuring.visible=p==='mark';measuring.position.y=stockTop;measuring.scale.set(d.w/1.8,1,Math.max(.04,d.d/.90));
 saw.visible=!pre&&['check','cut','finish','result'].includes(p);saw.position.set(p==='check'?-.43:state.offset,stockTop,p==='check'?.19:zz);let centerY=.0825-d.h-.005;blade.position.y=centerY;lowerGuard.position.y=centerY;upperGuard.position.y=centerY;blade.rotation.x+=state.spin*dt*78;
 let contact=p==='cut'&&state.progress>0&&state.progress<1&&zz<d.d/2+.035&&zz>-d.d/2-.035;lowerGuard.rotation.x=contact?1.5:0;
 arms.visible=pre&&state.holding||p==='cut';if(pre){let a=vrMode==='none'?viewYaw:0;arms.position.set(state.x+Math.sin(a)*.48,.83,state.z-Math.cos(a)*.48);arms.rotation.y=-a}else{arms.position.set(-.14,stockTop+.14,zz+.06);arms.rotation.y=0}
 for(let [i,o] of cutDust.entries()){let v=((performance.now()/180+i*.227)%1),a=i*2.399;o.visible=contact&&state.lastAdvance>0;o.position.set(Math.cos(a)*v*.21,stockTop+.01+v*.10- v*v*.07,zz+Math.sin(a)*v*.28);o.rotation.set(i,v*6,i*.8)}
 let pos,look;if(pre){pos=new T.Vector3(state.x,1.60,state.z);look=new T.Vector3(state.x,1.05,state.z-2)}else{let z=p==='cut'||p==='finish'?zz+.64:1.12;pos=new T.Vector3(-.50,1.45,z);look=new T.Vector3(state.offset,stockTop+.075,Math.max(-d.d/2,zz)-.07)}if(vrMode!=='none'){renderVR(dt,pos,look);return}
 const k=1-Math.exp(-dt*10);camPos.lerp(pos,k);camera.position.copy(camPos);
 // Full yaw (360 degrees), pitch to near vertical; view remains available during every phase.
 const delta=look.clone().sub(pos),baseYaw=Math.atan2(delta.x,-delta.z),basePitch=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));let yaw=baseYaw+viewYaw,pitch=clamp(basePitch+viewPitch,-1.48,1.48);
 camLook.copy(camPos).add(new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)));camera.lookAt(camLook);renderer.render(scene,camera)
}
function draw2(){let W=canvas.width,H=canvas.height,pre=state.phase==='prepare',s=pre?Math.min(W/8.7,H/5.7):Math.min(W/2.75,H/2.2),cx=W/2,cy=pre?H*.32:H*.47;
 const X=x=>cx+x*s,Z=z=>cy+z*s;
 ctx.fillStyle='#adb6af';ctx.fillRect(0,0,W,H);ctx.strokeStyle='#a0aaa4';ctx.lineWidth=1;for(let i=-5;i<=5;i++){ctx.beginPath();ctx.moveTo(X(i),0);ctx.lineTo(X(i),H);ctx.stroke();ctx.beginPath();ctx.moveTo(0,Z(i));ctx.lineTo(W,Z(i));ctx.stroke()}
 function rect(x,z,w,d,c){ctx.fillStyle=c;ctx.fillRect(X(x-w/2),Z(z-d/2),w*s,d*s)}function label(t,x,z,c='#233944'){ctx.fillStyle=c;ctx.textAlign='center';ctx.font='bold '+Math.max(11,Math.min(18,s*.125))+'px sans-serif';ctx.fillText(t,X(x),Z(z))}
 let d=dim(),j=job();for(let i=0;i<JOBS.length;i++){let a=JOBS[i],ok=state.done.includes(i),hold=pre&&i===state.job&&state.holding,x=hold?state.x+Math.sin(viewYaw)*.55:ok?a.dst[0]:a.src[0],z=hold?state.z-Math.cos(viewYaw)*.55:ok?a.dst[1]:a.src[1];if(!pre&&!ok)continue;
 if(pre&&state.job===i){let b=state.holding?a.dst:a.src;rect(b[0],b[1],.99,1.08,'#e1bb52');label(state.holding?'設置':'資材',b[0],b[1]-.57)}
 if(a.type==='stand'){rect(x,z,.78,1.12,'#7a8d89');rect(x,z,.71,1.04,'#b5a888')}
 else if(a.type==='bearer'){for(let t of [-.32,.32])rect(x,z+t,.66,.105,'#936437')}
 else{rect(x,z,d.w,d.d,'#c9a46f');if(state.marked){rect(0,0,.004,d.d,'#363a36');let cut=clamp((d.d+.25)*state.progress-.125,0,d.d);rect(0,d.d/2-cut/2,.012,cut,'#271e17')}}
 if(pre&&!ok&&!hold)label(a.name,x,z+.64);
 }
 if(pre){ctx.fillStyle='#f1f7f5';ctx.beginPath();ctx.arc(X(state.x),Z(state.z),8,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fae297';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(X(state.x),Z(state.z));ctx.lineTo(X(state.x+Math.sin(viewYaw)*.34),Z(state.z-Math.cos(viewYaw)*.34));ctx.stroke();label('自分',state.x,state.z+.25,'#f6fbff')}
 else{if(state.fixed)for(let x of [-.42,.42])rect(x,0,.1,.08,'#345e52');if(['cut','finish','result'].includes(state.phase)){let z=d.d/2+.125-state.progress*(d.d+.25);rect(state.offset-.07,z,.30,.31,'#6a7c81');rect(state.offset-.09,z,.18,.22,'#296c55');rect(state.offset,z,.012,.165,'#d4d9d9');if(state.spin>.04)label('回転中',state.offset-.1,z+.25)}if(state.progress===1)rect(0,0,.016,d.d,'#555c57')}
}
const steps={left:[-.24,0],right:[.24,0],forward:[0,-.24],back:[0,.24]},keys=new Set();function command(id){
 if(steps[id]){if(state.phase==='prepare')moveRelative(...steps[id]);else if(id==='forward')advance();else if(id==='left')align(-.012);else if(id==='right')align(.012);return}
 if(id==='action')act();else if(id==='motor')toggleMotor();else if(id==='advance')advance();else if(id==='alignL')align(-.012);else if(id==='alignR')align(.012);else if(['ppe','tool','support'].includes(id)&&state.phase==='check'){$(id).checked=!$(id).checked;refresh()}else if(id==='report')report();else if(id==='again')reset();else if(id==='next'){ $('material').value=state.material==='ply'?'timber':'ply';reset()}else if(id==='center'){sensorZero=null;vrKey=''}else if(id==='exit')exitVR();
}
function report(){if(state.phase!=='result'){state.motor=false;result('作業中止・報告','危険または作業条件の不適合を確認した場合は、作業を中止して指導員・責任者に報告します。')}}
for(let b of document.querySelectorAll('[data-dir]'))b.onclick=()=>command(b.dataset.dir);const lookSteps={left:[-.22,0],right:[.22,0],up:[0,.18],down:[0,-.18]};for(let b of document.querySelectorAll('[data-look]'))b.onclick=()=>{if(b.dataset.look==='center')centerView();else turn(...lookSteps[b.dataset.look])};
for(let k of ['action','motor','advance','alignL','alignR','again','next','center','exit'])$(k).onclick=()=>command(k);
$('reset').onclick=()=>{if(vrMode!=='none')exitVR();reset()};$('material').onchange=reset;$('stop').onclick=report;for(let k of ['ppe','tool','support'])$(k).onchange=refresh;
window.addEventListener('keydown',e=>{if(vrMode!=='none'||['SELECT','INPUT'].includes(e.target?.tagName))return;let k=e.key.toLowerCase(),v={arrowleft:'left',arrowright:'right',arrowup:'up',arrowdown:'down'}[k];if(v){e.preventDefault();turn(...lookSteps[v]);return}if(k==='v'){e.preventDefault();centerView();return}let d={w:'forward',s:'back',a:'left',d:'right'}[k];if(d){e.preventDefault();if(state.phase==='cut'&&d==='forward'){keys.add('w');return}command(d)}else if(k==='e'){e.preventDefault();if(!e.repeat)act()}else if(k===' '&&state.phase==='cut'){e.preventDefault();if(!e.repeat)toggleMotor()}});
window.addEventListener('keyup',e=>{if(e.key.toLowerCase()==='w')keys.delete('w')});window.addEventListener('blur',()=>{keys.clear();if(state.motor){state.motor=false;refresh()}});
world.addEventListener('pointerdown',e=>{if(vrMode!=='none'||e.target.tagName!=='CANVAS')return;e.preventDefault();pointer={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,id:e.pointerId};e.target.setPointerCapture?.(e.pointerId)});
world.addEventListener('pointermove',e=>{if(pointer?.id!==e.pointerId)return;e.preventDefault();turn((e.clientX-pointer.x)*.006,(pointer.y-e.clientY)*.006);pointer.x=e.clientX;pointer.y=e.clientY});
world.addEventListener('pointerup',e=>{if(pointer&&render3&&state.phase==='prepare'&&Math.hypot(e.clientX-pointer.startX,e.clientY-pointer.startY)<7){let b=renderer.domElement.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2),camera);let hit=ray.intersectObject(state.holding?targetMark:items[state.job],true);if(hit.length)act()}pointer=null});world.addEventListener('pointercancel',()=>pointer=null);world.addEventListener('lostpointercapture',()=>pointer=null);
// Shared session and in-world controls for phone stereo and native Quest WebXR.
let vrMode='none',vrPanel,vrTexture,vrCtx,vrButtons=[],vrToken='',vrKey='',vrDwell=0,vrHover='',vrLatch='',vrFade=0,vrVeil,stereo,reticle,sensor=null,sensorZero=null,xrSession=null,questReady=false,controllers=[];
function makeVR(){if(!render3||!renderer.xr)return;rig=group(scene);rig.add(camera);stereo=new T.StereoCamera();stereo.aspect=.5;let c=document.createElement('canvas');c.width=900;c.height=480;vrCtx=c.getContext('2d');vrTexture=new T.CanvasTexture(c);vrTexture.colorSpace=T.SRGBColorSpace;vrPanel=new T.Mesh(new T.PlaneGeometry(1.12,.60),new T.MeshBasicMaterial({map:vrTexture,depthTest:false,transparent:true,side:T.DoubleSide}));vrPanel.position.set(1.0,1.15,-1.18);vrPanel.rotation.y=-.50;vrPanel.renderOrder=80;rig.add(vrPanel);vrPanel.visible=false;
 reticle=new T.Mesh(new T.RingGeometry(.007,.011,24),new T.MeshBasicMaterial({color:0xf4c15b,depthTest:false}));reticle.position.set(0,0,-.9);reticle.renderOrder=100;camera.add(reticle);reticle.visible=false;vrVeil=new T.Mesh(new T.PlaneGeometry(5,5),new T.MeshBasicMaterial({color:0x152a32,transparent:true,opacity:0,depthTest:false}));vrVeil.position.set(0,0,-.10);vrVeil.renderOrder=200;camera.add(vrVeil);vrVeil.visible=false;
 renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local-floor');for(let i=0;i<2;i++){let o=renderer.xr.getController(i);rig.add(o);controllers.push(o);let line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3(0,0,-2.5)]),new T.LineBasicMaterial({color:0xffd479}));line.visible=false;o.add(line);o.addEventListener('connected',()=>line.visible=true);o.addEventListener('disconnected',()=>line.visible=false);o.addEventListener('selectstart',()=>{if(vrMode!=='quest'||vrFade>.08)return;let a=new T.Vector3(),q=new T.Quaternion();o.getWorldPosition(a);o.getWorldQuaternion(q);let id=panelHit(new T.Ray(a,new T.Vector3(0,0,-1).applyQuaternion(q)));if(id)command(id)})}
 $('phone').disabled=typeof DeviceOrientationEvent==='undefined';if(navigator.xr?.isSessionSupported)navigator.xr.isSessionSupported('immersive-vr').then(v=>{$('quest').disabled=!v;questReady=v}).catch(()=>{});
}
function sensorEvent(e){if(e.alpha!=null&&e.beta!=null&&e.gamma!=null)sensor={a:e.alpha,b:e.beta,g:e.gamma}}
function sensorQuat(){let r=Math.PI/180,a=screen.orientation?.angle??window.orientation??0,q=new T.Quaternion().setFromEuler(new T.Euler(sensor.b*r,sensor.a*r,-sensor.g*r,'YXZ'));q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2));q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-a*r));return q}
function beginVR(m){vrMode=m;sensorZero=null;vrKey='';vrToken='';vrHover=vrLatch='';vrDwell=0;vrFade=.3;vrPanel.visible=reticle.visible=true;keys.clear();document.body.classList.toggle('phone-vr',m==='phone');$('vrbar').hidden=m!=='phone';resize()}
async function enterPhone(){if(!render3||vrMode!=='none')return;try{if(typeof DeviceOrientationEvent.requestPermission==='function'&&await DeviceOrientationEvent.requestPermission()!=='granted'){notify('姿勢センサーが許可されていません。');return}}catch{notify('センサーを開始できません。');return}sensor=null;window.addEventListener('deviceorientation',sensorEvent);beginVR('phone');try{await document.documentElement.requestFullscreen?.();await screen.orientation?.lock?.('landscape')}catch{}setTimeout(()=>{if(vrMode==='phone'&&!sensor){exitVR();notify('姿勢センサーを確認してください。')}},4500)}
async function enterQuest(){if(!questReady||vrMode!=='none')return;try{let s=await navigator.xr.requestSession('immersive-vr',{requiredFeatures:['local-floor']});xrSession=s;s.addEventListener('end',()=>{xrSession=null;resetVR()},{once:true});s.addEventListener('visibilitychange',()=>{if(s.visibilityState!=='visible')state.motor=false});beginVR('quest');await renderer.xr.setSession(s)}catch(e){console.warn('XR start',e);resetVR();notify('Quest VRを開始できませんでした。')}}
function resetVR(){let old=vrMode;vrMode='none';centerView();state.motor=false;window.removeEventListener?.('deviceorientation',sensorEvent);document.body.classList.remove('phone-vr');$('vrbar').hidden=true;if(rig){vrPanel.visible=reticle.visible=vrVeil.visible=false;rig.position.set(0,0,0);rig.quaternion.identity();camera.position.copy(camPos);renderer.setScissorTest(false);resize()}if(old==='phone'){try{screen.orientation?.unlock?.();document.exitFullscreen?.().catch(()=>{})}catch{}}refresh()}
function exitVR(){if(vrMode==='quest'&&xrSession)xrSession.end().catch(()=>resetVR());else resetVR()}
$('phone').onclick=enterPhone;$('quest').onclick=enterQuest;
function controls(){let p=state.phase,A=['action',$('action').textContent,true],S=['report','中止・報告',true],C=['center','視点調整',true],E=['exit','VR終了',true];
 if(p==='prepare')return [['left','左へ',true],['forward','前へ',true],['right','右へ',true],['back','後ろへ',true],A,S,C,['blank','',false],E];
 if(p==='check')return [['ppe',($('ppe').checked?'✓ ':'')+'保護具',true],['tool',($('tool').checked?'✓ ':'')+'工具点検',true],['support',($('support').checked?'✓ ':'')+'材料・経路',true],A,S,C,E];
 if(p==='cut')return [['motor',state.motor?'スイッチ OFF':'スイッチ ON',true],['advance','切断を進める',state.motor&&state.spin>=.75],['report','中止・報告',true],['alignL','左に修正',true],['alignR','右に修正',true],C,E];
 if(p==='result')return [['again','再体験',true],['next','別の材料',true],E];return [A,S,C,E]}
function panel(){let a=controls(),token=[state.phase,state.job,state.holding,state.progress.toFixed(2),state.motor,state.offset,Math.floor(state.spin*10),vrHover,Math.floor(vrDwell*10),a.map(x=>x.join(':')).join('|')].join('|');if(token===vrToken)return;vrToken=token;let g=vrCtx;g.clearRect(0,0,900,480);g.fillStyle='#143649';g.fillRect(0,0,900,480);g.strokeStyle='#87a9ba';g.lineWidth=4;g.strokeRect(2,2,896,476);g.fillStyle='#ffd17d';g.font='bold 30px sans-serif';g.textAlign='left';g.fillText($('phase').textContent+' ／ '+dim().label,20,39);g.fillStyle='#e7f3f7';g.font='22px sans-serif';g.fillText(state.phase==='prepare'?(job().name+'　'+(state.holding?'運搬中':'資材を取りに行く')):('切断 '+Math.round(state.progress*100)+'%　'+$('motorStatus').textContent),20,73);g.fillText(state.phase==='prepare'?$('distance').textContent:'墨線からのずれ '+Math.round(state.offset*1000)+' mm（模式）',20,103);vrButtons=[];a.forEach(([id,label,on],i)=>{let x=20+(i%3)*287,y=120+Math.floor(i/3)*103,w=276,h=91;g.fillStyle=id===vrHover&&on?'#8f7137':on?'#254e60':'#2d4148';g.fillRect(x,y,w,h);g.strokeStyle='#7799a9';g.strokeRect(x,y,w,h);g.fillStyle=on?'#fff':'#a6b7be';g.textAlign='center';g.font='bold 25px sans-serif';g.fillText(label,x+w/2,y+54);if(on)vrButtons.push({id,x,y,w,h});if(on&&id===vrHover){g.fillStyle='#e9c16b';g.fillRect(x+3,y+h-7,(w-6)*clamp(vrDwell/.85,0,1),5)}});g.font='18px sans-serif';g.fillStyle='#bcd8e2';g.textAlign='center';g.fillText(vrMode==='quest'?'コントローラーで操作':'操作ボタンを約1秒見つめて選択',450,461);vrTexture.needsUpdate=true}
function panelHit(ray){let h=new T.Raycaster(ray.origin,ray.direction).intersectObject(vrPanel,false)[0];if(!h?.uv)return '';let x=h.uv.x*900,y=(1-h.uv.y)*480;return vrButtons.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)?.id||''}
function gaze(dt){if(vrFade>.08)return;if(vrMode==='quest'&&Array.from(xrSession?.inputSources||[]).some(s=>s.targetRayMode==='tracked-pointer'))return;let c=vrMode==='quest'&&renderer.xr.isPresenting?renderer.xr.getCamera():camera,p=new T.Vector3(),d=new T.Vector3();c.getWorldPosition(p);c.getWorldDirection(d);let id=panelHit(new T.Ray(p,d));if(id!==vrHover){vrHover=id;vrLatch='';vrDwell=0}else if(id){vrDwell+=dt;if(vrDwell>=.85&&id!==vrLatch){vrLatch=id;command(id)}}}
function renderVR(dt,pos,look){let pre=state.phase==='prepare',key=pre?[state.x,state.z].join('|'):state.phase==='cut'?'cut':state.phase;let z=pre?pos.z:1.15,x=pre?pos.x:-.50,eye=pre?1.60:1.48;if(key!==vrKey){vrKey=key;vrFade=.24;rig.position.set(x,eye-1.60,z);rig.rotation.set(0,pre?0:-.34,0)}vrFade=Math.max(0,vrFade-dt);vrVeil.visible=vrFade>0;vrVeil.material.opacity=vrFade*3.3;vrPanel.visible=true;panel();if(vrMode==='quest'){camera.position.set(0,0,0);camera.quaternion.identity();renderer.render(scene,camera);gaze(dt);return}camera.position.set(0,1.60,0);if(sensor){let q=sensorQuat();if(!sensorZero)sensorZero=q.clone().invert();camera.quaternion.copy(sensorZero).multiply(q)}else camera.quaternion.identity();scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);stereo.update(camera);let w=world.clientWidth,h=world.clientHeight;renderer.setScissorTest(true);renderer.setViewport(0,0,w/2,h);renderer.setScissor(0,0,w/2,h);renderer.render(scene,stereo.cameraL);renderer.setViewport(w/2,0,w/2,h);renderer.setScissor(w/2,0,w/2,h);renderer.render(scene,stereo.cameraR);renderer.setScissorTest(false);gaze(dt)}
function loop(t){let dt=clamp((t-frameTime)/1000,0,.06);frameTime=t;tick(dt);if(render3)updateScene(dt);else draw2();if(++frameN%3===0)refresh();if(!render3)requestAnimationFrame(loop)}
render3=make3();$('mode').textContent=render3?'一人称 3D・作業シミュレーション':'簡易表示（WebGL非対応）';reset();if(render3)makeVR();resize();window.addEventListener('resize',resize);if(render3&&renderer.setAnimationLoop)renderer.setAnimationLoop(loop);else requestAnimationFrame(loop);
})();
