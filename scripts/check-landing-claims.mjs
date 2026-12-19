#!/usr/bin/env node
/**
 * 落地页措辞闸 —— 「对外说的话不许漂」这件事做成尺子
 * ============================================================================
 *
 * ## 它守什么
 *
 * 落地页是**对外**的 ⇒ ⇒ 它说的每一句都是承诺 ⇒ ⇒ 所以它比仓内任何文档都更需要一把尺子。
 * 这道闸守十一族：
 *
 *   **P1 禁语** —— 两条绝对化／不实表述不许出现（逐字钉）：
 *     ❶ 局域网内的「设备自动找到家里那台机器」类表述（那条链 2026-12-04 已整条删除）；
 *     ❷ 绝对化的隐私承诺（「记忆绝不外泄」「绝对安全」这一族）。
 *   **P2 状态标注** —— 每一件**规划中**的能力，页面上必须带「规划中」标签；
 *     每一件**能承诺**的能力，页面上必须带「已具备」标签。
 *   **P3 证据锚** —— 每个对外承诺都要有代码出处（提交 ＋ 文件路径）；
 *     页面上没有出处的能力 ⇒ ⇒ 不许出现在能力清单里。
 *     ⚠️ **这张表与页面上的主张标记、出处表的行，必须是同一集合**
 *     ⇒ ⇒ 页面每枚 `data-claim` 都要在 P3 表里有同一 id 的条目，
 *     且 `evidence` 字段就是出处表那一行的文件路径
 *     ⇒ ⇒ 三处不许各写各的（否则「29 条」这种计数会变成各说各话）。
 *   **P4 零依赖** —— 页面不许有外部 CDN／第三方脚本／埋点（这是对外承诺的一部分）。
 *   **P5 外链白名单** —— 外链只允许 GitHub（下载入口与文档链接）。
 *   **P6 自吹式宣称** —— 页面不许出现「行业领先」「最安全」这一族自吹。
 *   **P7 主线骨架** —— 四个主题（本地优先／隐私与安全／记忆会学习／仿生大脑架构）
 *     必须是页面上真实存在的四节，且首屏导航能点到 ⇒ ⇒ 叙事不许被悄悄换掉。
 *   **P8 出处行的提交号** —— 出处表里**每一行**都必须带一个 7 位以上的十六进制提交号
 *     ⇒ ⇒ 「有出处」不能只是一句话，必须能落到某一次提交上。
 *   **P9 主张 ↔ 出处行绑定** —— 页面上每一枚「已具备」标记（`data-claim`）
 *     必须有一行对应的出处（`data-evidence`），且出处表里不许有没人主张的孤行
 *     ⇒ ⇒ 表与页面不许各写各的。
 *   **P10 主张登记** —— 页面上的每一枚 `data-claim` 都必须在 **P3 主张表**里有
 *     **同 id 的条目**（⇒ ⇒ 一枚没登记的主张不许上页面），且每一行出处必须落在
 *     P3 的某条主张上、**那一行里必须含它自己的 `evidence` 串**
 *     ⇒ ⇒ 「闸里的出处」与「页面那一行写的出处」不许各写各的。
 *   **P11 三处同数** —— **P3 主张表 ⇔ 页面 `data-claim` 的 id 集合 ⇔ 出处表的行**
 *     必须**完全相同**（P9 已把后两端绑在一起；这一族补上**表的那一端**）
 *     ⇒ ⇒ 「N 条＝N 枚＝N 行」由机器判，而不是靠人叙述
 *     ⇒ ⇒ 它抓的是那种「散文里提到了、但既没有标记也没有出处行」的主张
 *     ⇒ ⇒ （P3 看的是**锚点文字**、P9 看的是**标记 ↔ 行** ⇒ ⇒ 那一格只有 P11 管）。
 *
 * ## 为什么禁语要**逐字**钉
 *
 * 措辞是**语义**的近亲，不是同义词 ⇒ ⇒ 「我们不会自动发现」这句话里仍然有「自动发现」
 * ⇒ ⇒ 用户扫一眼会读成「它会自动发现」⇒ ⇒ 所以**不许出现在页面上**（连否定的引述也不许）。
 * ⇒ ⇒ 尺子的判法是**字面计数**（不是正则、不是语义），且**负控必带**（另检一枚已知干净的串，
 *    证明扫描器不是恒零的假读数）。
 *
 * ## 用法
 *
 *   node scripts/check-landing-claims.mjs            # 判
 *   node scripts/check-landing-claims.mjs --self-test # 判据自检（N/N）
 *
 * ## 退出码
 *
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（判据源没读全 ⇒ ≠ 没问题）
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(REPO, 'landing', 'index.html');

/**
 * **P12 架构图不许把已废除的那层画成一层** —— 端脑这一层已于 2026-12-12
 * 废除并并入大脑仓 ⇒ ⇒ 落地页的架构图里**不许**再有一层叫「端脑」。
 *
 * ⚠️ **判据锚在「那一层的标题」上**（第一个 span 之前的部分）⇒ ⇒
 *   「大脑」那一层的**括注**里提到端脑（那是措辞 ⇒ ⇒ 归 B3 文案批次）
 *   **不算**「把已废除的那层画成一层」⇒ ⇒ 两件事不混在一起。
 */
