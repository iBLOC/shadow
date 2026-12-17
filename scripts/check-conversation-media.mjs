#!/usr/bin/env node
/**
 * 会话媒体闸 —— 「**图要留在聊天上下文里**」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-12-17 这一刀：用户发的那张图**只活在自己那一轮** ⇒ ⇒ 下一轮
 * 模型看不见它 ⇒ ⇒ 「图发出去了、对话里却没有」⇒ ⇒ **失败长得像成功**。
 *
 * ⇒ 修法是**两端一起**：
 *
 *   · **大脑那一半**：AG-UI 的客户端**每轮重发全量 `messages[]`** ⇒ ⇒
 *     上一轮那张图**还在请求里** ⇒ ⇒ 大脑以前**只取最后一条 user 消息的
 *     附件** ⇒ ⇒ 那张图在这一轮消失 ⇒ ⇒ 现在**整份请求的媒体都收**
 *     （更早的那些**按预算**收：份数 ＋ 字节）；
 *   · **客户端那一半**：大脑的会话记录**只记引用、不记字节**（字节在资料库）
 *     ⇒ ⇒ 下一轮要图 ⇒ ⇒ **客户端再带一次** ⇒ ⇒ 移动端那段对话带过的图
 *     每一轮都跟着走（**只带图**、**有预算**、**换会话就清**）。
 *
 * ⚠️ 为什么要有闸：这条规矩是**跨两仓**的 ⇒ ⇒ 任何一端被拆掉 ⇒ ⇒
 * 编译照样过、两端各自的单测也照样过 ⇒ ⇒ 只有**对账**才抓得到。
 *
 * ## 六条
 *
 *   M1 大脑：媒体取**整份请求**（不许退回「只取最后一条 user 消息」）
 *   M2 大脑：更早的媒体**有预算**（份数 ＋ 字节各一处）—— ⚠️ **认接线**：
 *      那两个预算常量必须在「取历史媒体那个函数体」里**真的被用上**
 *      （定义了却没接上去 ⇒ ⇒ 预算形同虚设 ⇒ ⇒ 整段历史都搬进这一轮）
 *   M3 大脑：会话记录里的**引用去重**（同一张图不许每轮都记一遍）——
 *      ⚠️ **认接线**：那两句必须挂在 `turn.artifact_ids` 上（挂在别人身上
 *      ⇒ ⇒ 去重形同虚设 ⇒ ⇒ 同一张图每一轮都记一遍）
 *   M4 移动端：**再带一次**（带过 ⇒ 下一轮跟着走 ＋ 记住）
 *   M5 移动端：换会话／新对话／清空 ⇒ ⇒ 上一段的图**不属于**下一段
 *   M6 移动端：**只带图**（文本类内联进 prompt ⇒ 每轮都带就顶爆上下文）
 *   M7 桌面端：**再带一次**（前面几轮那几张图 ⇒ ⇒ 这一轮的内容里带上）
 *   M8 桌面端：按 **artifactId 从资料库取回字节**（大脑只记引用 ⇒ ⇒ 得取）
 *   M9 桌面端：同一把尺（**只带图** ／ 排除本轮已带 ／ 份数与字节预算）
 *
 * ## 用法
 *
 *   node scripts/check-conversation-media.mjs              # 判
 *   node scripts/check-conversation-media.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（大脑仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 9;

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
      let idx = -1;
      for (let i = 0; i + 1 < line.length; i++) {
        if (line[i] === '/' && line[i + 1] === '/' && line[i - 1] !== ':') {
          idx = i;
          break;
        }
      }
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/**
 * 取一个**函数体**（从标记到下一个**收口**）—— **认接线不认词元**。
 *
 * ⚠️ **为什么不用固定窗口**：窗口会把下一个函数算进来 ⇒ ⇒ 「缺格」被邻居
 *   喂饱 ⇒ ⇒ 变异零红（这一族的老教训）。
 * ⚠️ **为什么收口要带缩进**：方法在 `impl` 块里（缩进 4）⇒ ⇒ 顶层函数
 *   （缩进 0）收口是另一个 ⇒ ⇒ 不给缩进就会一路切到整个 impl 块的末尾
 *   ⇒ ⇒ 「接线」那一格就松了。
 */
