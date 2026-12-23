import {archive,archivePair,monitor,inspectProgress,compareProgress} from "./local-archive.js";
import {createClient} from "./vendor/cloud-supabase.js";
import {cloudConfig as privateCloud} from "./cloud-config.js";
import {direction, fingerprint, backupInterval, intervals, progress, regression, checkedCloud, encodeCloud} from "./cloud-state.js";

const deviceType = () => /iPad/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1)
  ? "iPad" : /iPhone/.test(navigator.userAgent) ? "iPhone" : /Android/.test(navigator.userAgent) ? "Android" : "電腦";
const storageSize = n => n<1048576 ? (n/1024).toFixed(1)+" KiB" : (n/1048576).toFixed(2)+" MiB";
const characters = save => save.data["ro-survivors.characters.v1"];
function summary(save) {
  const heroes = characters(save).map(c => c.name + " Lv." + (c.level ?? 1)).join("、") || "沒有角色";
  const account = save.data["ro-survivors.account.v1"] ?? {};
  const cards = Object.values(account.cards ?? {}).reduce((sum,n) => sum + n,0);
  return heroes + " · 卡普拉 " + (account.kafra ?? 0).toLocaleString("zh-TW") + " 點 · 庫存卡片 " + cards + " 張";
}
const date = at => new Date(at).toLocaleString("zh-TW");
const content = save => JSON.stringify(save.data);

