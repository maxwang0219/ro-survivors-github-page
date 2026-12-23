export const version="2026.12.18 · 進階版 5";
const dbName="ro.local.archive.v1";
export async function archive(mode,key,value){
  const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open(dbName,1);
    r.onupgradeneeded=()=>r.result.createObjectStore("saves");
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction("saves",mode==="put"||mode==="pair"?"readwrite":"readonly"),s=tx.objectStore("saves");
      if(mode==="pair"){
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
        try{key.forEach((k,i)=>s.add(value[i],k))}catch(e){tx.abort();reject(e)}
        return
      }
      const r=mode==="put"?s.put(value,key):mode==="keys"?s.getAllKeys():s.get(key);
      tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);
    })
  }finally{db.close()}
}
let backup;
export function registerUpgrade(fn){backup=fn}
export async function beforeUpgrade(){
  try{await backup?.();return true}
  catch{return confirm("更新前備份未完成，仍要重新載入嗎？建議先取消並手動匯出。")}
}
export function presenceSummary(state,self){
  const tabs=new Map();
  for(const [key,entries] of Object.entries(state)){
    for(const item of entries){
      if(item.tab===self)continue;
      const id=item.tab||item.presence_ref||key;
      tabs.set(id,item.tab?(item.hidden?"背景":"前景"):"狀態未知");
    }
  }
  const counts=["前景","背景","狀態未知"].map(label=>{
    const n=[...tabs.values()].filter(v=>v===label).length;
    return n?label+" "+n:"";
  }).filter(Boolean);
  return tabs.size?"另有 "+tabs.size+" 個遊戲連線（"+counts.join("、")+"）。同一台裝置可有多個分頁，請避免同時遊玩。":"目前未偵測到其他遊戲連線。";
}
export function monitor(client){
  const tab=crypto.getRandomValues(new Uint32Array(4)).join('-');
  let refresh;
  let channel=null,active=null,sequence=0,message="尚未連線";
  const show=()=>{const p=document.getElementById("plus-peers");if(p)p.textContent=message};
  function reset(){
    if(refresh)document.removeEventListener("visibilitychange",refresh);
    refresh=null;
    sequence++;if(channel)client.removeChannel(channel).catch(()=>{});
    active=channel=null;message="未連線";show()
  }
  async function start(id){
    if(!id||active===id||!client.channel)return;
    reset();active=id;
    const tag=sequence;
    try{
      const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("ro-presence-v1."+id));
      if(tag!==sequence)return;
      const topic=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
      const c=channel=client.channel("save-"+topic);
      c.on("presence",{event:"sync"},()=>{
        if(tag!==sequence)return;
        message=presenceSummary(c.presenceState(),tab);
        show();
      }).subscribe(status=>{
        if(tag!==sequence)return;
        if(status==="SUBSCRIBED"){
          if(!refresh){
            refresh=()=>c.track({online:true,tab,hidden:document.hidden}).catch(()=>{});
            document.addEventListener("visibilitychange",refresh);
          }
          refresh();
        }
        else {message="無法確認其他裝置是否在線。";show()}
      })
    }catch{message="此瀏覽器暫時無法偵測其他裝置。";show()}
  }
  return {reset,start,get text(){return message}}
}
export function inspectProgress(save){
  const data=save.data,heroes=data["ro-survivors.characters.v1"]||[],account=data["ro-survivors.account.v1"]||{};
  const items=account.inventory??heroes.flatMap(c=>c.inventory||[]);
  const ids=new Map(),errors=new Set(),warn=new Set(),people=new Map();
  for(const i of items){
    if(ids.has(i.uid))errors.add("重複裝備識別碼");
    ids.set(i.uid,i);
  }
  for(const c of heroes){
    if(c.id&&people.has(c.id))errors.add("重複角色識別碼");
    people.set(c.id,c);
    const used=new Set();
    for(const uid of Object.values(c.equipped||{})){
      if(!uid)continue;
      if(!ids.has(uid))warn.add("穿戴欄有未找到的裝備");
      if(used.has(uid))warn.add("穿戴欄重複引用裝備");
      used.add(uid)
    }
  }
  for(const pool of [account.cards,account.jewels,account.materials])
    if(Object.values(pool||{}).some(n=>!Number.isSafeInteger(n)||n<0))errors.add("庫存數量異常");
  return {ids,people,account,errors:[...errors],warn:[...warn]}
}
export function compareProgress(a,b){
  const out=["本機 → 備份"];
  for(const id of new Set([...a.people.keys(),...b.people.keys()])){
    const x=a.people.get(id),y=b.people.get(id);
    const level=c=>c?"Lv."+c.level+" / Job "+(c.jobLevel||1):"無角色";
    if(!x||!y||level(x)!==level(y)||x.name!==y.name||JSON.stringify(x.equipped)!==JSON.stringify(y.equipped))
      out.push((x||y).name+" · "+level(x)+" → "+level(y)+(x&&y&&JSON.stringify(x.equipped)!==JSON.stringify(y.equipped)?" · 穿戴不同":""))
  }
  const count=(x,y)=>[...x.keys()].filter(k=>!y.has(k)).length;
  const changed=[...a.ids].filter(([k,v])=>b.ids.has(k)&&JSON.stringify(v)!==JSON.stringify(b.ids.get(k))).length;
  out.push("裝備 "+a.ids.size+" → "+b.ids.size+" · 僅本機 "+count(a.ids,b.ids)+" · 僅備份 "+count(b.ids,a.ids)+" · 內容不同 "+changed);
  out.push("卡普拉 "+(a.account.kafra||0)+" → "+(b.account.kafra||0));
  for(const [k,name] of [["cards","卡片"],["jewels","寶石"],["materials","材料"]]){
    const x=a.account[k]||{},y=b.account[k]||{},sum=p=>Object.values(p).reduce((n,v)=>n+v,0);
    const diff=Object.keys({...x,...y}).filter(id=>x[id]!==y[id]);
    out.push(name+"庫存 "+sum(x)+" → "+sum(y)+" · "+diff.length+" 種有差異");
    for(const id of diff.slice(0,6))out.push("　#"+id+"　"+(x[id]||0)+" → "+(y[id]||0));
    if(diff.length>6)out.push("　另有 "+(diff.length-6)+" 種")
  }
  return out.join("\n")
}

// Commit both originals in the same IndexedDB transaction.
export async function archivePair(prefix,local,cloud,revision){
  const keys=[prefix+"本機原檔",prefix+"雲端 v"+revision];
  await archive("pair",keys,[local,cloud]);
  for(const [i,key] of keys.entries()){
    if(await archive("get",key)!==[local,cloud][i])throw Error("封存驗證失敗")
  }
}
