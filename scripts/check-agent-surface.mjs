#!/usr/bin/env node
/**
 * 跨端一致性校验（阶段 0）
 *
 * 桌面端与移动端是同一个 agent 的两个终端。这一脚本守住这个前提不被悄悄破坏：
 *
 *   1. design-tokens.json 是设计数值的唯一真相源 —— 校验两端没有各写各的。
 *   2. agent-surface.json 是能力清单 —— 校验清单里的每条路由在两端真实存在，
 *      且两端的每条真实路由都在清单里登记过（不许悄悄出现/消失）。
 *      同一能力两端同路径（C1）／同形态（C2）／桌面端路由扁平（C3）／
 *      规范名不用旧名（C4）—— 全部**阻断级**。
 *   3. 两端的文案 key 体系在 capability 接入后应当一致（surface.*）。
 *   4. 导航结构只有一份定义（agent-surface.json 的 navigation 段）——
 *      两端导航都是生成物，校验它们没漂移。
 *
 * 用法：node scripts/check-agent-surface.mjs
 * 退出码 0 = 通过；1 = 有阻断问题。
 *
 * 注意：阶段 0 只建源、不改两端现有视觉，所以「两端文案 key 还没统一」这类
 * 尚未推进的项按 warning 报出，不阻断 CI。
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  buildCss,
  buildDart,
  buildAccentTs,
  buildShadScheme,
} from './lib/tokens.mjs';
import { normalizeEol } from './lib/eol.mjs';
import {
  buildDesktopNav,
  buildMobileNav,
  collectLabelKeys,
  toArbKey,
} from './lib/nav.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// C4 的旧名黑名单 —— 钉在文件头部：自检在**读源之前**跑 ⇒ ⇒ 判据闭包引用的
// 任何 const 都必须先求值（TDZ 陷阱：const 在 selfTest() 调用之后才定义
// ⇒ ⇒ 判据执行时抛 ReferenceError ⇒ ⇒ 自检假红）。
const LEGACY_CANONICAL_SEGMENTS = new Set([
  'manage',        // doc §3.2：旧 /manage/* 容器
  'cortex-status', // 旧 /cortex-status → /encephalon
  'library',       // 旧 /library（deep link 重定向）
  'conversation',  // 旧单数 deep link —— canonical 是 conversations
  'telecephalon',  // 拼写漂移守卫：规范名是 encephalon
  // ⚠️ 段精确匹配：'conversations'（规范）不会命中 'conversation'（旧名）。
]);

/**
 * 生成物清单 —— 与 scripts/gen_tokens.mjs / scripts/gen_nav.mjs 保持一致。
 *
 * 生成器核心（deriveAccentTones 等）在 lib/tokens.mjs 里只写一次，
 * 写入与校验共用，所以「校验」用的就是「生成」用的那份代码。
 */
const GENERATED = [
  {
    path: 'shadow-desktop/src/styles/tokens.css',
    build: buildCss,
  },
  {
    path: 'shadow-desktop/src/styles/accent.g.ts',
    build: (t) => buildAccentTs(t),
  },
  {
    path: 'shadow-mobile/lib/theme/app_tokens.g.dart',
    build: buildDart,
  },
  {
    path: 'shadow-mobile/lib/theme/shad_scheme.g.dart',
    build: buildShadScheme,
  },
];

/**
 * 导航生成物 —— 导航结构只有一份定义（agent-surface.json 的 navigation 段），
 * 两端各生成一份。清单改了却忘了重跑生成器 = 两端导航悄悄分叉。
 */
const NAV_GENERATED = [
  {
    path: 'shadow-desktop/src/navigation/nav.g.ts',
    build: buildDesktopNav,
  },
  {
    path: 'shadow-mobile/lib/navigation/nav.g.dart',
    build: buildMobileNav,
  },
];

function checkGeneratedFiles(entries, arg, fixHint) {
  const errors = [];
  const warnings = [];
  let stale = 0;

  for (const target of entries) {
    const abs = join(ROOT, target.path);
    if (!existsSync(abs)) {
      errors.push(`生成物缺失：${target.path} —— 跑 ${fixHint}`);
      stale += 1;
      continue;
    }
    // 比对时归一化行尾：Windows 工作树是 CRLF（autocrlf 检出），CI 是 LF，
    // 两者都应判「同步」—— 详见 scripts/lib/eol.mjs。
    const expected = normalizeEol(target.build(arg));
    const current = normalizeEol(readFileSync(abs, 'utf8'));
    if (current !== expected) {
      errors.push(
        `生成物与共享源不同步：${target.path} —— 跑 ${fixHint}`,
      );
      stale += 1;
    }
  }

  return { checked: entries.length, stale, errors, warnings };
}

const errors = [];
const warnings = [];
const infos = [];

const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const readText = (rel) => readFileSync(join(ROOT, rel), 'utf8');

// ⚠️ 自检**必须抢在「读文件」的分支之前** ⇒ ⇒ 否则它一进来就撞上读源失败；
// 而它又必须**晚于**判据引用的 const 求值（见头部 LEGACY_CANONICAL_SEGMENTS）。
if (process.argv.includes('--self-test')) {
  selfTest();
}

// ─────────────────────────────────────────────────────────────
// 判据纯函数 + 判据自检（合成夹具 ⇒ ⇒ **不需要两端仓在位**）
// ─────────────────────────────────────────────────────────────

/**
 * 判据源在不在位 —— **不在 ⇒ ⇒ 判不了**（不是「没问题」）。
 *
 * ⚠️ 以前这些文件是直接 readFileSync 读的 ⇒ ⇒ 缺一个就**抛异常**
 * ⇒ ⇒ Node 崩掉的退出码是 1 ⇒ ⇒ 与「闸判红」**逐字同形**
 * ⇒ ⇒ 「源没读全」被写成「真有问题」⇒ ⇒ 现在先查在不在位。
 */
