#!/usr/bin/env node
/**
 * 「**MNN-LLM 桥**」这条链的接缝闸（2026-11-23 融合刀取证那一格）。
 *
 * ## 为什么这道闸存在（这一族的病根）
 *
 * ⚠️ 融合刀把「评估用户本机已下模型」那一格**接上了**，但**接的是一根断线**：
 * 桥去 `dlsym` 五个 `MNN_LLM_*` **C API** 名字 ⇒ ⇒ 而我们**随包发**的
 * `libllm.so` **只导出 C++ API**（`.dynsym` 里 65 个 FUNC 符号，逐个都是
 * 变形的 `MNN::Transformer::Llm::*`）⇒ ⇒ `dlsym` 全返回 null ⇒ ⇒ 桥落进
 * 「stub 模式」⇒ ⇒ **`initialize` 仍然返回 TRUE、`generate` 仍然返回一句
 * 编出来的字符串** ⇒ ⇒ 评估器会给**每一个后端**报一个**像模像样的速度**
 * ⇒ ⇒ **失败长得像成功**（本仓反复吃过这颗雷）。
 *
 * ⇒ ⇒ 于是有了本闸：**桥要用的每个符号，必须真的在随包那个 `.so` 的导出表里**；
 * **缺符号必须是失败，不许是 stub**。
 *
 * ## 这一条链有**九段**，少一段就出假数字
 *
 * ❶ **桥不许碰 `MNN_LLM_*`**（那个 C API 在我们这个 `.so` 里**不存在**）。
 * ❷ **桥 `dlsym` 的每个变形名，都必须在 `.so` 的导出表里**（真解析 `.dynsym`，
 *    不是靠字符串猜）。
 * ❸ **缺符号 ⇒ 失败**（不许有 "stub mode" 那条退路）。
 * ❹ **失败不许返回编出来的句子**（那正是假数字的来源）。
 * ❺ **Kotlin 侧必须真的 `System.loadLibrary("mnnbridge")`**（不加载 ⇒ 每个
 *    原生调用都是 `UnsatisfiedLinkError`，而外面看不见）。
 * ❻ **Dart 侧不许把 config 复制到别处**（MNN 按 **config 所在目录**解析
 *    `llm_model` / `llm_weight` / `tokenizer_file`）⇒ ⇒ 复制到 cache 目录
 *    ⇒ ⇒ 权重根本不在那儿。
 * ❼ **权重缓存目录必须每次唯一**（MNN 的缓存**不带模型身份**，复用会静默
 *    产出**别的模型的乱码**——`llm_demo.cpp` 原话）。
 * ❽ **没出字 ⇒ 判失败**（不是「慢」，是「没跑」）。
 * ❾ **出了字也不许算数**（MNN 的 OpenCL/Vulkan 那两条 LLM 腿在真机上产的是
 *    **乱码**——bench 实测「全 F」⇒ ⇒ 乱码照样能折出 token 数 ⇒ ⇒ 照样能
 *    报出一个**像模像样的速度**⇒ ⇒ 那一轮必须**按文本判**，不按秒表判）。
 *
 * ## 用法
 *
 *   node scripts/check-mnn-bridge-symbols.mjs              # 判
 *   node scripts/check-mnn-bridge-symbols.mjs --self-test  # 自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（`.so` 不在 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

const BRIDGE_REL = join('shadow-mobile', 'android', 'app', 'src', 'main', 'cpp', 'mnn_bridge.cpp');
const KOTLIN_REL = join('shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'mnn', 'MnnBridge.kt');
const KOTLIN_DECL_REL = join('shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'mnn', 'PrefrontalMNN.kt');
const DART_REL = join('shadow-mobile', 'lib', 'services', 'mnn', 'mnn_runtime.dart');
const JUDGE_REL = join('shadow-mobile', 'lib', 'services', 'mnn', 'mnn_output.dart');
const SO_REL = join('shadow-mobile', 'android', 'app', 'src', 'main', 'jniLibs', 'arm64-v8a', 'libllm.so');

export const RULE_COUNT = 9;

function readIn(rel) {
  const p = join(REPO_ROOT, rel);
  if (!existsSync(p)) return '';
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return '';
  }
}

/** 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 负控只判**代码**。 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

export function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/**
 * 解析 ELF 的 `.dynsym`，取出**已定义**的 FUNC 符号名。
 *
 * ⚠️ 这是**真解析**（不是字符串扫）：`.so` 里那些名字也会以明文出现在
 * `.rodata`（比如日志字符串），只扫字节会把「提到过」当成「导出过」。
 * 本仓的教训正是这个：**「搜不到」与「压根没有」要分得开**。
 */
