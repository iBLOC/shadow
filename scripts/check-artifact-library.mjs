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
 * ## 八条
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
export const RULE_COUNT = 8;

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
    if (hits(mobLibrary, "kind == 'artifact'") === 0) {
      problems.push('资料库页不过滤 kind=artifact（用户自己传的资源会混进来）');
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
      "        _items = docs.where((d) => d.kind == 'artifact').toList();",
    ].join(NL),
    desktopTools: [
      "export function pickReportPayload(result: unknown): unknown {",
      "      const refs = artifactRefsOf(result);",
      "      return { report, ...(refs.length > 0 ? { artifacts: refs } : {}) };",
      "}",
      "export function artifactRefsOf(result: unknown): ArtifactRef[] {",
      "  const artifacts = (result as { artifacts?: unknown }).artifacts;",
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
    { rule: 'F8', label: 'F8b（「谁赢」那条规则不唯一）', mutate: (s) => {
      s.hippocampusServer = s.hippocampusServer.replace(
        'blob_override.unwrap_or_else(BlobConfig::from_env)',
        'blob_override.unwrap_or(BlobConfig::from_env)',
      );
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
