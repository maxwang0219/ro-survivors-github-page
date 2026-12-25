import {createHash} from "node:crypto";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {cpSync,mkdirSync,statSync,writeFileSync} from "node:fs";
import {join,relative,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {writeSummary} from "./actions-context.mjs";
import {applyCustomAssets} from "./custom-assets.mjs";
import {CUSTOM_DIRECTORY,GAME_DIRECTORY} from "./game-content.mjs";

const EXCLUDED_DIRECTORY="backup-info";

// Copy the game into the Pages staging folder. The game folder name lives in
// GAME_DIRECTORY, shared with the content fingerprint, not in pages.yml.
export function stagePages(destination,{root=process.cwd()}={}){
  if(!destination)throw new Error("Missing Pages staging folder");
  const source=join(root,GAME_DIRECTORY);
  if(!statSync(source).isDirectory())throw new Error(`Missing game folder ${GAME_DIRECTORY}`);
  mkdirSync(destination,{recursive:true});
  cpSync(source,destination,{
    recursive:true,
    verbatimSymlinks:true,
    // Only the top-level backup folder is skipped, matching the fingerprint.
    filter:path=>{
      const inside=relative(source,path);
      return inside!==EXCLUDED_DIRECTORY && !inside.startsWith(`${EXCLUDED_DIRECTORY}${sep}`);
    },
  });
  const custom=applyCustomAssets(destination,join(root,CUSTOM_DIRECTORY));
  reportCustomAssets(custom);
  // Rebuild the published NPC from this revision before fingerprinting the offline shell.
  const sync=join(root,"scripts","sync-loadout-data.py");
  if(existsSync(sync)){
    execFileSync("python3",[sync,"--stage",destination],{stdio:"inherit"});
    execFileSync(process.execPath,["--test","tests/loadout-manager.test.mjs"],{
      cwd:root,stdio:"inherit",env:{...process.env,RO_STAGED_GAME:resolve(destination)}
    });
  }
  // sw.js in git keeps placeholders; its cache versions come from the files actually published.
  writeFileSync(join(destination,"sw.js"),renderWorker(destination));
  stageDirectory(destination);
  return destination;
}

function reportCustomAssets({replaced,added,manifest}){
  if(!replaced.length && !added.length && !manifest)return;
  const lines=[`自製素材：取代 ${replaced.length} 個檔案，新增 ${added.length} 個檔案${manifest?"，已合併 manifest.json":""}。`,
    ...replaced.map(file=>`- 取代 ${file}`),...added.map(file=>`- 新增 ${file}`)];
  console.log(lines.join("\n"));
  writeSummary(`### 自製素材\n\n${lines[0]}\n\n${lines.slice(1,101).join("\n")}\n`);
}

export function renderWorker(gameRoot){
  const script=fileURLToPath(new URL("./precache.py",import.meta.url));
  return execFileSync("python3",[script,"--root",gameRoot],{encoding:"utf8",maxBuffer:16*1024*1024});
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const destination=stagePages(process.argv[2]??join(process.env.RUNNER_TEMP??".","pages"));
    console.log(`Staged ${GAME_DIRECTORY} in ${destination}.`);
  }catch(error){console.error(error.message);process.exitCode=1;}
}

// Keep the directory entry points out of the game's offline cache. Older
// workers match the original filenames even when a version query is present.
export function stageDirectory(destination){
  const file=join(destination,"guide.html");
  if(!existsSync(file))return;
  let html=readFileSync(file,"utf8");
  const main=html.match(/import\("\.\/(build\/main-[^"]+\.js)"\)/)?.[1];
  if(!main)throw new Error("Missing directory entry point");
  const core=readFileSync(join(destination,main),"utf8").match(/from "\.\/(soul_linker-[^"]+\.js)"/)?.[1];
  if(!core)throw new Error("Missing directory data module");
  const aliases={};
  // The game worker also caches data and extension modules. Keep these on
  // the same revision as the standalone guide, including late imports.
  const modules=["","extensions/"].flatMap(folder=>{
    const path=join(destination,folder);
    return existsSync(path)?readdirSync(path).filter(f=>f.endsWith(".js")&&!f.startsWith("directory-")&&f!=="sw.js").map(f=>folder+f):[];
  });
  for(const name of [main,"build/"+core,...modules,"equipment-guide.css","skill-guide.css","directory-extra.css"]){
    const body=readFileSync(join(destination,name));
    const revision=createHash("sha256").update(body).digest("hex").slice(0,12);
    const alias=name.replace(/[^/]+$/,base=>"directory-"+base);
    writeFileSync(join(destination,alias),body);
    const url="./"+alias+"?v="+revision;
    if(name.endsWith(".css"))html=html.replace(/href="([^"]+)"/g,(tag,href)=>href.split("?")[0]==="./"+name?'href="'+url+'"':tag);
    else aliases["./"+name]=url;
  }
  const talentFile=join(destination,"talents.html");
  if(existsSync(talentFile)){
    const page=readFileSync(talentFile,"utf8");
    const entry=page.match(/src="(\.\/build\/talents-[^"]+\.js)"/)?.[1];
    if(entry){
      const body=readFileSync(join(destination,entry));
      const version=createHash("sha256").update(body).digest("hex").slice(0,12);
      const alias=entry.replace("/talents-","/directory-talents-");
      writeFileSync(join(destination,alias),body);
      writeFileSync(talentFile,page.replace(entry,alias+"?v="+version)
        .replace('<script type="module"',()=>'<script type="importmap">'+JSON.stringify({imports:aliases})+'</script><script type="module"')
        .replace('href="./build/'+core+'"','href="'+aliases["./build/"+core]+'"'));
    }
  }
  html=html.replace(/<script type="importmap">([\s\S]*?)<\/script>/,(_,json)=>{
    const map=JSON.parse(json);
    // Import maps resolve once. Map storage redirects directly to the
    // versioned read-only module, even under a previous game's worker.
    const redirects={};
    for(const [specifier,target] of Object.entries(map.imports)){
      if(!aliases[target])throw new Error("Missing directory redirect: "+target);
      redirects[specifier]=aliases[target];
    }
    map.imports={...aliases,...redirects};
    return '<script type="importmap">'+JSON.stringify(map)+'</script>';
  });
  writeFileSync(file,html);
}