export function parseElfExports(buf) {
  if (buf.length < 64 || buf[0] !== 0x7f || buf[1] !== 0x45 || buf[2] !== 0x4c || buf[3] !== 0x46) {
    throw new Error('not an ELF file');
  }
  const is64 = buf[4] === 2;
  const shoff = is64 ? Number(buf.readBigUInt64LE(0x28)) : buf.readUInt32LE(0x20);
  const shentsize = is64 ? buf.readUInt16LE(0x3a) : buf.readUInt16LE(0x2e);
  const shnum = is64 ? buf.readUInt16LE(0x3c) : buf.readUInt16LE(0x30);
  const shstrndx = is64 ? buf.readUInt16LE(0x3e) : buf.readUInt16LE(0x32);
  const sec = (i) => {
    const o = shoff + i * shentsize;
    return {
      nameOff: buf.readUInt32LE(o),
      offset: is64 ? Number(buf.readBigUInt64LE(o + 24)) : buf.readUInt32LE(o + 16),
      size: is64 ? Number(buf.readBigUInt64LE(o + 32)) : buf.readUInt32LE(o + 20),
      entsize: is64 ? Number(buf.readBigUInt64LE(o + 56)) : buf.readUInt32LE(o + 36),
    };
  };
  const cstr = (b, off) => {
    let e = off;
    while (e < b.length && b[e] !== 0) e++;
    return b.toString('latin1', off, e);
  };
  const shstr = sec(shstrndx);
  let dynsym = null;
  let dynstr = null;
  for (let i = 0; i < shnum; i++) {
    const s = sec(i);
    const nm = cstr(buf, shstr.offset + s.nameOff);
    if (nm === '.dynsym') dynsym = s;
    if (nm === '.dynstr') dynstr = s;
  }
  if (!dynsym || !dynstr) throw new Error('no .dynsym/.dynstr');
  const count = Math.floor(dynsym.size / dynsym.entsize);
  const out = new Set();
  for (let i = 0; i < count; i++) {
    const o = dynsym.offset + i * dynsym.entsize;
    const nameIdx = buf.readUInt32LE(o);
    const info = buf[o + 4];
    const shndx = buf.readUInt16LE(o + 6);
    if (shndx === 0) continue; // undefined ⇒ imported, not exported
    const type = info & 0xf;
    if (type !== 2 && type !== 10) continue; // FUNC / GNU_IFUNC
    const n = cstr(buf, dynstr.offset + nameIdx);
    if (n) out.add(n);
  }
  return out;
}

/** 桥里 `dlsym` 用的那些变形名（`_ZN3MNN11Transformer3Llm...`）。 */
export function bridgeSymbolNames(src) {
  const out = new Set();
  const re = /_ZN3MNN11Transformer3Llm[A-Za-z0-9_]+/g;
  const m = src.match(re);
  if (m) for (const s of m) out.add(s);
  return [...out].sort();
}

