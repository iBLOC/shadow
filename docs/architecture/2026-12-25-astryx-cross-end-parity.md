# astryx 跨端基准片与令牌真源（片 0）

> 信封：epoch=2026-12-25 | authority=measured | scope=project | 事件＝shadow 移动端组件库（迁移）· 片 0
> 判据换法：**从「组件来源」换成「两端渲染出来的结果一致」**。

## 0. 结论

**跨端视觉一致这件事，第一次有了可复跑的读数。**

- 两端各渲出**同一张**基准设计稿（400×400 色卡，明暗各一张）⇒ ⇒ **逐格 ΔRGB = 0/255**（32 格＝16 角色 × 明暗两档，超容差格数 **0**）。
- 跨端令牌的**唯一真源落点定死**：`design-tokens.json`（仓根，既有契约）→ `astryx-tokens.json`（**跨端语义层的角色表**，本片新增）→ 两端各自的投影 → **两端实测值**。
- 防漂移闸落地：`scripts/check-astryx-token-parity.mjs`，**8 条判据、逐条退出码**，自检 **8/8** 条判据都能被打红。
- 跨端角色表覆盖清单交回：19 个角色（16 个颜色 + 3 个阴影）＋ **8 条 no-equivalent**，每条都写了**保留理由**。

⚠️ **这一片顺手治好了三个真差距**（都是实测坐实的，不是推演）：
① 桌面端 astryx 组件**一直没拿到用户的主题色**（主题层自己声明的槽盖住了运行时值）；
② 桌面端 astryx 的**基线角色集大半没注入**（吃上游 neutral 的值 ⇒ ⇒ 与本仓 shad 层是两套颜色）；
③ 移动端 astryx 的**组件表面／浮层底色／阴影三槽**与桌面端不是同一值。

---

## 1. 这一片要解决什么

用户 2026-12-23 11:4x 逐字拍板：「**移动端与桌面端风格同步是核心需求**」⇒ ⇒ 判据不能是「两端都用 astryx 组件库」（组件**来源**），必须是「**两端渲染同一张图看起来一致**」（渲染**结果**）。

而这件事**不能靠比源码**：

| 端 | astryx 底座 | 版本 | 血统 |
|---|---|---|---|
| 桌面端 | `@astryxdesign/core` ＋ `@astryxdesign/theme-neutral` | **0.7.17** | 上游 0.7.17 |
| 移动端 | 社区移植 `astryx_ui`（仓内 vendored） | **0.0.8-dev** | **对齐上游 0.3.0**（`NOTICE` 逐字「Version tracked: 0.3.0」） |

⇒ ⇒ 两端底座**不是同一个**，槽位集合、默认值、连色相族都不一样 ⇒ ⇒ 只能靠**读数**判。

⚠️ **上一轮（seq 185）那把刀留下的产物：零。** 仓内与 `.local` 里没有基准片、没有闸、没有角色表 ⇒ ⇒ 本片从零建，不是「接着收尾」。

---

## 2. 令牌真源：落在哪、两端各自怎么投影

### 2.1 四层（每一层职责不同，别混）

| 层 | 文件 | 是什么 |
|---|---|---|
| ① **数值真相源** | `design-tokens.json`（仓根，既有） | 设计数值的唯一出处（仓内既有契约） |
| ② **跨端语义层** | `astryx-tokens.json`（**本片新增**） | **角色 → 两端各自的槽名 + 取值来源 + 两档值**（冻结在 0.3.0 血统） |
| ③ **解析结果** | `astryx-slots.resolved.json`（生成物） | 角色 → 明暗两值的**名义投影** ＋ 基准片布局（`scripts/gen_astryx_tokens.mjs` 产出） |
| ④ **两端实测** | `astryx-parity/desktop-resolved.json` / `mobile-resolved.json` | 两端**自己解析出来的值**（浏览器 CSS 引擎 ／ 移植引擎） |

⇒ ⇒ **改一个令牌，两端一起动**：
`design-tokens.json` → `gen_tokens.mjs`（两端生成物）＋ `gen_astryx_tokens.mjs`（解析结果）→ 两端投影 → **两端实测值变** ⇒ ⇒ 闸立刻红。

