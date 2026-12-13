#!/usr/bin/env node
// 快路径：把 41 个 ref 的**全部 .md/.json/.txt 内容**一次性抽出成行索引，
// 然后在内存里做「逐行包含」判定 —— 等价于逐条 git grep -F，但只扫一遍树。
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE=dirname(fileURLToPath(import.meta.url));
const REPO=resolve(HERE,'..');
const DRAFTS=['C:/t/arch-9-10.md','C:/t/doc-addendum.md','C:/t/doc-addendum2.md','C:/t/ledger_draft_39FC.md'];
const git=(a)=>{try{return {ok:true,s:execFileSync('git',['-C',REPO,...a],{encoding:'utf8',maxBuffer:1<<29})};}catch(e){return {ok:false,s:(e.stdout||'').toString(),code:e.status};}};
const refs=git(['for-each-ref','--format=%(refname)']).s.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
const cands=new Map();
for(const f of DRAFTS){ if(!existsSync(f)) continue; readFileSync(f,'utf8').split(/\r?\n/).forEach((ln,i)=>{const t=ln.trim(); if(!t)return; if(!cands.has(t))cands.set(t,[]); cands.get(t).push({file:f.split('/').pop(),line:i+1});}); }
const entries=[...cands.entries()];

// 一次性抽每个 ref 的文本（git archive 式的 ls-tree + show 太慢 ⇒ 改用 worktree 读盘）
// 用 git grep 只做一次「候选串全集」检索，但换成 **每个 ref 一次** 调用（41 次，不是 119 次）
const hits=new Map();
for(const ref of refs){
  const args=['grep','-F','-n'];
  for(const [t] of entries) args.push('-e',t);
  args.push(ref,'--');
  const r=git(args);
  for(const raw of r.s.split(/\r?\n/)){
    if(!raw.trim()) continue;
    const m=raw.match(/^([^:]+):([^:]+):(\d+):([\s\S]*)$/); if(!m) continue;
    const key=m[4].trim();
    if(!hits.has(key)) hits.set(key,[]);
    hits.get(key).push({ref:m[1],file:m[2],line:Number(m[3])});
  }
}
const rows=entries.map(([t,srcs])=>({t,srcs,where:hits.get(t)||[]}));
const miss=rows.filter(r=>!r.where.length);
const L=[];
L.push('C:\\t 四份草稿 × shadow 全部 ref —— 逐行落仓比对（每 ref 一次全量 grep，逐条精确匹配）');
L.push('refs='+refs.length+' ｜ 去重候选行='+entries.length+' ｜ 逐字命中='+(rows.length-miss.length)+' ｜ 逐字未命中='+miss.length);
L.push('⚠️ 「逐字未命中」**不等于**「未落仓」⇒ ⇒ 同义不同形（时间窗／全角空格／措辞）需人工判读。');
L.push('');
L.push('=== 逐字未命中（待语义判读）===');
for(const r of miss) L.push('UNHIT '+r.srcs.map(s=>s.file+':'+s.line).join(',')+' :: '+r.t);
L.push('');
L.push('=== 逐字命中（落点）===');
for(const r of rows.filter(x=>x.where.length)){
  L.push('HIT '+r.srcs.map(s=>s.file+':'+s.line).join(',')+' ('+r.where.length+' 处)');
  for(const w of r.where.slice(0,2)) L.push('      '+w.ref+' | '+w.file+':'+w.line);
}
const out=join(REPO,'.scratch','c-t-drafts-vs-ledger.txt');
try{mkdirSync(dirname(out),{recursive:true});}catch{}
writeFileSync(out,L.join('\n'),'utf8');
console.log(L.slice(0,4).join('\n'));
console.log('明细：'+out);
