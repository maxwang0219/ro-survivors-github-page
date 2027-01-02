import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync,inflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {iconAppearance,tintFrame,needsItemAppearance,appearanceKind,adaptedSheet} from '../ro-survivors-frontend-2026-12-02/standalone-paperdoll.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const a=path.join(root,'ro-survivors-frontend-2026-12-02/assets');
const json=f=>JSON.parse(fs.readFileSync(path.join(a,f)));
// The lightweight Pages validation intentionally does not install npm dependencies.
// Decode the native 8-bit non-interlaced PNG assets using only Node built-ins.
const pngCache=new Map;
function png(f){
 if(pngCache.has(f))return pngCache.get(f);
 const b=fs.readFileSync(path.join(a,f));
 assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a',f);
 const width=b.readUInt32BE(16),height=b.readUInt32BE(20),type=b[25],channels={0:1,2:3,3:1,4:2,6:4}[type];
 assert.ok(b[24]===8&&b[28]===0&&channels,'unsupported PNG '+f);
 let colors,alpha;const chunks=[];
 for(let off=8;off+12<=b.length;){const len=b.readUInt32BE(off),tag=b.toString('ascii',off+4,off+8),data=b.subarray(off+8,off+8+len);off+=len+12;if(tag==='IDAT')chunks.push(data);else if(tag==='PLTE')colors=data;else if(tag==='tRNS')alpha=data;else if(tag==='IEND')break}
 const raw=inflateSync(Buffer.concat(chunks)),stride=width*channels,decoded=Buffer.alloc(stride*height);
 assert.equal(raw.length,(stride+1)*height,f);
 const paeth=(a,b,c)=>{const p=a+b-c,aa=Math.abs(p-a),bb=Math.abs(p-b),cc=Math.abs(p-c);return aa<=bb&&aa<=cc?a:bb<=cc?b:c};
 for(let y=0;y<height;y++){const start=y*(stride+1),filter=raw[start];assert.ok(filter<=4,f);for(let x=0;x<stride;x++){const i=y*stride+x,left=x>=channels?decoded[i-channels]:0,up=y?decoded[i-stride]:0,corner=y&&x>=channels?decoded[i-stride-channels]:0;decoded[i]=(raw[start+x+1]+(filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):filter===4?paeth(left,up,corner):0))&255}}
 const data=Buffer.alloc(width*height*4);
 for(let i=0,j=0;i<decoded.length;i+=channels,j+=4){const v=decoded[i];if(type===6)decoded.copy(data,j,i,i+4);else if(type===2){decoded.copy(data,j,i,i+3);data[j+3]=255}else if(type===3){assert.ok(colors&&v*3+2<colors.length,f);colors.copy(data,j,v*3,v*3+3);data[j+3]=alpha?.[v]??255}else{data[j]=data[j+1]=data[j+2]=v;data[j+3]=type===4?decoded[i+1]:255}}
 const result={width,height,data};pngCache.set(f,result);return result;
}
const m=json('manifest.json');
const sha=b=>createHash('sha256').update(b).digest('hex');
const items=JSON.parse(execFileSync(process.execPath,[path.join(root,'scripts/equipment-catalog.mjs')],{encoding:'utf8'})).equipment;
test('all 147 hairstyles have nine native-indexed colours; original face indices stay fixed',()=>{
 assert.equal(Object.keys(m.characters.heads.m).length,64);assert.equal(Object.keys(m.characters.heads.f).length,83);
 let expanded=0;
 for(const [gender,styles] of Object.entries(m.characters.heads))for(const [id,entry] of Object.entries(styles)){
  assert.equal(entry.palettes,9);const meta=json(entry.json);assert.equal(meta.palettes,9);
  const palette=png('parts/'+meta.palette);assert.deepEqual([palette.width,palette.height],[256,9]);
  if(Number(id)>=43){
   expanded++;
   const image=png('parts/'+meta.image);const used=new Set;
   for(let i=0;i<image.data.length;i+=4)if(image.data[i+3])used.add(image.data[i]);
   const visible=Array.from(used).sort((a,b)=>a-b),rows=[];
   for(let color=0;color<9;color++){
    const at=color*256*4;
    assert.deepEqual(palette.data.subarray(at+128*4,at+136*4),palette.data.subarray(128*4,136*4),gender+' '+id);
    rows.push(Buffer.concat(visible.map(i=>palette.data.subarray(at+i*4,at+i*4+4))).toString('hex'));
   }
   assert.equal(new Set(rows).size,9,gender+' '+id);
  }
 }
 assert.equal(expanded,63);
});
test('startup and all three compact hairstyle packs match the new manifest and nine rows',()=>{
 const i=json('startup-packs.json');assert.equal(i.manifestHash,sha(JSON.stringify(m)));
 for(const pack of [i.media.selection.roster,i.media.selection.poses.head_m,i.media.selection.poses.head_f]){
  const b=fs.readFileSync(path.join(a,pack.file));assert.equal(sha(b),pack.sha256);
  const p=JSON.parse(gunzipSync(b));const names=Object.keys(p.parts).filter(k=>/^parts\/head_\d+_[mf]\.json$/.test(k));assert.ok(names.length>=64);
  for(const name of names)assert.equal(p.parts[name].rows,9,name);
 }
});
test('every native weapon and shield has a source icon and at least one legal native raster',()=>{
 assert.equal(items.filter(x=>x.slot==='weapon').length,143);assert.equal(items.filter(x=>x.slot==='shield').length,11);
 const found=new Map,paths=new Set;
 for(const kind of ['weapons','shields'])for(const genders of Object.values(m.equipment[kind]))for(const equips of Object.values(genders))for(const [id,asset] of Object.entries(equips)){found.set(Number(id),asset);paths.add(asset)}
 for(const item of items){assert.ok(found.has(item.id),'missing native map '+item.id);assert.ok(iconAppearance(png(m.items[item.id].icon)),'missing icon '+item.id)}
 for(const f of paths){const d=json(f),im=png(path.posix.join(path.posix.dirname(f),d.image));
  for(const [x,y,w,h] of d.frames)assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=im.width&&y+h<=im.height,f);
  for(const action of Object.values(d.actions))for(const dir of action.dirs)for(const [id] of dir)assert.ok(id===-1||!!d.frames[id],f);
 }
});
function frame(asset,action='ready',dir=0){
 const d=json(asset),basedir=path.posix.dirname(asset),indices=png(path.posix.join(basedir,d.image)),pal=png(path.posix.join(basedir,d.palette));
 const id=d.actions[action].dirs[dir].find(([n])=>n>=0)?.[0];if(id==null)return null;
 const [x,y,w,h]=d.frames[id],out={width:w,height:h,data:new Uint8ClampedArray(w*h*4)};
 for(let j=0;j<h;j++)for(let k=0;k<w;k++){
  const i=((y+j)*indices.width+x+k)*4,target=(j*w+k)*4,p=indices.data[i]*4;
  if(indices.data[i+3]){out.data.set(pal.data.subarray(p,p+3),target);out.data[target+3]=255;}
 }
 return out;
}
test('custom item treatments preserve native frame dimensions, support distinct mixed pairs and avoid changing source pixels',()=>{
 const cases=[[1138,'parts/equip/wpn_knight_m_sword.json'],[1477,'parts/equip/wpn_knight_m_2hspear.json'],[2110,'parts/equip/sh_lord_knight_m_2101.json'],[1219,'parts/equip/wpn_assassin_m_dagger_dagger.json',1222]];
 for(const [id,asset,offhand] of cases){
  assert.ok(needsItemAppearance(asset,id,offhand));
  const icon=iconAppearance(png('parts/equip/paperdoll/'+id+'.png')),other=offhand?iconAppearance(png('parts/equip/paperdoll/'+offhand+'.png')):null;
  for(const direction of [0,2,4,6]){
   const source=frame(asset,'ready',direction),orig=source.data.slice(),kind=appearanceKind(items.find(x=>x.id===id).wtype,id===2110);
   const changed=tintFrame(source,icon,other,{direction,kind});
   assert.deepEqual([changed.width,changed.height],[source.width,source.height]);assert.deepEqual(source.data,orig);
   assert.ok(changed.data.some((v,i)=>i%4===3&&v>0));assert.notDeepEqual(changed.data,orig);
   if(other){
    const swapped=tintFrame(source,other,icon,{direction,kind});
    assert.notDeepEqual(changed.data,swapped.data);
   }
  }
 }
 assert.equal(needsItemAppearance('parts/equip/wpn_knight_m_1117.json',1117),false);
});