### 2.2 两端各自怎么投影

**桌面端**（三层叠加，缺一不可）：

| 层 | 位置 | 干什么 |
|---|---|---|
| ① 上游包 | `node_modules/@astryxdesign/theme-neutral/dist/theme.css` | 没被覆盖的槽的取值 |
| ② 仓内覆盖层 | `shadow-desktop/src/styles/astryxTheme.ts` | **基线角色集逐槽显式注入**（本片新增 11 槽 ＋ accent 三槽改指运行时） |
| ③ 运行时层 | `shadow-desktop/src/stores/themeStore.ts` 的 `applyAppearance()` | 主题色三槽（随用户主题色 seed 变） |

**移动端**（两层叠加）：

| 层 | 位置 | 干什么 |
|---|---|---|
| ① 移植端基线 | `shadow-mobile/third_party/astryx_ui/lib/src/theme/tokens/token_defaults.dart` | 上游 0.3.0 的逐槽默认值（184 槽，**原样转写**） |
| ② 仓内覆盖层 | `shadow-mobile/lib/theme/astryx_scheme.dart` | **基线角色集逐槽显式注入**（本片新增/改正 6 槽 ＋ 阴影三槽） |

### 2.3 ⚠️ 投影层的一条硬规矩（这一片实测出来的）

**astyx 主题层会「在自己的 wrapper 上再声明一遍」这些槽** ⇒ ⇒ 它声明的值会**盖住**写在 `<html>` 上的运行时值 ⇒ ⇒ 运行时那一层（用户主题色）**对 astryx 组件是不可见的**。

⇒ ⇒ 桌面端修法：主题层**不自己给值，只指**运行时那一格：

```ts
'--color-accent': 'var(--shadow-accent-tone)',
```

⚠️ 变量名**必须带 `shadow-` 前缀**（不能是 `--color-*`）⇒ ⇒ 主题层不会重声明它 ⇒ ⇒ 继承链能通到 `<html>` 上的内联值 ⇒ ⇒ 谁声明谁赢都指向同一处。

---

## 3. 跨端角色表（冻结在 0.3.0 血统）

19 个角色＝16 个颜色角色（进基准片）＋ 3 个阴影角色（按值比，不进色卡）。

| 角色 | 族 | 取值来源 | 桌面端槽 | 移动端槽 | 亮 | 暗 |
|---|---|---|---|---|---|---|
| surface.base | surface | design-tokens `color.surface.{light,dark}.base` | `--color-background-body` | 同 | `#FFFFFF` | `#0A0A0B` |
| surface.component | surface | 同上 | `--color-background-surface` | 同 | `#FFFFFF` | `#0A0A0B` |
| surface.raised | surface | `color.surface.*.raised` | `--color-background-card` | 同 | `#FAFAFA` | `#111113` |
| surface.overlay | surface | `color.surface.*.overlay` | `--color-background-muted` | 同 | `#F4F4F5` | `#18181B` |
| surface.popover | surface | 亮 base／暗 raised（shad 既有约定） | `--color-background-popover` | 同 | `#FFFFFF` | `#111113` |
| accent | accent | **运行时派生** `deriveAccentTones` | `--color-accent` | 同 | `#0D0D0F` | `#F7F7F8` |
| on-accent | accent | 运行时派生（同上，前景档） | `--color-on-accent` | 同 | `#FFFFFF` | `#09090B` |
| accent.muted | accent | `color.accent.soft`（seed @ 12%） | `--color-accent-muted` | 同 | `#71717A1F` | `#71717A1F` |
| text.primary | text | `color.text.*.primary` | `--color-text-primary` | 同 | `#09090B` | `#FAFAFA` |
| text.secondary | text | `color.text.*.secondary` | `--color-text-secondary` | 同 | `#52525B` | `#A1A1AA` |
| text.disabled | text | `color.text.*.muted` | `--color-text-disabled` | 同 | `#A1A1AA` | `#71717A` |
| border.default | border | `color.border.*.default` | `--color-border` | 同 | `#E4E4E7` | `#FFFFFF1F` |
| border.emphasized | border | `color.border.*.strong` | `--color-border-emphasized` | 同 | `#D4D4D8` | `#FFFFFF2E` |
| status.success | status | `color.status.success` | `--color-success` | 同 | `#34D399` | 同 |
| status.warning | status | `color.status.warning` | `--color-warning` | 同 | `#FBBF24` | 同 |
| status.error | status | `color.status.error` | `--color-error` | 同 | `#F87171` | 同 |
| shadow.low | shadow | `shadow.*.sm` | `--shadow-low` | 同 | `0 1px 2px 0 rgba(0,0,0,0.05)` | `…0.28` |
| shadow.med | shadow | `shadow.*.md` | `--shadow-med` | 同 | 两层 | 两层 |
| shadow.high | shadow | `shadow.*.lg` | `--shadow-high` | 同 | 两层 | 两层 |