export function fnBody(src, marker, closeIndent = '') {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  const j = src.indexOf(NL + closeIndent + '}', i);
  return j < 0 ? src.slice(i) : src.slice(i, j);
}

/** 判据表：每条 = 「哪一份源」＋「必须有的词元」＋「不许有的词元」＋「最少几次」。 */
export const RULES = [
  {
    id: 'M1',
    key: 'brainAgui',
    file: 'encephalon/src/api/shadow/agui.rs',
    all: ['fn collect_request_media(', 'collect_request_media(inp)?'],
    none: ['let attachments = match last_user {'],
    why: '大脑退回「只取最后一条 user 消息的附件」⇒ ⇒ 上一轮那张图这一轮消失 ⇒ ⇒ 模型看不见它',
  },
  {
    id: 'M2',
    key: 'brainAgui',
    file: 'encephalon/src/api/shadow/agui.rs',
    all: ['MAX_HISTORY_MEDIA_COUNT', 'MAX_HISTORY_MEDIA_BYTES'],
    // ⚠️ **接线那一格**（2026-12-17 那一刀）：光有常量**不够** ⇒ ⇒ 那两个
    //   预算必须在「取历史媒体那个函数体」里**真的被用上** ⇒ ⇒ 否则
    //   「定义了预算却没接线」⇒ ⇒ 预算形同虚设 ⇒ ⇒ 整段历史都搬进这一轮。
    body: {
      marker: 'fn collect_request_media(',
      all: ['MAX_HISTORY_MEDIA_COUNT', 'MAX_HISTORY_MEDIA_BYTES'],
    },
    why: '更早的媒体没有预算 ⇒ ⇒ 整段历史都搬进这一轮 ⇒ ⇒ 请求体顶爆',
  },
  {
    id: 'M3',
    key: 'brainConv',
    file: 'encephalon/src/api/shadow/conversations.rs',
    // ⚠️ **接收者写进词元**：只写 `retain(|id| ...)` ⇒ ⇒ 挂在**别人**身上
    //   也照样绿 ⇒ ⇒ 去重形同虚设。
    all: ['turn.artifact_ids.retain(|id| !known.contains(id))', 'turn.artifact_ids.dedup()'],
    // ⚠️ **接线那一格**：那两句必须在「追加轮次那个方法体」里。
    body: {
      marker: 'pub async fn append(',
      closeIndent: '    ',
      all: ['turn.artifact_ids.retain(|id| !known.contains(id))', 'turn.artifact_ids.dedup()'],
    },
    why: '会话记录里的引用不去重 ⇒ ⇒ 客户端每一轮都带 ⇒ ⇒ 同一张图每一轮都记一遍 ⇒ ⇒ 重开时画很多遍',
  },
  {
    id: 'M7',
    key: 'desktopTurn',
    file: 'shadow-desktop/src/lib/agui/conversationTurn.ts',
    all: ['carriedMedia?: AguiContentPart[]', '(request.carriedMedia ?? [])'],
    why: '桌面端不再带前面几轮的图 ⇒ ⇒ 大脑只记引用、不记字节 ⇒ ⇒ 下一轮的上下文里那张图就没了 ⇒ ⇒ 同一个病的第二个实例（桌面端那一轮只发当前这条 ⇒ ⇒ 脑侧那一刀帮不上它）',
  },
  {
    id: 'M8',
    key: 'desktopPage',
    file: 'shadow-desktop/src/pages/ConversationPage.tsx',
    all: ['collectCarriedMedia({', 'priorImageArtifactIds(', 'documentsClient.download(id)'],
    why: '桌面端不按 artifactId 从资料库取回字节 ⇒ ⇒ 前面几轮那张图取不回来 ⇒ ⇒ 带不了 ⇒ ⇒ 「带」这一格是空的',
  },
  {
    id: 'M9',
    key: 'desktopCarried',
    file: 'shadow-desktop/src/lib/agui/carriedMedia.ts',
    all: ["startsWith('image/')", 'excludeArtifactIds', 'DEFAULT_MAX_CARRIED_COUNT', 'DEFAULT_MAX_CARRIED_BYTES'],
    why: '桌面端这个接缝不只带图 ⇒ ⇒ 文本类附件每一轮都内联进 prompt ⇒ ⇒ 上下文顶爆；或者不排除本轮已带的 ⇒ ⇒ 白跑一趟字节；或者没有预算 ⇒ ⇒ 整段历史都搬进这一轮',
  },
  {
    id: 'M4',
    key: 'mobileChat',
    file: 'shadow-mobile/lib/providers/chat_provider.dart',
    all: ['_conversationMedia.carried(', '_conversationMedia.remember('],
    why: '客户端不再带 ⇒ ⇒ 大脑只记引用、不记字节 ⇒ ⇒ 下一轮的上下文里那张图就没了 ⇒ ⇒ 「图发出去了、对话里却没有」',
  },
  {
    id: 'M5',
    key: 'mobileChat',
    file: 'shadow-mobile/lib/providers/chat_provider.dart',
    count: [['_conversationMedia.clear()', 3]],
    why: '换会话／新对话／清空时不清 ⇒ ⇒ 上一段对话的图跑进下一段 ⇒ ⇒ 上下文里是别的对话的图',
  },
  {
    id: 'M6',
    key: 'mobileMedia',
    file: 'shadow-mobile/lib/services/conversation_media.dart',
    all: ['class ConversationMedia', "startsWith('image/')", 'excludeArtifactIds'],
    why: '这个接缝不只带图 ⇒ ⇒ 文本类附件每一轮都内联进 prompt ⇒ ⇒ 上下文顶爆；或者不排除本轮已带的 ⇒ ⇒ 白跑一趟字节',
  },
];

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  for (const rule of RULES) {
    const src = stripComments(sources[rule.key] || '');
    for (const token of rule.all || []) {
      if (hits(src, token) === 0) {
        findings.push({ rule: rule.id, file: rule.file, detail: '缺：' + token + ' ⇒ ⇒ ' + rule.why });
      }
    }
    for (const token of rule.none || []) {
      if (hits(src, token) > 0) {
        findings.push({ rule: rule.id, file: rule.file, detail: '还在：' + token + ' ⇒ ⇒ ' + rule.why });
      }
    }
    for (const [token, min] of rule.count || []) {
      const n = hits(src, token);
      if (n < min) {
        findings.push({ rule: rule.id, file: rule.file, detail: token + ' 只出现 ' + n + ' 次（要 ≥ ' + min + '）⇒ ⇒ ' + rule.why });
      }
    }
    // ⚠️ **接线那一格**（2026-12-17 那一刀）：词元在**整份文件**里出现
    //   ≠ 那个东西**被用上了** ⇒ ⇒ 认「那个函数体里有没有它」。
    if (rule.body) {
      const b = fnBody(src, rule.body.marker, rule.body.closeIndent || '');
      if (!b) {
        findings.push({ rule: rule.id, file: rule.file, detail: '找不到 ' + rule.body.marker + ' 那个函数 ⇒ ⇒ ' + rule.why });
      } else {
        for (const token of rule.body.all || []) {
          if (hits(b, token) === 0) {
            findings.push({ rule: rule.id, file: rule.file, detail: '那个函数体里没用到 ' + token + ' ⇒ ⇒ 定义了却没接线 ⇒ ⇒ ' + rule.why });
          }
        }
      }
    }
  }
  return findings;
}

