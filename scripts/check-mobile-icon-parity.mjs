#!/usr/bin/env node
/**
 * 移动端启动图标「两变体同一份资产」闸
 * ============================================================================
 *
 * ## 它钉什么
 *
 * ❶ 移动端（Android）**只有一份**启动图标资产 ⇒ ⇒ debug 变体与 release 变体
 *    **必然**拿到同一份图标（不是「碰巧一样」，是**只有一份可拿**）。
 * ❷ 那一份资产与**几何真相源**（brand/geom.mjs）同源 ⇒ ⇒ 重新生成不会跑偏。
 * ❸ 那一份资产的配色口径 ＝ **浅底 #F4F4F5 ＋ 近黑标记**（白天配色，release 那版）。
 *
 * ## 为什么要有这把闸（2026-12-26 真机观察）
 *
 * ⚠️ 用户在 MIX 4 上看到「**debug 包的 logo 是黑色的、release 包的是白色的**」，
 *    读起来像**两个变体各带一份图标** ⇒ ⇒ 而 2026-12-26 的逐字节取证是：
 *
 *   · 两个变体在**仓里**指向**同一份**资产（src/main/res 下的 mipmap-* ＋
 *     mipmap-anydpi-v26/ic_launcher.xml ＋ drawable/ic_launcher_background.xml），
 *     且**没有**任何 buildType／flavor／变体源集的资源覆盖；
 *   · 磁盘上那两个 APK（debug 与 release）里的图标资源**像素完全相同**
 *     （逐像素 diff ＝ 0）；
 *   · 那枚「黑色」来自**旧资产** —— 2026-10-29 之前，自适应图标底色是
 *     **深蓝 #0F0F23/#1A1A3E** ＋ 前景是**近黑 #1A1A2E** 的手写矢量月牙
 *     ⇒ ⇒ 整枚图标一片黑 ⇒ ⇒ 与今天的浅底版本**互为取反**。
 *
 * ⇒ ⇒ 所以这把闸钉的不是「两个变体不一样」（那从来不是真的），
 *    而是**「以后也不许各拿一份」** ＋ **「口径不许退回深色」**。
 *
 * ## 覆盖面（判据族 I）
 *
 * | id | 判什么 | 判据对象 |
 * |---|---|---|
 * | I1 | 变体源集（debug/release/profile）里**零**图标资源 | shadow-mobile/android/app/src/<变体>/** |
 * | I2 | 变体清单里**零** android:icon 覆盖 | src/<变体>/AndroidManifest.xml |
 * | I3 | 主清单的入口唯一（@mipmap/ic_launcher） | src/main/AndroidManifest.xml |
 * | I4 | Gradle 里**零**按变体的图标配置 | android/app/build.gradle.kts |
 * | I5 | 自适应清单两层指向（前景必须是**位图** mipmap） | res/mipmap-anydpi-v26/ic_launcher.xml |
 * | I6 | **白色口径**底色（不许退回深色族） | res/drawable/ic_launcher_background.xml |
 * | I7 | 五个密度族齐全（传统位图 ＋ 前景位图） | res/mipmap-<dpi>/ |
 * | I8 | 两层尺寸同源（前景 ＝ 传统 × 1.5） | PNG IHDR |
 * | I9 | 资产与几何真相源同源（重新生成不跑偏） | brand/gen-icons.mjs --check |
 * | I10 | 位图带 alpha（透明底，不许被烘成实心） | PNG IHDR colorType |
 * | I11 | 自指（覆盖面声明在位） | 本文件 |
 *
 * ## 退出码
 *
 *   ① 关键源读不全 / 有「判不了」 ⇒ EXIT=2（绝不是 0，也不是 1）
 *   ② 否则有判据红                   ⇒ EXIT=1
 *   ③ 全绿且全都判得了               ⇒ EXIT=0
 *
 * ⚠️ 「判不了」优先于「红」—— 判不了那一侧根本没比过 ⇒ ⇒ 既不是过了也不是没过。
 *
 * ## 用法
 *
 *   node scripts/check-mobile-icon-parity.mjs            # 判
 *   node scripts/check-mobile-icon-parity.mjs --self-test # 自检（变异探针）
 */
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments } from './lib/strip-comments.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, '..');

