#!/usr/bin/env node
/**
 * 端脑 **HTTP 路由面**的产物级一致性守卫。
 *
 * ## 为什么要有这个
 *
 * ⚠️ **2026-11-11 真产物取证**（本机实测，iBLOC/shadow）：
 *
 *   - 端脑源码（兄弟仓 telencephalon，src/api/lobe_manifest.rs）**有**
 *     「GET/PUT /api/telencephalon/lobes/capability-defaults」；
 *   - 手机里那份 NDK 内嵌大脑
 *     （shadow-mobile/android/app/src/main/jniLibs/arm64-v8a/libencephalon.so，
 *     **11-06 16:06** 构建）**没有**这条路由 ——
 *     字节扫描：**capability-defaults ⇒ 0 次**，而同一份里的
 *     「lobes/capabilities ⇒ 1 次」（⇒ ⇒ 扫描方法本身有效，不是扫不出来）；
 *   - ⇒ ⇒ **端脑源码里有 ≠ 你编出来的大脑里有** ⇒ ⇒ 真机上「按能力分档的
 *     默认模型」整块 404（界面只显示一条原始错误）⇒ ⇒ **失败长得像成功**。
 *
 * ⚠️ **既有那道闸盖不住这一族**：
 *   scripts/check-jni-surface.mjs 查的是 **JNI 函数符号**面 ⇒ ⇒
 *   JNI 符号是稳定的 ⇒ ⇒ 一份旧 .so 的符号可能**全对**、而 HTTP 路由
 *   少了一堆（2026-10-31 那次真机事故抓的是符号面 ⇒ ⇒ 这次是**路由面**）。
 *   ⇒ ⇒ **符号面与路由面是两族，各有各的破坏形态**。
 *
 * ## 它查什么（三段都要是真的）
 *
 *   1. **客户端依赖**（从代码里**提取**，不手抄）—— 移动端 Dart 里对端脑的
 *      路径字面量（注释里的、中文散文里的**不算**）。
 *   2. **端脑源码面**（归因的真相面）—— 兄弟仓 ../telencephalon/src/api 下
 *      全部 .rs 里 .route("…") 的声明。
 *   3. **产物面**（**被测物**）—— jniLibs 下**逐 ABI** 的 libencephalon.so。
 *
 * ## 判红条件（按**破坏形态**列）
 *
 *   **客户端依赖 ∧ 端脑源码有 ∧ 产物里查不到那条完整字面量**
 *   ⇒ ⇒ 「端脑确实有这条路由，但你编出来的大脑里没有」
 *   ⇒ ⇒ 真机上这条功能**根本不存在**（404）⇒ ⇒ 界面只会显示一条原始错误
 *   ⇒ ⇒ **失败长得像成功**。
 *
 * ⚠️ **端脑源码缺失 ⇒ 只报不判红**：没有归因的真相面，就分不清
 *   「端脑从来没有这条路由（客户端错了）」与「你编出来的大脑旧了」。
 * ⚠️ **产物缺失 ⇒ 只报不判红**：干净 checkout 没有 .so（它被 gitignore）
 *   ⇒ ⇒ 判红就是「构造出来的红」。
 *
 * ## 用法
 *
 *   node scripts/check-brain-route-surface.mjs             查本机的产物
 *   node scripts/check-brain-route-surface.mjs --self-test  判据自检（造夹具）
 *   node scripts/check-brain-route-surface.mjs --artifacts <dir>   指定产物目录
 *   node scripts/check-brain-route-surface.mjs --server-dir <dir>  指定端脑源码目录
 *   node scripts/check-brain-route-surface.mjs --client-dir <dir>  指定客户端源码目录
 *
 * 退出码 0 = 通过；1 = 有阻断问题；**2 = 判不了**（缺端脑源码或缺产物
 * ⇒ ⇒ 拿「构造出来的零」冒充验证是不行的 ⇒ ⇒ 所以另给一个码）。
 */

import { sibling } from './lib/sibling-repo.mjs';
import { collectFaceRoutes, stripComments, stripTestModules } from './lib/face-routes.mjs';
import { CROSS_REPO_FACES, collectCrossRepoRoutes } from './lib/cross-repo-routes.mjs';
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** 移动端 Dart 源码根 —— 客户端依赖从这儿提取。 */
const MOBILE_LIB = join(ROOT, 'shadow-mobile', 'lib');

/** 端脑源码（兄弟仓）—— 归因的真相面。 */
const SIBLING_TEL = join(sibling(ROOT, 'telencephalon'), 'src', 'api');

/**
 * **本体面住在这个文件里** —— 海马体仓的 router（端脑只负责把它 nest 进去）。
 *
 * ⚠️ **为什么必须单独列**：本体面那 12 条路由**不在**端脑仓的 src/api 里
 * ⇒ ⇒ 只扫端脑仓 ⇒ ⇒ 客户端那 5 条 `/hippocampus/api/ontology/…`
 * ⇒ ⇒ **一条都归不了因** ⇒ ⇒ 而「归不了因」原本**只报不判红**
 * ⇒ ⇒ ⇒ **本体面在产物里在不在，这道闸从来没管过**。
 */
const SIBLING_HIPPO_LIB = join(sibling(ROOT, 'hippocampus'), 'hippocampus-server', 'src', 'lib.rs');

/** nest 前缀的出处 —— 端脑把海马体那张脸 nest 在哪，客户端就得打在哪。 */
const SIBLING_TEL_API_MOD = join(sibling(ROOT, 'telencephalon'), 'src', 'api', 'mod.rs');

/** 手机里那份 NDK 内嵌大脑 —— **被测物**。 */
const JNI_LIBS = join(ROOT, 'shadow-mobile', 'android', 'app', 'src', 'main', 'jniLibs');
const SO_NAME = 'libencephalon.so';

/** 端脑仓的 src 根 —— 「这张脸」的模块路径按它解析（flow 面在 src/flow/api/）。 */
const SIBLING_TEL_SRC = join(sibling(ROOT, 'telencephalon'), 'src');

/**
 * **那张脸挂着的路由** —— 装配清单在端脑 `api/mod.rs` 的 `build_unlocked` 里。
 *
 * ⚠️ **为什么是「装配清单」而不是「整仓扫 `.route()`」**（2026-11-22 这一刀）：
 *   整仓扫描那张表里**混着没挂到任何面上的路由**（实测：端脑 `thalamus::router`
 *   那三条 `/api/telencephalon/thalamus/{sensors,push,query}` **写了但零调用点**）
 *   ⇒ ⇒ 「产物里缺 N 条」分不清「产物真落后」与「本来就该没有」⇒ ⇒ **信号被稀释**。
 */
const FACE_ENTRY_MODULE = 'api';
const FACE_ENTRY_FN = 'build_unlocked';

/**
 * **构建 profile ⇒ 端脑那边开着的 feature**。
 *
 * ⚠️ **推导自 `encephalon/Cargo.toml` 的 features**（不是猜的）：
 *   · `mobile-base` ⇒ `telencephalon/flow`；`mobile` ⇒ `＋telencephalon/turso`；
 *   · `mobile-memory` ⇒ `＋hippocampus`（`telencephalon/hippocampus`）。
 *   ⚠️ `hippocampus` 关掉 ⇒ 端脑那张面**没有**海马体那几组路由。
 */
const PROFILE_FEATURES = {
  'mobile-memory': ['flow', 'turso', 'hippocampus'],
  'mobile': ['flow', 'turso'],
  'mobile-lean': ['flow'],
  'desktop': ['flow', 'turso', 'hippocampus'],
};
const DEFAULT_PROFILE = 'mobile-memory';

/**
 * **构建 profile ⇒ 那张脸的内容**（大脑面 surface::FaceContent）。
 *
 * ⚠️ **推导自 encephalon/src/mobile/mod.rs**：mobile-memory 档编了
 *   hippocampus ⇒ ⇒ 用 FaceContent::Full（**海马体 nest 也挂上**）；
 *   其它档 ⇒ ⇒ EndbrainPlusNeuron（**没有** nest 层）。
 *   ⚠️ **nest 层挂没挂 ⇒ ⇒ 本体面那几条路由在不在面** ⇒ ⇒ 判红口径随它变。
 */
const PROFILE_FACE = {
  'mobile-memory': 'Full',
  'mobile': 'EndbrainPlusNeuron',
  'mobile-lean': 'EndbrainOnly',
  'desktop': 'Full',
};

/** 大脑面那份打包脚本 —— profile 的**出处**（产物就是它编的）。 */
const BUILD_SCRIPT = join(sibling(ROOT, 'encephalon'), 'scripts', 'build-android.ps1');

/**
 * **构建 profile 从哪读** —— 大脑面那份打包脚本的**默认值**（产物就是它编的）。
 *
 * ⚠️ **为什么读它而不是写死**：写死 ⇒ ⇒ 哪天默认档变了 ⇒ ⇒ 闸还在按老
 *   profile 算那张面 ⇒ ⇒ **判据与被测物不同构**（正是这一刀要治的病）。
 */
export function readBuildProfile(buildScript) {
  if (!buildScript || !existsSync(buildScript)) return DEFAULT_PROFILE;
  const m = readFileSync(buildScript, 'utf8').match(/\[string\]\$Profile\s*=\s*'([^']+)'/);
  return m ? m[1] : DEFAULT_PROFILE;
}

