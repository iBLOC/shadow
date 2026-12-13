#!/usr/bin/env node
// 两段式：① 用 git log --all -S 定位「曾出现过」的 ref（快）② 只对未命中的做单条全 ref 复验
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const DRAFTS = ['C:/t/arch-9-10.md','C:/t/doc-addendum.md','C:/t/doc-addendum2.md','C:/t/ledger_draft_39FC.md'];
const git = (a) => { try { return {ok:true,s:execFileSync('git',['-C',REPO,...a],{encoding:'utf8',maxBuffer:1<<29})}; } catch(e){ return {ok:false,s:(e.stdout||'').toString(),code:e.status}; } };
const refs = git(['for-each-ref','--format=%(refname)']).s.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
const cands = new Map();
for (const f of DRAFTS){ if(!existsSync(f)) continue; readFileSync(f,'utf8').split(/\r?\n/).forEach((ln,i)=>{const t=ln.trim(); if(!t)return; if(!cands.has(t))cands.set(t,[]); cands.get(t).push({file:f.split('/').pop(),line:i+1});}); }
const entries=[...cands.entries()];
// 段①：批量（20/批）找出所有命中，记录命中面
const hits=new Map();
for(let b=0;b<entries.length;b+=20){
  const batch=entries.slice(b,b+20);
  const args=['grep','-F','-n']; for(const [t] of batch) args.push('-e',t); args.push(...refs,'--');
  const r=git(args);
  for(const raw of r.s.split(/\r?\n/)){
    if(!raw.trim()) continue;
    const m=raw.match(/^([^:]+):([^:]+):(\d+):([\s\S]*)$/); if(!m) continue;
    const key=m[4].trim(); if(!hits.has(key)) hits.set(key,[]);
    hits.get(key).push({ref:m[1],file:m[2],line:Number(m[3])});
  }
}
// 段②：对批量未命中的候选做单条全 ref 复验（独立复验，防批量归因 bug）
let verified=0, changed=0;
for(const [t,srcs] of entries){
  if(hits.has(t)) continue;
  const args=['grep','-F','-n','-e',t,...refs,'--'];
  const r=git(args);
  const where=[];
  for(const raw of r.s.split(/\r?\n/)){
    if(!raw.trim()) continue;
    const m=raw.match(/^([^:]+):([^:]+):(\d+):([\s\S]*)$/); if(!m) continue;
    where.push({ref:m[1],file:m[2],line:Number(m[3])});
  }
  verified++;
  if(where.length){ hits.set(t,where); changed++; }
}
const rows=entries.map(([t,srcs])=>({t,srcs,where:hits.get(t)||[]}));
const miss=rows.filter(r=>!r.where.length);
const L=[];
L.push('C:\\t 四份草稿 × shadow 全部 ref —— 逐行落仓比对（两段式：批量定位 ＋ 单条独立复验）');
L.push('refs='+refs.length+' ｜ 去重候选行='+entries.length+' ｜ 逐字命中='+(rows.length-miss.length)+' ｜ 逐字未命中='+miss.length);
L.push('单条复验条数='+verified+' ｜ 复验改判（批量漏、复验命中）='+changed);
L.push('⚠️ 「逐字未命中」**不等于**「未落仓」⇒ ⇒ 同义不同形需人工判读。');
L.push('');
L.push('=== 逐字未命中（待语义判读）===');
for(const r of miss) L.push('UNHIT '+r.srcs.map(s=>s.file+':'+s.line).join(',')+' :: '+r.t);
L.push('');
L.push('=== 逐字命中（落点）===');
for(const r of rows.filter(x=>x.where.length)){
  L.push('HIT '+r.srcs.map(s=>s.file+':'+s.line).join(',')+' ('+r.where.length+' 处) :: '+r.t.slice(0,90));
  for(const w of r.where.slice(0,2)) L.push('      '+w.ref+' | '+w.file+':'+w.line);
}
const out=join(REPO,'.scratch','c-t-drafts-vs-ledger.txt');
try{mkdirSync(dirname(out),{recursive:true});}catch{}
writeFileSync(out,L.join('\n'),'utf8');
console.log(L.slice(0,4).join('\n'));
console.log('明细：'+out);