// Only the private Google account accepted by ro_sync may use owner controls.
// Never infer ownership from a local save, a display name or a cached sync stamp.
const ownerProject=privateCloud.url;
let ownerVerified=false;
const ownerObservers=new Set();
export function watchCloudOwner(callback){
  ownerObservers.add(callback);
  callback(ownerVerified);
  return ()=>ownerObservers.delete(callback);
}
function setOwnerVerified(value){
  if(ownerVerified===value)return;
  ownerVerified=value;
  for(const callback of ownerObservers)callback(value);
}
export async function installCloud(config, game, makeClient = createClient) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url) ||
      !config.publishableKey.startsWith("sb_publishable_")) throw Error("Invalid public settings");
  const client = makeClient(config.url, config.publishableKey, {auth: {
    flowType: "pkce", detectSessionInUrl: false, persistSession: true, autoRefreshToken: true,
  }});
  const peers=monitor(client);
  const key = "ro.cloud.v1." + config.url;
  const trigger = document.createElement("button");
  trigger.setAttribute("aria-live", "polite");
  trigger.id = "google-cloud-save";
  trigger.className = "ro-btn small";
  trigger.type = "button";
  game.actions.append(trigger);
  const status = message => { trigger.textContent = message; };
  status("雲端存檔");
  let busy = false, panel, generation = 0;
  let failed = false, verified;
  const blocked = () => failed || localStorage.getItem(key + ".failed") === "1";
  window.addEventListener("ro-save-write-failed", () => {
    generation++;
    const firstFailure = !failed;
    failed = true;
    localStorage.removeItem(key);
    try { localStorage.setItem(key + ".failed", "1"); } catch {}
    status("存檔失敗");
    if (firstFailure) alert("本機進度未完整寫入，已暫停上傳。請勿清除網站資料，回到選角畫面比對雲端備份。");
  });
  window.addEventListener("ro-local-save-replaced", () => {
    generation++;
    failed = false;
    localStorage.removeItem(key + ".failed");
    localStorage.removeItem(key);
    localStorage.removeItem(key+".pending");
    status("請比對");
  });
  const intervalKey=key+".interval";
  const interval=()=>{
    try{return backupInterval(JSON.parse(localStorage.getItem(intervalKey)))}catch{return backupInterval()}
  };
  const pendingKey=key+".pending";
  function pending(){
    const n=Number(localStorage.getItem(pendingKey));
    return Number.isSafeInteger(n)&&n>0?n:0;
  }
  // Only suspend automatic writes against the exact baseline that conflicted.
  let reviewBase=null;
  function needsReview(){
    if(reviewBase!==localStorage.getItem(key))reviewBase=null;
    return reviewBase!==null;
  }
  function requestReview(before){
    if(!before||before!==localStorage.getItem(key))return;
    reviewBase=before;
    status("請比對");
    message("雲端進度有差異，已暫停自動同步。請在選角畫面點「請比對」。");
  }
  function resetPending(){localStorage.removeItem(pendingKey)}
  function message(text){
    const area=document.getElementById("go-stats");
    if(!area||document.getElementById("gameover")?.classList.contains("hidden"))return;
    let p=area.querySelector(".cloud-round-report");
    if(!p){p=document.createElement("p");p.className="save-note cloud-round-report";area.prepend(p)}
    p.textContent=text;
  }
  const invalid=reason=>Object.assign(Error(reason),{code:"BAD_SAVE"});
  const conflict=()=>Object.assign(Error("另一台裝置已更新，請回選角畫面比對。"),{code:"PT409"});
  async function verifiedSave(payload){
    try{return await checkedCloud(payload,game.checkedSave)}
    catch(e){throw invalid("備份完整性檢查未通過。請改用其他版本。")}
  }
  function checkIssues(save){
    const a=inspectProgress(save);
    if(a.errors.length)throw invalid("已暫停同步，請檢查存檔："+a.errors.join("、"))
  }
  async function prepare(save){
    checkIssues(save);
    try{return await encodeCloud(save,game.checkedSave,deviceType())}
    catch(e){throw invalid("暫停上傳："+e.message)}
  }
  function settings(){
    const wrap=document.createElement("div");
    wrap.className="pt-wrap cloud-intervals";
    wrap.setAttribute("role","group");
    wrap.setAttribute("aria-label","每幾場自動備份");
    notice("關卡結算自動備份 · 本機設定");
    panel.append(wrap);
    const info=document.createElement("p");info.className="save-note";info.setAttribute("aria-live","polite");
    panel.append(info);
    const paint=()=>{
      const n=interval();
      for(const b of wrap.children){
        const active=Number(b.value)===n;
        b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));
      }
      info.textContent=(n?"每 "+n+" 場備份，已累計 "+pending()+" 場。":"已關閉關卡備份。")+"選角畫面每 30 秒比對，進度衝突時暫停自動同步。換裝置前請等候「已同步」。";
    };
    for(const n of intervals){
      const b=document.createElement("button");b.type="button";b.className="inv-chip";b.value=String(n);
      b.textContent=n?n+" 場":"關閉";
      b.onclick=()=>{
        try{localStorage.setItem(intervalKey,String(n));if(!n)resetPending();paint()}
        catch{info.textContent="設定未儲存，請檢查本機空間。"}
      };
      wrap.append(b)
    }
    paint();
  }
  async function stageBackup(){
    const epoch=generation,before=localStorage.getItem(key);
    if(needsReview()||!before||!interval()||pending()<interval()||paused()||blocked())return;
    const user=await session(),base=user&&baseline(user);
    if(!base||generation!==epoch||before!==localStorage.getItem(key))return status("請比對");
    const safe=()=>generation===epoch&&!blocked()&&before===localStorage.getItem(key)&&interval()>0;
    let local;
    try{local=game.read()}catch{throw invalid("本機存檔讀取失敗，已停止備份。")}
    const roundCount=pending();
    if(!base.progress){message("請先回選角畫面比對，確認本機與雲端版本。");return status("請比對")}
    const risk=regression(base.progress,local);
    if(risk)throw invalid(risk+"，請回選角畫面比對。");
    if(!safe())return;
    status("備份中");message("正在備份本機進度…");
    try{await upload(user,local,base.revision,safe,roundCount)}
    catch(error){
      if(error?.code==="PT409"&&safe())return requestReview(before);
      throw error;
    }
    message("雲端備份完成 · "+date(baseline(user)?.at??Date.now()));
  }
  window.addEventListener("ro-stage-settled",()=>{
    try{
      const every=interval();
      if(!every||!localStorage.getItem(key)||blocked())return;
      const n=pending()+1;
      localStorage.setItem(pendingKey,String(n));
      if(n<every||needsReview())return;
      if(paused()||busy){message("備份待處理，下次結算或回選角畫面時重試。");return}
      void run(stageBackup);
    }catch{status("請比對");message("備份設定無法寫入，請檢查本機空間。")}
  });
  const paused = () => !navigator.onLine || document.hidden;
  const shown = () => panel?.isConnected && game.isSelecting() &&
    document.querySelector("#npc-dialog")?.classList.contains("hidden") === false;
  const idle = () => game.isSelecting() && !document.hidden &&
    document.querySelector("#npc-dialog")?.classList.contains("hidden");
  const notice = (message, style = "save-note") => {
    const p = document.createElement("p");
    p.className = style;
    p.textContent = message;
    panel.append(p);
  };
  function action(label, fn) {
    const b = document.createElement("button");
    b.className = "ro-btn";
    b.textContent = label;
    b.type = "button";
    b.onclick = () => run(fn, true);
    panel.append(b);
    return b;
  }
  async function run(fn, manual = false) {
    if (busy) return;
    busy = true;
    trigger.disabled = true;
    try {
      await fn();
    } catch (error) {
      const warning=error.code==="BAD_SAVE"||error.code==="PT409";
      status(warning?"請比對":navigator.onLine ? "同步待確認" : "離線存檔");
      if(!manual)message(warning?error.message:"備份未完成。進度保留在本機，請回選角畫面比對。");
      if (manual && shown()) {
        notice(error.code==="BAD_SAVE"?error.message:error.code === "PT409" ? "另一台裝置已更新，請重新比對。" :
          error.name === "QuotaExceededError" ? "瀏覽器儲存空間不足。請先保留備份，勿清除網站資料。" :
          error.code === "42501" ? "這個帳號沒有存取權，請確認 Google 帳號與資料庫設定。" :
          "同步未完成。請檢查網路、帳號、存檔或儲存空間，再重新比對。", "save-warning");
        action("重新比對", open);
      }
    } finally {
      busy = false;
      trigger.disabled = false;
    }
  }
  async function session() {
    const {data,error} = await client.auth.getSession();
    if (error) throw error;
    return data.session?.user;
  }
  async function rpc(user, args = {}) {
    const {data,error} = await client.rpc("ro_sync", {player_id:user.id, ...args});
    if (error) throw error;
    if (!Number.isSafeInteger(data?.revision) || data.revision < 0) throw Error("Bad version");
    return data;
  }
  function baseline(user) {
    let b;try{b=JSON.parse(localStorage.getItem(key)||"null")}catch{return null}
    return b?.owner === user.id && Number.isSafeInteger(b.revision) && b.hash ? b : null;
  }
  function remember(user, revision, hash, save, at, completed=pending()) {
    localStorage.setItem(key, JSON.stringify({owner:user.id, revision, hash, progress:progress(save),at:at||null}));
    reviewBase=null;
    const left=Math.max(0,pending()-completed);
    if(left)localStorage.setItem(pendingKey,String(left));else resetPending();
    verified=undefined;
    status("已同步");
  }
  // A delayed request must not change the save after leaving the selector or switching users.
  function matchesStamp(stamp){
    const now=game.stamp();
    return now.length===stamp.length&&stamp.every(([k,v],i)=>now[i][0]===k&&now[i][1]===v);
  }
  function guard(local, manual) {
    const token = generation, before = localStorage.getItem(key);
    const stamp=game.stamp?.(),original=stamp||!local?null:content(local);
    return () => token === generation && before === localStorage.getItem(key) &&
      (manual ? shown() : idle()) && (stamp?matchesStamp(stamp):!local||original === content(game.read()));
  }
  async function upload(user, local, revision, safe, completed=pending()) {
    if(blocked()||!characters(local).length)throw invalid("本機進度不完整，暫停上傳。");
    const {payload,hash}=await prepare(local);
    if(!safe()||blocked()||(await session())?.id!==user.id||!safe())throw conflict();
    if(completed>0&&baseline(user)?.hash===hash&&baseline(user)?.revision===revision){
      const remote=await rpc(user,{known:revision});
      if(remote.revision!==revision||!safe())throw conflict();
      remember(user,revision,hash,local,remote.history?.[0]?.at,completed);return;
    }
    const result=await rpc(user,{known:revision,upload:payload});
    if(result.revision!==revision+1||!safe())throw conflict();
    remember(user,result.revision,hash,local,result.history?.[0]?.at??new Date().toISOString(),completed);
  }
  async function download(user, remote, revision, safe, at) {
    checkIssues(remote);
    const hash=await fingerprint(remote);
    if(!safe()||(await session())?.id!==user.id||!safe())throw conflict();
    const token=generation;
    await game.apply(remote,safe);
    if(token!==generation)throw conflict();
    failed=false;
    localStorage.removeItem(key+".failed");
    remember(user,revision,hash,remote,at);
  }
  async function sync() {
    if (blocked()) return status("存檔失敗");
    if (!idle() || !localStorage.getItem(key)) return;
    if(needsReview())return status("請比對");
    if (paused()) return status("離線存檔");
    const user = await session();
    if (!user) return status("請登入");
    const base = baseline(user);
    if (!base) return status("請比對");
    // An unchanged device only needs to ask for the server revision. Check
    // the actual stored strings so changes in other tabs are never skipped.
    const stamp = game.stamp?.();
    const unchanged = () => {
      const now = game.stamp();
      return now.length === stamp.length && stamp.every(([k,v],i) => now[i][0] === k && now[i][1] === v);
    };
    const before = localStorage.getItem(key);
    const cached = stamp && verified?.base === before && verified.stamp.length === stamp.length &&
      stamp.every(([k,v],i) => verified.stamp[i][0] === k && verified.stamp[i][1] === v);
    status("同步中");
    const remote = await rpc(user,{known:base.revision});
    if (!idle() || before !== localStorage.getItem(key) || (stamp && !unchanged())) return status("請比對");
    if (cached && remote.revision === base.revision) {if(pending())resetPending();return status("已同步")}
    let local;try{local=game.read()}catch{throw invalid("本機進度不完整，已停止同步。")}
    const safe = guard(local,false);
    const hash = await fingerprint(local);
    if (!safe()) return;
    const choice = direction(base,hash,remote.revision,characters(local).length > 0);
    if (choice === "same") {
      if(pending())resetPending();
      if(!base.progress)remember(user,remote.revision,hash,local,remote.history?.[0]?.at);
      if (stamp) verified = {base:before, stamp};
      return status("已同步");
    }
    if (choice === "upload") {
      if(!base.progress||regression(base.progress,local)){if(safe())requestReview(before);return}
      return upload(user,local,remote.revision,safe);
    }
    if (choice === "download" || choice === "conflict") {
      const saved = await verifiedSave(remote.payload);
      if (await fingerprint(saved) === hash) {
        if (safe()) remember(user,remote.revision,hash,local,remote.history[0].at);
        return;
      }
      if (choice === "download" && !regression(progress(local),saved)) return download(user,saved,remote.revision,safe,remote.history[0].at);
    }
    if (safe()) requestReview(before);
  }

  async function open() {
    if (!game.isSelecting()) return;
    panel = game.openPanel("雲端存檔");
    notice("正在比對進度…");
    const user = await session();
    if (!shown()) return;
    panel.replaceChildren();
    if (!user) {
      notice("使用同一個 Google 帳號，在不同裝置接續遊玩。首次登入不會自動上傳或覆蓋。");
      action("使用 Google 登入", async () => {
        const redirectTo = new URL("./", location.href).href;
        sessionStorage.setItem(key + ".login","1");
        const {error} = await client.auth.signInWithOAuth({provider:"google",
          options:{redirectTo, queryParams:{prompt:"select_account"}}});
        if (error) throw error;
      });
      return;
    }
    notice(user.email);
    const presence=document.createElement("p");presence.id="plus-peers";presence.className="save-note";presence.textContent=peers.text;panel.append(presence);
    settings();
    action("重新比對",open);
    action("停止同步並登出", async () => {
      generation++;
      localStorage.removeItem(key);
      const {error} = await client.auth.signOut({scope:"local"});
      if (error) throw error;
      status("雲端存檔");
      await open();
    });
    let local;
    try { local = game.read(); }
    catch { notice("無法讀取本機進度，請先另存雲端備份。已停止此次同步。","save-warning"); }
    const safe = guard(local,true);
    if(local){
      const bytes=new Blob([JSON.stringify(local)]).size;
      notice("本機 · "+deviceType()+" · JSON "+storageSize(bytes)+" ／ 16 MiB 上限");
      if(bytes>=14*1024*1024)notice("接近備份容量上限，請先另存 JSON。","save-warning");
    }
    const cachedBase=baseline(user);
    if(cachedBase?.at)notice("本機上次同步的雲端版本 v"+cachedBase.revision+" · "+date(cachedBase.at));
    const remote = await rpc(user);
    if (!safe()) throw Error("Changed");
    let cloud=null,damaged=false;
    if(remote.revision)try{cloud=await verifiedSave(remote.payload)}
    catch{damaged=true;notice("最新雲端備份檢查失敗，已暫停自動取代。請預覽較早的版本。","save-warning")}
    if(!safe())throw conflict();
    if (local) notice("本機 · " + summary(local));
    if(!damaged)notice(cloud ? "雲端 · " + summary(cloud) + " · " + date(remote.history[0].at) : "雲端尚無存檔");
    if (cloud) {
      const src=["iPad","iPhone","Android","電腦"].includes(cloud.sourceDevice)?cloud.sourceDevice:"舊備份未記錄";
      notice("上次成功備份 v"+remote.revision+" · "+date(remote.history[0].at)+" · 來源 "+src+" · "+storageSize(new Blob([remote.payload]).size)+" · 已保留 "+remote.history.length+" 版");
    }
    if(local)notice("配裝、技能、掛機排程、販售門檻與統計隨進度同步。畫面及鎖定偏好留在此裝置。");
    for(const [name,save] of [["本機",local],["雲端",cloud]]){
      if(!save)continue;
      const a=inspectProgress(save),issues=[...a.errors,...a.warn];
      notice(name+"完整性檢查 · "+(issues.join("、")||"角色、裝備識別碼與庫存正常"),issues.length?"save-warning":"save-note")
    }
    if(local&&cloud){
      const detail=document.createElement("details"),title=document.createElement("summary"),diff=document.createElement("div");
      detail.className="pt-block";title.textContent="比較本機與雲端進度";diff.style.whiteSpace="pre-wrap";
      detail.append(title,diff);panel.append(detail);
      detail.ontoggle=()=>{if(detail.open&&!diff.textContent)diff.textContent=compareProgress(inspectProgress(local),inspectProgress(cloud))};
      const info=v=>v.customV1?.length??0;
      notice("自訂資料 · 本機 "+info(local)+" 組 ／ 雲端 "+info(cloud)+" 組");
      if(JSON.stringify(local.customV1)!==JSON.stringify(cloud.customV1))notice("自訂資料有差異。使用雲端進度會先備份本機，再取代相同項目。未包含的設定保留，統計不重複加總。","save-warning");
      const totals=v=>progress(v).reduce((r,c)=>[r[0]+c.runs,r[1]+c.kills],[0,0]);
      const [nr,nk]=totals(local),[cr,ck]=totals(cloud);
      notice("本機／雲端 · 累計場次 "+nr+"／"+cr+" · 擊殺 "+nk.toLocaleString("zh-TW")+"／"+ck.toLocaleString("zh-TW"));
      const warn=regression(progress(cloud),local);
      if(warn)notice("本機"+warn+"，請確認裝置與進度。","save-warning");
      notice(cloud.cloudHash?"雲端備份完整性檢查通過。":"舊版備份已檢查格式，尚無校驗碼。");
    }
    if (blocked()) notice("本機寫入曾失敗，已暫停上傳。請先下載雲端備份，再選用完整進度。","save-warning");
    const labelsKey="ro.custom.tools.v1.versionNames";
    const labels=JSON.parse(localStorage.getItem(labelsKey)||"{}");
    const nameOf=rev=>"v"+rev+(labels[rev]?" · "+labels[rev]:"");
    const pinPrefix=user.id+"|";
    const menu=document.createElement("details");menu.className="plus-archive";
    const heading=document.createElement("summary");heading.textContent="版本命名與重要存檔";menu.append(heading);panel.append(menu);
    function option(label,fn){action(label,fn);menu.append(panel.lastElementChild)}
    function exportPin(text){
      const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:"application/json"}));
      a.download="ro-personal-"+Date.now()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }
    const explain=document.createElement("p");explain.className="save-note";
    explain.textContent="名稱會隨下次同步保存。重要版本固定在此瀏覽器，不參與輪替。清除網站資料會移除封存，請另下載 JSON。";menu.append(explain);
    for(const entry of remote.history){
      const rev=entry.revision;
      option("命名 "+nameOf(rev),async()=>{
        if(!safe())throw conflict();
        const name=prompt("輸入版本名稱（最多 32 字）",labels[rev]||"");
        if(name==null)return;
        const next={...labels,[rev]:name.trim().slice(0,32)};
        for(const k of Object.keys(next))if(+k<remote.revision-12)delete next[k];
        localStorage.setItem(labelsKey,JSON.stringify(next));status("請比對");await open()
      });
      option("封存 "+nameOf(rev),async()=>{
        const row=rev===remote.revision?remote:await rpc(user,{restore_version:rev});
        if(!safe()||row.revision!==remote.revision)throw conflict();
        await verifiedSave(row.payload);
        const title=prompt("重要存檔名稱",nameOf(rev));
        if(!title?.trim())return;
        const key=pinPrefix+Date.now()+" · "+title.trim().slice(0,42);
        await archive("put",key,row.payload);await open();
      });
    }
    try{
      const keys=(await archive("keys")).filter(k=>k.startsWith(pinPrefix)).reverse();
      for(const k of keys)option("下載封存 · "+k.slice(pinPrefix.length+16),async()=>{
        if((await session())?.id!==user.id)throw conflict();
        const text=await archive("get",k);await verifiedSave(text);exportPin(text)
      });
    }catch{explain.textContent="目前無法使用本機封存，請直接下載完整備份。"}
    if (cloud && game.officialFile) {
      const official = game.officialFile(cloud);
      action("官方版相容匯出（JSON） · " + official.size, official.download);
      notice("匯出目前選取的雲端版本，檔名含 official。保留角色與物品，排除自訂設定、掛機、虛擬隊友及已結束爬塔的舊背包副本。暫停中的 ×4、×5 改為 ×3，雲端進度不變。");
    }
    if (cloud) action("下載自訂版完整雲端備份 · " + (new Blob([remote.payload]).size / 1000000).toFixed(2) + " MB", () => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([remote.payload], {type:"application/json"}));
      link.download = "ro-survivors-cloud-v" + remote.revision + ".json";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    });
    const hasLocal=!!local&&characters(local).length>0;
    const base=baseline(user);
    const localHash=local&&!damaged?await fingerprint(local):null;
    const same=!!(local&&cloud&&!blocked()&&localHash===(cloud.cloudHash??await fingerprint(cloud)));
    if(!safe())throw conflict();
    const mismatch=cloud&&base&&base.revision!==remote.revision;
    const localIssues=local?inspectProgress(local).errors:[];
    const cloudIssues=cloud?inspectProgress(cloud).errors:[];
    if(same){
      reviewBase=null;
      if(base?.revision===remote.revision&&base.hash===localHash){
        if(!base.progress)remember(user,remote.revision,base.hash,local,remote.history[0].at);
        status("已同步");
        notice("本機與雲端一致。可放心切換裝置。","save-status");
      }else action("啟用同步",async()=>{
        await recheck();
        remember(user,remote.revision,localHash,local,remote.history[0].at);
        await open()
      });
    }else{
      status("請比對");
      if(mismatch)requestReview(localStorage.getItem(key));
      if(mismatch)notice("上次同步 v"+base.revision+"，雲端目前 v"+remote.revision+"。版本號不能判斷哪份遊戲進度較多，請比較後手動選擇。","save-warning");
      if(cloud&&hasLocal)notice("進度會整份取代，無法合併。手動覆蓋前會在此瀏覽器封存雙方，可在「版本命名與重要存檔」下載。","save-warning");
      if(local&&!hasLocal)notice("本機沒有角色，不能上傳空白進度。");
      if(localIssues.length||cloudIssues.length)notice("存檔檢查有異常，請先匯出備份再處理。","save-warning");
    }
    async function recheck(){
      if(!safe()||(await session())?.id!==user.id||!safe())throw conflict();
      const latest=await rpc(user,{known:remote.revision});
      if(latest.revision!==remote.revision||!safe())throw conflict()
    }
    async function protectPair(){
      await recheck();
      if(!hasLocal||!cloud)return;
      const {payload,hash}=await prepare(local);
      if(hash!==localHash||!safe())throw conflict();
      try{
        const now=Date.now(),prefix=pinPrefix+now+" · "+new Date(now).toLocaleString("zh-TW")+" · ";
        await archivePair(prefix,payload,remote.payload,remote.revision);
      }catch{
        throw invalid("雙份封存失敗，未覆蓋進度。請檢查此瀏覽器的儲存空間，勿清除網站資料。")
      }
      await recheck()
    }
    const choose=async useLocal=>{
      const target=useLocal?"本機進度上傳至雲端":"雲端 v"+remote.revision+" 取代此裝置的進度";
      if(!safe())throw conflict();
      const both=hasLocal&&cloud;
      if(both){
        const total=s=>progress(s).reduce((n,c)=>n+c.runs,0);
        const counts="累計場次　本機 "+total(local)+" ／ 雲端 "+total(cloud);
        const report=compareProgress(inspectProgress(local),inspectProgress(cloud));
        if(!confirm("請核對差異（1/2）\n"+counts+"\n"+report+"\n\n下一步確認使用"+target))return;
      }
      if(!confirm((both?"最後確認（2/2）\n":"確認同步\n")+"使用"+target+"？\n"+summary(useLocal?local:cloud)+(both?"\n會先在此瀏覽器封存兩份存檔。取消可保持原狀。":"")))return;
      await protectPair();
      if(useLocal)await upload(user,local,remote.revision,safe);
      else await download(user,cloud,remote.revision,safe,remote.history[0].at);
      await open()
    };
    const locked=same||!local||damaged||!!localIssues.length||!!cloudIssues.length;
    action("使用本機進度",()=>choose(true)).disabled=locked||!hasLocal||blocked();
    action("使用雲端進度",()=>choose(false)).disabled=locked||!cloud;
    if (remote.history.length > 1) notice("雲端歷史 · 含最新版本共保留最近 5 版，還原前會檢查完整性。");
    for (const entry of remote.history.slice(1)) {
      action("預覽 "+nameOf(entry.revision)+" · " + date(entry.at),async () => {
        const row = await rpc(user,{restore_version:entry.revision});
        if (!safe() || row.revision !== remote.revision) throw Error("Changed");
        const save = await verifiedSave(row.payload);
        if (!confirm("將這份歷史進度還原到雲端與本機？本機會先備份。\n" + date(entry.at) + "\n" + summary(save)+(local?"\n"+compareProgress(inspectProgress(local),inspectProgress(save)):""))) return;
        if (!safe()) throw Error("Changed");
        if(local&&cloud){
          if(!confirm("確認還原歷史版本？會先在本機封存目前雙方進度，再取代雲端與本機。"))return;
          await protectPair()
        }
        const {payload}=await prepare(save);
        if(!safe()||(await session())?.id!==user.id||!safe())throw conflict();
        const result = await rpc(user,{known:remote.revision,upload:payload});
        await download(user,save,result.revision,safe,result.history?.[0]?.at);
        await open();
      });
    }
  }

  trigger.onclick = () => run(open,true);
  const tick = () => run(sync);
  let identity=null, accessEpoch=0, expiryTimer, retryTimer;
  function updateAccess(event,auth){
    const who=event==="SIGNED_OUT"?null:auth?.user;
    const epoch=++accessEpoch;
    clearTimeout(retryTimer);
    clearTimeout(expiryTimer);
    if(!who?.id || identity!==who.id){peers.reset();setOwnerVerified(false)}
    identity=who?.id??null;
    if(!identity)return;
    const expiry=auth.expires_at*1000;
    if(!Number.isFinite(expiry)||expiry<=Date.now())return setOwnerVerified(false);
    expiryTimer=setTimeout(()=>{
      if(epoch===accessEpoch){accessEpoch++;peers.reset();setOwnerVerified(false)}
    },expiry-Date.now());
    async function verify(){
      if(epoch!==accessEpoch)return;
      try{
        // Read only. A matching revision avoids downloading the backup again.
        let revision=0;
        try{revision=baseline(who)?.revision??0}catch{}
        await rpc(who,{known:revision});
        if(epoch===accessEpoch && Date.now()<expiry){setOwnerVerified(true);void peers.start(who.id)}
      }catch(error){
        if(epoch!==accessEpoch)return;
        if(error?.code==="42501" || error?.code==="PGRST301"){peers.reset();setOwnerVerified(false)}
        else retryTimer=setTimeout(verify,30000);
      }
    }
    // Supabase auth callbacks run under a lock. Do network work after they return.
    retryTimer=setTimeout(verify,0);
  }
  client.auth.onAuthStateChange((event,auth) => {
    if(makeClient===createClient && config===privateCloud && config.url===ownerProject)updateAccess(event,auth);
    if (event === "SIGNED_OUT") { resetPending();generation++; localStorage.removeItem(key); status("雲端存檔"); }
  });
  const url = new URL(location.href);
  let first = false;
  if (sessionStorage.getItem(key + ".login") && (url.searchParams.has("code") || url.searchParams.has("error"))) {
    sessionStorage.removeItem(key + ".login");
    const code = url.searchParams.get("code");
    for (const k of ["code","error","error_description","error_code"]) url.searchParams.delete(k);
    history.replaceState(null,"",url);
    await run(async () => {
      if (!code) throw Error("Canceled");
      const {error} = await client.auth.exchangeCodeForSession(code);
      if (error) throw error;
      first = true;
      status("請比對");
    });
  }
  function check() {
    if (!game.isSelecting() && localStorage.getItem(key)) status("雲端存檔");
    if (busy || !idle()) return;
    if (first) { first = false; return run(open,true); }
    return tick();
  }
  new MutationObserver(check).observe(document.getElementById("charselect"), {attributes:true,attributeFilter:["class"]});
  window.addEventListener("online", check);
  window.addEventListener("offline", () => status("離線存檔"));
  document.addEventListener("visibilitychange",check);
  // Retry after a fast return to the selector while a previous request was pending.
  window.addEventListener("pageshow",check);
  setInterval(check,30000);
  check();
}