test('shared native atlas rectangles are treated once and keep per-frame anchors',async()=>{
 class Data{constructor(data,width,height){this.data=data;this.width=width;this.height=height}}
 class Canvas{
   constructor(){this.width=0;this.height=0;this.pixels=null}
   getContext(){const a=this;return {
     getImageData(x,y,w,h){a.pixels??=new Uint8ClampedArray(a.width*a.height*4);const bytes=new Uint8ClampedArray(w*h*4);for(let j=0;j<h;j++)bytes.set(a.pixels.subarray(((y+j)*a.width+x)*4,((y+j)*a.width+x+w)*4),j*w*4);return new Data(bytes,w,h)},
     putImageData(img,x,y){a.pixels??=new Uint8ClampedArray(a.width*a.height*4);for(let j=0;j<img.height;j++)a.pixels.set(img.data.subarray(j*img.width*4,(j+1)*img.width*4),((y+j)*a.width+x)*4)}
   }}
 }
 const oldDoc=globalThis.document,oldImage=globalThis.ImageData;
 globalThis.document={createElement:()=>new Canvas};globalThis.ImageData=Data;
 try{
  const img=frame('parts/equip/sh_lord_knight_m_2101.json'),icon=png('parts/equip/paperdoll/2110.png'),canvas=new Canvas;canvas.width=img.width;canvas.height=img.height;canvas.getContext().putImageData(img,0,0);
  const dirs=Array.from({length:8},()=>[[-1,0,0]]);dirs[0]=[[0,0,0],[1,0,0]];dirs[2]=[[2,0,0]];
  const source={canvas,frames:[{x:0,y:0,w:img.width,h:img.height,ox:1,oy:52},{x:0,y:0,w:img.width,h:img.height,ox:2,oy:51},{x:0,y:0,w:img.width,h:img.height,ox:3,oy:50}],actions:{ready:{dirs,delay:100}}};
  const load=async()=>icon,make=(canvas,meta)=>({canvas,...meta});
  const result=await adaptedSheet(source,[2110],load,make,'face');
  assert.notEqual(result,source);
  assert.deepEqual(result.frames[0].slice(0,4),result.frames[1].slice(0,4));
  assert.deepEqual(result.frames.map(f=>f.slice(4)),[[1,52],[2,51],[3,50]]);
  assert.notDeepEqual(result.frames[0].slice(0,2),result.frames[2].slice(0,2));
  const front=result.canvas.getContext().getImageData(...result.frames[0].slice(0,4));
  assert.deepEqual(front.data,tintFrame(img,iconAppearance(icon),null,{kind:'face',direction:0}).data);
  assert.deepEqual(canvas.pixels,img.data);
  assert.equal(await adaptedSheet(source,[2110],load,make,'face'),result);
  // Shared native linear rectangles can have distinct grip origins. The
  // compact pose subset may load in a different frame order.
  const weapon=frame('parts/equip/wpn_knight_m_1117.json'),wc=new Canvas;
  wc.width=weapon.width;wc.height=weapon.height;wc.getContext().putImageData(weapon,0,0);
  const swordIcon=png('items/1101.png');
  const origins=[{x:0,y:0,w:weapon.width,h:weapon.height,ox:27,oy:86},{x:0,y:0,w:weapon.width,h:weapon.height,ox:29,oy:84}];
  const swordDirs=Array.from({length:8},()=>[[0,0,0],[1,0,0]]);
  const build=frames=>adaptedSheet({canvas:wc,frames,actions:{ready:{dirs:swordDirs,delay:100}}},[1101],async()=>swordIcon,make,'linear');
  const first=await build(origins),reversed=await build([...origins].reverse());
  assert.notDeepEqual(first.frames[0].slice(0,2),first.frames[1].slice(0,2),'distinct native grips must not dedup');
  const pixels=(sheet,i)=>sheet.canvas.getContext().getImageData(...sheet.frames[i].slice(0,4)).data;
  assert.deepEqual(pixels(first,0),pixels(reversed,1));assert.deepEqual(pixels(first,1),pixels(reversed,0));
  assert.deepEqual(wc.pixels,weapon.data);

 }finally{globalThis.document=oldDoc;globalThis.ImageData=oldImage}
});
test('existing weapon appearance may be used on main hand of a dual build without changing the other hand or stats',()=>{
 const main=fs.readFileSync(path.join(root,'ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js'),'utf8');
 const start=main.indexOf('function iI(a,e,t)'),end=main.indexOf('function bb(',start);
 const iI=new Function('CE','Cn','TE','lm','_a','Ae',main.slice(start,end)+';return iI;')(
  job=>job,hero=>hero.job,[],()=>true,{900:{wtype:'단검'},901:{wtype:'검'}},{1219:{wtype:'단검'}}
 );
 const hero={job:'assassin_cross',look:{gender:'m'}};
 assert.deepEqual(iI(hero,{weapon:1219,offhand:1222},{weapon:900}),{weapon:900,offhand:1222});
 assert.deepEqual(iI(hero,{weapon:1219,offhand:1222},{weapon:901}),{weapon:1219,offhand:1222});
 assert.deepEqual(hero,{job:'assassin_cross',look:{gender:'m'}});
});
