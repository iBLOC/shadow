#!/usr/bin/env node
/**
 * NSIS 语言消息表的「键集一致性」闸。
 *
 * ## 为什么要有这道闸
 *
 * 安装器里 Tauri 自己那几行文案（卸载提示、快捷方式失败、WebView2 下载……）
 * 走 `bundle.windows.nsis.customLanguageFiles` 指定的 `.nsh` 文件。
 * 那个文件是一串 `LangString <key> <langConst> "<text>"`。
 *
 * ⚠️ **漏一个键的后果不是「少一句中文」** —— 那个键在编译期就取不到值，
 * 轻则回退成英文，重则 `LangString` 取空串、安装器界面出现空洞。
 * ⚠️ **多一个键的后果更隐蔽** —— 多出来的键没人用，编译不报错，
 * 于是「文件看着有中文、其实少了一条」这件事会一直藏着。
 *
 * ⇒ 所以纪律是：**键集必须与官方英文模板逐字对齐 —— 不漏、也不多**，
 * 而且这件事必须**能变成一条会红的断言**，不许只靠人眼对。
 *
 * ## 跑法
 *
 *     node shadow-desktop/src-tauri/nsis/check-language-keys.mjs
 *
 * 退出码 0 = 绿；非 0 = 红（并打印缺键 / 多键的清单）。
 *
 * ## 事实来源
 *
 * `English.nsh` / `SimpChinese.nsh` 均为 Tauri 官方仓库
 * `tauri-cli-v2.11.5` tag（commit `9452ddee5ebefd9b678a94ff003521379df6c9ae`）
 * 的 `crates/tauri-bundler/src/bundle/windows/nsis/languages/` 原文，
 * **逐字节拷贝**（见 `docs/superpowers/architecture/2026-12-13-release-0.0.1-first-launch-init-sherpa-windows.md`）。
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

/** 每个语言文件都必须满足：键集相同、语言常量正确、没有多余行。 */
const EXPECTED = [
  { file: 'English.nsh', nsisName: 'English', langConst: '${LANG_ENGLISH}' },
  { file: 'SimpChinese.nsh', nsisName: 'SimpChinese', langConst: '${LANG_SIMPCHINESE}' },
];

const LINE_RE = /^LangString\s+(\S+)\s+(\$\{LANG_[A-Za-z0-9_]+\})\s+"(.*)"$/;

function parse(file) {
  const text = readFileSync(join(here, file), 'utf8');
  const entries = [];
  const problems = [];
  text.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.trim();
    if (line === '' || line.startsWith(';') || line.startsWith('#')) return;
    const m = LINE_RE.exec(line);
    if (!m) {
      problems.push(`${file}:${idx + 1} 不是合法的 LangString 行 —— ${line}`);
      return;
    }
    entries.push({ key: m[1], langConst: m[2], text: m[3], line: idx + 1 });
  });
  return { entries, problems };
}

const errors = [];
const parsed = new Map();

for (const spec of EXPECTED) {
  if (!existsSync(join(here, spec.file))) {
    errors.push(`缺文件：${spec.file}`);
    continue;
  }
  const { entries, problems } = parse(spec.file);
  parsed.set(spec.file, entries);
  errors.push(...problems);

  if (entries.length === 0) errors.push(`${spec.file} 解析出 0 条 LangString`);

  // 语言常量必须与 NSIS 语言名对上（LANG_<语言名大写>）
  for (const e of entries) {
    if (e.langConst !== spec.langConst) {
      errors.push(
        `${spec.file}:${e.line} 键 ${e.key} 的语言常量是 ${e.langConst}，应为 ${spec.langConst}`,
      );
    }
  }

  // 同一文件里键不能重复
  const seen = new Set();
  for (const e of entries) {
    if (seen.has(e.key)) errors.push(`${spec.file}:${e.line} 键 ${e.key} 重复`);
    seen.add(e.key);
  }
}

const en = parsed.get('English.nsh');
const zh = parsed.get('SimpChinese.nsh');

if (en && zh) {
  const enKeys = en.map((e) => e.key);
  const zhKeys = zh.map((e) => e.key);
  const enSet = new Set(enKeys);
  const zhSet = new Set(zhKeys);

  const missing = enKeys.filter((k) => !zhSet.has(k));   // 漏
  const extra = zhKeys.filter((k) => !enSet.has(k));      // 多
  const reordered = enKeys.filter((k, i) => zhKeys[i] !== k);

  if (missing.length) errors.push(`中文文件**漏**了键：${missing.join(', ')}`);
  if (extra.length) errors.push(`中文文件**多**了键：${extra.join(', ')}`);
  if (!missing.length && !extra.length && reordered.length) {
    errors.push(`键顺序与英文模板不一致（不是硬错，但会让 diff 难读）：${reordered.join(', ')}`);
  }

  // 文本不能是空的
  for (const e of zh) {
    if (e.text.trim() === '') errors.push(`${zh.length ? '' : ''}中文文件:${e.line} 键 ${e.key} 的文本为空`);
  }
}

// 与 tauri.conf.json 里声明的 languages 交叉核对
const confPath = join(here, '..', 'tauri.conf.json');
if (existsSync(confPath)) {
  const conf = JSON.parse(readFileSync(confPath, 'utf8'));
  const nsis = conf?.bundle?.windows?.nsis ?? {};
  const langs = nsis.languages ?? ['English'];
  const custom = nsis.customLanguageFiles ?? {};

  for (const lang of langs) {
    if (!(lang in custom)) continue;
    const rel = custom[lang];
    const abs = join(here, '..', rel);
    if (!existsSync(abs)) {
      errors.push(`tauri.conf.json 的 customLanguageFiles[${lang}] = ${rel} 指向的文件不存在（相对 src-tauri）`);
    }
  }
  for (const [lang, rel] of Object.entries(custom)) {
    if (!langs.includes(lang)) {
      errors.push(`customLanguageFiles 里的 ${lang} 不在 languages 数组里（Tauri 要求它必须在）`);
    }
  }
  if (nsis.displayLanguageSelector === true) {
    errors.push('displayLanguageSelector 打开了 —— 本项目要求保持 false（自动跟随系统语言，不弹选择框）');
  }
} else {
  errors.push('找不到 ../tauri.conf.json');
}

if (errors.length) {
  console.error('❌ NSIS 语言键集闸：红');
  for (const e of errors) console.error('   - ' + e);
  process.exit(1);
}

console.log(
  `✅ NSIS 语言键集闸：绿 —— ${EXPECTED.length} 个语言文件、` +
    `${en.length} 键逐字对齐（无漏键、无多键、无重复、语言常量正确、config 声明自洽）`,
);