/**
 * **这张脸挂了哪几层** —— 面 = 端脑那张 + 海马体 nest（FaceContent::Full 才有）。
 *
 * ⚠️ **为什么 nest 要单列**：端脑把海马体整块 nest 在 `/hippocampus` ⇒ ⇒
 *   那层**不在**端脑自己的 `.route()` 里 ⇒ ⇒ 不单列 ⇒ ⇒ 客户端那几条本体面
 *   路由**归不了因**（实测：手机端那 4 条 `/hippocampus/api/ontology/…`）。
 */
export const FACE_CONTENT = {
  'EndbrainOnly': { neuron: false, hippocampusNest: false },
  'EndbrainPlusNeuron': { neuron: true, hippocampusNest: false },
  'Full': { neuron: true, hippocampusNest: true },
};

const line = '='.repeat(72);

// ────────────────────────────────────────────────────────────────────────────
// 纯逻辑（自检用得上 ⇒ 不碰文件系统）
// ────────────────────────────────────────────────────────────────────────────

/** 中文标点/汉字 —— 出现在路径**前面** ⇒ 这是句子，不是路由。 */
const CJK = /[\u3000-\u9fff\uff00-\uffef]/;

/** 把一条路径归一成**骨架**：路径参数一律换成 *。 */
export function toSkeleton(path) {
  return String(path ?? '')
    .split('?')[0]
    .replace(/\$\{[^}]*\}/g, '*')
    // ⚠️ **Dart 的 `$var` 插值**（`$suffix`、`$id`）也归一化成 `*` ⇒ ⇒
    //    不然骨架里会留着 `$suffix` ⇒ ⇒ 跟源码里的 `{id}` 对不上 ⇒ ⇒
    //    **明明同一条路由却被判「查不到归因」**（实测：本体面那条 + 另外 3 条）。
    .replace(/\$[A-Za-z_][A-Za-z0-9_]*/g, '*')
    .replace(/\{[^}]*\}/g, '*')
    .replace(/:[A-Za-z_][A-Za-z0-9_]*/g, '*')
    .replace(/\*+/g, '*')
    .replace(/\/+$/, '');
}

/** 一行里的字符串字面量（单引号 / 双引号 / 反引号）。 */
export function stringLiterals(line) {
  const out = [];
  const re = /'([^'\n]*)'|"([^"\n]*)"|\`([^\`\n]*)\`/g;
  let m;
  while ((m = re.exec(line))) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  return out;
}

/**
 * **Dart 的相邻字面量拼接**（2026-12-03 这一刀）——
 *
 * ⚠️ **为什么要有这个**：Dart 允许把一个字符串拆成**相邻**的多个字面量
 *   （中间只有空白、没有逗号／括号）⇒ ⇒ 运行时它们**拼成一条**。
 *   实测（移动端真实源码）：
 *     · `ontology_client.dart:229-230`
 *       `'/hippocampus/api/ontology/${tenant}/entity/'` ＋  `'${name}'`
 *       ⇒ ⇒ 运行时就是 `/hippocampus/api/ontology/{tenant}/entity/{name}`
 *     · `documents_client.dart:248-249`
 *       `'/hippocampus/api/documents/'` ＋  `'${tenant}/${id}'`
 *     · `telencephalon_client.dart:2620-2621`
 *       `'/api/telencephalon/admin/visual-tasks/'` ＋  `'${taskId}/frames'`
 *   ⇒ ⇒ **闸逐行取字面量** ⇒ ⇒ 骨架只拿到**前半截** ⇒ ⇒
 *   「明明同一条路由却被判『查不到归因』」⇒ ⇒ **本体面那条真机 404 是假的**
 *   （字节取证：真实路由字面量在产物 .so 里**在位**）。
 *
 * ⚠️ **不能一刀切拼**（这条是本刀最容易踩的坑）：
 *   · **同一行的多个字面量不能全拼** —— `'GET'` 与路径之间隔着逗号 ⇒ ⇒
 *     拼起来会造出**根本不存在的路径** ⇒ ⇒ 反而把真缺口**洗绿**。
 *   · **查询串不能当路径续段** ——
 *     `'/…/triples'` ＋ `'${suffix.isEmpty ? \'\' : \'?$suffix\'}'`
 *     ⇒ ⇒ 后一段是**查询串**（含 `?`）⇒ ⇒ 拼进来会把骨架算成
 *     `…/triples*` ⇒ ⇒ 把一条**现在绿的**路由打成假红。
 *
 * ⇒ ⇒ **只拼「源码上相邻」＋「后一段是路径续段」的那一对**。
 */
export function joinAdjacentDartLiterals(lines) {
  const out = [];
  /** 一行里每个字面量的位置（用来判「间隔里只有空白」）。 */
  const litSpans = (line) => {
    const spans = [];
    const re = /'([^'\n]*)'|"([^"\n]*)"|\`([^\`\n]*)\`/g;
    let m;
    while ((m = re.exec(line))) {
      spans.push({
        value: m[1] ?? m[2] ?? m[3] ?? '',
        start: m.index,
        end: m.index + m[0].length,
      });
    }
    return spans;
  };
  /** 后一段是不是「路径续段」——查询串（带 ?）不算。 */
  const isPathContinuation = (v) => {
    if (!v) return false;
    if (v.includes('?')) return false; // 查询串 ⇒ 不拼
    // ⚠️ 后一段以「斜杠或路径字符」开头才像续段；
    //   以空白/标点开头 ⇒ ⇒ 那是**另一个参数**（'GET'、parser: …）。
    //   ⚠️ **$ 开头也算续段** —— `'${Uri.encodeComponent(name)}'` 这种
    //   整段都是插值、但它**拼在路径后面** ⇒ ⇒ 是路径的一段。
    return /^[A-Za-z0-9_/${]/.test(v) && !/^\s/.test(v);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // ⚠️ **注释行整行不算**（// /// * /*）—— 必须在**拼接之前**判：
    //   先拼后跳 ⇒ ⇒ 注释里反引号包着的路径会变成**假依赖**。
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      out.push({ value: null, line: i });
      continue;
    }
    const spans = litSpans(line);
    if (!spans.length) {
      out.push({ value: null, line: i });
      continue;
    }
    // ⚠️ **本行末尾的字面量**有可能与**下一行开头**的那个相邻拼接。
    const last = spans[spans.length - 1];
    const tail = line.slice(last.end);
    const next = lines[i + 1];
    let merged = null;
    let consumedNextFirst = false;
    if (next !== undefined && /^\s*$/.test(tail)) {
      const nextSpans = litSpans(next);
      const first = nextSpans[0];
      if (first && /^\s*$/.test(next.slice(0, first.start))) {
        // ⚠️ **两段之间只能有空白** ⇒ ⇒ 有逗号/括号 ⇒ ⇒ 不是拼接。
        const gap = tail + next.slice(0, first.start);
        if (/^\s*$/.test(gap) && isPathContinuation(first.value)) {
          merged = { value: last.value + first.value, line: i };
          consumedNextFirst = true;
        }
      }
    }
    if (merged) {
      // ⚠️⚠️ **只丢「被合并的那两段」**（2026-12-03 当场撞到）：
      //   早先版本把「合并行的其它字面量」＋「被吃行的其它字面量」**全丢了**
      //   ⇒ ⇒ 那两行上的**真实依赖**会**静默消失** ⇒ ⇒ 真缺口被洗绿。
      //   ⇒ ⇒ 现在：合并行**除末尾那段**以外照旧入库；
      //   被吃行**除开头那段**以外照旧入库。
      for (const s of spans.slice(0, spans.length - 1)) out.push({ value: s.value, line: i });
      out.push(merged);
      if (consumedNextFirst && lines[i + 1] !== undefined) {
        const nextSpans = litSpans(lines[i + 1]);
        for (const s of nextSpans.slice(1)) out.push({ value: s.value, line: i + 1 });
        i += 1; // 跳过下一行（它的第一段已被合并吃掉）
      }
      continue;
    }
    // ⚠️ **同行真相邻**（Dart 允许 `'a' 'b'` 写在同一行）⇒ ⇒ 也要拼。
    //   ⚠️ **间隔里只能有空白** —— 有逗号／括号 ⇒ ⇒ 那是**另一个参数**
    //   （'GET', '/api/…'）⇒ ⇒ 拼起来会造出**不存在的路径** ⇒ ⇒ 洗绿。
    for (let k = 0; k < spans.length; k++) {
      const cur = spans[k];
      const nxt = spans[k + 1];
      if (nxt && /^\s*$/.test(line.slice(cur.end, nxt.start)) && isPathContinuation(nxt.value)) {
        out.push({ value: cur.value + nxt.value, line: i });
        k += 1; // 下一段已被吃掉
        continue;
      }
      out.push({ value: cur.value, line: i });
    }
  }
  return out;
}

/**
 * 从**代码文本**里提取客户端对端脑的路由依赖。
 *
 * ⚠️ **注释行不算**（// /// * /*）—— 注释里写「这条路由是……」不是依赖。
 * ⚠️ **中文散文里的路径不算** —— 「端脑没有『删除叶区』这张面（DELETE
 *   /api/telencephalon/agents/$id 不存在）」是一句话，不是路由。
 */
