import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import {chromium} from "playwright";
const chrome=process.env.CHROME_PATH??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true});
const origin="http://127.0.0.1:8904/";
const context=await browser.newContext({locale:"zh-TW",serviceWorkers:"block"});
try {
  await context.route("**/*",async route=>{
    const url=route.request().url();
    if(!url.startsWith(origin))return route.abort();
    if(url===origin)return route.fulfill({contentType:"text/html",body:'<body><div id="charselect"></div><div id="npc-dialog" class="hidden"></div><div id="actions"></div></body>'});
    const path=new URL(url).pathname.slice(1);
    if(!/^[\w./-]+\.js$/.test(path)||path.includes(".."))return route.abort();
    try{return route.fulfill({contentType:"text/javascript",body:await readFile(new URL("../ro-survivors-frontend-2026-12-02/"+path,import.meta.url),"utf8")})}
    catch{return route.abort()}
  });
  const page=await context.newPage();
  await page.goto(origin);
  const result=await page.evaluate(async()=>{
    const {progressStorage,progressSaved}=await import("./save-storage.js");
    const {fingerprint,progress}=await import("./cloud-state.js");
    const {withProfile}=await import("./cloud-profile.js");
    const {installCloud}=await import("./google-cloud-save.js");
    const roster="ro-survivors.characters.v1",bag="ro-survivors.account.v1";
    const baseKey="ro.cloud.v1.https://fixture.supabase.co";
    const read=()=>withProfile({format:"ro-survivors-save",version:1,exportedAt:"2026-12-31T00:00:00Z",data:{[roster]:JSON.parse(progressStorage.getItem(roster)),[bag]:JSON.parse(progressStorage.getItem(bag))}},localStorage);
    const stamp=()=>[...progressStorage.keys()].sort().map(k=>[k,progressStorage.getItem(k)]);
    const inventory=Array.from({length:10025},(_,i)=>({uid:"gear"+i,itemId:1105,quality:5,tier:4,refine:10,cards:[4001,null],jewels:["g.str.4",null],affixes:[{type:"skill",skill:"bash",value:0.2}],locked:i===1}));
    progressStorage.setItem(roster,JSON.stringify([{id:"A",name:"Fixture",job:"knight",level:99,record:{runs:30,totalKills:1000},equipped:{weapon:"gear0"}}]));
    progressStorage.setItem(bag,JSON.stringify({inventory,kafra:999,cards:{4001:42},jewels:{"g.str.4":11},materials:{m:2},kafraBag:{byHero:{A:inventory.slice(1,65).map(i=>i.uid)}}}));
    await progressStorage.flush();
    localStorage.setItem("ro.custom.tools.v1.flow.A",JSON.stringify({jobId:"lord_knight",mode:"clear"}));
    localStorage.setItem("leiji.plan.v1.A",JSON.stringify({stage:"prontera",skills:["bash"],focus:"bash",deity:"bash",focusCap:20,rounds:150}));
    const initial=read(),hash=await fingerprint(initial);
    localStorage.setItem(baseKey,JSON.stringify({owner:"fixture",revision:7,hash,progress:progress(initial)}));
    let select=false,tick,head=7,uploads=0,checks=0,payload=null,applies=0;
    const nativeSetInterval=window.setInterval;
    window.setInterval=fn=>(tick=fn,0);
    await installCloud({url:"https://fixture.supabase.co",publishableKey:"sb_publishable_fixture"},{
      actions:document.querySelector("#actions"),isSelecting:()=>select,read,stamp,
      checkedSave:JSON.parse,ensureSaved:progressSaved,openPanel(){throw Error("Unexpected panel")},apply(){applies++}
    },()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user:{id:"fixture"}}}})},
      rpc:async(_,args)=>{
        if(args.upload){if(args.known!==head)throw Error("Fixture race");uploads++;payload=args.upload;head++}
        else checks++;
        return {data:{revision:head,payload:payload??JSON.stringify(initial),history:[{at:"2026-12-31T00:00:00Z"}]}};
      }}));
    window.setInterval=nativeSetInterval;
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,key){
      if(key===bag)throw new DOMException("Fixture quota exhausted","QuotaExceededError");
      return put.call(this,value,key);
    };
    const changed=JSON.parse(progressStorage.getItem(bag));changed.kafra+=25;changed.kafraBag.byHero.A.push("gear66");
    progressStorage.setItem(bag,JSON.stringify(changed));
    await progressStorage.flush().catch(()=>{});
    const failedState=progressStorage.state;
    select=true;await tick();
    const blocked={uploads,checks,head,state:progressStorage.state,base:JSON.parse(localStorage.getItem(baseKey)).revision,ui:document.querySelector("#google-cloud-save").textContent};
    IDBObjectStore.prototype.put=put;
    await tick();
    const saved={uploads,checks,head,state:progressStorage.state,base:JSON.parse(localStorage.getItem(baseKey)).revision,ui:document.querySelector("#google-cloud-save").textContent};
    const uploaded=JSON.parse(payload);
    // A second device updates the remote revision, while local changes remain.
    head++;const extra=JSON.parse(progressStorage.getItem(bag));extra.kafra++;
    progressStorage.setItem(bag,JSON.stringify(extra));await progressStorage.flush();await tick();
    return {failedState,blocked,saved,uploadedCount:uploaded.data[bag].inventory.length,locationCount:uploaded.data[bag].kafraBag.byHero.A.length,kafra:uploaded.data[bag].kafra,gear:uploaded.data[bag].inventory[1],plan:uploaded.customV1.find(r=>r[0]==="plan")?.[2],size:new Blob([payload]).size,conflict:{uploads,head,local:JSON.parse(progressStorage.getItem(bag)).kafra,applies,ui:document.querySelector("#google-cloud-save").textContent}};
  });
  assert.equal(result.failedState,"failed");
  assert.deepEqual(result.blocked,{uploads:0,checks:1,head:7,state:"failed",base:7,ui:"請比對"});
  assert.equal(result.saved.uploads,1);assert.equal(result.saved.head,8);assert.equal(result.saved.state,"saved");assert.equal(result.saved.base,8);
  assert.equal(result.uploadedCount,10025);assert.equal(result.locationCount,65);assert.equal(result.kafra,1024);assert.equal(result.gear.locked,true);assert.equal(result.plan.focusCap,20);
  assert.equal(result.conflict.uploads,1);assert.equal(result.conflict.local,1025);assert.equal(result.conflict.applies,0);assert.equal(result.conflict.ui,"請比對");
  console.log(JSON.stringify(result));
} finally { await context.close();await browser.close() }
