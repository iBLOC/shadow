#!/usr/bin/env node
/**
 * 默认模型归大脑面闸 —— 「**所有的默认模型都在大脑配置所有的种类**」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 用户原话（2026-11-20，三次裁决收敛后的形状）：
 *   ❶「rerank 和 emmbind 模型我可能拼写错了也需要被选择海马体需要使用」
 *     ⇒ ⇒ **rerank 与 embedding 两档要能被选择**，且**海马体**要用它们。
 *   ❷「这些默认模型槽位应该在大脑面而不是端脑面」
 *   ❸「所有的默认模型都在大脑配置所有的种类；端脑如果保留也只是单纯继承
 *      叶区的自定义配置，最好也存储在大脑这一层」
 *   ❹（裁决四）「端脑那条路由里**混着两件事**」⇒ ⇒ 默认模型配置迁大脑面、
 *      大脑的**能力目录**（词表 / served / per_lobe_capable / registered）
 *      留端脑**另起一条路由**。
 *
 * ⚠️ 为什么这道闸存在（四条，每一条都对应一个**真的会发生**的失败）：
 *   ❶ **两处都能配 ⇒ 「谁说了算」没定** ⇒ ⇒ 两端各配一半、互相覆盖 ⇒ ⇒
 *     「我明明配了，怎么不生效」（失败长得像成功）。
 *   ❷ **端脑面那条路由混着两件事** ⇒ ⇒ 客户端要么读到「有哪些档」却拿不到
 *     「当前值」，要么拿到「当前值」却不知道有哪些档 ⇒ ⇒ **两件事各归各处**。
 *   ❸ **路由挂错宿主入口** ⇒ ⇒ 桌面端 / 手机端打 404 而独立服务器正常 ⇒ ⇒
 *     「配置写不进去」且**界面不报错**（失败长得像成功）。
 *   ❹ **新增路由不在门型表里** ⇒ ⇒ 默认 403；但若它被 merge 在**门罩之外**
 *     ⇒ ⇒ 反而**裸奔**（任何能打到这个端口的人都能改默认模型）。
 *
 * ## 十五条（下面列的是主体面；判据总数以代码里的 RULE_COUNT 为准）
 *
 *   F1 真源面：大脑面必须真的有那份配置模块（`model_defaults`）＋ 那条路由。
 *   F2 下线面：端脑面那条 `capability-defaults` **不许回来**（配置面已迁走）。
 *   F3 目录面：端脑必须另起一条 `capability-catalog`（能力目录那一半）。
 *   F4 继承面：大脑面写完必须**真的**下发到端脑（继承不是口号）。
 *   F5 校验面：大脑面那份必须**照抄端脑那把尺**（能力词严格 / 空值拒 /
 *      未知叶区拒 / llm 不收）⇒ ⇒ 否则大脑面比端脑**宽松**。
 *   F6 两档面：rerank 与 embedding 必须在 `PER_LOBE_CAPABLE` ＋ `REGISTRY_BACKED`
 *      里（海马体那两档要能被选择 ⇒ ⇒ 候选 id 各走自己的注册表）。
 *   F7 槽位面：槽位表必须有**海马体**条目（embedding ＋ rerank 两档，**必选**、
 *      **无回落** —— 对话模型给不出向量）。
 *   F8 客户端面：两端必须**读大脑面**那份默认模型、**读端脑**那份能力目录 ⇒ ⇒
 *      不许再读写端脑那条已下线的路由。
 *   F9 门禁面：大脑面那条新路由必须在门型表里开口（GET 读门 / PUT admin 门）
 *      ⇒ ⇒ 「新增路由默认关着」那条纪律对它成立。
 *   F10 装配面：那条路由必须挂在**大脑那张面**的统一入口（三宿主共用）⇒ ⇒
 *      不许只挂在独立服务器那一处。⚠️ **不钉装配函数的名字** ⇒ ⇒ 改名
 *      不判红（尺子钉「宿主自己的路由交进去了」这件事）。
 *   F11 线形面：那份载荷必须是**平铺两张表**（`defaults` / `lobe_defaults`）
 *      ⇒ ⇒ 嵌套两层 ⇒ ⇒ serde **静默丢字段** ⇒ ⇒ 「写进去了、界面说改好了、
 *      其实存的是空的」（失败长得像成功）⇒ ⇒ 两端客户端与大脑面**同形**。
 *   F15 VAD 面：端脑那一档必须**真服务**它（`neuron_available_capabilities`
 *      里有 `vad` ＋ `REGISTRY_BACKED` 里有 `vad` ＋ 候选 id 走
 *      `vad_registry.list_registered()`）⇒ ⇒ 否则「词表有、端脑不服务」
 *      那一族又回来了（客户端把它标成用不了，而它其实能用）。
 *
 * ## 用法
 *
 *   node scripts/check-brain-model-defaults.mjs              # 判
 *   node scripts/check-brain-model-defaults.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（兄弟仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);
const MOBILE_ROOT = join(REPO_ROOT, 'shadow-mobile');
const DESKTOP_ROOT = join(REPO_ROOT, 'shadow-desktop');

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 15;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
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

/** 只剥**行注释**（不碰块注释）⇒ ⇒ **Dart 专用**。 */
export function stripLineComments(src) {
  return src
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** 一条判据 = 一组必须都在的词元。 */
export function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/**
 * 取一个 **struct / impl 块**的正文（从那行到**下一个**顶层定义为止）。
 *
 * ⚠️ **为什么不能用「下一个 fn」当终点**（本刀真撞）：真文件里
 * `fn registered_engine_ids` 排在 `struct CapabilityCatalogView` **之前**
 * ⇒ ⇒ 用它当终点 ⇒ ⇒ 切出**空段** ⇒ ⇒ 判据永远绿（尺子没有牙）。
 *
 * ⚠️ **为什么不能按行号数** —— 顶层定义有 `struct` / `impl` / `fn` / `async fn`
 * ⇒ ⇒ 一律按「下一个**行首**的顶层定义」切 ⇒ ⇒ 形状变了（换顺序、换位置）
 * 也不影响它。
 */
export function structBlock(src, header) {
  const start = src.indexOf(header);
  if (start < 0) return '';
  const rest = src.slice(start + header.length);
  const lines = rest.split(NL);
  let cut = rest.length;
  let offset = 0;
  for (const line of lines) {
    const at = rest.indexOf(line, offset);
    offset = at + line.length;
    // ⚠️ **行首**的顶层定义（缩进为零）⇒ ⇒ 块体到此为止。
    if (/^(struct |impl |fn |async fn |pub fn |pub struct |pub impl )/.test(line)) {
      cut = at;
      break;
    }
  }
  return src.slice(start, start + header.length + cut);
}

/** 取一段代码（从 `from` 到 `to` 之前）⇒ ⇒ **按段切开**，不裸搜。 */
export function section(src, from, to) {
  const start = src.indexOf(from);
  if (start < 0) return '';
  const rest = src.slice(start + from.length);
  const end = to ? rest.indexOf(to) : -1;
  return end < 0 ? rest : rest.slice(0, end);
}

/**
 * **门型表里某条路径 ＋ 某个方法 ⇒ 那条的门型**（`null` ＝ 没这一条）。
 *
 * ⚠️ **为什么必须按行取**（本刀真撞）：文件级词元判定量不到「这条路由的
 * 门型对不对」—— `PUT    admin` 在整张表里出现**四次** ⇒ ⇒ 把
 * `/model/defaults` 那一条改成 `PUT    open` ⇒ ⇒ 文件级判定**照样绿**
 * ⇒ ⇒ 而「写门被降级成 open」是**真的安全面失败**（改默认模型变成无钥匙
 * 可改）⇒ ⇒ 尺子要按**行**取。
 *
 * ⚠️ **零正则**（本仓纪律）—— 只按空格切 ⇒ ⇒ 不用怕反斜杠被吃。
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
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  // ⚠️ **判据只认代码** —— 注释里出现同一个字面量，就会把「代码真的没了」
  // 这件事**盖住**（上一刀的真撞）。
  const telManifest = stripComments(sources.telManifest || '');
  const telSlots = stripComments(sources.telSlots || '');
  const telLobeApi = stripComments(sources.telLobeApi || '');
  const telPolicy = sources.telPolicy || '';
  const encDefaults = stripComments(sources.encDefaults || '');
  const encSurface = stripComments(sources.encSurface || '');
  const encA2a = stripComments(sources.encA2a || '');
  const encLib = stripComments(sources.encLib || '');
  const mobClient = stripLineComments(sources.mobClient || '');
  const mobProvider = stripLineComments(sources.mobProvider || '');
  const deskClient = stripComments(sources.deskClient || '');
  const synVoices = stripComments(sources.synVoices || '');
  const encHttpTest = stripComments(sources.encHttpTest || '');
  const deskLive = stripComments(sources.deskLive || '');
  const mobLive = stripLineComments(sources.mobLive || '');

  // ── F1 真源面 ──────────────────────────────────────────────────────
  {
    const missing = requireAll(encLib, ['pub mod model_defaults;']);
    if (missing.length) add('F1', 'encephalon/src/lib.rs', '缺 ' + missing.join(' / '));
    const missing2 = requireAll(encDefaults, [
      'pub struct BrainModelDefaults',
      'pub fn validate',
      'pub fn effective_model',
      'pub fn persist_to',
      'pub fn load_from',
    ]);
    if (missing2.length) add('F1', 'encephalon/src/model_defaults.rs', '缺 ' + missing2.join(' / '));
  }

  // ── F2 下线面（端脑那条配置路由不许回来）────────────────────────────
  // ⚠️ **只判「路由装配处」** —— 源码里**别处**提到那条路径是**正常的**：
  // ❶ 文档注释（说「它下线了」）⇒ ⇒ 剥注释后已消失；
  // ❷ **那条 404 判据本身**（`the_capability_defaults_route_does_not_come_back`）
  //     ⇒ ⇒ 它**必须**提到那条路径（否则它测什么？）⇒ ⇒ 文件级扫描会把它
  //     当成「路由回来了」⇒ ⇒ **误判红**（本刀真撞）⇒ ⇒ 改成按**装配形状**判。
  {
    const routeAssembly = section(telLobeApi, 'pub fn router(state: AppState)', 'async fn get_manifest_list');
    if (hits(routeAssembly, 'capability-defaults') > 0) {
      add('F2', 'telencephalon/src/api/lobe_manifest.rs', '端脑面那条 capability-defaults 路由**不许回来**（配置面已迁大脑面）');
    }
    if (hits(routeAssembly, 'put_capability_defaults') > 0) {
      add('F2', 'telencephalon/src/api/lobe_manifest.rs', 'PUT handler 不许回来');
    }
    // ⚠️ **那条 404 判据必须在**（钉住「不许回来」这件事本身）。
    if (hits(telLobeApi, 'the_capability_defaults_route_does_not_come_back') === 0) {
      add('F2', 'telencephalon/src/api/lobe_manifest.rs', '缺「那条路由不许回来」那条 404 判据');
    }
  }

  // ── F3 目录面（另起一条）────────────────────────────────────────────
  {
    const missing = requireAll(telLobeApi, [
      '/api/telencephalon/lobes/capability-catalog',
      'fn get_capability_catalog',
      'struct CapabilityCatalogView',
    ]);
    if (missing.length) add('F3', 'telencephalon/src/api/lobe_manifest.rs', '缺 ' + missing.join(' / '));
    // ⚠️ **目录面不许带那两格** —— 带了就又混成一条路由（混 = 谁说了算没定）。
    const catSection = structBlock(telLobeApi, 'struct CapabilityCatalogView');
    if (hits(catSection, 'defaults') > 0) {
      add('F3', 'telencephalon/src/api/lobe_manifest.rs', '能力目录视图**不许**带 defaults / lobe_defaults 两格');
    }
  }

  // ── F4 继承面 ──────────────────────────────────────────────────────
  {
    if (hits(encSurface, '/model/defaults') === 0) {
      add('F4', 'encephalon/src/surface.rs', '缺 /model/defaults');
    }
    // ⚠️ **按语义切段**（本刀真撞）—— 只判「文件里有这个词元」⇒ ⇒ 后缀
    // 改名（`replace_capability_defaultsX`）**照样命中** ⇒ ⇒ 尺子没有牙
    // ⇒ ⇒ 改成「继承那一格**的函数体里**必须真的调那两个接口」，且**带左
    // 括号**（改名就躲不掉）。
    const inherit = structBlock(encSurface, 'async fn inherit_defaults_to_endbrain');
    const missing = requireAll(inherit, [
      '.replace_capability_defaults(',
      '.replace_lobe_capability_defaults(',
    ]);
    if (missing.length) {
      add('F4', 'encephalon/src/surface.rs', '继承那一格缺 ' + missing.join(' / '));
    }
  }

  // ── F5 校验面（大脑面不许比端脑宽松）────────────────────────────────
  {
    const missing = requireAll(encDefaults, [
      'Capability::parse',
      'unknown capability',
      'unknown lobe',
      'llm per-lobe selection lives on the routing face',
    ]);
    if (missing.length) add('F5', 'encephalon/src/model_defaults.rs', '缺 ' + missing.join(' / '));
  }

  // ── F6 两档面（rerank / embedding 要能被选择）────────────────────────
  {
    if (hits(telManifest, 'Capability::Rerank') === 0 || hits(telManifest, 'Capability::Embedding') === 0) {
      add('F6', 'telencephalon/src/lobes/manifest.rs', 'rerank / embedding 两档不在词表里');
    }
    const perLobe = section(telManifest, 'PER_LOBE_CAPABLE', 'per_lobe_capable(');
    if (hits(perLobe, 'Capability::Rerank') === 0 || hits(perLobe, 'Capability::Embedding') === 0) {
      add('F6', 'telencephalon/src/lobes/manifest.rs', '那两档不在 PER_LOBE_CAPABLE 里（客户端少给一档下拉）');
    }
    const regBacked = section(telManifest, 'REGISTRY_BACKED', 'fn as_str(');
    if (hits(regBacked, 'Capability::Rerank') === 0 || hits(regBacked, 'Capability::Embedding') === 0) {
      add('F6', 'telencephalon/src/lobes/manifest.rs', '那两档不在 REGISTRY_BACKED 里（候选 id 无处可取）');
    }
    // ⚠️ **已注册面那两档要各走自己的注册表**（族标准形状）。
    const missing = requireAll(telLobeApi, [
      'rerank_registry.list_registered()',
      'embedding_registry.list_registered()',
    ]);
    if (missing.length) add('F6', 'telencephalon/src/api/lobe_manifest.rs', '缺 ' + missing.join(' / '));
  }

  // ── F7 槽位面（海马体那两档必选、无回落）──────────────────────────────
  {
    if (hits(telSlots, 'name: "hippocampus"') === 0) {
      add('F7', 'telencephalon/src/lobes/model_slots.rs', '槽位表没有海马体条目');
    }
    const hippo = section(telSlots, 'name: "hippocampus"', 'name: "occipital"');
    if (hits(hippo, 'Capability::Embedding') === 0 || hits(hippo, 'Capability::Rerank') === 0) {
      add('F7', 'telencephalon/src/lobes/model_slots.rs', '海马体那两档（embedding / rerank）不在槽位里');
    }
    // ⚠️ **必选 + 无回落** —— 对话模型给不出向量 ⇒ 「空着由对话模型顶上」在
    // 记忆面**不成立** ⇒ ⇒ 那两档不许有 fallback。
    if (hits(hippo, 'fallback: Some(') > 0) {
      add('F7', 'telencephalon/src/lobes/model_slots.rs', '海马体那两档不许有回落（对话模型给不出向量）');
    }
  }

  // ── F8 客户端面（读大脑面那份、读端脑那份目录）────────────────────────
  {
    const missing = requireAll(mobClient, [
      '/model/defaults',
      '/api/telencephalon/lobes/capability-catalog',
    ]);
    if (missing.length) add('F8', 'shadow-mobile/…/telencephalon_client.dart', '缺 ' + missing.join(' / '));
    const missing2 = requireAll(deskClient, [
      '/model/defaults',
      '/api/telencephalon/lobes/capability-catalog',
    ]);
    if (missing2.length) add('F8', 'shadow-desktop/src/lib/telencephalonClient.ts', '缺 ' + missing2.join(' / '));
    // ⚠️ **两端都不许再打端脑那条已下线的路由**。
    if (hits(mobClient, '/api/telencephalon/lobes/capability-defaults') > 0) {
      add('F8', 'shadow-mobile/…/telencephalon_client.dart', '不许再读写端脑那条 capability-defaults');
    }
    if (hits(deskClient, '/api/telencephalon/lobes/capability-defaults') > 0) {
      add('F8', 'shadow-desktop/src/lib/telencephalonClient.ts', '不许再读写端脑那条 capability-defaults');
    }
    // ⚠️ **移动端不许把默认值与能力目录混成一处读** —— 混了 ⇒ 读到空表。
    const missing3 = requireAll(mobProvider, ['BrainModelDefaultsView']);
    if (missing3.length) add('F8', 'shadow-mobile/lib/providers/brain_model_source_provider.dart', '缺 ' + missing3.join(' / '));
  }

  // ── F9 门禁面（新路由必须在门型表里开口）──────────────────────────────
  {
    // ⚠️ **按行取**（本刀真撞）—— 文件级词元判定量不到「这一条的门型对不对」
    // ⇒ ⇒ 「写门被降级成 open」看不见 ⇒ ⇒ 尺子要钉**那一行**。
    const getGate = policyGate(telPolicy, '/model/defaults', 'GET');
    if (getGate !== 'read') {
      add('F9', 'telencephalon/src/api/door_policy.txt', '/model/defaults 的 GET 那一条必须是读门（现在是 ' + getGate + '）');
    }
    const putGate = policyGate(telPolicy, '/model/defaults', 'PUT');
    if (putGate !== 'admin') {
      add('F9', 'telencephalon/src/api/door_policy.txt', '/model/defaults 的 PUT 那一条必须是 admin 门（现在是 ' + putGate + '）');
    }
  }

  // ── F11 线形面（那份载荷必须是平铺两张表）─────────────────────────────
  //
  // ⚠️ **为什么这一条必须存在**（本刀真撞）：大脑面那份的载荷**曾经**是
  // 「嵌套两层」（`defaults.defaults` / `lobe_models.lobe_models`）⇒ ⇒ 桌面端
  // 发的却是**平铺** ⇒ ⇒ serde **静默丢字段**（没见过的键被忽略）⇒ ⇒ 存进去
  // 是**空表**、而界面说「已应用」（失败长得像成功）⇒ ⇒ 而且 PUT 整份替换
  // ⇒ ⇒ 桌面改一档全局默认会**清空整张逐叶区表**。
  {
    const missing = requireAll(encDefaults, [
      'pub type CapabilityDefaults = BTreeMap<String, String>',
      'pub type LobeCapabilityModels = BTreeMap<String, BTreeMap<String, String>>',
      'pub struct BrainModelDefaultsPatch',
      'pub fn merge',
      'pub defaults: CapabilityDefaults',
      'pub lobe_defaults: LobeCapabilityModels',
    ]);
    if (missing.length) add('F11', 'encephalon/src/model_defaults.rs', '缺 ' + missing.join(' / '));
    // ⚠️ **两端客户端必须发平铺的那一份**（不许再包一层）。
    if (hits(mobClient, "'defaults': {'defaults'") > 0) {
      add('F11', 'shadow-mobile/…/telencephalon_client.dart', '写侧载荷不许再包一层（defaults.defaults）');
    }
    if (hits(mobClient, "'lobe_defaults':") === 0) {
      add('F11', 'shadow-mobile/…/telencephalon_client.dart', '写侧载荷缺 lobe_defaults 那一格');
    }
    if (hits(deskClient, 'defaults: { defaults') > 0) {
      add('F11', 'shadow-desktop/src/lib/telencephalonClient.ts', '写侧载荷不许再包一层（defaults.defaults）');
    }
    if (hits(deskClient, 'lobe_defaults: lobeDefaults') === 0) {
      add('F11', 'shadow-desktop/src/lib/telencephalonClient.ts', '写侧载荷缺 lobe_defaults 那一格');
    }
  }

  // ── F10 装配面（必须挂在三宿主共用的那个入口）─────────────────────────
  {
    const missing = [];
    // ⚠ **不许钉装配函数的名字**（本刀真撞，2026-12-10）—— 兄弟仓把
    // `build_full_app_with_extra` 改名成 `build_full_app_pair` ⇒ ⇒ 钉名字
    // ⇒ ⇒ 一次改名就判红（**假红**：功能没坏，只是换了名）⇒ ⇒ 尺子要钉
    // **「宿主自己的路由交进那张面一起合并」**这件事，不钉函数名。
    //
    // ⚠ **怎么量「交进去了」**：端脑那张面把**整张宿主路由**交进端脑那张面
    // 一起合并 ⇒ ⇒ 门罩**一次**罩住宿主路由 ⇒ ⇒ 新增路由不会裸奔 ⇒ ⇒
    // 尺子看的是**`Some(...)` 里面有没有那张宿主路由**（不是函数名）。
    const someArgs = encSurface
      .split('Some(')
      .slice(1)
      .map((seg) => seg.split(')')[0])
      .join(' | ');
    if (!someArgs.includes('model_defaults_router')) {
      missing.push(
        '大脑那张面没有把宿主自己的路由交进统一入口（⇒ ⇒ 新路由在门罩之外 ⇒ 裸奔）',
      );
    }
    if (missing.length) add('F10', 'encephalon/src/surface.rs', missing.join('；'));
    // ⚠️ **不许只挂在独立服务器那一处** —— 桌面端 / 手机端会 404。
    if (hits(encA2a, '/model/defaults') > 0) {
      add('F10', 'encephalon/src/a2a_server.rs', '那条路由不许只挂在独立服务器这一处（桌面端 / 手机端会 404）');
    }
  }

  // ── F12 音色面（出厂音色表：**有出处** ＋ **列得出清单**）──────────────
  //
  // ⚠️ **为什么这一条必须存在**（2026-11-21 音色刀）：音色这一格的第一段
  // 是**出厂音色表**（synapse）—— 每一枚 id 都要有探针出处 ⇒ ⇒ 表不见了
  // ⇒ ⇒ 两端下拉**空着**而界面不报错（失败长得像成功）。
  {
    const missing = requireAll(synVoices, [
      'pub fn voices_for_model',
      'MINIMAX_SPEECH_VOICES',
    ]);
    if (missing.length) add('F12', 'synapse/src/providers/voices.rs', '缺 ' + missing.join(' / '));
  }
  // ── F13 端到端面（大脑面那条新路由必须有**真 HTTP** 判据）──────────────
  //
  // ⚠️ **为什么这一条必须存在**（2026-11-21）：「默认模型归大脑面」那一刀的
  // 读数停在**编译级 ＋ 台架单测 ＋ 静态闸** ⇒ ⇒ **那条路由一次真 socket
  // 往返都没走过** ⇒ ⇒ 而它正是最容易「每段各自绿、整条不通」的一格：
  // 挂错入口 ⇒ ⇒ 两端 404；线形嵌套 ⇒ ⇒ 静默丢字段；三态写坏别人的表；
  // 门罩把写操作 401 掉 —— ⇒ ⇒ **四段各自都绿**。
  //
  // ⚠️ **CI 不跑 cargo test** ⇒ ⇒ 这条真 HTTP 判据**唯一的守门人就是这道
  // 静态闸** ⇒ ⇒ 它被删 ⇒ ⇒ 没人会发现（失败长得像成功）。
  {
    const missing = requireAll(encHttpTest, [
      'encephalon::surface::build_brain_face',
      'axum::serve',
      '"/model/defaults"',
      'status, 401',
      'status, 404',
      '"lobe_defaults": {}',
      'async fn serve_the_brain_face_for_the_real_clients',
    ]);
    if (missing.length) {
      add('F13', 'encephalon/tests/model_defaults_http.rs', '缺 ' + missing.join(' / '));
    }
    // ⚠️ **长驻那一格必须 opt-in** —— 它要占一个端口、活几分钟 ⇒ ⇒ 全量跑
    // 撞上它 ⇒ ⇒ 那不是判据，是负担。
    if (hits(encHttpTest, '#[ignore') === 0) {
      add('F13', 'encephalon/tests/model_defaults_http.rs', '长驻真脸那一格必须 #[ignore]（不许在 CI 里占端口）');
    }
  }

  // ── F14 真客户端面（两端必须有**真客户端**探针）────────────────────────
  //
  // ⚠️ **为什么这一条必须存在**（2026-11-21）：F13 量的是**服务端**；
  // 而「客户端发的那份载荷真被收下」是**另一段** ⇒ ⇒ 两段各自绿、拼起来
  // 不通（线形差一格、键名差一格、「缺席」被写成「空表」）。
  //
  // ⚠️ **探针必须「跳过」而不是「失败」** —— 没有真服务器时（CI / 全量跑）
  // ⇒ ⇒ 那一格**没量** ⇒ ⇒ 如实跳过；写成失败 ⇒ ⇒ 天天红 ⇒ ⇒ 被人加白
  // ⇒ ⇒ 那一格就永久死了（失败长得像成功）。
  {
    const missing = requireAll(deskLive, [
      'SHADOW_LIVE_BRAIN_URL',
      'TelencephalonClient',
      'getBrainModelDefaults',
      'setBrainModelDefaults',
      'describe.skip',
    ]);
    if (missing.length) {
      add('F14', 'shadow-desktop/src/lib/__tests__/brainModelDefaults.live.test.ts', '缺 ' + missing.join(' / '));
    }
    const missing2 = requireAll(mobLive, [
      'SHADOW_LIVE_BRAIN_URL',
      'TelencephalonClient',
      'getBrainModelDefaults',
      'setBrainModelDefaults',
      'markTestSkipped',
    ]);
    if (missing2.length) {
      add('F14', 'shadow-mobile/test/unit/brain_model_defaults_live_test.dart', '缺 ' + missing2.join(' / '));
    }
  }

  // ── F15 VAD 面（端脑真服务那一档 ＋ 候选 id 走它自己的注册表）────────────
  //
  // ⚠️ **为什么这一条必须存在**（2026-12-07）：neuron 那一侧**真的**有
  // `/v1/audio/vad` ＋ `vad_registry`（Silero VAD ⇒ ⇒ 1.8 MB 权重）⇒ ⇒
  // 端脑的能力词表里那一档从「**词表有、端脑不服务**」变成「**端脑真服务**」
  // ⇒ ⇒ 三件事必须**同时**钉住（少一件 ⇒ ⇒ 客户端那一档就是废的）：
  //   ❶ `neuron_available_capabilities()` 里有 `Capability::Vad`
  //      ⇒ ⇒ 否则端脑对外说「这一档用不了」⇒ ⇒ 客户端把它标成不可用
  //      （失败长得像成功）。
  //   ❷ `REGISTRY_BACKED` 里有 `Capability::Vad`
  //      ⇒ ⇒ 否则客户端那一档**连下拉都没有**（端脑明明能服务它）。
  //   ❸ `registered_engine_ids` 走 `vad_registry.list_registered()`
  //      ⇒ ⇒ 候选 id 必须取自**端脑解析得到的那套命名空间**（目录面那套
  //      端脑解析不到 ⇒ ⇒ 存得进去、用不了）。
  {
    const neuronAvail = structBlock(telManifest, 'pub fn neuron_available_capabilities');
    if (hits(neuronAvail, 'Capability::Vad') === 0) {
      add('F15', 'telencephalon/src/lobes/manifest.rs', 'neuron_available_capabilities 里没有 vad（端脑对外会说这一档用不了）');
    }
    const regBacked = section(telManifest, 'REGISTRY_BACKED', 'fn as_str(');
    if (hits(regBacked, 'Capability::Vad') === 0) {
      add('F15', 'telencephalon/src/lobes/manifest.rs', 'vad 不在 REGISTRY_BACKED 里（客户端那一档连下拉都没有）');
    }
    const missing = requireAll(telLobeApi, ['vad_registry.list_registered()']);
    if (missing.length) {
      add('F15', 'telencephalon/src/api/lobe_manifest.rs', '缺 ' + missing.join(' / '));
    }
  }

  return findings;
}


/** 读一个仓里的文件（读不到 ⇒ 空串 ⇒ 判据自然判红，而不是崩）。 */
function readIn(root, rel) {
  const p = join(root, rel);
  if (!existsSync(p)) return '';
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return '';
  }
}

