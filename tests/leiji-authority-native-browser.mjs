import assert from "node:assert/strict";
import fs from "node:fs";
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url)),url="http://localhost/";
const main=fs.readFileSync(root+"build/main-B5fPZH1M.js","utf8");
const hook=`
window.__authorityNative={
 id:"authority-native-test",
 async setup(){
  cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
  let hero=st(this.id);if(!hero){hero={...OI("swordsman"),id:this.id,name:"Isolated Authority",slot:0,job:"swordsman",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};io(hero);await outfitStorage.flush();hero=st(this.id)}
  const available=flowSkills(hero),skills=[...available.keys()].slice(0,5),focus=skills.find(id=>available.get(id).deity);if(!focus)throw Error("no legal focus");
  this.plan={stage:"prontera",rounds:2,skills,focus,deity:focus,strategy:"safe",distance:"auto",targets:[],viewMode:4,autoRevive:false};
  this.session={id:this.id,round:1,plan:structuredClone(this.plan),difficulty:{...An,pace:1}};
  await startTrainingSession(this.session);Es.ticker.stop();
  if(!W?._m7Q)throw Error("native Leiji start failed");return this.status();
 },
 status(){const s=leijiAuthority.snapshot();return {mode:s.mode,phase:s.phase,hero:s.context?.heroId,stage:s.context?.stageId,epoch:s.context?.runEpoch,active:!!W?._m7Q,tactical:!!W&&trainingAuthorityAct(W),round:W?._m7Q?.round,serial:W?._m7Q?Object.keys($pX.z3(W._m7Q)):[],state:W?.state??null}},
 pause(){W.state="playing";_c();return this.status()},resume(){_c();return this.status()},
 async settle(){const g=W;g.time=600;g.kills=1;g.player.dead=false;g.state="over";await Pc(true);await outfitStorage.flush();return this.status()},
 stop(){const n=W?._m7Q?.button;n?.click();return this.status()},
 revoke(){const p=trainingAuthorityTask;revokeTrainingAuthority();return {status:this.status(),oldValid:!!p&&!!trainingAuthorityFor(this.session,"preflight")}},
 maintenanceControls(){const host=document.createElement("div"),read=$pX.mountTrainingMaintenance(host),before=read();host.querySelector("[data-maintenance-choice=warehouse]").checked=true;const after=read(),policy=trainingMaintenancePolicy(after);return {before,after,warehouse:policy.warehouse?.operations??null,refine:!!policy.refine,craft:!!policy.craft}},
 localDraftGuard(){const h=st(this.id),a=Pt();const good=trainingDraftSafe(h,structuredClone(h),structuredClone(a));const bad=structuredClone(a);bad.kafra=(bad.kafra||0)+1;return {good,spending:trainingDraftSafe(h,structuredClone(h),bad)}}
};`;
let browser;try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--enable-unsafe-swiftshader"]});
 const page=await browser.newPage({locale:"zh-TW",serviceWorkers:"block"}),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="warning"&&m.text().includes("Session unavailable"))console.error(m.text())});
 await page.route("**/*",r=>r.request().url().startsWith(url)?(p=>!p.includes("..")&&fs.existsSync(root+p)&&fs.statSync(root+p).isFile()?r.fulfill({path:root+p}):r.fulfill({status:404,body:""}))(decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html"):r.abort());
 await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+hook}));
 await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__authorityNative&&!document.querySelector("#sp-play").disabled,undefined,{timeout:60000});
 const a=await page.evaluate(()=>window.__authorityNative.setup());console.log("start",a);assert.equal(a.mode,"leiji");assert.equal(a.phase,"battle");assert.equal(a.tactical,true);assert.ok(!a.serial.some(k=>/authority|epoch|grant/i.test(k)));
 const opts=await page.evaluate(()=>window.__authorityNative.maintenanceControls());assert.deepEqual(opts.before,{refine:false,craft:false,warehouse:false});assert.deepEqual(opts.after,{refine:false,craft:false,warehouse:true});assert.deepEqual(opts.warehouse,["sell"]);assert.equal(opts.refine,false);assert.equal(opts.craft,false);
 const guard=await page.evaluate(()=>window.__authorityNative.localDraftGuard());assert.equal(guard.good,true);assert.equal(guard.spending,false);
 const pause=await page.evaluate(()=>window.__authorityNative.pause());assert.equal(pause.mode,"paused");assert.equal(pause.tactical,false);const resume=await page.evaluate(()=>window.__authorityNative.resume());assert.equal(resume.mode,"leiji");assert.equal(resume.tactical,true);
 const settled=await page.evaluate(()=>window.__authorityNative.settle());console.log("settled",settled);assert.equal(settled.mode,"resolving");assert.equal(settled.tactical,false);
 await page.waitForFunction(()=>window.__authorityNative.status().round===2,undefined,{timeout:30000});const next=await page.evaluate(()=>window.__authorityNative.status());console.log("round2",next);assert.equal(next.phase,"battle");assert.notEqual(next.epoch,a.epoch);assert.equal(next.tactical,true);
 const stopped=await page.evaluate(()=>window.__authorityNative.stop());assert.equal(stopped.mode,"manual");assert.equal(stopped.active,false);assert.equal(stopped.tactical,false);assert.deepEqual(errors,[]);console.log("native authority passed");
}finally{await browser?.close()}