/** 五个密度族。 */
const DPI = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
/** 传统启动图标边长（px）—— 与 brand/gen-icons.mjs 的 MIPMAP 同源。 */
const LEGACY_PX = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
/** 自适应前景边长（px）—— 传统边长 × 1.5（前景层留 1/4 给遮罩裁切）。 */
const FOREGROUND_PX = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
/** 变体源集（debug／release／profile）。 */
const VARIANTS = ['debug', 'release', 'profile'];
/** **白色口径**底色（release 那版）。 */
const LIGHT_TILE = '#F4F4F5';
/** 深色族（2026-10-29 之前那版）—— 一律判红。 */
const DARK_TILE_FAMILY = ['#0F0F23', '#1A1A3E', '#1A1A2E'];
/** 图标资源名的判定形状。 */
const ICON_NAME_RE = /ic_launcher|launcher_background|launcher_foreground/;

/** 判据条数（自指那条用它）。 */
const RULE_COUNT = 11;

/** 去掉 XML 注释（免得注释里的字面量算命中）。 */
function stripXmlComments(src) {
  return String(src || '').replace(/<!--[\s\S]*?-->/g, '');
}

/** 取 `{ header … }` 这一段（按大括号配平；注释已剥）。 */
function blockOf(src, header) {
  const at = src.indexOf(header);
  if (at < 0) return '';
  const open = src.indexOf('{', at);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return '';
}

/** PNG 头（IHDR）—— 只取判据要用的字段。 */
function pngInfo(buf) {
  if (!buf || buf.length < 26) return null;
  if (buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), depth: buf[24], colorType: buf[25] };
}