function judgeSources(paths) {
  const missing = (paths || []).filter((p) => !existsSync(join(ROOT, p)));
  return { missing, verdict: missing.length === 0 ? 'ok' : 'cannot-judge' };
}

// ─────────────────────────────────────────────────────────────
// 判据自检 —— 喂合成夹具 ⇒ ⇒ **不需要两端仓在位**
// ─────────────────────────────────────────────────────────────
function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  const surfaceOf = (caps, extra) =>
    Object.assign({ _meta: { groups: { core: {} } }, capabilities: caps }, extra || {});

  add('清单与两端代码一致 ⇒ ⇒ 零 error', () => {
    const surface = surfaceOf([
      { id: 'chat', group: 'core', desktop: { route: '/chat' }, mobile: { route: '/chat' } },
    ]);
    const v = judgeSurface(surface, new Set(['/chat']), new Set(['/chat']));
    return v.errors.length === 0;
  });

  add('清单声明的桌面路由在代码里不存在 ⇒ ⇒ 恰好 1 条 error 且点名', () => {
    const surface = surfaceOf([{ id: 'chat', group: 'core', desktop: { route: '/chat' } }]);
    const v = judgeSurface(surface, new Set(['/other']), new Set([]));
    return v.errors.length === 1 && v.errors[0].includes('/chat');
  });

  add('孪生：代码里有路由但清单没登记 ⇒ ⇒ warning（不是 error）', () => {
    const surface = surfaceOf([]);
    const v = judgeSurface(surface, new Set(['/drift']), new Set([]));
    return v.errors.length === 0 && v.warnings.length === 1 && v.warnings[0].includes('/drift');
  });

  add('容器路由不在移动端路由表 ⇒ ⇒ error', () => {
    const surface = surfaceOf([], { _containers: { mobile: [{ route: '/hub' }] } });
    const v = judgeSurface(surface, new Set([]), new Set([]));
    return v.errors.length === 1 && v.errors[0].includes('/hub');
  });

  add('legacy 重定向不在移动端路由表 ⇒ ⇒ error', () => {
    const surface = surfaceOf([], { _legacyRoutes: { mobile: ['/old'] } });
    const v = judgeSurface(surface, new Set([]), new Set([]));
    return v.errors.length === 1 && v.errors[0].includes('/old');
  });

  add('能力 id 重复 ⇒ ⇒ error', () => {
    const surface = surfaceOf([
      { id: 'chat', group: 'core' },
      { id: 'chat', group: 'core' },
    ]);
    const v = judgeSurface(surface, new Set([]), new Set([]));
    return v.errors.some((e) => e.includes('id 重复'));
  });

  add('能力缺 id ⇒ ⇒ error', () => {
    const surface = surfaceOf([{ group: 'core' }]);
    const v = judgeSurface(surface, new Set([]), new Set([]));
    return v.errors.some((e) => e.includes('缺 id'));
  });

  add('group 不在 _meta.groups 里 ⇒ ⇒ error', () => {
    const surface = surfaceOf([{ id: 'chat', group: 'nope' }]);
    const v = judgeSurface(surface, new Set([]), new Set([]));
    return v.errors.some((e) => e.includes('_meta.groups'));
  });

  add('移动端声明的路由不存在 ⇒ ⇒ error', () => {
    const surface = surfaceOf([{ id: 'chat', group: 'core', mobile: { route: '/m' } }]);
    const v = judgeSurface(surface, new Set([]), new Set([]));
    return v.errors.length === 1 && v.errors[0].includes('/m');
  });

  add('桌面端别名不存在 ⇒ ⇒ error（别名也算「已登记」）', () => {
    const surface = surfaceOf([{ id: 'chat', group: 'core', desktop: { aliases: ['/alias'] } }]);
    const v = judgeSurface(surface, new Set([]), new Set([]));
    return v.errors.length === 1 && v.errors[0].includes('/alias');
  });

  // ── C1（规范路径）／ C2（两端形态）──
  add('C1：两端路由都等于 canonical ⇒ ⇒ 零提示', () => {
    const surface = surfaceOf([
      {
        id: 'chat',
        group: 'core',
        canonical: '/chat',
        form: { desktop: 'page', mobile: 'page' },
        desktop: { route: '/chat' },
        mobile: { route: '/chat' },
      },
    ]);
    const v = judgeSurface(surface, new Set(['/chat']), new Set(['/chat']));
    return v.errors.length === 0 && v.warnings.length === 0;
  });

  add('C1：路由 ≠ canonical ⇒ ⇒ 恰好 1 条**阻断**且点名 canonical（2026-11-27 已升格）', () => {
    const surface = surfaceOf([
      {
        id: 'chat',
        group: 'core',
        canonical: '/chat',
        form: { desktop: 'page', mobile: 'page' },
        // ⚠️ '/chat' 登记成别名 ⇒ ⇒ 它进「已登记」集合 ⇒ ⇒ 反向漂移那条
        // 不会顺手多报一条 ⇒ ⇒ 这一格数到的**只有** C1 那一格。
        desktop: { route: '/conversation', aliases: ['/chat'] },
        mobile: { route: '/chat' },
      },
    ]);
    const v = judgeSurface(surface, new Set(['/conversation', '/chat']), new Set(['/chat']));
    return (
      v.errors.length === 1 &&
      v.errors[0].includes('C1') &&
      v.errors[0].includes('/chat') &&
      v.warnings.length === 0
    );
  });

  add('C2：两端 form 不一致 ⇒ ⇒ 恰好 1 条**阻断**且点名能力 id（2026-11-27 已升格）', () => {
    const surface = surfaceOf([
      {
        id: 'agents',
        group: 'core',
        canonical: '/agents',
        form: { desktop: 'embedded', mobile: 'page' },
        desktop: { route: null },
        mobile: { route: '/agents' },
      },
    ]);
    const v = judgeSurface(surface, new Set([]), new Set(['/agents']));
    return (
      v.errors.length === 1 &&
      v.errors[0].includes('C2') &&
      v.errors[0].includes('agents') &&
      v.warnings.length === 0
    );
  });

  add('C2：端侧专属（有一端 form=none）⇒ ⇒ 不判、不提示', () => {
    const surface = surfaceOf([
      {
        id: 'group',
        group: 'core',
        canonical: '/group',
        form: { desktop: 'page', mobile: 'none' },
        desktop: { route: '/group' },
        mobile: { route: null },
      },
    ]);
    const v = judgeSurface(surface, new Set(['/group']), new Set([]));
    return v.errors.length === 0 && v.warnings.length === 0;
  });

  // ── 2026-11-27：移动端别名 ＋ 已知形态分叉 ──
  add('移动端别名存在 ⇒ ⇒ 零 error、零 warning（别名算「已登记」）', () => {
    const surface = surfaceOf([
      {
        id: 'models',
        group: 'core',
        canonical: '/models',
        form: { desktop: 'page', mobile: 'page' },
        desktop: { route: '/models' },
        mobile: { route: '/models', aliases: ['/manage/models'] },
      },
    ]);
    const v = judgeSurface(surface, new Set(['/models']), new Set(['/models', '/manage/models']));
    return v.errors.length === 0 && v.warnings.length === 0;
  });

  add('移动端声明的别名在代码里不存在 ⇒ ⇒ 恰好 1 条 error 且点名', () => {
    const surface = surfaceOf([
      {
        id: 'models',
        group: 'core',
        canonical: '/models',
        form: { desktop: 'page', mobile: 'page' },
        desktop: { route: '/models' },
        mobile: { route: '/models', aliases: ['/manage/models'] },
      },
    ]);
    const v = judgeSurface(surface, new Set(['/models']), new Set(['/models']));
    return v.errors.length === 1 && v.errors[0].includes('/manage/models');
  });

  add('C2：登记进 _knownFormDivergences 的真实分叉 ⇒ ⇒ 不提示', () => {
    const surface = surfaceOf(
      [
        {
          id: 'conversations',
          group: 'core',
          canonical: '/conversations',
          form: { desktop: 'embedded', mobile: 'page' },
          desktop: { route: null },
          mobile: { route: '/conversations' },
        },
      ],
      {
        _meta: {
          groups: { core: {} },
          _knownFormDivergences: [
            { id: 'conversations', desktop: 'embedded', mobile: 'page', why: '宽屏侧栏 / 窄屏独立页' },
          ],
        },
      },
    );
    const v = judgeSurface(surface, new Set([]), new Set(['/conversations']));
    return v.errors.length === 0 && v.warnings.length === 0;
  });

  add('C2：登记了 id 但两端 form 已变 ⇒ ⇒ 白名单不生效、照样提示（不许拿旧登记挡新分叉）', () => {
    const surface = surfaceOf(
      [
        {
          id: 'conversations',
          group: 'core',
          canonical: '/conversations',
          form: { desktop: 'page', mobile: 'embedded' },
          desktop: { route: null },
          mobile: { route: '/conversations' },
        },
      ],
      {
        _meta: {
          groups: { core: {} },
          _knownFormDivergences: [
            { id: 'conversations', desktop: 'embedded', mobile: 'page', why: '旧形态' },
          ],
        },
      },
    );
    const v = judgeSurface(surface, new Set([]), new Set(['/conversations']));
    return v.errors.length === 1 && v.errors[0].includes('C2');
  });

  add('桌面端路由抽取：无前导斜杠的子路由要补成 /xxx', () => {
    const out = extractDesktopRoutes('<Route path="chat" />\n<Route path="/settings" />');
    return out.size === 2 && out.has('/chat') && out.has('/settings');
  });

  add('移动端路由抽取：从 app_router.dart 里抽常量', () => {
    const out = extractMobileRoutes(
      "static const String chat = '/chat';\nstatic const String me = '/me';",
    );
    return out.size === 2 && out.has('/chat') && out.has('/me');
  });

  add('hasJsonPath：命中与未命中', () => {
    const obj = { surface: { chat: 'x' } };
    return hasJsonPath(obj, 'surface.chat') === true && hasJsonPath(obj, 'surface.nope') === false;
  });

  add('判据源读不到 ⇒ ⇒ 判不了（不是「没问题」）', () => {
    return judgeSources(['__不存在的路径__.json']).verdict === 'cannot-judge';
  });

  add('孪生：判据源都在 ⇒ ⇒ 判得了', () => {
    return judgeSources(['AGENTS.md']).verdict === 'ok';
  });

  // ── 4.4b：`.glass` 的属性顺序（真渲染逮到的存量 bug） ──
  // 「标准在前、-webkit- 在后」⇒ 压缩器去重只留 -webkit- ⇒ 玻璃不生效。
  add('.glass 顺序判定：标准 backdrop-filter 在 -webkit- 之后 ⇒ 合规', () => {
    const css = `.glass {
    background: var(--glass-surface);
    -webkit-backdrop-filter: blur(20px);
    backdrop-filter: blur(20px);
  }`;
    const blocks = backdropBlocksOf(css);
    if (blocks.length !== 1) return false;
    const lines = blocks[0].lines.map((l) => l.trim());
    const stdAt = lines.findIndex((l) => l.startsWith('backdrop-filter:'));
    const wkAt = lines.findIndex((l) => l.startsWith('-webkit-backdrop-filter:'));
    return stdAt > wkAt && wkAt >= 0;
  });

  add('.glass 顺序判定：标准在前 ⇒ 判红（压缩后会只剩 -webkit-）', () => {
    const css = `.glass {
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
  }`;
    const blocks = backdropBlocksOf(css);
    if (blocks.length !== 1) return false;
    const lines = blocks[0].lines.map((l) => l.trim());
    const stdAt = lines.findIndex((l) => l.startsWith('backdrop-filter:'));
    const wkAt = lines.findIndex((l) => l.startsWith('-webkit-backdrop-filter:'));
    return wkAt >= 0 && stdAt >= 0 && stdAt < wkAt;
  });

  add('4.4b 加固：**第二个**带 backdrop-filter 的块也在视野里（变体不许漏）', () => {
    const css = `.glass {
    -webkit-backdrop-filter: blur(20px);
    backdrop-filter: blur(20px);
  }
  .glass-dialog {
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }`;
    const blocks = backdropBlocksOf(css);
    // 第一版尺子只看第一个块 ⇒ 这一段会「只看到合规的 .glass」而漏掉
    // 顺序反了的 .glass-dialog ⇒ ⇒ 加固后必须两个都找到。
    return blocks.length === 2 && blocks[1].selector === '.glass-dialog';
  });

  // ── C3（桌面路由扁平）／ C4（规范名不用旧名）—— 2026-11-29 进闸 ──
  add('C3：布局根挂自闭合的扁平子路由（真仓形状）⇒ 0 红', () => {
    const src = `<Routes>
        <Route path="/" element={<AppInitializer><Layout /></AppInitializer>}>
          <Route index element={<Navigate to="/chat" replace />} />
          <Route path="chat" element={<ChatPage />} />
          <Route path="models/download" element={<ModelDownloadPage />} />
        </Route>
      </Routes>`;
    return findNestedRoutes(src).length === 0;
  });

  add('C3：嵌套 <Route path="models"><Route path="download"> ⇒ 恰好 1 条红且点名 models（扁平正则拼不了父子，doc §根因④）', () => {
    const src = `<Route path="/" element={<Layout>}>
          <Route path="models"><Route path="download" element={<X />} /></Route>
        </Route>`;
    const v = findNestedRoutes(src);
    return v.length === 1 && v[0].includes('C3') && v[0].includes('"models"');
  });

  add('C3 正控：element={<X/>} 的自闭合不许被误读成开标签（括号感知扫描的坑位）', () => {
    return findNestedRoutes('<Route path="/setup" element={<SetupPage />} />').length === 0;
  });

  add('C4：canonical 用旧名 /manage/models ⇒ 恰好 1 条红点名 C4（路由与 canonical 一致 ⇒ 只有 C4 咬）', () => {
    const surface = surfaceOf([
      {
        id: 'models',
        group: 'core',
        canonical: '/manage/models',
        form: { desktop: 'page', mobile: 'page' },
        desktop: { route: '/manage/models' },
        mobile: { route: '/manage/models' },
      },
    ]);
    const v = judgeSurface(surface, new Set(['/manage/models']), new Set(['/manage/models']));
    return v.errors.length === 1 && v.errors[0].includes('C4');
  });

  add('C4：旧名挂在 aliases ⇒ 不判（兼容旧 deep link 正是它的工作）', () => {
    const surface = surfaceOf([
      {
        id: 'models',
        group: 'core',
        canonical: '/models',
        desktop: { route: '/models', aliases: ['/manage/models'] },
        mobile: { route: '/models' },
      },
    ]);
    const v = judgeSurface(surface, new Set(['/models', '/manage/models']), new Set(['/models']));
    return v.errors.length === 0;
  });

  // 反向验证 —— 在**内存里**退化真源 ⇒ ⇒ 共享工作树一个字不动
  add('C4 真文件反向验证：真清单+真路由表不退化 0 条 C4 红；内存里把 models canonical 改成旧名 ⇒ 恰好 1 条 C4 红', () => {
    if (!existsSync(join(ROOT, 'agent-surface.json'))) return false;
    const surface = readJson('agent-surface.json');
    const dRoutes = extractDesktopRoutes(readText('shadow-desktop/src/App.tsx'));
    const mRoutes = extractMobileRoutes(readText('shadow-mobile/lib/router/app_router.dart'));
    const baseline = judgeSurface(surface, dRoutes, mRoutes);
    if (baseline.errors.filter((e) => e.startsWith('C4 ')).length !== 0) return false;
    const degraded = JSON.parse(JSON.stringify(surface)); // 内存退化，不落盘
    const cap = degraded.capabilities.find((c) => c.canonical === '/models');
    if (!cap) return false;
    cap.canonical = '/manage/models';
    // 让路由跟着 canonical ⇒ C1 不误红 ⇒ C4 恰好一条可数
    if (cap.desktop?.route) cap.desktop.route = '/manage/models';
    if (cap.mobile?.route) cap.mobile.route = '/manage/models';
    const c4 = judgeSurface(degraded, dRoutes, mRoutes).errors.filter((e) => e.startsWith('C4 '));
    return c4.length === 1 && c4[0].includes('manage');
  });

  add('C3 真文件反向验证：真 App.tsx 零嵌套；内存里追加嵌套写法 ⇒ 恰好 1 条红（工作树一字未动）', () => {
    if (!existsSync(join(ROOT, 'shadow-desktop/src/App.tsx'))) return false;
    const src = readText('shadow-desktop/src/App.tsx');
    if (findNestedRoutes(src).length !== 0) return false;
    const degraded = src + '\n<Route path="models"><Route path="download" element={<X />} /></Route>\n';
    const v = findNestedRoutes(degraded);
    return v.length === 1 && v[0].includes('models');
  });

  let bad = 0;
  for (const c of cases) {
    let ok = false;
    try {
      ok = c.run() === true;
    } catch (err) {
      ok = false;
    }
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + c.name);
    if (!ok) bad += 1;
  }
  console.log('  判据自检：' + (cases.length - bad) + '/' + cases.length);
  if (bad > 0) {
    console.error('❌ 自检没过 ⇒ 闸门自己不可信');
    process.exit(1);
  }
  console.log('✅ 自检通过');
  process.exit(0);
}

