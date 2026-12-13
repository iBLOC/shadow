#!/usr/bin/env node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const ROOT = 'C:/Projects/iBLOC';
const MAXD = 7;
const SKIP = new Set(['node_modules','.git','target','build','dist','out','.dart_tool','Pods','.idea','.gradle','vendor']);
const files = [];
(function walk(dir,d){ if(d>MAXD) return; let es=[]; try{es=readdirSync(dir,{withFileTypes:true});}catch{return;}
  for(const e of es){ const p=join(dir,e.name);
    if(e.isDirectory()){ if(SKIP.has(e.name)) continue; walk(p,d+1); }
    else if(e.name==='AGENTS.md') files.push(p); }
})(ROOT,0);
const decl=[];
for(const f of files){ let t=''; try{t=readFileSync(f,'utf8');}catch{continue;}
  const lines=t.split(/\r?\n/);
  lines.forEach((ln,i)=>{
    const m=ln.match(/本条占\s*\**U\+([0-9A-Fa-f]{4,6})/);
    if(m) decl.push({cp:parseInt(m[1],16), file:f, line:i+1});
  });
}
decl.sort((a,b)=>b.cp-a.cp);
const seen=new Set(); const uniq=[];
for(const d of decl){ if(seen.has(d.cp)) continue; seen.add(d.cp); uniq.push(d); }
const out = {
  familyFiles: files.length,
  declarations: decl.length,
  uniqueCodepoints: uniq.length,
  top20: uniq.slice(0,20).map(d=>'U+'+d.cp.toString(16).toUpperCase()+' @ '+d.file+' :'+d.line),
  above3AE9: uniq.filter(d=>d.cp>0x3AE9).map(d=>'U+'+d.cp.toString(16).toUpperCase()+' @ '+d.file+' :'+d.line),
};
console.log(JSON.stringify(out,null,1));
