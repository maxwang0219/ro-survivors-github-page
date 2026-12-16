// Both editions run on one origin. Claim the save before importing any game state.
const entry=document.getElementById("edition-entry");
const upstream=location.pathname.endsWith("/upstream.html");
const query=new URLSearchParams(location.search);

function stop(message) {
  const dialog=document.createElement("dialog");
  dialog.style.cssText="max-width:min(84vw,360px);padding:24px;border:1px solid #859bce;border-radius:16px;color:#263d72;background:#f8fbff;font:600 16px/1.6 system-ui;text-align:center";
  const note=document.createElement("p");
  note.textContent=message;
  const retry=document.createElement("button");
  retry.className="ro-btn primary";
  retry.textContent="重新開啟";
  retry.onclick=()=>location.reload();
  dialog.append(note,retry);
  dialog.oncancel=e=>e.preventDefault();
  document.body.append(dialog);
  dialog.showModal();
}

async function play(lock) {
  if(!lock)return stop("這個瀏覽器已有遊戲開啟。請先回到原分頁，在角色選擇畫面切換版本，或關閉原分頁後重試。");
  let release;
  const closed=new Promise(resolve=>{release=resolve});
  window.addEventListener("pagehide",()=>release(),{once:true});
  window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
  const button=document.createElement("button");
  button.type="button";
  button.id="switch-edition";
  button.className="ro-btn small";
  button.textContent=upstream?"切換自訂版":"切換上游版";
  button.title="兩版共用角色、背包與雲端存檔";
  button.onclick=()=>{
    const cloud=document.getElementById("google-cloud-save");
    if(cloud?.disabled)return alert("雲端存檔處理中，請稍後再切換。");
    if(confirm("切換至"+(upstream?"自訂版":"上游版")+"？兩版共用角色、道具與點數，變更會互相反映。"))location.replace(upstream?"./":"./upstream.html");
  };
  document.getElementById("save-transfer-actions").append(button);
  try {await import(entry.dataset.game)}
  catch(error){console.error(error);stop("遊戲載入失敗，請確認網路連線後重試。")}
  await closed;
}

function start(){
  if(!upstream && (query.has("code")||query.has("error")) &&
      sessionStorage.getItem("ro.returnEdition")==="upstream"){
    sessionStorage.removeItem("ro.returnEdition");
    location.replace("./upstream.html"+location.search);
    return;
  }
  if(!navigator.locks)return stop("請使用支援分頁鎖定的新版 Safari、Chrome 或 Edge，以保護共用存檔。");
  navigator.locks.request("ro-survivors.shared-progress.v1",{ifAvailable:true},play)
    .catch(()=>stop("無法鎖定共用存檔，請關閉其他遊戲分頁後重試。"));
}
start();