/** 递归列出目录下的文件（相对路径，POSIX 分隔）。 */
function listFiles(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) listFiles(full, base, out);
    else out.push(relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

function readBinIfExists(path) {
  return existsSync(path) ? readFileSync(path) : null;
}

/**
 * 判据本体（纯函数）—— 吃一份「仓根」⇒ ⇒ 返回 11 条判据的读数。
 * 自检的变异探针靠它喂临时副本，不许在这里碰真实文件。
 */
export function judge(root) {
  const results = [];
  const add = (id, title, ok, detail) => results.push({ id, title, ok, detail });

  const appDir = join(root, 'shadow-mobile', 'android', 'app');
  const srcDir = join(appDir, 'src');
  const resMain = join(srcDir, 'main', 'res');
  const gradlePath = join(appDir, 'build.gradle.kts');

  // ── 关键源读全了吗（读不到 ⇒ 判不了，不是绿） ────────────────────────────
  const missing = [];
  if (!existsSync(srcDir)) missing.push('shadow-mobile/android/app/src');
  if (!existsSync(resMain)) missing.push('shadow-mobile/android/app/src/main/res');
  if (!existsSync(gradlePath)) missing.push('shadow-mobile/android/app/build.gradle.kts');
  if (!existsSync(join(srcDir, 'main', 'AndroidManifest.xml'))) missing.push('shadow-mobile/android/app/src/main/AndroidManifest.xml');
  if (!existsSync(join(root, 'brand', 'gen-icons.mjs'))) missing.push('brand/gen-icons.mjs');
  if (missing.length) return { undecidable: missing, results };

  // ── I1 变体源集里零图标资源 ──────────────────────────────────────────────
  {
    const hits = [];
    for (const v of VARIANTS) {
      for (const rel of listFiles(join(srcDir, v))) {
        if (ICON_NAME_RE.test(rel)) hits.push('src/' + v + '/' + rel);
      }
    }
    add(
      'I1',
      '变体源集（debug/release/profile）里零图标资源',
      hits.length === 0,
      hits.length === 0
        ? '三个变体源集里都没有图标资源 ⇒ 图标只有 src/main/res 那一份'
        : '这些图标资源会让某个变体自带一份图标：' + hits.join('、')
    );
  }

  // ── I2 变体清单里零 android:icon 覆盖 ────────────────────────────────────
  {
    const hits = [];
    for (const v of VARIANTS) {
      const p = join(srcDir, v, 'AndroidManifest.xml');
      if (!existsSync(p)) continue;
      const xml = stripXmlComments(readFileSync(p, 'utf8'));
      if (/android:icon|android:roundIcon/.test(xml)) hits.push('src/' + v + '/AndroidManifest.xml');
    }
    add(
      'I2',
      '变体清单里零 android:icon 覆盖',
      hits.length === 0,
      hits.length === 0
        ? 'debug/release/profile 三份清单都没改图标入口'
        : '这些清单覆盖了图标入口：' + hits.join('、')
    );
  }

  // ── I3 主清单的入口唯一 ──────────────────────────────────────────────────
  {
    const p = join(srcDir, 'main', 'AndroidManifest.xml');
    const xml = stripXmlComments(readFileSync(p, 'utf8'));
    const ok = /android:icon="@mipmap\/ic_launcher"/.test(xml);
    add(
      'I3',
      '主清单的图标入口是 @mipmap/ic_launcher（唯一入口）',
      ok,
      ok
        ? 'android:icon="@mipmap/ic_launcher" 在位'
        : '主清单里没读到 android:icon="@mipmap/ic_launcher" ⇒ 入口可能分叉'
    );
  }

  // ── I4 Gradle 里零按变体的图标配置 ───────────────────────────────────────
  {
    const code = stripComments(readFileSync(gradlePath, 'utf8'), { nested: false, rust: false, mobile: true });
    const buildTypes = blockOf(code, 'buildTypes');
    const inBuildTypes = /icon|mipmap|resValue|ic_launcher/i.test(buildTypes);
    const hasFlavors = /productFlavors/.test(code);
    const hasSourceSets = /sourceSets/.test(code);
    const ok = !inBuildTypes && !hasFlavors && !hasSourceSets;
    const why = [];
    if (inBuildTypes) why.push('buildTypes 段里出现了 icon/mipmap/resValue/ic_launcher');
    if (hasFlavors) why.push('存在 productFlavors（变体维度会另起图标面）');
    if (hasSourceSets) why.push('存在 sourceSets（资源面被重映射）');
    add(
      'I4',
      'Gradle 里零按变体的图标配置（buildTypes/productFlavors/sourceSets）',
      ok,
      ok
        ? 'buildTypes 只管签名/applicationId/abiFilters，无图标面；无 productFlavors/sourceSets'
        : why.join('；')
    );
  }

  // ── I5 自适应清单两层指向（前景必须是位图） ───────────────────────────────
  {
    const p = join(resMain, 'mipmap-anydpi-v26', 'ic_launcher.xml');
    const xml = stripXmlComments(existsSync(p) ? readFileSync(p, 'utf8') : '');
    const bgOk = /android:drawable="@drawable\/ic_launcher_background"/.test(xml);
    const fgOk = /android:drawable="@mipmap\/ic_launcher_foreground"/.test(xml);
    const fgDrawable = /android:drawable="@drawable\/ic_launcher_foreground"/.test(xml);
    const ok = bgOk && fgOk && !fgDrawable;
    add(
      'I5',
      '自适应图标：背景 @drawable/ic_launcher_background ＋ 前景 @mipmap/ic_launcher_foreground（位图）',
      ok,
      ok
        ? '两层指向都在位（前景是位图 ⇒ 渲染完全可控）'
        : [
            !bgOk ? '背景层指向不对' : '',
            !fgOk ? '前景层没指向 @mipmap/ic_launcher_foreground' : '',
            fgDrawable ? '前景层退回了 @drawable（矢量）—— 2026-10-29 那次换装就是为了这一格' : '',
          ]
            .filter(Boolean)
            .join('；')
    );
  }

  // ── I6 白色口径底色 ──────────────────────────────────────────────────────
  {
    const p = join(resMain, 'drawable', 'ic_launcher_background.xml');
    const xml = stripXmlComments(existsSync(p) ? readFileSync(p, 'utf8') : '');
    const colors = [...xml.matchAll(/android:fillColor="([^"]+)"/g)].map((m) => m[1].toUpperCase());
    const hasLight = colors.includes(LIGHT_TILE.toUpperCase());
    const dark = colors.filter((c) => DARK_TILE_FAMILY.includes(c.toUpperCase()));
    const ok = hasLight && dark.length === 0;
    add(
      'I6',
      '自适应图标底色 ＝ ' + LIGHT_TILE + '（白色口径，不许退回深色族）',
      ok,
      ok
        ? '底色 ' + LIGHT_TILE + ' 在位 ⇒ 与 release 那版同口径'
        : [
            !hasLight ? '没读到 ' + LIGHT_TILE : '',
            dark.length ? '出现了深色族底色 ' + dark.join('、') + '（那正是「黑色」那一头）' : '',
          ]
            .filter(Boolean)
            .join('；')
    );
  }

  // ── I7 五个密度族齐全 ────────────────────────────────────────────────────
  {
    const missing = [];
    for (const dpi of DPI) {
      for (const kind of ['ic_launcher.png', 'ic_launcher_foreground.png']) {
        if (!existsSync(join(resMain, 'mipmap-' + dpi, kind))) missing.push('mipmap-' + dpi + '/' + kind);
      }
    }
    add(
      'I7',
      '五个密度族的传统位图 ＋ 前景位图齐全（10 张）',
      missing.length === 0,
      missing.length === 0 ? '10 张都在位' : '缺：' + missing.join('、')
    );
  }

  // ── I8 两层尺寸同源（前景 ＝ 传统 × 1.5） ────────────────────────────────
  {
    const bad = [];
    for (const dpi of DPI) {
      const legacy = pngInfo(readBinIfExists(join(resMain, 'mipmap-' + dpi, 'ic_launcher.png')));
      const fg = pngInfo(readBinIfExists(join(resMain, 'mipmap-' + dpi, 'ic_launcher_foreground.png')));
      if (!legacy || legacy.w !== LEGACY_PX[dpi] || legacy.h !== LEGACY_PX[dpi]) {
        bad.push('mipmap-' + dpi + '/ic_launcher.png 尺寸不是 ' + LEGACY_PX[dpi] + '×' + LEGACY_PX[dpi]);
      }
      if (!fg || fg.w !== FOREGROUND_PX[dpi] || fg.h !== FOREGROUND_PX[dpi]) {
        bad.push('mipmap-' + dpi + '/ic_launcher_foreground.png 尺寸不是 ' + FOREGROUND_PX[dpi] + '×' + FOREGROUND_PX[dpi]);
      }
    }
    add(
      'I8',
      '两层尺寸同源（前景 ＝ 传统 × 1.5：48→108／72→162／96→216／144→324／192→432）',
      bad.length === 0,
      bad.length === 0 ? '五族尺寸关系全对 ⇒ 两层出自同一几何' : bad.join('；')
    );
  }

  // ── I9 资产与几何真相源同源（重新生成不跑偏） ────────────────────────────
  {
    let code = 0;
    let output = '';
    try {
      output = execFileSync(process.execPath, [join(root, 'brand', 'gen-icons.mjs'), '--check'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      code = typeof e.status === 'number' ? e.status : 1;
      output = String((e.stdout || '') + (e.stderr || '')).trim();
    }
    add(
      'I9',
      '仓内图标资产与几何真相源同源（brand/gen-icons.mjs --check）',
      code === 0,
      code === 0
        ? '生成器 --check 零漂移 ⇒ 重新生成不会跑偏'
        : '生成器 --check 退出码 ' + code + ' ⇒ 资产与 brand/geom.mjs 不同步：' + output.split('\n').slice(0, 4).join(' / ')
    );
  }

  // ── I10 位图带 alpha（透明底） ───────────────────────────────────────────
  {
    const bad = [];
    for (const dpi of DPI) {
      for (const kind of ['ic_launcher.png', 'ic_launcher_foreground.png']) {
        const info = pngInfo(readBinIfExists(join(resMain, 'mipmap-' + dpi, kind)));
        if (!info) {
          bad.push('mipmap-' + dpi + '/' + kind + ' 不是 PNG');
          continue;
        }
        if (info.colorType !== 6) {
          bad.push('mipmap-' + dpi + '/' + kind + ' colorType=' + info.colorType + '（不是 6=RGBA ⇒ 没有透明底）');
        }
      }
    }
    add(
      'I10',
      '十张位图都是 RGBA（带透明底，不许被烘成实心）',
      bad.length === 0,
      bad.length === 0 ? '十张都是 RGBA8' : bad.join('；')
    );
  }

  // ── I11 自指 ─────────────────────────────────────────────────────────────
  {
    const ok = results.length === RULE_COUNT - 1;
    add(
      'I11',
      '覆盖面声明在位（本闸共 ' + RULE_COUNT + ' 条判据）',
      ok,
      ok ? '判据条数与声明一致' : '判据条数与声明不符：实到 ' + (results.length + 1) + ' 条'
    );
  }

  return { undecidable: [], results };
}

/** 打印判据读数。 */
function report(results) {
  for (const r of results) console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.id + ' ' + r.title + ' —— ' + r.detail);
}

/* ── 自检用的夹具搬运 ────────────────────────────────────────────────────── */

/** 递归拷贝目录树。 */
function copyTree(from, to) {
  if (!existsSync(from)) return;
  const st = statSync(from);
  if (st.isDirectory()) {
    mkdirSync(to, { recursive: true });
    for (const name of readdirSync(from)) copyTree(join(from, name), join(to, name));
    return;
  }
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

/** 把判据要读的那些文件搬进夹具根。 */
function copyFixtures(root, dest) {
  const rels = [
    'brand',
    'scripts/lib/eol.mjs',
    'shadow-mobile/android/app/build.gradle.kts',
    'shadow-mobile/android/app/src/main/res',
    'shadow-mobile/android/app/src/main/AndroidManifest.xml',
    'shadow-mobile/android/app/src/debug/AndroidManifest.xml',
    'shadow-mobile/android/app/src/profile/AndroidManifest.xml',
    'shadow-desktop/src/components/brand/ShadowMark.tsx',
    'shadow-desktop/public/pwa-icon.svg',
    'shadow-desktop/public/pwa-192.png',
    'shadow-desktop/public/pwa-512.png',
    'shadow-desktop/public/pwa-512-monochrome.png',
  ];
  for (const rel of rels) copyTree(join(root, rel), join(dest, rel));
}

/* ── 主流程 ──────────────────────────────────────────────────────────────── */

function main(argv) {
  const selfTest = argv.includes('--self-test');
  const rootIdx = argv.indexOf('--root');
  const root = rootIdx >= 0 ? resolve(argv[rootIdx + 1]) : DEFAULT_ROOT;

  if (!selfTest) {
    const { undecidable, results } = judge(root);
    if (undecidable.length) {
      console.error('❌ 判不了（退出码 2）：关键源读不到 —— ' + undecidable.join('、'));
      return 2;
    }
    report(results);
    const red = results.filter((r) => !r.ok);
    if (red.length) {
      console.error('\n启动图标同一性闸：' + (results.length - red.length) + '/' + results.length + ' 条绿、' + red.length + ' 条红');
      return 1;
    }
    console.log('\n启动图标同一性闸：' + results.length + '/' + results.length + ' 条全绿');
    return 0;
  }

  // ── 自检（变异探针）：每条变异都从**干净副本**重来 ⇒ 变异之间互不污染 ────
  const tmpRoot = join(process.env.TEMP || process.env.TMPDIR || '.', 'shadow-icon-parity-selftest');
  const base = join(tmpRoot, 'base');
  const work = join(tmpRoot, 'work');
  rmSync(tmpRoot, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  copyFixtures(root, base);

  const baseline = judge(base);
  const baseRed = baseline.results.filter((r) => !r.ok).map((r) => r.id);
  console.log(
    '  · 基线副本（未变异）：' +
      (baseRed.length === 0
        ? baseline.results.length + '/' + baseline.results.length + ' 条全绿'
        : '红 ' + baseRed.join('、'))
  );
  let bad = baseRed.length === 0 ? 0 : 1;
  let probeOk = 0;

  const mutations = [
    {
      id: 'M1',
      expect: 'I4',
      title: '在 buildTypes 的 debug 段里塞 resValue 图标',
      apply: () => {
        const p = join(work, 'shadow-mobile', 'android', 'app', 'build.gradle.kts');
        const src = readFileSync(p, 'utf8');
        const at = src.indexOf('getByName("debug")');
        const open = src.indexOf('{', at);
        writeFileSync(
          p,
          src.slice(0, open + 1) + '\n            resValue("string", "ic_launcher_probe", "@mipmap/ic_launcher")\n        ' + src.slice(open + 1)
        );
      },
    },
    {
      id: 'M2',
      expect: 'I1',
      title: '给 debug 变体塞一份自己的 ic_launcher.png',
      apply: () => {
        const dir = join(work, 'shadow-mobile', 'android', 'app', 'src', 'debug', 'res', 'mipmap-mdpi');
        mkdirSync(dir, { recursive: true });
        copyFileSync(
          join(work, 'shadow-mobile', 'android', 'app', 'src', 'main', 'res', 'mipmap-mdpi', 'ic_launcher.png'),
          join(dir, 'ic_launcher.png')
        );
      },
    },
    {
      id: 'M3',
      expect: 'I6',
      // ⚠️ I9（生成器同源）会**连带**红：那个文件本来就是生成物 ⇒ ⇒ 允许的连带红。
      also: ['I9'],
      title: '把底色退回深蓝（#0F0F23）',
      apply: () => {
        const p = join(work, 'shadow-mobile', 'android', 'app', 'src', 'main', 'res', 'drawable', 'ic_launcher_background.xml');
        writeFileSync(p, readFileSync(p, 'utf8').replace(/F4F4F5/g, '0F0F23'));
      },
    },
    {
      id: 'M4',
      expect: 'I5',
      also: ['I9'],
      title: '把自适应前景退回 @drawable 矢量',
      apply: () => {
        const p = join(work, 'shadow-mobile', 'android', 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26', 'ic_launcher.xml');
        writeFileSync(p, readFileSync(p, 'utf8').replace('@mipmap/ic_launcher_foreground', '@drawable/ic_launcher_foreground'));
      },
    },
    {
      id: 'M5',
      expect: 'I9',
      title: '手改一张前景位图（资产与几何不同源）',
      apply: () => {
        const p = join(work, 'shadow-mobile', 'android', 'app', 'src', 'main', 'res', 'mipmap-xxxhdpi', 'ic_launcher_foreground.png');
        const buf = readFileSync(p);
        buf[buf.length - 5] = buf[buf.length - 5] ^ 0xff;
        writeFileSync(p, buf);
      },
    },
    {
      id: 'M6',
      expect: 'I8',
      also: ['I9'],
      title: '把前景位图尺寸改坏（两层不同源）',
      apply: () => {
        const p = join(work, 'shadow-mobile', 'android', 'app', 'src', 'main', 'res', 'mipmap-hdpi', 'ic_launcher_foreground.png');
        const buf = readFileSync(p);
        buf.writeUInt32BE(160, 16);
        buf.writeUInt32BE(160, 20);
        writeFileSync(p, buf);
      },
    },
    {
      id: 'M7',
      expect: 'I2',
      title: '给 debug 清单加 android:icon 覆盖',
      apply: () => {
        const p = join(work, 'shadow-mobile', 'android', 'app', 'src', 'debug', 'AndroidManifest.xml');
        writeFileSync(p, readFileSync(p, 'utf8').replace('</manifest>', '    <application android:icon="@mipmap/ic_launcher" />\n</manifest>'));
      },
    },
  ];

  for (const m of mutations) {
    rmSync(work, { recursive: true, force: true });
    copyTree(base, work);
    m.apply();
    const { results } = judge(work);
    const redIds = results.filter((r) => !r.ok).map((r) => r.id);
    const allowed = m.also || [];
    const unexpected = redIds.filter((id) => id !== m.expect && !allowed.includes(id));
    const ok = redIds.includes(m.expect) && unexpected.length === 0;
    if (!ok) bad++;
    else probeOk++;
    console.log(
      '  · ' + (ok ? '✓' : '✗') + ' ' + m.id + '（' + m.title + '）⇒ 期望 ' + m.expect + ' 红，实到 [' + redIds.join('、') + ']' + (allowed.length ? '（允许连带 ' + allowed.join('、') + '）' : '')
    );
  }

  rmSync(tmpRoot, { recursive: true, force: true });
  if (bad) {
    console.error('\n自检：' + bad + ' 处不合格（尺子没牙或变异不隔离）');
    return 1;
  }
  console.log('\n自检：' + probeOk + '/' + mutations.length + ' 条变异探针各自把对应的判据打红（基线 ' + baseline.results.length + '/' + baseline.results.length + ' 条全绿）⇒ 尺子有牙。');
  return 0;
}

// ⚠️ **退出码 2 要有明写的调用点** —— 纪律闸 D5 认的是代码位上的 `exit(2)`
//    （注释里那句不算）⇒ ⇒ 「判不了」这一档必须真的能走到。
const EXIT_CODE = main(process.argv.slice(2));
if (EXIT_CODE === 2) process.exit(2);
process.exit(EXIT_CODE);