⚠️ **「槽名不必同名，同一角色取同一值即可」**（2026-12-23 12:2x 拍板的口径）⇒ ⇒ 本表里两端槽名**逐字相同**纯属 astryx 词汇表本来一致，**不是**本片的要求；真正被闸钉住的是「**同一角色取同一值**」。

⚠️ **accent 两格取的是「派生结果」不是 design-tokens.json 里那对名义色调** —— 那对名义值与 `deriveAccentTones` 算法本来就有几档的差（`#09090B` vs 派生出的 `#0D0D0F`）⇒ ⇒ 解析值取派生结果，才是两端真正渲染的值。

---

## 4. 覆盖清单与 no-equivalent

### 4.1 覆盖

**冻结后的 0.3.0 角色表 → 跨端基准集：19/19 有归属**（16 个颜色角色进基准片 ＋ 3 个阴影角色按值比）⇒ ⇒ 闸 R6 逐条点名，不许「缺失＝一致」。

### 4.2 no-equivalent（8 条，逐条带保留理由）

| # | 角色／槽 | 哪端没有 | 原因 | 保留理由 |
|---|---|---|---|---|
| 1 | **status.info**（`--color-info`） | **移动端** | 移植的 0.3.0 血统**整族没有 info 语义**（只有 red/orange/yellow/green/teal/cyan/blue/purple/pink/gray 十个色相族）⇒ ⇒ 移植侧根本没有这个槽 | 留在桌面端 0.7.17 官方包；**不进跨端角色表**（不进色卡，不许拿「缺失」蒙混过关） |
| 2 | status.on-*-muted（4 槽） | 移动端 | 0.7.17 新增的「状态色前景」变体 | 同上 |
| 3 | status.text-*（success/warning/error） | 移动端 | 0.7.17 新增的「状态色文本」槽；0.3.0 用 `--color-text-accent` ＋ 各色相族代替 | 同上 |
| 4 | border.status-*（4 槽） | 移动端 | 0.7.17 新增的「状态色边框」槽 | 同上 |
| 5 | icon.status-*（4 槽） | 移动端 | 0.7.17 新增的「状态色图标」槽 | 同上 |
| 6 | syntax.*（18 槽） | 移动端 | 代码高亮族：0.7.17 有整套，0.3.0 没有（移植端没有代码高亮组件） | 同上 |
| 7 | **surface.inverted**（`--color-background-inverted`／`--color-background-error-inverted`） | **桌面端** | **反向的一格**：0.3.0 血统有「反色背景」两槽，0.7.17 删了 | 留在移动端移植；不进跨端角色表 |
| 8 | **surface.track**（`--color-track`） | **桌面端** | 0.3.0 血统的滑轨色槽，0.7.17 删了 | 同上 |

⚠️ **「桌面端 0.7.17 多出的 token 不进跨端角色表，但桌面组件层继续用 0.7.17 官方包」**（2026-12-23 12:2x 拍板）⇒ ⇒ 上表第 1–6 条就是这个口径的落地。

