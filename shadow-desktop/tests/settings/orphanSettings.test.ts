import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

/**
 * ⚠️ **「配了不生效」那一族的尺子**（2026-11-23）
 *
 * ## 这一族是什么
 *
 * 界面上有一格，**用户能配、能存、还画得出来** ⇒ ⇒ 但**没有任何代码路径消费
 * 那个值** ⇒ ⇒ 配了它**什么都不会发生** ⇒ ⇒ 界面上**一声不吭**
 * ⇒ ⇒ **失败长得像成功**。
 *
 * 本刀逮到的那两格：桌面端设置页的「唤醒词」（`shadow_wake_words`）与
 * 「Agent 名称」（`shadow_agent_name`）⇒ ⇒ 它们的**唯一消费者**是
 * `src/lib/wakeWordDetector.ts` ⇒ ⇒ 那个文件随 WebRTC 死腿一起回收了
 * ⇒ ⇒ 两格从此**配了不生效**⇒ ⇒ 用户逐字：「唤醒这个功能后续再尝试添加和优化，
 * 暂时先只做 vad」⇒ ⇒ 两格**一起**推后、**一起**收掉。
 *
 * ## 口径：为什么限定在 **`pages/`** 下
 *
 * ⚠️ **全 src 扫**会撞上**假阳性**：像 `shadow_id`（设备证书）那种**store 内部**
 * 的键，本来就是**自己写自己读**（同一个 store 里）⇒ ⇒ 那是**健康**的
 * ⇒ ⇒ 若把它算成孤儿，这条判据会恒红 ⇒ ⇒ **信号被稀释** ⇒ ⇒ 尺子就钝了。
 *
 * ⇒ ⇒ 所以口径是：**「界面能改的持久化项」＝ 写在 `pages/` 下的写入点**。
 * ⇒ ⇒ 这类键**天然**是「写在一个页面、读在另一个地方」的形状（页面自己读自己写
 * 只能用来显示当前值 ⇒ ⇒ 那是**孤儿**的形状）。
 * ⇒ ⇒ 而 `stores/` 下的键是**状态**（自己写自己读**是**对的）⇒ ⇒ 不在口径内。
 *
 * ## 这条尺子防的是**复发**
 *
 * ⇒ ⇒ 以后任何在页面里新增的设置项，它**自动**要有一条跨文件消费路径；
 * 没有 ⇒ ⇒ 判据红 ⇒ ⇒ 「配了不生效」那一族**进不来**。
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC_ROOT = join(REPO_ROOT, 'src');

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'build', 'coverage']);

/** 扫 src 下所有 ts/tsx（跳过测试目录）⇒ ⇒ 相对路径 → 文件内容。 */
function readSrcFiles(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || e.name === '__tests__') continue;
        walk(p);
      } else if (/\.(ts|tsx)$/.test(e.name)) {
        out.set(relative(SRC_ROOT, p).split(/[\\/]/).join('/'), readFileSync(p, 'utf8'));
      }
    }
  };
  walk(SRC_ROOT);
  return out;
}

/** 键 → 写它的文件集合 / 读它的文件集合。 */
function collectKeys(files: Map<string, string>) {
  const writes = new Map<string, Set<string>>();
  const reads = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, f: string) => {
    if (!m.has(k)) m.set(k, new Set());
    m.get(k)!.add(f);
  };
  for (const [rel, text] of files) {
    for (const m of text.matchAll(/localStorage\.setItem\(\s*['"`]([^'"`]+)['"`]/g)) {
      add(writes, m[1], rel);
    }
    for (const m of text.matchAll(/localStorage\.getItem\(\s*['"`]([^'"`]+)['"`]/g)) {
      add(reads, m[1], rel);
    }
  }
  return { writes, reads };
}

/**
 * 找「**自己写自己读**、**别处没人消费**」的键 —— **纯函数**。
 *
 * ⚠️ 负控用内联夹具喂它 ⇒ ⇒ 证明它**有牙**（否则这条判据就是恒绿的假尺）。
 */
function findSelfContainedKeys(files: Map<string, string>): string[] {
  const { writes, reads } = collectKeys(files);
  const out: string[] = [];
  for (const [key, wf] of writes) {
    const rf = reads.get(key) ?? new Set<string>();
    const outside = [...rf].filter((f) => !wf.has(f));
    if (outside.length === 0) out.push(key);
  }
  return out;
}

describe('「界面能改的持久化项」不许配了不生效', () => {
  const files = readSrcFiles();
  const { writes, reads } = collectKeys(files);

  it('❶ 页面里写入的每个持久化键，都必须在**别的文件**里有消费方', () => {
    const pageWrites = new Map<string, string[]>();
    for (const [rel, text] of files) {
      if (!rel.startsWith('pages/')) continue;
      for (const m of text.matchAll(/localStorage\.setItem\(\s*['"`]([^'"`]+)['"`]/g)) {
        if (!pageWrites.has(m[1])) pageWrites.set(m[1], []);
        pageWrites.get(m[1])!.push(rel);
      }
    }
    // ⚠️ 守卫：口径不能**空跑**（今天页面确实还在持久化东西 ⇒ ⇒ 尺子有对象）。
    expect(pageWrites.size).toBeGreaterThan(0);

    const orphans: string[] = [];
    for (const [key, writers] of pageWrites) {
      const readers = reads.get(key) ?? new Set<string>();
      const external = [...readers].filter((f) => !writers.includes(f));
      if (external.length === 0) orphans.push(key);
    }
    expect(
      orphans,
      '页面里写入的这些键**没有任何其它文件在消费** ⇒ ⇒ 配了不生效' +
        '（失败长得像成功）⇒ ⇒ 要么给它一条消费路径，要么整格收掉。',
    ).toEqual([]);
  });

  it('❷ 负控：自读自写的键**必须**被尺子逮到（证明这把尺有牙）', () => {
    const fixture = new Map<string, string>([
      ['pages/FakeSettings.tsx', "localStorage.setItem('fake_key', 'x');\nlocalStorage.getItem('fake_key');"],
    ]);
    expect(findSelfContainedKeys(fixture)).toContain('fake_key');
  });

  it('❸ 本刀那两格**收干净了**：唤醒词与 Agent 名称的键在 src 里零出现', () => {
    for (const key of ['shadow_wake_words', 'shadow_agent_name']) {
      const hits = [...files.entries()].filter(([, t]) => t.includes(key));
      expect(hits.map(([rel]) => rel), `${key} 还在 src 里`).toEqual([]);
    }
  });

  it('❹ 词表里也不许再有那两格的键（删干净，包括词表那一半）', () => {
    for (const f of ['zh-CN.json', 'en-US.json']) {
      const raw = readFileSync(join(REPO_ROOT, 'src/i18n', f), 'utf8');
      const settings = JSON.parse(raw).settings ?? {};
      for (const key of [
        'wakeWords',
        'wakeWordsDesc',
        'wakeWordsHint',
        'wakeWordsCount',
        'wakeWordsPlaceholder',
        'agentName',
        'agentNameDesc',
        'agentNameLabel',
        'agentNamePlaceholder',
        'agentNameHint',
      ]) {
        expect(Object.prototype.hasOwnProperty.call(settings, key), `${f} 的 settings.${key} 还在`).toBe(false);
      }
    }
  });
});
