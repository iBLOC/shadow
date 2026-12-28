#!/usr/bin/env node
/**
 * 聊天记录形态 —— **文案禁用词表闸** ＋ **被废弃入口闸** ＋ **两端文案对账**。
 *
 * ## 为什么要有这个闸
 *
 * 「去掉会话概念」这件事**极易回潮**：代码里改一处文案，界面就又冒出
 * 「会话／新建对话／归档箱」这类字样 ⇒ ⇒ 而这一族字样**不是**无害的：
 * 它把「一条一直在的聊天」重新说成「一堆可以挑的对话」⇒ ⇒ 形态退回去了。
 *
 * ⇒ ⇒ 所以它**必须有一把尺子**，而且这把尺子**要真的在代码里跑过**
 * （写在文档里不算 —— §4.3）。
 *
 * ## 三族判据
 *
 * · **W1 文案禁用词表** —— 扫**界面文案面**（桌面 i18n 两份 ＋ 移动 arb 两份
 *   的**值**）、**界面硬编码字面量**（桌面 pages/components、移动 screens/widgets）、
 *   **入口面**（桌面 shortcutActions、移动 app_router）。
 *   命中禁用词 ⇒ **红**（列 file:line）。
 *   · 例外：**解释性文案**可以提到被禁词，**但同一句里必须给出替代说法**
 *     （替代说法词表见 ALLOW_ZH／ALLOW_EN）—— 判法：**把被禁词从句子里抠掉之后**，
 *     剩下的部分还得含有替代说法，否则算命中。
 * · **W2 被废弃的入口** —— 「新建会话」入口／会话列表页／快捷键 **不许再存在**
 *   （文件、路由、i18n 键、testid 四面都查）。
 * · **W3 两端文案对账** —— 桌面 i18n 与移动 arb 的 `chatTimeline.*` **键集合逐字相同**，
 *   且**中文值逐字相同**（§2.1 硬规矩 2）。
 *
 * ## 用法
 *
 *   node scripts/check-chat-timeline-wording.mjs
 *   node scripts/check-chat-timeline-wording.mjs --self-test
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

/** 中文禁用词（§4.2）。 */
const BAN_ZH = [
  '会话',
  '新建对话',
  '新建会话',
  '对话列表',
  '会话列表',
  '会话管理',
  '搜索对话',
  '搜索会话',
  '归档箱',
  '历史会话',
  '语音会话',
  '视频会话',
];

/** 英文禁用词（大小写不敏感）。 */
const BAN_EN = [
  'conversation',
  'conversations',
  'session',
  'sessions',
  'new chat',
  'archive box',
  'conversation list',
  'search conversations',
  'voice session',
  'video session',
];

/** 允许的替代说法（§4.2「允许（且鼓励）的替代说法」）。 */
const ALLOW_ZH = ['聊天记录', '聊天', '消息', '历史', '这一段', '往上翻', '引用', '问'];
const ALLOW_EN = ['chat', 'history', 'message', 'quote', 'ask', 'segment'];

/** 被废弃的入口（§4.1）—— 文件、路由、i18n 键、testid 四面。 */
const DEAD_ENTRIES = [
  {
    kind: '文件',
    file: 'shadow-desktop/src/components/chat/ConversationCreateMenu.tsx',
    mustNotExist: true,
  },
  { kind: '快捷键', file: 'shadow-desktop/src/lib/shortcutActions.ts', mustNotContain: 'conversation_new' },
  { kind: '路由', file: 'shadow-mobile/lib/router/app_router.dart', mustNotContain: '/conversations' },
  {
    kind: '页面',
    file: 'shadow-mobile/lib/screens/conversation_screen.dart',
    mustNotExist: true,
  },
  {
    kind: '入口',
    file: 'shadow-desktop/src/pages/ConversationPage.tsx',
    mustNotContain: 'data-testid="conversation-new-button"',
  },
];

/** 两侧文案对账用的键前缀。 */
const PARITY_PREFIX = 'chatTimeline.';

function parseArgs(argv) {
  const opts = { repo: REPO, selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo') opts.repo = resolve(argv[++i]);
    else if (argv[i] === '--self-test') opts.selfTest = true;
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法: node scripts/check-chat-timeline-wording.mjs [--repo <仓根>] [--self-test]');
      process.exit(0);
    } else {
      console.error('不认识的参数: ' + argv[i]);
      process.exit(2);
    }
  }
  return opts;
}

