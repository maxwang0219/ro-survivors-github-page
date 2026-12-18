import {createClient} from "./vendor/cloud-supabase.js";
import {cloudConfig as privateCloud} from "./cloud-config.js";
import {direction, fingerprint} from "./cloud-state.js";

const deviceType = () => /iPad/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1)
  ? "iPad" : /iPhone/.test(navigator.userAgent) ? "iPhone" : /Android/.test(navigator.userAgent) ? "Android" : "電腦";
const storageSize = n => (n/1000000).toFixed(2)+" MB";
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
    status("請比對");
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
  }
  async function run(fn, manual = false) {
    if (busy) return;
    busy = true;
    trigger.disabled = true;
    try {
      await fn();
    } catch (error) {
      status(navigator.onLine ? "同步待確認" : "離線存檔");
      if (manual && shown()) {
        notice(error.code === "PT409" ? "另一台裝置已更新，請重新比對。" :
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
    const b = JSON.parse(localStorage.getItem(key) || "null");
    return b?.owner === user.id && Number.isSafeInteger(b.revision) && b.hash ? b : null;
  }
  function remember(user, revision, hash) {
    localStorage.setItem(key, JSON.stringify({owner:user.id, revision, hash}));
    status("已同步");
  }
  // A delayed request must not change the save after leaving the selector or switching users.
  function guard(local, manual) {
    const token = generation, before = localStorage.getItem(key);
    const original = content(local);
    return () => token === generation && before === localStorage.getItem(key) &&
      (manual ? shown() : idle()) && original === content(game.read());
  }
  async function upload(user, local, revision, safe) {
    if (blocked() || !characters(local).length) throw Error("Unsafe local save");
    const hash = await fingerprint(local);
    if (!safe()) throw Error("Changed");
    const result = await rpc(user, {known:revision, upload:JSON.stringify({...local,sourceDevice:deviceType()})});
    if (!safe()) throw Error("Changed during upload");
    remember(user,result.revision,hash);
  }
  async function download(user, remote, revision, safe) {
    const hash = await fingerprint(remote);
    await game.apply(remote,safe);
    failed = false;
    localStorage.removeItem(key + ".failed");
    remember(user,revision,hash);
  }
  async function sync() {
    if (blocked()) return status("存檔失敗");
    if (!idle() || !localStorage.getItem(key)) return;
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
    if (cached && remote.revision === base.revision) return status("已同步");
    const local = game.read(), safe = guard(local,false);
    const hash = await fingerprint(local);
    if (!safe()) return;
    const choice = direction(base,hash,remote.revision,characters(local).length > 0);
    if (choice === "same") {
      if (stamp) verified = {base:before, stamp};
      return status("已同步");
    }
    if (choice === "upload") return upload(user,local,remote.revision,safe);
    if (choice === "download" || choice === "conflict") {
      const saved = game.checkedSave(remote.payload);
      if (await fingerprint(saved) === hash) {
        if (safe()) remember(user,remote.revision,hash);
        return;
      }
      if (choice === "download" && characters(saved).length) return download(user,saved,remote.revision,safe);
    }
    status("請比對");
    if (safe()) await open();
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
    const size=(game.stamp?.()??[]).reduce((n,[k,v])=>n+k.length+(v?.length??0),0);
    notice("本機 · "+deviceType()+" · 進度約 "+size.toLocaleString("zh-TW")+" 字元（含壓縮）");
    notice("選角畫面每 30 秒比對一次。換裝置前請回到選角畫面，等候已同步。");
    action("重新比對",open);
    action("停止同步並登出", async () => {
      generation++;
      localStorage.removeItem(key);
      const {error} = await client.auth.signOut({scope:"local"});
      if (error) throw error;
      status("雲端存檔");
      await open();
    });
    const token = generation;
    let local;
    try { local = game.read(); }
    catch { notice("無法讀取本機進度，請先另存雲端備份。已停止此次同步。","save-warning"); }
    const safe = local ? guard(local,true) : () => token === generation && shown();
    const remote = await rpc(user);
    if (!safe()) throw Error("Changed");
    const cloud = remote.revision ? game.checkedSave(remote.payload) : null;
    if (local) notice("本機 · " + summary(local));
    notice(cloud ? "雲端 · " + summary(cloud) + " · " + date(remote.history[0].at) : "雲端尚無存檔");
    if (cloud) {
      const src=["iPad","iPhone","Android","電腦"].includes(cloud.sourceDevice)?cloud.sourceDevice:"舊備份未記錄";
      notice("最新備份 v"+remote.revision+" · "+date(remote.history[0].at)+" · 來源 "+src+" · "+storageSize(new Blob([remote.payload]).size)+" · 已保留 "+remote.history.length+" 版");
    }
    if (blocked()) notice("本機寫入曾失敗，已暫停上傳。請先下載雲端備份，再選用完整進度。","save-warning");
    if (cloud && game.officialFile) {
      const official = game.officialFile(cloud);
      action("下載官方版 JSON · " + official.size, official.download);
      notice("官方版檔名含 official。只略過已結束爬塔的舊背包副本，不會更改雲端進度。");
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
    if (!local) return;
    const same = cloud && !blocked() && await fingerprint(local) === await fingerprint(cloud);
    if (!safe()) throw Error("Changed");
    const base = baseline(user);
    if(!same) status("請比對");
    if (same && base?.revision === remote.revision && base.hash === await fingerprint(local)) {
      status("已同步");
      notice("本機與雲端一致。可放心切換裝置。","save-status");
    } else {
      notice("選定後會在選角畫面自動同步。進度整份取代，無法合併。讀取前會先備份本機。","save-warning");
      if (same) action("啟用同步",async () => {
        const hash = await fingerprint(local);
        if (!safe()) throw Error("Changed");
        remember(user,remote.revision,hash);
        await open();
      });
      else {
        if (characters(local).length && !blocked()) action("使用本機進度",async () => {
          if (!confirm("將本機進度上傳，取代雲端所有角色與共用資料？\n" + summary(local))) return;
          await upload(user,local,remote.revision,safe);
          await open();
        });
        if (cloud) action("使用雲端進度",async () => {
          if (!confirm("備份並取代本機所有角色與共用資料？\n" + summary(cloud))) return;
          const latest = await rpc(user,{known:remote.revision});
          if (latest.revision !== remote.revision) throw Error("Changed");
          await download(user,cloud,remote.revision,safe);
          await open();
        });
      }
    }
    if (remote.history.length > 1) notice("雲端歷史 · 含目前進度共保留最近 5 版");
    for (const entry of remote.history.slice(1)) {
      action("預覽 " + date(entry.at),async () => {
        const row = await rpc(user,{restore_version:entry.revision});
        if (!safe() || row.revision !== remote.revision) throw Error("Changed");
        const save = game.checkedSave(row.payload);
        if (!confirm("將這份歷史進度還原到雲端與本機？本機會先備份。\n" + date(entry.at) + "\n" + summary(save))) return;
        if (!safe()) throw Error("Changed");
        const result = await rpc(user,{known:remote.revision,upload:JSON.stringify(save)});
        await download(user,save,result.revision,safe);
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
    if(!who?.id || identity!==who.id)setOwnerVerified(false);
    identity=who?.id??null;
    if(!identity)return;
    const expiry=auth.expires_at*1000;
    if(!Number.isFinite(expiry)||expiry<=Date.now())return setOwnerVerified(false);
    expiryTimer=setTimeout(()=>{
      if(epoch===accessEpoch){accessEpoch++;setOwnerVerified(false)}
    },expiry-Date.now());
    async function verify(){
      if(epoch!==accessEpoch)return;
      try{
        // Read only. A matching revision avoids downloading the backup again.
        let revision=0;
        try{revision=baseline(who)?.revision??0}catch{}
        await rpc(who,{known:revision});
        if(epoch===accessEpoch && Date.now()<expiry)setOwnerVerified(true);
      }catch(error){
        if(epoch!==accessEpoch)return;
        if(error?.code==="42501" || error?.code==="PGRST301")setOwnerVerified(false);
        else retryTimer=setTimeout(verify,30000);
      }
    }
    // Supabase auth callbacks run under a lock. Do network work after they return.
    retryTimer=setTimeout(verify,0);
  }
  client.auth.onAuthStateChange((event,auth) => {
    if(makeClient===createClient && config===privateCloud && config.url===ownerProject)updateAccess(event,auth);
    if (event === "SIGNED_OUT") { generation++; localStorage.removeItem(key); status("雲端存檔"); }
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