/** 收集真面各文件。 */
function collect() {
  const tel = sibling(REPO_ROOT, 'telencephalon');
  const enc = sibling(REPO_ROOT, 'encephalon');
  const syn = sibling(REPO_ROOT, 'synapse');
  const sources = {
    telManifest: readIn(tel, 'src/lobes/manifest.rs'),
    telSlots: readIn(tel, 'src/lobes/model_slots.rs'),
    telLobeApi: readIn(tel, 'src/api/lobe_manifest.rs'),
    telPolicy: readIn(tel, 'src/api/door_policy.txt'),
    synVoices: readIn(syn, 'src/providers/voices.rs'),
    encDefaults: readIn(enc, 'src/model_defaults.rs'),
    encSurface: readIn(enc, 'src/surface.rs'),
    encA2a: readIn(enc, 'src/a2a_server.rs'),
    encLib: readIn(enc, 'src/lib.rs'),
    mobClient: readIn(MOBILE_ROOT, 'lib/services/telencephalon/telencephalon_client.dart'),
    mobProvider: readIn(MOBILE_ROOT, 'lib/providers/brain_model_source_provider.dart'),
    deskClient: readIn(DESKTOP_ROOT, 'src/lib/telencephalonClient.ts'),
    encHttpTest: readIn(enc, 'tests/model_defaults_http.rs'),
    deskLive: readIn(DESKTOP_ROOT, 'src/lib/__tests__/brainModelDefaults.live.test.ts'),
    mobLive: readIn(MOBILE_ROOT, 'test/unit/brain_model_defaults_live_test.dart'),
  };
  return { tel, enc, sources };
}