⚠️ **清单口径限制（必须说清）**：桌面端那份清单读的是 `theme.css` 的**字面声明**；上游的 spacing/scale 族由引擎**运行期展开**（`generateThemeRules`）⇒ ⇒ **非颜色族不能用静态清单判 no-equivalent** ⇒ ⇒ 本片的 no-equivalent 判定**只覆盖颜色族**（颜色族上 theme.css 是完整字面源）＋ 角色表点名的三格非颜色槽。

⚠️ **字体／度量一族明确未对齐**（不是 no-equivalent，是**未对齐**）：移植引擎**认** `--font-family-*`／`--spacing-*`／`--duration-*`，但两端取值不同（例：`--radius-none` 桌面 `0px` ／ 移植 `0.25rem`）⇒ ⇒ **显式登记为未对齐项**，不许凭闸绿宣布一致 ⇒ ⇒ 那一族属**另起一刀**（要连组件私有槽一起比，量级远超片 0）。

---

## 5. 基准片：同图、采样口径、ΔRGB 实测

### 5.1 产物

| 文件 | 是什么 |
|---|---|
| `astryx-parity/desktop-light.png` / `desktop-dark.png` | 桌面端渲染面渲的基准片（400×400） |
| `astryx-parity/mobile-light.png` / `mobile-dark.png` | 移动端渲染面渲的基准片（400×400） |
| `astryx-parity/desktop-resolved.json` / `mobile-resolved.json` | 两端**实测值**（名义值，带 alpha，未合成） |
| `astryx-parity/delta-rgb.json` / `delta-rgb.md` | ΔRGB 比对报告 |
| `astryx-parity/token-inventory.json` | 两端令牌清单（一次性盘点器产出） |

### 5.2 同图的三个「同」

- **同图**：同一份布局（`astryx-slots.resolved.json` 的 `sheet`）—— 4×4 格、每格 100×100、底色固定 `#808080`、**格内不写字**。
- **同尺寸**：两端都是 400×400，`deviceScaleFactor = 1` ／ Flutter `pixelRatio: 1`。
- **同背景**：底色 `#808080` 是**写在角色表里的固定值**，两端逐字相同 ⇒ ⇒ 半透明角色（accent.muted／border.default 暗档）在两端的合成结果可直接比。

⚠️ **为什么不写字**：flutter_test 的默认测试字体与桌面端字形不同 ⇒ ⇒ 字那一格**不能**靠它判 ⇒ ⇒ 基准片只放纯色 ⇒ ⇒ 字体/度量那一族另走别的刀。

⚠️ **为什么底色用灰不用 surface.base**：底色若随角色变，两端 surface.base 一旦不等 ⇒ ⇒ 所有半透明格子的差都被**污染** ⇒ ⇒ 用一个与任何角色都不撞的固定灰 ⇒ ⇒ 每一格的差只归它自己。

### 5.3 采样口径（唯一一套，写死在 `scripts/lib/astryx-parity-sheet.mjs`）

- 每格取**中心 50×50**（内缩 25px）⇒ ⇒ 天然避开抗锯齿边缘 ⇒ ⇒ 比的是纯色区的颜色。
- 统计量三个一起报：**均值逐通道差**（主判据）／区域内**最大像素差**／**超容差像素数**（容差 2/255）。
- ΔRGB ＝ 逐通道差的最大值。

### 5.4 实测值

**最大 ΔRGB = 0/255；超容差格数 = 0**（32 格＝16 角色 × 明暗两档；区域内最大像素差亦为 0）。

| 角色 | 亮（两端同） | 暗（两端同） |
|---|---|---|
| surface.base | rgb(255,255,255) | rgb(10,10,11) |
| surface.component | rgb(255,255,255) | rgb(10,10,11) |
| surface.raised | rgb(250,250,250) | rgb(17,17,19) |
| surface.overlay | rgb(244,244,245) | rgb(24,24,27) |
| surface.popover | rgb(255,255,255) | rgb(17,17,19) |
| accent | rgb(13,13,15) | rgb(247,247,248) |
| on-accent | rgb(255,255,255) | rgb(9,9,11) |
| accent.muted | rgb(126,126,127)（合成后） | rgb(126,126,127) |
| text.primary | rgb(9,9,11) | rgb(250,250,250) |
| text.secondary | rgb(82,82,91) | rgb(161,161,170) |
| text.disabled | rgb(161,161,170) | rgb(113,113,122) |
| border.default | rgb(228,228,231) | rgb(143,143,143)（合成后） |
| border.emphasized | rgb(212,212,216) | rgb(151,151,151)（合成后） |
| status.success | rgb(52,211,153) | rgb(52,211,153) |
| status.warning | rgb(251,191,36) | rgb(251,191,36) |
| status.error | rgb(248,113,113) | rgb(248,113,113) |

