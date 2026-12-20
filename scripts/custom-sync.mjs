// Two independent merges. Only the read-only job runs candidate code.
import {execFileSync} from "node:child_process";
import {appendFileSync, mkdtempSync, readFileSync, existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const env=process.env;
const upstreamURL="https://github.com/Unknown-ai-game/ro-survivors-github-page.git";
const repo="maxwang0219/ro-survivors-github-page";
const api="https://api.github.com/repos/"+repo;
const game="ro-survivors-frontend-2026-12-02";
const branches=["main","published"];
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:64*1024*1024}).trimEnd();
function sha(v){
  if(!/^[a-f0-9]{40}$/.test(v))throw Error("Invalid or missing Git revision");
  return v;
}
function note(message){
  console.log(message);
  if(env.GITHUB_STEP_SUMMARY)appendFileSync(env.GITHUB_STEP_SUMMARY,message+"\n\n");
}
function output(key,value){appendFileSync(env.GITHUB_OUTPUT,key+"="+value+"\n")}
async function github(path,data){
  const res=await fetch(api+path,{
    headers:{Authorization:"Bearer "+env.GH_TOKEN,Accept:"application/vnd.github+json"},
    method:data?"POST":"GET",body:data?JSON.stringify(data):undefined,
    signal:AbortSignal.timeout(30000),redirect:"error"
  });
  if(!res.ok)throw Error("GitHub "+path+" HTTP "+res.status);
  if(res.status!==204)return res.json();
}
function heads(){
  const refs=git("ls-remote","origin","refs/heads/main","refs/heads/published").split("\n");
  return branches.map(b=>sha(refs.find(x=>x.endsWith("/"+b))?.split("\t")[0]));
}
async function plan(){
  const upstream=sha(git("ls-remote",upstreamURL,"refs/heads/main").split("\t")[0]);
  const tips=heads();
  if(tips[0]!==env.GITHUB_SHA)throw Error("main 已更新，請用最新版本重新執行。");
  let check=env.GITHUB_EVENT_NAME!=="schedule";
  for(const [i,tip] of tips.entries()){
    const c=await github("/compare/"+upstream+"..."+tip+"?per_page=1");
    if(c.base_commit.sha!==upstream||!Number.isInteger(c.behind_by))throw Error("Incomplete comparison");
    note(branches[i]+" · "+tip.slice(0,8)+" · 落後上游 "+upstream.slice(0,8)+" 共 "+c.behind_by+" 筆");
    if(c.behind_by>0)check=true;
  }
  if(!check){
    // A network failure after the atomic push must not strand a release.
    const commit=await github("/commits/"+tips[1]);
    if(commit.commit.message.startsWith("Custom sync published ")){
      const runs=await github("/actions/workflows/pages.yml/runs?branch=published&head_sha="+tips[1]+"&per_page=2");
      check=runs.total_count===0 || (runs.total_count===1 && runs.workflow_runs[0]?.conclusion==="failure");
    }
  }
  if(!check)note("沒有新版本，略過合併、測試和部署。");
  output("check",String(check));output("upstream",upstream);output("published",tips[1]);
}

export function mergeTree(branch,tip,upstream){
  const base=sha(git("merge-base",tip,upstream));
  if(base===upstream)return sha(git("rev-parse",tip+"^{tree}"));
  let tree;
  try{tree=sha(git("merge-tree","--write-tree","--name-only",tip,upstream))}
  catch(err){
    const files=String(err.stdout??"").split("\n\n")[0].split("\n").slice(1,21);
    throw Error(branch+" 無法自動合併，請人工檢查："+files.join(", "));
  }
  const changed=(from,to,...paths)=>git("diff","--no-renames","--name-only","-z",from,to,"--",...paths).split("\0").filter(Boolean);
  if(changed(tip,tree,".github/workflows","scripts/custom-sync.mjs").length)
    throw Error("同步或工作流程檔有變更，須人工審核。");
  const custom=new Set(changed(base,tip,game));
  for(const path of changed(tip,tree,game)){
    if(!custom.has(path))continue;
    // Block deletion of custom files or edits that remove locally added lines.
    const additions=new Set(git("diff","-U0",base,tip,"--",path).split("\n")
      .filter(s=>s.startsWith("+")&&!s.startsWith("+++ ")).map(s=>s.slice(1)));
    const patch=git("diff","-U0",tip,tree,"--",path);
    if(/^deleted file mode|^Binary files/m.test(patch)||patch.split("\n").some(s=>s.startsWith("-")&&!s.startsWith("--- ")&&s.trim().length>8&&additions.has(s.slice(1))))
      throw Error(branch+" 可能移除自訂內容："+path);
  }
  return tree;
}

