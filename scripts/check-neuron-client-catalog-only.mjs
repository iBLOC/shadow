#!/usr/bin/env node
/**
 * 客户端模型面闸 —— 「客户端只消费 neuron 的模型面」这一刀的门面
 * ============================================================================
 *
 * ## 它守的是什么
 *
 * 2026-12-18「让 neuron 成为模型目录与下载的唯一来源」那一刀：**客户端不再
 * 自带本地静态模型表，不再自己实现下载器／删除器** ⇒ ⇒ 两端客户端改成
 * **只调接口**：
 *
 *   · **清单** —— 读 neuron's **支持面**（GET /v1/models/supported）／
 *     **可得面**（GET /v1/models/available）／**源清单面**
 *     （GET /v1/models/sources）／**删除契约面**（GET /v1/models/removal）。
 *   · **下载** —— **发起**（POST /v1/models/pull）＋ **查进度**
 *     （GET /v1/models/pull）两段 ⇒ ⇒ 客户端**不自己下载**、
 *     **不自己算 sha256**、**不自己排源回退**、**不自己判磁盘空间**。
 *   · **删除** —— 调 neuron's **删除面**（POST /v1/models/delete）⇒ ⇒
 *     客户端**不直接删模型文件**。
 *   · **失败分型** —— 按 neuron's failure_kind **分型透出**（空间不足／
 *     网络失败／校验失败／源不可达／其他）⇒ ⇒ 不许合成一句「下载失败」。
 *   · **删除回执三态** —— deleted／not_installed（**幂等成功**）／partial。
 *   · **能力档** —— 由 neuron's 面**派生** ⇒ ⇒ 客户端**不许**写死一份
 *     档表（那会把 neuron's 另外几档**藏起来** —— OCR 那一族尤其致命）。
 *
 * ## 为什么写成闸（而不是写进文档靠自觉）
 *
 * ① 「客户端自带静态表」这件事**编译期抓不到**、**运行期看不出来**
 *    （界面照常有模型 ⇒ 失败长得像成功）⇒ ⇒ 唯一的证据是**形状**。
 * ② 「客户端自己下载」与「客户端自己删」在**功能上都能跑** ⇒ ⇒ 换个
 *    人看不出差别 ⇒ ⇒ 只有源码形状能说清「谁在干这件事」。
 * ③ 「失败分型」被合成一句话 ⇒ ⇒ 界面照常有字 ⇒ ⇒ 编译过、测试过、
 *    只有**逐条分型**才抓得到。
 *
 * ## 十二条
 *
 *   C1  **客户端静态模型表＝零** —— 桌面端那份 AVAILABLE_MODELS 连同
 *       浏览器下载器一并删掉；移动端那份「自持模型表单出厂默认表」**保留**
 *       但**明确降级**为「出厂默认」（不参与目录／下载／删除决策）⇒ ⇒
 *       ⚠️ 缺口已交回 neuron（面里没有 contextWindow／maxOutputTokens
 *       ⇒ ⇒ 整表删掉＝功能损失）。
 *   C2  **客户端不自己下载** —— 零命中 indexedDB／IDBDatabase／
 *       shadow-models ⇒ ⇒ 权重只落在 neuron 管的模型库里。
 *   C3  **客户端不自己算 sha256** —— 零命中 sha256 计算形状 ⇒ ⇒ 校验是
 *       neuron 的事（files[].verified ＋ failure_kind=verification）。
 *   C4  **客户端不自己判磁盘空间** —— 不许本地探测剩余空间（statvfs／
 *       disk_usage／GetDiskFreeSpace）⇒ ⇒ 空间判定读服务端（space_check
 *       ＋ space ＋ verdict）。
 *   C5  **删除＝neuron 的删除面** —— 两端都有 /v1/models/delete；**零
 *       命中**老 registry 面**（DELETE /v1/models/{engine}/{id}）⇒ ⇒ 那一
 *       面**真删目录、但只回 204 无回执**，且「本来就没装」回 **400**
 *       （**不幂等**）⇒ ⇒ 用户删第二次看到的是失败、也拿不到「删了多少／
 *       空间变化」⇒ ⇒ 新面才有三态回执与边界安全闸。
 *   C6  **清单来源＝neuron's 面** —— 两端都读**支持面／可得面／源清单面／
 *       删除契约面** ⇒ ⇒ 客户端**没有第二个真相来源**。
 *   C7  **下载＝发起＋查进度** —— 两端都 POST /v1/models/pull ＋
 *       GET /v1/models/pull ⇒ ⇒ 客户端**不自己下载**。
 *   C8  **失败分型透出** —— 两端都解析 failure_kind ＋ 四类分型都在
 *       客户端 ⇒ ⇒ 空间不足与网络失败**分得开**。
 *   C9  **删除回执三态** —— 两端都解析 outcome ＋ 三态都在客户端 ⇒ ⇒
 *       「本来就没装」是**幂等成功**（不许说成失败）。
 *   C10 **能力档不许写死** —— 桌面端那份六档 MODEL_TYPE_TABS 没了；
 *       档表由**支持面**派生 ⇒ ⇒ neuron's 另外几档**露得出来**。
 *   C11 **不可用原因按 neuron 给的显示** —— 两端都读
 *       unsupported_reason／runtime_only_reason ⇒ ⇒ 「这个模型
 *       下不了」用户看得见**原因**（OCR 那一族尤其）。
 *   C12 **客户端不自己排源回退** —— 两端都把 source **递出去**、都**读**
 *       source_used／fallback_reason ⇒ ⇒ 回退是服务端的行为。
 *
 * ## 用法
 *
 *   node scripts/check-neuron-client-catalog-only.mjs              # 判
 *   node scripts/check-neuron-client-catalog-only.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { stripComments } from './lib/strip-comments.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 12;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 这些 token 里只要缺一个就算「没做到」（**正面**判据用）。 */
