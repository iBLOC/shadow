#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
const W='C:/Projects/iBLOC/shadow/.worktrees/feat-ledger-drafts-20261211';
const git=(a)=>{try{return {ok:true,s:execFileSync('git',['-C',W,...a],{encoding:'utf8',maxBuffer:1<<28})};}catch(e){return {ok:false,s:(e.stdout||'').toString(),code:e.status};}};
const refs=git(['for-each-ref','--format=%(refname)']).s.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
const P1='- qwen2.5-0.5b：llama.cpp ＋ Q4_K_M **28.281 tok/s ＋ 常驻 0.53 GB** vs candle ＋ f32 **6.265 tok/s ＋ 常驻 2.03 GB** ⇒ **4.5× 快、常驻内存 1/3.8、峰值 1/5.0**；';
const P2='| ① 有权重 ＋ 有实现 | qwen2.5-0.5b（candle ＋ llama.cpp）、qwen2.5-1.5b（llama.cpp ＋ MNN）、qwen3-0.6b（candle ＋ llama.cpp）、qwen3.5-4b（llama.cpp）、minicpm5-2b（llama.cpp 实验档） |';
const P3='**❶ candle 腿 —— 今天唯一**出货**带的一档**';
for (const [n,p] of [['P1',P1],['P2',P2],['P3',P3]]) {
  const r=git(['grep','-F','-n','-e',p,...refs,'--']);
  const lines=r.s.split(/\r?\n/).filter(Boolean);
  console.log(n+' lines='+lines.length+' code='+(r.ok?0:r.code));
  for(const l of lines.slice(0,3)) console.log('   '+l.slice(0,140));
}
const r=git(['grep','-F','-n','-e',P1,'-e',P2,'-e',P3,...refs,'--']);
const lines=r.s.split(/\r?\n/).filter(Boolean);
console.log('BATCH3 lines='+lines.length+' code='+(r.ok?0:r.code));
const keys=new Set(); let bad=0;
for(const raw of lines){const m=raw.match(/^([^:]+):([^:]+):(\d+):([\s\S]*)$/); if(!m){bad++; if(bad<4)console.log('NOMATCH: '+raw.slice(0,140)); continue;} keys.add(m[4].trim());}
console.log('distinct keys='+keys.size+' nomatchLines='+bad);
for(const t of [P1,P2,P3]) console.log('  has['+t.slice(0,26)+'] = '+keys.has(t));