export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const bridge = stripComments(sources.bridge || '');
  const kotlin = stripComments(sources.kotlin || '');
  const kotlinDecl = stripComments(sources.kotlinDecl || '');
  const dart = stripComments(sources.dart || '');
  const judge = stripComments(sources.judge || '');

  const exported = sources.exported || null;

  // ── M1 桥不许碰那个不存在的 C API ──────────────────────────────────
  {
    const bad = ['MNN_LLM_Create', 'MNN_LLM_LoadModel', 'MNN_LLM_Generate', 'MNN_LLM_GetInfo', 'MNN_LLM_Release']
      .filter((n) => hits(bridge, n) > 0);
    if (bad.length > 0) {
      add('M1', BRIDGE_REL, `桥还在 dlsym 那个 C API（随包 .so 里**不存在**）：${bad.join(' / ')}`);
    }
  }

  // ── M2 每个变形名都得真的导出 ─────────────────────────────────────
  {
    if (!exported) {
      add('M2', SO_REL, '读不出 .so 的导出表 ⇒ 这一格判不了');
    } else {
      const names = bridgeSymbolNames(bridge);
      if (names.length === 0) {
        add('M2', BRIDGE_REL, '桥里一个 MNN LLM 符号名都没有 ⇒ 它压根没在用那个引擎');
      }
      for (const n of names) {
        if (!exported.has(n)) {
          add('M2', BRIDGE_REL, `桥要的符号 \`${n}\` **不在**随包 libllm.so 的导出表里 ⇒ ⇒ 运行时必然是空指针`);
        }
      }
    }
  }

  // ── M3 缺符号 ⇒ 失败，不许 stub ───────────────────────────────────
  {
    // 五个指针**逐个**都要有空指针检查：漏一个 ⇒ 运行时就是空指针调用。
    const unchecked = ['g_create', 'g_load', 'g_set_config', 'g_response', 'g_delete']
      .filter((n) => !new RegExp(`!${n}\\b`).test(bridge));
    if (unchecked.length > 0) {
      add('M3', BRIDGE_REL, `这些符号没有空指针检查（缺符号时会直接空指针调用）：${unchecked.join(' / ')}`);
    }
  }

  // ── M4 失败不许返回编出来的句子 ───────────────────────────────────
  {
    // 编出来的答案一定带一句固定文案；真答案来自引擎，不会有。
    if (hits(bridge, 'MNN stub mode') > 0 || hits(bridge, '[MNN stub') > 0) {
      add('M4', BRIDGE_REL, '桥还在返回一句写死的 stub 文本 ⇒ ⇒ 评估器会把它当成一次真生成');
    }
    if (hits(bridge, 'return nullptr') === 0) {
      add('M4', BRIDGE_REL, '桥没有「没出字就返回 null」那条路 ⇒ 失败会被当成答案');
    }
  }

  // ── M5 Kotlin 侧必须真的加载原生库 ────────────────────────────────
  {
    if (hits(kotlin, 'System.loadLibrary') === 0 && hits(kotlinDecl, 'System.loadLibrary') === 0) {
      add('M5', KOTLIN_REL, '没有人调用 System.loadLibrary("mnnbridge") ⇒ ⇒ 每个原生调用都会 UnsatisfiedLinkError');
    }
  }

  // ── M6 不许把 config 复制到别处 ───────────────────────────────────
  {
    if (hits(dart, '_stageConfig') > 0) {
      add('M6', DART_REL, 'Dart 侧还在复制 config（MNN 按 **config 所在目录**解析权重与 tokenizer ⇒ 复制到 cache 目录就找不到权重）');
    }
  }

  // ── M7 权重缓存目录必须每次唯一 ───────────────────────────────────
  {
    if (hits(dart, 'tmpPath') === 0) {
      add('M7', DART_REL, 'Dart 侧没有把 tmpPath 传给原生侧 ⇒ MNN 的权重缓存会被跨模型复用（MNN 的缓存不带模型身份 ⇒ 静默出别的模型的乱码）');
    } else {
      // ⚠️ 唯一性必须落在**构造 tmp 目录的那一段**里（紧挨着那个目录名
      // 之前的那几百个字符），别处有个 `DateTime.now()` 不算数（那可能是
      // 别的用途，比如画像的采集时间）。
      const idx = dart.indexOf('mnn-bench-tmp');
      const window = idx >= 0 ? dart.slice(Math.max(0, idx - 600), idx + 60) : '';
      const unique = /microsecondsSinceEpoch|millisecondsSinceEpoch|DateTime\.now\(\)|hashCode|Random\(|counter|timestamp/i;
      if (!unique.test(window)) {
        add('M7', DART_REL, 'tmp 目录名里看不到任何「每次唯一」的成分 ⇒ 两次运行会共用同一个权重缓存目录');
      }
    }
  }

  // ── M8 没出字 ⇒ 判失败 ────────────────────────────────────────────
  {
    // `String.isEmpty` 是**取值器**（`text.trim().isEmpty`），不是方法。
    if (judge.trim().length === 0) {
      add('M8', JUDGE_REL, '判词那一份不见了（mnn_output.dart）⇒ ⇒ 「这一轮到底有没有真的回答」没人判');
    } else if (!/\.isEmpty\b/.test(judge)) {
      add('M8', JUDGE_REL, '判词里不检查「有没有出字」⇒ ⇒ 没跑成的运行会被记成 ok');
    }
  }

  // ── M9 出了字也不许算数（乱码 ⇒ 判失败）────────────────────────────
  {
    const call = 'MnnOutput.judge(';
    const idx = dart.indexOf(call);
    if (idx < 0) {
      add('M9', DART_REL, 'Dart 侧没有判「这一轮到底有没有真的回答」⇒ ⇒ 后端产出乱码时会被当成一次真生成');
    } else {
      const window = dart.slice(idx, idx + 700);
      if (!/ok:\s*false/.test(window)) {
        add('M9', DART_REL, '判完之后没有把「不通过」落成一次**失败**的运行 ⇒ ⇒ 假答案照样会被折成速度');
      }
      if (!/error:\s*verdict/.test(window)) {
        add('M9', DART_REL, '失败那一条没有带上判词（reason）⇒ ⇒ 用户看不到「这一轮为什么被判失败」');
      }
    }
  }

  return findings;
}

