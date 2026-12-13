#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const W='C:/Projects/iBLOC/shadow/.worktrees/feat-ledger-drafts-20261211';
const DRAFTS=['C:/t/arch-9-10.md','C:/t/doc-addendum.md','C:/t/doc-addendum2.md','C:/t/ledger_draft_39FC.md'];
const git=(a)=>{try{return {ok:true,s:execFileSync('git',['-C',W,...a],{encoding:'utf8',maxBuffer:1<<28})};}catch(e){return {ok:false,s:(e.stdout||'').toString(),code:e.status};}};
const refs=git(['for-each-ref','--format=%(refname)']).s.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
const cands=new Map();
for(const f of DRAFTS){ readFileSync(f,'utf8').split(/\r?\n/).forEach((ln,i)=>{const t=ln.trim(); if(!t)return; if(!cands.has(t))cands.set(t,[]); cands.get(t).push({file:f.split('/').pop(),line:i+1});});}
const entries=[...cands.entries()];
const idx=entries.findIndex(([t])=>t.startsWith('- qwen2.5-0.5b：llama.cpp'));
console.log('candidate index of P1 = '+idx+'  total='+entries.length);
const b0=Math.floor(idx/20)*20;
const batch=entries.slice(b0,b0+20);
const args=['grep','-F','-n'];
for(const [t] of batch) args.push('-e',t);
args.push(...refs,'--');
const r=git(args);
const raw=r.s;
console.log('batch start='+b0+' rawLen='+raw.length+' code='+(r.ok?0:r.code));
console.log('raw contains 4.5x ? '+raw.includes('4.5× 快'));
const lines=raw.split(/\r?\n/).filter(Boolean);
console.log('raw lines='+lines.length);
let bad=0, good=0;
const keys=new Set();
for(const l of lines){const m=l.match(/^([^:]+):([^:]+):(\d+):([\s\S]*)$/); if(!m){bad++; if(bad<3)console.log('BAD: '+l.slice(0,160)); continue;} good++; keys.add(m[4].trim());}
console.log('good='+good+' bad='+bad+' distinctKeys='+keys.size);
console.log('P1 in keys? '+keys.has(entries[idx][0]));
// 看 batch 里所有候选的命中情况
for(const [t,src] of batch){ const ok=keys.has(t); if(!ok) console.log('  MISS ['+src[0].file+':'+src[0].line+'] '+t.slice(0,70)); }
