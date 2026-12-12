#!/usr/bin/env node
/**
 * 叶区模型槽位闸 —— 「**每个叶区需要使用的模型都是不同的**」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 用户原话（2026-11-19）：
 *   「翻译模型 时序模型 视觉识别模型都是非必选模型不选的时候默认有llm完成处理」
 *   「每个叶区需要使用的模型都是不同的」
 *   「前额叶只需要一个llm 顶叶支持llm 和 时序模型
 *     颞叶需要 asr tts llm 翻译模型 枕叶需要vlm 纯视觉识别模型比如yolo」
 *
 * ⚠️ 为什么这道闸存在（三条，每一条都对应一个**真的会发生**的失败）：
 *   ❶ **「每个叶区要哪几档」以前没有落点** ⇒ ⇒ 客户端只能按**全局**的
 *     `engine_resolved`（asr / tts / image_gen）给**每一个**叶区都画一遍
 *     ⇒ ⇒ **前额叶底下也冒出「语音识别 / 语音合成」两行**
 *     ⇒ ⇒ 「默认模型选择页面很混乱」的**技术根因**。
 *   ❷ **「非必选」的含义会漂** ⇒ ⇒ 「空着由对话模型顶上」这句话若只写在
 *     注释里 ⇒ ⇒ 客户端与叶区各按各的理解做 ⇒ ⇒ 界面说「由 LLM 顶上」
 *     而叶区根本不会顶 ＝ **失败长得像成功**。
 *   ❸ **两份说法** ⇒ ⇒ 端脑的 manifest 面与槽位表若各写一份 ⇒ ⇒ 漂。
 *
 * ## 二十二条
 *
 *   F1 词表面：端脑的**能力词表**里必须有「翻译」这一档（翻译模型要有词
 *      才能被点名）—— 且它在 `ALL` 里。
 *   F2 契约面：「翻译 / 时序 / 纯视觉」是**非必选 ＋ 空了由对话模型顶上**的
 *      那三档 ⇒ ⇒ 端脑里必须是**一张可判的常量表**（三档逐字都在）。
 *   F3 槽位面：端脑的**槽位表**必须覆盖**四个**叶区（前额叶 / 顶叶 /
 *      颞叶 / 枕叶）—— 枕叶即使端脑没有内嵌实现也必须在表里。
 *   F4 单一真源（端脑内嵌叶区）：端脑三个内嵌叶区的
 *      `LobeManifest.capabilities` 必须**由槽位表生成** ⇒ ⇒ 不许手写第二份。
 *   F5 下发面：**大脑面**必须真的下发那张表（一条只读端点 ＋ 处理器）——
 *      端脑面那条已下线（2026-12-10「槽位表迁移到大脑中」）。
 *   F6 守卫面：端脑那条**真 HTTP** 判据不许被删（删了 ⇒ 判红，不是「判不了」），
 *      **且那条 404 判据**（端脑面那条不许回来）也必须在。
 *   F7 客户端面：移动端必须**直读大脑面那张表**（不许自己造一份名单，
 *      也不许再读端脑面那条已下线的路由）。
 *   F8 合并面：移动端**只有一处**模型编辑面 —— 能力 tab 首卡不再持叶区段；
 *      且旧的「按全局能力档给每个叶区铺一遍」那种形状不许回来。
 *   F9 枕叶面：纯视觉识别模型是**可空槽位**，**空 ⇒ 由 VLM 顶上**。
 *   F10 顶叶面：时序模型是**可空槽位**，**空 ⇒ 由对话模型顶上**。
 *   F11 读者清单面：端脑必须说清**哪几档的逐叶区覆盖有人读**
 *      （`per_lobe_capable` 六档：asr / tts / image_gen / forecast /
 *      vision / translation，**不含 llm**）⇒ ⇒ 客户端据此决定给不给下拉。
 *   F12 已注册面：端脑「某一档此刻已注册哪些引擎 id」那一格必须**接上
 *      neuron 的 vision_registry / chronos2_registry** ⇒ ⇒ 否则那两档
 *      的下拉是空的（拿目录面那套 id 去填 = 存得进去、用不了）。
 *   F13 槽位模块面：三叶区各有一份**同形**的槽位解析器（路由面 / TTL 30
 *      秒 / 缓存上限 16 格 / 两级 env 名 / admin 头 / 本叶区那一格）。
 *   F14 优先级面：**env ＞ 端脑 ＞ 未选**（按语义切段量 ⇒ env 必须先判）。
 *   F15 如实记账面：读端脑失败**不是「没配」** ⇒ ⇒ 来源与读面四态都要在
 *      载荷里说得出（`server_error` 那一格不许没）。
 *   F16 载荷面：三叶区的载荷里都带 `model_slot` 那一格。
 *   F17 客户端面：移动端按端脑那份清单给下拉，且**候选取对 id 命名空间**
 *      （vision / forecast 取已注册面；translation 显式映射到对话模型那批）。
 *   F18 方向面：**「vlm 可以向下兼容成 llm，但 llm 不能兼容成 vlm」**（用户
 *      原话，2026-11-20）—— 纯视觉那一档的回落目标**必须**是「能看图的
 *      那一类」（`vlm`），**不许**是纯文本对话模型（`llm`）⇒ ⇒ 端脑
 *      槽位表 ＋ 形态词表 ＋ 移动端那一句用户语言三处都要对得上。
 *   F19 大脑面守卫面：大脑面那条**真 HTTP** 判据不许被删（真 socket 真门罩）。
 *   F20 门型面：大脑面那条新路由必须在门型表里开口（GET 读门）⇒ ⇒
 *      「新增路由默认关着」那条纪律对它成立。
 *   F21 同源面：大脑面那份内容必须**用端脑 crate 那一份**（不许抄第二份）——
 *      抄一份＝两份内容＝漂＝**假迁移**。
 *   F22 装配面：那条路由必须**merge 进被门罩罩住的那张面**（不许在门罩之外）。
 *
 * ## 用法
 *
 *   node scripts/check-lobe-model-slots.mjs              # 判
 *   node scripts/check-lobe-model-slots.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（兄弟仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);
const MOBILE_ROOT = join(REPO_ROOT, 'shadow-mobile');

/**
 * 三叶区 × 那一档 —— 端脑 routing 面里的键（叶区名, 能力词）。
 */
const LOBE_SLOTS = [
  ['temporal', 'translation'],
  ['parietal', 'forecast'],
  ['occipital', 'vision'],
];

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 22;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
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

/**
 * **字符串版的存在性检查**（`anyHas` 只吃数组 ⇒ ⇒ 源码本体是字符串时用这个）。
 *
 * ⚠️ 为什么需要它：`anyHas(files, needle)` 量的是「**这些文件里**有没有」，
 * 而本闸有些判据要量的是「**一段切出来的源码**里有没有」⇒ ⇒ 同一个
 * 词元在两种载体上不能共用一个函数（第一版 F18 直接拿 `telSlots`（字符串）
 * 去调 `anyHas` ⇒ ⇒ `files.some is not a function` 当场炸）。
 */
function hasIn(src, needle) {
  return hits(src, needle) > 0;
}

/** 一条判据 = 一组必须都在的词元。 */
function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/**
 * 只剥**行注释**（不碰块注释）⇒ ⇒ **Dart 专用**。
 *
 * ⚠️⚠️ **为什么 Dart 不能按 Rust 那套剥**（2026-11-19 真撞，本闸的第一版
 * 就是这么钝的）：移动端有个文档注释里**写着「斜杠 + 星号」这个字面量**
 * ⇒ ⇒ 块注释的正则从那儿一路找到**下一个块注释结束符** ⇒ ⇒ 跨**文件**
 * 吞掉了 **1,028,750 个字符**（⇒ ⇒ 客户端代码里那条端点 URL 被一起吃掉
 * ⇒ ⇒ 闸报「移动端没有直读端脑那张表」而其实**有**）。
 * ⇒ ⇒ **通形：剥注释的正则会被「注释里提到注释符本身」骗过去**
 * ⇒ ⇒ 两道修法：① **逐文件剥**（不许跨文件）② **Dart 只剥行注释**
 * （Dart 的块注释在业务代码里几乎不用 ⇒ ⇒ 不剥它更安全）。
 *
 * ⚠️⚠️ **顺带一记**：写这段说明时，我自己在注释里写了那个**块注释结束符**
 * ⇒ ⇒ **当场把本文件截断**（SyntaxError）⇒ ⇒ 与被它咬的那次**同族**
 * ⇒ ⇒ **注释里提到注释符 ⇒ 连注释自己都写不下去**。
 */
