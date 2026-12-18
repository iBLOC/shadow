const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const REPO = 'C:/Projects/iBLOC/shadow/.worktrees/feat-auto-20261216-cb17bd38';
const FILE = REPO + '/AGENTS.md';
const full = execFileSync('git', ['show', 'HEAD:AGENTS.md'], { cwd: REPO, maxBuffer: 1024 * 1024 * 512 });
const now = readFileSync(FILE);
const marker = Buffer.from('**Updated**: 2026-12-15 (', 'utf8');
const at = now.indexOf(marker);
if (at < 0) { console.error('marker not found'); process.exit(2); }
const entry = now.subarray(0, at);
writeFileSync(FILE, Buffer.concat([entry, full]));
console.log('entry bytes=' + entry.length + ' head bytes=' + full.length + ' total=' + (entry.length + full.length));
