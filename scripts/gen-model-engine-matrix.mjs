#!/usr/bin/env node
/**
 * 模型引擎支持矩阵 —— **生成器**（mistralrs × llama.cpp）
 * ============================================================================
 *
 * ## 它产出什么
 *
 * · `fixtures/model-engine-matrix.json` —— 逐架构的对照数据（机器可读）
 * · `docs/superpowers/architecture/model-engine-matrix.md` —— 人读的那张矩阵
 *
 * ## 七份本地源（**全部离线可读** ⇒ ⇒ 本机外网不通也能重出）
 *
 * ❶ mistral.rs 官方清单 `docs/…/reference/supported-models.md` ⇒ ⇒ 逐架构
 * ❷ mistral.rs 官方 GGUF 兼容表 `docs/…/reference/gguf-support.md` ⇒ ⇒ 家族→GGUF
 * ❸ llama.cpp 转换注册表 `conversion/*.py` ⇒ ⇒ HF 架构→(主权重 MODEL_ARCH ＋ 投影类型)
 * ❹ llama.cpp `gguf-py/gguf/constants.py` 的 `MODEL_ARCH_NAMES` ⇒ ⇒ **GGUF 架构串的真源**
 * ❺ llama.cpp `src/llama-arch.cpp` 的 `LLM_ARCH_NAMES` ⇒ ⇒ **运行时**支持的架构数
 * ❻ llama.cpp `tools/mtmd/mtmd.cpp` 的 `PROJECTOR_TYPE` ⇒ ⇒ **运行时**吃的投影类型
 * ❼ neuron 仓内 checkpoint 目录 `docs/reference/models.md` ⇒ ⇒ 逐 id 的引擎
 *
 * ## 定位上游源码：**从 Cargo.lock 取精确 commit**（不许猜、不许写死）
 *
 * neuron 的 Cargo.lock 里记着两个 git 源的确切 commit ⇒ ⇒ cargo 的 checkout 目录名
 * 就是那个 commit 的前 7 位 ⇒ ⇒ ⇒ 「上游换了 ⇒ ⇒ 矩阵自动跟着换」⇒ ⇒
 * 而「矩阵写死了哪个版本」这件事**不成立**。
 *
 * ## 用法
 *
 *   node scripts/gen-model-engine-matrix.mjs           # 重出 fixture ＋ markdown
 *   node scripts/gen-model-engine-matrix.mjs --print   # 只把 JSON 打到 stdout
 *
 * 退出码：**0 绿 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sibling } from './lib/sibling-repo.mjs';

export const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);
const TICK = String.fromCharCode(96);

/** 行内 code span 里的文本（`x` ⇒ ⇒ x）⇒ ⇒ 不用正则 ⇒ ⇒ 不用跟反引号打架。 */
export function codeSpan(text) {
  const a = text.indexOf(TICK);
  if (a < 0) return '';
  const b = text.indexOf(TICK, a + 1);
  if (b < 0) return '';
  return text.slice(a + 1, b);
}

/** Cargo.lock 里某个 git 源的精确 commit。 */
export function lockGitCommit(lock, needle) {
  const at = lock.indexOf(needle);
  if (at < 0) return '';
  const hash = lock.indexOf('#', at);
  if (hash < 0) return '';
  const end = lock.indexOf('"', hash);
  return end < 0 ? '' : lock.slice(hash + 1, end);
}

/** cargo 的 git checkout 目录（目录名＝commit 前 7 位）。 */
export function checkoutDir(cargoHome, prefix, shortHash) {
  const root = join(cargoHome, 'git', 'checkouts');
  if (!existsSync(root)) return '';
  for (const d of readdirSync(root)) {
    if (!d.startsWith(prefix)) continue;
    const inner = join(root, d, shortHash);
    if (existsSync(inner)) return inner;
  }
  return '';
}

/** 七份源的位置 ⇒ ⇒ 找不到就抛（判不了 ⇒ ⇒ 退出码 2）。 */
export function locateSources(repoRoot) {
  const neuronRoot = sibling(repoRoot, 'neuron');
  const lockPath = join(neuronRoot, 'Cargo.lock');
  if (!existsSync(lockPath)) throw new Error('读不到 neuron/Cargo.lock ⇒ ⇒ 定位不了上游 commit');
  const lock = readFileSync(lockPath, 'utf8');
  const mistralCommit = lockGitCommit(lock, 'EricLBuehler/mistral.rs');
  const llamaCommit = lockGitCommit(lock, 'utilityai/llama-cpp-rs');
  if (!mistralCommit || !llamaCommit) throw new Error('Cargo.lock 里没有那两个 git 源 ⇒ ⇒ 定位不了');
  const cargoHome = process.env.CARGO_HOME || join(homedir(), '.cargo');
  const mistralDir = process.env.MISTRALRS_SRC || checkoutDir(cargoHome, 'mistral.rs-', mistralCommit.slice(0, 7));
  const llamaDir = process.env.LLAMA_CPP_SRC || checkoutDir(cargoHome, 'llama-cpp-rs-', llamaCommit.slice(0, 7));
  if (!mistralDir || !existsSync(mistralDir)) throw new Error('找不到 mistral.rs 的 checkout（commit ' + mistralCommit.slice(0, 12) + '…）');
  if (!llamaDir || !existsSync(llamaDir)) throw new Error('找不到 llama-cpp-rs 的 checkout（commit ' + llamaCommit.slice(0, 12) + '…）');
  const llamaCpp = join(llamaDir, 'llama-cpp-sys-2', 'llama.cpp');
  if (!existsSync(llamaCpp)) throw new Error('llama-cpp-rs 里没有 llama-cpp-sys-2/llama.cpp ⇒ ⇒ 子模块没检出');
  // ⚠️ **llamaDir 也要返回**（闸要拿它判「现场读的那份上游是不是同一份」）⇒ ⇒ 少了它闸就判不出。
  return { neuronRoot, mistralDir, llamaDir, llamaCpp, mistralCommit, llamaCommit };
}
/** 标识符字符（不用正则 ⇒ ⇒ 不用跟反斜杠打架）。 */
function isIdentCh(ch) {
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || ch === '_';
}