export function candidate(branch,tip,upstream,tree){
  if(git("merge-base",tip,upstream)===upstream)return tip;
  return sha(git("-c","user.name=github-actions[bot]","-c","user.email=41898282+github-actions[bot]@users.noreply.github.com",
    "commit-tree",tree,"-p",tip,"-p",upstream,"-m","Custom sync "+branch+" "+upstream.slice(0,12)));
}
export function atomicPush(tips,commits){
  if(heads().join()!==tips.join())throw Error("分支已有其他更新，停止推送。");
  for(const [i,c] of commits.entries())git("merge-base","--is-ancestor",tips[i],c);
  git("push","--atomic","origin",...commits.map((c,i)=>c+":refs/heads/"+branches[i]));
}
function validate(branch,commit){
  const cwd=join(mkdtempSync(join(tmpdir(),"custom-sync-")),branch);
  git("worktree","add","--quiet","--detach",cwd,commit);
  const run=(cmd,...args)=>execFileSync(cmd,args,{cwd,stdio:"inherit"});
  const common=["cloud-save-sync","cloud-state","save-transfer","inventory-skills","standalone-jeweler","official-login"];
  const extra=["cloud-access","official-export","ui-session","play-tools","battle-controls","reward-order","solo-squad"];
  const tests=branch==="published"?common.concat(extra):common;
  const files=["cloud-config.js","google-cloud-save.js","save-transfer.js"];
  if(branch==="published")files.push("ui-session.js","play-tools.js","bag-sale.js","local-archive.js","cloud-profile.js","official-export.js","reward-order.js","character-tabs.css","plaza-controls.css");
  const html=readFileSync(join(cwd,game,"index.html"),"utf8");
  for(const file of files){
    if(!existsSync(join(cwd,game,file))||(file.endsWith(".css")&&!html.includes(file)))throw Error("缺少 "+file);
    if(file.endsWith(".js"))run("node","--check",game+"/"+file);
  }
  run("npm","ci","--ignore-scripts","--no-audit","--no-fund");
  run("npm","run","test:ci");
  run("npm","run","check:light");
  run("node","--test",...tests.concat("entry-media").map(n=>"tests/"+n+".test.mjs"));
  note(branch+" 測試通過。");
}
async function execute(mode){
  if(env.GITHUB_REPOSITORY!==repo||env.GITHUB_REF!=="refs/heads/main")throw Error("Unexpected repository or ref");
  if(mode==="plan")return plan();
  if(!["verify","publish"].includes(mode))throw Error("Unknown command");
  const tips=[sha(env.GITHUB_SHA),sha(env.PUBLISHED)],upstream=sha(env.UPSTREAM);
  if(heads().join()!==tips.join())throw Error("分支已更新，請重新執行。");
  git("fetch","--no-tags",upstreamURL,upstream);
  const trees=branches.map((b,i)=>mergeTree(b,tips[i],upstream));
  const commits=branches.map((b,i)=>candidate(b,tips[i],upstream,trees[i]));
  if(mode==="verify"){
    for(const [i,branch] of branches.entries())validate(branch,commits[i]);
    output("trees",trees.join(","));
    return;
  }
  if(trees.join(",")!==env.VERIFIED)throw Error("合併內容與測試版本不同。");
  if(tips.join()!==commits.join()){
    atomicPush(tips,commits);
    note("雙分支同步完成。原版本 "+tips.join(" / ")+"，新版本 "+commits.join(" / "));
  }
  if(heads()[1]!==commits[1])throw Error("published 又有更新，停止本次部署。");
  if(commits[1]!==tips[1]||env.GITHUB_EVENT_NAME!=="push"){
    await github("/actions/workflows/pages.yml/dispatches",{ref:"published"});
    note("已請 Pages 檢查 published，只有遊戲內容變動才會部署。");
  }else note("published 沒有變更。");
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  execute(process.argv[2]).catch(err=>{note("⛔ "+err.message.slice(0,1200));process.exitCode=1});
}