function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/**
 * 这些 token 里**出现了**哪个（**负控**用）。
 *
 * ⚠️ **正面与负控不能混用同一个函数** —— 负控若用「缺了哪些」来判 ⇒ ⇒
 *    「客户端**正确地没有**自己下载」反而被判红（缺＝命中）⇒ ⇒ 尺子反过来
 *    指着合规的代码。
 */
function presentAny(src, tokens) {
  return tokens.filter((t) => hits(src, t) > 0);
}

/** 哪些源是 Dart（移动端）⇒ ⇒ 剥注释时要认三引号字符串。 */
const MOBILE_KEYS = new Set([
  'mobileClient',
  'mobileSurface',
  'mobileProvider',
  'mobileSheet',
  'mobileKnownModels',
  'mobileDeleteConfirm',
]);

/**
 * 剥注释 —— **用仓内共享那一份**（scripts/lib/strip-comments.mjs）。
 *
 * ⚠️ **为什么不许自己抄一份**（2026-12-18 实测撞到）：手抄的块注释正则
 *    在移动端那份客户端上**吞掉了 1777 行真代码** —— 第 1054 行那句行
 *    注释里带着一条 /api/soul/ 星号 路径 ⇒ ⇒ 那个星号斜杠被当成**块注释
 *    开头** ⇒ ⇒ 一直到 1777 行之后那句「不是 JSON ⇒ 照旧当失败抛」的块
 *    注释才收尾 ⇒ ⇒ 那一段的判据**全瞎**（假绿）⇒ ⇒ 共享那份**先认行
 *    注释**才认块注释，所以没踩这个坑。
 */
export function codeOf(sources, key) {
  const raw = sources[key] || '';
  return stripComments(raw, { mobile: MOBILE_KEYS.has(key) });
}