// ─────────────────────────────────────────────────────────────
// 1. 两份共享源本身必须是合法且结构对的
// ─────────────────────────────────────────────────────────────
const REQUIRED_SOURCES = [
  'design-tokens.json',
  'agent-surface.json',
  'shadow-desktop/src/App.tsx',
  'shadow-desktop/src/index.css',
  'shadow-desktop/src/i18n/en-US.json',
  'shadow-desktop/src/i18n/zh-CN.json',
  'shadow-mobile/lib/router/app_router.dart',
  'shadow-mobile/lib/l10n/app_en.arb',
  'shadow-mobile/lib/l10n/app_zh.arb',
  'shadow-mobile/lib/widgets/glass_card.dart',
];

const sourceVerdict = judgeSources(REQUIRED_SOURCES);
if (sourceVerdict.verdict === 'cannot-judge') {
  console.error('❌ 判不了：判据源读不到 ⇒ ⇒ 这一格**没验成**（不是「没问题」）');
  for (const p of sourceVerdict.missing) console.error('   找不到：' + p);
  process.exit(2);
}

let tokens;
let surface;
try {
  tokens = readJson('design-tokens.json');
} catch (e) {
  errors.push(`design-tokens.json 解析失败：${e.message}`);
  tokens = null;
}
try {
  surface = readJson('agent-surface.json');
} catch (e) {
  errors.push(`agent-surface.json 解析失败：${e.message}`);
  surface = null;
}