export const ARCH_LAYER_LABEL_RE = /<p class="arch-layer-label"[^>]*>([\s\S]*?)<\/p>/g;

/** 架构图那一层的标题（第一个 span 之前的部分 ⇒ ⇒ 去掉标签、trim）。 */
export function archLayerTitle(labelHtml) {
  const m = String(labelHtml || '').match(/<span[^>]*>/);
  const cut = m ? String(labelHtml).slice(0, m.index) : String(labelHtml);
  return cut.replace(/<[^>]+>/g, '').trim();
}

/**
 * **P12 的豁免表** —— 标题**逐字相等**才放行 ⇒ ⇒ 新加的一层照样判红。
 * ⚠️ **2026-12-15：已清空** —— B3 文案批次完成 ⇒ ⇒ 到期条件已满足 ⇒ ⇒ 撤掉。
 *   （**空表 ≠ 不判** ⇒ ⇒ 判据本体 P12 仍在 ⇒ ⇒ 画一层端脑照样红。）
 */
export const ARCH_LAYER_EXEMPTIONS = [];
/*
 * ⚠️ **为什么撤** —— 原来这里登记着「端脑 / Telencephalon」那一层，
 *   until 写的是「B3 用户可见文案批次完成后删掉这条豁免」
 *   ⇒ ⇒ B3 做完（架构图那一层已并入大脑层 ＋ 落地页文案全清）⇒ ⇒ 这一格自己会红
 *   ⇒ ⇒ **现在撤掉** ⇒ ⇒ 落地页再画一层「端脑」就是真的判红。
 */

/**
 * **P12 的判据本体**（纯函数）—— 架构图里**被画成一层**的那一层。
 *
 * ⚠️ **为什么抽出来**（2026-12-15）：端脑残留闸的 R4 要**真判**这一族
 *   （原来只是「名义委托」⇒ ⇒ 在残留闸里恒真 ⇒ ⇒ 改坏了也不红）
 *   ⇒ ⇒ 判据本体必须是**单一真源** ⇒ ⇒ 抽成函数 ⇒ ⇒ 两边 import 同一份
 *   ⇒ ⇒ 「落地页闸改了、残留闸不知道」这种漂移**不可能发生**。
 * @param {string} html 落地页全文
 * @returns {string[]} 被画成一层的那一层的标题（空数组＝没有）
 */
export function archLayerViolations(html) {
  const out = [];
  for (const m of String(html || '').matchAll(ARCH_LAYER_LABEL_RE)) {
    const title = archLayerTitle(m[1]);
    if (!/端脑|Telencephalon/i.test(title)) continue;
    const exempt = ARCH_LAYER_EXEMPTIONS.find((e) => e.title === title);
    if (exempt) continue;
    out.push(title);
  }
  return out;
}

/** 判据族数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 12;

/**
 * **P1 禁语清单** —— 逐字不许出现。
 * ⚠️ 纪律：这些串**只当判据用**，不许抄进页面文案（连「我们不会……」的引述也不行）。
 */
export const FORBIDDEN_LITERALS = [
  // ❶ 局域网设备自动查找类
  '自动发现',
  '自动查找',
  '自动搜索附近',
  '自动连接附近的',
  // ❷ 绝对化隐私承诺类
  '绝不外泄',
  '绝不泄露',
  '绝对安全',
  '绝对隐私',
  '绝对不会外泄',
  '永远不会泄露',
];

/**
 * **P3 能承诺的主张** —— 每件都要有代码出处。
 * ⚠️ 这张表是「用户故事文档 §一 短文案」的口径同源版 ⇒ ⇒ 两边不许各判各的。
 * ⚠️ 2026-12-11 扩表：落地页主线改成「本地优先／隐私与安全／记忆会学习／仿生大脑架构」
 *    ⇒ ⇒ 四主题各自的主张也进这张表 ⇒ ⇒ **每条新主张都必须有出处，否则不许上页面**。
 */
