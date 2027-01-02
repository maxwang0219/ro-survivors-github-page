import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {applyXmasWeather} from "../ro-survivors-frontend-2026-12-02/standalone-xmas.js";
const bundle = name => fs.readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/" + name, import.meta.url), "utf8");
const main=bundle("main-B5fPZH1M.js"), soul=bundle("soul_linker-JI7_ZzFw.js");
function between(text,start,end){
  const a=text.indexOf(start),b=text.indexOf(end,a);
  assert.ok(a>=0&&b>a,"native source boundary exists: "+start);
  return text.slice(a,b);
}
function canvasFixture(){
  const canvases=[],textures=new Map;
  const doc={
    createElement(tag){assert.equal(tag,"canvas");const canvas={width:0,height:0,getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})};canvases.push(canvas);return canvas}
  };
  // Native Texture.from(canvas) indexes the generated canvas object unless
  // skipCache is explicitly true. Reproduce that behavior, not a weak cache.
  const Mn={from(canvas){if(!textures.has(canvas))textures.set(canvas,{canvas,destroyed:false});return textures.get(canvas)}};
  return {doc,Mn,canvases,textures};
}
test("400 native atmosphere restarts cannot append fixed canvas textures to Pixi cache",()=>{
  assert.match(soul,/function tz\(t=\{\},e=!1\)[^\n]*?e\|\|No\.set\(o,n\)/,
    "bundled Pixi caches these canvases by identity");
  const f=canvasFixture(),ctx=vm.createContext({document:f.doc,Mn:f.Mn});
  const src=between(main,"const battleWisps=","class Pp")+
    between(main,"function mH(){","class gH");
  vm.runInContext(src+";this.assets=()=>[dH(7),dH(31),uH(),mH(),fH()]",ctx);
  const first=Array.from(ctx.assets());
  for(let i=0;i<400;i++)assert.deepEqual(Array.from(ctx.assets()),first);
  assert.equal(f.canvases.length,5);
  assert.equal(f.textures.size,5);
  assert.deepEqual(f.canvases.map(c=>[c.width,c.height]),[[512,512],[512,512],[512,512],[32,32],[512,512]]);
  // Each atmospheric object still gets its own Sprite/animation state.
  assert.match(main,/const c=new Vq\(\{texture:dH\(n\)/);
  assert.match(main,/this\.vignette=new ja\(uH\(\)\)/);
  assert.match(main,/const s=mH\(\);for\(let n=0;n<pH;n\+\+\)\{const o=new ja\(s\)/);
  assert.notEqual(first[0],first[1]);
  assert.notEqual(first[2],first[4]);
  // Both native atmosphere destroy methods release their sprites but do not
  // request Pixi's optional texture/textureSource destruction. Reusing a
  // texture does not make either outgoing scene its owner.
  assert.match(between(main,"class Pp","function mH"),/destroy\(\)\{this\.view\.destroy\(\{children:!0\}\)\}/);
  assert.match(main.slice(main.indexOf("class gH"),main.indexOf("class gH")+3500),/destroy\(\)\{this\.view\.destroy\(\{children:!0\}\)\}/);
  assert.ok(soul.includes('destroy(e=!1){if(super.destroy(e),typeof e=="boolean"?e:e==null?void 0:e.texture)'),"sprite only destroys requested texture");
});
test("Christmas winter weather keeps exactly two immutable masks and fresh sprites",()=>{
  const f=canvasFixture(),old=globalThis.document;
  globalThis.document=f.doc;
  try{
    const create=()=>applyXmasWeather({view:{addChildAt(){}}},"xmas_fild01",canvas=>({texture:f.Mn.from(canvas),anchor:{set(){}},alpha:1}));
    const first=create();
    for(let i=0;i<200;i++){
      const scene=create();
      assert.equal(scene.whiteout.texture,first.whiteout.texture);
      assert.equal(scene.blindout.texture,first.blindout.texture);
      assert.notEqual(scene.whiteout,first.whiteout);
      assert.notEqual(scene.blindout,first.blindout);
    }
    assert.equal(f.canvases.length,2);assert.equal(f.textures.size,2);
    assert.notEqual(first.whiteout.texture,first.blindout.texture);
  }finally{if(old===undefined)delete globalThis.document;else globalThis.document=old}
});
test("native GPU diagnostics weakly observe contexts and prune unavailable ones",()=>{
  // Model GC via deterministic deref outcome (actual weak-map structure remains
  // native). A lost context is removed immediately as well as a collected one.
  const ctx=vm.createContext({WeakRef:class{constructor(value){this.value=value}deref(){return this.value.collected?undefined:this.value}}});
  const src=between(main,"const eh=new WeakMap","function vd(");
  vm.runInContext(src+";this.getState=gs;this.measure=Nw;this.refCount=()=>ehRefs.size;this.tracker=eh",ctx);
  assert.equal(Object.prototype.toString.call(ctx.tracker),"[object WeakMap]");
  const live={drawingBufferWidth:256,drawingBufferHeight:256,isContextLost:()=>false};
  ctx.getState(live).bytes=1048576;assert.equal(ctx.getState(live),ctx.getState(live));
  for(let i=0;i<200;i++){
    const unusable={isContextLost(){return this.lost},drawingBufferWidth:100,drawingBufferHeight:100};
    ctx.getState(unusable);if(i%2===0)unusable.lost=true;else unusable.collected=true;
    assert.equal(ctx.measure(),2);assert.equal(ctx.refCount(),1);
  }
});
test("fast intentional context disposal does not backlog disconnected canvases or lose real recovery",()=>{
  let id=0, reloads=0;const timers=new Map,events=new Map,doc={hidden:false,addEventListener(k,fn){events.set(k,fn)}};
  const ctx=vm.createContext({
    document:doc,window:{setTimeout(fn){const n=++id;timers.set(n,fn);return n}},
    clearTimeout(n){timers.delete(n)},sessionStorage:{getItem(){return 0},setItem(){}},
    Jo(){},Ts(){},ah(){},location:{reload(){reloads++}},yt:null,BV:3000,mE:"test"
  });
  vm.runInContext(between(main,"function DV(){","const V0=10;")+";DV()",ctx);
  const lost=canvas=>events.get("webglcontextlost")({target:canvas});
  const restored=canvas=>events.get("webglcontextrestored")({target:canvas});
  for(let i=0;i<200;i++)lost({isConnected:false});
  assert.equal(timers.size,0);
  for(let i=0;i<200;i++){const canvas={isConnected:true};lost(canvas);canvas.isConnected=false}
  events.get("visibilitychange")();
  assert.equal(timers.size,0);
  const active={isConnected:true};lost(active);assert.equal(timers.size,1);
  restored(active);assert.equal(timers.size,0);
  lost(active);assert.equal(timers.size,1);
  [...timers.values()][0]();assert.equal(reloads,1);
});

test("older WebKit without WeakRef keeps at most eight telemetry contexts",()=>{
  const ctx=vm.createContext({WeakRef:undefined});
  vm.runInContext(between(main,"const eh=new WeakMap","function vd(")+";this.getState=gs;this.measure=Nw;this.refCount=()=>ehRefs.size",ctx);
  for(let i=0;i<200;i++){
    ctx.getState({drawingBufferWidth:0,drawingBufferHeight:0,isContextLost:()=>false}).bytes=1048576;
    assert.ok(ctx.refCount()<=8);
  }
  assert.equal(ctx.measure(),8);
});