/** 端脑那条 lobe API 的夹具正文（自检与变异共用 ⇒ ⇒ 形状一处）。 */
export function fixtureTelLobeApi() {
  return [
    'pub fn router(state: AppState) -> Router {',
    '    Router::new()',
    '        .route("/api/telencephalon/lobes/capability-catalog", get(get_capability_catalog))',
    '        .with_state(state)',
    '}',
    'async fn get_manifest_list(State(s): State<AppState>) -> impl IntoResponse { Json(s.native_lobes.all_manifests()) }',
    "fn get_capability_catalog(State(s): State<AppState>) -> impl IntoResponse { Json(capability_catalog_view(&s)) }",
    "struct CapabilityCatalogView { capabilities: Vec<&'static str>, voices: BTreeMap<String, Vec<String>> }",
    "fn capability_catalog_view(state: &AppState) -> CapabilityCatalogView { let voices = state.provider_store.as_ref().map(|s| s.voice_catalog()).unwrap_or_default(); CapabilityCatalogView { capabilities: vec![], voices } }",
    "fn registered_engine_ids(state: &AppState, capability: Capability) -> Vec<String> { match capability { Capability::Rerank => neuron_state.rerank_registry.list_registered(), Capability::Embedding => neuron_state.embedding_registry.list_registered(), Capability::Vad => neuron_state.vad_registry.list_registered(), _ => Vec::new() } }",
    '#[tokio::test] async fn the_capability_defaults_route_does_not_come_back() { }',
  ].join(NL);
}