export function extractClientRoutesFromText(text, site = '<内存>', opts = {}) {
  // ⚠️ **宽口径**（2026-11-22 这一刀补的）：`/api/` 开头的一律进来。
  //   以前只认 `/api/telencephalon/` ＋ `/hippocampus/api/ontology/` ⇒ ⇒
  //   **flow 面**（`/api/flows*`，暂停/恢复那条链就在里面）与**别的仓的面**
  //   ⇒ ⇒ **从来没进过闸的视野** ⇒ ⇒ 「闸看不见」＝「闸不量」⇒ ⇒ 覆盖缺口。
  const wide = !!opts.wide;
  const out = new Map();
  // ⚠️ **Dart 相邻字面量拼接**（2026-12-03 这一刀）⇒ ⇒ 先把跨行相邻的那对
  //   拼成一条 ⇒ ⇒ 再走**同一套**路径识别与骨架归一（纪律一点没放松）。
  const lines = text.split(/\r?\n/);
  const pieces = joinAdjacentDartLiterals(lines);
  for (const piece of pieces) {
    if (piece.value === null) continue;
    const lit = piece.value;
    const i = piece.line;
    // ⚠️ **注释行不算**（// /// * /*）—— 注释里写「这条路由是……」不是依赖。
    //   ⚠️ 这条判据**在拼接层里**已经先判过（2026-12-03 当场撞到：
    //   先拼后跳 ⇒ ⇒ 注释里那个反引号包着的 `/hippocampus/api/ontology/…`
    //   会变成**假依赖** ⇒ ⇒ 真缺口被洗绿）。
    {
      // ⚠️ **两类面**：端脑自己的（/api/telencephalon/）＋ **透传面**
      //    （端脑把海马体整块 nest 在 /hippocampus 下 ⇒ ⇒ 那些也是端脑的路径）。
      //    ⇒ ⇒ 只认第一类 ⇒ ⇒ **本体面整片从这道闸的视野里消失**（实测：移动端
      //    那 5 条 `/hippocampus/api/ontology/…` 一条都没进依赖集）。
      let path = null;
      const at = lit.indexOf('/api/telencephalon/');
      if (at >= 0) {
        const prefix = lit.slice(0, at);
        if (CJK.test(prefix)) continue; // 散文
        path = lit.slice(at);
      } else {
        const oa = lit.indexOf('/hippocampus/api/ontology/');
        if (oa >= 0) {
          // ⚠️ 透传面的骨架**从 /hippocampus 起**算（那正是 nest 之后的完整前缀）
          path = lit.slice(oa);
        } else if (wide) {
          // ⚠️ **别的面**（这一刀补的）—— flow 面（/api/flows*，暂停/恢复那条链
          //   就在里面）、海马体的**内层**路径（/api/documents/* 那些）⇒ ⇒
          //   以前**一条都进不来** ⇒ ⇒ 「闸看不见」＝「闸不量」⇒ ⇒ 覆盖缺口
          //   要**出声**（进不进判红由「这张面挂没挂它」决定，不由这里决定）。
          if (lit.startsWith('/hippocampus/')) {
            path = lit; // 整条留着（nest 之后的完整前缀）
          } else {
            const wa = lit.indexOf('/api/');
            if (wa < 0) continue;
            const wprefix = lit.slice(0, wa);
            if (CJK.test(wprefix)) continue;
            path = lit.slice(wa);
          }
        } else {
          continue;
        }
      }
      // ⚠️ **只取路径那一段** —— 客户端的**错误消息里**也写着路径
      //    （例如 'GET /api/telencephalon/notifications → 状态码: 正文'）
      //    ⇒ ⇒ 那**不是依赖** ⇒ ⇒ 不截断的话骨架会被后面那句话污染
      //    ⇒ ⇒ 明明同一条路由却被判「查不到归因」（实测：那两条通知面）。
      const skel = toSkeleton(path.split(/\s/)[0]);
      if (!skel || skel === '/api/telencephalon') continue;
      if (!out.has(skel)) out.set(skel, { skeleton: skel, literals: new Set(), sites: [] });
      const rec = out.get(skel);
      rec.literals.add(lit);
      rec.sites.push(site + ':' + (i + 1));
    }
  }
  return out;
}

/**
 * 从端脑源码**文本**里提取 .route("…") 声明。
 *
 * ⚠️ 只认 .route( 形态 —— 注释里提到的路径不算声明。
 */
export function extractServerRoutesFromText(text, site = '<内存>') {
  const out = new Map();
  const re = /\.route\(\s*"([^"]+)"/g;
  // ⚠️ **注释里写的路由不算声明；测试模块里的也不算**（2026-11-22 这一刀）
  //   —— 被注释掉的 .route(…) 与 #[cfg(test)] mod tests { … } 里那几条
  //   ⇒ ⇒ 「声明面」多出**只在测试里存在**的路由 ⇒ ⇒ 「声明了但没挂」被灌水
  //   ⇒ ⇒ 那个诊断就废了（实测：providers.rs 3966 行的 /v1/models、
  //   voice.rs 1189 行的 /audio/transcriptions 都是测试里的）。
  const src = stripTestModules(stripComments(text));
  let m;
  while ((m = re.exec(src))) {
    const lit = m[1];
    const skel = toSkeleton(lit);
    if (!out.has(skel)) out.set(skel, { skeleton: skel, literals: new Set(), sites: [] });
    const rec = out.get(skel);
    rec.literals.add(lit);
    rec.sites.push(site);
  }
  return out;
}

/**
 * 从端脑的 api/mod.rs 读出** nest 前缀**（它把海马体那张脸挂在哪）。
 *
 * ⚠️ **为什么必须从源码读**：那是个**前缀** ⇒ ⇒ 客户端那几段前缀要靠它
 * ⇒ ⇒ 硬编码一份就是「三处各写一遍」⇒ ⇒ 任一处漂移就 404。
 */
export function readNestPrefix(text) {
  const m = String(text || '').match(/nest\("(\/[^"]*)"/);
  return m ? m[1] : '';
}

/**
 * 海马体那侧的路由声明 —— **骨架要带上 nest 前缀**（运行时是拼上去的）。
 *
 * ⚠️ **字面量保持原样**（`/api/ontology/…`）⇒ ⇒ 因为产物里就是**内层**
 *    那截字节 ⇒ ⇒ 前缀是**运行时**拼的，编译不进二进制 ⇒ ⇒ 字节扫描只能用内层。
 */
export function extractHippoRoutesFromText(text, nestPrefix, site = '<海马体>') {
  const out = new Map();
  const re = /\.route\(\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const lit = m[1];
    const skel = toSkeleton((nestPrefix || '') + lit);
    if (!out.has(skel)) out.set(skel, { skeleton: skel, literals: new Set(), sites: [] });
    const rec = out.get(skel);
    rec.literals.add(lit);
    rec.sites.push(site);
  }
  return out;
}

/**
 * 产物面**形态**探测 ＋ **路由表重建**（2026-11-22 这一刀补的）。
 *
 * ⚠️ **为什么要有这一档**：产物里「这段字面量是不是一个独立字符串」这件事
 * 取决于**链接形态**，不取决于我们 ⇒ ⇒ 判据必须**跟着产物走**。
 *
 * ⚠️ **实测（两份真产物）**：手机端 jniLibs 那份（11-21）——闸要量的 46 条
 *   路由字面量**一条 NUL 终止都没有**（46 条裸在、0 条真缺）；release 中间件
 *   那份（11-18）也一样（42 条裸在 ＋ 4 条真缺、**0 条 NUL 终止**）
 *   ⇒ ⇒ 合并形态是这一族产物的**常态**，不是偶然。
 *   而相邻的路由路径是**直接连着**的：「/lobes/list」后面紧跟「/lobes/models」
 *   ⇒ ⇒ 那是 Rust 的 **merge-strings（字符串合并）**形态
 *   ⇒ ⇒ 「literal ＋ NUL」那条严格判据在这族产物上**必然失效**
 *   ⇒ ⇒ 把**真在场**判成「不在」⇒ ⇒ **46 条全是假红**。
 *
 * ⚠️ **合并形态 ≠ 不可判** —— 这是本刀最值钱的一格：
 *   合并形态下**字符串边界不可见**，但**路由表本身是可见的**：
 *   那一族产物里，路由路径是**连排的一条表**（`…/lobes/runtime/{name}`
 *   ＋`/lobes/list`＋`/lobes/models`…）⇒ ⇒ 每条路径都从 **`/api/`** 起头
 *   ⇒ ⇒ 按 `/api/` 起点做**最长匹配**解析 ⇒ ⇒ 就能**重建那张表**
 *   ⇒ ⇒ 「这条路由**是不是表里的一行**」是可判的
 *   ⇒ ⇒ 「短路由被长路由顶替」那一族（假绿）**仍然判红**。
 */
export function parseRouteTable(buf, declaredLiterals) {
  const lits = [...new Set(declaredLiterals || [])]
    .filter((l) => typeof l === 'string' && l.startsWith('/api/'))
    .sort((a, b) => b.length - a.length);
  const KEY = 20;
  const byKey = new Map();
  const keyLens = new Set();
  for (const l of lits) {
    const k = l.slice(0, KEY);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(l);
    keyLens.add(k.length);
  }
  const lens = [...keyLens].sort((a, b) => b - a);
  const table = new Map();
  let p = 0;
  while (p < buf.length) {
    const idx = buf.indexOf('/api/', p, 'latin1');
    if (idx < 0) break;
    let hit = null;
    for (const kl of lens) {
      const cands = byKey.get(buf.slice(idx, idx + kl).toString('latin1'));
      if (!cands) continue;
      for (const l of cands) {
        if (buf.slice(idx, idx + l.length).toString('latin1') === l) { hit = l; break; }
      }
      if (hit) break;
    }
    if (hit) {
      table.set(hit, { index: idx, nul: buf[idx + hit.length] === 0 });
      p = idx + hit.length;
    } else {
      p = idx + 5;
    }
  }
  return table;
}

