// Local residents and traffic. Merge rigid parts to limit draw calls.
window.streetLife=function(T,scene,island,height){
 const people=[],cars=[],group=new T.Group(),paint=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide});
 group.name='StreetLife';scene.add(group);
 const cube=new T.BoxGeometry().toNonIndexed(),round=new T.SphereGeometry(.5,8,6).toNonIndexed(),tube=new T.CylinderGeometry(.5,.5,1,12).toNonIndexed();
 function part(parent,x,y,z,make){
  const p=[],colors=[],v=new T.Vector3(),c=new T.Color();
  function add(rgb,a,b,d,w,h,l,shape=cube,angle=0){
   c.set(rgb);const pos=shape.attributes.position;
   for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i);v.set(v.x*w,v.y*h,v.z*l);if(angle)v.applyAxisAngle(new T.Vector3(0,0,1),angle);
   p.push(v.x+a,v.y+b,v.z+d);colors.push(c.r,c.g,c.b)}
  }
  make(add);const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,paint);mesh.position.set(x,y,z);parent.add(mesh);return mesh
 }
 function resident(i,a,b,offset){
  const root=new T.Group();root.name='Resident_'+i;group.add(root);
  const skin=[0xe5aa79,0xc78659,0xf1bd93][i%3],hair=[0x31232a,0x49302b,0x25242c][i%3],coat=(island?[0x12877c,0xd95536,0xf4d484,0x265886]:[0x397ca1,0xc55844,0xe0ac58,0x41856e])[i%4],pants=island?0x754733:0x263952;
  const body=part(root,0,.82,0,D=>{
   D(coat,0,.28,0,.4,.54,.25);D(skin,0,.58,0,.14,.15,.15);D(skin,0,.753,.015,.31,.35,.31,round);
   D(hair,0,.84,-.02,.34,.24,.33,round);D(hair,0,.745,-.105,.31,i%2?.33:.19,.12,round);
   for(let s of [-1,1])D(0x332127,s*.058,.755,.154,.026,.032,.019);
   D(island?0xf9bf3b:0x334353,0,.1,0,.412,.062,.26);
   if(island){D(0xffcb59,0,.82,0,.352,.045,.345,tube);D(0xffd170,0,.47,.133,.088,.11,.025);D(coat,0,.01,0,.46,.15,.29)}
   else if(i%3===1){D(coat,0,.89,0,.34,.11,.33,tube);D(coat,0,.85,.14,.3,.035,.25)}
   else D(0x503932,0,.31,-.16,.33,.41,.14)
  });
  let limbs=[];
  for(const s of [-1,1]){
   const arm=part(body,s*.247,.464,0,D=>{D(coat,0,-.084,0,.107,.22,.154);D(skin,0,-.31,.035,.092,.28,.104);D(skin,0,-.46,.065,.106,.14,.112,round)});
   const leg=part(root,s*.102,.82,0,D=>D(pants,0,-.18,0,.163,.416,.194));
   const shin=part(leg,0,-.376,0,D=>{D(island?skin:pants,0,-.18,0,.135,.38,.147);D(island?0x73472c:0x232837,0,-.384,.043,.164,.108,.26)});
   limbs.push({s,arm,leg,shin})
  }
  const len=Math.hypot(a[0]-b[0],a[1]-b[1]);root.scale.setScalar(.91+.038*(i%4));
  people.push({root,body,limbs,a,b,len,t:offset*len,phase:i,gait:1,speed:1.04+i%5*.081})
 }
 const paths=island?[
 [[-1.5,136],[-1.5,93],.05],[[1.44,136],[1.44,79],1.68],[[-2.2,88],[-2.2,39],.39],[[1,78],[1,37],1.54],
 [[-6,115],[-6,95],1.65],[[6,116],[6,95],.55], [[-19,10.65],[-62,7.8],.28],[[20,13.35],[68,16.55],1.48]
 ]: [
 [[1,-32.45],[59,-32.45],.12],[[1,-37.55],[59,-37.55],1.58],[[67,-32.45],[113,-32.45],1.67],[[67,-37.55],[113,-37.55],.56],
 [[1,.45],[59,.45],.56],[[67,.45],[113,.45],1.76],[[1,-70.45],[59,-70.45],1.48],[[67,-70.45],[113,-70.45],.59],
 [[-.48,-68],[-.48,-40],.58],[[60.48,-30],[60.48,-2],1.25],[[114.5,-68],[114.5,-40],.52],[[65.5,-69],[65.5,-39],.62]
 ];
 paths.forEach((args,i)=>resident(i,...args));
 function vehicle(route,offset,color){
  const root=new T.Group();root.name='Car_'+cars.length;group.add(root);
  part(root,0,0,0,D=>{
   D(color,0,.605,0,1.68,.565,3.82);D(0x243849,0,1.15,-.18,1.49,.596,2.41);D(color,0,1.475,-.18,1.52,.09,2.49);
   D(0x182736,0,.51,1.918,.89,.25,.035);
   for(let s of [-1,1]){
    D(0xffefb0,s*.6,.724,1.917,.4,.17,.047);D(0xb72929,s*.6,.71,-1.918,.39,.2,.054);
    D(0xe9dca5,0,.47,s*1.945,.43,.15,.025);
    for(let z of [-1.35,-.07,.994])D(color,s*.749,1.16,z,.06,.58,.07);
    D(color,s*.866,1.014,.855,.238,.126,.15)
   }
  });
  const wheels=[];for(let s of [-1,1])for(let z of [-1.19,1.19])wheels.push(part(root,s*.789,.321,z,D=>{
   D(0x232730,0,0,0,.64,.184,.64,tube,Math.PI/2);D(0xbac7c7,s*.098,0,0,.375,.025,.375,tube,Math.PI/2);D(0x576775,s*.114,0,0,.012,.296,.06)
  }));
  cars.push({root,route,len:route.getLength(),d:offset,wheels,v:0})
 }
 if(!island){
  // Clockwise loops, left-hand lane outside the block. Two arcs meet each straight.
  for(let [lane,colors] of [[1.18,[0xcd4e38,0xf1e8ce]],[-1.18,[0x457b91,0xd6a338]]]){
   const l=-3-lane,r=117+lane,u=-35-lane,b=3+lane,R=4.4+lane,points=[];
   for(let [x,z,k] of [[r-R,u+R,-1],[r-R,b-R,0],[l+R,b-R,1],[l+R,u+R,2]]){
    for(let j=0;j<=8;j++){let q=(k+j/8)*Math.PI/2;points.push(new T.Vector3(x+R*Math.cos(q),.022,z+R*Math.sin(q)))}
    let p=points.at(-1);let end=k===-1?[r,b-R]:k===0?[l+R,b]:k===1?[l,u+R]:[r-R,u];
    let n=Math.ceil(Math.hypot(end[0]-p.x,end[1]-p.z)/2);
    for(let j=1;j<n;j++)points.push(new T.Vector3(p.x+(end[0]-p.x)*j/n,.022,p.z+(end[1]-p.z)*j/n))
   }
   if(lane<0)points.reverse();
   const route=new T.CatmullRomCurve3(points,true);route.arcLengthDivisions=800;
   vehicle(route,lane>0?route.getLength()-92:64,colors[0]);vehicle(route,route.getLength()*.5-22,colors[1])
  }
 }
 return function update(dt,x,z){
  for(let o of people){
   let {root,limbs,body,a,b,len}=o;
   let near=Math.hypot(root.position.x-x,root.position.z-z)<.86;
   o.gait+=((near?0:1)-o.gait)*Math.min(1,dt*10);
   const step=near?0:o.speed*dt;o.t=(o.t+step)%(len*2);o.phase+=step*4.85;
   let dir=o.t<len?1:-1,t=1-Math.abs(1-o.t/len),px=a[0]+(b[0]-a[0])*t,pz=a[1]+(b[1]-a[1])*t;
   root.position.set(px,height(px,pz),pz);
   let angle=Math.atan2(dir*(b[0]-a[0]),dir*(b[1]-a[1])),delta=angle-root.rotation.y;
   root.rotation.y+=dt?Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*9):delta;
   body.position.y=.82+.023*Math.abs(Math.sin(o.phase));body.rotation.y=.08*Math.cos(o.phase);
   for(let {s,arm,leg,shin} of limbs){
    let f=o.gait*s*Math.sin(o.phase);leg.rotation.x=-.46*f;shin.rotation.x=o.gait*(.07+.55*Math.max(0,s*Math.cos(o.phase)));arm.rotation.x=.43*f
   }
  }
  for(let o of cars){
   const {route,root,len}=o,t=o.d/len,pos=route.getPointAt(t),dir=route.getTangentAt(t);
   const dx=x-pos.x,dz=z-pos.z,front=dx*dir.x+dz*dir.z,across=Math.abs(dx*dir.z-dz*dir.x);
   let target=Math.abs(dir.x*dir.z)<.02?5:3.6;
   for(const other of cars)if(other!==o&&other.route===route){
    const gap=(other.d-o.d+len)%len;target=Math.min(target,Math.max(0,(gap-6)*.92))
   }
   if(front>0&&across<1.24)target=Math.min(target,Math.max(0,(front-3.1)*1.1));
   o.v+=Math.max(-dt*6,Math.min(dt*2.8,target-o.v));
   root.position.copy(pos);root.rotation.y=Math.atan2(dir.x,dir.z);
   o.d=(o.d+dt*o.v)%len;for(let wheel of o.wheels)wheel.rotation.x+=dt*o.v/.32
  }
 }
}