/** 从 start 起读一个标识符。 */
function identFrom(text, start) {
  let i = start;
  while (i < text.length && isIdentCh(text[i])) i += 1;
  return text.slice(start, i);
}

/** 双引号里的字符串。 */
function dqValue(text, start) {
  const a = text.indexOf('"', start);
  if (a < 0) return '';
  const b = text.indexOf('"', a + 1);
  if (b < 0) return '';
  return text.slice(a + 1, b);
}

/**
 * mistral.rs 官方清单里**只认这五节** ⇒ ⇒ 别的节不是「模型清单」。
 * ⚠️ 「Speculative decoding」也是一张表 ⇒ ⇒ 不设白名单 ⇒ ⇒ 它的表头行（`Mode`）
 *    ＋ 两行 `MTP` 会被当成架构 ⇒ ⇒ 计数虚高 3 ⇒ ⇒ 「看起来 58 条架构／文本 29」。
 * ⚠️ 白名单是**单一真源** ⇒ ⇒ 上游改节名 ⇒ ⇒ 架构数掉 ⇒ ⇒ 漂移闸判红。
 */
export const MODEL_SECTIONS = ['Text models', 'Multimodal models', 'Image generation', 'Speech', 'Embedding'];

/** mistral.rs 的官方清单（逐架构：形态／架构／家族／示例）。 */
export function parseMistralRsModels(md) {
  const rows = [];
  let section = '';
  for (const raw of String(md).split(NL)) {
    const line = raw.trim();
    if (line.startsWith('## ')) { section = line.slice(3).trim(); continue; }
    if (MODEL_SECTIONS.indexOf(section) < 0) continue;
    if (!line.startsWith('|')) continue;
    if (line.startsWith('|---')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 3) continue;
    if (cells[0] === 'Architecture') continue;
    const arch = codeSpan(cells[0]) || cells[0];
    if (!arch) continue;
    rows.push({ section, arch, family: cells[1], example: codeSpan(cells[2]) });
  }
  return rows;
}

/**
 * mistral.rs 的 GGUF 兼容表（家族 → GGUF 架构串）。
 * ⚠️ **只认这两节**（Text/Multimodal model families）⇒ ⇒ 「Storage formats」与
 *    「Feature compatibility」那两张表**不是**家族表 ⇒ ⇒ 不设白名单就会混进来。
 */
export function parseMistralRsGgufTables(md) {
  const SECTIONS = ['Text model families', 'Multimodal model families'];
  const families = new Map();
  const archValues = new Set();
  let section = '';
  for (const raw of String(md).split(NL)) {
    const line = raw.trim();
    if (line.startsWith('## ')) { section = line.slice(3).trim(); continue; }
    if (SECTIONS.indexOf(section) < 0) continue;
    if (!line.startsWith('|')) continue;
    if (line.startsWith('|---')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 2) continue;
    if (cells[0] === 'Model family') continue;
    const arch = codeSpan(cells[1]);
    if (!arch) continue;
    if (!families.has(cells[0])) families.set(cells[0], { section, ggufArch: arch });
    archValues.add(arch);
  }
  return { families, archValues };
}

/**
 * llama.cpp 的**转换注册表**（HF 架构 → 主权重 MODEL_ARCH ＋ 投影类型）。
 * ⚠️ **同一个 HF 架构名会被注册多次**：文本侧（`TextModel`，带 `model_arch`）＋
 *    投影侧（`MmprojModel`，带 projector）⇒ ⇒ 必须**合并**⇒ ⇒ 上一版只取
 *    「第一条带 model_arch 的」⇒ ⇒ 多模态那 17 族整类被漏判成「认不得」。
 * ⚠️ 投影类型有**四种拼写**：`add_clip_projector_type(gguf.VisionProjectorType.X)`、
 *    `add_clip_vision_/audio_/gen_audio_projector_type(...)`、`self.xxx` 间接赋值、裸字符串。
 */
