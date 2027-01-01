
(()=>{const THREE=window.THREE,GLTFLoader=window.GLTFLoader,$=s=>document.querySelector(s);
const coll=JSON.parse($('#collision').textContent),surfaces=coll.surfaces,barriers=coll.barriers;
const clamp=THREE.MathUtils.clamp,keys=new Set();
let renderer,scene,camera,model,ambient,moon,worklight,filllight,body,boots=[],floor='A',mode='walk',active=false,locked=false,drag=null,joy={x:0,y:0},joyID=null,low=false,night=true;
let displayUnavailable='';
let training='menu',quizIndex=0,quizScore=0,quizContext='',completedSafe=false,routeSeen=false;
let px=-9.1,py=0,foot=162,yaw=0,pitch=-.08,grounded=true,vertical=0,fallOrigin=162,driftX=0,driftY=0,walking=false,stepPhase=0,currentSurface='deck',fallTime=0,fallingVisual=false,elapsed=0;
const eye=1.63, radius=.115, gravity=9.81, terminal=54, speed=1.42;
let impactState=null,fallEntryYaw=0,fallEntryPitch=0,stepTravel=0,walkIndex=0,skyTex={},envTex={},cityGlows,postScene,postCam,postQuad,renderTarget;
let orbitTarget=new THREE.Vector3(0,149,0),orbitSph=new THREE.Spherical(62,1.10,-.9),timePrev=performance.now(),acc=0,roof=coll.top;

// Sound-generated wind, isolated footstep variations, descent rush and contact cue.
let audioCtx=null,audioMaster=null,windGain=null,fallGain=null,windSource=null,fallSource=null,buffers={},audioReady=false,soundOn=true,audioLoading=null;
const assetNames=["fall_air_rush", "landing_camera_thump", "step_concrete_01", "step_concrete_02", "step_concrete_03", "step_steel_01", "step_steel_02", "step_steel_03", "wind_rooftop_loop"];
function bytes(b64){let b=atob(b64),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a.buffer}
async function ensureAudio(){
 if(!soundOn)return;
 try{
  if(!audioCtx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;audioCtx=new AC();audioMaster=audioCtx.createGain();audioMaster.gain.value=.7;audioMaster.connect(audioCtx.destination);windGain=audioCtx.createGain();windGain.gain.value=0;windGain.connect(audioMaster);fallGain=audioCtx.createGain();fallGain.gain.value=0;fallGain.connect(audioMaster)}
  if(audioCtx.state==='suspended')await audioCtx.resume();
  if(!audioLoading){audioLoading=Promise.all(assetNames.map(async k=>{const response=await fetch('training-audio/'+k+'.mp3');if(!response.ok)throw new Error('Audio '+k+' '+response.status);buffers[k]=await audioCtx.decodeAudioData(await response.arrayBuffer());})).then(()=>{audioReady=true;startWind();}).catch(e=>{console.warn('Audio decode unavailable',e);audioReady=false;});}
  await audioLoading;startWind();
 }catch(e){console.warn('Audio unavailable',e)}
}
function startWind(){if(windSource||!audioReady)return;windSource=audioCtx.createBufferSource();windSource.buffer=buffers.wind_rooftop_loop;windSource.loop=true;windSource.connect(windGain);windSource.start();}
function stopFallSound(){if(fallSource){try{fallSource.stop()}catch{}fallSource=null;}if(fallGain&&audioCtx)fallGain.gain.setTargetAtTime(0,audioCtx.currentTime,.08);}
function soundStep(surface,v){if(!audioReady||!soundOn)return;const type=(surface==='beam'||surface==='metal')?'steel':'concrete';walkIndex=(walkIndex+1)%3;const name='step_'+type+'_0'+(walkIndex+1);const s=audioCtx.createBufferSource(),g=audioCtx.createGain();s.buffer=buffers[name];s.playbackRate.value=.92+Math.random()*.15;g.gain.value=v<.8?.29:.43;s.connect(g);g.connect(audioMaster);s.start();}
function startFallSound(height){
 if(!audioReady||!soundOn)return;stopFallSound();
 const s=audioCtx.createBufferSource();s.buffer=buffers.fall_air_rush;const expected=Math.max(.4,Math.sqrt(2*Math.max(.5,height)/gravity));s.playbackRate.value=THREE.MathUtils.clamp(s.buffer.duration/expected,.82,1.9);s.connect(fallGain);fallGain.gain.value=.12;s.start();fallSource=s;
}
function contactSound(){stopFallSound();if(!audioReady||!soundOn)return;let s=audioCtx.createBufferSource(),g=audioCtx.createGain();s.buffer=buffers.landing_camera_thump;g.gain.value=.65;s.connect(g);g.connect(audioMaster);s.start();}
function tickAudio(){
 if(!audioReady||!audioCtx)return;let t=audioCtx.currentTime;
 audioMaster.gain.setTargetAtTime(soundOn?.73:0,t,.06);
 let gain=active&&mode==='walk'?(grounded&&!impactState?(.10+.30*THREE.MathUtils.clamp(foot/roof,0,1)):.045):0;
 if(impactState)gain=.025;
 windGain.gain.setTargetAtTime(gain,t,.22);
 if(fallSource&&!grounded){fallGain.gain.setTargetAtTime(.19+.57*THREE.MathUtils.clamp(Math.abs(vertical)/54,0,1),t,.12);}
}
function toggleSound(){soundOn=!soundOn;$('#sound').textContent=soundOn?'音声 ON':'音声 OFF';if(soundOn)ensureAudio();}
function isLocked(){return active&&(!grounded||!!impactState)}
function setLockUI(){const lock=isLocked();for(const name of ['day','night','overview','location','go','reset','viewBtn','lookdown','sway','low','glow','menu','sound'])$('#'+name).disabled=lock;const guided=training==='observe'||training==='safe';for(const name of ['location','go','overview','viewBtn'])$('#'+name).disabled=lock||guided;$('#taskBtn').disabled=lock;$('#fallhint').hidden=!lock;$('#joy').style.opacity=lock?.25:1;$('#crosshair').style.opacity=lock?0:1;$('#fallhint').textContent=impactState?'接地・自動停止':'落下中・操作ロック';}

function elem(tag,txt){const e=document.createElement(tag);e.textContent=txt;return e}
function showCard(title,description,primary,callback,secondary=null,cb2=null,result=null){$('#abort').hidden=true;$('#trainbar').hidden=true;let el=$('#overlay');el.innerHTML='';let a=document.createElement('article');a.className='card';a.append(elem('h2',title));if(result){let e=elem('div',result);e.className='result';a.append(e)}a.append(elem('p',description));let w=elem('p','これは画面上の仮想体験です。実際の現場で無防護の梁上を歩く行為は推奨しません。');w.className='warning';a.append(w);if(primary){const b=elem('button',primary);b.onclick=callback;a.append(b)}if(secondary){const b=elem('button',secondary);b.className='secondary';b.onclick=cb2;a.append(b)}el.append(a);el.hidden=false;active=false;keys.clear();clearJoy();setLockUI();if(document.pointerLockElement)document.exitPointerLock();}

function trainingCard(kicker,title,description){
 const el=$('#overlay');el.innerHTML='';const a=document.createElement('article');a.className='card training';
 const k=elem('div',kicker);k.className='eyebrow';a.append(k,elem('h2',title),elem('p',description));el.append(a);el.hidden=false;active=false;keys.clear();clearJoy();drag=null;stopFallSound();if(document.pointerLockElement)document.exitPointerLock();$('#trainbar').hidden=true;$('#abort').hidden=true;setLockUI();return a;
}
function choose(a,title,desc,fn,cls=''){
 const b=elem('button',title);b.className='choice '+cls;
 if(desc)b.append(elem('small',desc));b.onclick=fn;a.append(b);return b;
}
function addSource(a){
 const div=elem('div','参考：');div.className='source';
 for(const [name,url] of [['厚生労働省 労働安全衛生規則 第518・519条','https://www.mhlw.go.jp/web/t_doc?dataId=74003000&dataType=0&pageNo=9'],['建設業の災害防止チェックリスト','https://anzeninfo.mhlw.go.jp/information/rf_kensetu.pdf']]){
  const link=elem('a',name);link.href=url;link.target='_blank';link.rel='noopener noreferrer';div.append(link,document.createElement('br'));
 }a.append(div);
}
function returnLots(){if(window.parent!==window){window.parent.postMessage({type:'steel-return-lots'},location.origin)}else{location.assign('../polytech-bunjo-walk/#map')}}
function intro(){
 training='menu';impactState=null;grounded=true;vertical=0;$('#dark').style.opacity=0;$('#fallhint').hidden=true;
 if(displayUnavailable){
   const a=trainingCard('職業訓練用｜高所作業','確認問題モード',displayUnavailable+' 3D体験は利用できませんが、仮想現場の画像と確認問題で学習できます。');
   const img=document.createElement('img');img.src='../polytech-bunjo-walk/bonus/SteelCrossing_Tour.jpg?v=41';img.alt='鉄骨と作業床の仮想モデル全景';img.style.cssText='width:100%;max-height:240px;object-fit:contain;border-radius:4px;margin-bottom:8px';a.append(img);
   choose(a,'危険予知・確認問題へ','高所の危険箇所と立入中止・報告の判断。',()=>startQuiz('3D体験なし・確認問題'),'primaryChoice');
   choose(a,'もう一度3D表示を試す',null,()=>location.reload());
   choose(a,'足場の危険体験','枠組足場・くさび緊結式足場の点検と危険予知。',()=>location.assign('scaffold/'));choose(a,'分譲地に戻る',null,returnLots);addSource(a);return;
 }
 const a=trainingCard('職業訓練用｜高所作業','危険体験を選択','目的：高所の危険要因を発見し、危険箇所へ入らず、適切な安全措置や報告を判断できるようになる。');
 choose(a,'危険予知（KYT）','無防護の梁・開口と手すり付き通路を見比べ、進む前に判断する。',()=>beginTraining('observe'),'primaryChoice');
 choose(a,'安全通路の確認','保護された通路を確認しながら東側の作業床へ移動する。',()=>beginTraining('safe'));
 choose(a,'墜落の仮想体験（任意）','高所から踏み外した場合の視点・落下を体験する。中止可能。',fallConsent,'dangerChoice');
 choose(a,'自由見学・全景','昼夜の切替、地点移動、全景表示。徒歩では危険箇所で停止する。',()=>beginTraining('free'));
 choose(a,'足場の危険体験','枠組足場・くさび緊結式足場の点検と危険予知。',()=>location.assign('scaffold/'));choose(a,'分譲地に戻る',null,returnLots);
 const note=elem('p','実作業や法定の安全衛生教育に代わるものではありません。高所表現が苦手な方は墜落体験を選ばず、指導員の説明を受けてください。');note.className='smallnote';a.append(note);addSource(a);
}
function fallConsent(){
 const a=trainingCard('任意の体験','落下表現について','実際の事故を再現するものではありません。一人称の高所・落下・接地表現と音があります。体調や気分に合わせて、いつでも中止できます。');
 const label=document.createElement('label');label.className='setting';const cb=document.createElement('input');cb.type='checkbox';cb.checked=$('#low').checked;cb.onchange=()=>$('#low').checked=cb.checked;label.append(cb,elem('span','落下中の視点変化を軽減する（推奨）'));a.append(label);
 const soundLabel=document.createElement('label');soundLabel.className='setting';const sc=document.createElement('input');sc.type='checkbox';sc.checked=soundOn;sc.onchange=()=>{soundOn=sc.checked;$('#sound').textContent=soundOn?'音声 ON':'音声 OFF';};soundLabel.append(sc,elem('span','音を使用する'));a.append(soundLabel);
 choose(a,'体験を始める','画面内のみ。現実の無防護の梁上を移動しない。',()=>beginTraining('fall'),'dangerChoice');
 choose(a,'墜落体験をせず確認問題へ',null,()=>startQuiz('墜落防止を確認（体験省略）'));choose(a,'メニューへ戻る',null,intro);
}
function beginTraining(which){
 training=which;completedSafe=false;routeSeen=false;lighting(which==='free'?night:false);
 start(which==='safe'?'safe':'A');
 if(which==='free')setOrbit(true);
 $('#abort').hidden=false;updateTask();
}
function updateTask(){
 const box=$('#trainbar');box.hidden=!active||training==='free'||training==='menu';
 const texts={
  observe:['危険予知（KYT）','作業床から周囲を確認してください。無防護の梁と手すり付き通路を比較します。','危険箇所を判断する'],
  safe:['安全通路の確認','前方の通路を確認し、手すりのある経路で東側の作業床へ移動します。','移動を中止して確認問題へ'],
  fall:['任意の墜落体験','落下・高所の視点表現があります。負担を感じたらすぐ中止してください。','体験を省略して確認問題へ']
 };
 if(texts[training]){const [title,body,button]=texts[training];$('#taskTitle').textContent=title;$('#taskText').textContent=body;$('#taskBtn').textContent=button}
}
function abortTraining(){active=false;keys.clear();clearJoy();drag=null;stopFallSound();impactState=null;grounded=true;vertical=0;$('#dark').style.opacity=0;intro();}
function startQuiz(context){quizContext=context;quizIndex=0;quizScore=0;showQuestion();}
const quiz=[
 {q:'無防護の鉄骨と手すり付き通路がある。どのように行動する？',options:['無防護の鉄骨で距離を短縮する','通行可能な指定通路と安全設備を確認する','同僚が通れた鉄骨なら自分も渡る'],correct:1,msg:'無防護の梁を横断するのではなく、通行を許可された通路と安全設備を確認します。危険が残る場合は進入しません。'},
 {q:'通行経路の手すりが取り外されていた。最初にどうする？',options:['注意してそのまま通過する','自分だけで手すりを取り付ける','立入りを中止し、危険箇所を指導員・責任者へ報告する'],correct:2,msg:'危険箇所への立入りを避け、関係者へ伝え、必要な措置が講じられてから作業します。'},
 {q:'高所作業の墜落防止で優先して確認するものは？',options:['作業床や端部・開口部の防護が確保されているか','高所作業に慣れているか','急いで作業ができるか'],correct:0,msg:'作業床の確保や作業床端・開口部の囲い、手すり、覆い等が重要です。必要な墜落防止措置は作業条件に応じて確認します。'}
];
function showQuestion(){
 const q=quiz[quizIndex];const a=trainingCard('確認問題 '+(quizIndex+1)+' / '+quiz.length,q.q,quizContext);
 const buttons=q.options.map((o,i)=>choose(a,o,null,()=>{
  for(const b of buttons)b.disabled=true;
  const correct=i===q.correct;if(correct)quizScore++;
  const f=elem('div',(correct?'正解：':'確認しましょう：')+q.msg);f.className='feedback'+(correct?'':' wrong');a.append(f);
  choose(a,quizIndex===quiz.length-1?'結果を確認':'次の問題',null,()=>{quizIndex++;if(quizIndex===quiz.length)showSummary();else showQuestion()},'primaryChoice');
 }));
 choose(a,'メニューへ戻る',null,intro);addSource(a);
}
function showSummary(){
 const a=trainingCard('振り返り','学習結果',quizContext);
 let r=elem('div','正解 '+quizScore+' / '+quiz.length+' 問');r.className='summary';a.append(r);
 a.append(elem('p',quizScore===quiz.length?'危険箇所への立入中止と、安全設備の確認・報告について理解を確認できました。':'不正解だった項目を指導員と振り返りましょう。実際の現場では判断に迷うときは作業を中止し、確認します。'));
 choose(a,'もう一度確認問題',null,()=>startQuiz(quizContext),'primaryChoice');choose(a,'メニューへ',null,intro);addSource(a);
}
function intercepted(){
 const a=trainingCard('危険箇所で停止','立ち入る前に判断','この先には、無防護の梁または作業床外の危険箇所があります。仮想の学習モードが移動を停止しました。');
 choose(a,'危険を報告し確認問題へ',null,()=>startQuiz('危険箇所への立入りを中止'),'primaryChoice');
 choose(a,'安全な位置からやり直す',null,()=>beginTraining(training));choose(a,'メニューへ',null,intro);
}
function safeComplete(){
 completedSafe=true;
 const a=trainingCard('安全通路の確認','東側の作業床に到達','手すり付き通路を通って移動できました。このモデル上の安全通路の比較体験です。現場では通行許可と設備の点検状況も確認してください。');
 choose(a,'確認問題へ',null,()=>startQuiz('手すり付き通路の比較・移動完了'),'primaryChoice');choose(a,'メニューへ',null,intro);addSource(a);
}
function clearJoy(){joy.x=joy.y=0;$('#knob').style.transform='translate(-50%,-50%)';joyID=null;}
function support(x,y,lim){let best=null;for(const s of surfaces){if(s[4]<=lim+.0001&&x>=s[0]&&x<=s[1]&&y>=s[2]&&y<=s[3]&&(!best||s[4]>best[4]+.0001||(Math.abs(s[4]-best[4])<.0001&&(s[5]==='deck'||(s[5]==='metal'&&best[5]==='beam')))))best=s;}return best;}
function blocked(x,y,h){for(const b of barriers){if(h<b[5]-.035&&h+eye>b[4]+.03&&x>b[0]-radius&&x<b[1]+radius&&y>b[2]-radius&&y<b[3]+radius)return true;}return false;}
function reposition(where){stopFallSound();impactState=null;stepTravel=0;floor=where;mode='walk';grounded=true;vertical=0;fallOrigin=roof;fallTime=0;fallingVisual=false;walking=false;driftX=driftY=0;stepPhase=0;
  if(where==='A'){px=-9.1;py=0;foot=roof;yaw=0;pitch=-.14}
  if(where==='B'){px=9.1;py=0;foot=roof;yaw=Math.PI;pitch=-.14}
  if(where==='safe'){px=-9.2;py=6;foot=roof;yaw=0;pitch=-.10}
  if(where==='lower'){px=-10;py=-2;foot=roof-3.6;yaw=0;pitch=-.10}
  if(where==='ground'){px=0;py=-13;foot=.09;yaw=Math.PI/2;pitch=.32}
  currentSurface=where==='ground'?'ground':'deck';$('#viewBtn').textContent='全景を見る';$('#overview').classList.remove('active');$('#crosshair').style.display='block';$('#location').value=where;$('#dark').style.opacity=0;$('#overlay').hidden=true;keys.clear();clearJoy();active=true;$('#abort').hidden=false;setLockUI();updateUI();updateCam();updateTask();
}
function start(where){ensureAudio();reposition(where)}
function setOrbit(on){if(isLocked())return;mode=on?'orbit':'walk';keys.clear();clearJoy();active=true;$('#overlay').hidden=true;$('#viewBtn').textContent=on?'一人称へ戻る':'全景を見る';$('#overview').classList.toggle('active',on);$('#crosshair').style.display=on?'none':'block';if(body)body.visible=!on;updateCam();}
function moveHoriz(dx,dy){let nx=clamp(px+dx,-27,27),ny=clamp(py+dy,-21,21);if(!blocked(nx,py,foot))px=nx;if(!blocked(px,ny,foot))py=ny;}
function endFall(distance,landing){
 grounded=true;vertical=0;walking=false;fallingVisual=false;keys.clear();clearJoy();
 impactState={distance,landing,t:performance.now(),shown:false,roll:1.18};contactSound();
 $('#dark').style.opacity=$('#low').checked?.65:0;
 setLockUI();updateCam();updateUI();
}
function resultAfterContact(){
 if(!impactState||impactState.shown)return;impactState.shown=true;
 const {distance,landing}=impactState;
 $('#dark').style.opacity=$('#low').checked?.88:.18;
 const a=trainingCard('仮想墜落｜終了','落下距離 '+distance.toFixed(1)+' m',(landing==='ground'||foot<.2)?'仮想モデル上で地上に到達しました。':'仮想モデル上で下層構造に到達しました。');
 a.append(elem('p','この値はシミュレーション内の結果であり、実際の傷害や事故結果を予測するものではありません。危険な箇所への立入りを避け、必要な措置を確認しましょう。'));
 choose(a,'確認問題へ',null,()=>startQuiz('仮想墜落の振り返り'),'primaryChoice');choose(a,'メニューへ戻る',null,intro);addSource(a);
}
function step(dt){
 if(!active||mode!=='walk'||impactState)return;
 const forward=(keys.has('w')||keys.has('arrowup')?1:0)-(keys.has('s')||keys.has('arrowdown')?1:0)+joy.y;
 const right=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0)+joy.x;
 const l=Math.max(1,Math.hypot(forward,right)),v=keys.has('shift')?.58:speed;
 const dx=(Math.cos(yaw)*forward+Math.sin(yaw)*right)/l*v,dy=(Math.sin(yaw)*forward-Math.cos(yaw)*right)/l*v;
 if(grounded){
  let oldX=px,oldY=py;moveHoriz(dx*dt,dy*dt);let moved=Math.hypot(px-oldX,py-oldY);walking=moved>.0005;
  if(walking){stepPhase+=moved*5.5;stepTravel+=moved;}
  const s=support(px,py,foot+.235);
  if((training==='observe'||training==='safe'||training==='free')&&(!s||s[4]<foot-.21||s[5]==='beam'||(training==='observe'&&px>-7.05))){px=oldX;py=oldY;intercepted();return;}
  if(s&&s[4]>=foot-.21){
   foot=s[4];currentSurface=s[5];vertical=0;
   if(training==='safe'&&s[5]==='metal')routeSeen=true;
   if(training==='safe'&&routeSeen&&px>=8&&py>=5.35&&py<=6.65){safeComplete();return;}
   const spacing=v<.8?.37:.64;if(stepTravel>=spacing){stepTravel%=spacing;soundStep(currentSurface,v);}
  }else {
   grounded=false;fallOrigin=foot;fallTime=0;vertical=0;driftX=dx;driftY=dy;walking=false;stepTravel=0;
   fallEntryYaw=yaw;fallEntryPitch=pitch;keys.clear();clearJoy();if(document.pointerLockElement)document.exitPointerLock();setLockUI();
   const lower=support(px,py,foot-.05);startFallSound(foot-(lower?lower[4]:0));
  }
 }else{
  fallTime+=dt;driftX*=Math.exp(-.38*dt);driftY*=Math.exp(-.38*dt);moveHoriz(driftX*dt,driftY*dt);
  let old=foot;vertical=Math.max(-terminal,vertical-gravity*dt);foot+=vertical*dt;
  let s=support(px,py,old+.0001);
  if(s&&foot<=s[4]+.0001){foot=s[4];let distance=Math.max(0,fallOrigin-foot);grounded=true;currentSurface=s[5];vertical=0;if(distance>.70){endFall(distance,s[5]);return;}stopFallSound();setLockUI();}
  if(foot<-.02){foot=0;endFall(fallOrigin,'ground');return;}
 }
}
function updateCam(){
 if(mode==='orbit'){camera.up.set(0,1,0);camera.position.copy(orbitTarget).add(new THREE.Vector3().setFromSpherical(orbitSph));camera.lookAt(orbitTarget);if(body)body.visible=false;return;}
 if(impactState){
  let t=(performance.now()-impactState.t)/1000,sh=$('#low').checked?0:Math.exp(-t*10)*.028*Math.sin(t*56);
  camera.up.set(0,1,0);camera.position.set(px+sh,foot+.038+Math.abs(sh)*.15,-py);
  camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.cos(fallEntryYaw),.035,-Math.sin(fallEntryYaw))));
  camera.rotateZ($('#low').checked?0:impactState.roll*(1-Math.exp(-t*16)));
  if(body)body.visible=false;
  if(t>1.15&&active)resultAfterContact();
  return;
 }
 let bob=grounded&&walking&&$('#sway').checked?Math.sin(stepPhase*2)*.022:0;
 let camEye=eye,camYaw=yaw,camPitch=pitch,roll=0;
 if(!grounded){
  let s=support(px,py,foot+.001),remain=s?foot-s[4]:foot;
  camEye=Math.max(.038,eye*THREE.MathUtils.smoothstep(remain,0,5));
  let blend=1-Math.exp(-fallTime*1.9);camYaw=$('#low').checked?fallEntryYaw:fallEntryYaw+.10*Math.sin(fallTime*1.3)*blend;
  camPitch=$('#low').checked?fallEntryPitch:THREE.MathUtils.lerp(fallEntryPitch,-1.14,blend);
  if(!$('#low').checked){roll=.18*Math.sin(fallTime*1.8)+Math.min(.32,fallTime*.045);}
 }
 camera.up.set(0,1,0);camera.position.set(px,foot+camEye+bob,-py);const cp=Math.cos(camPitch);
 camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.cos(camYaw)*cp,Math.sin(camPitch),-Math.sin(camYaw)*cp)));if(roll)camera.rotateZ(roll);
 if(body){body.visible=grounded||camEye>.50;body.position.set(px,foot,-py);body.rotation.y=yaw-Math.PI/2;for(let i=0;i<boots.length;i++)boots[i].position.z=-.04+(walking?Math.sin(stepPhase+i*Math.PI)*.085:0)}
}
function updateUI(){
 if(mode==='orbit'){$('#status').textContent='全景表示';$('#drop').classList.remove('visible');return;}
 let h=Math.max(0,foot);$('#height').textContent=h.toFixed(1);let drop=fallOrigin-foot;
 const status=impactState?'接地・停止':!grounded?'落下中':currentSurface==='beam'?'鉄骨上':foot<1?'地上':'作業床・通路';$('#status').textContent=status;$('#dot').classList.toggle('danger',!!impactState||!grounded||currentSurface==='beam');
 const dropping=!grounded&&drop>.05;$('#drop').classList.toggle('visible',dropping);
 if(dropping)$('#drop').textContent='降下 '+drop.toFixed(1)+'m　'+Math.abs(vertical).toFixed(1)+'m/s';
 if(dropping&&$('#low').checked)$('#dark').style.opacity=Math.min(.86,drop/.8);
 else if(dropping)$('#dark').style.opacity=0;
 else if(active&&!impactState)$('#dark').style.opacity=0;
 setLockUI();
}
function makeSky(isNight){
 const can=document.createElement('canvas');can.width=1024;can.height=512;let c=can.getContext('2d'),gr=c.createLinearGradient(0,0,0,512);
 if(isNight){gr.addColorStop(0,'#080e1a');gr.addColorStop(.32,'#13213a');gr.addColorStop(.47,'#32415a');gr.addColorStop(.50,'#55515b');gr.addColorStop(.58,'#222c3f');gr.addColorStop(1,'#070b12');}
 else{gr.addColorStop(0,'#405a8a');gr.addColorStop(.25,'#7baed8');gr.addColorStop(.49,'#d5e3e6');gr.addColorStop(.58,'#b2c2c4');gr.addColorStop(1,'#788181')}
 c.fillStyle=gr;c.fillRect(0,0,1024,512);
 if(isNight){
  let k=713;const r=()=>{k=(1664525*k+1013904223)>>>0;return k/4294967296}
  for(let i=0;i<140;i++){c.fillStyle='rgba(210,224,249,'+(r()*.25+.08)+')';c.fillRect(r()*1024,r()*166,.7+r()*.7,.7+r()*.7)}
  let moon=c.createRadialGradient(730,98,0,730,98,19);moon.addColorStop(0,'rgba(220,235,255,.97)');moon.addColorStop(.14,'rgba(206,223,252,.8)');moon.addColorStop(.28,'rgba(171,197,227,.14)');moon.addColorStop(1,'rgba(151,178,210,0)');c.fillStyle=moon;c.fillRect(703,71,54,54);
 }
 const t=new THREE.CanvasTexture(can);t.colorSpace=THREE.SRGBColorSpace;t.mapping=THREE.EquirectangularReflectionMapping;return t;
}
function initEnvironments(){
 let pm=new THREE.PMREMGenerator(renderer);pm.compileEquirectangularShader();
 for(const n of [true,false]){skyTex[n]=makeSky(n);envTex[n]=pm.fromEquirectangular(skyTex[n]).texture}pm.dispose();
}
function makeCityGlow(){
 const can=document.createElement('canvas');can.width=64;can.height=64;let c=can.getContext('2d'),g=c.createRadialGradient(32,32,0,32,32,31);g.addColorStop(0,'rgba(255,216,142,.60)');g.addColorStop(.25,'rgba(255,181,83,.28)');g.addColorStop(.65,'rgba(255,143,48,.075)');g.addColorStop(1,'rgba(255,120,30,0)');c.fillStyle=g;c.fillRect(0,0,64,64);
 let texture=new THREE.CanvasTexture(can);texture.colorSpace=THREE.SRGBColorSpace;
 let pos=[];for(let x of [-96,-48,48,96])for(let y=-144;y<=144;y+=16){pos.push([x+5.4,y],[x-5.4,y+8])}
 for(let y of [-96,-48,48,96])for(let x=-144;x<=144;x+=24)pos.push([x,y-5.3]);
 let geom=new THREE.PlaneGeometry(11,11);geom.rotateX(-Math.PI/2);let mat=new THREE.MeshBasicMaterial({map:texture,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.68,toneMapped:false});let m=new THREE.InstancedMesh(geom,mat,pos.length),tmp=new THREE.Object3D();
 pos.forEach(([x,y],i)=>{tmp.position.set(x,.065,-y);tmp.updateMatrix();m.setMatrixAt(i,tmp.matrix);});scene.add(m);cityGlows=m;
}
function initPost(){
 if(!renderer.extensions.has('EXT_color_buffer_float'))return;
 renderTarget=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:true});
 postScene=new THREE.Scene();postCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
 const mat=new THREE.ShaderMaterial({uniforms:{tex:{value:renderTarget.texture},pixel:{value:new THREE.Vector2(1,1)},glow:{value:.72}},vertexShader:'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`
 varying vec2 vUv; uniform sampler2D tex; uniform vec2 pixel; uniform float glow;
 vec3 bright(vec2 uv){vec3 c=texture2D(tex,uv).rgb;return max(c-vec3(.82),vec3(0.));}
 void main(){vec3 base=texture2D(tex,vUv).rgb; vec3 b=bright(vUv)*.13;
 b+=(bright(vUv+vec2(4.,0.)*pixel)+bright(vUv-vec2(4.,0.)*pixel)+bright(vUv+vec2(0.,4.)*pixel)+bright(vUv-vec2(0.,4.)*pixel))*.086;
 b+=(bright(vUv+vec2(8.,8.)*pixel)+bright(vUv+vec2(-8.,8.)*pixel)+bright(vUv+vec2(8.,-8.)*pixel)+bright(vUv-vec2(8.,8.)*pixel))*.062;
 b+=(bright(vUv+vec2(17.,0.)*pixel)+bright(vUv-vec2(17.,0.)*pixel)+bright(vUv+vec2(0.,17.)*pixel)+bright(vUv-vec2(0.,17.)*pixel))*.045;
 gl_FragColor=vec4(base+b*glow,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,depthWrite:false,depthTest:false,toneMapped:true});
 postQuad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat);postScene.add(postQuad);
}
function resize(){let v=$('#viewport');if(!renderer)return;camera.aspect=v.clientWidth/v.clientHeight;camera.updateProjectionMatrix();renderer.setSize(v.clientWidth,v.clientHeight,false);if(renderTarget){let size=renderer.getDrawingBufferSize(new THREE.Vector2());renderTarget.setSize(size.x,size.y);postQuad.material.uniforms.pixel.value.set(1/size.x,1/size.y)}}
function renderFrame(){
 if(night&&renderTarget&&$('#glow').checked){
  renderer.setRenderTarget(renderTarget);renderer.render(scene,camera);renderer.setRenderTarget(null);renderer.render(postScene,postCam);
 }else renderer.render(scene,camera);
}
function lighting(isNight){
 night=isNight;$('#day').classList.toggle('active',!night);$('#night').classList.toggle('active',night);
 scene.background=skyTex[night]||new THREE.Color(night?0x26354c:0xb8d3e4);scene.environment=envTex[night]||null;scene.fog.color.set(night?0x29374d:0xb8d3e4);scene.fog.near=night?105:160;scene.fog.far=night?450:620;
 ambient.color.set(night?0x9aafcf:0xf3f9ff);ambient.groundColor.set(night?0x333b52:0xa7a48d);ambient.intensity=night?.67:1.45;
 moon.color.set(night?0xaac2f1:0xffebcf);moon.intensity=night?1.43:2.25;worklight.intensity=night?65:0;filllight.intensity=night?45:0;renderer.toneMappingExposure=night?1.04:1.18;renderer.shadowMap.needsUpdate=true;
 if(cityGlows)cityGlows.visible=night;
 if(model)model.traverse(o=>{if(o.isMesh){let m=o.material;const name=m.name;if(name.includes('window_lit')||name.includes('nightlight')){
 let hot=name.includes('dim')?.75:name.includes('amber')?1.45:name.includes('nightlight')?3.5:1.7;m.emissiveIntensity=night?hot:.08;
 }if(m.envMapIntensity!==undefined)m.envMapIntensity=night?.78:1.15;}});
}
function toggleOverview(){setOrbit(mode!=='orbit')}
function setupControls(){
 const canvas=renderer.domElement;
 const look=(dx,dy)=>{if(isLocked())return;if(mode==='orbit'){orbitSph.theta-=dx*.005;orbitSph.phi=clamp(orbitSph.phi-dy*.005,.15,1.6)}else{yaw-=dx*.004;pitch=clamp(pitch-dy*.004,-1.52,1.43)}};
 canvas.addEventListener('pointerdown',e=>{if(!active||isLocked())return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,travel:0,type:e.pointerType};canvas.setPointerCapture(e.pointerId)});
 canvas.addEventListener('pointermove',e=>{if(!active||isLocked())return;if(document.pointerLockElement===canvas){look(e.movementX,e.movementY);return}if(drag&&drag.id===e.pointerId){let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.travel+=Math.hypot(dx,dy);drag.x=e.clientX;drag.y=e.clientY;look(dx,dy);}});
 canvas.addEventListener('pointerup',e=>{if(drag&&drag.travel<4&&drag.type==='mouse'&&mode==='walk'&&active&&!isLocked()){try{let p=canvas.requestPointerLock();if(p?.catch)p.catch(()=>{})}catch{}}drag=null});canvas.addEventListener('pointercancel',()=>drag=null);
 canvas.addEventListener('wheel',e=>{if(mode==='orbit'){e.preventDefault();orbitSph.radius=clamp(orbitSph.radius*Math.exp(Math.sign(e.deltaY)*.10),15,200)}},{passive:false});
 document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===canvas;});
 window.addEventListener('keydown',e=>{let k=e.key.toLowerCase();if(active&&!isLocked()&&['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright','shift'].includes(k)&&!(e.target instanceof HTMLSelectElement)){e.preventDefault();keys.add(k)}});window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{keys.clear();clearJoy()});
 let j=$('#joy');function joyMove(e){let r=j.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,len=Math.hypot(x,y),m=Math.min(r.width*.36,len);if(len>0){joy.x=x/len*m/(r.width*.36);joy.y=-y/len*m/(r.width*.36);$('#knob').style.transform='translate(calc(-50% + '+x/len*m+'px),calc(-50% + '+y/len*m+'px))';}}
 j.addEventListener('pointerdown',e=>{if(isLocked())return;e.preventDefault();joyID=e.pointerId;j.setPointerCapture(joyID);joyMove(e)});j.addEventListener('pointermove',e=>{if(!isLocked()&&e.pointerId===joyID)joyMove(e)});for(let a of ['pointerup','pointercancel','lostpointercapture'])j.addEventListener(a,clearJoy);
 $('#sound').onclick=toggleSound;$('#night').onclick=()=>lighting(true);$('#day').onclick=()=>lighting(false);$('#overview').onclick=toggleOverview;$('#viewBtn').onclick=toggleOverview;$('#lookdown').onclick=()=>{if(mode==='orbit')setOrbit(false);pitch=-1.32};$('#go').onclick=()=>reposition($('#location').value);$('#reset').onclick=()=>reposition(training==='safe'?'safe':'A');$('#abort').onclick=abortTraining;$('#taskBtn').onclick=()=>training==='observe'?startQuiz('危険予知の判断'):startQuiz(training==='safe'?'安全通路の確認（移動を中止）':'墜落防止を確認（体験省略）');$('#menu').onclick=()=>$('#panel').classList.toggle('closed');if(!matchMedia('(max-width:760px),(pointer:coarse)').matches)$('#panel').classList.remove('closed');
}
function addBody(){body=new THREE.Group();let shoeMat=new THREE.MeshStandardMaterial({color:0x374049,roughness:.83}),soleMat=new THREE.MeshStandardMaterial({color:0x11151a,roughness:.9}),pantMat=new THREE.MeshStandardMaterial({color:0x29384e,roughness:1});
 for(let i=0;i<2;i++){let g=new THREE.Group();g.position.x=(i-.5)*.205;let shoe=new THREE.Mesh(new THREE.BoxGeometry(.16,.11,.27),shoeMat);shoe.position.set(0,.075,-.015);g.add(shoe);let toe=new THREE.Mesh(new THREE.SphereGeometry(.08,12,6),shoeMat);toe.scale.set(1,.7,1.2);toe.position.set(0,.075,-.14);g.add(toe);let sole=new THREE.Mesh(new THREE.BoxGeometry(.164,.028,.29),soleMat);sole.position.set(0,.025,-.03);g.add(sole);for(let k=0;k<3;k++){let lace=new THREE.Mesh(new THREE.BoxGeometry(.082,.013,.014),soleMat);lace.position.set(0,.135,-.035+k*.032);g.add(lace)}let leg=new THREE.Mesh(new THREE.CylinderGeometry(.057,.069,.17,14),pantMat);leg.position.set(0,.19,.065);g.add(leg);body.add(g);boots.push(g)}
 scene.add(body);}