function collect() {
  const soPath = join(REPO_ROOT, SO_REL);
  let exported = null;
  let soError = null;
  if (existsSync(soPath)) {
    try {
      exported = parseElfExports(readFileSync(soPath));
    } catch (e) {
      soError = e.message;
    }
  }
  return {
    bridge: readIn(BRIDGE_REL),
    kotlin: readIn(KOTLIN_REL),
    kotlinDecl: readIn(KOTLIN_DECL_REL),
    dart: readIn(DART_REL),
    judge: readIn(JUDGE_REL),
    exported,
    soError,
  };
}

function judge() {
  const sources = collect();
  if (!sources.soError && !sources.exported) {
    console.error('check-mnn-bridge-symbols: 读不出 libllm.so 的导出表 ⇒ 判不了（EXIT=2）');
    return 2;
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error(`✘ ${findings.length} 处违规：`);
    for (const f of findings) {
      console.error(`   [${f.rule}] ${f.file}：${f.detail}`);
    }
    return 1;
  }
  console.log(`✔ MNN-LLM 桥：${RULE_COUNT} 条判据全绿（符号表与随包 .so 逐条对过）`);
  return 0;
}

/** 自检：每条规则各造一处坏法 ⇒ ⇒ 恰好命中自己那条。 */
function selfTest() {
  const base = {
    bridge: readIn(BRIDGE_REL),
    kotlin: readIn(KOTLIN_REL),
    kotlinDecl: readIn(KOTLIN_DECL_REL),
    dart: readIn(DART_REL),
    judge: readIn(JUDGE_REL),
    exported: null,
  };
  const soPath = join(REPO_ROOT, SO_REL);
  if (existsSync(soPath)) {
    try {
      base.exported = parseElfExports(readFileSync(soPath));
    } catch {
      base.exported = new Set();
    }
  }
  if (!base.exported) {
    console.error('self-test: 读不出 libllm.so ⇒ 判不了');
    return false;
  }

  const mutations = [
    ['M1', (s) => ({ ...s, bridge: s.bridge.replace('kCreateLLM', 'MNN_LLM_Create') })],
    ['M2', (s) => ({ ...s, bridge: s.bridge.replace('_ZN3MNN11Transformer3Llm4loadEv', '_ZN3MNN11Transformer3Llm4loadXX') })],
    ['M3', (s) => ({ ...s, bridge: s.bridge.replace('if (!g_create) gaps += "Llm::createLLM ";', '') })],
    ['M4', (s) => ({ ...s, bridge: s.bridge.replace(/return nullptr;/g, 'return env->NewStringUTF("MNN stub mode");') })],
    ['M5', (s) => ({ ...s, kotlin: s.kotlin.replace(/System\.loadLibrary/g, 'nothingToLoad') })],
    ['M6', (s) => ({ ...s, dart: `${s.dart}\nFuture<String?> _stageConfig() async => null;` })],
    ['M7', (s) => ({ ...s, dart: s.dart.replace(/DateTime\.now\(\)\.microsecondsSinceEpoch/g, '0') })],
    ['M8', (s) => ({ ...s, judge: s.judge.replace(/\.isEmpty\b/g, '.isNotEmpty') })],
    ['M9', (s) => ({ ...s, dart: s.dart.replace(/MnnOutput\.judge\(/g, 'MnnOutput.accept(') })],
  ];

  const clean = evaluate(base);
  if (clean.length !== 0) {
    console.error(`self-test: 基线就不干净（${clean.length} 处）⇒ 判据有问题`);
    for (const c of clean) console.error(`   [${c.rule}] ${c.detail}`);
    return false;
  }

  let pass = 0;
  for (const [rule, mutate] of mutations) {
    const findings = evaluate(mutate(base));
    const hit = findings.filter((f) => f.rule === rule);
    if (hit.length === 0) {
      console.error(`FAIL  变异 ${rule} 没被逮到`);
      continue;
    }
    const others = findings.filter((f) => f.rule !== rule);
    if (others.length > 0) {
      console.error(`FAIL  变异 ${rule} 连带命中了 ${others.map((o) => o.rule).join('/')}`);
      continue;
    }
    console.log(`PASS  变异 ${rule} 恰好命中自己那条`);
    pass++;
  }
  console.log(`\nself-test: ${pass}/${mutations.length} ${pass === mutations.length ? 'PASS' : 'FAIL'}`);
  return pass === mutations.length;
}

const arg = process.argv[2];
if (arg === '--self-test') {
  process.exit(selfTest() ? 0 : 1);
}
process.exit(judge());