export function stripLineComments(src) {
  return src
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** 任一文件里出现过这个词元？ */
function anyHas(files, needle) {
  return files.some((f) => hits(f, needle) > 0);
}

/** 每个文件里都没有这个词元？ */
function allLack(files, needle) {
  return files.every((f) => hits(f, needle) === 0);
}

/**
 * 在一批文件里挑出**含某个记号的那一份**（文件改名不判红）。
 *
 * ⚠️ 为什么需要它：三叶区各有一份**同形**的槽位模块 ⇒ ⇒ 判据要能**按
 * 内容**认出它，而不是钉死文件名 ⇒ ⇒ 改名不判红，而「那一份不见了」判红。
 */
function pickFile(files, marker) {
  for (const f of files) {
    if (hits(f, marker) > 0) return f;
  }
  return '';
}

/**
 * **除了**含某个记号的那一份之外的文件。
 *
 * ⚠️ 为什么需要它：判据要能「量**别的**文件」⇒ ⇒ 不许被**定义那一档
 * 类型的那份文件**顶缸**（邻居顶缸那一族）。
 */
function othersThan(files, marker) {
  const idx = files.findIndex((f) => hits(f, marker) > 0);
  if (idx < 0) return files;
  return files.filter((_, i) => i !== idx);
}

/**
 * 取一段代码（从 `from` 到 `to` 之前）⇒ ⇒ **按段切开**，不裸搜。
 *
 * ⚠️ **为什么必须切开**：裸搜会被**邻居**满足 —— 上一刀的真撞：
 * 「`Self::IntRoute(...)` 后面 200 字内有没有 `to_string()`」⇒ ⇒
 * `BoolRoute` 那一臂的 `to_string()` 替 `IntRoute` 顶了缸 ⇒ ⇒
 * 尺子钝了 ⇒ ⇒ 真变异闸**没红**。
 */
function section(src, from, to) {
  const start = src.indexOf(from);
  if (start < 0) return '';
  const rest = src.slice(start + from.length);
  const end = to ? rest.indexOf(to) : -1;
  return end < 0 ? rest : rest.slice(0, end);
}

/**
 * **门型表里某条路径 ＋ 某个方法 ⇒ 那条的门型**（`null` ＝ 没这一条）。
 *
 * ⚠ **按行取**（本刀真撞，同族）—— 文件级词元判定量不到「这一条的门型
 * 对不对」⇒ ⇒ 「写门被降级成 open」看不见 ⇒ ⇒ 尺子要钉**那一行**。
 *
 * ⚠ **零正则**（本仓纪律）—— 只按空格切。
 */
export function policyGate(policy, path, method) {
  for (const line of policy.split(NL)) {
    const parts = line.replace(String.fromCharCode(9), ' ').trim().split(' ').filter(Boolean);
    if (parts.length < 3) continue;
    if (parts[0] !== path) continue;
    if (parts[1] !== method) continue;
    return parts[2];
  }
  return null;
}

/**
 * 切出**「读面四态」那一段**（含 `ServerRead::Skipped =>` 的那个函数）。
 *
 * ⚠️ **为什么不钉函数名**：真文件里那个函数叫 `as_str`，而合成的自检
 * 夹具里叫 `read_word` ⇒ ⇒ 钉名字会**两边对不上**（要么真文件判红、
 * 要么夹具判不了）⇒ ⇒ 钉「**哪一段**」不钉「它叫什么」。
 *
 * ⚠️ **为什么必须切段**（本刀真撞，2026-11-19）：同一个文件里**还有**
 * 一处 `Some("failed") => ServerRead::Failed(...)`（反序列化那一支）
 * ⇒ ⇒ 改了 `as_str` 那一支，文件里**仍然**有 `"failed"` ⇒ ⇒ 文件级
 * token 计数被**邻居顶缸** ⇒ ⇒ 真变异闸**没红**。
 */
function serverReadSegment(src) {
  const i = src.indexOf('ServerRead::Skipped =>');
  if (i < 0) return '';
  const head = src.lastIndexOf('fn ', i);
  const from = head < 0 ? 0 : head;
  const rest = src.slice(i);
  const m = rest.match(/\n\s*(pub )?fn /);
  const to = m ? m.index : rest.length;
  return src.slice(from, i + to);
}

/** 切出**「来源三态」那一段**（含 `SlotSource::Env =>` 的那个函数）。 */
function slotSourceSegment(src) {
  const i = src.indexOf('SlotSource::Env =>');
  if (i < 0) return '';
  const head = src.lastIndexOf('fn ', i);
  const from = head < 0 ? 0 : head;
  const rest = src.slice(i);
  const m = rest.match(/\n\s*(pub )?fn /);
  const to = m ? m.index : rest.length;
  return src.slice(from, i + to);
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  // ⚠️ **判据只认代码** —— 注释里出现同一个字面量，就会把「代码真的没了」
  // 这件事**盖住**（上一刀的真撞：模块文档里还写着那个 URL ⇒ ⇒ 闸照样绿）。
  const telManifest = stripComments(sources.telManifest || '');
  const telSlots = stripComments(sources.telSlots || '');
  const telMod = stripComments(sources.telMod || '');
  const telApi = stripComments(sources.telApi || '');
  const telSlotsTest = sources.telSlotsTest || '';
  // ⚠ **大脑面那一份**（2026-12-10「槽位表迁移到大脑中」）—— 槽位表的**面**
  // 在大脑；**内容**仍是端脑 crate 那一份（⇒ ⇒ 大脑面 import 它，不抄第二份）。
  const brainSlots = stripComments(sources.brainSlots || '');
  const brainSlotsTest = sources.brainSlotsTest || '';
  const brainSurface = stripComments(sources.brainSurface || '');
  const telPolicy = sources.telPolicy || '';
  // ⚠️ 这三份是**逐文件**剥过注释的**数组** ⇒ ⇒ 判据在逐文件层面做。
  const mobileAll = sources.mobileAll || [];
  const mobileCard = stripComments(sources.mobileDefaultCard || '');
  const occ = sources.occipitalSrc || [];
  const par = sources.parietalSrc || [];

  // F1 词表面 —— 「翻译」这一档必须在词表里
  {
    const missing = requireAll(telManifest, [
      'Capability::Translation',
      'Capability::Translation => "translation"',
    ]).map((t) => '端脑的能力词表缺 ' + t);
    const allBlock = section(telManifest, 'pub const ALL: [Capability;', '];');
    if (!allBlock) {
      missing.push('端脑的能力词表里找不到 `ALL` 那张表');
    } else if (hits(allBlock, 'Capability::Translation,') === 0) {
      missing.push('「翻译」不在能力词表的 `ALL` 里（词表有、ALL 没有 ⇒ 词表漂移）');
    }
    if (missing.length) add('F1', 'telencephalon/src/lobes/manifest.rs', missing.join('；'));
  }

  // F2 契约面 —— 「非必选 ⇒ 空了由对话模型顶上」那张表
  {
    const missing = [];
    // ⚠️ **表名随契约形状走** —— 2026-11-20 那刀把「三档各由 llm 顶」改成
    // 「三档各由**合格形态**顶」（纯视觉 ⇒ vlm）⇒ ⇒ 常量表从
    // `OPTIONAL_LLM_FALLBACK`（只列档位）改成 `OPTIONAL_TIERS`
    // （档位 ＋ 顶上者形态**两列**）⇒ ⇒ 判据钉**新名**（钉旧名会误判红）。
    if (hits(telManifest, 'pub const OPTIONAL_TIERS') === 0) {
      missing.push('端脑没有「非必选 ⇒ 由合格形态顶上」那张常量表');
    } else {
      const block = section(
        telManifest,
        'pub const OPTIONAL_TIERS',
        '];',
      );
      for (const c of [
        'Capability::Translation',
        'Capability::Forecast',
        'Capability::Vision',
      ]) {
        if (hits(block, c) === 0) {
          missing.push('那张表里缺 ' + c + '（三档必须逐字都在：翻译 / 时序 / 纯视觉）');
        }
      }
      if (hits(block, 'Capability::Llm') > 0) {
        missing.push('那张表列的是**被回落的那几档**，不该把 `Llm` 自己列进去');
      }
    }
    if (missing.length) add('F2', 'telencephalon/src/lobes/manifest.rs', missing.join('；'));
  }

  // F3 槽位面 —— 四个叶区都得在表里
  {
    const missing = [];
    const block = section(
      telSlots,
      'pub fn all_lobe_model_slots()',
      'pub fn lobe_model_slots',
    );
    if (!block) {
      missing.push('端脑找不到那张槽位表（`all_lobe_model_slots`）');
    } else {
      for (const lobe of ['prefrontal', 'parietal', 'temporal', 'occipital']) {
        if (hits(block, '"' + lobe + '"') === 0) {
          missing.push('槽位表里没有 ' + lobe + '（四叶区必须齐全）');
        }
      }
    }
    if (missing.length) add('F3', 'telencephalon/src/lobes/model_slots.rs', missing.join('；'));
  }

  // F4 单一真源 —— 端脑三个内嵌叶区的 manifest 由槽位表生成
  {
    const missing = [];
    for (const lobe of ['temporal', 'prefrontal', 'parietal']) {
      if (hits(telMod, 'model_slots::lobe_model_slots("' + lobe + '")') === 0) {
        missing.push('端脑的 ' + lobe + ' manifest 没有从槽位表生成');
      }
    }
    if (hits(telMod, 'manifest::CapabilityRequirement') > 0) {
      missing.push(
        '端脑内嵌叶区不许再手写 `CapabilityRequirement`（那会变成第二份说法）',
      );
    }
    if (missing.length) add('F4', 'telencephalon/src/lobes/mod.rs', missing.join('；'));
  }

  // F5 下发面 —— **大脑面**真的把那张表发出去
  //
  // ⚠ **2026-12-10「槽位表迁移到大脑中」**：端脑面那条
  // `/api/telencephalon/lobes/model-slots` **下线了** ⇒ ⇒ 槽位表的**面**
  // 在大脑 ⇒ ⇒ 这里判大脑面那一份 ⇒ ⇒ 端脑面那条不许回来（静态负控在
  // 下面，动态那条 404 判据钉在 F6）。
  {
    const missing = [];
    // ⚠️ **带引号的整串** —— 判据只做子串包含 ⇒ ⇒ 只做「加后缀改名」的话
    // 子串还在 ⇒ ⇒ 尺子没咬到（本刀真撞过四道这样的无效变异）。
    if (hits(brainSlots, '"/model/slots"') === 0) {
      missing.push('大脑面没有下发槽位表的那条端点（端脑面那条已下线 ⇒ ⇒ 这条不许回潮）');
    }
    if (hits(brainSlots, 'lobes: all_lobe_model_slots(') === 0) {
      missing.push('那条端点没有真的把槽位表发出去（只挂了一条空路由）');
    }
    if (hits(telApi, '"/api/telencephalon/lobes/model-slots"') > 0) {
      missing.push('端脑面那条路由又回来了（⇒ ⇒ 两处都能读 ⇒ ⇒ 「谁说了算」没定）');
    }
    if (missing.length) add('F5', 'encephalon/src/lobe_model_slots.rs', missing.join('；'));
  }

  // F6 守卫面 —— 端脑那条真 HTTP 判据不许被删
  {
    // ⚠️ **判据名随判据内容走** —— 2026-11-20 那刀把「三档都由对话模型顶」
    // 改成「三档按**模态规则**分目标（视觉 ⇒ vlm）」⇒ ⇒ 那条真 HTTP 判据
    // 改名为 `optional_tiers_declare_their_fallback_target` ⇒ ⇒ 这里钉
    // **新名**（钉旧名会误判红：守卫还在，只是换了说法）。
    const missing = requireAll(telSlotsTest, [
      'fn the_slot_table_says_what_each_lobe_needs(',
      'fn optional_tiers_declare_their_fallback_target(',
      'fn the_vlm_fallback_stand_in_really_sees_images(',
      'fn the_manifest_face_and_the_slot_table_agree_verbatim(',
      // ⚠ **端脑面那条不许回来**（2026-12-10 迁移）—— 404 判据必须还在。
      'fn the_slot_table_route_does_not_come_back(',
      // ⚠⚠️ **词元必须带界**（`fn 名字(`）—— 只写名字 ⇒ ⇒ 「加后缀改名」
      //   （`...come_backX`）那个子串**还在** ⇒ ⇒ 尺子没咬到 ⇒ ⇒ 本刀真
      //   撞过这一族（真变异跑出来闸**照样绿**）。
    ]).map(
      (t) =>
        '端脑那条真 HTTP 判据缺 ' +
        t +
        '（守卫被删了 ⇒ ⇒ 必须判红，不是「判不了」）',
    );
    if (missing.length) add('F6', 'telencephalon/tests/lobe_model_slots.rs', missing.join('；'));
  }

  // F7 客户端面 —— 移动端直读**大脑面**那张表
  //
  // ⚠ **2026-12-10「槽位表迁移到大脑中」** —— 端脑面那条已下线 ⇒ ⇒ 移动端
  // 再读它就是**打 404** ⇒ ⇒ 客户端只读大脑面这一条。
  {
    const missing = [];
    if (!anyHas(mobileAll, "'/model/slots'")) {
      missing.push(
        '移动端没有直读大脑面那张槽位表（客户端自己造一份名单 = 漂移 = ' +
          '界面画一套、大脑心里另一套）',
      );
    }
    if (anyHas(mobileAll, "'/api/telencephalon/lobes/model-slots'")) {
      missing.push(
        '移动端还在读端脑面那条**已下线**的路由（⇒ ⇒ 404 ⇒ ⇒ 槽位表读不到）',
      );
    }
    if (missing.length) add('F7', 'shadow-mobile/lib', missing.join('；'));
  }

  // F8 合并面 —— 只有一处模型编辑面 ＋ 旧的「全局铺开」形状不许回来
  {
    const missing = [];
    if (hits(mobileCard, 'LobeRoutingSection') > 0) {
      missing.push(
        '能力 tab 首卡还在持叶区段（模型编辑面有两处 = 用户说的「很混乱」）',
      );
    }
    if (!allLack(mobileAll, 'perLobeTiers')) {
      missing.push(
        '移动端还在按**全局**能力档给每个叶区铺一遍（那正是「前额叶底下冒出' +
          '语音识别」的根因）',
      );
    }
    if (!anyHas(mobileAll, 'lobeModelSlotsProvider')) {
      missing.push('移动端没有把端脑那张槽位表接进状态层（叶区页渲染什么槽位就没了依据）');
    }
    if (missing.length) add('F8', 'shadow-mobile/lib', missing.join('；'));
  }

  // F9 枕叶面 —— 纯视觉识别模型是可空槽位，空 ⇒ 由 VLM 顶上
  {
    const missing = [];
    // ⚠️ **带引号的整串**（env 名）—— 理由同 F5。
    if (!anyHas(occ, '"OCCIPITAL_DETECTION_MODEL"')) {
      missing.push(
        '枕叶没有「纯视觉识别模型」那个可空槽位（env）⇒ ⇒ 「不选就由 LLM 顶上」' +
          '在枕叶没有落点',
      );
    }
    const occLower = occ.map((f) => f.toLowerCase());
    if (!anyHas(occ, 'understand_image') && !anyHas(occLower, 'vlm')) {
      missing.push('枕叶没有「由 VLM 顶上」那条路（拿看图对话顶掉纯视觉识别）');
    }
    if (missing.length) add('F9', 'occipital/src', missing.join('；'));
  }

  // F10 顶叶面 —— 时序模型是可空槽位，空 ⇒ 由对话模型顶上
  {
    const missing = [];
    if (!anyHas(par, 'PARIETAL_FORECAST_MODEL')) {
      missing.push(
        '顶叶没有「时序模型」那个可空槽位（env）⇒ ⇒ 「不选就由 LLM 顶上」' +
          '在顶叶没有落点',
      );
    }
    // ⚠️ **带引号的整串**（那个 URL）—— 理由同 F5。
    if (!anyHas(par, '"/v1/chat/completions"')) {
      missing.push('顶叶没有「由对话模型顶上」那条路（要打 chat 面）');
    }
    if (missing.length) add('F10', 'parietal/src', missing.join('；'));
  }

  // ── 本刀的第二段（F11-F17）：「界面上选 ⇒ 叶区真的用得上」 ──────────

  // F11 读者清单面 —— 端脑说**哪几档的逐叶区覆盖有人读**
  {
    const missing = [];
    if (hits(telManifest, 'pub const PER_LOBE_CAPABLE') === 0) {
      missing.push(
        '端脑没有「哪几档支持逐叶区覆盖」那张表（客户端没有依据判断该不该给下拉）',
      );
    } else {
      const block = section(telManifest, 'pub const PER_LOBE_CAPABLE', '];');
      if (!block) {
        missing.push('端脑那张表找不到它的表体');
      } else {
        for (const c of [
          'Capability::Asr',
          'Capability::Tts',
          'Capability::ImageGen',
          'Capability::Forecast',
          'Capability::Vision',
          'Capability::Translation',
        ]) {
          if (hits(block, c) === 0) {
            missing.push('那张表里缺 ' + c + '（六档必须逐字都在）');
          }
        }
        if (hits(block, 'Capability::Llm') > 0) {
          missing.push(
            '那张表列的是**被逐叶区读的那几档**，不该把 Llm 列进去（llm 走路由面）',
          );
        }
      }
    }
    if (hits(telApi, 'per_lobe_capable') === 0) {
      missing.push('端脑没有把那张表下发（字段名必须是 per_lobe_capable）');
    }
    if (missing.length) add('F11', 'telencephalon/src', missing.join('；'));
  }

  // F12 已注册面 —— 纯视觉与时序那两档的候选取**端脑解析得到的那套 id**
  {
    const missing = [];
    const block = section(
      telApi,
      'fn registered_engine_ids',
      'async fn capability_defaults_view',
    );
    if (!block) {
      missing.push('端脑找不到「某一档此刻已注册哪些引擎 id」那个函数');
    } else {
      if (
        hits(block, 'Capability::Vision') === 0 ||
        hits(block, 'vision_registry') === 0 ||
        hits(block, 'list_registered') === 0
      ) {
        missing.push(
          '端脑没有把「纯视觉」那一档接到 neuron 的 vision_registry（候选取不到 id ⇒ ⇒ 下拉是空的）',
        );
      }
      // ⚠️ 按**语义切段**：只量 Forecast 那一臂 —— 整个 block 里
      // vision 臂也有 `list_registered`，裸搜会被邻居顶缸。
      // ⚠️ 两种等价读法都认（2026-11-19 补刀）：旧形状直接迭代
      // `chronos2_registry.registered` 取 `model_id`；新形状走
      // neuron 的族标准 `list_registered()`（那一格曾因 clone
      // 深拷贝分叉 ⇒ 修复后候选走族标准方法）。钉契约不钉拼写。
      const fcIdx = block.indexOf('Capability::Forecast');
      const fcArm = fcIdx >= 0
        ? block.slice(fcIdx, fcIdx + 400)
        : '';
      if (
        fcIdx < 0 ||
        fcArm.indexOf('chronos2_registry') < 0 ||
        (fcArm.indexOf('model_id') < 0 && fcArm.indexOf('list_registered') < 0)
      ) {
        missing.push(
          '端脑没有把「时序」那一档接到 neuron 的 chronos2_registry（候选取不到 id ⇒ ⇒ 下拉是空的）',
        );
      }
    }
    if (missing.length) add('F12', 'telencephalon/src/api/lobe_manifest.rs', missing.join('；'));
  }

  // F13 槽位模块面 —— 三叶区各有一份**同形**的槽位解析器
  {
    const missing = [];
    for (const [repo, cap] of LOBE_SLOTS) {
      const files = sources[repo + 'Src'] || [];
      const mod = pickFile(files, 'pub struct ModelSlotResolver');
      if (!mod) {
        missing.push(repo + ' 没有那份槽位解析器（env ＞ 端脑 ＞ 未选）');
        continue;
      }
      for (const token of [
        '"/api/telencephalon/lobes/routing"',
        'Duration::from_secs(30)',
        'MAX_CACHED_SLOTS: usize = 16',
        '"TELENCEPHALON_URL"',
        '"CORTEX_URL"',
        '"TELENCEPHALON_ADMIN_KEY"',
        '"CORTEX_ADMIN_KEY"',
        '"x-admin-token"',
      ]) {
        if (hits(mod, token) === 0) {
          missing.push(repo + ' 那份槽位解析器缺 ' + token + '（三仓必须同形）');
        }
      }
      // ⚠️ 本叶区那一格（端脑 routing 面里的键）—— **整个仓**里查，
      // 不许钉死它住在哪个文件（改名不判红）。
      for (const token of ['"' + repo + '"', '"' + cap + '"']) {
        if (!anyHas(files, token)) {
          missing.push(repo + ' 那个仓里没有 ' + token + ' 这一格（读端脑时取不到 ⇒ ⇒ 界面选的那枚送不到叶区）');
        }
      }
    }
    if (missing.length) add('F13', 'temporal/parietal/occipital/src', missing.join('；'));
  }

  // F14 优先级面 —— env ＞ 端脑 ＞ 未选（**按语义切段**量，不裸搜）
  {
    const missing = [];
    for (const repo of LOBE_SLOTS.map((r) => r[0])) {
      const files = sources[repo + 'Src'] || [];
      const mod = pickFile(files, 'pub struct ModelSlotResolver');
      if (!mod) continue; // F13 报过了
      const resolve = section(mod, 'pub async fn resolve', 'pub fn cached_entries');
      if (!resolve) {
        missing.push(repo + ' 的槽位解析器里找不到 resolve 那一段');
        continue;
      }
      const envAt = resolve.indexOf('env_model');
      const fetchAt = resolve.indexOf('self.fetch(');
      if (envAt < 0) {
        missing.push(repo + ' 的 resolve 里没有 env 那一支（本地强制这一层没了）');
      } else if (fetchAt < 0) {
        missing.push(repo + ' 的 resolve 里没有去读端脑那一支');
      } else if (envAt > fetchAt) {
        missing.push(
          repo + ' 的 resolve 里 **env 不是先判的那一支**（优先级反了：端脑会盖过本地强制）',
        );
      }
    }
    if (missing.length) add('F14', 'temporal/parietal/occipital/src', missing.join('；'));
  }

  // F15 如实记账面 —— 读端脑失败**不是「没配」**
  {
    const missing = [];
    for (const repo of LOBE_SLOTS.map((r) => r[0])) {
      const files = sources[repo + 'Src'] || [];
      const mod = pickFile(files, 'pub struct ModelSlotResolver');
      if (!mod) continue;
      // ⚠️⚠️ **必须按语义切段**（本刀真撞，本闸的第一版就是这么钝的）：
      // 同一个文件里**还有**一处 `Some("failed") => ServerRead::Failed(...)`
      // （反序列化那一支）⇒ ⇒ 改了 `as_str` 那一支，文件里**仍然**有
      // `"failed"` ⇒ ⇒ 文件级 token 计数被**邻居顶缸** ⇒ ⇒ 真变异闸
      // **没红** ⇒ ⇒ 判据改成**只量读面那一段**。
      const readSeg = stripComments(serverReadSegment(mod));
      if (!readSeg) {
        missing.push(repo + ' 的槽位载荷里没有读面四态那一段（四态说不清）');
      } else {
        for (const token of ['"ok"', '"skipped"', '"not_configured"', '"failed"']) {
          if (hits(readSeg, token) === 0) {
            missing.push(repo + ' 的读面四态缺 ' + token + '（四态必须逐字说得出）');
          }
        }
      }
      const srcSeg = stripComments(slotSourceSegment(mod));
      if (!srcSeg) {
        missing.push(repo + ' 的槽位载荷里没有来源三态那一段（来源说不清）');
      } else {
        for (const token of ['"env"', '"server"', '"unset"']) {
          if (hits(srcSeg, token) === 0) {
            missing.push(repo + ' 的来源三态缺 ' + token + '（来源必须逐字说得出）');
          }
        }
      }
      if (hits(mod, 'server_error') === 0) {
        missing.push(repo + ' 的槽位载荷缺 server_error（读失败的原因必须说得清）');
      }
    }
    if (missing.length) add('F15', 'temporal/parietal/occipital/src', missing.join('；'));
  }

  // F16 载荷面 —— 三叶区的载荷里都带 model_slot 那一格
  {
    const missing = [];
    for (const repo of LOBE_SLOTS.map((r) => r[0])) {
      const files = sources[repo + 'Src'] || [];
      // ⚠️⚠️ **两份等价写法都要认**（2026-11-19 本刀真撞）：
      //   ① 手写 JSON 的那一格（`"model_slot": …`）—— 颞叶是这一支；
      //   ② serde 的字段名（键名由字段名推出 ⇒ ⇒ **源码里没有**那个
      //      带引号的字面量）—— 顶叶与枕叶是这一支。
      // ⚠️ **只认一种** ⇒ ⇒ 另一种写法的仓**被误判**（第一版闸就红在
      //   顶叶与枕叶上 ⇒ ⇒ 尺子钝了 ⇒ ⇒ 判据必须接受**全部等价写法**）。
      // ⚠️ 并且**不许被槽位模块自己顶缸** ⇒ ⇒ 量**别的文件**。
      const others = othersThan(files, 'pub struct ModelSlotResolver');
      const hasSlot =
        anyHas(others, '"model_slot"') ||
        anyHas(others, 'model_slot: ResolvedSlot') ||
        anyHas(others, 'model_slot: Option<');
      if (!hasSlot) {
        missing.push(
          repo + ' 的载荷里没有 model_slot 那一格（消费者分不出这枚模型从哪来）',
        );
      }
    }
    if (missing.length) add('F16', 'temporal/parietal/occipital/src', missing.join('；'));
  }

  // F17 客户端面 —— 移动端按端脑那份清单给下拉，且候选取对 id 命名空间
  {
    const missing = [];
    if (!anyHas(mobileAll, 'perLobeCapable')) {
      missing.push('移动端没有解析端脑那份「哪几档支持逐叶区覆盖」的清单');
    }
    if (!anyHas(mobileAll, 'List<String>? perLobeCapable')) {
      missing.push(
        '移动端那份清单不是**可空**的（null ＝ 端脑没说 ≠ 空列表 ＝ 一档都不支持）',
      );
    }
    if (!anyHas(mobileAll, 'tierOffersPerLobeDropdown')) {
      missing.push('移动端没有「这一档给不给下拉」那个判据（要么全给、要么全不给）');
    }
    if (!anyHas(mobileAll, 'registeredFaceTiers')) {
      missing.push('移动端没有分清「候选取已注册面」与「候选取目录面」两套 id 命名空间');
    }
    if (!anyHas(mobileAll, "'vision', 'forecast'")) {
      missing.push(
        '纯视觉与时序那两档的候选没有取「已注册面」⇒ ⇒ 会给出端脑解析不到的 id',
      );
    }
    if (!anyHas(mobileAll, 'out[translationCapability]')) {
      missing.push(
        '翻译那一档的候选没有显式映射到「对话模型那批」⇒ ⇒ 下拉要么空、要么给错命名空间的 id',
      );
    }
    if (missing.length) add('F17', 'shadow-mobile/lib', missing.join('；'));
  }

  // F18 方向面 —— 「vlm ⊇ llm，但 llm ⊉ vlm」（用户原话，2026-11-20）
  //
  // ⚠️ **这一条钉的是「方向」** —— 纯视觉那一档空着时，顶上者必须**能看图**
  // （vlm），**不许**是纯文本对话模型（llm）⇒ ⇒ 纯文本模型看不了图，
  // 让它顶视觉请求＝**失败长得像成功**（界面说「顶上」，运行时报错）。
  //
  // ⚠️ **三处都要对得上**（缺一处 ⇒ ⇒ 有一处会说错话）：
  //   ❶ 端脑**槽位表**：纯视觉那档的 `fallback` 必须是 `ModelClass::Vlm`
  //      —— **不许**是 `ModelClass::Llm`（按语义切段量 ⇒ 不许被邻居顶缸）。
  //   ❷ 端脑**形态词表**：四档形态（llm / vlm / slm / vslm）逐字都在 ⇒ ⇒
  //      「谁能顶谁」有**一份可判的词表**，不靠各人嘴说。
  //   ❸ 移动端**用户语言**：形态标签那一族（modelClassLlm / modelClassVlm /
  //      modelClassSlm / modelClassVslm）逐字都在 ⇒ ⇒ 界面上「视觉那一档
  //      暂由视觉模型顶上」这句话**有词可用**，不会退化成「对话模型顶上」。
  {
    const missing = [];

    // ── ❶ 端脑槽位面：纯视觉那档的回落目标 ──
    // ⚠️ **按语义切段**（不许裸搜整个文件）：取「纯视觉那一档」到下一个
    // `CapabilityRequirement` / `},` 为止的那一段 ⇒ ⇒ 邻档（翻译 / 时序
    // 的 `ModelClass::Llm`）**顶不了缸**。
    // ⚠️ `telSlots` 在这一层**已经是剥过注释的整份源码字符串**（不是数组）。
    const slotsSrc = telSlots;
    const visionStart = slotsSrc.indexOf('capability: Capability::Vision');
    const visionSeg =
      visionStart >= 0
        ? slotsSrc.slice(visionStart, visionStart + 600)
        : '';
    if (visionStart < 0) {
      missing.push('端脑的槽位表里没有「纯视觉」那一档 ⇒ ⇒ 方向无处可判');
    } else {
      if (!hasIn(visionSeg, 'fallback: Some(ModelClass::Vlm)')) {
        missing.push(
          '纯视觉那一档的回落目标不是「能看图的那一类」（ModelClass::Vlm）' +
            '⇒ ⇒ 纯文本模型会去看图（llm 不能兼容成 vlm）',
        );
      }
      if (hasIn(visionSeg, 'fallback: Some(ModelClass::Llm)')) {
        missing.push(
          '纯视觉那一档的回落目标写成了纯文本对话模型（ModelClass::Llm）' +
            '⇒ ⇒ 「llm 顶视觉」＝ 失败长得像成功',
        );
      }
    }

    // ── ❷ 端脑形态词表：四档逐字 ──
    for (const word of ['llm', 'vlm', 'slm', 'vslm']) {
      if (!hasIn(telManifest, `ModelClass::${word[0].toUpperCase()}${word.slice(1)} => "${word}"`)) {
        missing.push(
          `端脑的模型形态词表里没有「${word}」那一档 ⇒ ⇒ 「谁能顶谁」没有一份可判的名单`,
        );
      }
    }
    // ⚠️ **形态必须带「能接住哪些模态」** —— 没有那一列 ⇒ ⇒ 「vlm ⊇ llm」
    // 只是句口号（不可算）⇒ ⇒ 判据钉住那张模态集。
    if (!hasIn(telManifest, 'pub fn accepts_all')) {
      missing.push(
        '端脑的形态词表没有「接得住哪些模态」那一列（accepts_all）' +
          '⇒ ⇒ 「vlm 可以向下兼容成 llm」这句话**不可算**',
      );
    }

    // ── ❸ 移动端用户语言：形态标签那一族 ──
    for (const key of [
      'modelClassLlm',
      'modelClassVlm',
      'modelClassSlm',
      'modelClassVslm',
    ]) {
      if (!anyHas(mobileAll, key)) {
        missing.push(
          `移动端没有「${key}」那个用户语言标签 ⇒ ⇒ 界面上说不出「暂由视觉模型顶上」`,
        );
      }
    }
    // ⚠️ **形态标签不许被能力档那张表顶缸** —— 两套词表各管各的。
    if (!anyHas(mobileAll, 'modelClassLabel')) {
      missing.push(
        '移动端没有按模型形态翻标签的那个函数（modelClassLabel）' +
          '⇒ ⇒ 回落那一格会拿能力档的词去翻（形态与能力档混在一起）',
      );
    }

    if (missing.length) add('F18', 'telencephalon/src + shadow-mobile/lib', missing.join('；'));
  }

  // ── 本刀的第三段（F19-F22）：「槽位表迁到大脑面」这一刀 ──────────

  // F19 大脑面守卫面 —— 大脑面那条真 HTTP 判据不许被删
  //
  // ⚠ **为什么它必须存在**：大脑面那条路由**真 socket 真门罩**地跑一遍
  // ⇒ ⇒ 「没钥匙 401 / 有钥匙 200 / 六叶区齐全 / 端脑老路 404」这些
  // **真的**被钉住 ⇒ ⇒ 删了它 ⇒ ⇒ 落进「判不了」那一档 ⇒ ⇒ 尺子自己瞎了。
  {
    const missing = requireAll(brainSlotsTest, [
      'fn the_brain_face_slot_table_speaks_real_http(',
    ]).map(
      (t) =>
        '大脑面那条真 HTTP 判据缺 ' +
        t +
        '（守卫被删了 ⇒ ⇒ 必须判红，不是「判不了」）',
    );
    if (missing.length) add('F19', 'encephalon/tests/lobe_model_slots.rs', missing.join('；'));
  }

  // F20 门型面 —— 大脑面那条新路由必须在门型表里开口
  //
  // ⚠ **「新增路由默认关着」那条纪律**（本刀真撞过这一族）—— 路由不在
  // 门型表里 ⇒ ⇒ 门罩按「查不到 ⇒ 拒绝」处理 ⇒ ⇒ 要么 403（读不到），
  // 要么裸奔（merge 在门罩之外 ⇒ ⇒ 谁都能读）。
  {
    const getGate = policyGate(telPolicy, '/model/slots', 'GET');
    if (getGate !== 'read') {
      add(
        'F20',
        'telencephalon/src/api/door_policy.txt',
        '/model/slots 的 GET 那一条必须是读门（现在是 ' + getGate + '）',
      );
    }
  }

  // F21 同源面 —— 大脑面那份内容必须**用端脑 crate 那一份**
  //
  // ⚠ **「迁到大脑」指的是面（谁 serve、谁读），不是「把表抄一份到大脑
  // crate」** ⇒ ⇒ 抄一份＝两份内容＝漂 ⇒ ⇒ 那是**假迁移**（页面看着迁了，
  // 真相还是两份 ⇒ ⇒ 漂起来没人知道）。
  {
    const missing = [];
    if (hits(brainSlots, 'telencephalon::lobes::model_slots') === 0) {
      missing.push(
        '大脑面没有 import 端脑 crate 那份槽位表（抄一份 = 两份内容 = 漂 = 假迁移）',
      );
    }
    if (hits(brainSlots, 'pub fn all_lobe_model_slots') > 0) {
      missing.push(
        '大脑面自己又定义了一份槽位表（第二份内容 = 必漂 = 假迁移）',
      );
    }
    if (missing.length) add('F21', 'encephalon/src/lobe_model_slots.rs', missing.join('；'));
  }

  // F22 装配面 —— 那条路由必须 merge 进**被门罩罩住的那张面**
  //
  // ⚠ **不钉装配函数的名字**（本刀真撞）—— 兄弟仓把
  // `build_full_app_with_extra` 改名成 `build_full_app_pair` ⇒ ⇒ 钉名字
  // ⇒ ⇒ 一次改名就判红（假红）⇒ ⇒ 尺子要钉**「merge 进哪张面」**这件事。
  {
    const missing = [];
    if (hits(brainSurface, 'model_slots_router') === 0) {
      missing.push('大脑面那张面没有装配槽位表那条路由');
    }
    if (hits(brainSurface, '.merge(model_slots_router)') === 0) {
      missing.push(
        '槽位表那条路由没有 merge 进被门罩罩住的那张面（在门罩之外 ⇒ ⇒ 裸奔）',
      );
    }
    if (missing.length) add('F22', 'encephalon/src/surface.rs', missing.join('；'));
  }

  return findings;
}

/**
 * 判据源。
 *
 * ⚠️ **仓不在 ⇒ ⇒ 判不了（exit 2）；仓在而文件不在 ⇒ ⇒ 判红。**
 * 这一条是本刀的纪律：「守卫被删掉」**不能**落在「判不了」那一档
 * （「判不了」= 显眼但不阻断 ⇒ ⇒ 守卫没了也没人拦）。
 */
const SOURCE_SPECS = [
  { key: 'telManifest', repo: 'telencephalon', rel: 'src/lobes/manifest.rs' },
  { key: 'telSlots', repo: 'telencephalon', rel: 'src/lobes/model_slots.rs' },
  { key: 'telMod', repo: 'telencephalon', rel: 'src/lobes/mod.rs' },
  { key: 'telApi', repo: 'telencephalon', rel: 'src/api/lobe_manifest.rs' },
  { key: 'telSlotsTest', repo: 'telencephalon', rel: 'tests/lobe_model_slots.rs' },
  { key: 'telPolicy', repo: 'telencephalon', rel: 'src/api/door_policy.txt' },
  // ⚠ **大脑面那三份**（2026-12-10 迁移）—— 槽位表的**面**在大脑。
  { key: 'brainSlots', repo: 'encephalon', rel: 'src/lobe_model_slots.rs' },
  { key: 'brainSlotsTest', repo: 'encephalon', rel: 'tests/lobe_model_slots.rs' },
  { key: 'brainSurface', repo: 'encephalon', rel: 'src/surface.rs' },
];

/**
 * 递归读一个目录下所有某类扩展名的文件，**逐文件剥注释**后返回**数组**
 * （⇒ 文件改名不判红；⇒ **判据在逐文件层面做** ⇒ ⇒ 一个文件里的怪东西
 * 伤不到别的文件）。
 *
 * ⚠️ `mode='dart'` ⇒ **只剥行注释**（见 [stripLineComments] 的那笔真撞）。
 */
function readRepoTree(repoRoot, relDir, ext, mode) {
  const base = join(repoRoot, relDir);
  if (!existsSync(base)) return [];
  const out = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      const full = join(dir, name);
      let st = null;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(full);
      } else if (name.endsWith(ext)) {
        try {
          const text = readFileSync(full, 'utf8');
          out.push(mode === 'dart' ? stripLineComments(text) : stripComments(text));
        } catch {
          /* 读不到就当没有 —— 下游判据会说真话 */
        }
      }
    }
  };
  walk(base);
  return out;
}