⚠️ **「基准片一致」≠「两端页面一致」** —— 基准片测的是**令牌层**（颜色/阴影取值与合成）⇒ ⇒ 组件私有槽（圆角、间距、描边宽度、字形）那一层**没测**（见 §4.2 的未对齐登记）。

---

## 6. 防漂移闸

`scripts/check-astryx-token-parity.mjs` —— **8 条判据、逐条退出码**：

| 判据 | 退出码 | 判什么 |
|---|---|---|
| R1 角色表结构完整 | 11 | 每个角色有 family/measure/来源/两端槽名；色卡格数与角色数对得上；每条 no-equivalent 有 reason ＋ retention ＋ covers |
| R2 真源同步（新鲜度） | 12 | 重新解析一遍，结果与落盘的 `astryx-slots.resolved.json` **逐字一致** |
| R3 注入集合完备 | 13 | 每个基线角色在**两端**都有显式投影（不许退回吃上游/0.3.0 默认） |
| R4 基线钉子 | 14 | 移动端移植的 pubspec 版本 ＋ NOTICE 血统 ＋ 桌面包版本 ＋ 「桌面包 ≥ 基线」 |
| R5 两端名义值彼此等值 | 15 | 逐角色逐档比两端**实测名义值**（颜色比 ΔRGB；阴影比归一化后的层） |
| R6 两端渲染像素等值 | 16 | 逐格读**两张 PNG 的像素**比 ΔRGB（容差 2/255） |
| R7 no-equivalent 显式且完备 | 17 | 两端独占的**颜色**槽每一个都得在 no-equivalent 里登记（不许静默缺失） |
| R8 两端实测 == 角色表解析值 | 18 | 两端实测值逐格等于「真源投影出来的那个值」 |

**退出码口径**：`0` 全绿 ｜ `1x` 第一条失败的判据自己的退出码 ｜ `2` **判不了**（缺输入）—— 不判红，但也不算绿。

**自检**（`--self-test`）：基线必须先全绿，再逐条做变异 ⇒ ⇒ **8/8 条判据都能被打红**（含「改真源不重跑生成器」「移植版本漂了」「基准片换成暗档那张」这类真变异）。

**接线**：`.github/workflows/astryx-token-parity.yml`（独立文件，不碰共享的 `ci.yml`）⇒ 走 `scripts/run-gate-once.mjs --strict` ＋ 自检 ＋ 带分母的汇总。

---

## 7. 这一刀的产品面改动（都已提交）