export const COMMITABLE_CLAIMS = [
  { id: 'model-mirror', label: '模型走国内镜像', anchor: '模型从国内镜像下载', evidence: 'src/models/supported.rs' },
  { id: 'resumable', label: '断点续传', anchor: '断了能续', evidence: 'src/models/resumable.rs' },
  { id: 'sha256', label: '权重 sha256 校验', anchor: 'sha256', evidence: 'scripts/neuron-bundled-models.json' },
  { id: 'brain-address', label: '大脑地址可配可持久化', anchor: '大脑地址', evidence: 'shadow-desktop/src/stores/encephalonStore.ts' },
  { id: 'tenant-bucket', label: '记忆按身份分桶', anchor: '按身份分桶', evidence: 'hippocampus-storage/src/lance/dataset.rs' },
  { id: 'retention', label: '保留期可配可一键清空', anchor: '保留期', evidence: 'scripts/check-memory-retention.mjs' },
  { id: 'zero-trust', label: '零信任承载级实现', anchor: '零信任', evidence: 'src/ziti.rs' },

  // ── 本地优先 ──
  { id: 'local-loopback', label: '大脑默认只听本机回环', anchor: '默认只听本机回环', evidence: 'shadow-desktop/src-tauri/src/encephalon_http.rs' },
  { id: 'local-inference', label: '推理跑在本机引擎上', anchor: '本机引擎', evidence: 'src/llm/llamacpp_runtime.rs' },
  { id: 'local-storage', label: '记忆存在本机盘上', anchor: '本机盘', evidence: 'hippocampus-storage/src/lance/config.rs' },
  { id: 'local-weights', label: '权重落在本机并按 sha256 对账', anchor: 'sha256 对账', evidence: 'scripts/fetch-bundled-models.mjs' },
  { id: 'llm-endpoint', label: '巩固／反思的 LLM 端点优先级', anchor: 'LLM_API_BASE', evidence: 'hippocampus-server/src/lib.rs' },

  // ── 隐私与安全 ──
  { id: 'tenant-isolation', label: '检索按租户隔离过滤', anchor: '按租户隔离', evidence: 'hippocampus-core/src/hybrid_rag/engine.rs' },
  { id: 'door-policy', label: '门型与钥匙纪律', anchor: '门型', evidence: 'src/api/door_policy.txt' },
  { id: 'memory-wipe', label: '一键清空入口', anchor: '一键清空', evidence: '236b160a' },
  { id: 'known-gap-tenant', label: '已知缺口：跨租户回落', anchor: '跨租户回落', evidence: 'hippocampus-server/src/auth.rs' },
  { id: 'known-gap-inject', label: '已知缺口：注入侧无二次过滤', anchor: '二次过滤', evidence: 'src/lobes/mod.rs' },
  { id: 'known-gap-standalone', label: '已知缺口：独立服务器影子锁回落空串', anchor: '影子锁会回落空串', evidence: 'src/a2a_server.rs' },

  // ── 记忆会学习 ──
  { id: 'consolidation', label: '巩固：把攒下的记忆提炼成洞见', anchor: '巩固', evidence: 'hippocampus-core/src/consciousness/consolidate.rs' },
  { id: 'reflection', label: '反思：按问题检索并给出分析', anchor: '反思', evidence: 'hippocampus-core/src/consciousness/reflect.rs' },
  { id: 'observer', label: '观察与摘要', anchor: '观察与摘要', evidence: 'hippocampus-core/src/consciousness/observer.rs' },
  { id: 'graph-link', label: '实体图谱随记忆一起长', anchor: '实体图谱', evidence: 'hippocampus-core/src/extraction/linker.rs' },
  { id: 'ontology-teach', label: '用户亲口传授', anchor: '用户亲口传授', evidence: 'hippocampus-core/src/ontology/teaching.rs' },
  { id: 'flow-learner', label: '工作流从成功轨迹泛化', anchor: '从成功轨迹里泛化', evidence: 'src/flow/learner/mod.rs' },
  { id: 'known-gap-extractor', label: '已知缺口：对话抽取器未接线', anchor: '没有任何调用点', evidence: 'hippocampus-core/src/extraction/extractor.rs' },
  { id: 'memory-layer-surface', label: '记忆层真的被用上', anchor: '记忆层不是摆设', evidence: 'scripts/check-memory-layer-surface.mjs' },

  // ── 仿生大脑架构 ──
  { id: 'lobe-runtime', label: '叶区分工', anchor: '叶区', evidence: 'src/lobes/mod.rs' },
  { id: 'capability-lexicon', label: '能力词表 11 档', anchor: '能力词表', evidence: 'src/lobes/manifest.rs' },
  { id: 'synapse-layer', label: '连接层', anchor: '连接层', evidence: '38c90af' },
];

/**
 * **P2 规划中的几件** —— 用户最想要、但**还没实现** ⇒ ⇒ 页面必须标「规划中」。
 * ⚠️ 判据是「这几件**必须**在页面上出现，且**必须**挨着「规划中」标签」⇒ ⇒
 *    漏标 ⇒ ⇒ 它们会被读成今天的能力 ⇒ ⇒ **失败长得像成功**。
 */
export const PLANNED_ITEMS = [
  { id: 'lan-model', label: '局域网内取模型文件', anchor: '局域网内' },
  { id: 'shared-infer', label: '全家共用一台机器做推理', anchor: '跨网络推理路由' },
  { id: 'public-private', label: '海马体按人分公私区', anchor: '公共记忆区' },
  { id: 'inject-filter', label: '注入侧按可见域二次过滤', anchor: '二次过滤' },
  // 会议接入与纪要（2026-12-19）—— 整条能力尚未实现 ⇒ ⇒ 页面任何一处提到它都必须挨着「规划中」。
  { id: 'meeting-access', label: '会议接入与纪要', anchor: '会议接入' },
];

/** **P4 零依赖** —— 页面不许有这些。 */
export const FORBIDDEN_EXTERNALS = [
  'http://',
  'https://cdn',
  'cdnjs',
  'jsdelivr',
  'unpkg',
  'google-analytics',
  'googletagmanager',
  'gtag(',
  'baidu.com/hm.js',
  'umami',
  'matomo',
  'plausible.io',
];