if (!tokens || !surface) {
  // ⚠️ 共享源读不到/解析失败 ⇒ ⇒ **判不了**（不是「有问题」）⇒ ⇒ 退出码 2。
  console.error('❌ 判不了：共享源读不到或解析失败 ⇒ ⇒ 这一格**没验成**。');
  for (const e of errors) console.error('   ' + e);
  report(2);
}

// ─────────────────────────────────────────────────────────────
// 2. 抽两端真实的路由表
// ─────────────────────────────────────────────────────────────
/** 桌面端：App.tsx 里 `<Route path="x" ...>`（含无前导斜杠的子路由）—— 纯函数。 */
function extractDesktopRoutes(src) {
  const out = new Set();
  const re = /<Route\s+path="([^"]+)"/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    let p = m[1];
    if (!p.startsWith('/')) p = `/${p}`; // 桌面端子路由是相对 Layout 的
    out.add(p);
  }
  return out;
}

/** 移动端：app_router.dart 里 `AppRoutes.xxx = '/path'` 的常量表 —— 纯函数。 */
function extractMobileRoutes(src) {
  const out = new Set();
  const re = /static const String\s+\w+\s*=\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(src)) !== null) out.add(m[1]);
  return out;
}

/**
 * C3 —— 桌面端路由必须保持「布局路由下的扁平全路径」（doc §根因④ 硬约束）。
 *
 * 闸抽路由用的是扁平正则（不做父子拼接）⇒ 嵌套写法
 * `<Route path="models"><Route path="download">` 会被抽成 `/download`
 * ⇒ 立刻误判漂移。机械信号：只有布局根（`path="/"`）允许挂孩子 ——
 * 任何「开而不自闭」的 Route 标签且路径不是根，就是嵌套。
 *
 * ⚠️ 不能取第一个 `>`：标签里 `element={<Layout>}` 的**内层 `>` 先出现**
 * ⇒ 自闭合标签会被读成开标签 ⇒ 必须括号感知、跳过字符串。
 */
