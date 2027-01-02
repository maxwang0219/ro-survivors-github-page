import {archive,archivePair,monitor,inspectProgress,compareProgress} from "./local-archive.js";
import {createClient} from "./vendor/cloud-supabase.js";
import {cloudConfig as privateCloud} from "./cloud-config.js";
import {direction, fingerprint, progress, regression, checkedCloud, encodeCloud} from "./cloud-state.js";
import {createLeijiAdviceSync,LEIJI_ADVICE_MANUAL_EVENT} from "./standalone-leiji-advice-sync.js";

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
// Only record fixed event codes. Never store OAuth responses or error messages.
const accessLabels={
  missing:"找不到登入狀態，請重新登入", signedOut:"收到登出通知，原因未提供",
  manual:"本機手動登出", changed:"切換帳號", denied:"帳號無存取權",
  expired:"驗證已到期，等待更新", invalid:"憑證驗證失敗",
  offline:"網路離線", retry:"連線或驗證未完成，稍後重試",
  recovered:"登入驗證已恢復", refreshLost:"更新憑證已失效，請重新登入",
  revoked:"登入工作階段已失效", storage:"無法讀取登入資料"
};
function accessHistory(store){
  const key="ro.cloud.auth-history.v1";
  function read(){
    try{return JSON.parse(store.getItem(key)||"[]").filter(row=>Number.isFinite(row?.at)&&Object.hasOwn(accessLabels,row.code)).slice(0,20)}
    catch{return []}
  }
  return { read, add(code){
    if(!Object.hasOwn(accessLabels,code))return;
    try{
      const rows=read(),at=Date.now();
      if(rows[0]?.code===code&&at-rows[0].at<300000)return;
      store.setItem(key,JSON.stringify([{at,code},...rows].slice(0,20)));
    }catch{}
  }};
}
function accessError(error){
  if(["refresh_token_not_found","refresh_token_already_used"].includes(error?.code))return "refreshLost";
  if(["session_not_found","session_expired"].includes(error?.code))return "revoked";
  if(error?.code==="42501")return "denied";
  if(error?.code==="PGRST301")return "invalid";
  return error?.name==="SecurityError"?"storage":"retry";
}
function sessionWatch(auth,history,onSession){
  let last=null,epoch=0,pending=false,failures=0,next=0,manual=false,interrupted=false,retry;
  function note(code){
    if(code==="recovered"&&!interrupted)return;
    interrupted=code!=="recovered";
    history.add(code);
  }
  function event(kind,session){
    epoch++;
    clearTimeout(retry);
    const previous=last;
    last=kind==="SIGNED_OUT"?null:session;
    failures=next=0;
    if(kind==="SIGNED_OUT")note(manual?"manual":"signedOut");
    else if(previous&&last&&previous.user.id!==last.user.id)note("changed");
    onSession(kind,last);
  }
  async function check(force=false){
    if(pending||manual||document.hidden||!navigator.onLine||!last||(!force&&Date.now()<next))return;
    pending=true;
    const seen=epoch;
    try{
      // getSession uses the SDK's refresh lock and renews near-expiry sessions.
      const {data,error}=await auth.getSession();
      if(error)throw error;
      if(seen!==epoch)return;
      const session=data?.session;
      if(!session){note("missing");event("SESSION_MISSING",null);return}
      if(session.user.id!==last.user.id||session.access_token!==last.access_token||
          session.expires_at!==last.expires_at||failures||force||last.expires_at*1000<=Date.now()){
        event("RECHECK",session);
      }
    }catch(error){
      const code=accessError(error);
      if(seen!==epoch){
        if(!last&&!manual&&["refreshLost","revoked"].includes(code))note(code);
        return;
      }
      note(code);
      next=Date.now()+Math.min(60000,5000*2**Math.min(4,failures++));
      if(["refreshLost","revoked"].includes(code))event("SESSION_MISSING",null);
      else {clearTimeout(retry);retry=setTimeout(()=>void check(),Math.max(1,next-Date.now()))}
    }finally{pending=false}
  }
  return {event,check,note,manual(value){manual=value}};
}
let ownerVerified=false,verifiedId=null;
const ownerObservers=new Set();
export function watchCloudOwner(callback){
  ownerObservers.add(callback);
  callback(ownerVerified,verifiedId);
  return ()=>ownerObservers.delete(callback);
}
function setOwnerVerified(value,id=null){
  verifiedId=value?id:null;
  if(ownerVerified===value)return;
  ownerVerified=value;
  for(const callback of ownerObservers)callback(value,verifiedId);
}
export async function installCloud(config, game, makeClient = createClient) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url) ||
      !config.publishableKey.startsWith("sb_publishable_")) throw Error("Invalid public settings");
  const client = makeClient(config.url, config.publishableKey, {auth: {
    flowType: "pkce", detectSessionInUrl: false, persistSession: true, autoRefreshToken: true,
  }});
  const peers=monitor(client);
  // Only this separately enabled, authenticated RPC may move NPC conclusions.
  // A missing endpoint, offline device or quota issue never blocks the game save.
  let adviceTimer=null;
  const adviceScope=()=>config.npcAdviceSync===true&&game.adviceScope&&ownerVerified&&verifiedId?game.adviceScope(verifiedId):null;
  const advice=createLeijiAdviceSync({
    scope:adviceScope,
    active:()=>config.npcAdviceSync===true&&ownerVerified&&!!verifiedId&&navigator.onLine&&!document.hidden,
    request:async args=>{
      const who=verifiedId,user=await session();
      if(!ownerVerified||verifiedId!==who||user?.id!==who)throw Error("Owner changed");
      const {data,error}=await client.rpc("ro_npc_advice_sync",{player_id:who,...args});if(error)throw error;return data;
    }
  });
  const runAdvice=async(force=false)=>{
    const outcome=await advice.sync({force});
    if(outcome.status==="ok"&&outcome.received>0)window.dispatchEvent(new Event("ro-leiji-advice-synced"));
    return outcome;
  };
  const queueAdvice=(immediate=false)=>{
    if(config.npcAdviceSync!==true)return;
    clearTimeout(adviceTimer);adviceTimer=setTimeout(async()=>{
      await runAdvice(immediate);
    },immediate?0:30000);
  };
  if(config.npcAdviceSync===true){
    // This button does not call the normal save uploader or importer.
    window.addEventListener(LEIJI_ADVICE_MANUAL_EVENT,event=>{
      const detail=event.detail;if(typeof detail?.complete!=="function")return;
      detail.handled=true;
      if(!navigator.onLine){detail.complete({status:"offline"});return;}
      if(!ownerVerified||!verifiedId){detail.complete({status:"login"});return;}
      if(!adviceScope()?.heroes?.length){detail.complete({status:"no-roster"});return;}
      void runAdvice(true).then(detail.complete,()=>detail.complete({status:"unavailable"}));
    });
    watchCloudOwner(ok=>{if(ok)queueAdvice(true)});
    window.addEventListener("ro-leiji-advice-confirmed",()=>queueAdvice());
    window.addEventListener("ro-leiji-npc-opened",()=>queueAdvice());
    window.addEventListener("ro-prefs-applied",()=>queueAdvice(true));
    // Reconnect must retry a failed recent poll immediately, not wait out
    // the five-minute normal polling throttle. Owner/roster/quota still gate it.
    window.addEventListener("online",()=>queueAdvice(true));
    window.addEventListener("pageshow",()=>queueAdvice());
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)queueAdvice()});
    setInterval(()=>queueAdvice(),300000);
  }

  const key = "ro.cloud.v1." + config.url;
  const trigger = document.createElement("button");
  trigger.setAttribute("aria-live", "polite");
  trigger.id = "google-cloud-save";
  trigger.className = "ro-btn small";
  trigger.type = "button";
  game.actions.append(trigger);
  const lastSync=document.createElement("small");
  lastSync.className="ro-sync-date";lastSync.hidden=true;game.actions.after?.(lastSync);
  function syncDate(base){
    lastSync.textContent=base?.at?"上次同步 "+date(base.at):"";
    if(trigger.dataset)trigger.dataset.synced=lastSync.textContent;
    lastSync.hidden=!base?.at;
  }
  const status = message => { trigger.textContent = message === "雲端存檔" ? "Google 雲端存檔" : message; };
  status("雲端存檔");
  let busy = false, panel, generation = 0;
  let authIdentity, identityEpoch=0;
  const identityCurrent=(owner,epoch)=>epoch===identityEpoch&&authIdentity===owner;
  function observeIdentity(owner){
    if(authIdentity===owner)return;
    const previous=authIdentity;
    authIdentity=owner;
    identityEpoch++;
    if(previous!==undefined){
      // Do not erase another owner's durable baseline on account switch,
      // but require an explicit comparison before it can ever be reused.
      generation++;
      verified=undefined;
      reviewBase=localStorage.getItem(key);
      syncDate(null);
      status("請比對");
    }
  }
  const scope=()=>game.captureSlot?.()??(()=>true);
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
    status("請比對");
  });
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
    const epoch=identityEpoch,sameScope=scope();
    b.onclick = () => run(async()=>{
      if(fn!==open&&(epoch!==identityEpoch||!sameScope()))throw conflict();
      await fn();
    }, true);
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
    const epoch=identityEpoch,previous=authIdentity;
    const {data,error} = await client.auth.getSession();
    if(error)throw error;
    const user=data.session?.user;
    if(epoch!==identityEpoch&&(previous!==undefined||authIdentity!==(user?.id??null)))throw conflict();
    observeIdentity(user?.id??null);
    return user;
  }
  async function rpc(user, args = {}) {
    const epoch=identityEpoch;
    if(!identityCurrent(user.id,epoch))throw conflict();
    const {data,error} = await client.rpc("ro_sync", {player_id:user.id, ...args});
    if(!identityCurrent(user.id,epoch))throw conflict();
    if (error) throw error;
    if (!Number.isSafeInteger(data?.revision) || data.revision < 0) throw Error("Bad version");
    return data;
  }
  function baseline(user) {
    let b;try{b=JSON.parse(localStorage.getItem(key)||"null")}catch{return null}
    return b?.owner === user.id && Number.isSafeInteger(b.revision) && b.hash ? b : null;
  }
  function remember(user, revision, hash, save, at) {
    localStorage.setItem(key, JSON.stringify({owner:user.id, revision, hash, progress:progress(save),at:at||null}));
    syncDate({at});
    reviewBase=null;
    verified=undefined;
    status("已同步");
    if (game.isSelecting()) game.migratePresets?.();
  }
  // A delayed request must not change the save after leaving the selector or switching users.
  function matchesStamp(stamp){
    const now=game.stamp();
    return now.length===stamp.length&&stamp.every(([k,v],i)=>now[i][0]===k&&now[i][1]===v);
  }
  function guard(local, manual, user) {
    const token = generation, before = localStorage.getItem(key), epoch=identityEpoch, sameScope=scope();
    const stamp=game.stamp?.(),original=stamp||!local?null:content(local);
    return () => token === generation && identityCurrent(user.id,epoch) && sameScope() && before === localStorage.getItem(key) &&
      (manual ? shown() : idle()) && (stamp?matchesStamp(stamp):!local||original === content(game.read()));
  }
  // The IndexedDB adapter displays queued writes before their transaction
  // commits. Do not send an undurable snapshot to the cloud or acknowledge it.
  async function requireLocalSave(safe){
    if(game.ensureSaved&&!await game.ensureSaved())
      throw invalid("本機存檔尚未完整寫入，已暫停上傳。請先保留備份並重新比對。");
    if(!safe())throw conflict();
  }
  async function upload(user, local, revision, safe) {
    if(blocked()||!characters(local).length)throw invalid("本機進度不完整，暫停上傳。");
    await requireLocalSave(safe);
    const {payload,hash}=await prepare(local);
    if(!safe()||blocked()||(await session())?.id!==user.id||!safe())throw conflict();
    const epoch=generation,before=localStorage.getItem(key),sameScope=scope();
    const result=await rpc(user,{known:revision,upload:payload});
    // A selector upload can finish after play resumes. Acknowledge only its
    // snapshot, never apply it to the running game or claim later changes synced.
    if(result.revision!==revision+1||epoch!==generation||!sameScope()||blocked()||before!==localStorage.getItem(key))throw conflict();
    const current=safe();
    remember(user,result.revision,hash,local,result.history?.[0]?.at??new Date().toISOString());
    if(!current)status("待同步");
  }
  async function download(user, remote, revision, safe, at) {
    checkIssues(remote);
    const hash=await fingerprint(remote);
    if(!safe()||(await session())?.id!==user.id||!safe())throw conflict();
    const token=generation,epoch=identityEpoch,sameScope=scope();
    const contextCurrent=()=>token===generation&&identityCurrent(user.id,epoch)&&sameScope();
    await game.apply(remote,safe,contextCurrent);
    if(!contextCurrent())throw conflict();
    failed=false;
    localStorage.removeItem(key+".failed");
    remember(user,revision,hash,remote,at);
  }
  async function sync() {
    if (blocked()) return status("存檔失敗");
    if (!idle() || !localStorage.getItem(key)) return;
    if(needsReview())return status("請比對");
    if (paused()) return status("離線存檔");
    const originScope=scope();
    const user = await session();
    if (!originScope())throw conflict();
    if (!user) return status("請登入");
    if(!idle())return;
    const base = baseline(user);syncDate(base);
    if (!base) return status("請比對");
    // An unchanged device only needs to ask for the server revision. Check
    // the actual stored strings so changes in other tabs are never skipped.
    const stamp = game.stamp?.();
    const unchanged = () => {
      const now = game.stamp();
      return now.length === stamp.length && stamp.every(([k,v],i) => now[i][0] === k && now[i][1] === v);
    };
    const before = localStorage.getItem(key),epoch=identityEpoch,sameScope=scope();
    const cached = stamp && verified?.base === before && verified.stamp.length === stamp.length &&
      stamp.every(([k,v],i) => verified.stamp[i][0] === k && verified.stamp[i][1] === v);
    // Coalesce duplicate foreground/selection events only for verified, byte-identical saves.
    if(cached&&Date.now()>=verified.at&&Date.now()-verified.at<60000)return status("已同步");
    status("同步中");
    const remote = await rpc(user,{known:base.revision});
    if (!idle() || !identityCurrent(user.id,epoch) || !sameScope() || before !== localStorage.getItem(key) || (stamp && !unchanged())) return status("請比對");
    if (cached && remote.revision === base.revision) {verified.at=Date.now();return status("已同步")}
    const excluded=[];
    let local;try{local=game.read(excluded)}catch{throw invalid("本機進度不完整，已停止同步。")}
    const safe = guard(local,false,user);
    if(excluded.length){if(safe())requestReview(before);return}
    const hash = await fingerprint(local);
    if (!safe()) return;
    const choice = direction(base,hash,remote.revision,characters(local).length > 0);
    if (choice === "same") {
      if(!base.progress)remember(user,remote.revision,hash,local,remote.history?.[0]?.at);
      else if(safe() && idle())game.migratePresets?.();
      if (stamp) verified = {base:before, stamp, at:Date.now()};
      return status("已同步");
    }
    if (choice === "upload") {
      if(!base.progress||regression(base.progress,local)){if(safe())requestReview(before);return}
      return upload(user,local,remote.revision,safe);
    }
    if (choice === "download" || choice === "conflict") {
      const saved = await verifiedSave(remote.payload);
      if (await fingerprint(saved) === hash) {
        if (safe()) remember(user,remote.revision,hash,local,remote.history?.[0]?.at);
        return;
      }
      if (choice === "download" && !regression(progress(local),saved)) return download(user,saved,remote.revision,safe,remote.history[0].at);
    }
    if (safe()) requestReview(before);
  }

  function diagnostics(){
    const details=document.createElement("details"),head=document.createElement("summary");
    head.textContent="登入診斷紀錄（此裝置最近 20 筆）";
    details.append(head);
    const rows=historyLog.read();
    if(!rows.length)details.append("尚無登入異常紀錄");
    for(const {at,code} of rows){
      const line=document.createElement("p");
      line.className="save-note";
      line.textContent=date(at)+" · "+accessLabels[code];
      details.append(line);
    }
    panel.append(details);
  }
  async function open() {
    if (!game.isSelecting()) return;
    const originScope=scope();
    panel = game.openPanel("雲端存檔");
    notice("正在比對進度…");
    let user;
    try{user=await session()}catch(error){health.note(accessError(error));if(shown()){panel.replaceChildren();diagnostics()}throw error}
    if (!shown()||!originScope()) return;
    panel.replaceChildren();
    if (!user) {
      diagnostics();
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
    diagnostics();
    const presence=document.createElement("p");presence.id="plus-peers";presence.className="save-note";presence.textContent=peers.text;panel.append(presence);
    notice("關卡結算只存本機。回到選角畫面後會自動比對，每 5 分鐘再檢查一次。換裝置前請等候「已同步」。");
    action("重新比對",open);
    action("停止同步並登出", async () => {
      generation++;
      localStorage.removeItem(key);
      health.manual(true);
      let error;
      try{({error}=await client.auth.signOut({scope:"local"}))}finally{health.manual(false)}
      if (error) throw error;
      status("雲端存檔");
      await open();
    });
    let local;
    const recovery=[];
    try { local = game.read(recovery); }
    catch (error) { notice("無法讀取本機進度，已停止同步。請至存檔紀錄下載本機救援副本。[R2 · "+(game.backupIssue?.(error)??"讀取失敗")+"]","save-warning"); }
    if(recovery.length)notice("以下設定格式異常，保留在本機，未納入同步："+recovery.map(x=>x.type+(x.id?" ("+x.id+")":"")).join("、")+"。請至存檔紀錄按立即備份，下載異常設定原文。","save-warning");
    const safe = guard(local,true,user);
    if(local){
      const bytes=new Blob([JSON.stringify(local)]).size;
      notice("本機 · "+deviceType()+" · JSON "+storageSize(bytes)+" ／ 16 MiB 上限");
      if(bytes>=14*1024*1024)notice("接近備份容量上限，請先另存 JSON。","save-warning");
    }
    const cachedBase=baseline(user);syncDate(cachedBase);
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
    if(local)notice("配裝、各流派武器偏好與手動鎖定、技能、掛機排程、販售門檻與統計隨進度同步。畫面與螢幕鎖定留在此裝置。");
    for(const [name,save] of [["本機",local],["雲端",cloud]]){
      if(!save)continue;
      const a=inspectProgress(save),issues=[...a.errors,...a.warn];
      notice(name+"完整性檢查 · "+(issues.join("、")||"角色、裝備識別碼與庫存正常"),issues.length?"save-warning":"save-note")
    }
    if(local&&cloud){
      const table=document.createElement("table");table.className="ro-compare";
      const row=(...values)=>{
        const tr=table.insertRow();
        for(const val of values)tr.insertCell().textContent=String(val);
      };
      const left=inspectProgress(local),right=inspectProgress(cloud);
      row("存檔項目","本機","雲端");
      const sum=v=>Object.values(v||{}).reduce((a,b)=>a+Number(b||0),0);
      for(const [name,read] of [["卡普拉點",x=>x.account.kafra],["裝備",x=>x.ids.size],["庫存卡片",x=>sum(x.account.cards)],["庫存寶石",x=>sum(x.account.jewels)]]){
        row(name,...[left,right].map(x=>Number(read(x)||0).toLocaleString("zh-TW")));
      }
      for(const id of new Set([...left.people.keys(),...right.people.keys()])){
        row((left.people.get(id)||right.people.get(id)).name,...[left,right].map(x=>x.people.has(id)?"Lv."+x.people.get(id).level:"缺少"));
      }
      panel.append(table);
      const older=regression(progress(local),cloud);
      if(older)notice("雲端"+older+"，使用雲端可能失去本機進度。","save-warning");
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
        const text=await archive("get",k);await verifiedSave(text);if(!safe())throw conflict();exportPin(text)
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
        if(!safe())throw conflict();
        const row = await rpc(user,{restore_version:entry.revision});
        if (!safe() || row.revision !== remote.revision) throw Error("Changed");
        const save = await verifiedSave(row.payload);
        if (!confirm("將這份歷史進度還原到雲端與本機？本機會先備份。\n" + date(entry.at) + "\n" + summary(save)+(local?"\n"+compareProgress(inspectProgress(local),inspectProgress(save)):""))) return;
        if (!safe()) throw Error("Changed");
        if(local&&cloud){
          if(!confirm("確認還原歷史版本？會先在本機封存目前雙方進度，再取代雲端與本機。"))return;
          await protectPair()
        }
        await requireLocalSave(safe);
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
  const historyLog=accessHistory(localStorage);
  const health=sessionWatch(client.auth,historyLog,(event,auth)=>updateAccess(event,auth,health));
  const privateAccess=makeClient===createClient && config===privateCloud && config.url===ownerProject;
  let identity=null, accessEpoch=0, expiryTimer, retryTimer;
  function updateAccess(event,auth,watch){
    const who=event==="SIGNED_OUT"?null:auth?.user;
    observeIdentity(who?.id??null);
    const epoch=++accessEpoch;
    clearTimeout(retryTimer);
    clearTimeout(expiryTimer);
    if(!who?.id || identity!==who.id){peers.reset();setOwnerVerified(false)}
    identity=who?.id??null;
    if(!identity)return;
    const expiry=auth.expires_at*1000;
    if(!Number.isFinite(expiry)||expiry<=Date.now()){watch?.note("expired");peers.reset();return setOwnerVerified(false)}
    expiryTimer=setTimeout(()=>{
      if(epoch===accessEpoch){accessEpoch++;watch?.note("expired");peers.reset();setOwnerVerified(false);void watch?.check(true)}
    },expiry-Date.now());
    async function verify(){
      if(epoch!==accessEpoch)return;
      try{
        // Read only. A matching revision avoids downloading the backup again.
        let revision=0;
        try{revision=baseline(who)?.revision??0}catch{}
        await rpc(who,{known:revision});
        if(epoch===accessEpoch && Date.now()<expiry){watch?.note("recovered");setOwnerVerified(true,who.id);void peers.start(who.id)}
      }catch(error){
        if(epoch!==accessEpoch)return;
        if(watch)watch.note(accessError(error));
        if(error?.code==="42501" || error?.code==="PGRST301"){
          peers.reset();setOwnerVerified(false);
          if(error.code==="PGRST301")retryTimer=setTimeout(()=>void watch?.check(true),30000);
        }
        else retryTimer=setTimeout(verify,30000);
      }
    }
    // Supabase auth callbacks run under a lock. Do network work after they return.
    retryTimer=setTimeout(verify,0);
  }
  client.auth.onAuthStateChange((event,auth) => {
    observeIdentity(event==="SIGNED_OUT"?null:auth?.user?.id??null);
    if(privateAccess){
      try{
        const marker=key+".login-active";
        if(auth?.user?.id&&event!=="SIGNED_OUT")localStorage.setItem(marker,"1");
        else if(event==="SIGNED_OUT")localStorage.removeItem(marker);
        else if(event==="INITIAL_SESSION"&&localStorage.getItem(marker)){
          health.note("missing");localStorage.removeItem(marker);
        }
      }catch{health.note("storage")}
      health.event(event,auth);
    }
    if (event === "SIGNED_OUT") { syncDate(null);generation++; localStorage.removeItem(key); status("雲端存檔"); }
  });
  if(privateAccess){
    let lastCheck=0;
    const wake=()=>{
      if(document.hidden||Date.now()-lastCheck<1500)return;
      lastCheck=Date.now();
      void health.check(true);
    };
    window.addEventListener("online",wake);
    window.addEventListener("offline",()=>health.note("offline"));
    window.addEventListener("pageshow",wake);
    document.addEventListener("visibilitychange",wake);
    setInterval(()=>void health.check(),60000);
  }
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
  setInterval(check,300000);
  check();
}
