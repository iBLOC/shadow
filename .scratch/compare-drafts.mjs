#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const W = 'C:/Projects/iBLOC/shadow/.worktrees/feat-ledger-drafts-20261211';
const DRAFTS = ['C:/t/arch-9-10.md','C:/t/doc-addendum.md','C:/t/doc-addendum2.md','C:/t/ledger_draft_39FC.md'];
const OUT = W + '/.scratch/draft-compare.txt';

const git = (args, opts={}) => {
  try { return execFileSync('git', ['-C', W, ...args], { encoding:'utf8', maxBuffer: 1<<28, ...opts }); }
  catch (e) { return { __err: (e.stderr||e.message||'').toString(), __code: e.status }; }
};

// 1) refs
const refsOut = git(['for-each-ref','--format=%(refname)']);
const refs = String(refsOut).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);

// 2) candidates
const cands = new Map();
for (const f of DRAFTS) {
  const raw = readFileSync(f,'utf8');
  raw.split(/\r?\n/).forEach((ln,i)=>{
    const t = ln.trim(); if(!t) return;
    if(!cands.has(t)) cands.set(t, []);
    cands.get(t).push({file: f.split('/').pop(), line: i+1});
  });
}
const entries = [...cands.entries()];

// 3) batched grep across ALL refs
const hits = new Map();
const errs = [];
for (let b=0; b<entries.length; b+=20) {
  const batch = entries.slice(b,b+20);
  const args = ['grep','-F','-n'];
  for (const [t] of batch) args.push('-e', t);
  args.push(...refs, '--');
  const r = git(args);
  if (typeof r !== 'string') { errs.push({batch: b, err: r.__err, code:r.__code}); continue; }
  for (const raw of r.split(/\r?\n/)) {
    if(!raw.trim()) continue;
    const m = raw.match(/^([^:]+):([^:]+):(\d+):([\s\S]*)$/);
    if(!m) continue;
    const [, ref, file, line, content] = m;
    if(!hits.has(content)) hits.set(content, []);
    hits.get(content).push({ref, file, line:Number(line)});
  }
}

// 4) report
const lines = [];
lines.push('REFS=' + refs.length + '  CANDIDATES=' + entries.length + '  ERR_BATCHES=' + errs.length);
for(const e of errs) lines.push('ERR batch '+e.batch+' code='+e.code+' :: '+e.err.slice(0,300));
lines.push('');
const unhit = [];
for (const [t, srcs] of entries) {
  const h = hits.get(t) || [];
  const where = h.length
    ? h.slice(0,6).map(x=>x.ref+'|'+x.file+':'+x.line).join(' ;; ') + (h.length>6 ? ' ;; (+'+(h.length-6)+' more)' : '')
    : 'NO-HIT';
  if (!h.length) unhit.push({t, srcs});
  lines.push('CAND ['+srcs.map(s=>s.file+':'+s.line).join(',')+'] hits='+h.length+' :: '+where);
  lines.push('   TEXT: ' + t);
}
lines.push('');
lines.push('=== UNHIT ('+unhit.length+') ===');
for(const u of unhit) lines.push(u.srcs.map(s=>s.file+':'+s.line).join(',')+' :: '+u.t);
writeFileSync(OUT, lines.join('\n'),'utf8');
console.log('WROTE '+OUT+' unhit='+unhit.length+' errBatches='+errs.length);