/** 好夹具：每个判据要的词元都在 ⇒ ⇒ 零违规。 */
function goodSources() {
  return {
    // ⚠️ **常量定义在函数体之外**（跟真码同形）⇒ ⇒ 否则「函数体里有没有它」
    //   那一格会被定义本身喂饱 ⇒ ⇒ 变异零红。
    brainAgui: [
      'pub(super) const MAX_HISTORY_MEDIA_COUNT: usize = 4;',
      'pub(super) const MAX_HISTORY_MEDIA_BYTES: usize = 8 * 1024 * 1024;',
      'fn collect_request_media(inp: &RunAgentInputLite) -> Result<Vec<Attachment>, String> {',
      '  let mut budget = MAX_HISTORY_MEDIA_BYTES;',
      '  if count >= MAX_HISTORY_MEDIA_COUNT.min(room) {',
      '  }',
      '}',
      'let attachments = collect_request_media(inp)?;',
    ].join(NL),
    // ⚠️ **那两句在「追加轮次那个方法体」里**（收口缩进 4，跟真码同形）。
    brainConv: [
      '    pub async fn append(&self, id: &str, turn: ConversationTurn) -> Option<Conversation> {',
      '        let mut turn = turn;',
      '        turn.artifact_ids.retain(|id| !known.contains(id));',
      '        turn.artifact_ids.dedup();',
      '    }',
    ].join(NL),
    mobileChat: [
      '_conversationMedia.carried(excludeArtifactIds: sentArtifactIds),',
      '_conversationMedia.remember(payloads);',
      '_conversationMedia.clear();',
      '_conversationMedia.clear();',
      '_conversationMedia.clear();',
    ].join(NL),
    mobileMedia: [
      'class ConversationMedia {',
      "if (!mime.startsWith('image/')) continue;",
      'Set<String> excludeArtifactIds = const <String>{};',
    ].join(NL),
    desktopTurn: [
      'carriedMedia?: AguiContentPart[];',
      '...(request.carriedMedia ?? []),',
    ].join(NL),
    desktopPage: [
      'const carriedMedia = await collectCarriedMedia({',
      'artifactIds: priorImageArtifactIds(',
      'const content = await documentsClient.download(id);',
    ].join(NL),
    desktopCarried: [
      "if (!mime.startsWith('image/')) continue;",
      'const exclude = new Set(opts.excludeArtifactIds ?? []);',
      'export const DEFAULT_MAX_CARRIED_COUNT = 3;',
      'export const DEFAULT_MAX_CARRIED_BYTES = 8 * 1024 * 1024;',
    ].join(NL),
  };
}