function findNestedRoutes(src) {
  const errors = [];
  const re = /<Route\b/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    let j = m.index + 6;
    let depth = 0;
    let quote = null;
    while (j < src.length) {
      const ch = src[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
      } else if (ch === '>' && depth === 0) {
        break;
      }
      j += 1;
    }
    const tag = src.slice(m.index, j + 1);
    if (tag.endsWith('/>')) continue; // 叶子路由：自闭合
    const path = (tag.match(/\bpath="([^"]+)"/) || [])[1] ?? '';
    if (path !== '/') {
      errors.push(
        `C3 嵌套路由 <Route path="${path}"> 挂了子路由 —— 桌面端路由必须扁平全路径（如 path="models/download"），扁平正则拼不了父子（doc §根因④）`,
      );
    }
  }
  return errors;
}

const dRoutes = extractDesktopRoutes(readText('shadow-desktop/src/App.tsx'));
const mRoutes = extractMobileRoutes(readText('shadow-mobile/lib/router/app_router.dart'));

infos.push(
  `桌面端路由 ${dRoutes.size} 条，移动端路由 ${mRoutes.size} 条，清单能力 ${surface.capabilities.length} 条`,
);

// ─────────────────────────────────────────────────────────────
// 3. 清单 ↔ 两端路由 交叉校验
// ─────────────────────────────────────────────────────────────
// C4 禁段名单见文件头部 LEGACY_CANONICAL_SEGMENTS（钉头部是因为自检抢在
// 读源之前跑 —— TDZ）。
function judgeSurface(surface, dRoutes, mRoutes) {
  const errors = [];
  const warnings = [];
  const declaredDesktop = new Set();
  const declaredMobile = new Set();
  const ids = new Set();

  for (const cap of surface.capabilities) {
    if (!cap.id) {
      errors.push('能力清单里有条目缺 id');
      continue;
    }
    if (ids.has(cap.id)) errors.push(`能力清单里 id 重复：${cap.id}`);
    ids.add(cap.id);

    if (!surface._meta?.groups?.[cap.group]) {
      errors.push(`能力 ${cap.id} 的 group "${cap.group}" 不在 _meta.groups 里`);
    }

    const d = cap.desktop?.route;
    const m = cap.mobile?.route;
    if (d) {
      declaredDesktop.add(d);
      if (!dRoutes.has(d)) {
        errors.push(`能力 ${cap.id} 声明的桌面端路由 "${d}" 在 shadow-desktop/src/App.tsx 里不存在`);
      }
    }
    for (const alias of cap.desktop?.aliases ?? []) {
      declaredDesktop.add(alias);
      if (!dRoutes.has(alias)) {
        errors.push(`能力 ${cap.id} 声明的桌面端别名 "${alias}" 在 shadow-desktop/src/App.tsx 里不存在`);
      }
    }
    if (m) {
      declaredMobile.add(m);
      if (!mRoutes.has(m)) {
        errors.push(`能力 ${cap.id} 声明的移动端路由 "${m}" 在 shadow-mobile/lib/router/app_router.dart 里不存在`);
      }
    }
    // ⚠️ **移动端别名**（2026-11-27）—— 与桌面端对称。
    // 规范路径落地后，旧 deep link（`/manage/models`、`/settings/prompt`…）
    // 仍必须存在（否则老深链断）⇒ ⇒ 它们登记成 aliases ⇒ ⇒ 既算「已登记」，
    // 又必须真实存在于路由表（两边都判）。
    for (const alias of cap.mobile?.aliases ?? []) {
      declaredMobile.add(alias);
      if (!mRoutes.has(alias)) {
        errors.push(`能力 ${cap.id} 声明的移动端别名 "${alias}" 在 shadow-mobile/lib/router/app_router.dart 里不存在`);
      }
    }

    // ── C1：规范路径（canonical）────────────────────────────────
    // 同一个能力在两端的路径必须**逐字相同** —— 这是「同一件事只有一个名字」
    // 的机械保证。以前没有这一条 ⇒ ⇒ `/models` 与 `/manage/models`、
    // `/cortex-status` 与 `/settings/encephalon` **天生长出来且永不变红**。
    //
    // ⚠️ **2026-11-27：已从提示位升为阻断** —— 迁移批次做完了（欠账清零），
    // 闸从此有牙：再长出一个「同一个能力两个名字」的路径 ⇒ ⇒ **红**。
    // （上一轮写的是「清零后升为阻断」⇒ ⇒ 这一步就是兑现它。）
    if (cap.canonical) {
      for (const end of ['desktop', 'mobile']) {
        const r = cap[end]?.route;
        if (r && r !== cap.canonical) {
          errors.push(
            `C1 能力 ${cap.id} 的${end === 'desktop' ? '桌面端' : '移动端'}路由 "${r}" ≠ 规范路径 "${cap.canonical}"（迁移批次未完成）`,
          );
        }
      }
    }

    // ── C2：两端形态（form）────────────────────────────────────
    // 同一能力在两端必须**长成同一个东西**（page / embedded / none）。
    // 以前没有这一条 ⇒ ⇒ 桌面端把「智能体」塞进设置、移动端给它独立页，
    // 契约**看不见这件事** ⇒ ⇒ 于是它就一直这样。
    //
    // 有一端是 `none` ⇒ ⇒ 端侧专属（已裁定的分叉）⇒ ⇒ 不判。
    // `_meta._knownFormDivergences` 里登记过的 ⇒ ⇒ 真实产品分叉（带理由）
    //   ⇒ ⇒ 不判（**登记不是豁免审查**：理由要写在清单里给人看）。
    const df = cap.form?.desktop;
    const mf = cap.form?.mobile;
    const known = (surface._meta?._knownFormDivergences ?? []).some(
      (k) => k.id === cap.id && k.desktop === df && k.mobile === mf,
    );
    if (df && mf && df !== 'none' && mf !== 'none' && df !== mf && !known) {
      errors.push(
        `C2 能力 ${cap.id} 两端形态不一致：桌面端 "${df}" / 移动端 "${mf}"（迁移批次未完成）`,
      );
    }

    // ── C4：规范路径不许用旧名 ─────────────────────────────────
    // doc §3.1 命名规范：「路径用能力的名词，不用历史名」（cortex-status → encephalon）。
    // 旧名只许活在 aliases／_legacyRoutes（兼容旧 deep link）；canonical 用旧名
    // ⇒ ⇒ 「同一件事只有一个名字」的统一直接失效 ⇒ ⇒ 阻断。
    if (cap.canonical) {
      const seg = cap.canonical
        .split('/')
        .filter(Boolean)
        .find((s) => LEGACY_CANONICAL_SEGMENTS.has(s.toLowerCase()));
      if (seg) {
        errors.push(
          `C4 能力 ${cap.id} 的规范路径 "${cap.canonical}" 含旧名段 "${seg}" —— 旧名只许待在 aliases/legacy（doc §3.1）`,
        );
      }
    }
  }

  // 容器路由（聚合多个能力的入口）与 legacy 重定向也算「已登记」
  for (const c of surface._containers?.mobile ?? []) {
    declaredMobile.add(c.route);
    if (!mRoutes.has(c.route)) {
      errors.push(`容器路由 "${c.route}" 在移动端路由表里不存在`);
    }
  }
  for (const r of surface._legacyRoutes?.mobile ?? []) {
    declaredMobile.add(r);
    if (!mRoutes.has(r)) {
      errors.push(`legacy 重定向 "${r}" 在移动端路由表里不存在`);
    }
  }

  // 反向：两端有、清单没登记
  for (const r of dRoutes) {
    if (!declaredDesktop.has(r)) {
      warnings.push(`桌面端路由 "${r}" 没有在 agent-surface.json 里登记（能力清单与代码漂移）`);
    }
  }
  for (const r of mRoutes) {
    if (!declaredMobile.has(r)) {
      warnings.push(`移动端路由 "${r}" 没有在 agent-surface.json 里登记（能力清单与代码漂移）`);
    }
  }


  return { errors, warnings };
}