export function parseConverters(dir) {
  const byArch = new Map();
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.py'))) {
    const lines = readFileSync(join(dir, f), 'utf8').split(NL);
    const classes = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (!lines[i].startsWith('class ')) continue;
      const cls = lines[i].slice(6).split('(')[0].trim();
      let end = lines.length;
      for (let j = i + 1; j < lines.length; j += 1) {
        if (lines[j].startsWith('class ')) { end = j; break; }
      }
      classes.push({ cls, start: i, end });
    }
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].indexOf('@ModelBase.register(') < 0) continue;
      let block = lines[i];
      let j = i;
      while (block.indexOf(')') < 0 && j < lines.length - 1) { j += 1; block += ' ' + lines[j]; }
      const args = [];
      let at = block.indexOf('"');
      while (at >= 0) {
        const b = block.indexOf('"', at + 1);
        if (b < 0) break;
        args.push(block.slice(at + 1, b));
        at = block.indexOf('"', b + 1);
      }
      if (args.length === 0) continue;
      let owner = null;
      for (const c of classes) { if (c.start > i && (!owner || c.start < owner.start)) owner = c; }
      if (!owner) continue;
      const body = lines.slice(owner.start, owner.end);
      let modelArch = '';
      const assign = new Map();
      const projectors = [];
      for (const raw2 of body) {
        const t = raw2.trim();
        const mh = t.indexOf('model_arch = gguf.MODEL_ARCH.');
        if (mh >= 0 && !modelArch) modelArch = identFrom(t, mh + 'model_arch = gguf.MODEL_ARCH.'.length);
        const ah = t.indexOf(' = gguf.VisionProjectorType.');
        if (ah >= 0) {
          const name = t.slice(0, t.indexOf(' =')).trim().replace(/^self\./, '');
          assign.set(name, identFrom(t, ah + ' = gguf.VisionProjectorType.'.length));
        }
        const ph = t.indexOf('projector_type(');
        if (ph < 0) continue;
        const arg = t.slice(t.indexOf('(', ph) + 1).split(')')[0].trim();
        let val = '';
        if (arg.startsWith('gguf.VisionProjectorType.')) {
          val = identFrom(arg, 'gguf.VisionProjectorType.'.length);
        } else if (arg.startsWith('"')) {
          const q = arg.indexOf('"');
          const r = arg.indexOf('"', q + 1);
          val = r > 0 ? arg.slice(q + 1, r) : '';
        } else {
          val = assign.get(arg.replace(/^self\./, '')) || '';
        }
        if (val && projectors.indexOf(val) < 0) projectors.push(val);
      }
      for (const a of args) {
        if (!byArch.has(a)) byArch.set(a, { arch: a, modelArch: '', projectors: [], files: [] });
        const rec = byArch.get(a);
        if (!rec.modelArch && modelArch) rec.modelArch = modelArch;
        for (const p of projectors) if (rec.projectors.indexOf(p) < 0) rec.projectors.push(p);
        if (rec.files.indexOf(f) < 0) rec.files.push(f);
      }
    }
  }
  return byArch;
}
/**
 * llama.cpp 的 `MODEL_ARCH_NAMES`（constants.py）⇒ ⇒ **GGUF 架构串的真源**。
 * ⚠️ `general.architecture` 里写的就是这张表的**值**⇒ ⇒ 而 `MODEL_ARCH` 本身是
 *    `IntEnum`（`auto()`）⇒ ⇒ 枚举里**没有**字符串 ⇒ ⇒ 别去枚举里找串。
 * ⚠️ 也**别**拿 `llama-arch.cpp` 的 `LLM_ARCH_NAMES` 当真源：那是**运行时**的
 *    枚举字典，在这一版里 GPT-OSS 的枚举名已经改名（`LLM_ARCH_OPENAI_MOE`）⇒ ⇒
 *    按名字 join 会**落空**⇒ ⇒ 上一版正是在那儿 fallback 编了一个 `gpt_oss`
 *    （上游根本没有这个串）⇒ ⇒ **失败长得像成功**。
 */
export function parseModelArchNames(constantsPy) {
  const map = new Map();
  for (const raw of String(constantsPy).split(NL)) {
    const line = raw.trim();
    const h = line.indexOf('MODEL_ARCH.');
    if (h < 0 || line.indexOf(':') < 0) continue;
    const key = identFrom(line, h + 'MODEL_ARCH.'.length);
    if (!key) continue;
    const value = dqValue(line, h + 'MODEL_ARCH.'.length);
    if (!value) continue;
    if (!/[a-z]/.test(value)) continue;
    if (!map.has(key)) map.set(key, value);
  }
  return map;
}

/** llama.cpp 运行时的 `LLM_ARCH_NAMES`（枚举名 → 架构串）⇒ ⇒ **能跑**的架构集。 */
export function parseLlamaArchNames(cpp) {
  const map = new Map();
  for (const raw of String(cpp).split(NL)) {
    const line = raw.trim();
    if (line.indexOf('LLM_ARCH_') < 0) continue;
    if (line.indexOf('{') < 0) continue;
    const at = line.indexOf('LLM_ARCH_') + 'LLM_ARCH_'.length;
    const name = identFrom(line, at);
    if (!name) continue;
    const value = dqValue(line, at);
    if (!value) continue;
    if (!map.has(name)) map.set(name, value);
  }
  return map;
}

/**
 * llama.cpp 的 mtmd 投影类型 ⇒ ⇒ **能吃**的投影集。
 * ⚠️ **真源是 `tools/mtmd/mtmd-impl.h` 的 `enum projector_type`** ⇒ ⇒ 而**不是**
 *    `mtmd.cpp` 里的 `case PROJECTOR_TYPE_*` ⇒ ⇒ 那个 case 列表只是**子集**
 *    （mtmd.cpp 只派发一部分）⇒ ⇒ 只扫 case ⇒ ⇒ 会把 `GEMMA3NA` 误判成
 *    「上游声明了却吃不了」⇒ ⇒ **假阳性**。
 */
export function parseProjectorTypes(texts) {
  const list = Array.isArray(texts) ? texts : [texts];
  const out = new Set();
  for (const text of list) {
    for (const raw of String(text).split(NL)) {
      let at = raw.indexOf('PROJECTOR_TYPE_');
      while (at >= 0) {
        const name = identFrom(raw, at + 'PROJECTOR_TYPE_'.length);
        if (name) out.add(name);
        at = raw.indexOf('PROJECTOR_TYPE_', at + 1);
      }
    }
  }
  return out;
}

/**
 * 仓内 checkpoint 目录（neuron/docs/reference/models.md）。
 * ⚠️ **只收「`| model | engine | …`」那种目录表**⇒ ⇒ 免得把「为什么服务不了」
 *    「家族对照」「引擎↔环境变量」那些表也当成 checkpoint 收进来。
 * ⚠️ **GGUF 的判据是引擎**（llama.cpp 那条腿**只吃 GGUF**）⇒ ⇒ 不能靠 id 里
 *    有没有「GGUF」字样来判（`qwen3-asr-0.6b` 就是反例：id 里没有，权重却是
 *    GGUF ＋ 音频投影那一对）。
 */