/** 页面里允许出现的外部域名（只有 GitHub —— 下载入口与文档链接）。 */
const ALLOWED_EXTERNAL_HOSTS = ['github.com', 'www.github.com', 'ibloc.github.io'];

/**
 * **P7 主线骨架** —— 落地页的四个主题，必须真的是四节。
 * ⚠️ 纪律：这一族钉的是**叙事**，不是措辞 ⇒ ⇒ 改标题不改节 ⇒ ⇒ 一样判红。
 */
export const THEME_SECTIONS = [
  { id: 'local-first', label: '本地优先' },
  { id: 'privacy-security', label: '隐私与安全' },
  { id: 'memory-learns', label: '记忆会学习' },
  { id: 'brain-architecture', label: '仿生大脑架构' },
];

/** 字面计数（不用正则 ⇒ ⇒ 落盘链路吃不掉一级反斜杠）。 */
export function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

/**
 * **去掉 HTML 注释** —— 注释**不渲染给读者** ⇒ ⇒ 它不算「页面上写了什么」。
 *
 * ⚠️ **为什么要有这一刀** —— 2026-12-19 加「会议接入」那枚规划中项时，变异演练照出来：
 *   页面里的 `<!-- ── 会议接入与纪要（规划中） ── -->` **一个注释**就把 P2 骗过了
 *   ⇒ ⇒ 页面正文里那一行 h2 的「规划中」标签被删掉，闸**照样绿**
 *   ⇒ ⇒ **失败长得像成功**（尺子被注释钻了空子）。
 * ⇒ ⇒ 锚点、标签窗口、主张标记**一律只在去注释后的正文里找**。
 * ⛔ **P1（禁语）例外**：禁语一个字都不许出现在页面文件里 ⇒ ⇒ 仍然扫**含注释的全文**。
 */
export function stripComments(html) {
  return String(html || '').replace(/<!--[\s\S]*?-->/g, '');
}

/** 读页面。读不到 ⇒ ⇒ 判不了。 */
export function readPage() {
  if (!existsSync(PAGE)) return null;
  return readFileSync(PAGE, 'utf8');
}

/** 出处表那一块（表格没找到 ⇒ ⇒ 返回空串 ⇒ ⇒ P8/P9 自己判红）。 */
export function evidenceBlock(html) {
  const m = html.match(/<table class="evidence-table"[\s\S]*?<\/table>/);
  return m ? m[0] : '';
}

/**
 * 判一组判据（纯函数 ⇒ ⇒ 自检能喂合成夹具）。
 * @param {string} html
 * @returns {{violations:object[], counts:object}}
 */