/** 大脑面那份配置模块的夹具正文（自检与变异共用 ⇒ ⇒ 形状一处）。 */
export function fixtureEncDefaults() {
  return [
    'pub struct BrainModelDefaults { pub defaults: CapabilityDefaults, pub lobe_defaults: LobeCapabilityModels, pub tts_voice: Option<String> }',
    'pub type CapabilityDefaults = BTreeMap<String, String>;',
    'pub type LobeCapabilityModels = BTreeMap<String, BTreeMap<String, String>>;',
    'pub struct BrainModelDefaultsPatch { pub defaults: Option<CapabilityDefaults>, pub lobe_defaults: Option<LobeCapabilityModels>, pub tts_voice: Option<Option<String>> }',
    'pub fn merge(c: &BrainModelDefaults, p: &BrainModelDefaultsPatch) -> BrainModelDefaults { if let Some(voice) = &p.tts_voice { c.tts_voice = voice.clone(); } c.clone() }',
    'pub fn validate(d: &BrainModelDefaults) -> Result<(), InvalidDefaults> { let _ = Capability::parse("x"); let _ = "unknown capability"; let _ = "unknown lobe"; let _ = "llm per-lobe selection lives on the routing face"; Ok(()) }',
    'pub fn effective_model(d: &BrainModelDefaults, l: &str, c: &str) -> Option<String> { None }',
    'pub fn persist_to(d: &BrainModelDefaults, p: &Path) -> Result<(), Error> { Ok(()) }',
    'pub fn load_from(p: &Path) -> Result<BrainModelDefaults, Error> { Ok(Default::default()) }',
  ].join(NL);
}

