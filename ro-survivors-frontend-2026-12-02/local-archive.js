export const version="2026.12.18 · 進階版 1";
const dbName="ro.local.archive.v1";
export async function archive(mode,key,value){
  const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open(dbName,1);
    r.onupgradeneeded=()=>r.result.createObjectStore("saves");
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction("saves",mode==="put"?"readwrite":"readonly"),s=tx.objectStore("saves");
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
export function monitor(client){
  let channel=null,active=null,sequence=0,message="尚未連線",count=0;
  const show=()=>{const p=document.getElementById("plus-peers");if(p)p.textContent=message};
  function reset(){
    sequence++;if(channel)client.removeChannel(channel).catch(()=>{});
    active=channel=null;count=0;message="未連線";show()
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
        const n=Math.max(0,Object.values(c.presenceState()).flat().length-1);
        message=n?"另有 "+n+" 個裝置或分頁在線，請避免同時遊玩。":"目前未偵測到其他連線。";
        if(n&&!count){
          const tip=document.createElement("div");tip.className="plus-tip";tip.textContent=message;
          document.body.append(tip);setTimeout(()=>tip.remove(),8000)
        }
        count=n;show();
      }).subscribe(status=>{
        if(tag!==sequence)return;
        if(status==="SUBSCRIBED")c.track({online:true}).catch(()=>{});
        else {message="無法確認其他裝置是否在線。";show()}
      })
    }catch{message="此瀏覽器暫時無法偵測其他裝置。";show()}
  }
  return {reset,start,get text(){return message}}
}