export function parseRepoCatalog(md) {
  const rows = [];
  let section = '';
  let inCatalog = false;
  for (const raw of String(md).split(NL)) {
    const line = raw.trim();
    // ⚠️ 目录表在**三级标题**下（「### LLM」／「### ASR」…）⇒ ⇒ 只认 `## ` 会让
    //    每一行的「目录」都变成同一个二级标题 ⇒ ⇒ ⇒ 认**任意层级**的标题。
    if (line.startsWith('#')) {
      const at = line.indexOf(' ');
      section = at > 0 ? line.slice(at + 1).trim() : line.replace(/#/g, '').trim();
      inCatalog = false;
      continue;
    }
    if (!line.startsWith('|')) { inCatalog = false; continue; }
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length >= 2 && cells[0] === 'model' && cells[1] === 'engine') { inCatalog = true; continue; }
    if (line.startsWith('|---')) continue;
    if (!inCatalog) continue;
    if (cells.length < 2) continue;
    const id = cells[0].replace(/[*`]/g, '').trim();
    if (!id) continue;
    const engine = cells[1].split(/[ (]/)[0].toLowerCase();
    const notes = cells[3] || '';
    const gguf = engine === 'llamacpp'
      || id.toUpperCase().indexOf('GGUF') >= 0
      || notes.toUpperCase().indexOf('GGUF') >= 0;
    rows.push({ section, id, engine, gguf, llmLeg: engine === 'mistralrs' || engine === 'llamacpp' });
  }
  return rows;
}
/**
 * 形态归类（**按官方清单的节名精确匹配** ⇒ ⇒ 不用子串 ⇒ ⇒ 不用猜）。
 * ⚠️ 子串匹配会把「Format and quantization notes」也算成文本 ⇒ ⇒ 故改精确。
 */
export function modalityOf(section) {
  if (section === 'Multimodal models') return 'multimodal';
  if (section === 'Image generation') return 'image';
  if (section === 'Speech') return 'speech';
  if (section === 'Embedding') return 'embedding';
  return 'text';
}
/**
 * 【人工表 ❶】mistral.rs 官方清单的架构 → **官方 GGUF 兼容表**给出的 GGUF 架构串。
 *
 * ⚠️ **为什么这张表只能是人工的**：上游那两张表**措辞不同源**——
 *    清单写「Llama 2, Llama 3.x」，兼容表写「Llama, Mistral, Mixtral」；
 *    清单写「GLM-4.7-Flash」，兼容表写「GLM-4 MoE Lite」；
 *    清单写「Granite 4.0」，兼容表写「Granite hybrid」⇒ ⇒ 自动 join 必然错配
 *    ⇒ ⇒ 人工逐族对账是**唯一诚实的做法**。
 * ⚠️ **但值不许编**：闸会逐条查这些串**在上游兼容表的 arch 列里还在**
 *    （M6）⇒ ⇒ 上游删了／改名 ⇒ ⇒ 闸红。
 * ⚠️ 空串＝**上游官方兼容表里没有这一族的 GGUF**（不是「没查到」）。
 *    而 embedding／speech／image 那三种形态另有明说：上游写「GGUF is not a
 *    loading format for embedding, speech, diffusion, or image-generation
 *    pipelines」⇒ ⇒ 那五条的空串是**上游明说**，不是缺失。
 *
 * 键＝「形态/架构名」⇒ ⇒ `Qwen3ForCausalLM` 同时是文本架构与 embedding 架构
 *    ⇒ ⇒ 只按架构名做键会**互相覆盖**⇒ ⇒ 故带形态前缀。
 */
export const MISTRAL_GGUF_BY_ARCH = {
  'text/MistralForCausalLM': 'llama',
  'text/GemmaForCausalLM': 'gemma',
  'text/MixtralForCausalLM': 'llama',
  'text/LlamaForCausalLM': 'llama',
  'text/PhiForCausalLM': 'phi2',
  'text/Phi3ForCausalLM': 'phi3',
  'text/Qwen2ForCausalLM': 'qwen2',
  'text/Gemma2ForCausalLM': 'gemma2',
  'text/Starcoder2ForCausalLM': 'starcoder2',
  'text/PhiMoEForCausalLM': 'phimoe',
  'text/DeepseekV2ForCausalLM': 'deepseek2',
  'text/DeepseekV3ForCausalLM': 'deepseek2',
  'text/Qwen3ForCausalLM': 'qwen3',
  'text/Glm4ForCausalLM': 'glm4',
  'text/Glm4MoeLiteForCausalLM': 'deepseek2',
  'text/Glm4MoeForCausalLM': 'glm4moe',
  'text/Qwen3MoeForCausalLM': 'qwen3moe',
  'text/SmolLM3ForCausalLM': 'smollm3',
  'text/GraniteMoeHybridForCausalLM': 'granitehybrid',
  'text/GptOssForCausalLM': 'gpt-oss',
  'text/HunYuanDenseV1ForCausalLM': 'hunyuan-dense',
  'text/HunYuanMoEV1ForCausalLM': 'hunyuan-moe',
  'text/Qwen3NextForCausalLM': 'qwen3next',
  'text/Qwen3_5ForCausalLM': 'qwen35',
  'text/Lfm2ForCausalLM': 'lfm2',
  'text/Lfm2MoeForCausalLM': 'lfm2moe',
  'multimodal/Phi3VForCausalLM': '',
  'multimodal/Idefics2ForConditionalGeneration': '',
  'multimodal/LlavaNextForConditionalGeneration': '',
  'multimodal/LlavaForConditionalGeneration': '',
  'multimodal/Lfm2VlForConditionalGeneration': 'lfm2',
  'multimodal/MllamaForConditionalGeneration': '',
  'multimodal/Qwen2VLForConditionalGeneration': 'qwen2vl',
  'multimodal/Idefics3ForConditionalGeneration': 'llama',
  'multimodal/MiniCPMO': '',
  'multimodal/Phi4MMForCausalLM': '',
  'multimodal/Qwen2_5_VLForConditionalGeneration': 'qwen2vl',
  'multimodal/Gemma3ForConditionalGeneration': 'gemma3',
  'multimodal/Mistral3ForConditionalGeneration': 'mistral3',
  'multimodal/Llama4ForConditionalGeneration': 'llama4',
  'multimodal/Gemma3nForConditionalGeneration': 'gemma3n',
  'multimodal/Qwen3VLForConditionalGeneration': 'qwen3vl',
  'multimodal/Qwen3VLMoeForConditionalGeneration': 'qwen3vlmoe',
  'multimodal/Qwen3_5ForConditionalGeneration': 'qwen35',
  'multimodal/Qwen3_5MoeForConditionalGeneration': 'qwen35moe',
  'multimodal/Qwen4ExpForConditionalGeneration': '',
  'multimodal/VoxtralRealtimeForConditionalGeneration': '',
  'multimodal/Gemma4ForConditionalGeneration': 'gemma4',
  'multimodal/MuseGlimmerForConditionalGeneration': 'muse-glimmer',
  'multimodal/DiffusionGemmaForBlockDiffusion': '',
  'image/Flux': '',
  'image/FluxOffloaded': '',
  'speech/Dia': '',
  'embedding/Gemma3TextModel': '',
  'embedding/Qwen3ForCausalLM': '',
};

/**
 * 【人工表 ❷】mistral.rs 的架构名 → **llama.cpp 注册表里的同族架构名**（命名不同）。
 * ⚠️ 只在**同一族**、只是 `config.json` 的 `architectures` 字段名不同时才需要。
 * ⚠️ 闸会查这个别名**在上游注册表里真的存在**（M8）⇒ ⇒ 别名不许编。
 */
export const LC_ALIAS_BY_ARCH = {
  'Phi4MMForCausalLM': 'Phi4ForCausalLMV',
};

/**
 * 【人工表 ❸】上游 **legacy 手术脚本**族（按**族**走，不按 HF 架构名注册）。
 * ⚠️ 这些路径**不在**统一转换注册表里 ⇒ ⇒ 「注册表里没有」≠「上游做不了」⇒ ⇒
 *    得单独记这一份 ⇒ ⇒ 闸会查这些脚本**在上游还在**（M10）。
 * ⚠️ 脚本覆盖到哪一版，由脚本自己的 `--help` 文本为准 ⇒ ⇒ 别替上游扩写。
 */
export const LC_SURGERY_BY_ARCH = {
  'LlavaNextForConditionalGeneration': ['llava_surgery.py', 'llava_surgery_v2.py'],
  'MiniCPMO': ['minicpmv-surgery.py', 'minicpmv-convert-image-encoder-to-gguf.py'],
};
/** 两侧对账结论（**唯一出处**⇒ ⇒ 别处不许再写一份判定）。 */
export function verdictOf(modality, msGguf, lcGguf) {
  if (modality === 'embedding' || modality === 'speech' || modality === 'image') return 'not-a-gguf-pipeline';
  if (msGguf && lcGguf) return msGguf === lcGguf ? 'same' : 'diff';
  if (msGguf) return 'ms-only';
  if (lcGguf) return 'lc-only';
  return 'neither';
}

/** 把七份源拼成矩阵。 */
export function buildMatrix(src) {
  const rows = [];
  const missingManual = [];
  for (const m of src.mistralRsModels) {
    const modality = modalityOf(m.section);
    const key = modality + '/' + m.arch;
    if (!(key in MISTRAL_GGUF_BY_ARCH)) missingManual.push(key);
    const msGguf = key in MISTRAL_GGUF_BY_ARCH ? MISTRAL_GGUF_BY_ARCH[key] : '';
    const alias = LC_ALIAS_BY_ARCH[m.arch] || '';
    const lcArch = alias || m.arch;
    const rec = src.converters.get(lcArch);
    const modelArch = rec ? rec.modelArch : '';
    const lcGguf = modelArch ? (src.modelArchNames.get(modelArch) || '') : '';
    rows.push({
      arch: m.arch,
      family: m.family,
      modality,
      example: m.example,
      mistralRsGgufArch: msGguf,
      llamaCppArch: lcArch,
      llamaCppAlias: alias,
      llamaCppConverter: Boolean(rec),
      llamaCppModelArch: modelArch,
      llamaCppGgufArch: lcGguf,
      llamaCppProjector: rec ? rec.projectors.join('/') : '',
      llamaCppSurgery: (LC_SURGERY_BY_ARCH[m.arch] || []).join('+'),
      verdict: verdictOf(modality, msGguf, lcGguf),
    });
  }
  const text = rows.filter((r) => r.modality === 'text');
  const mm = rows.filter((r) => r.modality === 'multimodal');
  const count = (v) => rows.filter((r) => r.verdict === v).length;
  return {
    rows,
    missingManual,
    summary: {
      mistralRsTotal: rows.length,
      mistralRsText: text.length,
      mistralRsMultimodal: mm.length,
      mistralRsImage: rows.filter((r) => r.modality === 'image').length,
      mistralRsSpeech: rows.filter((r) => r.modality === 'speech').length,
      mistralRsEmbedding: rows.filter((r) => r.modality === 'embedding').length,
      mistralRsGgufSupported: rows.filter((r) => r.mistralRsGgufArch).length,
      llamaCppRecognized: rows.filter((r) => r.llamaCppConverter).length,
      llamaCppTextCovered: text.filter((r) => r.llamaCppConverter).length,
      llamaCppTextMissing: text.filter((r) => !r.llamaCppConverter).map((r) => r.arch),
      llamaCppMultimodalCovered: mm.filter((r) => r.llamaCppConverter).length,
      llamaCppMultimodalMissing: mm.filter((r) => !r.llamaCppConverter).map((r) => r.arch),
      verdictSame: count('same'),
      verdictDiff: count('diff'),
      verdictMsOnly: count('ms-only'),
      verdictLcOnly: count('lc-only'),
      verdictNeither: count('neither'),
      verdictNotGgufPipeline: count('not-a-gguf-pipeline'),
      llamaCppRuntimeArchCount: src.llamaArchNames.size,
      llamaCppModelArchCount: src.modelArchNames.size,
      llamaCppConverterCount: src.converters.size,
      llamaCppProjectorCount: src.projectors.size,
    },
  };
}
/** 人读的那张矩阵（markdown）—— 第一段：口径与统计。 */
export function markdownHead(matrix, ctx) {
  const L = [];
  const s = matrix.summary;
  const T = TICK;
  L.push('# 模型引擎支持矩阵 —— mistralrs × llama.cpp');
  L.push('');
  L.push('> 这一份是**生成的** —— 别手改 ⇒ ⇒ 上游变了 ⇒ ⇒ 重跑 `node scripts/gen-model-engine-matrix.mjs`；漂了由 `check-model-engine-matrix.mjs` 判红。');
  L.push('');
  L.push('## 读之前先知道三件事');
  L.push('');
  L.push('1. **这不是「全网 GGUF 可用性普查」** —— 本机外网不通 ⇒ ⇒ 某个具体 checkpoint 在 Hugging Face 上有没有现成 GGUF **无法在线核实** ⇒ ⇒ 这一份给的是**架构级**的「能不能转出来／官方收不收」。');
  L.push('2. **「架构级」不等于「checkpoint 级」** —— 一个架构能被转换 ⇒ ⇒ **有路径**能转出 GGUF ⇒ ⇒ 不等于**已经有人转好了**。');
  L.push('3. **checkpoint 级只登记仓内已有的** —— 见下面「三、仓内 checkpoint 目录」⇒ ⇒ 那一节才是真 checkpoint。');
  L.push('');
  L.push('## 数据来源（**七份本地源，全部离线可读**）');
  L.push('');
  L.push('| 源 | 位置 |');
  L.push('|---|---|');
  L.push('| mistral.rs 官方清单 | ' + ctx.mistralCommit.slice(0, 12) + '… → docs/src/content/docs/reference/supported-models.md |');
  L.push('| mistral.rs GGUF 兼容表 | 同上 → docs/src/content/docs/reference/gguf-support.md |');
  L.push('| llama.cpp 转换注册表 | ' + ctx.llamaCommit.slice(0, 12) + '… → conversion/*.py |');
  L.push('| llama.cpp GGUF 架构串真源 | 同上 → gguf-py/gguf/constants.py 的 MODEL_ARCH_NAMES |');
  L.push('| llama.cpp 运行时架构表 | 同上 → src/llama-arch.cpp 的 LLM_ARCH_NAMES |');
  L.push('| llama.cpp 多模态投影面 | 同上 → tools/mtmd/mtmd-impl.h 的 PROJECTOR_TYPE 枚举 |');
  L.push('| 仓内 checkpoint 目录 | neuron/docs/reference/models.md 的表 |');
  L.push('');
  L.push('## 一、统计');
  L.push('');
  L.push('| 口径 | 读数 |');
  L.push('|---|---|');
  L.push('| mistral.rs 架构总数 | ' + s.mistralRsTotal + '（文本 ' + s.mistralRsText + ' ＋ 多模态 ' + s.mistralRsMultimodal + ' ＋ 图 ' + s.mistralRsImage + ' ＋ 语音 ' + s.mistralRsSpeech + ' ＋ 嵌入 ' + s.mistralRsEmbedding + '） |');
  L.push('| 官方 GGUF 兼容表覆盖的架构 | ' + s.mistralRsGgufSupported + ' / ' + s.mistralRsTotal + ' |');
  L.push('| llama.cpp 转换注册表认得的架构 | ' + s.llamaCppRecognized + ' / ' + s.mistralRsTotal + '（文本 ' + s.llamaCppTextCovered + '/' + s.mistralRsText + ' ＋ 多模态 ' + s.llamaCppMultimodalCovered + '/' + s.mistralRsMultimodal + '） |');
  L.push('| **两侧 GGUF 架构串一致** | **' + s.verdictSame + '** |');
  L.push('| 两侧都有但**串不同** | **' + s.verdictDiff + '** |');
  L.push('| 只有 mistral.rs 官方收 | ' + s.verdictMsOnly + ' |');
  L.push('| 只有 llama.cpp 收 | ' + s.verdictLcOnly + ' |');
  L.push('| 两侧都没有 GGUF 路径 | ' + s.verdictNeither + ' |');
  L.push('| 那三种非 GGUF 管线（嵌入／语音／图） | ' + s.verdictNotGgufPipeline + ' |');
  L.push('| llama.cpp 运行时架构数（LLM_ARCH_NAMES） | ' + s.llamaCppRuntimeArchCount + ' |');
  L.push('| llama.cpp GGUF 架构串数（MODEL_ARCH_NAMES） | ' + s.llamaCppModelArchCount + ' |');
  L.push('| llama.cpp 转换注册表里的 HF 架构 | ' + s.llamaCppConverterCount + ' |');
  L.push('| llama.cpp 多模态投影类型 | ' + s.llamaCppProjectorCount + ' |');
  L.push('');
  return L;
}
/** 人读的那张矩阵（markdown）—— 第二段：逐架构对照 ＋ 仓内 checkpoint 目录。 */
export function markdownBody(matrix, ctx) {
  const L = [];
  const T = TICK;
  L.push('## 二、逐架构对照');
  L.push('');
  L.push('| mistral.rs 架构 | 家族 | 形态 | 官方 GGUF | llama.cpp 认得 | llama.cpp GGUF | 投影 | 手术脚本 | 对账 |');
  L.push('|---|---|---|---|---|---|---|---|---|');
  for (const r of matrix.rows) {
    L.push('| ' + T + r.arch + T + ' | ' + r.family + ' | ' + r.modality + ' | ' +
      (r.mistralRsGgufArch ? T + r.mistralRsGgufArch + T : '—') + ' | ' +
      (r.llamaCppConverter ? (r.llamaCppAlias ? T + r.llamaCppArch + T + '（别名）' : 'OK') : '**缺**') + ' | ' +
      (r.llamaCppGgufArch ? T + r.llamaCppGgufArch + T : '—') + ' | ' +
      (r.llamaCppProjector ? T + r.llamaCppProjector + T : '—') + ' | ' +
      (r.llamaCppSurgery ? r.llamaCppSurgery : '—') + ' | ' +
      '**' + r.verdict + '** |');
  }
  L.push('');
  L.push('## 三、仓内 checkpoint 目录（**按 id 登记**，不是按架构）');
  L.push('');
  L.push('| 模型 id | 引擎 | GGUF | 目录 |');
  L.push('|---|---|---|---|');
  for (const c of ctx.repoCatalog) {
    L.push('| ' + T + c.id + T + ' | ' + c.engine + ' | ' + (c.gguf ? 'OK' : '—') + ' | ' + c.section + ' |');
  }
  L.push('');
  L.push('## 四、checkpoint 级 GGUF 可用性（**默认源＝ModelScope 面**）');
  L.push('');
  if (!ctx.ggufAvailability) {
    L.push('> **未测** ⇒ ⇒ 跑 `node scripts/probe-model-scope-gguf-availability.mjs` 取读数 ⇒ ⇒ 这一格不许编。');
    L.push('');
  } else {
    const av = ctx.ggufAvailability;
    const counts = {};
    for (const c of av.conclusions) counts[c.verdict] = (counts[c.verdict] || 0) + 1;
    L.push('> 读数来自 `scripts/probe-model-scope-gguf-availability.mjs`（抓取日期 ' + av.fetchedAt + '｜端点 ' + av.source + '）');
    L.push('> ⚠️ 口径＝**一键拉**：仓里登记的源在**默认源（ModelScope）**上在不在 ⇒ ⇒ 「拉不到」＝**这台环境**拉不到（hf.co 被墙）⇒ ⇒ **不是**「上游没有这个仓」');
    L.push('');
    L.push('| 结论 | 条数 |');
    L.push('|---|---|');
    for (const k of Object.keys(counts).sort()) L.push('| `' + k + '` | ' + counts[k] + ' |');
    L.push('');
    L.push('');
    // ⚠️ **产品面那条红**（**不许把「拉不到」只藏在表里**）—— 仓里登记为 GGUF 的
    //   checkpoint 在默认源上能不能一键拉 ⇒ ⇒ 这一格才是**产品面**的读数。
    const byId = new Map(av.conclusions.map((c) => [c.id, c]));
    const blocked = [];
    const runtimeOnly = [];
    for (const c of (ctx.repoCatalog || [])) {
      if (!c.gguf) continue;
      const v = byId.get(c.id);
      if (!v) continue;
      if (v.verdict === 'runtime-only') { runtimeOnly.push(c.id); continue; }
      if (v.verdict === 'pullable-with-gguf') continue;
      blocked.push(T + c.id + T + '（' + v.verdict + '）');
    }
    if (blocked.length > 0) {
      L.push('> ⚠️ **产品面：仓里登记为 GGUF、但默认源上「一键拉不到」的 checkpoint** ⇒ ⇒ ' + blocked.join('、') + ' ⇒ ⇒ 这是**环境面**的欠账（补魔搭镜像／改 `default_repo`）⇒ ⇒ **不是**「上游没有这个仓」⇒ ⇒ 也不许读成「产品不支持 GGUF」。');
      L.push('');
    }
    if (runtimeOnly.length > 0) {
      L.push('> ℹ️ **仓里有意不走一键拉**（`runtime_only_reason`）：' + runtimeOnly.map((x) => T + x + T).join('、') + ' ⇒ ⇒ **「拉不到」不是缺陷**（上游多套量化与分片，neuron 不替用户挑）⇒ ⇒ 不计入上面那条红。');
      L.push('');
    }
    const withGguf = (av.repos || []).filter((r) => r.exists && r.ggufFiles && r.ggufFiles.length > 0);
    if (withGguf.length > 0) {
      L.push('> ℹ️ **默认源上带 `.gguf` 的源仓**（**文件级事实**）：' + withGguf.map((r) => T + r.repo + T + '（' + r.ggufFiles.length + ' 个文件／' + (Number(r.totalGgufBytes || 0) / 1073741824).toFixed(2) + ' GiB）').join('、') + ' ⇒ ⇒ 「有没有现成 GGUF」是**文件级事实**⇒ ⇒ 仓名里带不带 `-GGUF` **不作数**。');
      L.push('');
    }
    L.push('| checkpoint | 引擎 | 结论 | GGUF 源仓 | 说明 |');
    L.push('|---|---|---|---|---|');
    for (const c of av.conclusions) {
      L.push('| ' + T + c.id + T + ' | ' + (c.engineImpl || '—') + ' | ' + '**' + c.verdict + '** | '
        + ((c.ggufRepos && c.ggufRepos.length) ? c.ggufRepos.map((x) => T + x + T).join('、') : '—') + ' | ' + c.detail + ' |');
    }
    L.push('');
  }
  L.push('## 五、对账口径');
  L.push('');
  L.push('| 结论 | 含义 |');
  L.push('|---|---|');
  L.push('| `same` | 两侧的 GGUF 架构串**逐字相同** ⇒ ⇒ 同一个 GGUF 文件两边都认 |');
  L.push('| `diff` | 两侧都有 GGUF 路径但**串不同** ⇒ ⇒ 同一个文件**不能**两边通用 |');
  L.push('| `ms-only` | mistral.rs 官方兼容表收这一族，llama.cpp 转换注册表认不得 |');
  L.push('| `lc-only` | llama.cpp 认得这一族，mistral.rs 官方兼容表没有它 |');
  L.push('| `neither` | 两侧都没有转换路径（若该族有 legacy 手术脚本，会在「手术脚本」列标出） |');
  L.push('| `not-a-gguf-pipeline` | 上游明说：GGUF 不是该形态（嵌入／语音／图）的加载格式 |');
  L.push('');
  return L;
}
/** 人读的那张矩阵（markdown）—— 拼起来。 */
export function renderMarkdown(matrix, ctx) {
  return markdownHead(matrix, ctx).concat(markdownBody(matrix, ctx)).join(NL) + NL;
}

/** JSON fixture（机器可读 ⇒ ⇒ 闸比它）。 */
export function renderJson(matrix, ctx) {
  return JSON.stringify({
    generatedBy: 'scripts/gen-model-engine-matrix.mjs',
    sources: { mistralRsCommit: ctx.mistralCommit, llamaCppRsCommit: ctx.llamaCommit },
    sections: MODEL_SECTIONS,
    summary: matrix.summary,
    architectures: matrix.rows,
    mistralRsGgufFamilies: ctx.mistralRsGgufFamilies,
    llamaCppProjectorTypes: ctx.projectorTypes,
    repoCatalog: ctx.repoCatalog,
    checkpointAvailability: ctx.ggufAvailability ? {
      source: ctx.ggufAvailability.source,
      fetchedAt: ctx.ggufAvailability.fetchedAt,
      conclusions: ctx.ggufAvailability.conclusions,
    } : null,
  }, null, 2) + NL;
}

/** 把七份源读进来（读不到 ⇒ ⇒ 抛 ⇒ ⇒ 退出码 2）。 */
export function readAll(repoRoot) {
  const loc = locateSources(repoRoot);
  const mistralDocs = join(loc.mistralDir, 'docs', 'src', 'content', 'docs', 'reference');
  const need = {
    models: join(mistralDocs, 'supported-models.md'),
    gguf: join(mistralDocs, 'gguf-support.md'),
    archCpp: join(loc.llamaCpp, 'src', 'llama-arch.cpp'),
    mtmd: join(loc.llamaCpp, 'tools', 'mtmd', 'mtmd.cpp'),
    mtmdImpl: join(loc.llamaCpp, 'tools', 'mtmd', 'mtmd-impl.h'),
    constants: join(loc.llamaCpp, 'gguf-py', 'gguf', 'constants.py'),
    catalog: join(loc.neuronRoot, 'docs', 'reference', 'models.md'),
  };
  for (const key of Object.keys(need)) {
    if (!existsSync(need[key])) throw new Error('读不到源：' + need[key]);
  }
  const convDir = join(loc.llamaCpp, 'conversion');
  if (!existsSync(convDir)) throw new Error('读不到 llama.cpp 的 conversion 目录');
  const ggufTables = parseMistralRsGgufTables(readFileSync(need.gguf, 'utf8'));
  const projectors = parseProjectorTypes([readFileSync(need.mtmdImpl, 'utf8'), readFileSync(need.mtmd, 'utf8')]);
  const matrix = buildMatrix({
    mistralRsModels: parseMistralRsModels(readFileSync(need.models, 'utf8')),
    converters: parseConverters(convDir),
    modelArchNames: parseModelArchNames(readFileSync(need.constants, 'utf8')),
    llamaArchNames: parseLlamaArchNames(readFileSync(need.archCpp, 'utf8')),
    projectors,
  });
  if (matrix.rows.length === 0) throw new Error('官方清单读出来 0 条架构 ⇒ ⇒ 节名可能改了 ⇒ ⇒ 判不了');
  if (matrix.summary.mistralRsText === 0) throw new Error('文本架构 0 条 ⇒ ⇒ 白名单可能失效 ⇒ ⇒ 判不了');
  if (matrix.missingManual.length > 0) throw new Error('人工表漏了这些架构 ⇒ ⇒ 判不了：' + matrix.missingManual.join('、'));
  // ⚠️ **checkpoint 级 GGUF 可用性**（事实层）⇒ ⇒ 由**探针**落盘（联网那一层）
  //   ⇒ ⇒ 生成器**只读它**（离线可读）⇒ ⇒ 「事实」与「展示」分两层 ⇒ ⇒
  //   ⇒ 探针没跑过 ⇒ ⇒ 那一段标「未测」⇒ ⇒ **不许编**。
  const probePath = join(repoRoot, 'fixtures', 'model-scope-gguf-availability.json');
  let ggufAvailability = null;
  if (existsSync(probePath)) {
    try { ggufAvailability = JSON.parse(readFileSync(probePath, 'utf8')); } catch (e) { ggufAvailability = null; }
  }
  const ctx = {
    mistralCommit: loc.mistralCommit,
    llamaCommit: loc.llamaCommit,
    mistralRsGgufFamilies: [...ggufTables.families.entries()].map((e) => ({ family: e[0], section: e[1].section, ggufArch: e[1].ggufArch })),
    projectorTypes: [...projectors].sort(),
    repoCatalog: parseRepoCatalog(readFileSync(need.catalog, 'utf8')),
    ggufAvailability,
  };
  return { matrix, ctx };
}
function main() {
  const argv = process.argv.slice(2);
  let built;
  try {
    built = readAll(REPO_ROOT);
  } catch (e) {
    console.error('判不了：' + e.message);
    process.exit(2);
  }
  const json = renderJson(built.matrix, built.ctx);
  const md = renderMarkdown(built.matrix, built.ctx);
  if (argv.indexOf('--print') >= 0) {
    process.stdout.write(json);
    process.exit(0);
  }
  const fixture = join(REPO_ROOT, 'fixtures', 'model-engine-matrix.json');
  const doc = join(REPO_ROOT, 'docs', 'superpowers', 'architecture', 'model-engine-matrix.md');
  mkdirSync(join(REPO_ROOT, 'fixtures'), { recursive: true });
  mkdirSync(join(REPO_ROOT, 'docs', 'superpowers', 'architecture'), { recursive: true });
  writeFileSync(fixture, json, 'utf8');
  writeFileSync(doc, md, 'utf8');
  const s = built.matrix.summary;
  console.log('重出完成：');
  console.log('  · fixture：' + fixture);
  console.log('  · 文档  ：' + doc);
  console.log('  · mistral.rs 架构 ' + s.mistralRsTotal + '｜文本 ' + s.mistralRsText + '｜多模态 ' + s.mistralRsMultimodal);
  console.log('  · 官方 GGUF 覆盖 ' + s.mistralRsGgufSupported + '｜llama.cpp 认得 ' + s.llamaCppRecognized);
  console.log('  · 对账：same ' + s.verdictSame + '｜diff ' + s.verdictDiff + '｜ms-only ' + s.verdictMsOnly +
    '｜lc-only ' + s.verdictLcOnly + '｜neither ' + s.verdictNeither + '｜非 GGUF 管线 ' + s.verdictNotGgufPipeline);
  process.exit(0);
}

/** 只有**直接被当脚本跑**时才 main ⇒ ⇒ 闸可以 import 本模块拿算法（单一真源）。 */
const invokedDirectly = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
