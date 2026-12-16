import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {GAME_DIRECTORY as game} from "./game-content.mjs";

const read = path => readFileSync(path,"utf8").replaceAll("\r\n","\n");
const sha = text => createHash("sha256").update(text).digest("hex");
function replaceOnce(text,from,to) {
  if (text.split(from).length !== 2) throw Error("Check edition integration: "+from);
  return text.replace(from,()=>to);
}

// Refresh only after merging and reviewing upstream. Never run unreviewed remote JS on deployment.
function prepare(ref) {
  const git = (...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:32*1024*1024}).replaceAll("\r\n","\n");
  const commit=git("rev-parse","--verify",ref+"^{commit}").trim();
  git("merge-base","--is-ancestor",commit,"HEAD");
  const upstream=name=>git("show",commit+":"+game+"/"+name);
  const html=upstream("index.html");
  const main=html.match(/src="\.\/(build\/main-[\w-]+\.js)"/)?.[1];
  if(!main || html!==read(join(game,"index.html"))) throw Error("Review upstream entry point");
  const save=upstream("save-transfer.js");
  const shared=read(join(game,"save-transfer.js"));
  if(!shared.includes(save.slice(save.indexOf("const format"),save.indexOf("function readProgress"))))
    throw Error("Review save format and progress keys");
  const allowed=new Set([main,"standalone-content.js","standalone-content.css","save-transfer.js",
    "cloud-config.js","cloud-state.js","google-cloud-save.js","reward-order.js","vendor/cloud-supabase.js",
    "shared-entry.js","editions.json","upstream-content.js","upstream-content.css","build/upstream-game.js"]);
  const extra=git("diff","--name-only",commit,"--",game).trim().split("\n").filter(Boolean)
    .map(path=>path.slice(game.length+1)).filter(path=>!allowed.has(path));
  const other=extra.filter(name=>!/^build\/upstream-chunk-[\w-]+\.js$/.test(name));
  if(other.length)throw Error("Review version-specific changes: "+other.join(", "));
  const files={
    "build/upstream-game.js":replaceOnce(upstream(main),"../standalone-content.js","../upstream-content.js"),
    "upstream-content.js":upstream("standalone-content.js"),
    "upstream-content.css":upstream("standalone-content.css"),
  };
  // Renderer chunks import the entry point back. Keep that cycle inside its own edition.
  const mainName=main.slice(6);
  const chunks=git("ls-tree","--name-only",commit+":"+game+"/build").trim().split("\n")
    .filter(n=>n.endsWith(".js")&&n!==mainName).map(n=>[n,upstream("build/"+n)]);
  const names=new Map([[mainName,"upstream-game.js"]]);
  for(let size=-1;size!==names.size;){
    size=names.size;
    for(const [name,code] of chunks)
      if([...names.keys()].some(n=>code.includes(n)))names.set(name,"upstream-chunk-"+name);
  }
  for(const [name,code] of chunks)if(names.has(name))files["build/"+names.get(name)]=code;
  for(const [name,source] of Object.entries(files)){
    let text=source;
    for(const [from,to] of names)text=text.replaceAll(from,to);
    writeFileSync(join(game,name),text);
  }
  const hashes={};
  for(const name of [main,"index.html","release.json","save-transfer.js",...Object.keys(files),
    ...[...html.matchAll(/href="\.\/(build\/soul_linker-[\w-]+\.js)"/g)].map(m=>m[1])])
    hashes[name]=sha(read(join(game,name)));
  writeFileSync(join(game,"editions.json"),JSON.stringify({commit,main,hashes},null,2)+"\n");
}

export function stageEditions(root){
  if(!existsSync(join(root,"editions.json")))return;
  const {main,hashes}=JSON.parse(read(join(root,"editions.json")));
  for(const [name,expected] of Object.entries(hashes))
    if(sha(read(join(root,name)))!==expected)throw Error("Recheck shared save compatibility before publishing: "+name);
  const source=read(join(root,"index.html"));
  for(const upstream of [false,true]){
    const label=upstream?"上游版":"自訂版";
    let html=replaceOnce(source,'crossorigin src="./'+main+'"','id="edition-entry" data-game="./'+(upstream?"build/upstream-game.js":main)+'" src="./shared-entry.js"');
    html=replaceOnce(html,'<span class="sp-tag">BETA</span>','<span class="sp-tag">'+label+'</span>');
    html=replaceOnce(html,'<title>','<title>'+label+' · ');
    if(upstream)html=html.replaceAll("./standalone-content.","./upstream-content.");
    else {
      html=replaceOnce(html,'<link rel="stylesheet" href="./standalone-splash.css">',
        '<link rel="stylesheet" href="./standalone-splash.css">\n    <link rel="stylesheet" href="./official-entry.css">');
      html=replaceOnce(html,'<div class="sp-pane" id="sp-guest-panel"',
        `<a id="official-entry" class="ro-btn" href="https://ro.philforge.com/" target="_blank" rel="noopener noreferrer" lang="zh-Hant">
            <span>官方帳號登入 <span aria-hidden="true">↗</span></span>
            <small>另開官網 · 存檔獨立</small>
          </a>
          <div class="sp-pane" id="sp-guest-panel"`);
    }
    writeFileSync(join(root,upstream?"upstream.html":"index.html"),html);
  }
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))prepare(process.argv[2]||"origin/upstream-sync");