function readSources() {
  const sources = {};
  const missingRepos = [];
  for (const spec of SOURCE_SPECS) {
    const repoRoot = sibling(REPO_ROOT, spec.repo);
    if (!existsSync(repoRoot)) {
      missingRepos.push(spec.repo + '（' + repoRoot + '）');
      sources[spec.key] = '';
      continue;
    }
    const full = join(repoRoot, spec.rel);
    sources[spec.key] = existsSync(full) ? readFileSync(full, 'utf8') : '';
  }

  // 移动端（**在本仓之内** ⇒ ⇒ 不走 sibling()）
  if (!existsSync(MOBILE_ROOT)) {
    missingRepos.push('shadow-mobile（' + MOBILE_ROOT + '）');
    sources.mobileAll = '';
    sources.mobileDefaultCard = '';
  } else {
    sources.mobileAll = readRepoTree(MOBILE_ROOT, 'lib', '.dart', 'dart');
    const card = join(MOBILE_ROOT, 'lib', 'widgets', 'brain', 'default_model_card.dart');
    sources.mobileDefaultCard = existsSync(card) ? readFileSync(card, 'utf8') : '';
  }

  // 叶区（兄弟仓 ⇒ 整棵 src 拼成一份 ⇒ 文件改名不判红）
  for (const [key, repo] of [
    ['occipitalSrc', 'occipital'],
    ['parietalSrc', 'parietal'],
    ['temporalSrc', 'temporal'],
  ]) {
    const repoRoot = sibling(REPO_ROOT, repo);
    if (!existsSync(repoRoot)) {
      missingRepos.push(repo + '（' + repoRoot + '）');
      sources[key] = '';
      continue;
    }
    sources[key] = readRepoTree(repoRoot, 'src', '.rs', 'rust');
  }

  return { sources, missingRepos };
}

