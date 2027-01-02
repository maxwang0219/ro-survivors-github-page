// Item appearance is visual-only. Use the native ACT geometry and source
// equipment icon; never change equipped IDs, animation layouts or save data.
const lum = (r,g,b) => .299*r+.587*g+.114*b;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function pixels(image){
  const p=[];
  for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
    const i=(y*image.width+x)*4;
    if(image.data[i+3]>96)p.push({x,y,i,l:lum(image.data[i],image.data[i+1],image.data[i+2])});
  }
  return p;
}
function space(points){
  if(points.length<4)return null;
  let cx=0,cy=0,xx=0,xy=0,yy=0;
  for(const p of points){cx+=p.x;cy+=p.y} cx/=points.length;cy/=points.length;
  for(const p of points){const x=p.x-cx,y=p.y-cy;xx+=x*x;xy+=x*y;yy+=y*y}
  const theta=Math.atan2(2*xy,xx-yy)/2, ax=Math.cos(theta),ay=Math.sin(theta);
  const coordinates=p=>[(p.x-cx)*ax+(p.y-cy)*ay,-(p.x-cx)*ay+(p.y-cy)*ax];
  let lo=Infinity,hi=-Infinity,left=Infinity,right=-Infinity;
  for(const p of points){const [u,v]=coordinates(p);lo=Math.min(lo,u);hi=Math.max(hi,u);left=Math.min(left,v);right=Math.max(right,v)}
  const length=hi-lo+1,width=right-left+1;
  const bins=Array(8).fill(0);
  for(const p of points){const [u]=coordinates(p);bins[clamp(Math.floor((u-lo)/length*8),0,7)]++}
  const sum=bins.reduce((a,b)=>a+b,0);
  return {cx,cy,ax,ay,coordinates,lo,hi,left,right,length,width,bins:bins.map(n=>n/sum)};
}
export function iconAppearance(image){
  const ps=pixels(image),geometry=space(ps);
  if(!geometry)return null;
  const colors=ps.map(p=>({l:p.l,rgb:[image.data[p.i],image.data[p.i+1],image.data[p.i+2]]})).sort((a,b)=>a.l-b.l);
  const ramp=Array.from({length:16},(_,i)=>colors[Math.round(i*(colors.length-1)/15)].rgb);
  return {image,geometry,ramp};
}
function shade(frame,points,app,put,offsetX=0,offsetY=0){
  if(!points.length||!app)return;
  const ls=points.map(p=>p.l).sort((a,b)=>a-b),low=ls[Math.floor(ls.length*.08)],high=ls[Math.floor(ls.length*.94)];
  for(const p of points){
    const u=clamp((p.l-low)/Math.max(16,high-low),0,1),rgb=app.ramp[Math.round(u*15)];
    // Keep dark outlines dark, even when the item icon is very pale.
    const k=p.l<26 ? .55 : 1;
    put(p.x+offsetX,p.y+offsetY,rgb.map(v=>Math.round(v*k)),frame.data[p.i+3]);
  }
}
function project(frame,points,app,put,kind,origin){
  const q=space(points),g=app?.geometry;
  if(!q||!g||q.length<10||q.width<3||g.width<2)return false;
  // Thin/edge-on native poses are retained rather than stretching the icon.
  if((kind==='linear'||kind==='spear')&&(q.length/q.width<1.25||g.length/g.width<1.12))return false;
  const diff=reverse=>q.bins.reduce((v,n,i)=>v+(n-g.bins[reverse?7-i:i])**2,0);
  const reverse=kind==='face'?(q.ay>=0)!==(g.ay>=0):diff(true)+.002<diff(false);
  const image=app.image,staged=[];
  const lowHead=g.bins.slice(0,3).reduce((a,b)=>a+b,0)>g.bins.slice(-3).reduce((a,b)=>a+b,0);
  const headOnLow=reverse?!lowHead:lowHead;
  const headDistance=u=>{const t=(u-q.lo)/Math.max(1,q.hi-q.lo);return headOnLow?t:1-t};
  for(let y=0;y<frame.height;y++)for(let x=0;x<frame.width;x++){
    const [u,v]=q.coordinates({x,y});
    let t=(u-q.lo)/Math.max(1,q.hi-q.lo);const side=(v-q.left)/Math.max(1,q.right-q.left);
    if(t<-.035||t>1.035||side<-.035||side>1.035)continue;
    if(reverse)t=1-t;
    const iu=g.lo+t*(g.hi-g.lo),iv=g.left+(reverse?1-side:side)*(g.right-g.left);
    const sx=Math.round(g.cx+iu*g.ax-iv*g.ay),sy=Math.round(g.cy+iu*g.ay+iv*g.ax);
    if(sx<0||sy<0||sx>=image.width||sy>=image.height)continue;
    const k=(sy*image.width+sx)*4;
    if(image.data[k+3]<96)continue;
    // A small minimum brightness keeps very dark weapons legible on game maps.
    const rgb=Array.from(image.data.slice(k,k+3)).map(n=>n<20?Math.round(n*.9+8):n);
    staged.push([x,y,rgb,image.data[k+3],headDistance(u)])
  }
  if(staged.length<points.length*.38||staged.length>points.length*2.25)return false;
  if(kind==='spear'){
    // Long spears are animated around the existing hand/shaft line. Keep the
    // native shaft and replace only its head, rather than moving the grip.
    const shaft=points.filter(p=>headDistance(q.coordinates(p)[0])>=.24);
    const head=staged.filter(p=>p[4]<=.40);
    if(shaft.length<3||head.length<3)return false;
    shade(frame,shaft,app,put);
    for(const p of head)put(...p);
  }else{
    const overlap=staged.filter(([x,y])=>frame.data[(y*frame.width+x)*4+3]>96).length;
    if(overlap<Math.min(points.length,staged.length)*((app.design?0.10:0.20)))return false;
    if(kind==='linear'&&origin){
      // Do not float a replacement away from the native hand region.
      const cx=origin.ox,cy=origin.oy-40;
      const grip=points.reduce((best,p)=>(p.x-cx)**2+(p.y-cy)**2<(best.x-cx)**2+(best.y-cy)**2?p:best);
      const closest=staged.reduce((best,p)=>(p[0]-grip.x)**2+(p[1]-grip.y)**2<(best[0]-grip.x)**2+(best[1]-grip.y)**2?p:best);
      const dx=closest[0]-grip.x,dy=closest[1]-grip.y,gap=Math.hypot(dx,dy);
      if(gap>3){
        if(gap>10&&!app.design)return false;
        // Preserve the native small grip/shaft pixels up to the designed
        // silhouette, avoiding a detached item without replacing its blade.
        const grips=points.filter(p=>{
          const t=clamp(((p.x-grip.x)*dx+(p.y-grip.y)*dy)/(gap*gap),0,1);
          return Math.hypot(p.x-grip.x-t*dx,p.y-grip.y-t*dy)<=2.5;
        });
        shade(frame,grips,app,put);
      }
    }
    for(const p of staged)put(...p);
  }
  return true;
}
const LINEAR = new Set(['검','양손검','단검','도끼','양손도끼','창','양손창','클럽','롯드']);
export function appearanceKind(type,shield=false){return shield?'face':['창','양손창'].includes(type)?'spear':LINEAR.has(type)?'linear':'native';}
export const PAPERDOLL_DESIGNS=new Set([1138,1477,2110,1219,1222]);
export function needsItemAppearance(path,id,offhand){
  if(!path||!id)return false;
  // Preserve native original item-specific SPR/ACT imports; always adapt a
  // dual-weapon combined template, and shield categories that are shared.
  return PAPERDOLL_DESIGNS.has(Number(id))||!!offhand||/\/sh_/.test(path)||!/_\d+\.json$/.test(path);
}
export function tintFrame(frame,app,other=null,{kind='native',direction=0,origin}={}){
  if(!app)return frame;
  const out=new Uint8ClampedArray(frame.data.length),ps=pixels(frame);
  const put=(x,y,rgb,a)=>{const i=(y*frame.width+x)*4;out[i]=rgb[0];out[i+1]=rgb[1];out[i+2]=rgb[2];out[i+3]=a};
  if(!ps.length)return {data:out,width:frame.width,height:frame.height};
  if(other){
    // Native dual ACT data provides the exact joint grip poses and occlusion.
    // The screen-side assignment mirrors when the character faces away.
    // A nearly edge-on weapon keeps only the visible side's appearance.
    const min=Math.min(...ps.map(p=>p.x)),max=Math.max(...ps.map(p=>p.x));
    const flip=direction>=4;
    if(max-min<5||(direction>=2&&direction<=5)){
      shade(frame,ps,flip?other:app,put);
    }else{
      const center=ps.reduce((a,b)=>a+b.x,0)/ps.length;
      const left=ps.filter(p=>p.x<=center),right=ps.filter(p=>p.x>center);
      shade(frame,left,flip?other:app,put);shade(frame,right,flip?app:other,put);
    }
  }else if(kind==='native'||(kind==='face'&&direction>=2&&direction<=5)||!project(frame,ps,app,put,kind,origin)){
    shade(frame,ps,app,put)
  }
  return {width:frame.width,height:frame.height,data:out};
}
// Build one cached texture atlas at appearance load, never at render time.
const cache=new WeakMap();
export function adaptedSheet(source,ids,loadIcon,makeSheet,kind='native'){
  if(!source||!ids[0])return Promise.resolve(source);
  const key=ids.join(':')+':'+kind;
  let variants=cache.get(source);if(!variants){variants=new Map;cache.set(source,variants)}
  const old=variants.get(key);if(old){const v=old.deref?.();if(v)return Promise.resolve(v);if(old instanceof Promise)return old}
  const task=(async()=>{
    const apps=await Promise.all(ids.map(async id=>{if(!id)return null;const app=iconAppearance(await loadIcon(id));if(app)app.design=PAPERDOLL_DESIGNS.has(Number(id));return app}));
    if(!apps[0])return source;
    const directions=new Map;
    // Prefer ready and walk so compact roster previews and full native sheets
    // choose the exact same visible orientation for a shared frame.
    const ordered=[source.actions.ready,source.actions.walk,...Object.values(source.actions)].filter(Boolean);
    for(const action of ordered)for(let d=0;d<action.dirs.length;d++)for(const [f] of action.dirs[d])if(f>=0&&!directions.has(f))directions.set(f,d);
    // Native atlas entries can share the *same pixel rectangle* but have
    // different anchor offsets. Never tint a previously tinted rectangle.
    // Repack each unique rectangle/treatment once, preserving every anchor.
    const width=Math.max(256,Math.min(2048,source.canvas.width),...source.frames.map(f=>f.w+1));
    const positions=new Map, tiles=[], frames=[];
    let x=0,y=0,rowHeight=0;
    for(let i=0;i<source.frames.length;i++){
      const f=source.frames[i],d=directions.get(i)??0;
      const direction=apps[1]?Math.floor(d/2)*2:kind==='face'?(d>=2&&d<=5?2:0):0;
      const grip=kind==='linear'&&!apps[1]?[f.ox,f.oy]:[];
      const signature=[f.x,f.y,f.w,f.h,direction,...grip].join(':');
      let pos=positions.get(signature);
      if(!pos){
        if(x+f.w>width){x=0;y+=rowHeight+1;rowHeight=0}
        pos={x,y};positions.set(signature,pos);tiles.push({f,pos,direction});
        x+=f.w+1;rowHeight=Math.max(rowHeight,f.h);
      }
      frames.push([pos.x,pos.y,f.w,f.h,f.ox,f.oy]);
    }
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=y+rowHeight;
    const input=source.canvas.getContext('2d',{willReadFrequently:true}),c=canvas.getContext('2d');
    for(const {f,pos,direction} of tiles){
      if(!f.w||!f.h)continue;
      const data=input.getImageData(f.x,f.y,f.w,f.h);
      const result=tintFrame(data,apps[0],apps[1],{kind,direction,origin:f});
      c.putImageData(new ImageData(result.data,result.width,result.height),pos.x,pos.y);
    }
    return makeSheet(canvas,{frames,actions:source.actions,scale:source.density??1})
  })().catch(()=>source);
  variants.set(key,task);
  task.then(v=>{if(variants.get(key)===task){if(v===source)variants.delete(key);else variants.set(key,new WeakRef(v))}if(variants.size>48){const first=variants.keys().next().value;variants.delete(first)}});
  return task;
}