/** 大脑面那张面的夹具正文（自检与变异共用 ⇒ ⇒ 形状一处）。 */
export function fixtureEncSurface() {
  return [
    'let model_defaults_router = model_defaults_router(model_defaults.clone());',
    'let router = telencephalon::api::build_full_app_pair(state, conv, n, h, Some(model_defaults_router));',
    '"/model/defaults"',
    'async fn inherit_defaults_to_endbrain(state: &AppState, body: &BrainModelDefaults) {',
    '    state.lobe_cache.replace_capability_defaults(body.defaults.clone()).await;',
    '    state.lobe_cache.replace_lobe_capability_defaults(body.lobe_defaults.clone()).await;',
    '    state.lobe_cache.set_tts_voice(body.tts_voice.clone()).await;',
    '}',
  ].join(NL);
}

/** 合成夹具（自检用）—— **每一处都要能被判据逮到**。 */
export function fixture(over = {}) {
  const base = {
    telManifest: [
      'pub const PER_LOBE_CAPABLE: [Capability; 8] = [',
      '    Capability::Rerank,',
      '    Capability::Embedding,',
      '];',
      'pub fn per_lobe_capable(&self) -> bool { true }',
      // ⚠️ **VAD 那一档**（F15 的夹具）—— neuron 那条路真的服务它 ⇒ ⇒ 端脑
      // 对外也得说「服务」⇒ ⇒ 少这一行 ⇒ ⇒ F15 立刻红。
      'pub fn neuron_available_capabilities() -> HashSet<Capability> { let mut set = HashSet::new(); set.insert(Capability::Vad); set }',
      'pub const REGISTRY_BACKED: [Capability; 7] = [',
      '    Capability::Rerank,',
      '    Capability::Embedding,',
      '    Capability::Vad,',
      '];',
      "pub fn as_str(self) -> &'static str { \"\" }",
    ].join(NL),
    telSlots: [
      'LobeModelSlots { name: "hippocampus", slots: vec![CapabilityRequirement { capability: Capability::Embedding, required: true, fallback: None }, CapabilityRequirement { capability: Capability::Rerank, required: true, fallback: None }] }',
      'LobeModelSlots { name: "occipital", slots: vec![CapabilityRequirement { capability: Capability::Llm, required: true, fallback: None }] }',
    ].join(NL),
    telLobeApi: fixtureTelLobeApi(),
    telPolicy: ['/model/defaults                                 GET    read', '/model/defaults                                 PUT    admin'].join(NL),
    encDefaults: fixtureEncDefaults(),
    encSurface: fixtureEncSurface(),
    encA2a: '',
    encLib: 'pub mod model_defaults;',
    mobClient: [
      "'/model/defaults'",
      "_get('/api/telencephalon/lobes/capability-catalog')",
      "'defaults': defaults,",
      "'lobe_defaults': {",
    ].join(NL),
    synVoices: [
      'const MINIMAX_SPEECH_VOICES: &[&str] = &["female-shaonv"];',
      "pub fn voices_for_model(model: &str) -> &'static [&'static str] { &[] }",
    ].join(NL),
    mobProvider: 'class BrainModelDefaultsView {}',
    deskClient: [
      "'/model/defaults'",
      "'/api/telencephalon/lobes/capability-catalog'",
      'defaults,',
      'lobe_defaults: lobeDefaults',
    ].join(NL),
    // ⚠️ **真 HTTP 那一格**（F13 的夹具）—— 每个 token 都要能被变异打掉。
    encHttpTest: [
      'let face = encephalon::surface::build_brain_face(options, None, FaceContent::EndbrainOnly).await.unwrap();',
      'tokio::spawn(async move { let _ = axum::serve(listener, face.router).await; });',
      'let (status, body) = read_face(addr, "/model/defaults", true).await;',
      'assert_eq!(status, 401, "读门没钥匙必须是 401");',
      'assert_eq!(status, 404, "旧那条路由必须真下线");',
      'let clear_lobes = json!({ "lobe_defaults": {} });',
      '#[ignore = "长驻真脸"] async fn serve_the_brain_face_for_the_real_clients() { }',
    ].join(NL),
    deskLive: [
      "const LIVE_URL = process.env.SHADOW_LIVE_BRAIN_URL;",
      'const live = LIVE_URL ? describe : describe.skip;',
      'const client = new TelencephalonClient({ baseUrl: LIVE_URL as string });',
      'await client.getBrainModelDefaults();',
      'await client.setBrainModelDefaults({ tts: "x" });',
    ].join(NL),
    mobLive: [
      "final url = Platform.environment['SHADOW_LIVE_BRAIN_URL'];",
      'final client = TelencephalonClient(baseUrl: url);',
      'await client.getBrainModelDefaults();',
      'await client.setBrainModelDefaults({"tts": "x"});',
      'markTestSkipped("没有真服务器");',
    ].join(NL),
    // ⚠️ **音色链那几段**（F12 的夹具）—— 每一段都要能被变异打掉。
  };
  return { ...base, ...over };
}