export function judge(html, claims = COMMITABLE_CLAIMS) {
  const violations = [];
  const counts = {};

  // ⚠️ **判据只看「渲染出来的那一面」** —— 锚点、标签窗口、主张标记都在**去注释后的正文**里找
  //    ⇒ ⇒ 一条写在注释里的「规划中」骗不过 P2（见 stripComments 的自陈）。
  //    ⛔ P1（禁语）**例外**：禁语一个字都不许出现在页面文件里 ⇒ ⇒ 仍扫**含注释的全文**。
  const raw = String(html || '');
  const view = stripComments(raw);

  // P1 禁语（逐字）
  for (const lit of FORBIDDEN_LITERALS) {
    const n = hits(raw, lit);
    counts['p1:' + lit] = n;
    if (n > 0) violations.push({ rule: 'P1', kind: 'forbidden-literal', literal: lit, count: n });
  }

  // P2 状态标注：规划中几件必须挨着「规划中」标签
  for (const item of PLANNED_ITEMS) {
    const at = view.indexOf(item.anchor);
    counts['p2:' + item.id] = at >= 0 ? 1 : 0;
    if (at < 0) {
      violations.push({ rule: 'P2', kind: 'planned-missing', item: item.id, label: item.label });
      continue;
    }
    const window = view.slice(Math.max(0, at - 160), at + 160);
    if (!window.includes('规划中')) {
      violations.push({ rule: 'P2', kind: 'planned-unlabelled', item: item.id, label: item.label });
    }
  }

  // P3 能承诺的事：都要有出处标记（证据表里有它的锚）
  for (const claim of claims) {
    const n = hits(view, claim.anchor);
    counts['p3:' + claim.id] = n;
    if (n === 0) {
      violations.push({ rule: 'P3', kind: 'claim-missing', item: claim.id, label: claim.label });
      continue;
    }
    if (!view.includes(claim.evidence)) {
      violations.push({ rule: 'P3', kind: 'claim-without-evidence', item: claim.id, label: claim.label, evidence: claim.evidence });
    }
  }

  // P4 零依赖：无 CDN ／ 无第三方脚本 ／ 无埋点
  for (const bad of FORBIDDEN_EXTERNALS) {
    const n = hits(html, bad);
    counts['p4:' + bad] = n;
    if (n > 0) violations.push({ rule: 'P4', kind: 'external-dependency', literal: bad, count: n });
  }

  // P5 外链只允许 GitHub（下载入口与文档链接）
  const urls = html.match(/https?:\/\/[^\s"'<>)]+/g) || [];
  const badUrls = urls.filter((u) => {
    const host = u.replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
    return !ALLOWED_EXTERNAL_HOSTS.includes(host);
  });
  counts['p5:external-urls'] = urls.length;
  counts['p5:disallowed-urls'] = badUrls.length;
  for (const u of badUrls) violations.push({ rule: 'P5', kind: 'disallowed-host', url: u });

  // P6 页面里不许出现「零埋点」的**反面**宣称（自相矛盾）
  const selfInflated = ['行业领先', '最安全', '完全安全', '100% 安全', '永不外泄'];
  for (const lit of selfInflated) {
    const n = hits(html, lit);
    counts['p6:' + lit] = n;
    if (n > 0) violations.push({ rule: 'P6', kind: 'inflated-claim', literal: lit, count: n });
  }

  // P7 主线骨架：四个主题必须是四节，且导航能点到
  for (const sec of THEME_SECTIONS) {
    const hasSection = html.includes('id="' + sec.id + '"');
    const hasNav = html.includes('href="#' + sec.id + '"');
    counts['p7:' + sec.id] = hasSection && hasNav ? 1 : 0;
    if (!hasSection) {
      violations.push({ rule: 'P7', kind: 'theme-section-missing', item: sec.id, label: sec.label });
      continue;
    }
    if (!hasNav) {
      violations.push({ rule: 'P7', kind: 'theme-not-linked', item: sec.id, label: sec.label });
    }
  }

  // P8 出处表每一行都必须带一个 7 位以上的十六进制提交号
  const block = evidenceBlock(view);
  counts['p8:evidence-table'] = block ? 1 : 0;
  if (!block) {
    violations.push({ rule: 'P8', kind: 'evidence-table-missing', label: '出处表' });
  } else {
    const rows = block.split('<tr').slice(1).filter((r) => r.indexOf('<th') < 0);
    counts['p8:rows'] = rows.length;
    for (const row of rows) {
      if (!/<code>[0-9a-f]{7,40}<\/code>/.test(row)) {
        violations.push({ rule: 'P8', kind: 'evidence-row-without-commit', label: row.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) });
      }
    }
  }

  // P9 主张 ↔ 出处行绑定：每个 data-claim 要有出处行，且不许有孤行
  const claimIds = new Set();
  for (const m of view.matchAll(/data-claim="([^"]*)"/g)) {
    for (const id of m[1].split(/\s+/)) {
      if (id) claimIds.add(id);
    }
  }
  const evidenceIds = new Set();
  for (const m of block.matchAll(/data-evidence="([^"]*)"/g)) {
    if (m[1]) evidenceIds.add(m[1]);
  }
  counts['p9:claims'] = claimIds.size;
  counts['p9:evidence-rows'] = evidenceIds.size;
  for (const id of claimIds) {
    if (!evidenceIds.has(id)) {
      violations.push({ rule: 'P9', kind: 'claim-without-row', item: id, label: id });
    }
  }
  for (const id of evidenceIds) {
    if (!claimIds.has(id)) {
      violations.push({ rule: 'P9', kind: 'orphan-evidence-row', item: id, label: id });
    }
  }
  // 出处标记只许出现在出处表里；主张标记只许出现在表外（表与页面不许混写）
  const outsideTable = view.split(block).join('');
  for (const m of outsideTable.matchAll(/data-evidence="([^"]*)"/g)) {
    violations.push({ rule: 'P9', kind: 'evidence-marker-outside-table', item: m[1], label: m[1] });
  }
  for (const m of block.matchAll(/data-claim="([^"]*)"/g)) {
    violations.push({ rule: 'P9', kind: 'claim-marker-inside-table', item: m[1], label: m[1] });
  }

  // P10 主张登记：每一枚 data-claim 都要在 P3 表里登记；每一行出处都要含它自己的 evidence 串
  const p3 = new Map(claims.map((c) => [c.id, c]));
  counts['p10:registered-claims'] = claimIds.size;
  counts['p10:p3-claims'] = p3.size;
  for (const id of claimIds) {
    if (!p3.has(id)) {
      violations.push({ rule: 'P10', kind: 'claim-not-registered', item: id, label: id });
    }
  }
  for (const m of block.matchAll(/<tr[^>]*data-evidence="([^"]*)"[\s\S]*?<\/tr>/g)) {
    const id = m[1];
    const claim = p3.get(id);
    if (!claim) {
      violations.push({ rule: 'P10', kind: 'row-not-registered', item: id, label: id });
      continue;
    }
    if (!m[0].includes(claim.evidence)) {
      violations.push({ rule: 'P10', kind: 'evidence-row-mismatch', item: id, label: claim.label, evidence: claim.evidence });
    }
  }

  // P11 三处同数：P3 主张表 ⇔ 页面 data-claim 的 id 集合（P9 已把「页面 ⇔ 出处表」绑死）
  // ⚠️ 只判**表的那一端**（表里有、页面上没有）—— 反向由 P10 管（不许页面有表里没有的）
  //    ⇒ ⇒ 两族合起来 ⇒ ⇒ 三个集合**完全相同**。
  counts['p11:p3-claims'] = p3.size;
  counts['p11:page-claims'] = claimIds.size;
  for (const [id, claim] of p3) {
    if (!claimIds.has(id)) {
      violations.push({ rule: 'P11', kind: 'claim-not-marked', item: id, label: claim.label });
    }
  }

  // P12 架构图那一层：不许再把已废除的「端脑」画成一层
  // ⚠️ **判词本体在 archLayerViolations() 里**（端脑残留闸的 R4 也调它 ⇒ ⇒ 单一真源）
  counts['p12:arch-layers'] = 0;
  for (const m of view.matchAll(ARCH_LAYER_LABEL_RE)) counts['p12:arch-layers'] += 1;
  for (const label of archLayerViolations(html)) {
    violations.push({ rule: 'P12', kind: 'retired-arch-layer', label });
  }

  return { violations, counts };
}

