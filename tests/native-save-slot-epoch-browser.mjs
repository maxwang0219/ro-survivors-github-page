import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
const baseline=process.env.RO_FIXTURE_BASE??"/tmp/ro-v218-npc-final-audit";
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
const origin="http://127.0.0.1:8905/";
try{
 for(const scenario of ["noop-selection","normal-replace","before-check-aba","after-commit-switch","after-commit-aba","after-commit-no-extras","provider-identity-change","concurrent-core-rollback","stale-file-preview","stale-history-preview","fresh-file-preview"]){
  const ctx=await browser.newContext({locale:"zh-TW",serviceWorkers:"block"});
  await ctx.route("**/*",async r=>{
   const u=r.request().url();if(!u.startsWith(origin))return r.abort();
   if(u===origin)return r.fulfill({contentType:"text/html",body:`<html lang="zh-TW"><body><div id="charselect"></div><div id="charcreate" class="hidden"></div><div id="splash" class="hidden"></div><div id="npc-dialog" class="hidden"><div class="ro-body"><div id="npc-text"></div><div id="npc-options"></div></div></div><div id="save-transfer-actions"><button id="save-export"></button><button id="save-import"></button><input id="save-import-file" type="file"><button id="save-history"></button></div><div id="save-code-actions"><button id="save-copy-code"></button><button id="save-paste-code"></button></div></body>`});
   const p=new URL(u).pathname.slice(1);if(!/^[\w./-]+\.js$/.test(p)||p.includes(".."))return r.abort();
   if(p==="cloud-config.js")return r.fulfill({contentType:"text/javascript",body:"export const cloudConfig={}"});
   for(const dir of [new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url), "file://"+baseline+"/ro-survivors-frontend-2026-12-02/"])try{return await r.fulfill({contentType:"text/javascript",body:await readFile(new URL(p,dir),"utf8")})}catch{}
   return r.abort();
  });
  const page=await ctx.newPage();page.on("console",m=>{if(m.type()==="error")console.error(m.text())});page.on("pageerror",e=>console.error(e.message));await page.goto(origin);
  const result=await page.evaluate(async scenario=>{
   const {selectSaveSlot,captureSaveSlot,savePrefix}=await import("./save-slots.js"),{progressStorage}=await import("./save-storage.js"),{replaceCustom,installSaveTransfer}=await import("./save-transfer.js");
   const chars="ro-survivors.characters.v1",bag="ro-survivors.account.v1";
   const a=selectSaveSlot("native","A").id,b=selectSaveSlot("native","B").id;selectSaveSlot("native","A");
   const hero={id:"A",name:"Fixture",job:"knight",slot:0,level:20,look:{gender:"m",hair:1,hairColor:1,cloth:0},record:{},equipped:{}};
   const data={[chars]:[hero],[bag]:{inventory:[],kafra:30}},old={[chars]:[hero],[bag]:{inventory:[],kafra:99}};
   const prev=new Map(Object.entries(old).map(([k,v])=>[k,JSON.stringify(v)]));
   for(const [k,v] of prev)progressStorage.setItem(a+k,v);
   progressStorage.setItem(b+chars,JSON.stringify([{...hero,id:"B",name:"Second"}]));progressStorage.setItem(b+bag,JSON.stringify({inventory:[],kafra:123}));
   await progressStorage.flush();localStorage.setItem("fixture-pref","old");
   let failed=false,epoch=captureSaveSlot(),external=true;
   const aba=()=>{selectSaveSlot("native","B");selectSaveSlot("native","A")};
   if(scenario==="noop-selection"){selectSaveSlot("native","A");return{same:epoch()}}
   if(scenario.endsWith("preview")){
    const dialog=(title,text,actions)=>{document.querySelector("#npc-dialog").classList.remove("hidden");document.querySelector("#npc-text").textContent=text;const options=document.querySelector("#npc-options");options.replaceChildren();for(const action of actions){const btn=document.createElement("button");btn.textContent=action.label;btn.onclick=action.run;options.append(btn)}};
    installSaveTransfer({translate:(...x)=>x[2],dialog,describeCharacter:c=>c.name,describeEquipment:()=>[],refresh(){},setPlayBlocked(){},checkpointRun(){},pauseProgressSync(){return false},isJob:()=>true,isStage:()=>true,maxCharacters:8});
    const wait=async f=>{for(let i=0;i<400;i++){if(f())return;await new Promise(r=>setTimeout(r,5))}throw Error("Fixture timeout: "+document.querySelector("#npc-text").textContent+" OPTIONS "+document.querySelector("#npc-options").textContent)};
    if(scenario==="stale-history-preview"){
      document.querySelector("#save-history").click();await wait(()=>!document.querySelector("#save-history-backup")?.disabled&&document.querySelector("#save-history-backup"));
      document.querySelector("#save-history-backup").click();await wait(()=>document.querySelector(".save-history-row button"));
      document.querySelector(".save-history-row button").click();const confirm=[...document.querySelectorAll("#npc-options button")].find(n=>n.textContent==="讀取存檔");if(!confirm)throw Error("No history preview");aba();confirm.click();
    }else{
      const save={format:"ro-survivors-save",version:1,exportedAt:new Date().toISOString(),data};
      const input=document.querySelector("#save-import-file"),dt=new DataTransfer();dt.items.add(new File([JSON.stringify(save)],"fixture.json",{type:"application/json"}));input.files=dt.files;input.dispatchEvent(new Event("change"));
      await wait(()=>[...document.querySelectorAll("#npc-options button")].find(n=>n.textContent==="備份並匯入"));
      const confirm=[...document.querySelectorAll("#npc-options button")].find(n=>n.textContent==="備份並匯入");
      if(scenario==="stale-file-preview")aba();
      confirm.click();
      if(scenario==="fresh-file-preview")await wait(()=>document.querySelector("#npc-text").textContent.includes("已匯入"));
    }
    await new Promise(r=>setTimeout(r,50));
   }else{
    let count=0;
    const nativeReplace=progressStorage.replace.bind(progressStorage);
    const wrapper={keys:()=>progressStorage.keys(),getItem:k=>progressStorage.getItem(k),replace:async(changes,check)=>{
      count++;
      if(count===1&&scenario==="before-check-aba")aba();
      await nativeReplace(changes,check);
      if(count!==1)return;
      if(scenario==="after-commit-switch")selectSaveSlot("native","B");
      if(["after-commit-aba","after-commit-no-extras"].includes(scenario))aba();
      if(scenario==="provider-identity-change")external=false;
      if(scenario==="concurrent-core-rollback"){aba();progressStorage.setItem(a+bag,JSON.stringify({inventory:[],kafra:77}));await progressStorage.flush()}
    }};
    try{await replaceCustom(prev,data,()=>true,scenario==="after-commit-no-extras"?[]:[["fixture-pref","new"]],wrapper,localStorage,()=>external)}catch{failed=true}
   }
   await progressStorage.flush();
   return {failed,a:JSON.parse(progressStorage.getItem(a+bag)).kafra,b:JSON.parse(progressStorage.getItem(b+bag)).kafra,pref:localStorage.getItem("fixture-pref"),epoch:epoch(),prefix:savePrefix()};
  },scenario);
  if(scenario==="noop-selection")assert.equal(result.same,true);
  else {
   assert.equal(result.b,123,scenario);
   if(["normal-replace","fresh-file-preview"].includes(scenario)){assert.equal(result.a,30,scenario);assert.equal(result.failed,false)}
   else if(scenario==="concurrent-core-rollback"){assert.equal(result.a,77);assert.equal(result.failed,true)}
   else {assert.equal(result.a,99,scenario);assert.equal(result.pref,"old",scenario);if(!scenario.endsWith("preview"))assert.equal(result.failed,true)}
  }
  console.log("PASS",scenario,JSON.stringify(result));await ctx.close();
 }
}finally{await browser.close()}