/** 自检：每条判据一种坏法 ⇒ ⇒ 各自**恰好**命中自己那条。 */
function selfTest() {
  const cases = [
    ['F1', { encLib: '' }],
    // ⚠️ **「加回来」而不是「换掉」** —— 换掉 ⇒ ⇒ 目录面那条路由也消失了 ⇒ ⇒
    // F3 连带红 ⇒ ⇒ 自检量不准「恰好命中自己那条」⇒ ⇒ 「不许回来」的本质是
    // **那条路由又出现了** ⇒ ⇒ 追加一条即可。
    ['F2', { telLobeApi: fixtureTelLobeApi().replace('        .with_state(state)', '        .route("/api/telencephalon/lobes/capability-defaults", get(get_capability_defaults))\n        .with_state(state)') }],
    // ⚠️ **只改那一个结构体** —— 把整个 `telLobeApi` 换掉 ⇒ ⇒ 连带把 F6
    // 要量的 `registered_engine_ids` 也换掉了 ⇒ ⇒ 变异「牵连别的判据」⇒ ⇒
    // 自检就量不准「恰好命中自己那条」。
    ['F3', { telLobeApi: fixtureTelLobeApi().replace('struct CapabilityCatalogView {', 'struct CapabilityCatalogView {\n    defaults: BTreeMap<String, String>,').replace('Vec<&', 'Vec<String> &') }],
    // ⚠️ **只打掉「继承」那一半** —— 整个文件清空 ⇒ ⇒ 连 F10 要的
    // `build_full_app_with_extra` 也一起没了 ⇒ ⇒ 变异「牵连别的判据」⇒ ⇒
    // 自检就量不准「恰好命中自己那条」。
    // ⚠️ **后缀改名**（本刀真撞）—— 文件级词元判定量不到它 ⇒ ⇒ 尺子改成
    // 「继承那一格**的函数体里**必须真的调那两个接口」⇒ ⇒ 改名躲不掉。
    ['F4', { encSurface: fixtureEncSurface().replace('.replace_capability_defaults(', '.replace_capability_defaultsX(') }],
    // ⚠️ **只打掉「校验」那一半** —— 整个函数换掉 ⇒ ⇒ 连 F1 要的
    // `pub fn validate` 也一起没了 ⇒ ⇒ 变异「牵连别的判据」。
    ['F5', { encDefaults: fixtureEncDefaults().replace('Capability::parse', 'not_a_parse').replace('unknown capability', 'nothing').replace('unknown lobe', 'nothing').replace('llm per-lobe selection lives on the routing face', 'nothing') }],
    // ⚠️ **保留 `vad`**（2026-12-07）—— 这一条只打 rerank / embedding 那两档
    // ⇒ ⇒ 整份换掉 ⇒ ⇒ 连 **F15 要的 `vad`** 也一起没了 ⇒ ⇒ 变异「牵连
    // 别的判据」⇒ ⇒ 自检量不准「恰好命中自己那条」。
    ['F6', { telManifest: "pub fn neuron_available_capabilities() -> HashSet<Capability> { let mut set = HashSet::new(); set.insert(Capability::Vad); set } pub const PER_LOBE_CAPABLE: [Capability; 6] = []; pub fn per_lobe_capable(&self) -> bool { true } pub const REGISTRY_BACKED: [Capability; 5] = [Capability::Vad]; pub fn as_str(self) -> &'static str { \"\" }" }],
    ['F7', { telSlots: 'LobeModelSlots { name: "temporal", slots: vec![] }' }],
    // ⚠️ **只打掉 `vad` 那一格**（F15）—— rerank / embedding 两档留着 ⇒ ⇒
    // F6 仍然绿 ⇒ ⇒ 「恰好命中自己那条」量得准。
    ['F15', { telManifest: "pub fn neuron_available_capabilities() -> HashSet<Capability> { let mut set = HashSet::new(); set.insert(Capability::Vad); set } pub const PER_LOBE_CAPABLE: [Capability; 8] = [Capability::Rerank, Capability::Embedding]; pub fn per_lobe_capable(&self) -> bool { true } pub const REGISTRY_BACKED: [Capability; 6] = [Capability::Rerank, Capability::Embedding]; pub fn as_str(self) -> &'static str { \"\" }" }],
    // ⚠️ **只改「目录面那条路由的地址」那一半**（2026-11-20 真撞）—— 若把
    // 整份客户端换成「旧路由」那份 ⇒ ⇒ 连 F11 要的**平铺写侧载荷**也一起
    // 换掉 ⇒ ⇒ 变异「牵连别的判据」⇒ ⇒ 自检就量不准「恰好命中自己那条」。
    ['F8', { mobClient: [
      "_get('/api/telencephalon/lobes/capability-defaults')",
      "_get('/api/telencephalon/lobes/capability-catalog')",
      "'defaults': defaults,",
      "'lobe_defaults': {",
      // ⚠️ **音色第三格保留**（否则 F8 连带红 F12 ⇒ ⇒ 变异「牵连别的
      // 判据」⇒ ⇒ 自检量不准「恰好命中自己那条」）。
      "'tts_voice': ttsVoice.value,",
    ].join(NL) }],
    // ⚠️ **写门被降级成 open**（本刀真撞）—— 文件级词元判定量不到它
    // ⇒ ⇒ 尺子改成按行取。
    ['F9', { telPolicy: '/model/defaults                                 GET    read\n/model/defaults                                 PUT    open' }],
    // ⚠️ **只打掉「装配那一半」** —— 整个文件清空 ⇒ ⇒ 连 F4 要的继承那几行
    // 也一起没了 ⇒ ⇒ 变异「牵连别的判据」。
    // ⚠️ **线形面**（本刀真撞）—— 嵌套两层 ⇒ ⇒ serde 静默丢字段 ⇒ ⇒ 存进去
    // 是空表、界面说改好了 ⇒ ⇒ 尺子钉「平铺两张表」＋「两端客户端同形」。
    ['F11', { encDefaults: fixtureEncDefaults().replace('pub type CapabilityDefaults = BTreeMap<String, String>;', 'pub struct CapabilityDefaults { pub defaults: BTreeMap<String, String> }') }],
    ['F10', { encSurface: fixtureEncSurface().replace('Some(model_defaults_router)', 'None') }],
    // ⚠️ **F12 那一格（音色刀）原来没有自检用例** —— 「每条判据一种坏法」是
    // 这道闸自己的纪律 ⇒ ⇒ 这一刀顺手补上（**不改它的语义**）。
    ['F12', { synVoices: "pub fn voices_for_model(m: &str) -> &'static [&'static str] { &[] }" }],
    // ⚠️ **真 HTTP 判据不许被删**（CI 不跑 cargo test ⇒ ⇒ 这道静态闸是它
    // 唯一的守门人）⇒ ⇒ 删掉它必须红。
    ['F13', { encHttpTest: '' }],
    ['F14', { deskLive: '' }],
  ];
  let failed = 0;
  for (const [rule, over] of cases) {
    const findings = evaluate(fixture(over));
    const hit = findings.filter((f) => f.rule === rule);
    const others = findings.filter((f) => f.rule !== rule);
    if (hit.length === 0) {
      console.log('  ❌ ' + rule + ' 变异**没被逮到**（这条判据钝了）');
      failed++;
    } else if (others.length > 0) {
      console.log('  ⚠️ ' + rule + ' 变异牵连了别的判据：' + others.map((f) => f.rule).join(','));
      failed++;
    } else {
      console.log('  ✅ ' + rule + ' 恰好命中自己那条');
    }
  }
  // ⚠️ **基线必须全绿** —— 夹具本身有问题 ⇒ ⇒ 自检的数字是假的。
  const base = evaluate(fixture());
  if (base.length > 0) {
    console.log('  ❌ 夹具基线不是全绿：' + base.map((f) => f.rule + ' ' + f.file).join(' | '));
    failed++;
  } else {
    console.log('  ✅ 夹具基线全绿');
  }
  const total = cases.length + 1;
  console.log('', (total - failed) + '/' + total + ' 条自检通过');
  return failed === 0;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    console.log('默认模型归大脑面闸 —— 判据自检');
    const ok = selfTest();
    process.exit(ok ? 0 : 1);
  }

  const { tel, enc, sources } = collect();
  if (!existsSync(tel) || !existsSync(enc)) {
    console.log('⚠️ 判不了：兄弟仓没 checkout（telencephalon / encephalon）⇒ ≠ 没问题');
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length === 0) {
    console.log('✅ 默认模型归大脑面闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
    process.exit(0);
  }
  console.log('❌ 默认模型归大脑面闸红：' + findings.length + ' 条');
  for (const f of findings) {
    console.log('  [' + f.rule + '] ' + f.file + ' —— ' + f.detail);
  }
  process.exit(1);
}

if (process.argv[1] && process.argv[1].endsWith('check-brain-model-defaults.mjs')) {
  main();
}