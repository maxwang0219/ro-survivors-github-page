// Refresh only the three existing preview packs affected by hairstyle palettes.
// Startup and battle sprite packs do not include character parts and stay intact.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import {compactPart} from './build-character-previews.mjs';
const assets=fileURLToPath(new URL('../ro-survivors-frontend-2026-12-02/assets/',import.meta.url));
const indexPath=path.join(assets,'startup-packs.json'),manifest=JSON.parse(await readFile(path.join(assets,'manifest.json')));
const index=JSON.parse(await readFile(indexPath)),selection=index.media?.selection;
if(!selection?.roster||!selection.poses?.head_m||!selection.poses?.head_f)throw Error('Missing native character preview packs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const records=[['roster',selection,'roster'],['pose',selection.poses,'head_m'],['pose',selection.poses,'head_f']];
let changed=0;
for(const [type,owner,key] of records){
 const old=owner[key],file=path.join(assets,old.file),bytes=await readFile(file);
 if(sha(bytes)!==old.sha256)throw Error('Input preview pack hash mismatch');
 const data=JSON.parse(gunzipSync(bytes));
 for(const [name,compact] of Object.entries(data.parts)){
  if(!/^parts\/head_\d+_[mf]\.json$/.test(name))continue;
  const meta=JSON.parse(await readFile(path.join(assets,name)));
  if(meta.palettes!==9||compact.rows===9)continue;
  const base=path.dirname(path.join(assets,name)),image=PNG.sync.read(await readFile(path.join(base,meta.image))),palette=PNG.sync.read(await readFile(path.join(base,meta.palette)));
  const fresh=compactPart(meta,image,palette,type==='roster');
  if(fresh?.rows!==9)throw Error('Failed to compact '+name);
  data.parts[name]=fresh;changed++;
 }
 const result=gzipSync(JSON.stringify(data),{level:9}),hash=sha(result),newFile='packs/entry-'+type+'-'+hash.slice(0,16)+'.bin';
 if(newFile!==old.file){await writeFile(path.join(assets,newFile),result);owner[key]={file:newFile,sha256:hash,keys:Object.keys(data)};}
}
index.manifestHash=sha(JSON.stringify(manifest));
await writeFile(indexPath,JSON.stringify(index,null,2)+'\n');
console.log('Rebuilt',changed,'compact hairstyle entries; unchanged startup and battle packs retained.');
