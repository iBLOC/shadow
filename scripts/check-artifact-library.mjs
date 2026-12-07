#!/usr/bin/env node
/**
 * 资料库闸 —— 「**聊天里生成的产物归档进资料库**」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * `generate_image` / `generate_video` 的产物**当场归档**进海马体文档面
 * （`kind=artifact`）⇒ 资料库列得出来、**重开会话**时聊天里那张图按引用
 * 取回字节重画。整条链最容易断成「**每段各自绿、整条不通**」：
 *
 *   · 生成时归档了（文档面有那条），
 *   · 但回传载荷没带引用 ⇒ 端脑落账的轮文本里没有 id
 *   · ⇒ 重开会话时客户端解析不出引用 ⇒ 图片又只剩一句 report 文本
 *   · —— 而且没有任何一处报错（失败长得像成功那一族）。
 *
 * ⇒ ⇒ 所以判据量的是**端到端那一段**：归档 → 引用进回传 → 落账 →
 * 解析回来 → 按引用取字节，五格一环扣一环。
 *
 * ## 十一条
 *
 *   F1 回传面：两端 `pickReportPayload` 把 `artifacts` 引用跟着 report
 *      一起交出去（只有 id／mime／名字，几十字节）
 *   F2 负控：回传段里 **b64 零命中** —— 引用清单永无 base64（它进模型
 *      上下文、也落进会话历史）
 *   F3 图片归档：两端 generate_image 拿到图**当场**上传文档面
 *      （`kind=artifact`、text=prompt）；失败如实标注不掩盖生成成功
 *   F4 视频归档：两端**先下载再归档**（上游 CDN 链接有时效，过期取不回）
 *   F5 重开重建：移动端把 `[tool_result]` 轮文本解析回来、重建按引用取
 *      字节的工具卡（没有引用 ⇒ null，照旧画文本泡 —— 不硬画）
 *   F6 文档面契约：上传是**裸字节**（不是 JSON）、删除回 snake_case
 *      三件事实、资料库只收 `kind=artifact`
 *   F7 **承重墙（端脑那一格）**：端脑把回传的 `result` Value **逐字**落进
 *      `[tool_result]` 轮文本的那条测试不许被删（整条链压在它上面）
 *   F8 端脑 blob 默认注入：内嵌形态下没有 `BLOB_BACKEND` ⇒ Fs
 *      `<dataDir>/blobs`（否则手机上文档面整条 503，归档是死的）
 *   F9 **桌面端那一半（渲染）**：桌面端按 `artifactId` 从资料库取回字节重画
 *      （孪生：`artifactImageRefsOf` ＋ `ArtifactImageTile` ＋ 卡片真的挂上）
 *      —— 以前桌面端**只认 base64** ⇒ ⇒ 重开之后那张图**取不回来**
 *   F10 **桌面端那一半（写盘）**：会话历史写进 localStorage 时把**图片字节换成
 *      引用**（只换**有归档**的）⇒ ⇒ 一张 base64 撑不爆约 5MB 的配额
 *      ⇒ ⇒ 那一轮**存得下来** ⇒ ⇒ 重开之后历史还在
 *   F11 **历史物理引擎（桌面端 Tauri）**：Tauri 下历史落**文件**
 *      （`conversation_history_read/write`，NotFound⇒None、原子写）；
 *      localStorage 退居 **web/dev 回落 ＋ 迁移源**（文件还没有时读它，
 *      写成功后请出去）；异步写盘错误仍要说给界面听（`onStorageError`）
 *
 * ## 用法
 *
 *   node scripts/check-artifact-library.mjs              # 判
 *   node scripts/check-artifact-library.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（端脑仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 11;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/**
 * 去注释 —— **按语言分档，逐文件剥**（家法两道，都是真撞过的）：
 * · Dart **只剥行注释**（块注释正则会从文档注释里的字面量一路吞到下一个
 *   结束符 ⇒ 跨文件吞掉代码 ⇒ 尺子钝了）；
 * · TS/Rust 剥行 ＋ 块。
 */
