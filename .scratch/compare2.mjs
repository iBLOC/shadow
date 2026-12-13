#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const W = 'C:/Projects/iBLOC/shadow/.worktrees/feat-ledger-drafts-20261211';
const DRAFTS = ['C:/t/arch-9-10.md','C:/t/doc-addendum.md','C:/t/doc-addendum2.md','C:/t/ledger_draft_39FC.md'];
const OUT = W + '/.scratch/draft-compare2.txt';
const git = (args) => { try { return {ok:true, out: execFileSync('git',['-C',W,...args],{encoding:'utf8',maxBuffer:1<<28})}; } catch(e){ return {ok:false, out:(e.stdout||'').toString(), err:(e.stderr||'').toString(), code:e.status}; } };
const refs = git(['for-each-ref','--format=%(refname)']).out.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
const cands = new Map();
for (const f of DRAFTS) {
  readFileSync(f,'utf8').split(/\r?\n/).forEach((ln,i)=>{
    const t = ln.trim(); if(!t) return;
    if(!cands.has(t)) cands.set(t,[]);
    cands.get(t).push({file:f.split('/').pop(), line:i+1});
  });
}
const entries=[...cands.entries()];
const hits=new Map(); const batchLog=[];
for(let b=0;b<entries.length;b+=20){
  const batch=entries.slice(b,b+20);
  const args=['grep','-F','-n'];
  for(const [t] of batch) args.push('-e',t);
  args.push(...refs,'--');
  const r=git(args);
  batchLog.push({batch:b, code:r.code, ok:r.ok, n:(r.out||'').split(/\r?\n/).filter(Boolean).length});
  if(!r.ok && r.code!==1){ batchLog.push({err:r.err.slice(0,300)}); continue; }
  for(const raw of (r.out||'').split(/\r?\n/)){
    if(!raw.trim()) continue;
    const m=raw.match(/^([^:]+):([^:]+):(\d+):([\s\S]*)$/);
    if(!m) continue;
    const [,ref,file,line,content]=m;
    const key=content.trim();
    if(!hits.has(key)) hits.set(key,[]);
    hits.get(key).push({ref,file,line:Number(line)});
  }
}
const L=[];
L.push('REFS='+refs.length+' CAND='+entries.length);
L.push('BATCHES='+JSON.stringify(batchLog));
const unhit=[];
for(const [t,srcs] of entries){
  const h=hits.get(t)||[];
  if(!h.length) unhit.push({t,srcs});
  L.push('CAND ['+srcs.map(s=>s.file+':'+s.line).join(',')+'] hits='+h.length+' :: '+(h.length?h.slice(0,4).map(x=>x.ref+'|'+x.file+':'+x.line).join(' ;; ')+(h.length>4?' ;; (+'+(h.length-4)+')':''):'NO-HIT'));
  L.push('   TEXT: '+t);
}
L.push(''); L.push('=== UNHIT ('+unhit.length+') ===');
for(const u of unhit) L.push(u.srcs.map(s=>s.file+':'+s.line).join(',')+' :: '+u.t);
writeFileSync(OUT,L.join('\n'),'utf8');
console.log('WROTE '+OUT+' unhit='+unhit.length);
