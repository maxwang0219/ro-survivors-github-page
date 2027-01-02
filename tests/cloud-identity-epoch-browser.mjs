import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
const baseline=process.env.RO_FIXTURE_BASE??"/tmp/ro-v218-npc-final-audit";
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
const origin="http://127.0.0.1:8904/";
try{
 for(const scenario of ["normal","refresh","switch-rpc","aba-rpc","logout-rpc","slot-aba","stale-session","switch-upload"]){
  const ctx=await browser.newContext({locale:"zh-TW",serviceWorkers:"block"});
  await ctx.route("**/*",async r=>{
   const u=r.request().url();if(!u.startsWith(origin))return r.abort();
   if(u===origin)return r.fulfill({contentType:"text/html",body:'<body><div id="charselect"></div><div id="npc-dialog" class="hidden"></div><div id="actions"></div></body>'});
   const p=new URL(u).pathname.slice(1);if(!/^[\w./-]+\.js$/.test(p)||p.includes(".."))return r.abort();
   for(const dir of [new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url), "file://"+baseline+"/ro-survivors-frontend-2026-12-02/"])try{return await r.fulfill({contentType:"text/javascript",body:await readFile(new URL(p,dir),"utf8")})}catch{}
   return r.abort();
  });
  const page=await ctx.newPage();await page.goto(origin);
  const result=await page.evaluate(async scenario=>{
   const {fingerprint,progress}=await import("./cloud-state.js"), {installCloud}=await import("./google-cloud-save.js");
   const {selectSaveSlot,captureSaveSlot}=await import("./save-slots.js");
   const key="ro.cloud.v1.https://fixture.supabase.co", chars="ro-survivors.characters.v1", bag="ro-survivors.account.v1";
   const old={format:"ro-survivors-save",version:1,exportedAt:new Date().toISOString(),data:{[chars]:[{id:"A",name:"Fixture",job:"knight",level:99,record:{runs:30,totalKills:1000},equipped:{}}],[bag]:{inventory:[],kafra:100,cards:{},jewels:{}}}};
   const local=structuredClone(old);local.data[bag].kafra=101;
   localStorage.setItem(key,JSON.stringify({owner:"A",revision:7,hash:await fingerprint(old),progress:progress(old)}));
   let selecting=false,callback,tick,owner="A",uploads=0,checks=0,head=7,applies=0,changeDone=false;
   const emit=(id,event="SIGNED_IN")=>{owner=id;callback(event,id?{user:{id},expires_at:Date.now()/1000+3600}:null)};
   const switchDuring=()=>{
    if(changeDone)return;changeDone=true;
    if(scenario==="refresh")emit("A","TOKEN_REFRESHED");
    else if(scenario==="aba-rpc"){emit("B");emit("A")}
    else if(scenario==="logout-rpc")emit(null,"SIGNED_OUT");
    else if(scenario==="slot-aba"){selectSaveSlot("test","B");selectSaveSlot("test","A")}
    else emit("B");
   };
   selectSaveSlot("test","A");
   const interval=window.setInterval;window.setInterval=f=>(tick=f,0);
   await installCloud({url:"https://fixture.supabase.co",publishableKey:"sb_publishable_fixture"},{
    actions:document.querySelector("#actions"),isSelecting:()=>selecting,read:()=>local,stamp:()=>Object.entries(local.data).map(([k,v])=>[k,JSON.stringify(v)]),captureSlot:captureSaveSlot,checkedSave:JSON.parse,ensureSaved:async()=>true,openPanel(){throw Error("Unexpected panel")},apply(){applies++}
   },()=>({auth:{onAuthStateChange(fn){callback=fn},getSession:async()=>{
    const captured=owner;
    if(scenario==="stale-session"&&!changeDone){switchDuring();await Promise.resolve()}
    return {data:{session:captured?{user:{id:captured}}:null}};
   }},rpc:async(_,args)=>{
    if(args.upload){uploads++;head++;if(scenario==="switch-upload")switchDuring()}
    else {checks++;if(["refresh","switch-rpc","aba-rpc","logout-rpc","slot-aba"].includes(scenario))switchDuring()}
    return {data:{revision:head,payload:JSON.stringify(old),history:[{at:new Date().toISOString()}]}};
   }}));
   window.setInterval=interval;
   emit("A","INITIAL_SESSION");selecting=true;
   await tick();
   return {uploads,checks,head,applies,base:JSON.parse(localStorage.getItem(key)),ui:document.querySelector("#google-cloud-save").textContent};
  },scenario);
  console.log("RESULT",scenario,JSON.stringify(result));if(["normal","refresh"].includes(scenario)){assert.equal(result.uploads,1,scenario);assert.equal(result.base.revision,8);}
  else if(scenario==="switch-upload"){assert.equal(result.uploads,1);assert.equal(result.base.revision,7);}
  else {assert.equal(result.uploads,0,scenario);assert.equal(result.base?.revision??7,7);}
  assert.equal(result.applies,0);
  console.log("PASS",scenario,JSON.stringify(result));await ctx.close();
 }
}finally{await browser.close()}
