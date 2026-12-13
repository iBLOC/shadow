#!/usr/bin/env node
/**
 * 「旧包 → 新包」的数据迁移 —— **守卫**（2026-12-13）。
 *
 * ## 为什么要有这个闸
 *
 * 这一刀最容易翻车的地方有两条，**两条都不会自己喊疼**：
 *
 * 1. **首启无条件重建数据目录** ⇒ ⇒ 「先装新包再导数据」会把刚导进去的
 *    数据冲掉 ⇒ ⇒ **失败长得像成功**（导入显示成功，进去一看是空的）。
 * 2. **迁移包契约两端不一致** ⇒ ⇒ PC 侧推的目录名／文件名与 App 侧找的
 *    对不上 ⇒ ⇒ App 说「没有迁移包」，而包**确实在设备上**。
 *
 * ⇒ ⇒ 所以这两条必须变成**会红的判据** ⇒ ⇒ 这一闸去**读源码**，
 * 而不是去读文档里的一句承诺。
 *
 * ## 这一闸守的是十五件事
 *
 * 1. 迁移服务在位（文件 ＋ 关键方法）；
 * 2. **迁移包契约两端一致**（PC 工具常量 ⇄ Dart 常量）；
 * 3. **导入路径里不许有删除** ⇒ ⇒ 归档不会被自己抹掉；
 * 4. **首启路径不许重建数据目录**（递归删／删归档／删会话存储）；
 * 5. 归档**完整性检查**在位（「导进去的东西还在不在」）；
 * 6. 报告**落外部目录** ⇒ ⇒ adb 读得到 ⇒ ⇒ 不 root 也能验收；
 * 7. 设置页**注册了这一格**；
 * 8. l10n 键在**两份 ARB 与生成物**里都在；
 * 9. PC 工具对旧包**只读**（不许 uninstall／rm／clear）；
 * 10. 不可再生的**排除清单有据**（模型权重那一族带理由）；
 * 11. 迁移包落在**新包自己的外部目录**（包名要对）；
 * 12. 单测在位（模型 ＋ 导入服务两条）；
 * 13. **落地字节与 PC 侧清单逐件一致**（sha256_manifest ＋ match_manifest）
 *     ⇒ ⇒ 「拷贝没坏」与「推过来的那份没坏」**两格都证**；
 * 14. **迁移包落点多候选探测**（不是一个死路径）⇒ ⇒ 装包重建目录／
 *     挂载前缀变了都还认得；
 * 15. **真实迁移包的端到端检查在位** ⇒ ⇒ 设备侧那一跳还没跑时，
 *     也能在主机上用**真包**跑**真服务**，把逻辑层的坑先排掉。
 *
 * ## 用法
 *
 * ~~~
 *   node scripts/check-legacy-mobile-migration.mjs
 *   node scripts/check-legacy-mobile-migration.mjs --self-test
 * ~~~
 *
 * 退出码：0 ＝ 通过；1 ＝ 有阻断问题；2 ＝ 判不了（输入不在位）。
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const SELF = fileURLToPath(import.meta.url);

function argValue(name) {
  const hit = process.argv.slice(2).find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.slice(name.length + 3) : null;
}

const ROOT = argValue('root') ? resolve(argValue('root')) : join(dirname(SELF), '..');

const P = {
  service: 'shadow-mobile/lib/services/legacy_migration/legacy_import_service.dart',
  models: 'shadow-mobile/lib/services/legacy_migration/legacy_models.dart',
  section: 'shadow-mobile/lib/widgets/settings/legacy_import_section.dart',
  screen: 'shadow-mobile/lib/screens/legacy_archive_screen.dart',
  settings: 'shadow-mobile/lib/screens/settings_screen.dart',
  tool: 'scripts/legacy-mobile-migration/legacy_migration.py',
  arbEn: 'shadow-mobile/lib/l10n/app_en.arb',
  arbZh: 'shadow-mobile/lib/l10n/app_zh.arb',
  genL10n: 'shadow-mobile/lib/generated/l10n/app_localizations.dart',
  testModels: 'shadow-mobile/test/unit/legacy_import_models_test.dart',
  e2eTest: 'shadow-mobile/test/integration/legacy_bundle_end_to_end_test.dart',
  gradle: 'shadow-mobile/android/app/build.gradle.kts',
  testService: 'shadow_mobile_placeholder',
};
P.testService = 'shadow-mobile/test/unit/legacy_import_service_test.dart';

/** **首启路径** —— 这些文件在 App 起来的那一段跑。 */
const STARTUP_FILES = [
  'shadow-mobile/lib/main.dart',
  'shadow-mobile/lib/services/app_config_service.dart',
  'shadow-mobile/lib/services/log_persistence.dart',
  'shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/BuiltinModels.kt',
  'shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/EncephalonRuntime.kt',
];