/** 自检：正控（干净页 ⇒ 零违规）＋ 负控（每族各造一个坏样本 ⇒ 必须被抓）。 */
export function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  const prose = [
    '<html><body>',
    '<nav><a href="#local-first">本地优先</a><a href="#privacy-security">隐私</a><a href="#memory-learns">记忆</a><a href="#brain-architecture">架构</a></nav>',
    '<section id="local-first"><p>大脑默认只听本机回环，推理跑在本机引擎上，记忆存在本机盘上。</p>',
    '<section id="privacy-security"><p>记忆按身份分桶，检索按租户隔离；保留期可配，可一键清空；门型表；跨租户回落已知；独立服务器的影子锁会回落空串。</p></section>',
    '<section id="memory-learns"><p>巩固、反思、观察与摘要、实体图谱、用户亲口传授、从成功轨迹里泛化；服务端没有任何调用点。</p></section>',
    '<section id="brain-architecture"><p>叶区分工；能力词表 11 档；连接层。</p></section>',
    '<span class="tag ok">已具备</span>',
    '<span class="tag planned">规划中</span>',
    '<p>模型从国内镜像下载（魔搭优先）· 断了能续 · sha256 校验 · 权重按 sha256 对账</p>',
    '<p>「大脑地址」你自己配，自己记住</p>',
    '<p>记忆层不是摆设</p>',
    '<p>零信任承载级实现已在</p>',
    '<p>LLM_API_BASE ＞ 大脑那张面 ＞ 云端默认</p>',
    '<p>局域网内从家里那台机器取模型文件 <span class="tag planned">规划中</span></p>',
    '<p>跨网络推理路由 <span class="tag planned">规划中</span></p>',
    '<p>公共记忆区／私人记忆区 <span class="tag planned">规划中</span></p>',
    '<p>注入侧还没有二次过滤 <span class="tag planned">规划中</span></p>',
    '<p>会议接入与纪要 <span class="tag planned">规划中</span></p>',
    '<table class="evidence-table"><tbody>',
    '</tbody></table>',
    '<code>src/models/supported.rs</code><code>src/models/resumable.rs</code><code>src/llm/llamacpp_runtime.rs</code>',
    '<code>scripts/neuron-bundled-models.json</code>',
    '<code>shadow-desktop/src/stores/encephalonStore.ts</code>',
    '<code>hippocampus-storage/src/lance/dataset.rs</code>',
    '<code>scripts/check-memory-retention.mjs</code><code>src/ziti.rs</code>',
    '<code>shadow-desktop/src-tauri/src/encephalon_http.rs</code>',
    '<code>hippocampus-storage/src/lance/config.rs</code>',
    '<code>scripts/fetch-bundled-models.mjs</code>',
    '<code>hippocampus-server/src/lib.rs</code>',
    '<code>hippocampus-core/src/hybrid_rag/engine.rs</code>',
    '<code>src/api/door_policy.txt</code>',
    '<code>hippocampus-server/src/auth.rs</code>',
    '<code>hippocampus-core/src/consciousness/consolidate.rs</code>',
    '<code>hippocampus-core/src/consciousness/reflect.rs</code>',
    '<code>hippocampus-core/src/consciousness/observer.rs</code>',
    '<code>hippocampus-core/src/extraction/linker.rs</code>',
    '<code>hippocampus-core/src/ontology/teaching.rs</code>',
    '<code>src/flow/learner/mod.rs</code>',
    '<code>hippocampus-core/src/extraction/extractor.rs</code>',
    '<code>scripts/check-memory-layer-surface.mjs</code>',
    '<code>236b160a</code><code>src/a2a_server.rs</code>',
    '<code>src/lobes/mod.rs</code><code>src/lobes/manifest.rs</code>',
    '<code>38c90af</code>',
    '<a href="https://github.com/iBLOC/shadow">repo</a>',
    '</body></html>',
  ].join('\n');

  // ⚠️ **干净页的「主张标记」与「出处行」由 P3 表生成** —— 夹具不许手写一份会漂的清单
  //    （P11 判的正是「三处同数」⇒ ⇒ 夹具若手写 ⇒ ⇒ 必然与表漂 ⇒ ⇒ 尺子失明）。
  const claimMarkers = COMMITABLE_CLAIMS.map((c) => '<p data-claim="' + c.id + '">已具备的一段</p>').join('\n');
  const evidenceRows = COMMITABLE_CLAIMS.map((c) => '<tr data-evidence="' + c.id + '"><td>一条主张</td><td>仓库 · <code>ed29c917</code></td><td><code>' + c.evidence + '</code></td></tr>').join('\n');
  const clean = prose
    .replace(
      '<table class="evidence-table"><tbody>\n</tbody></table>',
      '<table class="evidence-table"><tbody>\n' + evidenceRows + '\n</tbody></table>'
    ) + '\n' + claimMarkers;

  add('正控：干净页 ⇒ 零违规', () => {
    const v = judge(clean).violations;
    if (v.length) console.error('   [正控失败明细] ' + JSON.stringify(v));
    return v.length === 0;
  });

  add('负控 P1：禁语字面量 ⇒ 判红', () => judge(clean.replace('</body>', '<p>' + FORBIDDEN_LITERALS[0] + '</p></body>')).violations.some((v) => v.rule === 'P1'));
  add('负控 P1：绝对化隐私承诺 ⇒ 判红', () => judge(clean.replace('</body>', '<p>' + FORBIDDEN_LITERALS[FORBIDDEN_LITERALS.length - 1] + '</p></body>')).violations.some((v) => v.rule === 'P1'));
  // ⚠️ 剥**全部**「规划中」标签（含独立那个）⇒ ⇒ 否则邻项标签会落在判据窗口里，
  //    把「这个规划中项没标签」这件事掩盖掉 ⇒ ⇒ **尺子失明**。
  const stripAllPlanned = clean.split('<span class="tag planned">规划中</span>').join('');
  add('负控 P2：规划中项缺标签 ⇒ 判红', () => judge(stripAllPlanned).violations.filter((v) => v.rule === 'P2').length === PLANNED_ITEMS.length);
  // ⚠️ 用 split/join（删**全部**出现）—— 生成式夹具里同一个 evidence 会出现在好几行
  //    ⇒ ⇒ 只删第一处 ⇒ ⇒ 证据还在 ⇒ ⇒ 这条负控会变成假读数。
  add('负控 P3：能力项缺出处 ⇒ 判红', () => judge(clean.split('<code>src/ziti.rs</code>').join('')).violations.some((v) => v.rule === 'P3'));
  add('负控 P4：外部 CDN ⇒ 判红', () => judge(clean.replace('</body>', '<script src="https://cdnjs.cloudflare.com/x.js"></script></body>')).violations.some((v) => v.rule === 'P4'));
  add('负控 P4：埋点 ⇒ 判红', () => judge(clean.replace('</body>', '<script>gtag(\'x\')</script></body>')).violations.some((v) => v.rule === 'P4'));
  add('负控 P5：非 GitHub 外链 ⇒ 判红', () => judge(clean.replace('</body>', '<a href="https://example.com/x">x</a></body>')).violations.some((v) => v.rule === 'P5'));
  add('负控 P6：自吹式宣称 ⇒ 判红', () => judge(clean.replace('</body>', '<p>行业领先</p></body>')).violations.some((v) => v.rule === 'P6'));
  add('负控 P7：主题节缺了 ⇒ 判红', () => judge(clean.replace('id="memory-learns"', 'id="memory-learns-removed"')).violations.some((v) => v.rule === 'P7'));
  add('负控 P7：主题节没有导航入口 ⇒ 判红', () => judge(clean.replace('<a href="#memory-learns">', '<a href="#other">')).violations.some((v) => v.rule === 'P7'));
  add('负控 P8：出处行没有提交号 ⇒ 判红', () => judge(clean.split('<code>ed29c917</code>').join('<code>某个提交</code>')).violations.some((v) => v.rule === 'P8'));
  add('负控 P9：主张没有对应出处行 ⇒ 判红', () => judge(clean.replace(' data-claim="resumable"', '')).violations.some((v) => v.rule === 'P9'));
  add('负控 P9：出处表出现孤行 ⇒ 判红', () => judge(clean.replace(' data-evidence="resumable"', '')).violations.some((v) => v.rule === 'P9'));
  // ⚠️ **P10 的两条负控** —— 判据不许只是注释：注入一枚没登记的主张 ⇒ ⇒ 必须判红。
  add('负控 P10：未在 P3 登记的主张标记 ⇒ 判红', () => judge(clean.replace('</body>', '<p data-claim="zzz-unregistered-claim">未登记的主张</p><table class="evidence-table"><tbody><tr data-evidence="zzz-unregistered-claim"><td>x</td><td>y</td><td><code>ed29c917</code></td></tr></tbody></table></body>')).violations.some((v) => v.rule === 'P10'));
  add('负控 P10：出处行与 P3 的 evidence 不一致 ⇒ 判红', () => judge(clean.replace('<code>src/models/resumable.rs</code></td></tr>', '<code>src/models/somewhere-else.rs</code></td></tr>')).violations.some((v) => v.rule === 'P10'));

  // ⚠️ **P11 的两条负控** —— 「三处同数」必须真的会红，且是**只有它**红。
  // ❶ P3 表多一条、页面上只有散文（既没标记也没出处行）⇒ ⇒ P3／P9／P10 全绿，只有 P11 红。
  const ghost = { id: 'p11-ghost', label: '只在散文里出现的主张', anchor: '幽灵锚点', evidence: 'src/ghost.rs' };
  add('负控 P11：P3 里有、页面上没有主张标记 ⇒ 判红', () => {
    const html = clean.replace('<code>src/ziti.rs</code>', '<code>src/ziti.rs</code><code>src/ghost.rs</code>幽灵锚点');
    const v = judge(html, COMMITABLE_CLAIMS.concat([ghost])).violations;
    return v.some((x) => x.rule === 'P11') && !v.some((x) => x.rule === 'P3' || x.rule === 'P9' || x.rule === 'P10');
  });
  // ❷ 页面与出处表**同步**少一枚 ⇒ ⇒ P9 静默（两边都少）＋ P10 静默 ＋ P3 静默（锚点还在）⇒ ⇒ 只有 P11 红。
  add('负控 P11：页面与出处表同步少一枚 ⇒ 判红', () => {
    const html = clean
      .split('<p data-claim="flow-learner">已具备的一段</p>').join('')
      .replace(/<tr data-evidence="flow-learner">[\s\S]*?<\/tr>\n?/, '');
    const v = judge(html).violations;
    return v.some((x) => x.rule === 'P11') && !v.some((x) => x.rule === 'P3' || x.rule === 'P9' || x.rule === 'P10');
  });

  // ⚠️ **P12 的三条** —— 「端脑」不许再被画成架构图的一层。
  add('负控 P12：架构图里有一层叫「端脑」⇒ 判红', () => {
    const html = clean.replace('</body>', '<p class="arch-layer-label">端脑 / Telencephalon v2</p></body>');
    return judge(html).violations.some((v) => v.rule === 'P12');
  });
  add('负控 P12：豁免表已清空 ⇒ 「端脑」层判红（原豁免到期）', () => {
    if (ARCH_LAYER_EXEMPTIONS.length !== 0) return false;
    const html = clean.replace('</body>', '<p class="arch-layer-label">端脑 / Telencephalon</p></body>');
    return judge(html).violations.some((v) => v.rule === 'P12');
  });
  add('正控 P12：架构图里没有「端脑」⇒ 不判红', () => {
    const html = clean.replace('</body>', '<p class="arch-layer-label">大脑 / Encephalon</p></body>');
    return !judge(html).violations.some((v) => v.rule === 'P12');
  });

  let passed = 0;
  const failed = [];
  for (const c of cases) {
    let ok = false;
    try { ok = !!c.run(); } catch (e) { ok = false; }
    if (ok) passed += 1;
    else failed.push(c.name);
  }
  return { passed, total: cases.length, failed, cases };
}