/** 判据自检：好夹具绿、坏夹具红 ⇒ ⇒ 尺子自己有牙。 */
export function selfTest() {
  const cases = [
    {
      name: '大脑退回「只取最后一条 user 消息」⇒ M1 红',
      mutate: (s) => { s.brainAgui = 'let attachments = match last_user {'; return s; },
      expect: 'M1',
    },
    {
      name: '客户端不再带图 ⇒ M4 红',
      mutate: (s) => { s.mobileChat = ''; return s; },
      expect: 'M4',
    },
    {
      name: '换会话不清 ⇒ M5 红',
      mutate: (s) => { s.mobileChat = s.mobileChat.split('_conversationMedia.clear();').join(''); return s; },
      expect: 'M5',
    },
    {
      name: '这个接缝什么都带 ⇒ M6 红',
      mutate: (s) => { s.mobileMedia = 'class ConversationMedia {}'; return s; },
      expect: 'M6',
    },
    {
      name: '预算定义了却没接线（字节那一档被内联）⇒ M2 红',
      mutate: (s) => {
        s.brainAgui = s.brainAgui.replace(
          '  let mut budget = MAX_HISTORY_MEDIA_BYTES;',
          '  let mut budget = 8 * 1024 * 1024;',
        );
        return s;
      },
      expect: 'M2',
    },
    {
      name: '预算定义了却没接线（份数那一档被摘掉）⇒ M2 红',
      mutate: (s) => {
        s.brainAgui = s.brainAgui.replace(
          'if count >= MAX_HISTORY_MEDIA_COUNT.min(room) {',
          'if count >= room {',
        );
        return s;
      },
      expect: 'M2',
    },
    {
      name: '去重挂到了别人身上 ⇒ M3 红',
      mutate: (s) => {
        s.brainConv = s.brainConv.replace(
          'turn.artifact_ids.retain(|id| !known.contains(id));',
          'other.artifact_ids.retain(|id| !known.contains(id));',
        );
        return s;
      },
      expect: 'M3',
    },
    {
      name: '去重那两句彻底没了 ⇒ M3 红',
      mutate: (s) => {
        s.brainConv = s.brainConv
          .split(NL)
          .filter((line) => !line.includes('turn.artifact_ids.'))
          .join(NL);
        return s;
      },
      expect: 'M3',
    },
    {
      name: '桌面端不再带前面几轮的图 ⇒ M7 红',
      mutate: (s) => { s.desktopTurn = ''; return s; },
      expect: 'M7',
    },
    {
      name: '桌面端不按引用取回字节 ⇒ M8 红',
      mutate: (s) => { s.desktopPage = 'const carriedMedia = await collectCarriedMedia({'; return s; },
      expect: 'M8',
    },
    {
      name: '桌面端这个接缝什么都带 ⇒ M9 红',
      mutate: (s) => { s.desktopCarried = 'export const DEFAULT_MAX_CARRIED_COUNT = 3;'; return s; },
      expect: 'M9',
    },
  ];
  let pass = 0;
  const base = goodSources();
  const baseFindings = evaluate(base);
  if (baseFindings.length !== 0) {
    console.log('✗ 好夹具竟然有违规（尺子本身有问题）：' + JSON.stringify(baseFindings));
    return 0;
  }
  pass += 1;
  console.log('✓ 好夹具零违规');
  for (const c of cases) {
    const findings = evaluate(c.mutate(goodSources()));
    const hit = findings.some((f) => f.rule === c.expect);
    if (hit) {
      pass += 1;
      console.log('✓ ' + c.name);
    } else {
      console.log('✗ ' + c.name + '（没抓到 ⇒ ⇒ 这条判据没牙）');
    }
  }
  const total = cases.length + 1;
  console.log('⇒ ⇒ 判据自检：' + pass + '/' + total);
  return pass === total ? 0 : 1;
}