/**
 * 自检 —— 合成夹具 ＋ 每条判据一道变异。
 * ⚠️ 夹具必须与真文件**同形**（同一批字面量）⇒ ⇒ 变异才真的生效。
 */
function selfTest() {
  /** 一份**同形**的槽位模块夹具（三仓共用同一批字面量 ⇒ ⇒ 变异真的生效）。 */
  const slotModule = [
    'pub const ROUTING_PATH: &str = "/api/telencephalon/lobes/routing";',
    'pub const SLOT_TTL: Duration = Duration::from_secs(30);',
    'pub const MAX_CACHED_SLOTS: usize = 16;',
    'pub const TELENCEPHALON_URL_ENV: &str = "TELENCEPHALON_URL";',
    'pub const LEGACY_TELENCEPHALON_URL_ENV: &str = "CORTEX_URL";',
    'pub const ADMIN_KEY_ENV: &str = "TELENCEPHALON_ADMIN_KEY";',
    'pub const LEGACY_ADMIN_KEY_ENV: &str = "CORTEX_ADMIN_KEY";',
    'pub const ADMIN_TOKEN_HEADER: &str = "x-admin-token";',
    'pub struct ResolvedSlot { model: Option<String>, source: SlotSource, server_read: ServerRead, server_error: Option<String> }',
    'pub struct ModelSlotResolver { lobe: String, capability: String, env_model: Option<String> }',
    'pub async fn resolve(&self) -> ResolvedSlot {',
    '    if let Some(model) = &self.env_model {',
    '        return ResolvedSlot { model: Some(model.clone()), source: SlotSource::Env, server_read: ServerRead::Skipped };',
    '    }',
    '    let (model, read) = self.fetch("base").await;',
    '    ResolvedSlot { model, source: SlotSource::Unset, server_read: read }',
    '}',
    'pub fn cached_entries(&self) -> usize { 0 }',
    'pub fn source_word(source: SlotSource) -> &\'static str {',
    '    match source { SlotSource::Env => "env", SlotSource::Server => "server", SlotSource::Unset => "unset" }',
    '}',
    'pub fn read_word(read: &ServerRead) -> &\'static str {',
    '    match read { ServerRead::Ok => "ok", ServerRead::Skipped => "skipped", ServerRead::NotConfigured => "not_configured", ServerRead::Failed(_) => "failed" }',
    '}',
  ].join(NL);

  /** 本叶区那一格（叶区名 ＋ 能力词）—— 住在**另一个文件**里（不钉文件名）。 */
  const lobeSlot = (lobe, cap) => ([
    'pub const LOBE_NAME: &str = "' + lobe + '";',
    'pub const CAPABILITY_NAME: &str = "' + cap + '";',
  ].join(NL));

  /** 载荷里那一格（**手写 JSON 键**那一支 —— 颞叶是这一支）。 */
  const slotPayload = 'json!({ "model_slot": slot.to_json() })';

  /** 载荷里那一格（**serde 字段**那一支 —— 顶叶与枕叶是这一支）。 */
  const slotPayloadStruct = (name) =>
    'pub struct ' + name + ' { pub model_slot: ResolvedSlot }';

  const good = {
    telManifest: [
      'pub enum Capability {',
      '    Translation,',
      '}',
      'impl Capability {',
      '    pub const ALL: [Capability; 11] = [',
      '        Capability::Translation,',
      '    ];',
      '    pub const OPTIONAL_TIERS: [(Capability, ModelClass); 3] = [',
      '        Capability::Translation,',
      '        Capability::Forecast,',
      '        Capability::Vision,',
      '    ];',
      '    pub const PER_LOBE_CAPABLE: [Capability; 6] = [',
      '        Capability::Asr,',
      '        Capability::Tts,',
      '        Capability::ImageGen,',
      '        Capability::Forecast,',
      '        Capability::Vision,',
      '        Capability::Translation,',
      '    ];',
      '            Capability::Translation => "translation",',
      'pub enum ModelClass {',
      '    Llm,',
      '    Vlm,',
      '    Slm,',
      '    Vslm,',
      '}',
      'impl ModelClass {',
      '    pub fn accepts_all(self, modalities: &[Modality]) -> bool {',
      '        modalities.iter().all(|m| self.accepts().contains(m))',
      '    }',
      '}',
      '            ModelClass::Llm => "llm",',
      '            ModelClass::Vlm => "vlm",',
      '            ModelClass::Slm => "slm",',
      '            ModelClass::Vslm => "vslm",',
    ].join(NL),
    telSlots: [
      'pub fn all_lobe_model_slots() -> Vec<LobeModelSlots> {',
      '    vec![',
      '        LobeModelSlots { name: "prefrontal", slots: vec![] },',
      '        LobeModelSlots { name: "parietal", slots: vec![] },',
      '        LobeModelSlots { name: "temporal", slots: vec![] },',
      '        LobeModelSlots { name: "occipital", slots: vec![] },',
      '    ]',
      '}',
      'pub fn lobe_model_slots(name: &str) -> Option<LobeModelSlots> {',
      '    all_lobe_model_slots().into_iter().find(|s| s.name == name)',
      '}',
      '                CapabilityRequirement {',
      '                    capability: Capability::Translation,',
      '                    required: false,',
      '                    fallback: Some(ModelClass::Llm),',
      '                },',
      '                CapabilityRequirement {',
      '                    capability: Capability::Vision,',
      '                    required: false,',
      '                    fallback: Some(ModelClass::Vlm),',
      '                },',
    ].join(NL),
    telMod: [
      'capabilities: model_slots::lobe_model_slots("temporal").map(|s| s.slots).unwrap_or_default(),',
      'capabilities: model_slots::lobe_model_slots("prefrontal").map(|s| s.slots).unwrap_or_default(),',
      'capabilities: model_slots::lobe_model_slots("parietal").map(|s| s.slots).unwrap_or_default(),',
    ].join(NL),
    telApi: [
      // ⚠ 端脑面那条已下线（2026-12-10）⇒ ⇒ 夹具里也不许留着它。
      'struct CapabilityDefaultsView {',
      '    per_lobe_capable: Vec<&\'static str>,',
      '    registered: BTreeMap<String, Vec<String>>,',
      '}',
      'fn registered_engine_ids(state: &AppState, capability: Capability) -> Vec<String> {',
      '    match capability {',
      '        Capability::Asr => neuron_state.asr_registry.list_registered(),',
      '        Capability::Vision => neuron_state.vision_registry.list_registered(),',
      '        Capability::Forecast => neuron_state.chronos2_registry.registered.iter().map(|r| r.model_id.clone()).collect(),',
      '        _ => Vec::new(),',
      '    }',
      '}',
      'async fn capability_defaults_view(state: &AppState) -> CapabilityDefaultsView {',
      '    CapabilityDefaultsView { per_lobe_capable: vec![], registered: BTreeMap::new() }',
      '}',
    ].join(NL),
    telSlotsTest: [
      'async fn the_slot_table_says_what_each_lobe_needs() { }',
      'async fn optional_tiers_declare_their_fallback_target() { }',
      'async fn the_vlm_fallback_stand_in_really_sees_images() { }',
      'async fn the_manifest_face_and_the_slot_table_agree_verbatim() { }',
      'async fn the_slot_table_route_does_not_come_back() { }',
    ].join(NL),
    // ⚠ **大脑面那四份**（2026-12-10 迁移）—— 槽位表的**面**在大脑。
    brainSlots: [
      'pub use telencephalon::lobes::model_slots::{all_lobe_model_slots, LobeModelSlots};',
      'pub fn model_slots_router() -> Router {',
      '    Router::new().route("/model/slots", get(get_model_slots_route))',
      '}',
      'async fn get_model_slots_route() -> axum::Json<LobeModelSlotsView> {',
      '    axum::Json(LobeModelSlotsView { lobes: all_lobe_model_slots() })',
      '}',
    ].join(NL),
    brainSlotsTest: [
      'async fn the_brain_face_slot_table_speaks_real_http() { }',
    ].join(NL),
    brainSurface: [
      'let model_slots_router = crate::lobe_model_slots::model_slots_router();',
      'let app = telencephalon::api::build_full_app_pair(state, conv, n, h, Some(model_defaults_router.merge(model_slots_router)));',
    ].join(NL),
    telPolicy: [
      '/model/defaults                                 GET    read',
      '/model/defaults                                 PUT    admin',
      '/model/slots                                    GET    read',
    ].join(NL),
    mobileAll: [
      "final url = '/model/slots';",
      'final slots = view.slots;',
      'final lobeModelSlotsProvider = 1;',
      'final List<String>? perLobeCapable;',
      "final rawPerLobeCapable = json['per_lobe_capable'];",
      'bool tierOffersPerLobeDropdown(String capability, List<String> engineResolved, List<String>? perLobeCapable, {required bool hasCandidates}) {',
      "const registeredFaceTiers = {'vision', 'forecast'};",
      'out[translationCapability] = [for (final c in catalog[chatCapability]) CapabilityCandidateOption(id: c.id, label: c.label)];',
      'String modelClassLabel(AppLocalizations l10n, String? modelClass) {',
      "  switch (modelClass) { case 'llm': return l10n.modelClassLlm; case 'vlm': return l10n.modelClassVlm;",
      "  case 'slm': return l10n.modelClassSlm; case 'vslm': return l10n.modelClassVslm; }",
      '}',
    ],
    mobileDefaultCard: ['class DefaultModelCard extends ConsumerWidget {}'].join(NL),
    temporalSrc: [
      slotModule,
      lobeSlot('temporal', 'translation'),
      slotPayload,
      slotPayloadStruct('TranslationReport'),
    ],
    occipitalSrc: [
      slotModule,
      lobeSlot('occipital', 'vision'),
      slotPayloadStruct('FramePayload'),
      'const OCCIPITAL_DETECTION_MODEL: &str = "OCCIPITAL_DETECTION_MODEL";',
      'async fn understand_image(&self) {}',
    ],
    parietalSrc: [
      slotModule,
      lobeSlot('parietal', 'forecast'),
      slotPayloadStruct('ForecastPayload'),
      'const PARIETAL_FORECAST_MODEL: &str = "PARIETAL_FORECAST_MODEL";',
      'const CHAT_PATH: &str = "/v1/chat/completions";',
    ],
  };

  const mutations = [
    { rule: 'F1', label: 'F1（「翻译」不在词表里）', mutate: (s) => {
      s.telManifest = s.telManifest.replace('Capability::Translation => "translation",', '');
    } },
    { rule: 'F2', label: 'F2（三档里少了「纯视觉」）', mutate: (s) => {
      s.telManifest = s.telManifest.replace('        Capability::Vision,' + NL, '');
    } },
    { rule: 'F3', label: 'F3（槽位表漏了枕叶）', mutate: (s) => {
      s.telSlots = s.telSlots.replace(
        '        LobeModelSlots { name: "occipital", slots: vec![] },' + NL,
        '',
      );
    } },
    { rule: 'F4', label: 'F4（端脑内嵌叶区又手写了第二份）', mutate: (s) => {
      s.telMod = s.telMod.replace(
        'capabilities: model_slots::lobe_model_slots("parietal").map(|s| s.slots).unwrap_or_default(),',
        'capabilities: vec![manifest::CapabilityRequirement { capability: manifest::Capability::Llm, required: true, fallback: None, input: vec![], output: vec![] }],',
      );
    } },
    { rule: 'F5', label: 'F5（端点没真下发那张表）', mutate: (s) => {
      s.brainSlots = s.brainSlots.replace('/model/slots', '/model/nope');
    } },
    { rule: 'F6', label: 'F6（那条真 HTTP 守卫被改名了 —— 后缀改名也必须咬住）', mutate: (s) => {
      // ⚠⚠️ **加后缀改名**（本刀真撞）—— 只写名字的尺子量不到 ⇒ ⇒
      //   这道变异是**真盲点**的照妖镜：它绿 ⇒ ⇒ 尺子没咬到。
      s.telSlotsTest = s.telSlotsTest.replace(
        'fn the_slot_table_route_does_not_come_back(',
        'fn the_slot_table_route_does_not_come_backX(',
      );
    } },
    { rule: 'F7', label: 'F7（移动端不再直读大脑面那张表）', mutate: (s) => {
      s.mobileAll = s.mobileAll.map((f) =>
        f.split('/model/slots').join('/model/hardcoded'),
      );
    } },
    { rule: 'F8', label: 'F8（能力 tab 首卡又持起叶区段）', mutate: (s) => {
      s.mobileDefaultCard = s.mobileDefaultCard + NL + 'const LobeRoutingSection = 1;';
    } },
    { rule: 'F9', label: 'F9（枕叶没有那个可空槽位）', mutate: (s) => {
      s.occipitalSrc = s.occipitalSrc.map((f) =>
        f.split('OCCIPITAL_DETECTION_MODEL').join('DETECTION_MODEL'),
      );
    } },
    { rule: 'F10', label: 'F10（顶叶没有「由对话模型顶上」那条路）', mutate: (s) => {
      s.parietalSrc = s.parietalSrc.map((f) =>
        f.split('/v1/chat/completions').join('/v1/other'),
      );
    } },
    { rule: 'F11', label: 'F11（端脑那张「哪几档支持逐叶区覆盖」的表少了「纯视觉」）', mutate: (s) => {
      s.telManifest = s.telManifest.replace(
        '        Capability::Vision,' + NL + '        Capability::Translation,' + NL + '    ];',
        '        Capability::Translation,' + NL + '    ];',
      );
    } },
    { rule: 'F12', label: 'F12（端脑没有把「纯视觉」接到 neuron 的 vision_registry）', mutate: (s) => {
      s.telApi = s.telApi.replace(
        'Capability::Vision => neuron_state.vision_registry.list_registered(),',
        'Capability::Vision => Vec::new(),',
      );
    } },
    { rule: 'F13', label: 'F13（颞叶那份槽位解析器的 admin 头名被改了）', mutate: (s) => {
      s.temporalSrc = s.temporalSrc.map((f) =>
        f.split('"x-admin-token"').join('"x-token"'),
      );
    } },
    { rule: 'F14', label: 'F14（颞叶的优先级反了：端脑先判、env 后判）', mutate: (s) => {
      s.temporalSrc = s.temporalSrc.map((f) =>
        f.replace(
          '    if let Some(model) = &self.env_model {' + NL +
            '        return ResolvedSlot { model: Some(model.clone()), source: SlotSource::Env, server_read: ServerRead::Skipped };' + NL +
            '    }' + NL +
            '    let (model, read) = self.fetch("base").await;',
          '    let (model, read) = self.fetch("base").await;' + NL +
            '    if let Some(model) = &self.env_model {' + NL +
            '        return ResolvedSlot { model: Some(model.clone()), source: SlotSource::Env, server_read: ServerRead::Skipped };' + NL +
            '    }',
        ),
      );
    } },
    { rule: 'F15', label: 'F15（顶叶不再如实说「读失败」那一档）', mutate: (s) => {
      s.parietalSrc = s.parietalSrc.map((f) =>
        f.split('ServerRead::Failed(_) => "failed"').join('ServerRead::Failed(_) => "unavailable"'),
      );
    } },
    { rule: 'F16', label: 'F16（枕叶的载荷里没有 model_slot 那一格）', mutate: (s) => {
      // ⚠️ **两种等价写法都要打断** —— 只打断一种 ⇒ ⇒ 另一种还在 ⇒ ⇒
      // 「尺子没咬到」（本刀真撞过这一族）。
      s.occipitalSrc = s.occipitalSrc.map((f) => f.split('"model_slot"').join('"slot"'));
      s.occipitalSrc = s.occipitalSrc.map((f) =>
        f.split('model_slot: ResolvedSlot').join('slot: ResolvedSlot'),
      );
    } },
    { rule: 'F17', label: 'F17（移动端把「纯视觉」与「时序」那两档挪出已注册面）', mutate: (s) => {
      s.mobileAll = s.mobileAll.map((f) =>
        f.split("'vision', 'forecast'").join("'vision'"),
      );
    } },
    { rule: 'F18', label: 'F18（纯视觉那一档的回落目标被改回纯文本对话模型）', mutate: (s) => {
      // ⚠️ **打断的是「那一档」**（不是整文件替换）⇒ ⇒ 翻译 / 时序那两档
      // 仍然写着 `ModelClass::Llm` ⇒ ⇒ 它们**顶不了缸**。
      s.telSlots = s.telSlots.replace(
        'capability: Capability::Vision,' + NL +
          '                    required: false,' + NL +
          '                    fallback: Some(ModelClass::Vlm),',
        'capability: Capability::Vision,' + NL +
          '                    required: false,' + NL +
          '                    fallback: Some(ModelClass::Llm),',
      );
    } },
    { rule: 'F19', label: 'F19（大脑面那条真 HTTP 守卫被删了）', mutate: (s) => {
      s.brainSlotsTest = s.brainSlotsTest.replace(
        'the_brain_face_slot_table_speaks_real_http',
        'that_guard_was_deleted',
      );
    } },
    { rule: 'F20', label: 'F20（门型表里那条被降级成 open）', mutate: (s) => {
      // ⚠ **按行改**（本刀真撞，同族）—— 文件级词元判定量不到「这一条的门型」。
      s.telPolicy = s.telPolicy.split(NL).map((line) =>
        line.startsWith('/model/slots') ? line.replace('read', 'open') : line,
      ).join(NL);
    } },
    { rule: 'F21', label: 'F21（大脑面抄了第二份表）', mutate: (s) => {
      s.brainSlots = s.brainSlots.replace(
        'telencephalon::lobes::model_slots',
        'local::lobes::model_slots',
      );
    } },
    { rule: 'F22', label: 'F22（那条路由没有 merge 进被门罩罩住的那张面）', mutate: (s) => {
      s.brainSurface = s.brainSurface.replace(
        '.merge(model_slots_router)',
        '.merge(other_router)',
      );
    } },
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具零告警', evaluate(good).length === 0);

  for (const { rule, label, mutate } of mutations) {
    const broken = JSON.parse(JSON.stringify(good));
    mutate(broken);
    const findings = evaluate(broken);
    const rules = Array.from(new Set(findings.map((f) => f.rule)));
    check(
      '变异 ' + label + ' 恰好被它自己逮到（且不牵连别条）',
      rules.length === 1 && rules[0] === rule,
    );
  }

  console.log(
    '判据自检：' + (total - failed) + '/' + total +
      '（1 份合规夹具 ＋ ' + mutations.length + ' 条变异）',
  );
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }
  const { sources, missingRepos } = readSources();
  if (missingRepos.length > 0) {
    console.error('❌ 判不了：兄弟仓没 checkout ⇒ ⇒ 缺失：');
    for (const m of missingRepos) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);

  if (findings.length > 0) {
    console.error('❌ 叶区模型槽位闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 叶区模型槽位闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main()