/**
 * 产物面**形态** —— 从重建出来的那张表读。
 *
 * · `nul-terminated`：认出的那几条**各自 NUL 终止** ⇒ ⇒ 老形态
 *   （每条路由路径是一个独立字符串）⇒ ⇒ 判据用**严格**口径。
 * · `merged-strings`：认出的那几条**后面不是 NUL**（下一条路径直接连着）
 *   ⇒ ⇒ 合并形态 ⇒ ⇒ 判据改用**重建路由表**口径。
 * · `unknown`：一条都认不出 ⇒ ⇒ 这份产物根本不是这份大脑。
 */
export function detectArtifactLayout(table) {
  if (!table || table.size === 0) return 'unknown';
  let nul = 0;
  for (const [, hit] of table) if (hit.nul) nul++;
  return nul * 2 >= table.size ? 'nul-terminated' : 'merged-strings';
}

/**
 * 按**形态**给产物面判据。
 *
 * · NUL 形态 ⇒ ⇒ **严格**：「这条路径是不是一个**独立字符串**」
 *   ⇒ ⇒ 老判据原样保留（零回归）⇒ ⇒ 防短路由被长路由的**前缀**顶替。
 * · 合并形态 ⇒ ⇒ **重建路由表**：「这条路径**是不是表里的一行**」
 *   ⇒ ⇒ 「短路由被长路由顶替」那一族**仍然判红**（前缀假绿不复发）。
 *
 * ⚠️ **换成表口径后仍然有牙**：产物**真的旧**（那条路由压根没编进去）
 *   ⇒ ⇒ 那条路径**不在表里**⇒ ⇒ 判缺 ⇒ ⇒ 「产物落后」这一族照样被逮到
 *   （实测：11-18 那份 release 产物**恰好 4 条真缺**照样判红）。
 */
export function makeArtifactJudge(buf, declaredLiterals) {
  const table = parseRouteTable(buf, declaredLiterals);
  const layout = detectArtifactLayout(table);
  const strict = layout === 'nul-terminated';
  return {
    layout,
    table,
    tableSize: table.size,
    has: (literal) => {
      const hit = table.get(literal);
      if (!hit) return false;
      return strict ? hit.nul : true;
    },
  };
}

/**
 * 核心判据（纯函数 ⇒ 自检直接喂内存夹具）。
 *
 * @param client  客户端依赖（Map<skeleton, rec>）
 * @param server  端脑源码声明（Map<skeleton, rec>）
 * @param has     (literal) => boolean —— 产物里有没有这段字节
 */
export function findRouteGaps({ client, server, mounted, has }) {
  const missing = [];
  const unresolved = [];
  const unmounted = [];
  let matched = 0;
  // ⚠️ **真相面**：给了 mounted（这张面真的挂着的）就以它为准；没给
  //   （自检的旧夹具）⇒ ⇒ 退回「端脑源码声明」那张表（原样保留，零回归）。
  const truth = mounted || server;
  for (const [skel, c] of client) {
    const s = server.get(skel);
    const m = truth.get(skel);
    if (!m) {
      if (s && mounted) {
        // ⚠️⚠️ **「声明」≠「挂上」**（2026-11-22 这一刀）——
        //   端脑**写了**这条路由 ≠ ⇒ **这张脸挂了**它 ⇒ ⇒ 真机上就是 404
        //   ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 旧判据（只看源码里有没有这个字符串）
        //   ⇒ ⇒ **结构性查不到**这一族 ⇒ ⇒ 这一格必须自己判红。
        unmounted.push({ skeleton: skel, client: c, server: s });
        continue;
      }
      unresolved.push({ skeleton: skel, client: c, why: '端脑源码里没有同骨架的声明' });
      continue;
    }
    // ⚠️ 真相面里的**完整字面量**才是产物里该有的那段字节。
    const full = [...m.literals].filter(
      (l) => l.startsWith('/api/') || l.startsWith('/hippocampus/'),
    );
    if (full.length === 0) {
      unresolved.push({
        skeleton: skel,
        client: c,
        why: '端脑源码里是嵌套子路径（拼不出完整字面量）',
      });
      continue;
    }
    const literal = full[0];
    if (has(literal)) {
      matched++;
      continue;
    }
    missing.push({ skeleton: skel, literal, client: c, server: s });
  }
  // ⚠️ **本体面「归不了因」＝ 端脑/海马体源码里没有这条路由**
  //    ⇒ ⇒ 客户端在调、源码里没有 ⇒ ⇒ 真机上 404 ⇒ ⇒ **该红**（不是「只报」）。
  //    ⚠️ 只针对**本体面**这一族 ⇒ ⇒ 其余面「归不了因只报不红」的纪律不变。
  const ontologyUnresolved = unresolved.filter(
    (u) => u.skeleton.indexOf('/hippocampus/api/ontology/') === 0
  );
  return { missing, unresolved, matched, ontologyUnresolved, unmounted };
}

// ────────────────────────────────────────────────────────────────────────────
// 文件系统那几层
// ────────────────────────────────────────────────────────────────────────────

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** 客户端依赖（移动端 Dart 全部文件）。 */
export function collectClientRoutes(dir = MOBILE_LIB, opts = {}) {
  const out = new Map();
  if (!existsSync(dir)) return out;
  for (const file of walk(dir)) {
    if (!file.endsWith('.dart')) continue;
    const part = extractClientRoutesFromText(readFileSync(file, 'utf8'), relative(ROOT, file), opts);
    for (const [k, v] of part) {
      if (!out.has(k)) out.set(k, { skeleton: k, literals: new Set(), sites: [] });
      const rec = out.get(k);
      for (const l of v.literals) rec.literals.add(l);
      rec.sites.push(...v.sites);
    }
  }
  return out;
}

/**
 * 自检夹具：造一棵**假的端脑 src 树**（面清单重建要读文件 ⇒ ⇒ 得有文件）。
 *
 * ⚠️ 落在系统临时目录 ⇒ ⇒ 不进仓、不留痕。
 */
export function faceFixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'face-routes-'));
  for (const [rel, content] of Object.entries(files)) {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
  }
  return dir;
}

/**
 * 真相面：**字面量表 ⇒ 骨架表**（与「声明面」同形 ⇒ ⇒ 判据能对账）。
 *
 * ⚠️ **依据要留着**（每条挂着的路由记「哪个文件 → 哪几个函数」）⇒ ⇒
 *   报告里能说出「它凭什么在面」⇒ ⇒ 不是一张没出处的名单。
 */
export function skeletonMapOf(literalMap) {
  const out = new Map();
  for (const [lit, recs] of literalMap) {
    const skel = toSkeleton(lit);
    if (!out.has(skel)) out.set(skel, { skeleton: skel, literals: new Set(), sites: [] });
    const rec = out.get(skel);
    rec.literals.add(lit);
    for (const r of recs) {
      const where = relative(ROOT, r.file) + ' → ' + r.chain.join(' → ');
      if (!rec.sites.includes(where)) rec.sites.push(where);
    }
  }
  return out;
}

/** 端脑源码声明（兄弟仓）。 */
export function collectServerRoutes(dir = SIBLING_TEL) {
  const out = new Map();
  if (!existsSync(dir)) return out;
  for (const file of walk(dir)) {
    if (!file.endsWith('.rs')) continue;
    const part = extractServerRoutesFromText(readFileSync(file, 'utf8'), relative(ROOT, file));
    for (const [k, v] of part) {
      if (!out.has(k)) out.set(k, { skeleton: k, literals: new Set(), sites: [] });
      const rec = out.get(k);
      for (const l of v.literals) rec.literals.add(l);
      rec.sites.push(...v.sites);
    }
  }
  return out;
}

/** 产物：jniLibs 下**逐 ABI** 的 .so。 */
export function collectArtifacts(dir = JNI_LIBS) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const abi of readdirSync(dir, { withFileTypes: true })) {
    if (!abi.isDirectory()) continue;
    const so = join(dir, abi.name, SO_NAME);
    if (!existsSync(so)) continue;
    out.push({ abi: abi.name, path: so, bytes: statSync(so).size });
  }
  return out;
}

// ────────────────────────────────────────────────────────────────────────────
// 主流程
// ────────────────────────────────────────────────────────────────────────────

/** 命令行参数（可覆盖路径 ⇒ 反向验证要能换产物）。 */
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--artifacts') out.artifacts = argv[++i];
    else if (a === '--server-dir') out.serverDir = argv[++i];
    else if (a === '--client-dir') out.clientDir = argv[++i];
  }
  return out;
}

/**
 * 产物面判据**口径** —— 换判据必须**出声**（不许悄悄换）。
 */