function init(){
 try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});}catch(e){displayUnavailable='この端末では3D表示（WebGL）を開始できませんでした。3D体験にはWebGL対応のブラウザとグラフィック機能が必要です。';intro();return;}
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;$('#viewport').prepend(renderer.domElement);
 scene=new THREE.Scene();scene.background=new THREE.Color(0x1b2a42);scene.fog=new THREE.Fog(0x1b2a42,95,350);camera=new THREE.PerspectiveCamera(74,1,.02,900);
 ambient=new THREE.HemisphereLight(0x91b3e7,0x3d4a5c,1.1);scene.add(ambient);moon=new THREE.DirectionalLight(0xb0c9ee,1.05);moon.position.set(-45,210,20);moon.target.position.set(0,roof,0);scene.add(moon.target);moon.castShadow=true;moon.shadow.mapSize.set(1536,1536);moon.shadow.camera.left=-28;moon.shadow.camera.right=28;moon.shadow.camera.top=26;moon.shadow.camera.bottom=-26;moon.shadow.camera.near=1;moon.shadow.camera.far=100;moon.shadow.bias=-.00018;moon.shadow.normalBias=.035;scene.add(moon);worklight=new THREE.PointLight(0xd7e5ff,65,36,2);worklight.position.set(-11,166,5);scene.add(worklight);filllight=new THREE.PointLight(0xffd5a1,45,38,2);filllight.position.set(11,166,-4);scene.add(filllight);addBody();initEnvironments();makeCityGlow();initPost();
 resize();new ResizeObserver(resize).observe($('#viewport'));setupControls();if(matchMedia('(pointer:coarse),(max-width:760px)').matches)$('#glow').checked=false;lighting(true);
 Promise.all(['part-01.bin','part-02.bin','part-03.bin'].map(async name=>{const response=await fetch('model/'+name);if(!response.ok)throw new Error('Model '+name+' '+response.status);return new Uint8Array(await response.arrayBuffer())})).then(parts=>{const size=parts.reduce((sum,p)=>sum+p.length,0);if(size!==12989960)throw new Error('Model length mismatch');const arr=new Uint8Array(size);let offset=0;for(const p of parts){arr.set(p,offset);offset+=p.length}
 new GLTFLoader().parse(arr.buffer,'',g=>{model=g.scene;model.traverse(o=>{if(o.isMesh){let n=o.name;o.castShadow=/Columns|Girder|CrossingBeam|CrossBracing|FloorDeck|SafetyGuard|Protected|Equipment|Stockpile|LiftCore|EndPlate/.test(n);o.receiveShadow=/Columns|Girder|CrossingBeam|FloorDeck|SafetyGuard|Protected|FloorJoints|Equipment|Stockpile|LiftCore|EndPlate/.test(n);}});scene.add(model);lighting(false);reposition('A');intro();},err=>{console.error(err);displayUnavailable='3Dモデルの読み込みに失敗しました。';intro();});}).catch(err=>{console.error(err);displayUnavailable='通信環境等により、3Dモデルを読み込めませんでした。';intro();});
 function frame(now){requestAnimationFrame(frame);let delta=Math.min(.22,(now-timePrev)/1000);timePrev=now;if(active){acc+=delta;let loops=0;while(acc>=1/120&&loops<30){step(1/120);acc-=1/120;loops++;}updateCam();updateUI();}tickAudio();renderFrame();}
 requestAnimationFrame(frame);
}
init();
})();