function main() {
  if (process.argv.includes('--self-test')) {
    const res = selfTest();
    for (const c of res.cases) console.log((res.failed.indexOf(c.name) >= 0 ? '❌ ' : '✔ ') + c.name);
    console.log('✅ 落地页措辞闸自检：' + res.passed + '/' + res.total + ' 条判据');
    if (res.failed.length) {
      console.error('❌ 自检没过：' + res.failed.join('、'));
      process.exit(1);
    }
    process.exit(0);
  }

  const html = readPage();
  if (html == null) {
    console.error('❌ 判不了：读不到 ' + PAGE + ' ⇒ ⇒ 判据源没读全 ≠ 没问题');
    process.exit(2);
  }

  const { violations } = judge(html);
  const byRule = {};
  for (const v of violations) byRule[v.rule] = (byRule[v.rule] || 0) + 1;

  if (violations.length) {
    console.error('❌ 落地页措辞闸红：' + violations.length + ' 条违规（' + RULE_COUNT + ' 族判据）');
    for (const v of violations) {
      console.error('   · [' + v.rule + '] ' + (v.literal ? '「' + v.literal + '」出现 ' + v.count + ' 次' : (v.url ? v.url : (v.label + (v.evidence ? '（缺 ' + v.evidence + '）' : '')))));
    }
    process.exit(1);
  }

  console.log('✅ 落地页措辞闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 族判据（禁语 0 命中 ｜ 规划中项均带标签 ｜ 每条主张有出处 ｜ 零外部依赖 ｜ 四个主题都在 ｜ 出处行都带提交号 ｜ 主张与出处行一一对应 ｜ 三处同数）');
  process.exit(0);
}

// ⚠️ **不许在导入时跑闸** —— 端脑残留闸的 R4 要 **import 这份文件**（拿 P12 的判据本体）
//   ⇒ ⇒ 若不加这道闸 ⇒ ⇒ 「import 一次 = 跑一次闸」⇒ ⇒ 残留闸跑到一半就被退出
//   ⇒ ⇒ main() 只在「**被直接执行**」时才跑。
const isDirectRun = (() => {
  try {
    return resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isDirectRun) process.exit(main());