// 主流程：走纯函数 ⇒ ⇒ 主流程与自检**共用同一份判据**
const surfaceVerdict = judgeSurface(surface, dRoutes, mRoutes);
for (const e of surfaceVerdict.errors) errors.push(e);
for (const w of surfaceVerdict.warnings) warnings.push(w);

// C3：桌面端路由必须扁平 —— 这条硬约束以前只写在 doc §根因④，没有任何尺子
// ⇒ 「嵌套写法让闸误抽」只能靠人自觉 ⇒ ⇒ 这一刀进闸。
for (const e of findNestedRoutes(readText('shadow-desktop/src/App.tsx'))) errors.push(e);

// C1–C4 的迁移欠账条数 —— 2026-11-27 起它们算**阻断**（不再是待办清单）。
{
  const c1 = surfaceVerdict.errors.filter((e) => e.startsWith('C1 ')).length;
  const c2 = surfaceVerdict.errors.filter((e) => e.startsWith('C2 ')).length;
  const c3 = errors.filter((e) => e.startsWith('C3 ')).length;
  const c4 = surfaceVerdict.errors.filter((e) => e.startsWith('C4 ')).length;
  const known = (surface._meta?._knownFormDivergences ?? []).length;
  infos.push(
    `规范路径一致性（C1 路由＝canonical／C2 两端同形态／C3 桌面路由扁平／C4 canonical 不用旧名，**阻断级**）：违规 C1 ${c1} 条 ＋ C2 ${c2} 条 ＋ C3 ${c3} 条 ＋ C4 ${c4} 条` +
      (c1 + c2 + c3 + c4 === 0 ? ' ⇒ ⇒ 全绿' : ' ⇒ ⇒ 有违规'),
  );
  if (known > 0) {
    infos.push(
      `已登记的真实形态分叉 ${known} 条（_meta._knownFormDivergences ⇒ ⇒ 带理由，C2 放行）`,
    );
  }
}

