// 官方 TS 的 OpenUI Lang **提示词生成器** ⇒ 提示词对拍用的输出。
//
// ⚠️ **这个脚本是「尺子的另一半」** —— 另一半是移动端 vendor 的 Dart 移植
// （shadow-mobile/tool/openui_prompt_dump.dart）⇒ ⇒ 两边吃**同一份**目录
// 真相（fixtures/openui/catalog.json）＋**同一份**追加规则 ⇒ ⇒ 各吐一段
// 提示词 ⇒ ⇒ 由父仓 scripts/check-openui-prompt-parity.mjs **逐字**对账。
//
// 用法：
//   node scripts/openui-parity/official-prompt-dump.mjs <catalog.json> <rules.json> <out.json>
//
// ⚠️ **官方包从哪儿来**（找不到 ⇒ ⇒ 退出码 2＝判不了，不是绿）：
//   见 official-dump.mjs 的 findOfficialLangCore（同一个查找函数 ⇒ 一处实现）。
//
// ⚠️ **为什么用 lang-core 而不是 react-lang** —— 官方 `react-lang` 那一半
//   是 React 渲染器；**提示词生成器在 lang-core 里**（`createLibrary` ＋
//   `lib.prompt()`）⇒ ⇒ 依赖面最小 ⇒ ⇒ CI 装一个包就够。
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { findOfficialLangCore } from './official-dump.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** 追加规则那两条 —— 与移动端那份**逐字同款**（值由调用方给 ⇒ 不在这里手抄）。 */
export const PREAMBLE = 'You are the shadow assistant.';

/**
 * 找 zod（**官方 defineComponent 要 zod 的 props schema**）。
 *
 * ⚠️ **官方 lang-core 不导出 `z`**（它是 peerDependency）⇒ ⇒ 得自己找。
 * ⚠️ **优先 `zod/v4`** —— 官方桌面端那份用的就是 `zod/v4` 的 `z.object`
 * ⇒ ⇒ 官方生成器看到的 schema 形状才与桌面端**同款**。
 */
async function loadZod(base) {
  for (const sub of ['zod/v4', 'zod']) {
    for (const entry of ['index.js', 'index.mjs']) {
      const p = join(base, sub, entry);
      if (!existsSync(p)) continue;
      try {
        const mod = await import(pathToFileURL(p).href);
        if (mod && mod.z) return { z: mod.z, from: sub + '/' + entry };
      } catch (_) {
        /* 换下一个 */
      }
    }
  }
  return null;
}

/** 目录里的一个字段 ⇒ zod 的 schema（与移动端 `S.string()`／`S.oneOf()` 同形）。 */
function propSchema(prop, vocab, z) {
  let schema;
  if (prop.enum) {
    const values = vocab[prop.enum];
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error('词表读不到：' + prop.enum);
    }
    schema = z.enum(values);
  } else {
    schema = z.string();
  }
  // ⚠️ **可选字段要 `.optional()`** —— 桌面端那份官方库**逐字同款**
  // （`z.string().optional()`）⇒ ⇒ 不加这一句 ⇒ ⇒ 官方提示词里那半个
  // `?` 就没有 ⇒ ⇒ 那会造出一个**假的漂移**（官方看起来与移动端不一致，
  // 其实是我们这边把库建错了）⇒ ⇒ ⇒ 这一格是**尺子自己的错**，不是漂移。
  return prop.required === false ? schema.optional() : schema;
}

async function main() {
  const [catalogPath, rulesPath, outPath] = process.argv.slice(2);
  if (!catalogPath || !rulesPath || !outPath) {
    console.error('用法：node scripts/openui-parity/official-prompt-dump.mjs <catalog.json> <rules.json> <out.json>');
    process.exit(2);
  }
  const base = findOfficialLangCore(REPO_ROOT);
  if (!base) {
    console.error('判不了：找不到官方 @openuidev/lang-core（npm 装在 shadow-desktop 的依赖里）');
    process.exit(2);
  }
  const zod = await loadZod(base);
  if (!zod) {
    console.error('判不了：找不到 zod（官方 defineComponent 要它的 props schema）');
    process.exit(2);
  }
  const langCore = await import(
    pathToFileURL(join(base, '@openuidev', 'lang-core', 'dist', 'index.mjs')).href
  );
  const { defineComponent, createLibrary } = langCore;
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  const rules = JSON.parse(readFileSync(rulesPath, 'utf8'));
  const additionalRules = rules.rootRules ?? [];
  const components = catalog.components.map((c) =>
    defineComponent({
      name: c.name,
      props: zod.z.object(
        Object.fromEntries(
          c.props.map((p) => [p.name, propSchema(p, catalog.vocab, zod.z)]),
        ),
      ),
      description: c.description,
    })
  );
  const lib = createLibrary({ root: catalog.root, components });
  const promptOf =
    typeof lib.prompt === 'function' ? lib.prompt.bind(lib) : lib.systemPrompt.bind(lib);
  const out = {
    systemPrompt: promptOf({ additionalRules }),
    systemPromptWithPreamble: promptOf({ preamble: PREAMBLE, additionalRules }),
    zodFrom: zod.from,
  };
  writeFileSync(outPath, JSON.stringify(out, null, 2));
}

// ⚠️ **只有被直接执行时才跑** —— 这个文件同时被闸 import ⇒ ⇒ import 时不许跑 main。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // ⚠️ **崩了＝判不了（退出码 2）**，不是「红」⇒ ⇒ 官方那一侧跑不动
  // （比如 zod 版本不对 ⇒ ⇒ `defineComponent` 读不到 `.def`）⇒ ⇒ 那一格
  // **没量** ⇒ ⇒ 不该伪装成「两边不一致」。
  main().catch((err) => {
    console.error('判不了：官方那一侧跑不动 ⇒ ' + (err && err.message ? err.message : err));
    process.exit(2);
  });
}