const LAYOUT_CALIBER = {
  'nul-terminated':
    '「这条路径是不是一个**独立字符串**」（literal ＋ NUL 终止）—— 老口径，原样保留',
  'merged-strings':
    '**从字节里重建那张路由路径表**（按 /api/ 起点做最长匹配解析）—— ' +
    '「是不是表里的一行」⇒ ⇒ 字符串边界虽不可见，但**表**是可判的',
  'unknown':
    '**一条路由路径都认不出** ⇒ ⇒ 这份产物根本不是这份大脑',
};

function main(argv) {
  const args = parseArgs(argv);
  const clientDir = args.clientDir ? resolve(args.clientDir) : MOBILE_LIB;
  const serverDir = args.serverDir ? resolve(args.serverDir) : SIBLING_TEL;
  const artifactsDir = args.artifacts ? resolve(args.artifacts) : JNI_LIBS;

  console.log(line);
  console.log('端脑 HTTP 路由面 —— 产物级一致性校验');
  console.log(line);

  const client = collectClientRoutes(clientDir, { wide: true });
  const server = collectServerRoutes(serverDir);
  const artifacts = collectArtifacts(artifactsDir);

  // ⚠️⚠️ **那张脸**（2026-11-22 这一刀）—— 真相面不是「端脑整仓声明」，
  //   而是「**这张脸真的挂着的**」⇒ ⇒ 端脑面（装配清单重建）＋ nest 层。
  //   ⚠️ **profile 从打包脚本的默认值读**（不是写死）⇒ ⇒ 判据与被测物同构。
  const profile = args.profile ? args.profile : readBuildProfile(BUILD_SCRIPT);
  const profileFeatures = PROFILE_FEATURES[profile] || PROFILE_FEATURES[DEFAULT_PROFILE];
  const faceContentName = PROFILE_FACE[profile] || 'Full';
  const faceContent = FACE_CONTENT[faceContentName] || FACE_CONTENT.Full;
  const face = collectFaceRoutes({
    crateSrc: dirname(serverDir),
    entryModule: FACE_ENTRY_MODULE,
    entryFn: FACE_ENTRY_FN,
    profile: new Set(profileFeatures),
  });
  const mounted = skeletonMapOf(face.mounted);

  // ⚠️ **本体面住海马体仓**（端脑只负责把它 nest 进去）⇒ ⇒ 归因面要加它。
  //    ⚠️ 骨架带 **nest 前缀**（客户端打的是拼好之后的完整路径）⇒ ⇒
  //    而**字面量保持内层**（产物里就是内层那截字节 ⇒ ⇒ 前缀是运行时拼的）。
  const nestPrefix = existsSync(SIBLING_TEL_API_MOD)
    ? readNestPrefix(readFileSync(SIBLING_TEL_API_MOD, 'utf8'))
    : '';
  const haveHippo = existsSync(SIBLING_HIPPO_LIB);
  let hippoCount = 0;
  const hippo = haveHippo && nestPrefix
    ? extractHippoRoutesFromText(readFileSync(SIBLING_HIPPO_LIB, 'utf8'), nestPrefix)
    : new Map();
  hippoCount = hippo.size;
  for (const [k, v] of hippo) if (!server.has(k)) server.set(k, v);
  // ⚠️ **nest 层**（FaceContent::Full 才有）⇒ ⇒ 那层面的路由**也在面**上。
  //   ⚠️ 手机端 mobile-memory 档就是 Full（实测：encephalon/src/mobile/mod.rs
  //   ⇒ ⇒ FaceContent::Full）⇒ ⇒ 本体面那几条**归得了因**。
  if (faceContent.hippocampusNest) {
    for (const [k, v] of hippo) {
      if (mounted.has(k)) continue;
      mounted.set(k, {
        skeleton: k,
        literals: new Set(v.literals),
        sites: ['海马体 nest 层（' + nestPrefix + '　FaceContent::Full）'],
      });
    }
  }

  const haveServer = existsSync(serverDir);
  console.log('客户端依赖（' + relative(ROOT, clientDir) + ' 里提取）: ' + client.size + ' 条');
  console.log('端脑源码声明（' + relative(ROOT, serverDir) + '）: ' + (haveServer ? server.size + ' 条' : '**不在**'));
  console.log('那张脸挂着的路由（装配清单重建）: ' + mounted.size + ' 条　profile=' + profile +
    '　face=' + faceContentName + '（端脑面 ' + face.mounted.size + ' 条 ＋ nest 层 ' +
    (faceContent.hippocampusNest ? '有' : '无') + '）');
  // ⚠️ **「声明了但这张面没挂」** —— 端脑**写了**却没人挂 ⇒ ⇒ 客户端一旦依赖
  //   就是 404 ⇒ ⇒ 旧判据把它算成「端脑有」⇒ ⇒ 「产物缺 N 条」被稀释。
  const deadRoutes = [];
  for (const [skel, rec] of server) {
    if (mounted.has(skel)) continue;
    deadRoutes.push({ skeleton: skel, sites: rec.sites, literals: [...rec.literals] });
  }
  console.log('端脑源码里写了、**这张面没挂**（死路由/别的面）: ' + deadRoutes.length + ' 条');
  for (const d of deadRoutes) {
    console.log('  · ' + d.skeleton + '　← ' + d.sites.slice(0, 2).join(', '));
  }

  // ⚠️ **跨面**（2026-11-22 这一刀）—— 客户端在调、端脑那张面**没有**、
  //   **别的仓那张面有** ⇒ ⇒ 客户端打的是端脑 ⇒ ⇒ 真机必然 404 ⇒ ⇒ 「失败长得像成功」。
  //   ⚠️ 这一族**只报不红**（缺哪张面 ⇒ ⇒ 判红就是「构造出来的红」）⇒ ⇒ 但**必须
  //   指名道姓**（归哪个仓那张面）⇒ ⇒ 「查不到归因」那一族才**分得开**「归因得到」
  //   与「压根没有这条路由」。
  const crossFaces = [];
  for (const f of CROSS_REPO_FACES) {
    let root = null;
    try { root = sibling(ROOT, f.repo); } catch { root = null; }
    if (root && existsSync(root)) crossFaces.push({ ...f, root });
  }
  const cross = collectCrossRepoRoutes(
    crossFaces,
    { existsSync, readFileSync, readdirSync },
    toSkeleton,
  );
  const crossFaceHits = [];
  for (const [skel, c] of client) {
    if (server.has(skel)) continue;
    const owner = cross.index.get(skel);
    if (!owner) continue;
    crossFaceHits.push({ skeleton: skel, client: c, owner });
  }
  const crossPresent = cross.perFace.filter((f) => f.present);
  console.log('跨仓面索引（谁拥有哪条路由）: ' + cross.index.size + ' 条（' +
    crossPresent.length + ' 个仓在场: ' +
    crossPresent.map((f) => f.label + ' ' + f.count).join('，') + '）');
  console.log('**跨面**（归别的仓那张面、而客户端打的是端脑 ⇒ ⇒ 真机 404）: ' +
    crossFaceHits.length + ' 条');
  for (const h of crossFaceHits) {
    console.log('  · ' + h.skeleton + '　← ' + h.owner.label + ' 那张面（' +
      h.owner.sites.slice(0, 1).join(', ') + '）');
    console.log('      客户端: ' + h.client.sites.slice(0, 2).join(', '));
    console.log('      ⇒ ⇒ 端脑**从来没**这条路由 ⇒ ⇒ 手机只配一个地址（端脑）' +
      '⇒ ⇒ 真机必然 404 ⇒ ⇒ 「失败长得像成功」。');
  }
  console.log('产物（' + relative(ROOT, artifactsDir) + ' 逐 ABI）: ' + artifacts.length + ' 份');
  for (const a of artifacts) {
    console.log('  · ' + a.abi + '  ' + (a.bytes / 1024 / 1024).toFixed(1) + 'MB  ' + a.path);
  }
  console.log('');

  let failed = 0;

  // ⚠️ **判不了 ≠ 通过** —— 没有端脑源码就归不了因（分不清「端脑从来没有这条
  //   路由」与「你编出来的大脑旧了」）；没有产物就没得比。
  //   ⇒ ⇒ 两种都缺 ⇒ **退出码 2** ⇒ 绝不拿「构造出来的零」冒充验证。
  if (!haveServer || artifacts.length === 0) {
    if (!haveServer) {
      console.log('  ! 端脑源码不在 ⇒ **无法归因**（分不清「端脑从来没有这条」' +
        '与「你编出来的大脑旧了」）⇒ ⇒ 修法：把 ../telencephalon 放回同级目录。');
    }
    if (artifacts.length === 0) {
      console.log('  ! 产物（libencephalon.so）不在 ⇒ 判不了（它被 gitignore，' +
        '干净 checkout 没有）⇒ ⇒ 修法：先编出手机端那份大脑（build-android.ps1）。');
    }
    console.log('');
    console.log('⇒ **判不了**（退出码 2）—— 这一格不能算「通过」。');
    // ⚠️ **这里必须是字面的 exit(2)** —— 闸纪律闸的 D5（no-cannot-judge-exit）
    //   认的形状是「字面 exit(2)」**或**「exit(某函数) 且该函数 return 2」。
    //   ⚠️ 上一版写的是 process.exit(main(...)) ⇒ ⇒ 形状检测认不出「2 能不能到
    //   达 exit」⇒ ⇒ 纪律闸把本闸记成「没有那一档」的新缺口 ⇒ ⇒ **新增即错**。
    //   ⇒ ⇒ 纪律是**可执行**的：不合纪律的闸会被自己的治理闸当场抓住。
    process.exit(2);
  }

  // ⚠️ **产物面判据必须跟着产物形态走** —— 换判据要在输出里**出声**
  //    （悄悄换 ⇒ ⇒ 「失败长得像成功」）。
  const declaredLiterals = [];
  for (const [, rec] of server) {
    for (const l of rec.literals) if (l.startsWith('/api/')) declaredLiterals.push(l);
  }
  // ⚠️⚠️ **这张面的字面量也要进候选**（2026-11-22 这一刀）——
  //   flow 面在 src/flow/api/（**不在** src/api/）⇒ ⇒ 只扫 src/api
  //   ⇒ ⇒ 那 11 条**连候选都不是** ⇒ ⇒ 重建出来的表里根本没有它们
  //   ⇒ ⇒ 客户端真在调的 flow 路由会**凭空判缺**（假红）。
  for (const [, rec] of mounted) {
    for (const l of rec.literals) {
      if (l.startsWith('/api/') && !declaredLiterals.includes(l)) declaredLiterals.push(l);
    }
  }

  for (const a of artifacts) {
    const buf = readFileSync(a.path);
    // ⚠️ **判据跟着产物形态走**（2026-11-22 这一刀）——
    //    · NUL 形态 ⇒ ⇒ **严格**：「这条路径是不是一个**独立字符串**」
    //      ⇒ ⇒ 防**子串把短的那条顶掉**（`/api/ontology/{tenant}/templates`
    //      是 `…/{id}` 的**前缀** ⇒ ⇒ 只判子串 ⇒ ⇒ 那条短路由「凭空在」
    //      ⇒ ⇒ **假绿**（实测：换产物的真变异 M10 被这个顶掉）。
    //    · 合并形态 ⇒ ⇒ **重建那张路由路径表**：「是不是表里的一行」
    //      ⇒ ⇒ 同一族假绿**仍然判红**（表里没有就是没有）。
    const judge = makeArtifactJudge(buf, declaredLiterals);
    const { missing, unresolved, matched, ontologyUnresolved, unmounted } = findRouteGaps({
      client, server, mounted, has: judge.has,
    });
    console.log('── ABI ' + a.abi + ' ──');
    console.log('  产物形态: ' + judge.layout + '　判据口径: ' + LAYOUT_CALIBER[judge.layout]);
    console.log('  从字节里重建的路由表: ' + judge.tableSize + ' 行（源码声明 ' +
    declaredLiterals.length + ' 条）');
    console.log('  端脑源码里有、产物里也有: ' + matched + ' 条');
    console.log('  端脑源码里有、**产物里没有**: ' + missing.length + ' 条');
    console.log('  端脑源码里有、**这张面没挂**（⇒ 真机上 404）: ' + unmounted.length + ' 条');
    // ⚠️ **另一个方向**：这张面**挂着**、产物里**没有** ⇒ ⇒ 产物真落后。
    const faceAbsent = [];
    for (const [, rec] of mounted) {
      for (const l of rec.literals) {
        if (!l.startsWith('/api/')) continue;
        if (!judge.table.has(l) && !faceAbsent.includes(l)) faceAbsent.push(l);
      }
    }
    console.log('  **这张面挂着、产物里没有**（⇒ 产物真落后）: ' + faceAbsent.length + ' 条');
    for (const l of faceAbsent.slice(0, 20)) console.log('    · ' + l);
    console.log('  查不到归因（**哪张面都没有** ⇒ 闸从来没量过这一面）: ' + unresolved.length + ' 条' +
      (ontologyUnresolved.length ? '（**其中本体面 ' + ontologyUnresolved.length + ' 条 ⇒ ⇒ 判红**）' : ''));
    for (const u of unresolved.slice(0, 30)) {
      console.log('    · ' + u.skeleton + '　← ' + [...u.client.sites].slice(0, 2).join(', '));
    }
    if (unresolved.length > 30) console.log('    … 还有 ' + (unresolved.length - 30) + ' 条');
    for (const m of missing) {
      console.error('  ✗ ' + m.skeleton);
      console.error('      端脑源码: ' + [...m.server.sites].join(', ') +
        '   字面量: ' + m.literal);
      console.error('      客户端: ' + [...m.client.sites].join(', '));
      console.error('      ⇒ 这条功能在真机上**根本不存在**（404）⇒ ⇒ 界面只会显示' +
        '一条原始错误 ⇒ ⇒ **失败长得像成功**。');
      console.error('      ⇒ 修法：重新编出手机端那份大脑（这份 .so 是旧的）。');
    }
    for (const u of unmounted) {
      console.error('  ✗ ' + u.skeleton);
      console.error('      端脑源码里**写了**这条路由，但**这张脸没挂它** ⇒ ⇒ 真机上 404');
      console.error('      声明处: ' + [...u.server.sites].slice(0, 3).join(', '));
      console.error('      客户端: ' + [...u.client.sites].join(', '));
      console.error('      ⇒ ⇒ 「端脑有这条路由」是个**假事实** ⇒ ⇒ 失败长得像成功。');
      console.error('      ⇒ 修法：把那个 router merge 进这张脸（api/mod.rs 的装配清单）。');
    }
    for (const u of ontologyUnresolved) {
      console.error('  ✗ ' + u.skeleton);
      console.error('      ' + u.why + ' ⇒ ⇒ 客户端在调这条**本体路由**，端脑/海马体源码里却没有');
      console.error('      客户端: ' + [...u.client.sites].join(', '));
      console.error('      ⇒ ⇒ 真机上整块 404 ⇒ ⇒ **失败长得像成功**。');
    }
    failed += missing.length + ontologyUnresolved.length + unmounted.length;
  }

  console.log('');
  if (failed > 0) {
    console.error('✗ 端脑路由面校验未通过（' + failed + ' 条阻断）。');
    return 1;
  }
  console.log('✓ 端脑路由面校验通过。');
  return 0;
}