/** 两端各自的源分组（判定按**文件**落 ⇒ ⇒ 变异探针才能一条一条隔离）。 */
const DESKTOP_KEYS = [
  'desktopClient',
  'desktopSurface',
  'desktopStore',
  'desktopPage',
  'desktopModelsPage',
  'desktopLocalEngine',
  'desktopCard',
  'desktopTabs',
];
const MOBILE_SRC_KEYS = [
  'mobileClient',
  'mobileSurface',
  'mobileProvider',
  'mobileSheet',
  'mobileKnownModels',
  'mobileDeleteConfirm',
];

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const code = {};
  for (const k of DESKTOP_KEYS.concat(MOBILE_SRC_KEYS)) {
    code[k] = codeOf(sources, k);
  }
  const deskCode = DESKTOP_KEYS.map((k) => code[k]).join(NL);
  const mobCode = MOBILE_SRC_KEYS.map((k) => code[k]).join(NL);
  const allCode = deskCode + NL + mobCode;

  // ---- C1 客户端静态模型表＝零 --------------------------------------
  {
    // ❶ 桌面端那份静态表连同浏览器下载器**整个文件不在了**。
    if (sources.staticServiceExists) {
      add('C1', 'shadow-desktop/src/lib/modelDownloadService.ts',
        '客户端自带的静态模型表 ＋ 浏览器下载器 ＋ IndexedDB 删除器**还在** ⇒ ⇒ 「目录」是客户端抄的、「下载」是客户端下的、「删除」是客户端删的 ⇒ ⇒ 与大脑里真正在跑的那份对不上');
    }
    // ❷ 那份表的**名字**全仓零命中（改名藏起来也不行）。
    const leftovers = presentAny(deskCode, ['AVAILABLE_MODELS', 'getModelDownloadUrl']);
    if (leftovers.length > 0) {
      add('C1', 'shadow-desktop/src/lib/',
        '客户端自带的静态模型表还在（命中：' + leftovers.join('、') + '）⇒ ⇒ 清单有两个来源');
    }
    // ❸ 移动端那份「出厂默认表」必须**明确降级**（标注在文件头）。
    if (!(sources.mobileKnownModels || '').includes('这不是「模型清单」')) {
      add('C1', 'shadow-mobile/lib/services/models/known_models.dart',
        '移动端那份内置种子表**没有标注**它是「表单出厂默认」⇒ ⇒ 后人分不清它是「清单」还是「默认参数」⇒ ⇒ 迟早有人拿它当目录用');
    }
    // ❹ 负控：那份表**不许**碰下载／删除面（它是出厂默认，不是决策源）。
    const knownBad = presentAny(code.mobileKnownModels, [
      '/v1/models/pull',
      '/v1/models/delete',
      'neuronPull',
      'neuronDeleteModel',
    ]);
    if (knownBad.length > 0) {
      add('C1', 'shadow-mobile/lib/services/models/known_models.dart',
        '「出厂默认表」碰了下载／删除面（命中：' + knownBad.join('、') + '）⇒ ⇒ 它成了第二个决策源 ⇒ ⇒ 清单／下载／删除各有各的真相');
    }
  }

  // ---- C2 客户端不自己下载 ------------------------------------------
  {
    const bad = presentAny(allCode, ['indexedDB', 'IDBDatabase', 'shadow-models']);
    if (bad.length > 0) {
      add('C2', '两端客户端',
        '客户端还在浏览器里存／下权重（命中：' + bad.join('、') + '）⇒ ⇒ 权重下了两处（浏览器一份 ＋ neuron 一份）⇒ ⇒ 界面说的「已下载」与盘上的对不上');
    }
    // ⚠️ **正面那一半** —— 纯负控在「掏空」时**不会红**（没代码＝没违规）
    //    ⇒ ⇒ 若只有负控，这一整条在掏空探针里形同虚设 ⇒ ⇒ 必须同时钉住
    //    「下载**走的是** neuron's 下载面」⇒ ⇒ 权重只落在 neuron 管的库里。
    if (hits(code.desktopClient, '/v1/models/pull') === 0) {
      add('C2', 'shadow-desktop/src/lib/encephalonClient.ts',
        '桌面端不走 neuron 的 下载面 ⇒ ⇒ 权重不会落到 neuron 管的模型库里');
    }
    if (hits(code.mobileClient, '/v1/models/pull') === 0) {
      add('C2', 'shadow-mobile/lib/services/encephalon/encephalon_client.dart',
        '移动端不走 neuron 的 下载面 ⇒ ⇒ 权重不会落到 neuron 管的模型库里');
    }
  }

  // ---- C3 客户端不自己算 sha256 --------------------------------------
  {
    // ⚠️ `Sha256(` 带括号 ⇒ ⇒ 只禁「调用」⇒ ⇒ wasmSha256 那种**透传**
    //    neuron's 摘要的字段名不算「客户端自己算」。
    const bad = presentAny(allCode, [
      'crypto.subtle',
      'createHash',
      'sha256.convert',
      'Sha256(',
    ]);
    if (bad.length > 0) {
      add('C3', '两端客户端',
        '客户端自己在算 sha256（命中：' + bad.join('、') + '）⇒ ⇒ 校验是 neuron 的事（files[].verified ＋ failure_kind=verification）⇒ ⇒ 客户端自己算＝自己判＝两处口径');
    }
    // ⚠️ **负控的反面**：客户端**要**读服务端给的校验结论。
    if (hits(allCode, 'verification') === 0) {
      add('C3', '两端客户端',
        '客户端不认 verification 这一类失败 ⇒ ⇒ 「校验失败」与「网络失败」合成一句 ⇒ ⇒ 用户不知道自己该换源还是换网');
    }
  }

  // ---- C4 客户端不自己判磁盘空间 ------------------------------------
  {
    const bad = presentAny(allCode, [
      'statvfs',
      'disk_usage',
      'GetDiskFreeSpace',
      'disk_free',
    ]);
    if (bad.length > 0) {
      add('C4', '两端客户端',
        '客户端自己在探剩余磁盘空间（命中：' + bad.join('、') + '）⇒ ⇒ 空间判定归 neuron（space_check ＋ verdict）⇒ ⇒ 两端口径必然漂（Windows 与 Android 的卷不一样）');
    }
    if (hits(code.desktopClient, 'space_check') === 0) {
      add('C4', 'shadow-desktop/src/lib/encephalonClient.ts',
        '桌面端不读服务端的空间判定 ⇒ ⇒ 「空间不够」只能靠猜 ⇒ ⇒ 失败长得像「下载失败」');
    }
    if (hits(code.mobileClient, 'space_check') === 0) {
      add('C4', 'shadow-mobile/lib/services/encephalon/encephalon_client.dart',
        '移动端不读服务端的空间判定 ⇒ ⇒ 「空间不够」只能靠猜 ⇒ ⇒ 失败长得像「下载失败」');
    }
  }

  // ---- C5 删除＝neuron 的删除面 --------------------------------------
  {
    if (hits(code.desktopClient, '/v1/models/delete') === 0) {
      add('C5', 'shadow-desktop/src/lib/encephalonClient.ts',
        '桌面端没有调 neuron 的删除面 ⇒ ⇒ 删除还在老 registry 面（那一面**真删目录、但只回 204 无回执**，「本来就没装」回 400 ⇒ ⇒ **不幂等**、也拿不到「删了多少／空间变化」）');
    }
    if (hits(code.mobileClient, '/v1/models/delete') === 0) {
      add('C5', 'shadow-mobile/lib/services/encephalon/encephalon_client.dart',
        '移动端没有调 neuron 的删除面 ⇒ ⇒ 删除还在老 registry 面（那一面**真删目录、但只回 204 无回执**，「本来就没装」回 400 ⇒ ⇒ **不幂等**、也拿不到「删了多少／空间变化」）');
    }
    // ⚠️ **负控**：老 registry 面（客户端自己拼路径发 DELETE）不许回来。
    const old = presentAny(allCode, [
      'encodeURIComponent(bareId)',
      'Uri.encodeComponent(engine)',
      '/v1/models/$',
    ]);
    if (old.length > 0) {
      add('C5', '两端客户端',
        '客户端又直接拼老 registry 删除面了（命中：' + old.join('、') + '）⇒ ⇒ 那一面**真删目录、但只回 204 无回执**、「本来就没装」回 400（**不幂等**）⇒ ⇒ 用户删第二次看到的是失败');
    }
  }

  // ---- C6 清单来源＝neuron's 面 --------------------------------------
  {
    for (const pair of [
      ['桌面端', code.desktopClient, 'shadow-desktop/src/lib/encephalonClient.ts'],
      ['移动端', code.mobileClient, 'shadow-mobile/lib/services/encephalon/encephalon_client.dart'],
    ]) {
      const label = pair[0];
      const src = pair[1];
      const where = pair[2];
      const missing = requireAll(src, [
        '/v1/models/supported',
        '/v1/models/available',
        '/v1/models/sources',
        '/v1/models/removal',
      ]);
      if (missing.length > 0) {
        add('C6', where,
          label + '没有读 neuron 的 模型面（缺：' + missing.join('、') + '）⇒ ⇒ 清单来源不是 neuron ⇒ ⇒ 客户端有第二个真相来源');
      }
    }
  }
  // ---- C7 下载＝发起＋查进度 ----------------------------------------
  {
    if (hits(code.desktopClient, '/v1/models/pull') === 0) {
      add('C7', 'shadow-desktop/src/lib/encephalonClient.ts',
        '桌面端不发起下载 ⇒ ⇒ 下载状态没有第一段');
    }
    if (hits(code.desktopStore, 'pullJobs') === 0) {
      add('C7', 'shadow-desktop/src/stores/modelDownloadStore.ts',
        '桌面端不查下载进度 ⇒ ⇒ 下载状态没有第二段 ⇒ ⇒ 界面永远停在「发起中」');
    }
    if (hits(code.mobileClient, '/v1/models/pull') === 0) {
      add('C7', 'shadow-mobile/lib/services/encephalon/encephalon_client.dart',
        '移动端不发起下载 ⇒ ⇒ 下载状态没有第一段');
    }
    if (hits(code.mobileProvider, 'neuronPullJobs') === 0) {
      add('C7', 'shadow-mobile/lib/providers/neuron_pull_provider.dart',
        '移动端不查下载进度 ⇒ ⇒ 下载状态没有第二段 ⇒ ⇒ 界面永远停在「发起中」');
    }
  }

  // ---- C8 失败分型透出 ----------------------------------------------
  {
    if (hits(code.desktopClient, 'failure_kind') === 0) {
      add('C8', 'shadow-desktop/src/lib/encephalonClient.ts',
        '桌面端不解析 failure_kind ⇒ ⇒ 失败分型被合成一句话');
    }
    if (hits(code.mobileClient, 'failure_kind') === 0) {
      add('C8', 'shadow-mobile/lib/services/encephalon/encephalon_client.dart',
        '移动端不解析 failure_kind ⇒ ⇒ 失败分型被合成一句话');
    }
    for (const pair of [
      ['桌面端', code.desktopSurface, 'shadow-desktop/src/lib/neuronModelSurface.ts'],
      ['移动端', code.mobileSurface, 'shadow-mobile/lib/services/models/neuron_model_surface.dart'],
    ]) {
      const label = pair[0];
      const src = pair[1];
      const where = pair[2];
      const missing = requireAll(src, [
        'insufficient_disk_space',
        'network',
        'verification',
        'source_unavailable',
      ]);
      if (missing.length > 0) {
        add('C8', where,
          label + '没有按 neuron 的 failure_kind 分型透出（缺：' + missing.join('、') + '）⇒ ⇒ 「空间不够」与「网络失败」合成一句 ⇒ ⇒ 用户不知道自己该干什么');
      }
    }
    // ⚠️ **界面那一层**：分型得真的被显示出来（不是只在库里躺着）。
    if (hits(code.desktopCard, 'neuronFailureKindLabel') === 0) {
      add('C8', 'shadow-desktop/src/components/models/NeuronCatalogCard.tsx',
        '桌面端任务行不显示失败分型 ⇒ ⇒ 分型解析了却看不见 ⇒ ⇒ 失败长得像成功');
    }
    if (hits(code.mobileSheet, 'neuronFailureKindLabel') === 0) {
      add('C8', 'shadow-mobile/lib/widgets/models/neuron_download_sheet.dart',
        '移动端任务行不显示失败分型 ⇒ ⇒ 分型解析了却看不见 ⇒ ⇒ 失败长得像成功');
    }
  }

  // ---- C9 删除回执三态 ----------------------------------------------
  {
    for (const pair of [
      ['桌面端', code.desktopSurface, 'shadow-desktop/src/lib/neuronModelSurface.ts'],
      ['移动端', code.mobileSurface, 'shadow-mobile/lib/services/models/neuron_model_surface.dart'],
    ]) {
      const label = pair[0];
      const src = pair[1];
      const where = pair[2];
      const missing = requireAll(src, ['outcome', 'deleted', 'not_installed', 'partial']);
      if (missing.length > 0) {
        add('C9', where,
          label + '没有按删除回执三态分型透出（缺：' + missing.join('、') + '）⇒ ⇒ 「本来就没装」（**幂等成功**）被说成失败 ⇒ ⇒ 用户永远删不掉');
      }
    }
    if (hits(code.desktopLocalEngine, 'neuronRemovalOutcomeLabel') === 0) {
      add('C9', 'shadow-desktop/src/components/business/LocalEnginePanel/LocalEnginePanel.tsx',
        '桌面端删除后不显示回执分型 ⇒ ⇒ 「删了一半」被说成「删除失败」⇒ ⇒ 用户没法收场');
    }
    if (hits(code.mobileSheet, 'neuronRemovalOutcomeLabel') === 0) {
      add('C9', 'shadow-mobile/lib/widgets/models/neuron_download_sheet.dart',
        '移动端删除后不显示回执分型 ⇒ ⇒ 「删了一半」被说成「删除失败」⇒ ⇒ 用户没法收场');
    }
  }

  // ---- C10 能力档不许写死 ------------------------------------------
  {
    // ⚠️ **负控**：那份六档硬编码表不许回来（它把 neuron's 另外几档藏了）。
    if (hits(deskCode, 'MODEL_TYPE_TABS') > 0) {
      add('C10', 'shadow-desktop/src/',
        '桌面端那份**写死的**能力档表又回来了 ⇒ ⇒ neuron 的 另外几档（decision／ocr／imagegen／vad／music）被客户端**藏起来** ⇒ ⇒ 用户以为「这产品没有 OCR」');
    }
    const missing = requireAll(deskCode, [
      'modelCapabilityTabs',
      'neuronCapabilityWords',
      '/v1/models/supported',
    ]);
    if (missing.length > 0) {
      add('C10', 'shadow-desktop/src/',
        '桌面端的能力档不由 neuron 的 支持面派生（缺：' + missing.join('、') + '）⇒ ⇒ 档表是客户端自己写的');
    }
    // 移动端：分组本来就按 engine 动态 ⇒ ⇒ 但**不许**再写死一份档名单。
    if (hits(mobCode, 'const kModelTypes') > 0 || hits(mobCode, 'const modelTypes') > 0) {
      add('C10', 'shadow-mobile/lib/',
        '移动端又写死了一份能力档名单 ⇒ ⇒ neuron 的 另外几档被藏起来');
    }
  }

  // ---- C11 不可用原因按 neuron 给的显示 ----------------------------
  {
    for (const pair of [
      ['桌面端', code.desktopClient, 'shadow-desktop/src/lib/encephalonClient.ts'],
      ['移动端', code.mobileClient, 'shadow-mobile/lib/services/encephalon/encephalon_client.dart'],
    ]) {
      const label = pair[0];
      const src = pair[1];
      const where = pair[2];
      const missing = requireAll(src, ['unsupported_reason', 'runtime_only_reason']);
      if (missing.length > 0) {
        add('C11', where,
          label + '没有读 neuron 的「不可用原因」（缺：' + missing.join('、') + '）⇒ ⇒ 「这个模型下不了」用户看不见**为什么** ⇒ ⇒ 会以为「换个 loader 就能跑」');
      }
    }
    if (hits(code.desktopPage, 'neuronUnavailableReason') === 0) {
      add('C11', 'shadow-desktop/src/pages/ModelDownloadPage.tsx',
        '桌面端下载页不显示 neuron 的 给的不可用原因 ⇒ ⇒ 「下不了的那族」只有一句空话');
    }
    if (hits(code.mobileSheet, 'unavailableReason') === 0) {
      add('C11', 'shadow-mobile/lib/widgets/models/neuron_download_sheet.dart',
        '移动端下载页不显示 neuron 的 给的不可用原因 ⇒ ⇒ 「下不了的那族」只有一句空话');
    }
  }

  // ---- C12 客户端不自己排源回退 ------------------------------------
  {
    for (const pair of [
      ['桌面端', code.desktopClient, 'shadow-desktop/src/lib/encephalonClient.ts'],
      ['移动端', code.mobileClient, 'shadow-mobile/lib/services/encephalon/encephalon_client.dart'],
    ]) {
      const label = pair[0];
      const src = pair[1];
      const where = pair[2];
      const missing = requireAll(src, ['source_used', 'fallback_reason']);
      if (missing.length > 0) {
        add('C12', where,
          label + '不读服务端回报的「实际用的源」／「回退原因」（缺：' + missing.join('、') + '）⇒ ⇒ 客户端要么自己排源（两端口径漂）要么只报个错的源');
      }
      if (hits(src, 'source') === 0) {
        add('C12', where, label + '不递 source ⇒ ⇒ 用户点的那一源到不了服务端 ⇒ ⇒ 要么永远走回退、要么根本没法选');
      }
    }
  }

  return findings;
}

