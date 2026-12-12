// 把一条台账插到 AGENTS.md 最前（LF-only，8.4 MB ⇒ node 读写）
// 用法：node scripts/ledger-insert.mjs <entry-file>
import { readFileSync, writeFileSync } from 'node:fs';

const ledger = 'C:/Projects/iBLOC/shadow/AGENTS.md';
const entryFile = process.argv[2];
if (!entryFile) {
  console.error('用法：node scripts/ledger-insert.mjs <entry-file>');
  process.exit(2);
}

const raw = readFileSync(ledger, 'utf8');
const entry = readFileSync(entryFile, 'utf8').replace(/\r\n/g, '\n');

// ⚠️ **不许**覆盖已有条目：文件头必须是第一条 **Updated** 行
const head = raw.slice(0, 200);
if (!head.startsWith('**Updated**:')) {
  console.error('台账头部形状不对（第一行不是 **Updated**:）⇒ ⇒ 拒写');
  process.exit(2);
}

const next = entry.endsWith('\n') ? entry : entry + '\n';
const out = next + raw;
writeFileSync(ledger, out, 'utf8');

const fffd = (out.match(/\uFFFD/g) || []).length;
const crlf = (out.match(/\r\n/g) || []).length;
console.log('inserted bytes=' + Buffer.byteLength(next, 'utf8') + ' total=' + Buffer.byteLength(out, 'utf8'));
console.log('fffd=' + fffd + ' crlf=' + crlf);
if (fffd > 7) { console.error('U+FFFD 比落笔前多（基线 7）⇒ ⇒ 请人工看'); process.exit(3); }
if (crlf > 0) { console.error('台账出现 CRLF ⇒ ⇒ 拒收'); process.exit(4); }
console.log('OK');