/** 读源（大脑仓是兄弟仓 ⇒ ⇒ 没 checkout ⇒ 判不了，不是绿）。 */
function readSources() {
  const mobile = join(REPO_ROOT, 'shadow-mobile');
  // ⚠️ **允许指到别处**：大脑仓那一半此刻在**隔离工作树**里（主检出还没合）
  //   ⇒ ⇒ 没有这个口子就只读得到主检出 ⇒ ⇒ 判据读的是**旧码** ⇒ ⇒ 假红。
  const override = process.env.SHADOW_SIBLING_ENCEPHALON;
  const brainRoot =
    override && existsSync(override)
      ? override
      : sibling(REPO_ROOT, 'encephalon');
  const files = {
    brainAgui: join(brainRoot || '', 'src', 'api', 'shadow', 'agui.rs'),
    brainConv: join(brainRoot || '', 'src', 'api', 'shadow', 'conversations.rs'),
    mobileChat: join(mobile, 'lib', 'providers', 'chat_provider.dart'),
    mobileMedia: join(mobile, 'lib', 'services', 'conversation_media.dart'),
    desktopTurn: join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'agui', 'conversationTurn.ts'),
    desktopCarried: join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'agui', 'carriedMedia.ts'),
    desktopPage: join(REPO_ROOT, 'shadow-desktop', 'src', 'pages', 'ConversationPage.tsx'),
  };
  for (const [key, path] of Object.entries(files)) {
    if (!existsSync(path)) {
      return { error: '读不到 ' + key + '：' + path + ' ⇒ ⇒ 判不了（≠ 没问题）' };
    }
  }
  const sources = {};
  for (const [key, path] of Object.entries(files)) {
    sources[key] = readFileSync(path, 'utf8');
  }
  return { sources };
}

/**
 * 跑一遍（判 or 自检）。
 *
 * ⚠️ **被 import 时不跑**（2026-12-17 那一刀）：自检探针要拿真文件做
 *   **反向验证**（「旧判据在同样的变异下是不是照样绿」）⇒ ⇒ import 就跑
 *   ⇒ ⇒ `process.exit` 把探针**静默吞掉**（读起来像「探针没输出」）
 *   ⇒ ⇒ 与记账闸 `check-bookkeeping.mjs` 同一路数。
 */
function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest());
  }
  const { sources, error } = readSources();
  if (error) {
    console.log('⇒ ⇒ ⚠️ ' + error);
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length === 0) {
    console.log('⇒ ⇒ 会话媒体闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
    process.exit(0);
  }
  for (const f of findings) {
    console.log('❌ [' + f.rule + '] ' + f.file + ' ⇒ ⇒ ' + f.detail);
  }
  console.log('⇒ ⇒ 共 ' + findings.length + ' 条违规');
  process.exit(1);
}

// 被 import 时不判、不 exit（自检探针要拿真文件做反向验证）。
const isDirectRun =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) main();
