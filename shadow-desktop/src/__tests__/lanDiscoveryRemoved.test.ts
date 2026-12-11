/**
 * 「局域网发现整条删除」的**负向锚点**（2026-12-04）。
 *
 * ## 它钉什么
 *
 * 用户逐字：「局域网发现是十分不安全的删除这个功能」⇒ ⇒ 这一整族（前端开关卡
 * ＋ 落盘开关 ＋ 脑面宽绑 ＋ mDNS 自报 ＋ 两端词表）**都不许再存在**。
 *
 * ⚠️ **为什么用「读源码」而不是「渲染」**：这一族的失败形态是
 * 「**多了一格**」—— 卡片又长出来了、命令又注册了 ⇒ ⇒ 渲染测不出来（渲染只
 * 证明「现在没长」），**只有形状钉得住**。
 *
 * ⚠️ **共鸣那条 browse 必须活着** ⇒ ⇒ 负控里也钉它（别把共鸣一起删了）。
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * 仓根 —— 从 **cwd 往上找**（vitest 的 `import.meta.url` 在这个环境里
 * **不是** file: URL ⇒ ⇒ 不能拿它换算路径）。
 */
function findRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'src', 'pages', 'SettingsPage.tsx'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

const ROOT = findRoot();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

/**
 * **只留代码**（剥掉注释）—— 注释里写着那个名字是**说明**（这一族被删了），
 * 不是「它还在」⇒ ⇒ 判据只认代码。
 */
function codeOf(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((line) => {
      const i = line.indexOf('//');
      return i >= 0 ? line.slice(0, i) : line;
    })
    .join('\n');
}

describe('局域网发现 —— 整条删除（负向锚点）', () => {
  it('前端那三份（配置库 / 开关卡 / 它的判据）都不在盘上了', () => {
    expect(existsSync(join(ROOT, 'src/lib/lanDiscoveryConfig.ts'))).toBe(false);
    expect(existsSync(join(ROOT, 'src/components/settings/LanDiscoveryCard.tsx'))).toBe(false);
    expect(
      existsSync(join(ROOT, 'src/components/settings/__tests__/LanDiscoveryCard.test.tsx')),
    ).toBe(false);
  });

  it('Rust 那一份（落盘开关）也不在盘上了', () => {
    expect(existsSync(join(ROOT, 'src-tauri/src/lan_discovery_config.rs'))).toBe(false);
  });

  it('Tauri 命令不再注册', () => {
    expect(codeOf(read('src-tauri/src/lib.rs'))).not.toContain('lan_discovery_config');
  });

  it('脑面只绑回环：没有通配地址、没有自报、没有读那个开关', () => {
    const http = codeOf(read('src-tauri/src/telencephalon_http.rs'));
    expect(http).not.toContain('Ipv4Addr::UNSPECIFIED');
    expect(http).not.toContain('advertise_brain');
    expect(http).not.toContain('lan_discovery_config');
    // ⚠️ **默认地址是回环 + 端口 0**（暴露面闸钉着的那一行）—— 删的是
    // 「宽绑这一档」，不是「回环」本身。
    // ⚠️ **端口 0** ＝ 由系统当场分配 ⇒ ⇒ 那个口上坐的**只可能是我们自己**
    // ⇒ ⇒ 不再与本机 60080 上那台**真的端脑面**正面撞车。
    expect(http).toContain('Ipv4Addr::LOCALHOST');
    expect(http).toMatch(/BIND_ADDR[^;]*LOCALHOST[^;]*,\s*0\s*\)/);
    // ⚠️ **不许**再出现任何写死的端口常量（60080 已被实测证明会撞车）。
    expect(http).not.toContain('60080');
  });

  it('mdns 只剩共鸣那一族：浏览路径活着，brain 自报没了', () => {
    const mdns = codeOf(read('src-tauri/src/mdns.rs'));
    // ⚠️ **共鸣那条 browse 必须活着**（负控）。
    expect(mdns).toContain('RESONANCE_SERVICE_TYPE');
    expect(mdns).toContain('browse_services');
    expect(mdns).toContain('discover_resonance');
    expect(mdns).not.toContain('advertise_brain');
    expect(mdns).not.toContain('BRAIN_SERVICE_TYPE');
    expect(mdns).not.toContain('_ibloc-brain._tcp');
  });

  it('设置页不再挂那张卡，两端词表里那一族键也没了', () => {
    expect(read('src/pages/SettingsPage.tsx')).not.toContain('LanDiscoveryCard');
    expect(read('src/i18n/zh-CN.json')).not.toContain('lanDiscovery');
    expect(read('src/i18n/en-US.json')).not.toContain('lanDiscovery');
  });
});