export function stripComments(src, lang) {
  const noBlock =
    lang === 'dart' ? src : src.replace(/\/\*[\s\S]*?\*\//g, ' ');
  return noBlock
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** 一条判据 = 一组必须都在的词元。 */
function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/** 取一段代码（从 `from` 到 `to` 之前）⇒ ⇒ **按段切开**，不裸搜。 */
function section(src, from, to) {
  const start = src.indexOf(from);
  if (start < 0) return '';
  const rest = src.slice(start + from.length);
  const end = to ? rest.indexOf(to) : -1;
  return end < 0 ? rest : rest.slice(0, end);
}

/** pickReportPayload 函数体（两端同名同责 ⇒ 同一个切法）。 */
function pickReportSection(code) {
  return section(code, 'pickReportPayload', NL + '}');
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  // ⚠️ **判据只认代码** —— 注释里出现同一个字面量会把「代码真的没了」
  // 盖住（真撞过：模块文档里写着同一条 URL，代码改了闸照样绿）。
  const mobRegistry = stripComments(sources.mobileRegistry || '', 'dart');
  const mobChat = stripComments(sources.mobileChatProvider || '', 'dart');
  const mobDocs = stripComments(sources.mobileDocuments || '', 'dart');
  const mobCard = stripComments(sources.mobileCard || '', 'dart');
  const mobLibrary = stripComments(sources.mobileLibrary || '', 'dart');
  const deskTools = stripComments(sources.desktopTools || '', 'ts');
  const deskDocs = stripComments(sources.desktopDocuments || '', 'ts');
  const deskCard = stripComments(sources.desktopCard || '', 'ts');
  const deskTile = stripComments(sources.desktopArtifactTile || '', 'ts');
  const deskStore = stripComments(sources.desktopStore || '', 'ts');
  const deskStorage = stripComments(sources.desktopStorage || '', 'ts');
  const deskHistoryRust = stripComments(sources.deskHistoryRust || '', 'rust');
  const deskLibRs = stripComments(sources.desktopLibRs || '', 'rust');
  const brainBoot = stripComments(sources.brainBoot || '', 'rust');
  const brainTest = stripComments(sources.brainToolResultsTest || '', 'rust');

  // ---- F1 回传面：引用跟着 report 一起出去（两端） ----
  {
    const problems = [];
    for (const [label, code, srcKey] of [
      ['移动端', mobRegistry, 'mobileRegistry'],
      ['桌面端', deskTools, 'desktopTools'],
    ]) {
      const seg = pickReportSection(code);
      if (!seg) {
        problems.push(label + '找不到 pickReportPayload（回传面整个没了）');
        continue;
      }
      if (hits(seg, 'artifacts') === 0) {
        problems.push(label + '的回传载荷不带 artifacts 引用 ⇒ 重开取不回');
      }
      if (hits(seg, 'artifactRefsOf') === 0) {
        problems.push(label + '的回传面没有抽引用（artifactRefsOf）');
      }
    }
    if (problems.length) add('F1', 'pickReportPayload（两端）', problems.join('；'));
  }

  // ---- F2 负控：回传段永无 b64 ----
  {
    const problems = [];
    for (const [label, code] of [
      ['移动端', mobRegistry],
      ['桌面端', deskTools],
    ]) {
      const seg = pickReportSection(code);
      if (!seg) continue; // F1 已经红过，这里不重复数
      if (hits(seg, 'b64') > 0) {
        problems.push(label + '的回传载荷里出现了 b64（引用清单永无 base64）');
      }
    }
    if (problems.length) add('F2', 'pickReportPayload（两端）', problems.join('；'));
  }

  // ---- F3 图片归档：当场上传 kind=artifact（两端） ----
  {
    const problems = [];
    // 移动端：generate_image 的 execute 里调 archiveImage ＋ 结果带 artifacts
    const seg = section(mobRegistry, "name: 'generate_image'", "name: 'generate_video'");
    if (!seg) {
      problems.push('移动端找不到 generate_image 工具定义');
    } else {
      if (hits(seg, 'archiveImage') === 0) problems.push('移动端的 generate_image 不归档（缺 archiveImage 调用）');
      if (hits(seg, "'artifactId'") === 0) problems.push('移动端的结果图片不带 artifactId');
      if (hits(seg, "'archiveErrorText'") === 0) problems.push('移动端归档失败不标注（archiveErrorText）');
    }
    // 桌面端：同一件事的 TS 形状
    const dseg = section(deskTools, "name: 'generate_image'", "name: 'generate_video'");
    if (!dseg) {
      problems.push('桌面端找不到 generate_image 工具定义');
    } else {
      if (hits(dseg, 'documentsClient.upload') === 0) problems.push('桌面端的 generate_image 不归档（缺 documentsClient.upload）');
      if (hits(dseg, "kind: 'artifact'") === 0) problems.push('桌面端的上传不带 kind=artifact');
      if (hits(dseg, 'archiveErrorText') === 0) problems.push('桌面端归档失败不标注（archiveErrorText）');
    }
    if (problems.length) add('F3', 'generate_image（两端）', problems.join('；'));
  }

  // ---- F4 视频归档：先下载再归档（两端） ----
  {
    const problems = [];
    if (hits(mobRegistry, 'archiveVideoIfNeeded') === 0) {
      problems.push('移动端没有视频归档那一半（archiveVideoIfNeeded）');
    } else {
      const seg = section(mobRegistry, 'archiveVideoIfNeeded', 'final weather');
      if (hits(seg, 'archiveVideoFromUrl') === 0) problems.push('移动端视频归档没接到注入的下载上传那一半');
    }
    if (hits(mobChat, 'archiveVideoFromUrl') === 0) {
      problems.push('移动端 chatProvider 没接视频归档（先下载 CDN mp4 再上传）');
    }
    if (hits(deskTools, 'archiveVideoIfNeeded') === 0) {
      problems.push('桌面端没有视频归档那一半（archiveVideoIfNeeded）');
    } else {
      const seg = section(deskTools, 'async function archiveVideoIfNeeded', '/**');
      if (hits(seg, 'fetch(url)') === 0) problems.push('桌面端视频归档没有先下载 CDN mp4（链接有时效）');
    }
    if (problems.length) add('F4', 'generate_video（两端）', problems.join('；'));
  }

  // ---- F5 重开重建：轮文本解析 ⇒ 按引用取字节 ----
  {
    const problems = [];
    const need = [
      ['parseToolResultTurnText', '轮文本解析那一半没了'],
      ['restoredToolCallFromTurnText', '轮文本重建工具卡那一半没了'],
      ["'[tool_result] '", '解析不认端脑落账的协议前缀'],
      ['artifactImageRefsOf', '卡片按引用的图片抽取没了'],
    ];
    for (const [token, why] of need) {
      if (hits(mobRegistry, token) === 0) problems.push('移动端工具注册表缺 ' + token + '（' + why + '）');
    }
    if (hits(mobCard, 'artifactImageRefsOf') === 0) problems.push('工具卡不认按引用的图片条目');
    if (hits(mobCard, 'ArtifactImageTile') === 0) problems.push('工具卡没有按引用取字节的渲染（ArtifactImageTile）');
    if (hits(mobChat, 'restoredToolCallFromTurnText') === 0) {
      problems.push('移动端 switchTo 的轮次映射没有重建工具卡那一支');
    }
    if (problems.length) add('F5', '重开重建（移动端）', problems.join('；'));
  }

  // ---- F9 桌面端那一半：按引用取字节渲染（与移动端孪生） ----
  {
    const problems = [];
    if (hits(deskTools, 'artifactImageRefsOf') === 0) {
      problems.push('桌面端工具库没有按引用的图片抽取（artifactImageRefsOf）');
    }
    if (hits(deskTile, 'ArtifactImageTile') === 0) {
      problems.push('桌面端没有按引用取字节的渲染（ArtifactImageTile）');
    }
    if (hits(deskTile, 'documentsClient') === 0 || hits(deskTile, '.download(artifactId)') === 0) {
      problems.push('桌面端的 ArtifactImageTile 没有按 artifactId 取字节');
    }
    if (hits(deskTile, 'role="alert"') === 0) {
      problems.push('桌面端取不回字节时没有「原话说出来」那一支（role=alert）');
    }
    // ⚠️ **卡片真的挂了它** —— 「组件存在但没人挂」与「没有这一支」长得一样。
    if (hits(deskCard, 'artifactImageRefsOf') === 0) {
      problems.push('桌面端工具卡不认按引用的图片条目');
    }
    if (hits(deskCard, 'ArtifactImageTile') === 0) {
      problems.push('桌面端工具卡没有挂按引用取字节的那一支');
    }
    if (problems.length) add('F9', '重开重建（桌面端）', problems.join('；'));
  }

  // ---- F10 桌面端那一半：写盘那一份不许留 base64 ----
  {
    const problems = [];
    if (hits(deskStore, 'partialize') === 0) {
      problems.push('桌面端会话历史没有 partialize（写盘那份是内存那份的整份拷贝）');
    }
    if (hits(deskStore, 'stripImageBytesForStorage') === 0) {
      problems.push('桌面端写盘时没有把图片字节换成引用');
    }
    if (hits(deskStorage, 'stripImageBytesForStorage') === 0) {
      problems.push('桌面端没有剥图片字节的那一段（stripImageBytesForStorage）');
    }
    if (hits(deskStorage, 'delete next.b64') === 0) {
      problems.push('剥字节那一段没有真的把 b64 拿掉');
    }
    // ⚠️ **没归档不许剥** —— 剥了那张图就**彻底没了**（字节不在资料库里、
    // 也不在历史里）⇒ ⇒ 「有归档才换引用」那一格必须钉住。
    if (hits(deskStorage, 'hasArchive') === 0) {
      problems.push('剥字节没有「有归档才剥」那一格（没归档的图会被彻底剥掉）');
    }
    // ⚠️ **写不下要说真话**（盘上没变 ⇒ ⇒ 不许界面装作存好了）。
    if (hits(deskStore, 'persistError') === 0) {
      problems.push('桌面端写盘失败没有说出来（persistError）');
    }
    if (problems.length) add('F10', '会话历史写盘（桌面端）', problems.join('；'));
  }

  // ---- F11 历史物理引擎：Tauri 下落文件，localStorage 退居回落＋迁移源 ----
  {
    const problems = [];
    // ⚠️ 桌面端（Tauri）有自己的文件系统 ⇒ 历史不该住在 WebView 的 localStorage
    // （约 5MB 配额、清掉 WebView 数据就没了）。web/dev 形态没有 Tauri ⇒
    // localStorage 照旧（它仍是那三种场合的真运行面）。
    if (hits(deskStorage, 'isTauriRuntime') === 0) {
      problems.push('桌面端存储不认运行形态（isTauriRuntime）⇒ Tauri 下也写 localStorage');
    }
    if (hits(deskStorage, '__TAURI_INTERNALS__') === 0) {
      problems.push('运行形态检测没有钉到 Tauri 的注入面（__TAURI_INTERNALS__）');
    }
    if (
      hits(deskStorage, 'conversation_history_read') === 0 ||
      hits(deskStorage, 'conversation_history_write') === 0
    ) {
      problems.push('Tauri 那一支没有走自有文件命令（conversation_history_read/write）');
    }
    // ⚠️ **迁移那一格** —— 老用户的历史还住在 localStorage：文件还没有时读它，
    // 第一次**成功写盘之后**把它请出去（5MB 配额还给人用）。写成功之前不许删
    // —— 删了又没写进去，那份历史就彻底没了。
    const writeSeg = section(deskStorage, 'setItem: async', 'removeItem: async');
    if (!writeSeg) {
      problems.push('找不到 Tauri 写盘那一段（setItem: async）');
    } else if (hits(writeSeg, 'localStorage.removeItem') === 0) {
      problems.push('写成功之后没有把 localStorage 那份旧的请出去（迁移收尾）');
    }
    // ⚠️ **异步写盘错误也要说给界面听** —— commit 里那句看不见异步的错
    // ⇒ ⇒ 引擎推（onStorageError）＋ store 订阅，两端都得在场。
    if (hits(deskStorage, 'onStorageError') === 0 || hits(deskStore, 'onStorageError') === 0) {
      problems.push('异步写盘失败没有推给界面（onStorageError 引擎与 store 两端都在场）');
    }
    // ⚠️ Rust 侧：命令真的在（「还没有 ≠ 读不到」＋ 原子写）。
    if (
      hits(deskHistoryRust, 'conversation_history_read') === 0 ||
      hits(deskHistoryRust, 'conversation_history_write') === 0
    ) {
      problems.push('桌面 crate 没有历史落盘命令（conversation_history.rs）');
    } else {
      // ⚠️ **判据跟着实现走**（2026-11-27 补记）—— 实现被抽成
      // 「read_history_at / write_history_at / remove_history_at」
      // （落点是 config_dir 下的**固定**路径 ⇒ ⇒ 直接测那条命令没法保证
      // 「文件不存在」⇒ ⇒ 判据要用可注入路径的内部实现才测得到语义）
      // ⇒ ⇒ 尺子必须钉**新位置**，否则重构一次尺子就钝一次。
      // ⚠️ **词元必须够紧**（2026-11-27 真撞）—— 查 `ErrorKind::NotFound`
      // ⇒ ⇒ 把它后面的 `Ok(None)` 改成 `Err(...)` **照样绿** ⇒ ⇒ 尺子钝
      // ⇒ ⇒ 同理查 `rename` ⇒ ⇒ 错误消息里那个 "rename {} -> {}" 字样
      // ⇒ ⇒ 就把它喂饱了 ⇒ ⇒ 查的是「出现过这个词」不是「那一格这么写」。
      // ⇒ ⇒ 改钉**紧词元**：`... => Ok(None)` 与 `tokio::fs::rename(&tmp`。
      const readSeg = section(deskHistoryRust, 'async fn read_history_at', 'async fn write_history_at');
      if (hits(readSeg, 'ErrorKind::NotFound => Ok(None)') === 0) {
        problems.push('读历史不认「还没有」那一格（NotFound 必须是 Ok(None)）');
      }
      const writeRustSeg = section(deskHistoryRust, 'async fn write_history_at', 'async fn remove_history_at');
      if (hits(writeRustSeg, 'tokio::fs::rename(&tmp') === 0) {
        problems.push('写历史不是原子写（先 .tmp 再 rename）');
      }
      // ⚠️ **命令必须是薄壳** —— 它只算落点再转发 ⇒ ⇒ 实现那一格只有一个
      // ⇒ ⇒ 反过来（实现塞回命令体、或命令另起一套逻辑）⇒ ⇒ 两处实现会漂。
      const cmdReadSeg = section(deskHistoryRust, 'pub async fn conversation_history_read', 'pub async fn conversation_history_write');
      if (hits(cmdReadSeg, 'read_history_at') === 0) {
        problems.push('读命令不是薄壳（没有转发到 read_history_at ⇒ 实现会分叉）');
      }
      const cmdWriteSeg = section(deskHistoryRust, 'pub async fn conversation_history_write', 'pub async fn conversation_history_remove');
      if (hits(cmdWriteSeg, 'write_history_at') === 0) {
        problems.push('写命令不是薄壳（没有转发到 write_history_at ⇒ 实现会分叉）');
      }
    }
    // ⚠️ **注册必须钉到调用点**（invoke_handler）—— 定义了没人调与没有一样。
    const handlerSeg = section(deskLibRs, 'invoke_handler(tauri::generate_handler![', '])');
    if (!handlerSeg) {
      problems.push('lib.rs 找不到 invoke_handler 注册段');
    } else if (
      hits(handlerSeg, 'conversation_history::conversation_history_read') === 0 ||
      hits(handlerSeg, 'conversation_history::conversation_history_write') === 0
    ) {
      problems.push('历史命令没有注册进 invoke_handler（定义了没人调）');
    }
    if (problems.length) add('F11', '历史物理引擎（桌面端 Tauri）', problems.join('；'));
  }

  // ---- F6 文档面契约：裸字节上传 ＋ snake_case 删除 ＋ 资料库只收 artifact ----
  {
    const problems = [];
    // ⚠️ **按语义切段，不钉位置**（真撞：2026-11-20 真跑真文件时发现
    // 「body: bytes」那一行会随客户端重塑而搬家 ⇒ ⇒ 钉死「upload() 段里
    // 有 body: bytes」⇒ ⇒ 真文件上**误报**（尺子自己钝了）⇒ ⇒ 改成：
    // 「回二进制那一段里有 body: bytes」＋「upload 段调用了它」。
    const bytesSeg = section(mobDocs, 'Future<http.Response> _postBytes', 'Future<http.Response> _getBytes');
    if (!bytesSeg) {
      problems.push('移动端文档面客户端找不到 _postBytes（回裸字节那一段）');
    } else if (hits(bytesSeg, 'body: bytes') === 0) {
      problems.push('移动端上传的 body 不是裸字节（jsonEncode 了就是 Base64 文本）');
    }
    const upSeg = section(mobDocs, 'Future<LibraryDocument> upload(', 'Future<LibraryContent> download(');
    if (!upSeg) {
      problems.push('移动端文档面客户端找不到 upload');
    } else if (hits(upSeg, '_postBytes(') === 0) {
      problems.push('移动端的 upload 没有走回裸字节那一段');
    }
    if (hits(mobDocs, "'bytes_deleted'") === 0 || hits(mobDocs, "'bytes_error'") === 0) {
      problems.push('移动端删除回包不认 snake_case 三件事实（行删了没／字节删了没／为什么）');
    }
    if (hits(mobDocs, '/hippocampus/api/documents') === 0) {
      problems.push('移动端文档面没走端脑透传的 /hippocampus/api/documents');
    }
    // ⚠️ **口径变了**（2026-11-27 并发那笔 `3a515ecd`）：资料库页从
    // 「只列产物」改成「**全列**，但每行**带着自己的 kind**」（产物 / 文件）
    // ⇒ ⇒ 一个永远空的分档＝假功能 ⇒ ⇒ 那一格改成量**新口径**：
    // 产物与用户自己传的文件**不许混在一起而不说**。
    if (hits(mobLibrary, 'isArtifact') === 0) {
      problems.push('资料库页没有标出每一条自己的 kind（产物与用户自己传的文件混在一起而不说）');
    }
    if (hits(deskDocs, 'body: input.bytes as unknown as BodyInit') === 0) {
      problems.push('桌面端上传的 body 不是裸字节');
    }
    if (problems.length) add('F6', '文档面契约（两端）', problems.join('；'));
  }

  // ---- F7 承重墙：端脑逐字落账的测试不许被删 ----
  {
    const problems = [];
    if (!sources.brainToolResultsTest) {
      problems.push('端脑的 tool-results 契约测试文件整个没了（整条链的落账承重墙）');
    } else if (hits(brainTest, 'post_tool_result_persists_the_artifact_refs_verbatim') === 0) {
      problems.push('「回传 result 逐字落账」那条测试没了（客户端重开重建全压在它上面）');
    } else if (hits(brainTest, 'doc-artifact-1') === 0 || hits(brainTest, 'artifacts') === 0) {
      problems.push('那条测试不再钉 artifacts 引用逐字在场');
    }
    if (problems.length) add('F7', 'telencephalon/tests/shadow_tool_results.rs', problems.join('；'));
  }

  // ---- F8 端脑 blob 默认注入 ----
  {
    const problems = [];
    const seg = section(brainBoot, 'blob_override', 'if memory_off');
    if (!seg) {
      problems.push('端脑 boot 里找不到 blob 默认注入那一格');
    } else {
      if (hits(seg, 'BlobConfig::Fs') === 0) problems.push('默认注入不是 Fs 落点');
      if (hits(seg, 'BLOB_BACKEND') === 0) problems.push('没有先问 BLOB_BACKEND（运维显式配置必须赢过默认）');
      if (hits(seg, 'blobs') === 0) problems.push('落点不带 blobs 目录名');
    }
    // ⚠️ **「谁赢」那条规则必须只有一处**（跨仓：海马体那边）。
    // ⇒ ⇒ 端脑给落点 ＋ 环境变量给落点 ＝ **两个来源** ⇒ ⇒ 谁赢要写在
    //     **一个**地方 ⇒ ⇒ 否则两处各写一遍「显式赢过默认」⇒ ⇒ 漂了没人知道。
    // ⚠️ 这一条**必须跨仓量**：端脑仓里的 `include_str!` 用的是相对本仓的
    //     路径 ⇒ ⇒ CI 上（兄弟仓 checkout 到别处）解析不到 ⇒ ⇒ 钉不住。
    if (!sources.hippocampusServer) {
      problems.push('海马体那本没 checkout ⇒ ⇒ 「谁赢」那条规则没判（不是「没问题」）');
    } else if (hits(sources.hippocampusServer, 'blob_override.unwrap_or_else(BlobConfig::from_env)') !== 1) {
      problems.push('「宿主的 blob 赢过环境变量」那条规则**不唯一**（海马体那边必须只有一处）');
    }
    if (problems.length) add('F8', 'telencephalon/src/boot.rs', problems.join('；'));
  }

  return findings;
}

/**
 * 判据源。
 *
 * ⚠️ **仓不在 ⇒ ⇒ 判不了（exit 2）；仓在而文件不在 ⇒ ⇒ 判红。**
 * 「守卫被删掉」不能落在「判不了」那一档（守卫没了也没人拦）。
 */
const SOURCE_SPECS = [
  { key: 'mobileRegistry', repo: null, rel: 'shadow-mobile/lib/services/client_tools/client_tool_registry.dart', lang: 'dart' },
  { key: 'mobileChatProvider', repo: null, rel: 'shadow-mobile/lib/providers/chat_provider.dart', lang: 'dart' },
  { key: 'mobileDocuments', repo: null, rel: 'shadow-mobile/lib/services/documents/documents_client.dart', lang: 'dart' },
  { key: 'mobileCard', repo: null, rel: 'shadow-mobile/lib/widgets/chat/tool_call_card.dart', lang: 'dart' },
  { key: 'mobileLibrary', repo: null, rel: 'shadow-mobile/lib/screens/library_screen.dart', lang: 'dart' },
  { key: 'desktopTools', repo: null, rel: 'shadow-desktop/src/lib/clientTools.ts', lang: 'ts' },
  { key: 'desktopDocuments', repo: null, rel: 'shadow-desktop/src/lib/documentsClient.ts', lang: 'ts' },
  { key: 'desktopCard', repo: null, rel: 'shadow-desktop/src/components/chat/ToolCallMessageCard.tsx', lang: 'ts' },
  { key: 'desktopArtifactTile', repo: null, rel: 'shadow-desktop/src/components/chat/ArtifactImageTile.tsx', lang: 'ts' },
  { key: 'desktopStore', repo: null, rel: 'shadow-desktop/src/stores/conversationStore.ts', lang: 'ts' },
  { key: 'desktopStorage', repo: null, rel: 'shadow-desktop/src/lib/conversationStorage.ts', lang: 'ts' },
  { key: 'deskHistoryRust', repo: null, rel: 'shadow-desktop/src-tauri/src/conversation_history.rs', lang: 'rust' },
  { key: 'desktopLibRs', repo: null, rel: 'shadow-desktop/src-tauri/src/lib.rs', lang: 'rust' },
  { key: 'brainBoot', repo: 'telencephalon', rel: 'src/boot.rs', lang: 'rust' },
  { key: 'brainToolResultsTest', repo: 'telencephalon', rel: 'tests/shadow_tool_results.rs', lang: 'rust' },
  { key: 'hippocampusServer', repo: 'hippocampus', rel: 'hippocampus-server/src/lib.rs', lang: 'rust' },
];

function readSources() {
  const sources = {};
  const missingRepos = [];
  for (const spec of SOURCE_SPECS) {
    const repoRoot = spec.repo ? sibling(REPO_ROOT, spec.repo) : REPO_ROOT;
    if (spec.repo && !existsSync(repoRoot)) {
      missingRepos.push(spec.repo + '（' + repoRoot + '）');
      sources[spec.key] = '';
      continue;
    }
    const full = join(repoRoot, spec.rel);
    sources[spec.key] = existsSync(full) ? readFileSync(full, 'utf8') : '';
  }
  return { sources, missingRepos };
}

/**
 * 自检 —— 合成夹具 ＋ 每条判据一道变异。
 * ⚠️ 夹具必须与真文件**同形**（同一批字面量）⇒ ⇒ 变异才真的生效。
 */
function selfTest() {
  const good = {
    mobileRegistry: [
      "Object? pickReportPayload(Object? result) {",
      "  final refs = artifactRefsOf(result);",
      "        if (refs.isNotEmpty) 'artifacts': refs,",
      "}",
      "List<Map<String, Object?>> artifactRefsOf(Object? result) {",
      "    final artifacts = result['artifacts'];",
      "    if (artifacts is! List) return const [];",
      "      name: 'generate_image',",
      "        if (archiveImage != null) {",
      "                img['artifactId'] = id;",
      "          if (archiveErrors.isNotEmpty)",
      "            'archiveErrorText': archiveErrors.join('; '),",
      "      return archiveVideoIfNeeded(videoToolResult(view, id, usedModel));",
      "  Future<Map<String, dynamic>> archiveVideoIfNeeded(",
      "    if (archiveVideoFromUrl == null || video is! Map) return result;",
      "({String name, bool ok, Object? payload})? parseToolResultTurnText(String text) {",
      "  const prefix = '[tool_result] ';",
      "ToolCallModel? restoredToolCallFromTurnText(String text, {required DateTime at}) {",
      "  final parsed = parseToolResultTurnText(text);",
      "List<Map<String, Object?>> artifactImageRefsOf(Object? result) {",
    ].join(NL),
    mobileChatProvider: [
      "      archiveImage: ({required String name, required Uint8List bytes,",
      "      archiveVideoFromUrl:",
      "        final mp4 = await http.get(Uri.parse(url));",
      "    final restored = restoredToolCallFromTurnText(",
    ].join(NL),
    mobileDocuments: [
      "  Future<http.Response> _postBytes(",
      "    final response = await _client.post(",
      "      body: bytes,",
      "  Future<http.Response> _getBytes(String path) async {",
      "  Future<LibraryDocument> upload({",
      "    final response = await _postBytes(",
      "  Future<LibraryContent> download(String id, {String? tenantId}) async {",
      "      bytesDeleted: decoded['bytes_deleted'] == true,",
      "      bytesError: decoded['bytes_error'] as String?,",
      "      '${_endpoint.baseUrl}/hippocampus/api/documents/${Uri.encodeComponent(tenant)}/upload'",
    ].join(NL),
    mobileCard: [
      "    final artifactImages = artifactImageRefsOf(call.result);",
      "                    child: ArtifactImageTile(",
    ].join(NL),
    mobileLibrary: [
      "        _items = docs;",
      "                  '${doc.isArtifact ? l10n.libraryKindArtifact : l10n.libraryKindFile}',",
    ].join(NL),
    desktopTools: [
      "export function pickReportPayload(result: unknown): unknown {",
      "      const refs = artifactRefsOf(result);",
      "      return { report, ...(refs.length > 0 ? { artifacts: refs } : {}) };",
      "}",
      "export function artifactRefsOf(result: unknown): ArtifactRef[] {",
      "  const artifacts = (result as { artifacts?: unknown }).artifacts;",
      "export function artifactImageRefsOf(result: unknown): ArtifactImageRef[] {",
      "    name: 'generate_image',",
      "          const doc = await documentsClient.upload({",
      "            kind: 'artifact',",
      "        ...(archiveErrors.length > 0 ? { archiveErrorText: archiveErrors.join('; ') } : {}),",
      "async function archiveVideoIfNeeded(",
      "    const resp = await fetch(url);",
      "        return archiveVideoIfNeeded(videoToolResult(i18n, view, id, usedModel));",
    ].join(NL),
    desktopDocuments: [
      "      body: input.bytes as unknown as BodyInit,",
    ].join(NL),
    desktopCard: [
      "import { artifactImageRefsOf, imageAttachmentsOf, videoAttachmentOf } from '../../lib/clientTools';",
      "import { ArtifactImageTile } from './ArtifactImageTile';",
      "  const artifactImages = artifactImageRefsOf(call.result);",
      "            <ArtifactImageTile",
      "              artifactId={ref.artifactId}",
    ].join(NL),
    desktopArtifactTile: [
      "export function ArtifactImageTile({ artifactId, testId }: ArtifactImageTileProps) {",
      "    documentsClient",
      "      .download(artifactId)",
      '        role="alert"',
    ].join(NL),
    desktopStore: [
      "      storage: createConversationStorage<ConversationState>(),",
      "      partialize: (state) => ({",
      "        conversations: stripImageBytesForStorage(state.conversations),",
      "        persistError: null,",
      "      }),",
      "onStorageError(reportStorageError);",
    ].join(NL),
    desktopStorage: [
      "export function stripImageBytesForStorage(conversations: Conversation[]): Conversation[] {",
      "        const hasArchive = typeof artifactId === 'string' && artifactId !== '';",
      "        if (!hasArchive) return item;",
      "        delete next.b64;",
      "export function isTauriRuntime(): boolean {",
      "  const win = window as unknown as { __TAURI_INTERNALS__?: unknown };",
      "  return win.__TAURI_INTERNALS__ != null;",
      "}",
      "    getItem: async (name) => {",
      "        const read = await invoke<string | null>('conversation_history_read');",
      "    setItem: async (name, value) => {",
      "        await invoke('conversation_history_write', { contents: value });",
      "        window.localStorage.removeItem(name);",
      "    removeItem: async (name) => {",
      "export function onStorageError(listener: (message: string | null) => void): () => void {",
    ].join(NL),
    deskHistoryRust: [
      "async fn read_history_at(path: &Path) -> Result<Option<String>, String> {",
      "        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),",
      "async fn write_history_at(path: &Path, contents: &str) -> Result<(), String> {",
      "    tokio::fs::rename(&tmp, path)",
      "async fn remove_history_at(path: &Path) -> Result<(), String> {",
      "#[tauri::command]",
      "pub async fn conversation_history_read() -> Result<Option<String>, String> {",
      "    read_history_at(&path).await",
      "pub async fn conversation_history_write(contents: String) -> Result<(), String> {",
      "    write_history_at(&path, &contents).await",
      "pub async fn conversation_history_remove() -> Result<(), String> {",
    ].join(NL),
    desktopLibRs: [
      "mod conversation_history;",
      "        .invoke_handler(tauri::generate_handler![",
      "            conversation_history::conversation_history_read,",
      "            conversation_history::conversation_history_write,",
      "            conversation_history::conversation_history_remove,",
      "        ])",
    ].join(NL),
    brainBoot: [
      "        let blob_override = if std::env::var_os(\"BLOB_BACKEND\").is_some() {",
      "            Some(hippocampus_core::blob::BlobConfig::Fs {",
      "                root: blob_root.join(\"blobs\").display().to_string(),",
      "        if memory_off {",
    ].join(NL),
    brainToolResultsTest: [
      "async fn post_tool_result_persists_the_artifact_refs_verbatim() {",
      "                    { \"id\": \"doc-artifact-1\", \"mime\": \"image/png\", \"name\": \"generated.png\", \"size\": \"1024x1024\" }",
      "    assert!(text.contains(\"artifacts\"), \"artifacts array must survive verbatim: {text}\");",
    ].join(NL),
    hippocampusServer: [
      "    let blob_config = blob_override.unwrap_or_else(BlobConfig::from_env);",
    ].join(NL),
  };

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具零告警', evaluate(good).length === 0);

  const mutations = [
    { rule: 'F1', label: 'F1（回传载荷不带引用）', mutate: (s) => {
      s.mobileRegistry = s.mobileRegistry.replace("'artifacts': refs,", "'archived-refs': refs,");
      s.desktopTools = s.desktopTools.replace("{ artifacts: refs }", "{ archivedRefs: refs }");
    } },
    { rule: 'F2', label: 'F2（回传段混进了 b64）', mutate: (s) => {
      s.mobileRegistry = s.mobileRegistry.replace(
        "        if (refs.isNotEmpty) 'artifacts': refs,",
        "        if (refs.isNotEmpty) 'artifacts': refs, 'b64': leak,");
    } },
    { rule: 'F3', label: 'F3（图片不归档）', mutate: (s) => {
      s.mobileRegistry = s.mobileRegistry.replace('if (archiveImage != null) {', 'if (false) {');
      s.desktopTools = s.desktopTools.replace("kind: 'artifact',", "kind: 'file',");
    } },
    { rule: 'F4', label: 'F4（视频不先下载就归档）', mutate: (s) => {
      s.desktopTools = s.desktopTools.replace('const resp = await fetch(url);', 'const resp = { ok: true, status: 200 };');
    } },
    { rule: 'F5', label: 'F5（重开不重建工具卡）', mutate: (s) => {
      s.mobileRegistry = s.mobileRegistry.replace('ToolCallModel? restoredToolCallFromTurnText', 'ToolCallModel? restoredToolCallFromTurnTextOld');
      s.mobileCard = s.mobileCard.replace('ArtifactImageTile(', 'ArtifactTileX(');
    } },
    { rule: 'F6', label: 'F6（上传把字节 JSON 了）', mutate: (s) => {
      s.mobileDocuments = s.mobileDocuments.replace('body: bytes,', 'body: jsonEncode(bytes),');
    } },    { rule: 'F7', label: 'F7（端脑逐字落账测试被删）', mutate: (s) => {
      s.brainToolResultsTest = '';
    } },
    { rule: 'F8', label: 'F8（blob 默认注入没了）', mutate: (s) => {
      s.brainBoot = s.brainBoot.replace('BlobConfig::Fs', 'BlobConfig::None');
    } },
    { rule: 'F9', label: 'F9（桌面端不按引用取字节渲染）', mutate: (s) => {
      // ⚠️ **变异名不许包含原名** —— 'ArtifactImageTileX' 里**含** 'ArtifactImageTile'
      // ⇒ ⇒ 子串计数照样命中 ⇒ ⇒ 尺子「没咬到」（真撞过：变异零红被当成判据对）。
      s.desktopCard = s.desktopCard.split('ArtifactImageTile').join('ArtifactTileX');
    } },
    { rule: 'F10', label: 'F10（写盘那一份仍留着 base64）', mutate: (s) => {
      s.desktopStorage = s.desktopStorage.split('delete next.b64').join('// kept');
    } },
    { rule: 'F8', label: 'F8b（「谁赢」那条规则不唯一）', mutate: (s) => {
      s.hippocampusServer = s.hippocampusServer.replace(
        'blob_override.unwrap_or_else(BlobConfig::from_env)',
        'blob_override.unwrap_or(BlobConfig::from_env)',
      );
    } },
    { rule: 'F11', label: 'F11（引擎不认形态 ⇒ Tauri 下也写 localStorage）', mutate: (s) => {
      s.desktopStorage = s.desktopStorage.replace('isTauriRuntime', 'engineChoiceGone');
    } },
    { rule: 'F11', label: 'F11b（迁移收尾没了 ⇒ 写成功也不清旧的）', mutate: (s) => {
      s.desktopStorage = s.desktopStorage.replace('window.localStorage.removeItem(name);', 'sessionStorageKeep();');
    } },
    { rule: 'F11', label: 'F11c（命令定义了但没注册进 invoke_handler）', mutate: (s) => {
      s.desktopLibRs = s.desktopLibRs.replace('conversation_history::conversation_history_read', 'history_read_gone');
    } },
    { rule: 'F11', label: 'F11d（读命令不是薄壳 ⇒ 实现分叉）', mutate: (s) => {
      s.deskHistoryRust = s.deskHistoryRust.replace('read_history_at(&path).await', 'read_history_inline(&path).await');
    } },
    { rule: 'F11', label: 'F11e（写命令不是薄壳 ⇒ 实现分叉）', mutate: (s) => {
      s.deskHistoryRust = s.deskHistoryRust.replace('write_history_at(&path, &contents).await', 'write_history_inline(&path, &contents).await');
    } },
    // ⚠️ **这两条变异是 2026-11-27 真撞补的** —— 原来查的是**松词元**
    // （`ErrorKind::NotFound`／`rename`）⇒ ⇒ 把 `Ok(None)` 改成 `Err(...)`
    // ⇒ ⇒ 词元还在 ⇒ ⇒ 尺子没咬到 ⇒ ⇒ 变异零红被当成「判据对」。
    { rule: 'F11', label: 'F11f（NotFound 不再回 Ok(None) ⇒ 「还没有」被报成「读坏了」）', mutate: (s) => {
      s.deskHistoryRust = s.deskHistoryRust.replace('ErrorKind::NotFound => Ok(None),', 'ErrorKind::NotFound => Err(format!("read broke: {e}")),');
    } },
    { rule: 'F11', label: 'F11g（写历史不原子（rename 换成 copy））', mutate: (s) => {
      s.deskHistoryRust = s.deskHistoryRust.replace('tokio::fs::rename(&tmp, path)', 'tokio::fs::copy(&tmp, path).await.map(|_| ()).map_err(|e| e.to_string())');
    } },
  ];

  for (const { rule, label, mutate } of mutations) {
    const broken = JSON.parse(JSON.stringify(good));
    mutate(broken);
    const findings = evaluate(broken);
    const rules = Array.from(new Set(findings.map((f) => f.rule)));
    const ok = rules.length === 1 && rules[0] === rule;
    check(
      '变异 ' + label + ' 恰好被它自己逮到（且不牵连别条）',
      ok
    );
    // ⚠️ **不恰好一条时把详情打出来** —— 「尺子钝了」自己看得见
    // （真撞过好几道：尺子钝了而没人知道 ⇒ 变异零红被当成「判据对」）。
    if (!ok) {
      console.log('        命中的规则：' + (rules.length ? rules.join(', ') : '（零条 —— 变异没生效！）'));
      for (const f of findings) {
        console.log('        [' + f.rule + '] ' + f.file + ' —— ' + f.detail);
      }
    }
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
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
    console.error('❌ 资料库闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 资料库闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main()