// ────────────────────────────────────────────────────────────────────────────
// 判据自检（造夹具 ⇒ 证明这把闸**有牙**）
// ────────────────────────────────────────────────────────────────────────────

function selfTest() {
  const cases = [];
  const check = (name, fn) => {
    try {
      fn();
      cases.push({ name, ok: true });
    } catch (e) {
      cases.push({ name, ok: false, err: e.message });
    }
  };

  const CLIENT = "final r = await _get('/api/telencephalon/lobes/capability-defaults');";
  const SERVER = '.route("/api/telencephalon/lobes/capability-defaults", get(get_defaults))';

  check('① 客户端依赖：从代码里提取得到', () => {
    const c = extractClientRoutesFromText(CLIENT);
    if (c.size !== 1) throw new Error('期望 1 条，实际 ' + c.size);
  });

  check('② 注释里的路径**不算**依赖', () => {
    const c = extractClientRoutesFromText('// GET /api/telencephalon/lobes/capability-defaults');
    if (c.size !== 0) throw new Error('注释被算成依赖了：' + c.size);
  });

  check('③ 中文散文里的路径**不算**依赖', () => {
    const c = extractClientRoutesFromText(
      "const msg = '端脑没有这张面（DELETE /api/telencephalon/agents/$id 不存在）';",
    );
    if (c.size !== 0) throw new Error('散文被算成依赖了：' + c.size);
  });

  check('④ 路径参数归一成同一骨架', () => {
    const a = toSkeleton('/api/telencephalon/agents/{name}/config');
    const b = toSkeleton('/api/telencephalon/agents/' + '$' + '{x}/config');
    if (a !== b) throw new Error('骨架不一致：' + a + ' vs ' + b);
  });

  check('⑤ 端脑源码有、产物没有 ⇒ **恰好 1 红**', () => {
    const c = extractClientRoutesFromText(CLIENT);
    const s = extractServerRoutesFromText(SERVER);
    const g = findRouteGaps({ client: c, server: s, has: () => false });
    if (g.missing.length !== 1) throw new Error('期望恰好 1 条红，实际 ' + g.missing.length);
    if (g.missing[0].literal !== '/api/telencephalon/lobes/capability-defaults') {
      throw new Error('字面量不对：' + g.missing[0].literal);
    }
  });

  check('⑥ 产物里有 ⇒ 0 红', () => {
    const c = extractClientRoutesFromText(CLIENT);
    const s = extractServerRoutesFromText(SERVER);
    const g = findRouteGaps({
      client: c,
      server: s,
      has: (l) => l === '/api/telencephalon/lobes/capability-defaults',
    });
    if (g.missing.length !== 0) throw new Error('期望 0 条红，实际 ' + g.missing.length);
    if (g.matched !== 1) throw new Error('期望命中 1 条，实际 ' + g.matched);
  });

  check('⑦ 端脑源码里没有 ⇒ **不判红**（只列未归因）', () => {
    const c = extractClientRoutesFromText(CLIENT);
    const s = extractServerRoutesFromText('');
    const g = findRouteGaps({ client: c, server: s, has: () => false });
    if (g.missing.length !== 0) throw new Error('不该判红，却红了 ' + g.missing.length);
    if (g.unresolved.length !== 1) throw new Error('期望 1 条未归因，实际 ' + g.unresolved.length);
  });

  check('⑧ 透传面（/hippocampus/api/ontology/…）**也要**算客户端依赖', () => {
    const c = extractClientRoutesFromText(
      "final r = await _get('/hippocampus/api/ontology/\${tenant}/templates');",
    );
    if (c.size !== 1) throw new Error('期望 1 条，实际 ' + c.size);
    if (!c.has('/hippocampus/api/ontology/*/templates')) {
      throw new Error('骨架不对：' + [...c.keys()].join(','));
    }
  });

  check('⑨ 海马体那侧（骨架带 nest 前缀）能归因到客户端那条', () => {
    const c = extractClientRoutesFromText(
      "final r = await _get('/hippocampus/api/ontology/\${tenant}/templates');",
    );
    const h = extractHippoRoutesFromText(
      '.route("/api/ontology/{tenant}/templates", get(list_templates))',
      '/hippocampus',
    );
    const g = findRouteGaps({ client: c, server: h, has: () => true });
    if (g.matched !== 1) throw new Error('期望命中 1 条，实际 ' + g.matched);
    if (g.ontologyUnresolved.length !== 0) {
      throw new Error('不该有本体面未归因，实际 ' + g.ontologyUnresolved.length);
    }
  });

  check('⑩ 本体面归不了因 ⇒ ⇒ **恰好 1 红**（不许只报）', () => {
    const c = extractClientRoutesFromText(
      "final r = await _get('/hippocampus/api/ontology/\${tenant}/templates');",
    );
    const g = findRouteGaps({ client: c, server: new Map(), has: () => true });
    if (g.ontologyUnresolved.length !== 1) {
      throw new Error('期望 1 条本体面未归因，实际 ' + g.ontologyUnresolved.length);
    }
  });

  // ⚠️ **形态自适应那一族**（2026-11-22 这一刀补的）——
  //   产物是 Rust **merge-strings** 形态 ⇒ ⇒ 「literal ＋ NUL」把**真在场**
  //   判成「不在」⇒ ⇒ 46 条假红 ⇒ ⇒ 判据必须跟着形态走
  //   ⇒ ⇒ 而**换判据不能把牙换掉**（下面 ⑬⑭ 两道就是那两颗牙）。

  const MERGED_A = '/api/telencephalon/lobes/list';
  const MERGED_B = '/api/telencephalon/lobes/models';
  const MERGED_SHORT = '/api/telencephalon/tasks';
  const MERGED_LONG = '/api/telencephalon/tasks/{id}';

  const clientOf = (lit) =>
    extractClientRoutesFromText("final r = await _get('" + lit + "');");
  const serverOf = (lit) =>
    extractServerRoutesFromText('.route("' + lit + '", get(h))');

  check('⑪ 形态探测：NUL 形态 / 合并形态 / 一条都没有，三态分得开', () => {
    const nul = Buffer.from(MERGED_A + '\0' + MERGED_B + '\0', 'latin1');
    const merged = Buffer.from(MERGED_A + MERGED_B, 'latin1');
    const none = Buffer.from('nothing here', 'latin1');
    if (makeArtifactJudge(nul, [MERGED_A, MERGED_B]).layout !== 'nul-terminated') {
      throw new Error('NUL 形态没认出来');
    }
    if (makeArtifactJudge(merged, [MERGED_A, MERGED_B]).layout !== 'merged-strings') {
      throw new Error('合并形态没认出来');
    }
    if (makeArtifactJudge(none, [MERGED_A, MERGED_B]).layout !== 'unknown') {
      throw new Error('unknown 没认出来');
    }
  });

  check('⑫ 合并形态：**真在场不许判缺**（那 46 条假红的病根）', () => {
    const buf = Buffer.from(MERGED_A + MERGED_B, 'latin1');
    const judge = makeArtifactJudge(buf, [MERGED_A, MERGED_B]);
    if (!judge.has(MERGED_A)) throw new Error('合并形态下把真在场判成不在');
    const g = findRouteGaps({
      client: clientOf(MERGED_A), server: serverOf(MERGED_A), has: judge.has,
    });
    if (g.missing.length !== 0) throw new Error('期望 0 条红，实际 ' + g.missing.length);
  });

  check('⑬ 合并形态：**真缺仍然判红**（换判据不许把牙换掉）', () => {
    const buf = Buffer.from(MERGED_A + MERGED_B, 'latin1');
    const judge = makeArtifactJudge(buf, [MERGED_A, MERGED_B]);
    if (judge.has(MERGED_SHORT)) throw new Error('不在的路径居然判在场');
    const g = findRouteGaps({
      client: clientOf(MERGED_SHORT), server: serverOf(MERGED_SHORT), has: judge.has,
    });
    if (g.missing.length !== 1) throw new Error('期望恰好 1 条红，实际 ' + g.missing.length);
  });

  check('⑭ 合并形态：**短路由被长路由顶替仍然判红**（前缀假绿那一族）', () => {
    // 夹具里只有长那条 ⇒ 短那条的字节被长那条**顶着** ⇒ ⇒ 必须判缺
    const buf = Buffer.from(MERGED_LONG + '/api/telencephalon/other', 'latin1');
    const judge = makeArtifactJudge(buf, [MERGED_SHORT, MERGED_LONG]);
    if (!judge.has(MERGED_LONG)) throw new Error('长那条自己没认出来');
    if (judge.has(MERGED_SHORT)) throw new Error('短路由被长路由顶替了却判在场（假绿）');
    const g = findRouteGaps({
      client: clientOf(MERGED_SHORT), server: serverOf(MERGED_SHORT), has: judge.has,
    });
    if (g.missing.length !== 1) throw new Error('期望恰好 1 条红，实际 ' + g.missing.length);
  });

  check('⑮ NUL 形态：**严格判据原样保留**（老产物上不许放宽）', () => {
    const buf = Buffer.from(MERGED_A + '\0' + MERGED_B, 'latin1');
    const judge = makeArtifactJudge(buf, [MERGED_A, MERGED_B]);
    if (judge.layout !== 'nul-terminated') throw new Error('形态没认出来：' + judge.layout);
    if (!judge.has(MERGED_A)) throw new Error('NUL 终止的那条被误判成不在');
    if (judge.has(MERGED_B)) throw new Error('没有 NUL 终止的那条被放过了');
  });

  check('⑯ **尺子自己也要被量**：产物循环必须走形态自适应判据', () => {
    const src = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    if (src.indexOf('makeArtifactJudge(buf') < 0) {
      throw new Error('产物循环没走 makeArtifactJudge');
    }
    if (src.indexOf("const has = (literal) => buf.indexOf(literal + '\\0'") >= 0) {
      throw new Error('产物循环里还留着「literal ＋ NUL」那条一刀切判据');
    }
  });
  // ⚠️ **「面」这一维度**（2026-11-22 这一刀）——
  //   真相面不再是「端脑整仓声明」，而是「**这张脸真的挂着的**」⇒ ⇒
  //   旧判据（只看源码里有没有这个字符串）**结构性查不到**「声明了但没挂」
  //   那一族 ⇒ ⇒ 这一组用例就是**那颗新牙**的自证。

  check('⑰ 面清单：这张面**只**收真的 merge 进来的路由', () => {
    const dir = faceFixture({
      'api/mod.rs': [
        'pub fn build_unlocked() -> Router {',
        '    Router::new()',
        '        .merge(face_a::router())',
        '        .merge(face_b::router())',
        '}',
      ].join('\n'),
      'api/face_a.rs': 'pub fn router() -> Router { Router::new().route("/api/telencephalon/a", get(h)) }',
      'api/face_b.rs': 'pub fn router() -> Router { Router::new().route("/api/telencephalon/b", get(h)) }',
      'api/face_c.rs': 'pub fn router() -> Router { Router::new().route("/api/telencephalon/c", get(h)) }',
    });
    const r = collectFaceRoutes({
      crateSrc: dir, entryModule: 'api', entryFn: 'build_unlocked', profile: new Set(),
    });
    const keys = [...r.mounted.keys()].sort();
    if (keys.length !== 2) throw new Error('期望 2 条，实际 ' + keys.length + '：' + keys.join(','));
    if (!keys.includes('/api/telencephalon/a')) throw new Error('a 不在面');
    if (keys.includes('/api/telencephalon/c')) throw new Error('没 merge 的 c 被算进面了');
  });

  check('⑱ cfg 守卫：那个构建没开这个 feature ⇒ ⇒ 那组路由**不在面**', () => {
    const dir = faceFixture({
      'api/mod.rs': [
        'pub fn build_unlocked() -> Router {',
        '    Router::new().merge(face_a::router())',
        '    #[cfg(feature = "hippocampus")]',
        '    {',
        '        router = router.merge(face_b::router());',
        '    }',
        '}',
      ].join('\n'),
      'api/face_a.rs': 'pub fn router() -> Router { Router::new().route("/api/telencephalon/a", get(h)) }',
      'api/face_b.rs': 'pub fn router() -> Router { Router::new().route("/api/telencephalon/b", get(h)) }',
    });
    const off = collectFaceRoutes({
      crateSrc: dir, entryModule: 'api', entryFn: 'build_unlocked', profile: new Set(),
    });
    if ([...off.mounted.keys()].includes('/api/telencephalon/b')) {
      throw new Error('feature 关着却算进面了');
    }
    const on = collectFaceRoutes({
      crateSrc: dir, entryModule: 'api', entryFn: 'build_unlocked', profile: new Set(['hippocampus']),
    });
    if (![...on.mounted.keys()].includes('/api/telencephalon/b')) {
      throw new Error('feature 开着却没算进面');
    }
  });

  check('⑲ 函数委托：router 转手调 router_with_state ⇒ ⇒ 那条路由在面', () => {
    const dir = faceFixture({
      'api/mod.rs': 'pub fn build_unlocked() -> Router { Router::new().merge(face_a::router()) }',
      'api/face_a.rs': [
        'pub fn router() -> Router { router_with_state() }',
        'fn router_with_state() -> Router { Router::new().route("/api/telencephalon/delegated", get(h)) }',
      ].join('\n'),
    });
    const r = collectFaceRoutes({
      crateSrc: dir, entryModule: 'api', entryFn: 'build_unlocked', profile: new Set(),
    });
    if (![...r.mounted.keys()].includes('/api/telencephalon/delegated')) {
      throw new Error('委托里的路由没进面：' + [...r.mounted.keys()].join(','));
    }
  });

  check('⑳ use 别名 ＋ 跨目录模块：flow 面（src/flow/api/）也认得', () => {
    const dir = faceFixture({
      'api/mod.rs': [
        'use crate::flow::api::{FlowApiState, router as flow_router};',
        'pub fn build_unlocked() -> Router { Router::new().merge(flow_router(state)) }',
      ].join('\n'),
      'flow/api/mod.rs': 'pub fn router(s: FlowApiState) -> Router { Router::new().route("/api/flows", post(h)) }',
    });
    const r = collectFaceRoutes({
      crateSrc: dir, entryModule: 'api', entryFn: 'build_unlocked', profile: new Set(),
    });
    if (![...r.mounted.keys()].includes('/api/flows')) {
      throw new Error('别名/跨目录没解析出来：' + [...r.mounted.keys()].join(','));
    }
  });

  check('㉑ **声明了但这张面没挂** ⇒ ⇒ **判红**（旧判据查不到的那族）', () => {
    const c = extractClientRoutesFromText(CLIENT);
    const s = extractServerRoutesFromText(SERVER);
    const g = findRouteGaps({ client: c, server: s, mounted: new Map(), has: () => true });
    if (g.unmounted.length !== 1) {
      throw new Error('期望恰好 1 条「没挂」，实际 ' + g.unmounted.length);
    }
    if (g.missing.length !== 0) throw new Error('不该混进「产物里没有」那一族');
  });

  check('㉒ 宽口径：flow 面（/api/flows*）也进客户端依赖（以前进不来）', () => {
    const narrow = extractClientRoutesFromText("await _post('/api/flows', body);");
    if (narrow.size !== 0) throw new Error('窄口径不该收 flow 面');
    const wide = extractClientRoutesFromText("await _post('/api/flows', body);", '<x>', { wide: true });
    if (wide.size !== 1) throw new Error('宽口径没收 flow 面');
  });

  check('㉓ 死路由诊断：测试模块里的 .route(…) **不算**声明', () => {
    const s = extractServerRoutesFromText([
      '#[cfg(test)]',
      'mod tests {',
      '    fn t() { Router::new().route("/api/telencephalon/only_in_test", get(h)); }',
      '}',
    ].join('\n'));
    if (s.size !== 0) throw new Error('测试里的路由被算成声明了：' + [...s.keys()].join(','));
  });

  // ⚠️ **Dart 相邻字面量拼接**（2026-12-03 这一刀）—— 三条牙：
  //   ① 跨行相邻**要**接上；② 查询串**不许**接；③ 同行带逗号**不许**接。
  check('㉕ Dart 相邻字面量：跨行相邻**接上**（本体面那条真机 404 是假的）', () => {
    const c = extractClientRoutesFromText(
      "      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/entity/'\n" +
        "          '${Uri.encodeComponent(name)}',",
    );
    if (!c.has('/hippocampus/api/ontology/*/entity/*')) {
      throw new Error('没接上：' + [...c.keys()].join(','));
    }
    if (c.has('/hippocampus/api/ontology/*/entity')) {
      throw new Error('接了但还留着前半截骨架：' + [...c.keys()].join(','));
    }
  });

  check('㉖ Dart 相邻字面量：**查询串不许接**（接了会把绿路由打成假红）', () => {
    // ⚠️ 这一对逐字抄自移动端真实源码（ontology_client.dart:213-214）⇒ ⇒
    //   若将来拼接规则放宽到「后一段含 $ 也接」⇒ ⇒ 这条夹具立刻红。
    const c = extractClientRoutesFromText(
      "      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/triples'\n" +
        "          '${suffix.isEmpty ? '' : '?$suffix'}',",
    );
    if (!c.has('/hippocampus/api/ontology/*/triples')) {
      throw new Error('triples 那条不见了：' + [...c.keys()].join(','));
    }
    for (const k of c.keys()) {
      if (k !== '/hippocampus/api/ontology/*/triples') {
        throw new Error('查询串被拼进来了：' + k);
      }
    }
  });

  check('㉗ Dart 相邻字面量：同行**带逗号**不许接（否则造出不存在的路径）', () => {
    // ⚠️ **两条都是路径**才打得到牙齿 —— 若只拿 'GET' ＋ 路径当夹具 ⇒ ⇒
    //   拼接后 `path.slice(at)` 会把 'GET' 前缀丢掉 ⇒ ⇒ 骨架不变 ⇒ ⇒
    //   **变异打不中**（2026-12-03 当场撞到：夹具自己没牙）。
    //   ⇒ ⇒ 这里用**两条路径**（逗号隔开）⇒ ⇒ 拼错会多出一条
    //   「把第二条接到第一条后面」的**假路径**。
    const c = extractClientRoutesFromText(
      "    f('/api/telencephalon/lobes/list', '/api/telencephalon/agents/x');",
    );
    if (!c.has('/api/telencephalon/lobes/list')) {
      throw new Error('第一条不见了：' + [...c.keys()].join(','));
    }
    if (!c.has('/api/telencephalon/agents/x')) {
      throw new Error('第二条不见了：' + [...c.keys()].join(','));
    }
    if (c.size !== 2) {
      throw new Error('同行带逗号被拼起来了（多出假路径）：' + [...c.keys()].join(','));
    }
  });

  check('㉘ 拼接不许**吞掉**别行/别段的真实依赖（洗绿漏洞那一族）', () => {
    // ⚠️ **被吃行必须有两段** —— 若只有一段 ⇒ ⇒ `slice(1)` 本来就是空
    //   ⇒ ⇒ 吞掉它没区别 ⇒ ⇒ **变异打不中**（2026-12-03 当场撞到）。
    //   ⇒ ⇒ 这里让被吃行带**第二条真实依赖** ⇒ ⇒ 吞掉它就会少一条。
    const c = extractClientRoutesFromText(
      "    final b = '/api/telencephalon/agents/'\n" +
        "        '${Uri.encodeComponent(id)}/config', '/api/telencephalon/lobes/list',",
    );
    if (!c.has('/api/telencephalon/agents/*/config')) {
      throw new Error('拼接本身没接上：' + [...c.keys()].join(','));
    }
    if (!c.has('/api/telencephalon/lobes/list')) {
      throw new Error('被吃行上的其它依赖被吞了：' + [...c.keys()].join(','));
    }
  });

  check('㉔ 跨仓面索引：谁拥有哪条路由（合成夹具 ⇒ 零 I/O）', () => {
    const fakeIo = {
      existsSync: (p) => String(p).indexOf('prefrontal') >= 0,
      readdirSync: (dir) => (String(dir).endsWith('src')
        ? [{ name: 'routes.rs', isDirectory: () => false }]
        : []),
      readFileSync: () => '.route("/api/soul/{agentId}", get(get_soul))\n' +
        '.route("/api/group/members", get(list_members))',
    };
    const faces = [{ repo: 'prefrontal', label: '前额叶', root: '/fake/prefrontal', roots: ['src'] }];
    const { index, perFace } = collectCrossRepoRoutes(faces, fakeIo, toSkeleton);
    if (!index.has('/api/soul/*')) {
      throw new Error('没认出 soul 那条：' + [...index.keys()].join(','));
    }
    if (!index.has('/api/group/members')) throw new Error('没认出 group 那条');
    if (index.get('/api/soul/*').label !== '前额叶') throw new Error('归属标签不对');
    if (perFace[0].count !== 2) throw new Error('计数不对：' + perFace[0].count);
  });

  let bad = 0;
  console.log(line);
  console.log('判据自检 —— 端脑路由面闸');
  console.log(line);
  for (const c of cases) {
    if (c.ok) console.log('  ✓ ' + c.name);
    else {
      console.error('  ✗ ' + c.name + ' :: ' + c.err);
      bad++;
    }
  }
  console.log('');
  if (bad > 0) {
    console.error('✗ 自检 ' + (cases.length - bad) + '/' + cases.length + '（' + bad + ' 条红）。');
    return 1;
  }
  console.log('✓ 自检 ' + cases.length + '/' + cases.length + '。');
  return 0;
}

// ⚠️ 只在**被直接执行**时才跑 ⇒ ⇒ 反向验证脚本可以 import 本模块的纯函数。
const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  process.exit(
    process.argv.includes('--self-test') ? selfTest() : main(process.argv.slice(2)),
  );
}