function walkFiles(dir, out, filter) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, out, filter);
    else if (filter(full)) out.push(full);
  }
  return out;
}

/** 把注释抠掉（保留行号）—— 注释不是用户面（§4.2「代码标识符与注释不在此限」）。 */
function stripComments(text) {
  const chars = text.split('');
  let i = 0;
  let mode = 'code';
  while (i < chars.length) {
    const c = chars[i];
    const n = chars[i + 1];
    if (mode === 'code') {
      if (c === '/' && n === '/') {
        chars[i] = ' ';
        chars[i + 1] = ' ';
        i += 2;
        mode = 'line';
        continue;
      }
      if (c === '/' && n === '*') {
        chars[i] = ' ';
        chars[i + 1] = ' ';
        i += 2;
        mode = 'block';
        continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        mode = c;
        i++;
        continue;
      }
      i++;
      continue;
    }
    if (mode === 'line') {
      if (c === '\n') mode = 'code';
      else chars[i] = ' ';
      i++;
      continue;
    }
    if (mode === 'block') {
      if (c === '*' && n === '/') {
        chars[i] = ' ';
        chars[i + 1] = ' ';
        i += 2;
        mode = 'code';
        continue;
      }
      if (c !== '\n') chars[i] = ' ';
      i++;
      continue;
    }
    // 字符串里 —— **内容一个字都不动**（它正是要扫的候选）
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === mode) {
      mode = 'code';
      i++;
      continue;
    }
    i++;
  }
  return chars.join('');
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/** 一个字符串是不是 i18n 键的形状（点分标识符）⇒ 是就不算用户文案。 */
function isKeyShape(value) {
  return /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/.test(value);
}

/**
 * 从一段文本里取出**候选用户文案**（带行号）。
 *
 * · JSON/arb：**只取值**（键的位置跳过）—— 键名不是用户面。
 * · 源码：取带引号的字面量，**含中文**或**含空格**的才算候选
 *   ⇒ ⇒ 标识符、类名、testid、i18n 键一律不算。
 */