// ─────────────────────────────────────────────────────────────
// 4. token ↔ 两端落地文件：既查数值，也查「生成物有没有漂移」
// ─────────────────────────────────────────────────────────────
if (tokens) {
  // 4.1 生成物必须与 design-tokens.json 同步。
  //     数值改了却忘了重跑生成器 = 两端悄悄分叉，这是最该被拦住的。
  const drift = checkGeneratedFiles(
    GENERATED,
    tokens,
    'node scripts/gen_tokens.mjs',
  );
  for (const d of drift.errors) errors.push(d);
  for (const d of drift.warnings) warnings.push(d);
  infos.push(
    `生成物同步：${drift.checked} 个目标，${drift.stale} 个过期`,
  );

  // 4.2 移动端的颜色必须来自 token，不能再自己写死。
  //     AppColors / glass_theme 里出现 Color(0x...) 就说明有人绕过了设计源。
  const MOBILE_TOKEN_SOURCES = [
    'shadow-mobile/lib/theme/app_colors.dart',
    'shadow-mobile/lib/theme/glass_theme.dart',
    'shadow-mobile/lib/widgets/glass_card.dart',
  ];
  for (const rel of MOBILE_TOKEN_SOURCES) {
    if (!existsSync(join(ROOT, rel))) continue;
    const src = stripLineComments(readText(rel));
    const literals = src.match(/Color\(0x[0-9A-Fa-f]{8}\)/g) ?? [];
    if (literals.length > 0) {
      errors.push(
        `${rel} 里出现手写色值 ${[...new Set(literals)].join(' ')} —— 颜色必须来自 design-tokens.json`,
      );
    }
  }

  // 4.3 桌面端 index.css 只能引用变量，不能自己写色值。
  const desktopCss = readText('shadow-desktop/src/index.css');
  const rawHex = stripBlockComments(desktopCss).match(/#[0-9A-Fa-f]{6}\b/g) ?? [];
  if (rawHex.length > 0) {
    errors.push(
      `shadow-desktop/src/index.css 里出现裸色值 ${[...new Set(rawHex)].join(' ')} —— 数值由 tokens.css 提供，这里只做投影`,
    );
  }

  // 4.4 两端都要有玻璃（半影层）这一层，且强度可调。
  const desktopHasGlass = desktopCss.includes('.glass');
  const mobileHasGlass = readText('shadow-mobile/lib/widgets/glass_card.dart').includes('BackdropFilter');
  if (!desktopHasGlass) {
    errors.push('桌面端 index.css 缺少 .glass（半影层）—— 两端的玻璃语义必须对等');
  }
  if (!mobileHasGlass) {
    errors.push('移动端 GlassCard 缺少 BackdropFilter（半影层）');
  }

  // ── 4.4b **`.glass` 里标准 `backdrop-filter` 必须排在 `-webkit-` 之后** ──
  // 2026-11-27 真渲染逮到的存量 bug：原来是「标准在前、-webkit- 在后」⇒ ⇒
  // CSS 压缩器把两条同值声明**去重、只保留最后一条** ⇒ ⇒ 产物里只剩
  // `-webkit-backdrop-filter` ⇒ ⇒ 而 Edge 147（Chromium 147）不再认这个老别名
  // ⇒ ⇒ `getComputedStyle().backdropFilter` = `none`
  // ⇒ ⇒ **桌面端玻璃层一直没生效**，而 jsdom 判据 / 静态检查 / 构建全绿。
  // ⇒ ⇒ 这条闸判的就是那个「顺序」—— 它是「玻璃真的会生效」的**唯一源码级信号**。
  //
  // ⚠️ **扫 index.css 里所有含 backdrop-filter 的块**（2026-11-28 加固）——
  // 第一版只读第一个 `.glass` 块 ⇒ ⇒ 将来出现 `.glass-dialog` 之类变体
  // （同样写两条声明）就**不在闸的视野里** ⇒ ⇒ 同一个 bug 换个类名再长出来。
  // （今天实测：全仓只有 index.css 一处 .glass、App.css 等零处 —— 这一条
  //   加固的是**将来**。）
  if (desktopHasGlass) {
    for (const block of backdropBlocksOf(desktopCss)) {
      const lines = block.lines.map((l) => l.trim());
      const stdAt = lines.findIndex((l) => l.startsWith('backdrop-filter:'));
      const wkAt = lines.findIndex((l) => l.startsWith('-webkit-backdrop-filter:'));
      const where = `（${block.selector}，index.css 第 ${block.line} 行起）`;
      if (stdAt < 0) {
        errors.push(`桌面端 ${where} 只声明了 \`-webkit-backdrop-filter\` —— 新 Chromium 不认这个老别名，玻璃层不生效`);
      } else if (wkAt >= 0 && stdAt < wkAt) {
        errors.push(
          `桌面端 ${where} 的标准 \`backdrop-filter\` 排在 \`-webkit-backdrop-filter\` **之前** —— CSS 压缩器会去重只留最后一条 ⇒ 产物里只剩 -webkit- ⇒ 玻璃层不生效（把标准那条放最后）`,
        );
      }
    }
  }
}

/**
 * 找出 CSS 里**所有**声明了 `backdrop-filter`（含 `-webkit-` 前缀形）的规则块。
 *
 * 返回 `{ selector, line, lines[] }` 数组 —— `line` 是块首的 1-based 行号
 * （闸的报错要能点过去）。
 *
 * ⚠️ 不能用 `indexOf('backdrop-filter')` 找标准属性 —— `-webkit-backdrop-filter`
 * 里**包含**这个子串 ⇒ ⇒ 会命中错的位置。按行判 `startsWith` 才分得开。
 */
function backdropBlocksOf(css) {
  const blocks = [];
  let cursor = 0;
  while (cursor < css.length) {
    const open = css.indexOf('{', cursor);
    if (open < 0) break;
    const close = css.indexOf('}', open);
    if (close < 0) break;
    // 选择器 = 上一个 `}`（或文件头）到这个 `{` 之间
    const prevClose = css.lastIndexOf('}', cursor < open ? cursor : cursor);
    const selectorStart = prevClose >= 0 ? prevClose + 1 : 0;
    const selector = css.slice(selectorStart, open).trim();
    const body = css.slice(open + 1, close);
    if (/(^|[^-])backdrop-filter\s*:/.test(body) || /-webkit-backdrop-filter\s*:/.test(body)) {
      const line = css.slice(0, open).split('\n').length;
      blocks.push({ selector, line, lines: body.split('\n') });
    }
    cursor = close + 1;
  }
  return blocks;
}

// ─────────────────────────────────────────────────────────────
// 4.5 导航生成物：导航结构只有一份定义，两端各生成一份
// ─────────────────────────────────────────────────────────────
if (surface) {
  const navDrift = checkGeneratedFiles(
    NAV_GENERATED,
    surface,
    'node scripts/gen_nav.mjs',
  );
  for (const d of navDrift.errors) errors.push(d);
  for (const d of navDrift.warnings) warnings.push(d);
  infos.push(
    `导航生成物同步：${navDrift.checked} 个目标，${navDrift.stale} 个过期`,
  );
  // ⚠️ **两级菜单不许回来**（2026-12-27 侧栏平铺那一刀）
  //   用户逐字：「这个桌面端菜单不要做成两级 那个必须要点展开按钮才能展开用户体验很差」
  //   ⇒ ⇒ 桌面端各段一律平铺 ⇒ ⇒ 清单里**不许再有 collapsible 这个键**
  //   ⇒ ⇒ 这条是**闸的读数**（生成器也会抛错，两边都堵）。
  for (const section of surface.navigation?.desktop?.sections ?? []) {
    if ('collapsible' in section) {
      errors.push(
        `桌面端导航段 ${section.id} 还带着 collapsible —— 桌面端不做两级菜单`
        + '（2026-12-27 用户逐字：「这个桌面端菜单不要做成两级 那个必须要点展开按钮才能展开用户体验很差」）',
      );
    }
  }
}

// ─────────────────────────────────────────────────────────────
// 5. 两端文案 key：能力清单用了 surface.* key，两端都应当有
//
// 两端的 key 形态不同，这是**已知且必要**的差异：
//   桌面端 i18next  → 嵌套 JSON，`surface.chat`
//   移动端 Flutter ARB → 平铺 camelCase，`surfaceChat`
//     （ARB 不支持带点的 key —— 实测解析直接抛 FormatException）
// 所以这里按各自真实结构查，不能拿同一个子串去找两边。
// ─────────────────────────────────────────────────────────────
if (surface) {
  const surfaceKeys = collectLabelKeys(surface);

  const mobileEn = readJson('shadow-mobile/lib/l10n/app_en.arb');
  const mobileZh = readJson('shadow-mobile/lib/l10n/app_zh.arb');
  const desktopEn = readJson('shadow-desktop/src/i18n/en-US.json');
  const desktopZh = readJson('shadow-desktop/src/i18n/zh-CN.json');

  for (const key of surfaceKeys) {
    const flat = toArbKey(key);

    if (!(flat in mobileEn) || !(flat in mobileZh)) {
      warnings.push(
        `移动端 ARB 里还没有 ${key} 的文案（平铺 key "${flat}"，阶段 2 接入能力清单时补）`,
      );
    }
    if (!hasJsonPath(desktopEn, key) || !hasJsonPath(desktopZh, key)) {
      warnings.push(
        `桌面端 i18n 里还没有 ${key} 的文案（阶段 2 接入能力清单时补）`,
      );
    }
  }
}

/** 嵌套 JSON 里有没有这条路径（`surface.chat` → obj.surface.chat）。 */
function hasJsonPath(obj, dotted) {
  return dotted
    .split('.')
    .reduce(
      (acc, k) =>
        acc && typeof acc === 'object' && k in acc ? acc[k] : undefined,
      obj,
    ) !== undefined;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/** 去掉 Dart 的行注释 —— 注释里提到色值不算「硬编码」。 */
function stripLineComments(src) {
  return src.replace(/^\s*\/\/.*$/gm, '');
}

/** 去掉 CSS 的块注释。 */
function stripBlockComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '');
}

// ─────────────────────────────────────────────────────────────
report();

function report(exitCode) {
  const line = '─'.repeat(72);
  console.log(line);
  console.log('跨端一致性校验 —— design-tokens.json / agent-surface.json');
  console.log(line);

  for (const i of infos) console.log(`  ·  ${i}`);
  for (const w of warnings) console.log(`  !  ${w}`);
  for (const e of errors) console.error(`  ✗  ${e}`);

  console.log(line);
  console.log(
    `阻断 ${errors.length} 项 / 提示 ${warnings.length} 项 / 信息 ${infos.length} 项`,
  );
  console.log(line);

  process.exit(exitCode !== undefined ? exitCode : errors.length > 0 ? 1 : 0);
}
