// Lock this browser's local progress before loading the game.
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
  if(!lock)return stop("這個瀏覽器已有遊戲開啟。請先回到原分頁，或關閉原分頁後重試。");
  let release;
  const closed=new Promise(resolve=>{release=resolve});
  window.addEventListener("pagehide",()=>release(),{once:true});
  window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
  try {await import("./build/main-B5fPZH1M.js")}
  catch(error){console.error(error);if(window.roBoot?.moduleFailed)window.roBoot.moduleFailed();else stop("遊戲載入失敗，請確認網路連線後重試。")}
  await closed;
}

function start(){
  if(!navigator.locks)return stop("請使用支援分頁鎖定的新版 Safari、Chrome 或 Edge，以保護共用存檔。");
  navigator.locks.request("ro-survivors.shared-progress.v1",{ifAvailable:true},play)
    .catch(()=>stop("無法鎖定共用存檔，請關閉其他遊戲分頁後重試。"));
}
start();