function scanCandidates(text, { jsonLike }) {
  const stripped = jsonLike ? text : stripComments(text);
  const out = [];
  const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
  let m;
  while ((m = re.exec(stripped)) !== null) {
    const quote = m[0][0];
    const raw = m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3];
    if (raw === undefined) continue;
    const value = raw.replace(/\\([\\nrt"'\u0060])/g, '$1');
    if (jsonLike) {
      // 键的位置：后面紧跟冒号
      let k = m.index + m[0].length;
      while (k < stripped.length && /\s/.test(stripped[k])) k++;
      if (stripped[k] === ':') continue;
    } else {
      if (isKeyShape(value)) continue;
      // ⚠️ **CSS 类名不是文案**（代码标识符不在此限，§4.2）
      // ⇒ ⇒ 全小写 ＋ 带连字符 ＋ 以空格分隔的一串 ⇒ ⇒ 那是 className。
      const staticPart = value.split('${')[0].trim();
      if (/^[a-z0-9-]+(\s+[a-z0-9-]+)*$/.test(staticPart) && staticPart.includes('-')) continue;
      const hasCjk = /[\u4e00-\u9fff]/.test(value);
      const hasSpace = /\s/.test(value);
      if (!hasCjk && !hasSpace) continue;
    }
    out.push({ value, line: lineOf(stripped, m.index) });
  }
  return out;
}

/** 一句里命中禁用词、且**抠掉禁用词后**没有替代说法 ⇒ 算命中。 */
function hitsBanned(value, bans, allows) {
  const low = value.toLowerCase();
  const found = bans.filter((b) => low.includes(b.toLowerCase()));
  if (found.length === 0) return [];
  let rest = value;
  for (const b of found) {
    const re = new RegExp(b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    rest = rest.replace(re, ' ');
  }
  const restLow = rest.toLowerCase();
  const explained = allows.some((a) => restLow.includes(a.toLowerCase()));
  if (explained) return [];
  return found;
}

function scanSurface(repo, file, problems, label) {
  const full = join(repo, file);
  if (!existsSync(full)) {
    problems.push(label + ' 读不到: ' + file);
    return;
  }
  const text = readFileSync(full, 'utf8');
  const jsonLike = file.endsWith('.json') || file.endsWith('.arb');
  const cands = scanCandidates(text, { jsonLike });
  for (const c of cands) {
    const zh = file.includes('zh-CN') || file.includes('app_zh');
    const bans = zh ? BAN_ZH : BAN_EN;
    const allows = zh ? ALLOW_ZH : ALLOW_EN;
    const hits = hitsBanned(c.value, bans, allows);
    if (hits.length === 0) continue;
    problems.push(
      file + ':' + c.line + ' 命中禁用词 [' + hits.join(' / ') + '] ⇒ ' + JSON.stringify(c.value),
    );
  }
}

function collectSurfaces(repo) {
  const surfaces = [];
  surfaces.push({ file: 'shadow-desktop/src/i18n/zh-CN.json', label: '桌面中文文案' });
  surfaces.push({ file: 'shadow-desktop/src/i18n/en-US.json', label: '桌面英文文案' });
  surfaces.push({ file: 'shadow-mobile/lib/l10n/app_zh.arb', label: '移动中文文案' });
  surfaces.push({ file: 'shadow-mobile/lib/l10n/app_en.arb', label: '移动英文文案' });
  surfaces.push({ file: 'shadow-desktop/src/lib/shortcutActions.ts', label: '桌面入口文案' });
  surfaces.push({ file: 'shadow-mobile/lib/router/app_router.dart', label: '移动入口文案' });
  const isUiFile = (p) =>
    /\.(tsx|ts)$/.test(p)
    && !p.includes('__tests__')
    && !/\.test\.(tsx|ts)$/.test(p);
  for (const f of walkFiles(join(repo, 'shadow-desktop/src/pages'), [], isUiFile)) {
    surfaces.push({ file: relative(repo, f).replace(/\\/g, '/'), label: '桌面界面字面量' });
  }
  for (const f of walkFiles(join(repo, 'shadow-desktop/src/components'), [], isUiFile)) {
    surfaces.push({ file: relative(repo, f).replace(/\\/g, '/'), label: '桌面界面字面量' });
  }
  for (const f of walkFiles(join(repo, 'shadow-mobile/lib/screens'), [], (p) => p.endsWith('.dart'))) {
    surfaces.push({ file: relative(repo, f).replace(/\\/g, '/'), label: '移动界面字面量' });
  }
  for (const f of walkFiles(join(repo, 'shadow-mobile/lib/widgets'), [], (p) => p.endsWith('.dart'))) {
    surfaces.push({ file: relative(repo, f).replace(/\\/g, '/'), label: '移动界面字面量' });
  }
  return surfaces;
}

function checkDeadEntries(repo, problems) {
  for (const d of DEAD_ENTRIES) {
    const full = join(repo, d.file);
    if (d.mustNotExist) {
      if (existsSync(full)) problems.push(d.kind + ' 还在: ' + d.file);
      continue;
    }
    if (!existsSync(full)) {
      problems.push(d.kind + ' 读不到: ' + d.file);
      continue;
    }
    const text = readFileSync(full, 'utf8');
    if (text.includes(d.mustNotContain)) {
      const line = lineOf(text, text.indexOf(d.mustNotContain));
      problems.push(d.kind + ' 还在: ' + d.file + ':' + line + ' ⇒ ' + d.mustNotContain);
    }
  }
}

/** 从一份 JSON/arb 里取某个前缀下的键值对。 */
function collectPrefixed(file, prefix) {
  const obj = JSON.parse(readFileSync(file, 'utf8'));
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!k.startsWith(prefix)) continue;
    out[k] = typeof v === 'object' && v !== null ? v : { '': v };
  }
  return out;
}

function checkParity(repo, problems) {
  const files = {
    '桌面中文': 'shadow-desktop/src/i18n/zh-CN.json',
    '桌面英文': 'shadow-desktop/src/i18n/en-US.json',
    '移动中文': 'shadow-mobile/lib/l10n/app_zh.arb',
    '移动英文': 'shadow-mobile/lib/l10n/app_en.arb',
  };
  const sets = {};
  for (const [label, file] of Object.entries(files)) {
    const full = join(repo, file);
    if (!existsSync(full)) {
      problems.push('对账读不到: ' + file);
      continue;
    }
    sets[label] = collectPrefixed(full, PARITY_PREFIX);
  }
  const labels = Object.keys(sets);
  if (labels.length < 2) return;
  const base = labels[0];
  const baseKeys = Object.keys(sets[base]).sort();
  for (const label of labels.slice(1)) {
    const keys = Object.keys(sets[label]).sort();
    const missing = baseKeys.filter((k) => !keys.includes(k));
    const extra = keys.filter((k) => !baseKeys.includes(k));
    if (missing.length) problems.push(label + ' 缺键: ' + missing.join(' / '));
    if (extra.length) problems.push(label + ' 多键: ' + extra.join(' / '));
  }
  // 中文值逐字相同（§2.1 硬规矩 2）
  if (sets['桌面中文'] && sets['移动中文']) {
    for (const [k, v] of Object.entries(sets['桌面中文'])) {
      const other = sets['移动中文'][k];
      if (!other) continue;
      for (const [inner, value] of Object.entries(v)) {
        if (typeof value !== 'string') continue;
        const mirror = other[inner];
        if (mirror === undefined) continue;
        if (mirror !== value) {
          problems.push(
            '中文文案两端不一致: ' + k + '.' + inner + ' ⇒ 桌面 ' + JSON.stringify(value)
              + ' / 移动 ' + JSON.stringify(mirror),
          );
        }
      }
    }
  }
}

function selfTest() {
  let failed = 0;
  let total = 0;
  const check = (name, ok) => {
    total++;
    if (!ok) failed++;
    console.log('  ' + (ok ? '✅' : '❌') + ' ' + name);
  };
  console.log('判据自检：');

  check('中文禁用词命中', hitsBanned('新建对话', BAN_ZH, ALLOW_ZH).length >= 1);
  check('英文禁用词命中', hitsBanned('New chat menu', BAN_EN, ALLOW_EN).length === 1);
  check('替代说法不算命中', hitsBanned('聊天记录', BAN_ZH, ALLOW_ZH).length === 0);
  check('解释性文案（带替代说法）不算命中', hitsBanned('旧版的会话列表没有了，现在是一条聊天记录', BAN_ZH, ALLOW_ZH).length === 0);
  check('抠掉禁用词后没有替代说法 ⇒ 命中', hitsBanned('会话记录、账本', BAN_ZH, ALLOW_ZH).length === 1);

  const NL = String.fromCharCode(10);
  const src = "const a = 1; // 注释里的会话不算" + NL
    + "const label = '新建对话';" + NL
    + "const key = 'conversation.newChat';";
  const cands = scanCandidates(src, { jsonLike: false });
  check('注释里的字样不算用户面', cands.length === 1);
  check('i18n 键不算用户面', cands.length === 1 && cands[0].value === '新建对话');

  const json = '{"a": "会话", "会话": "x"}';
  const jcands = scanCandidates(json, { jsonLike: true });
  check('JSON 只取值不取键', jcands.length === 2 && jcands[0].value === '会话');

  console.log('  自检：' + (total - failed) + '/' + total);
  console.log(failed ? '❌ 自检有 ' + failed + ' 条红' : '✅ 自检全过');
  process.exit(failed ? 1 : 0);
}

const opts = parseArgs(process.argv.slice(2));
if (opts.selfTest) {
  selfTest();
} else {
  const problems = [];
  const surfaces = collectSurfaces(opts.repo);
  for (const s of surfaces) scanSurface(opts.repo, s.file, problems, s.label);
  checkDeadEntries(opts.repo, problems);
  checkParity(opts.repo, problems);

  console.log('扫的面：' + surfaces.length + ' 个文件');
  console.log('  文案面：桌面 i18n ×2 ＋ 移动 arb ×2');
  console.log('  字面量：桌面 pages/components ＋ 移动 screens/widgets');
  console.log('  入口面：桌面 shortcutActions ＋ 移动 app_router');

  if (problems.length === 0) {
    console.log('✔ 界面不再出现被废弃的会话类字样；被废弃的入口已撤；两端文案对得上。');
    process.exit(0);
  }
  console.log('❌ ' + problems.length + ' 条问题：');
  for (const p of problems) console.log('  ✘ ' + p);
  console.log('⇒ ⇒ 改文案/改入口，别让形态退回去。');
  process.exit(1);
}