| 文件 | 改了什么 |
|---|---|
| `astryx-tokens.json`（新） | 跨端角色表（19 角色 ＋ 8 条 no-equivalent ＋ 基准片规格） |
| `astryx-slots.resolved.json`（新，生成物） | 角色 → 两档名义值 ＋ 基准片布局 |
| `scripts/gen_astryx_tokens.mjs`（新） | 角色表 → 解析结果（`--check` 判新鲜度） |
| `scripts/lib/astryx-tokens.mjs`（新） | 颜色/阴影归一化、角色解析、版本比较 |
| `scripts/lib/png.mjs` / `scripts/lib/astryx-parity-sheet.mjs`（新） | 最小 PNG 解码 ＋ 采样口径 |
| `scripts/astryx-parity/inventory.mjs`（新） | 两端令牌清单盘点（一次性，不进 CI） |
| `scripts/astryx-parity/render-desktop.mjs`（新） | 桌面端渲染器（vite ＋ Chromium） |
| `scripts/astryx-parity/compare.mjs`（新） | ΔRGB 比对器 |
| `scripts/check-astryx-token-parity.mjs`（新） | 防漂移闸（8 条 ＋ 自检） |
| `shadow-desktop/astryx-parity/*`（新） | 基准片页面（独立 vite 配置，不进应用主构建） |
| `shadow-mobile/test/astryx_parity_sheet_test.dart`（新） | 移动端渲染器（走真桥 `ShadowAstryxScope`） |
| `scripts/lib/tokens.mjs` ＋ `tokens.css` ＋ `app_tokens.g.dart` | 补两个投影槽（`--text-disabled`／`--border-strong`）＋ 阴影 elevation 串进 Dart |
| `shadow-desktop/src/styles/astryxTheme.ts` | 基线角色集**逐槽显式注入**（11 槽）＋ accent 三槽改指运行时 |
| `shadow-desktop/src/stores/themeStore.ts` | 运行时多写三格（`--shadow-accent-tone/-fg/soft`）＋ accent-muted 公式改成 seed @ 12% |
| `shadow-mobile/lib/theme/astryx_scheme.dart` | 组件表面/浮层底色改正 ＋ 补 text-disabled／border-emphasized／阴影三槽 |

⚠️ **产品可见行为变了**（不是纯读数那一刀）：桌面端 astryx 控件的颜色**从上游中性色换成本仓设计数值**（暗底下的 surface 由 `#1b1b1b` → `#0A0A0B` 一类）⇒ ⇒ 这是「风格同步」的本体，**不是**静默改动 ⇒ ⇒ 每一格的两端值都在 §5.4 里列着。

---

## 8. 未测到（不许当绿）

| 项 | 状态 | 缺什么 |
|---|---|---|
| **装机级**（真机上的移动端） | **未测到** | 要用新尖端出 APK ＋ 装机 ⇒ ⇒ 真机上 astryx 控件是不是真的与桌面端一个颜色，**没验**（本片所有读数都是**引擎级／渲染级**，不是装机级） |
| **桌面端整包**（Tauri 打包后的 WebView） | **未测到** | 本刀的桌面读数取自 **Chromium 里的独立构建页** ⇒ ⇒ 打包进 Tauri 后的 WebView2 渲染**没验** |
| **字体／度量族** | **未测到**（且**已知不等**） | 两端的 `--font-family-*`／`--spacing-*`／`--radius-*`／`--duration-*` 取值不同（见 §4.2）⇒ ⇒ 属**另起一刀** |
| **组件私有槽**（圆角/描边/字形/间距） | **未测到** | 上游 `astyx.css` 消费 587 个唯一 token，绝大多数是组件私有槽 ⇒ ⇒ 本片只比了颜色与阴影三档 ⇒ ⇒ 「同一个控件看起来一样」这一格**没测** |
| **CI 级** | **未测到** | 本片未推远端 ⇒ ⇒ 远端 Actions 读数等它跑完 |
| **真机 Flutter 渲染**（Impeller/Skia 差异） | **未测到** | 本片的移动端读数取自 `flutter test`（headless，Skia 软件渲染）⇒ ⇒ 真机 GPU 路径**没验** |

---

## 9. 怎么复跑

```bash
# ① 真源 → 解析结果
node scripts/gen_astryx_tokens.mjs

# ② 两端各渲一张基准片（桌面端要 node_modules；移动端要 flutter）
node scripts/astryx-parity/render-desktop.mjs
cd shadow-mobile && flutter test --dart-define=ASTRYX_PARITY=true test/astryx_parity_sheet_test.dart && cd ..

# ③ ΔRGB 比对 ＋ 防漂移闸 ＋ 自检
node scripts/astryx-parity/compare.mjs
node scripts/check-astryx-token-parity.mjs
node scripts/check-astryx-token-parity.mjs --self-test
```

⚠️ **基准片是「人工可触发的证据产物」，不是 CI 阻断项**（每批迁移跑一次、留档）⇒ ⇒ CI 上跑的只是那道**闸**（读已提交的读数）⇒ ⇒ CI 上不需要 Flutter／Chromium。