function read(rel) {
  const p = join(ROOT, rel);
  if (!existsSync(p)) return null;
  return readFileSync(p, 'utf-8');
}

function loadCtx() {
  const ctx = { files: {} };
  for (const [k, rel] of Object.entries(P)) ctx.files[k] = read(rel);
  ctx.startup = STARTUP_FILES.map((rel) => ({ path: rel, text: read(rel) }));
  return ctx;
}

/** **去掉注释** ⇒ ⇒ 判据看的是**代码**，不是注释。 */
function stripComments(src) {
  if (src == null) return '';
  let s = src.replace(/\/\*[\s\S]*?\*\//g, '');
  s = s.replace(/\/\/.*$/gm, '');
  return s;
}

/** 去掉字符串字面量 ⇒ ⇒ 「注释里写了 delete」不算数。 */
function stripStrings(src) {
  return src
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""');
}

function codeOnly(src) {
  return stripComments(stripStrings(src == null ? '' : src));
}

const CHECKS = [
  {
    id: 'C1',
    name: '迁移服务在位（文件 ＋ 关键方法）',
    run: (c) => {
      const s = c.files.service;
      if (!s) return false;
      const need = [
        'detectBundle',
        'importBundle',
        'readArchive',
        'readRecords',
        'checkIntegrity',
      ];
      return need.every((m) => s.includes(m));
    },
  },
  {
    id: 'C2',
    name: '迁移包契约两端一致（PC 工具 ⇄ Dart 常量）',
    run: (c) => {
      const py = c.files.tool;
      const dart = c.files.service;
      if (!py || !dart) return false;
      const pairs = [
        ['legacy-import', 'legacy-import'],
        ['manifest.json', "'manifest.json'"],
        ['records.jsonl', "'records.jsonl'"],
        ['voiceprints.json', "'voiceprints.json'"],
      ];
      return pairs.every(([p, d]) => py.includes(p) && dart.includes(d));
    },
  },
  {
    id: 'C3',
    name: '导入路径里不许有删除（归档不自己抹掉、旧包不被碰）',
    run: (c) => {
      const s = codeOnly(c.files.service);
      if (!s) return false;
      return (
        !s.includes('deleteRecursively') &&
        !s.includes('deleteSync') &&
        !/\.delete\s*\(/.test(s)
      );
    },
  },
  {
    id: 'C4',
    name: '首启路径不许重建数据目录（递归删／删归档／删会话存储）',
    run: (c) => {
      if (!c.startup.length) return false;
      for (const f of c.startup) {
        if (f.text == null) continue;
        const code = codeOnly(f.text);
        if (code.includes('deleteRecursively')) return false;
        // ⚠️ **递归删**（整份清掉）⇒ ⇒ 一律判红 —— 这一格才是「重建数据目录」。
        if (/\.delete\s*\([^)]*recursive\s*:\s*true/.test(code)) return false;
        // 单文件删：**只**在它动的是归档／迁移包／会话存储／数据根时判红
        // （日志轮转那种单文件删**不算** —— 那是日志，不是记忆）。
        const lines = code.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (!/\.delete\s*\(|deleteSync\s*\(/.test(line)) continue;
          const window = (lines[i - 1] || '') + ' ' + line;
          if (
            /legacy_archive|legacy-import|conversation_store|filesDir|dataDir|documentsDirectory/.test(
              window,
            )
          ) {
            return false;
          }
        }
      }
      return true;
    },
  },
  {
    id: 'C5',
    name: '归档完整性检查在位（导进去的东西还在不在）',
    run: (c) => {
      const s = c.files.service;
      const m = c.files.models;
      if (!s || !m) return false;
      return (
        s.includes('checkIntegrity') &&
        s.includes('recordsExpected') &&
        m.includes('LegacyArchiveIntegrity')
      );
    },
  },
  {
    id: 'C6',
    name: '报告落外部目录 ⇒ adb 读得到 ⇒ 不 root 也能验收',
    run: (c) => {
      const s = c.files.service;
      if (!s) return false;
      return (
        s.includes('getExternalStorageDirectory()') &&
        s.includes('externalReportFileName') &&
        s.includes('legacy-import-report.json')
      );
    },
  },
  {
    id: 'C7',
    name: '设置页注册了这一格',
    run: (c) => {
      const s = c.files.settings;
      const sec = c.files.section;
      if (!s || !sec) return false;
      return s.includes('legacy_import_section.dart') && s.includes('LegacyImportSection');
    },
  },
  {
    id: 'C8',
    name: 'l10n 键在两份 ARB 与生成物里都在',
    run: (c) => {
      const en = c.files.arbEn;
      const zh = c.files.arbZh;
      const gen = c.files.genL10n;
      if (!en || !zh || !gen) return false;
      const keys = [
        'legacyImportTitle',
        'legacyImportDetected',
        'legacyImportDone',
        'legacyImportFailed',
        'legacyImportArchiveDamaged',
        'legacyArchiveTitle',
      ];
      return keys.every(
        (k) =>
          en.includes('"' + k + '"') &&
          zh.includes('"' + k + '"') &&
          gen.includes(k),
      );
    },
  },
  {
    id: 'C9',
    name: 'PC 工具对旧包只读（不许 uninstall／rm／clear）',
    run: (c) => {
      const py = c.files.tool;
      if (!py) return false;
      const banned = [
        'pm uninstall',
        'pm clear',
        'rm -rf',
        'clearApplicationUserData',
      ];
      const code = stripStrings(stripComments(py));
      return !banned.some((b) => code.includes(b));
    },
  },
  {
    id: 'C10',
    name: '不可再生的排除清单有据（模型权重那一族带理由）',
    run: (c) => {
      const py = c.files.tool;
      if (!py) return false;
      return (
        py.includes('qwen3.5-2b-mnn') &&
        py.includes('sherpa_asr') &&
        py.includes('EXCLUDED') &&
        py.includes('excluded')
      );
    },
  },
  {
    id: 'C11',
    name: '迁移包落在新包自己的外部目录（包名要对）',
    run: (c) => {
      const py = c.files.tool;
      if (!py) return false;
      return py.includes('com.ibloc.shadow') && py.includes('/sdcard/Android/data/');
    },
  },
  {
    id: 'C12',
    name: '单测在位（模型 ＋ 导入服务两条）',
    run: (c) => {
      const a = c.files.testModels;
      const b = c.files.testService;
      if (!a || !b) return false;
      return (
        a.includes('decodeRecordLine') &&
        b.includes('importBundle') &&
        b.includes('checkIntegrity') &&
        b.includes('intact')
      );
    },
  },
  {
    id: 'C13',
    name: '落地字节与 PC 侧清单逐件一致（sha256_manifest ＋ match_manifest）',
    run: (c) => {
      const s = c.files.service;
      const m = c.files.models;
      const py = c.files.tool;
      if (!s || !m || !py) return false;
      // ⚠️ 三样都要在：**App 侧**逐字比、**模型**里那一格读数、
      //    **PC 侧**清单里那两个数据文件的校验和。
      return (
        s.includes('sha256_manifest') &&
        s.includes('match_manifest') &&
        m.includes('dataFiles') &&
        py.includes('"files"')
      );
    },
  },
  {
    id: 'C14',
    name: '迁移包落点多候选探测（不是一个死路径）',
    run: (c) => {
      const s = c.files.service;
      const gradle = c.files.gradle;
      if (!s || !gradle) return false;
      // ⚠️ **兜底路径里写死的包名必须与 Gradle 的 namespace 同源**
      //    ⇒ ⇒ 改了包名而兜底路径没改 ⇒ ⇒ 那一格会**静默失效**
      //    ⇒ ⇒ 这里让它会红。
      const ns = (gradle.match(/namespace\s*=\s*"([^"]+)"/) || [])[1];
      if (!ns) return false;
      return (
        s.includes('bundleCandidates') &&
        s.includes('resolveBundleDir') &&
        s.includes(ns) &&
        s.includes('/sdcard/Android/data/')
      );
    },
  },
  {
    id: 'C15',
    name: '真实迁移包的端到端检查在位（能在主机上排掉逻辑层的坑）',
    run: (c) => {
      const e = c.files.e2eTest;
      if (!e) return false;
      // ⚠️ 这一格是「设备侧那一跳还没跑时」**唯一能提前排掉逻辑层坑**
      //    的东西 ⇒ ⇒ 用**真包**（1637 条 ＋ 898 段）跑**真服务**。
      return (
        e.includes('LEGACY_BUNDLE_DIR') &&
        e.includes('match_manifest') &&
        e.includes('checkIntegrity') &&
        e.includes('importBundle')
      );
    },
  },
];

function run(ctx) {
  return CHECKS.map((ch) => {
    let ok = false;
    let err = null;
    try {
      ok = !!ch.run(ctx);
    } catch (e) {
      ok = false;
      err = String(e && e.message ? e.message : e);
    }
    return { id: ch.id, name: ch.name, ok, err };
  });
}

function printResults(results) {
  const bad = results.filter((r) => !r.ok);
  for (const r of results) {
    const mark = r.ok ? '✔' : '✘';
    console.log(
      '  ' + mark + ' ' + r.id + '  ' + r.name + (r.err ? '  （' + r.err + '）' : ''),
    );
  }
  console.log('');
  console.log(
    bad.length === 0
      ? '✔ 旧包→新包迁移：' + results.length + ' 条判据全绿'
      : '✘ 旧包→新包迁移：' + bad.length + ' / ' + results.length + ' 条判据红',
  );
  return bad.length;
}

function selfTest() {
  const ctx = loadCtx();
  const base = run(ctx);
  const failed = base.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.log('✘ 自检基线不绿（先修真实问题再来自检）：');
    printResults(base);
    process.exit(1);
  }
  console.log('✔ 基线全绿（' + base.length + ' 条）');

  // ⚠️ **变异必须真的把证据拿掉** —— 否则判据「没牙」却看不出来。
  //   ⇒ 用 `replaceAll`（一处不漏）＋ 换成**不含原串**的新串
  //   （否则 'checkIntegrityX' 里仍然含 'checkIntegrity' ⇒ 白变异）。
  const mutations = [
    ['C1', (c) => { c.files.service = c.files.service.replaceAll('readRecords', 'goneX'); }],
    ['C2', (c) => { c.files.tool = c.files.tool.replaceAll('records.jsonl', 'records-xxx.jsonl'); }],
    ['C3', (c) => { c.files.service = c.files.service + ' void f() { await dir.delete(recursive: true); }'; }],
    ['C4', (c) => { c.startup[0].text = (c.startup[0].text || '') + ' await dir.deleteRecursively();'; }],
    ['C5', (c) => { c.files.service = c.files.service.replaceAll('recordsExpected', 'goneX'); }],
    ['C6', (c) => { c.files.service = c.files.service.replaceAll('getExternalStorageDirectory()', 'getApplicationDocumentsDirectory()'); }],
    ['C7', (c) => { c.files.settings = c.files.settings.replaceAll('LegacyImportSection', 'NopeSection'); }],
    ['C8', (c) => { c.files.arbZh = c.files.arbZh.replaceAll('legacyImportTitle', 'legacyImportTitleX'); }],
    ['C9', (c) => { c.files.tool = c.files.tool + ' pm uninstall com.ibloc.debug'; }],
    ['C10', (c) => { c.files.tool = c.files.tool.replaceAll('qwen3.5-2b-mnn', 'qwen-model'); }],
    ['C11', (c) => { c.files.tool = c.files.tool.replaceAll('com.ibloc.shadow', 'com.ibloc.other'); }],
    ['C12', (c) => { c.files.testService = c.files.testService.replaceAll('importBundle', 'goneX'); }],
    ['C13', (c) => { c.files.service = c.files.service.replaceAll('match_manifest', 'goneX'); }],
    ['C14', (c) => { c.files.service = c.files.service.replaceAll('bundleCandidates', 'goneX'); }],
    ['C15', (c) => { c.files.e2eTest = c.files.e2eTest.replaceAll('LEGACY_BUNDLE_DIR', 'goneX'); }],
  ];

  let bad = 0;
  for (const [id, mutate] of mutations) {
    const c = loadCtx();
    mutate(c);
    const res = run(c);
    const target = res.find((r) => r.id === id);
    if (target && !target.ok) {
      console.log('  ✔ 变异 ' + id + ' ⇒ 判红（有牙）');
    } else {
      console.log('  ✘ 变异 ' + id + ' ⇒ 仍然绿（这一条没有牙）');
      bad++;
    }
  }
  console.log('');
  console.log(bad === 0 ? '✔ 自检：每条判据都能红' : '✘ 自检：' + bad + ' 条判据没有牙');
  process.exit(bad === 0 ? 0 : 1);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  const ctx = loadCtx();
  const missing = Object.entries(P).filter(([, rel]) => !existsSync(join(ROOT, rel)));
  if (missing.length > 0) {
    console.log(
      '✘ 判不了：输入不在位 ⇒ ' + missing.map(([, rel]) => rel).join(', '),
    );
    process.exit(2);
  }
  console.log('=== 旧包 → 新包 迁移守卫 ===');
  const bad = printResults(run(ctx));
  process.exit(bad === 0 ? 0 : 1);
}