/** 读源（读不到 ⇒ 返回 null）。 */
function readSource(...parts) {
  const p = join(REPO_ROOT, ...parts);
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

function collectSources() {
  const s = (p) => readSource(...p);
  const staticServicePath = join(
    REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'modelDownloadService.ts',
  );
  return {
    staticServiceExists: existsSync(staticServicePath),
    desktopClient: s(['shadow-desktop', 'src', 'lib', 'encephalonClient.ts']),
    desktopSurface: s(['shadow-desktop', 'src', 'lib', 'neuronModelSurface.ts']),
    desktopStore: s(['shadow-desktop', 'src', 'stores', 'modelDownloadStore.ts']),
    desktopPage: s(['shadow-desktop', 'src', 'pages', 'ModelDownloadPage.tsx']),
    desktopModelsPage: s(['shadow-desktop', 'src', 'pages', 'ModelsPage.tsx']),
    desktopLocalEngine: s([
      'shadow-desktop', 'src', 'components', 'business', 'LocalEnginePanel',
      'LocalEnginePanel.tsx',
    ]),
    desktopCard: s(['shadow-desktop', 'src', 'components', 'models', 'NeuronCatalogCard.tsx']),
    desktopTabs: s(['shadow-desktop', 'src', 'components', 'models', 'modelCapabilityTabs.tsx']),
    mobileClient: s([
      'shadow-mobile', 'lib', 'services', 'encephalon', 'encephalon_client.dart',
    ]),
    mobileSurface: s([
      'shadow-mobile', 'lib', 'services', 'models', 'neuron_model_surface.dart',
    ]),
    mobileProvider: s(['shadow-mobile', 'lib', 'providers', 'neuron_pull_provider.dart']),
    mobileSheet: s(['shadow-mobile', 'lib', 'widgets', 'models', 'neuron_download_sheet.dart']),
    mobileKnownModels: s(['shadow-mobile', 'lib', 'services', 'models', 'known_models.dart']),
    mobileDeleteConfirm: s([
      'shadow-mobile', 'lib', 'widgets', 'models', 'neuron_delete_confirm.dart',
    ]),
  };
}

/** 哪些源是**必须**读到的（读不到 ⇒ ⇒ 判不了 ⇒ ⇒ 退出码 2）。 */
const REQUIRED = DESKTOP_KEYS.concat(MOBILE_SRC_KEYS);

/** 全部替换（探针要能一次改掉同一 token 的所有出现）。 */
function replaceAll(src, from, to) {
  return src.split(from).join(to);
}

/**
 * 合规夹具（自检用）—— 形状与真源码一致（只保留判据认的那几样）。
 *
 * ⚠️ 每一处都是**真源码里逐字存在的词元** ⇒ ⇒ 夹具绿 ⇒ ⇒ 真源码也绿
 *    （反过来不成立 ⇒ ⇒ 真跑那一遍才是判）。
 */
export function compliantFixture() {
  const faces = [
    '/v1/models/supported',
    '/v1/models/available',
    '/v1/models/sources',
    '/v1/models/removal',
    '/v1/models/delete',
    '/v1/models/pull',
  ].join(NL);
  const kinds = [
    'insufficient_disk_space',
    'network',
    'verification',
    'source_unavailable',
  ].join(NL);
  const outcomes = [
    'outcome',
    'deleted',
    'not_installed',
    'partial',
  ].join(NL);
  const extra = [
    'failure_kind',
    'source_used',
    'fallback_reason',
    'space_check',
    'unsupported_reason',
    'runtime_only_reason',
    'source',
  ].join(NL);
  return {
    staticServiceExists: false,
    desktopClient: [faces, kinds, outcomes, extra].join(NL),
    desktopSurface: [kinds, outcomes].join(NL),
    desktopStore: [faces, extra, 'pullJobs'].join(NL),
    desktopPage: [faces, extra, 'neuronUnavailableReason'].join(NL),
    desktopModelsPage: [faces, extra, 'modelCapabilityTabs', 'neuronCapabilityWords'].join(NL),
    desktopLocalEngine: [faces, extra, 'neuronRemovalOutcomeLabel'].join(NL),
    desktopCard: [faces, extra, 'neuronFailureKindLabel'].join(NL),
    desktopTabs: [faces, extra, 'modelCapabilityTabs'].join(NL),
    mobileClient: [faces, kinds, outcomes, extra].join(NL),
    mobileSurface: [kinds, outcomes].join(NL),
    mobileProvider: [faces, extra, 'neuronPullJobs'].join(NL),
    mobileSheet: [faces, extra, 'neuronFailureKindLabel', 'neuronRemovalOutcomeLabel', 'unavailableReason'].join(NL),
    mobileKnownModels: [
      '// ⚠️⚠️⚠️ **这不是「模型清单」** —— 出厂默认表。',
      'String lookupKnownModel(String modelId) => null;',
    ].join(NL),
    mobileDeleteConfirm: '// 删除面说明。',
  };
}

export function selfTest() {
  const results = [];
  const check = (name, fn) => {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: e.message });
    }
  };
  const assertEq = (a, b, msg) => {
    if (a !== b) throw new Error(msg + '：期望 ' + b + '，实际 ' + a);
  };
  const rulesOf = (sources) => [...new Set(evaluate(sources).map((f) => f.rule))];

  const base = compliantFixture();

  check('合规夹具全绿', () => {
    assertEq(evaluate(base).length, 0, '合规夹具不该有红');
  });

  const mutations = [
    ['C1', (s) => ({ ...s, staticServiceExists: true })],
    ['C1', (s) => ({ ...s, desktopStore: s.desktopStore + NL + 'const AVAILABLE_MODELS = [];' })],
    ['C1', (s) => ({ ...s, mobileKnownModels: replaceAll(s.mobileKnownModels, '这不是「模型清单」', '这是模型清单') })],
    ['C1', (s) => ({ ...s, mobileKnownModels: s.mobileKnownModels + NL + 'const u = "/v1/models/pull";' })],
    ['C2', (s) => ({ ...s, desktopStore: s.desktopStore + NL + 'const db = indexedDB.open("shadow-models");' })],
    ['C3', (s) => ({ ...s, desktopClient: s.desktopClient + NL + 'const h = await crypto.subtle.digest("SHA-256", buf);' })],
    ['C4', (s) => ({ ...s, mobileClient: s.mobileClient + NL + 'final free = statvfs(path);' })],
    ['C5', (s) => ({ ...s, desktopClient: replaceAll(s.desktopClient, '/v1/models/delete', '/v1/models/legacy') })],
    ['C6', (s) => ({ ...s, desktopClient: replaceAll(s.desktopClient, '/v1/models/available', '/v1/models/avail') })],
    ['C7', (s) => ({ ...s, desktopStore: replaceAll(s.desktopStore, 'pullJobs', 'pollingGone') })],
    ['C8', (s) => ({ ...s, desktopSurface: replaceAll(s.desktopSurface, 'insufficient_disk_space', 'disk_full') })],
    ['C9', (s) => ({ ...s, mobileSurface: replaceAll(s.mobileSurface, 'not_installed', 'missing') })],
    ['C10', (s) => ({ ...s, desktopModelsPage: s.desktopModelsPage + NL + 'const MODEL_TYPE_TABS = [{ key: "llm" }];' })],
    ['C11', (s) => ({ ...s, mobileSheet: replaceAll(s.mobileSheet, 'unavailableReason', 'notSupported') })],
    ['C12', (s) => ({ ...s, desktopClient: replaceAll(s.desktopClient, 'source_used', 'used_source') })],
  ];
  for (const pair of mutations) {
    const rule = pair[0];
    const mutate = pair[1];
    check('变异 → 恰好 ' + rule + ' 一条红', () => {
      const reds = rulesOf(mutate(base));
      assertEq(reds.length, 1, '变异应当只红一条判据，实际红了：' + reds.join('、'));
      assertEq(reds[0], rule, '红的判据不对');
    });
  }

  check('判据条数与 RULE_COUNT 一致（尺子自己也要被量）', () => {
    assertEq(RULE_COUNT, 12, 'RULE_COUNT');
    for (const rule of [
      'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11', 'C12',
    ]) {
      const n = mutations.filter((pair) => pair[0] === rule).length;
      if (n < 1) throw new Error(rule + ' 没有变异探针');
    }
  });

  check('掏空探针 ⇒ 判据全红（尺子不是恒绿）', () => {
    const empty = {};
    for (const k of Object.keys(base)) empty[k] = '';
    empty.staticServiceExists = true;
    const reds = new Set(evaluate(empty).map((f) => f.rule));
    assertEq(reds.size, RULE_COUNT, '掏空后每一条判据都该红');
  });

  check('剥注释不许被行注释里的星号斜杠带偏（那一段曾被吞掉 1777 行）', () => {
    const src = { ...base, mobileClient: '// 路径 /api/soul/x 的注释' + NL + 'const u = "/v1/models/pull";' };
    const code = codeOf(src, 'mobileClient');
    if (!code.includes('/v1/models/pull')) {
      throw new Error('行注释里的星号斜杠把后面的真代码吞了 ⇒ ⇒ 那一段的判据全瞎');
    }
  });

  return results;
}
function main() {
  const selfTestMode = process.argv.includes('--self-test');
  if (selfTestMode) {
    const results = selfTest();
    const bad = results.filter((r) => !r.ok);
    for (const r of results) {
      console.log((r.ok ? '✅ ' : '❌ ') + r.name + (r.ok ? '' : ' —— ' + r.error));
    }
    console.log('判据自检：' + (results.length - bad.length) + '/' + results.length);
    process.exit(bad.length === 0 ? 0 : 1);
  }

  const sources = collectSources();
  const missing = REQUIRED.filter((k) => !sources[k]);
  if (missing.length > 0) {
    console.error('判不了：源没读全（缺：' + missing.join('、') + '）⇒ ⇒ ≠ 没问题');
    process.exit(2);
  }

  const findings = evaluate(sources);
  if (findings.length === 0) {
    console.log('✅ 客户端模型面闸：12/12 条判据成立');
    console.log('   · 客户端静态模型表＝零（桌面那份已删；移动那份降级为「出厂默认」）');
    console.log('   · 下载＝发起＋查进度；删除＝neuron 的删除面');
    console.log('   · 失败分型四类、删除回执三态、能力档由支持面派生');
    process.exit(0);
  }
  for (const f of findings) {
    console.error('❌ [' + f.rule + '] ' + f.file);
    console.error('   ' + f.detail);
  }
  console.error('❌ 客户端模型面闸：' + findings.length + ' 条红（判据 12 条）');
  process.exit(1);
}

const invoked = process.argv[1]
  ? pathToFileURL(process.argv[1]).href === import.meta.url
  : false;
if (invoked) main();
