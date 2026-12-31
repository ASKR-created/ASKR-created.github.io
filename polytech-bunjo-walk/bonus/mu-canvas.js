// Canvas 2D software rasterizer. The WebGL and Canvas paths share the camera,
// island meshes, terrain sampling, obstacles, animated characters and quest.
window.muRenderer=function(T,canvas){
 try{return new T.WebGLRenderer({canvas,antialias:true})}catch(e){console.info('ムー大陸：Canvas 軽量表示')}
 window.canvasFallback=true;
 document.querySelector('aside small').textContent='MU ／ 軽量表示';
 const ctx=canvas.getContext('2d',{alpha:false}),cells=new Map(),cache=new WeakMap(),view=new T.Matrix4(),world=new T.Matrix4();
 let W,H,depth,pixels,frame,F,m,ready=false;
 const {min,max,abs,floor,ceil}=Math,near=.09,skyColor=[185,227,228];
 function setSize(w,h){
  let k=min(1,560/w,384/h);W=canvas.width=max(2,Math.round(w*k));H=canvas.height=max(2,Math.round(h*k));
  frame=ctx.createImageData(W,H);pixels=new Uint32Array(frame.data.buffer);depth=new Float32Array(W*H)
 }
 function packed(r,g,b){return 0xff000000|(min(255,b)<<16)|(min(255,g)<<8)|min(255,r)}
 function bake(obj,kind){
  const g=obj.geometry,a=g.attributes.position.array,c=g.attributes.color?.array,ind=g.index?.array;
  const list=[];
  for(let i=0,n=ind?ind.length:a.length/3;i<n;i+=3){
   let ia=3*(ind?ind[i]:i),ib=3*(ind?ind[i+1]:i+1),ic=3*(ind?ind[i+2]:i+2);
   let x=a[ia],y=a[ia+1],z=a[ia+2],x2=a[ib],y2=a[ib+1],z2=a[ib+2],x3=a[ic],y3=a[ic+1],z3=a[ic+2];
   let u=x2-x,v=y2-y,w=z2-z,l=x3-x,j=y3-y,k=z3-z,nx=v*k-w*j,ny=w*l-u*k,nz=u*j-v*l;
   let area=Math.sqrt(nx*nx+ny*ny+nz*nz);if(area<.00001)continue;
   let light=.69+.35*abs(-nx*.49+ny*.79+nz*.36)/area;
   const rgb=c?[c[ia],c[ia+1],c[ia+2]]:[1,.7,.17];
   const row=[x,y,z,x2,y2,z2,x3,y3,z3,...rgb.map(q=>min(255,(kind<0?Math.sqrt(q):q)*255*light)),area,kind];
   if(kind<0){list.push(...row);continue}
   let gx=floor((x+x2+x3)/36),gz=floor((z+z2+z3)/36),key=gx+','+gz;
   if(!cells.has(key))cells.set(key,{x:gx*12+6,z:gz*12+6,y:-1e5,low:1e5,r:0,data:[]});
   let cell=cells.get(key);
   cell.y=max(cell.y,y,y2,y3);cell.low=min(cell.low,y,y2,y3);
   cell.r=max(cell.r,abs(x-cell.x),abs(x2-cell.x),abs(x3-cell.x),abs(z-cell.z),abs(z2-cell.z),abs(z3-cell.z));
   cell.data.push(...row)
  }
  return new Float32Array(list)
 }
 // Rasterize horizontal spans in reciprocal depth. No painter sorting or seams at crossings.
 function draw(x,y,z,bx,by,bz,cx,cy,cz,color){
  z=1/z;bz=1/bz;cz=1/cz;
  x=W*.5+x*F*z;y=H*.5-y*F*z;bx=W*.5+bx*F*bz;by=H*.5-by*F*bz;cx=W*.5+cx*F*cz;cy=H*.5-cy*F*cz;
  if(max(x,bx,cx)<0||min(x,bx,cx)>=W||max(y,by,cy)<0||min(y,by,cy)>=H)return;
  let t;
  if(y>by){t=y;y=by;by=t;t=x;x=bx;bx=t;t=z;z=bz;bz=t}
  if(y>cy){t=y;y=cy;cy=t;t=x;x=cx;cx=t;t=z;z=cz;cz=t}
  if(by>cy){t=by;by=cy;cy=t;t=bx;bx=cx;cx=t;t=bz;bz=cz;cz=t}
  let start=max(0,ceil(y)),end=min(H,ceil(cy));if(start>=end)return;
  let sx=(cx-x)/(cy-y),sz=(cz-z)/(cy-y),width=bx-x-sx*(by-y);
  if(abs(width)<.003)return;
  let dz=(bz-z-sz*(by-y))/width,sa=(bx-x)/(by-y||1),sb=(cx-bx)/(cy-by||1);
  for(let iy=start;iy<end;iy++){
   let a=x+(iy-y)*sx,b=iy<by?x+(iy-y)*sa:bx+(iy-by)*sb;
   let left=max(0,ceil(min(a,b))),right=min(W,ceil(max(a,b)));
   let d=z+(iy-y)*sz+(left-a)*dz,index=iy*W+left;
   for(let ix=left;ix<right;ix++,index++,d+=dz)if(d>depth[index]){depth[index]=d;pixels[index]=color}
  }
 }
 function clip(a,b,c,color){
  let points=[],p=c;
  for(let q of [a,b,c]){
   if((q[2]<near)!=(p[2]<near)){
    let t=(near-p[2])/(q[2]-p[2]);points.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1]),near])
   }
   if(q[2]>=near)points.push(q);p=q
  }
  for(let i=2;i<points.length;i++)draw(...points[0],...points[i-1],...points[i],color)
 }
 function batch(a,e,cut,fog,glow){
  for(let i=0;i<a.length;i+=14){
   if(a[i+12]<cut)continue;
   let u=a[i],v=a[i+1],w=a[i+2],b=a[i+3],d=a[i+4],h=a[i+5],j=a[i+6],k=a[i+7],l=a[i+8];
   let z=-(e[2]*u+e[6]*v+e[10]*w+e[14]),bz=-(e[2]*b+e[6]*d+e[10]*h+e[14]),cz=-(e[2]*j+e[6]*k+e[10]*l+e[14]);
   if(max(z,bz,cz)<near)continue;
   let x=e[0]*u+e[4]*v+e[8]*w+e[12],bx=e[0]*b+e[4]*d+e[8]*h+e[12],cx=e[0]*j+e[4]*k+e[8]*l+e[12];
   let y=e[1]*u+e[5]*v+e[9]*w+e[13],by=e[1]*b+e[5]*d+e[9]*h+e[13],cy=e[1]*j+e[5]*k+e[9]*l+e[13];
   let r=glow?85:a[i+9],g=glow?254:a[i+10],blue=glow?250:a[i+11];
   let color=packed(r+(185-r)*fog,g+(227-g)*fog,blue+(228-blue)*fog);
   if(min(z,bz,cz)<near)clip([x,y,z],[bx,by,bz],[cx,cy,cz],color);
   else draw(x,y,z,bx,by,bz,cx,cy,cz,color)
  }
 }
 function render(scene,cam){
  if(!ready){
   let kind=0;
   for(let child of scene.children)if(child.isMesh&&child.geometry.attributes.color)bake(child,kind++);
   for(let cell of cells.values()){
    cell.data=new Float32Array(cell.data);cell.radius=Math.hypot(cell.r*1.415,(cell.y-cell.low)*.5);cell.y=(cell.y+cell.low)/2
   }
   ready=true
  }
  cam.updateMatrixWorld();view.copy(cam.matrixWorldInverse);m=view.elements;F=cam.projectionMatrix.elements[5]*H*.5;
  const orbit=!!window.tourOrbit,range=orbit?440:112;
  const rot=cam.matrixWorld.elements;
  for(let y=0;y<H;y++){
   let up=rot[5]*(H*.5-y)/F-rot[9],dist=up<0?-cam.position.y/up:1e6;
   let c=min(1,max(0,up)),t=min(1,dist/(orbit?450:128)),wave=4*Math.sin(dist*3+performance.now()*.001);
   let color=up>=0?packed(185-98*c,227-55*c,228+20*c):packed(20+t*165,178+49*t+wave,177+51*t);
   pixels.fill(color,y*W,(y+1)*W);depth.fill(up<0?1/dist:0,y*W,(y+1)*W)
  }
  const tanX=W/(2*F),tanY=H/(2*F),rx=Math.hypot(1,tanX),ry=Math.hypot(1,tanY);
  for(let cell of cells.values()){
   let {x,y,z,radius:r}=cell,d=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
   if(d+r<near||d-r>range||abs(m[0]*x+m[4]*y+m[8]*z+m[12])>d*tanX+r*rx||abs(m[1]*x+m[5]*y+m[9]*z+m[13])>d*tanY+r*ry)continue;
   let fog=orbit?.12:min(.99,max(0,(d-26)/89)**1.65);
   batch(cell.data,m,orbit?.98:d>75?.48:d>40?.12:d>24?.035:0,fog,false)
  }
  for(const obj of scene.children)if(obj.visible&&(obj.name==='StreetLife'||obj.material?.emissive)){
   obj.updateMatrixWorld(true);
   obj.traverseVisible(o=>{
    if(!o.isMesh)return;
    const e=world.multiplyMatrices(view,o.matrixWorld).elements;
    if(-e[14]>range||-e[14]<-3)return;
    if(!cache.has(o))cache.set(o,bake(o,-1));
    batch(cache.get(o),e,0,orbit?.1:min(1,max(0,(-e[14]-26)/89)**1.65),o.material.emissive?.g>.8)
   })
  }
  ctx.putImageData(frame,0,0)
 }
 return {setSize,render,setPixelRatio(){},shadowMap:{}}
}
