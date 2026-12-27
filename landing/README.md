# 落地页发布方案

> **落位理由**：本仓此前**没有任何对外站点骨架**（无 landing/site 目录、无 Pages workflow、无 gh-pages 分支）
> ⇒ ⇒ 本文件是「站怎么发出去」的唯一说明。
> **纪律**：发布**必须**先过措辞闸（`scripts/check-landing-claims.mjs`）⇒ ⇒ 合并进 master **不会**自动上线；
> ⇒ ⇒ 上线是**一次手动、明确的动作**（见 §三）。

---

## 一、站点形态

| 项 | 值 |
|---|---|
| 目录 | `landing/`（页面源码 ＋ 构建脚本 ＋ 资产映射） |
| **公开读数页** | `landing/readings.html` ＋ `landing/readings-data.json`（**生成物**）⇒ ⇒ 与落地页**同一条发布链** ⇒ ⇒ 匿名可开、可分享 |
| 形态 | **零依赖静态站**（HTML ＋ CSS ＋ 原生 JS） |
| 外部依赖 | **无** —— 无 CDN、无第三方脚本、无外部字体 |
| 埋点 | **无** —— 不发任何网络请求（实测读数见 §五） |
| 品牌图 | 构建时从 `brand/` 复制并**逐个核对 sha256**（不落二进制副本进 git） |
| 发布方式 | GitHub Pages（**Actions 源**）⇒ ⇒ URL `https://ibloc.github.io/shadow/` |
| 发布 workflow | `.github/workflows/landing-pages.yml`（gate job **先 `node landing/build.mjs` 再 `--check`** —— `landing/dist/` 不进 git ⇒ ⇒ 不先构建就核对 ⇒ ⇒ 全新检出必判「产物缺失」） |
| 措辞闸 | `scripts/check-landing-claims.mjs`（**十二族**：禁语／状态标注／证据锚／零依赖／外链白名单／无自吹／**主线骨架**／**出处行必带提交号**／**主张↔出处行一一对应**／**主张登记（每枚 `data-claim` 都要在 P3 表里有同 id 条目，且那一行出处必须含它自己的 evidence 串）**／**三处同数（P3 表 ⇔ 页面标记 ⇔ 出处表行，三个集合必须完全相同）**） |

### 页面结构（首屏与主干，2026-12-11 改版）

| # | 节 | id | 讲什么 |
|---|---|---|---|
| 0 | 首屏 | `#top` | 主张 ＋ **四枚主题药丸**（本地优先／隐私与安全／记忆会学习／仿生大脑架构） |
| 1 | 本地优先 | `#local-first` | 哪些跑在你自己的设备上 ＋ **必须联网的两处** |
| 2 | 隐私与安全 | `#privacy-security` | 分桶／隔离／保留期／清空／门型／零信任 ＋ **已知缺口** |
| 3 | 记忆会学习 | `#memory-learns` | 巩固／反思／观察摘要／图谱／传授／工作流自学习 ＋ **还没接上的那一格** |
| 4 | 仿生大脑架构 | `#brain-architecture` | **纯 CSS 架构图** ＋ 叶区／能力词表／门型表 |
| 5 | 现在就能用的四件事 | `#capabilities` | 原四件能力（**口径未变**，改作上面四主题的支撑证据） |
| 6 | 一家人的五种用法 | `#stories` | 五条用户故事（沿用） |
| 7 | 会议接入与纪要 | `#meeting-access` | 两种模式（会议记录／参与会议）＋ 用户会先问的几个问题 —— **整节是「规划中」** |
| 8 | 下载 | `#download` | 安装包 ＋ 模型来源（沿用） |
| 9 | 路线图 | `#roadmap` | 八条**规划中**（含「音乐能力：还在选型与规范里」与「会议接入与纪要」） |
| 10 | 每条承诺的出处 | `#evidence` | **29 行**主张 → 仓库 · 提交 · 文件＋行号 |
| 11 | Agent 能力读数 | `#agent-readings` | **7 个维度**的实测读数 ＋ **未测到**那几格「缺什么数据」⇒ ⇒ 读数与仓内那张读数表**逐字同源** |
| 12 | **公开读数页**（另一个文件） | `readings.html` | **面向所有人的那一面**（不需要账号／不需要登录／链接可分享）：agent 七维 ＋ **说话人／多说话人评测**逐格 ＋ **模型 × 引擎 × 平台矩阵**（**platform 行标设备名**）＋ 权重分发口径 ⇒ ⇒ **逐字由 `scripts/gen-public-readings.mjs` 从仓内真源生成** ⇒ ⇒ 公开面不许另写一份数 |

> 「29」这个数指的是**主张 id**：P3 主张表 **29 条** ⇔ 页面上的 **29 个 `data-claim` id**（分布在 26 张卡片上、共 30 处标记；6 枚 id 在两处各挂一次 —— 它们既在主题节出现、又在「现在就能用的四件事」节作为支撑证据出现）⇔ 出处表 **29 行** ⇒ ⇒ ⇒ 三处同数由措辞闸 **P11 族机器判**，不是靠叙述。

> ⚠️ **「Agent 能力读数」那一节（`#agent-readings`）不在这 29 条里** —— 它记的是**读数**（跑出来的数 ＋ 没跑出来那几格缺什么），不是**对外承诺**。
> ⇒ ⇒ 它用**另一套标记**（`data-reading`），由**另一道闸**（`scripts/check-benchmark-landing-readings.mjs`）管：
> **落地页 ⇔ 仓内读数表 ⇔ 单一真源**三面逐字一致 ⇒ ⇒ 「读数与宣称不符」这一族机器判。
> ⇒ ⇒ 所以「29」这个数**不受它影响**（P9／P10／P11 只认 `data-claim`／`data-evidence`）。

> 逐条主张的取证过程见 `docs/superpowers/landing/2026-12-11-landing-theme-evidence.md`。

### 文件清单

```
landing/
  index.html            首版页面（中文为主，关键标题与导航配英文）
  readings.html        **公开读数页**（**生成物** —— scripts/gen-public-readings.mjs；勿手改）
  readings-data.json   **公开读数面的机器可读数据**（**生成物**，同一脚本；页面上一键可下）
  styles.css            样式（数值取自仓内 design-tokens.json）
  main.js               原生 JS（仅导航高亮 ＋ 锚点偏移；零网络请求）
  assets.manifest.json  资产映射（brand/ 资产 → 站点产物）
  build.mjs             构建脚本（--check 只校验）
  dist/                 构建产物（**不入 git**，被 .gitignore 挡住）
```

---

## 二、用户需要在 GitHub 侧做的动作（**这一步只有人能做**）

1. 打开仓库 **Settings → Pages**；
2. **Source** 选 **GitHub Actions**（不是 `gh-pages` 分支 ＋ `/ (root)`）；
3. 保存。

> ⚠️ **为什么是 Actions 源**：产物由 workflow 直接上传（`actions/upload-pages-artifact` → `actions/deploy-pages`）
> ⇒ ⇒ 站点内容**完全来自 `landing/` 的构建产物** ⇒ ⇒ 仓里**不需要** gh-pages 分支。
> ⇒ ⇒ 兄弟仓 neuron 用的是 gh-pages 分支那一路（它 2026-10 被 `actions/deploy-pages` 拒过）
> ⇒ ⇒ **本仓走 Actions 源**；若将来也遇到同样的拒绝，切换点见 §四。

---

## 三、首次发布步骤

```bash
# 0) 本地构建并自检（不发任何东西）
node landing/build.mjs            # 产出 landing/dist/
node landing/build.mjs --check    # 只校验：资产摘要 ＋ 产物一致性
node scripts/check-landing-claims.mjs --self-test   # 措辞闸自检（证明它会红）
node scripts/check-landing-claims.mjs              # 措辞闸真判

# 1) 本地预览
node landing/serve.cjs           # 起零依赖静态服务 → http://127.0.0.1:8791/

# 2) 合进 master（合并本身**不会**上线）
git checkout master && git merge feat/landing-page-20261211 && git push

# 3) 首次发布（手动、明确）
#    GitHub → Actions → “Landing Pages” → Run workflow → 勾上 deploy → Run
#    ⇒ ⇒ 站点出现在 https://ibloc.github.io/shadow/
```

---

## 四、以后每次发布怎么走

| 场景 | 怎么做 |
|---|---|
改了 `landing/` 里的东西 | 合进 master → Actions 里手动跑 **Landing Pages**（勾 deploy） |
只想验证不改线上 | 合进 master 即会自动跑一次 build（**不发布**）⇒ ⇒ 看那盏灯绿不绿 |
改了 `brand/` 里的图 | 同上（构建时会核对 sha256 ⇒ ⇒ 对不上会**当场红**，不会带着旧图上线） |

### 回滚方式

**最省事**：把 `landing/` 恢复到上一个 commit，再手动跑一次发布。

```bash
git log --oneline -- landing/          # 找到上一个好的落地页提交
git revert <那个 commit>               # 或 git checkout <commit> -- landing/
git push
# 然后 Actions 里手动跑一次 Landing Pages（勾 deploy）⇒ ⇒ 站点回到上一版
```

> ⚠️ 因为发布走 **Actions artifact**（不是 gh-pages 分支）⇒ ⇒ **站点内容不留在 git 历史里**
> ⇒ ⇒ 回滚＝**重新发布一次旧内容** ⇒ ⇒ 上面这串命令就是全部。
> ⇒ ⇒ 想让回滚更快，可以在改落地页时**单独开一个 commit**（不要和别的改动混在一起）
> ⇒ ⇒ 那样 `git revert` 的粒度正好是「只回滚落地页」。

### 若 `actions/deploy-pages` 被拒（备用路径）

改用 **gh-pages 分支源**：

1. Settings → Pages → Source 改成 **Deploy from a branch** → 分支 `gh-pages` → 目录 `/(root)`；
2. 在 workflow 的 `deploy` job 里，把 `actions/deploy-pages` 换成往 `gh-pages` 分支推产物的步骤。

> ⇒ ⇒ 仓里**现在**没有 gh-pages 分支 ⇒ ⇒ 走备用路径时要先建它。
> ⇒ ⇒ 本刀**不代建**（那是发布动作，要用户点头）。

---

## 五、验收读数（本地实跑）

| 项 | 读数 |
|---|---|
| HTTP 状态 | `/` 200；`/index.html` `/styles.css` `/main.js` `/assets/*` 全部 200；不存在的路径 404 |
| 页面体积 | `index.html` 46 817 B ｜ `styles.css` 17 862 B ｜ `main.js` 2 464 B ｜ 站点总计 1 609 187 B（构建脚本报数；另有清单 `inventory.json` 460 B） |
| 外部请求 | **零** —— 实跑 netlog 里「带 origin 的请求」只有本地 `127.0.0.1:8791`，外部 host 集合为空 |
| **公开读数页（2026-12-28）** | 本机起零依赖静态服务**不带任何鉴权头／不带 cookie**取：`/readings.html` **200**（54 155 B）＋ `/readings-data.json` **200**（42 669 B）＋ `/styles.css` 200 ＋ 不存在的路径 **404**｜**十个标记逐条在位**（匿名声明／不用登录／可分享／说话人入口锚点／矩阵入口锚点／权重口径／不自建后端／设备名在 platform 行／未测到写清缺什么）｜**门槛措辞零命中**｜外部域引用**仅 2 处**（footer 的 github.com 文档链接，点击才请求）｜⚠️ **线上仍 404**（Pages 未发布 ⇒ 见 §三） |
| 埋点 | **零** —— 源码里无 `fetch`/`XHR`/`sendBeacon`/`gtag`/`analytics` 之类；实测无带 origin 的外部请求 |
| 页面内唯一的外部引用 | 9 处 `github.com/iBLOC/shadow…` 超链接（8 个不同 URL；下载入口与文档链接，**点击才请求**） |
| 禁语 | 两条禁语**一句未出现**（措辞闸 P1 族 0 命中） |
| 措辞闸 | 真判 **11/11 族绿**（EXIT=0）｜`--self-test` **18/18 绿**（EXIT=0）｜**变异读数**：新闸判旧页（`b8668251`）⇒ **红 51 条**（P3 缺 18 ＋ P7 缺 4 ＋ **P11 缺 29**）⇒ ⇒ ⇒ 新判据对真产物有牙 ｜**P10 负控**：注入一枚没登记的 `data-claim` ⇒ ⇒ ⇒ 闸当场红 ｜**P11 负控**：P3 里多一条、页面上只有散文 ⇒ ⇒ ⇒ **只有 P11 判红**（P3／P9／P10 全绿） |
| 渲染 | headless Chrome 实拍四张：1440px 全页／1440px 架构段／1440px 出处表／**真 390px 视口**（iframe 撑出的 390 宽）⇒ ⇒ 窄屏无横向溢出（`scrollWidth=clientWidth=375`） |
| **CI（PR #1）** | `Landing Pages` 工作流**绿**：`Landing claims gate` **success**（逐字「✅ 落地页措辞闸绿：11/11 族判据」「✅ 落地页措辞闸自检：18/18 条判据」）＋ `Build landing site` **success**（1 609 182 B；CI 上 svg 为 LF 557 B ⇒ ⇒ 比本地少 5 B）＋ `Deploy` **skipped**（只在 workflow_dispatch 且勾 deploy 才发 ⇒ ⇒ 符合设计）｜PR 共 48 个检查：**绿 35 ／ 红 13**，13 条逐条核过、**零条命中落地页**（跨仓闸／桌面端面／台账取号存量，master 上同一批同样红） |

> ⚠️ **读数归属**：上面除「CI（PR #1）」那一行外，其余是**主机级**（本机起服务实跑）⇒ ⇒ ⇒
> ⇒ ⇒ **CI 级读数只有落地页这一族**（PR #1 的 `Landing claims gate` ＋ `Build landing site` 双 success）⇒ ⇒ ⇒
> ⇒ ⇒ 其余闸（跨仓／桌面端／台账取号）在 **master 上同样红** ⇒ ⇒ ⇒ 属**存量债**，**零条命中落地页**。

---

## 六、口径纪律（改文案前先读）

1. **只写已提交行为** —— 每条「已具备」都要有代码出处（提交 ＋ 文件路径）⇒ ⇒ 页面底部有「证据出处」表。
2. **两条禁语一个字都不许出现**（连否定的引述也不行）——
   ❶ 局域网内的「设备自动找到家里那台机器」类表述（那条链 2026-12-04 已整条删除）；
   ❷ 绝对化的隐私承诺（已知一处跨租户回落残留仍在 ⇒ ⇒ 今天不能这么承诺）。
3. **规划中的必须标「规划中」** —— 局域网内取模型文件／全家共用一台机器做推理／记忆按人分公私区／**会议接入与纪要**。
   ⇒ ⇒ 措辞闸 **P2 族**逐条钉着这一项（锚点「会议接入」必须挨着「规划中」标签）⇒ ⇒ 那一节**改坏了会当场红**。
4. **组件已具备 ≠ 能力已具备** —— 页面写的是**能力**，不是零件。
5. **会议接入与纪要那一节的七条措辞红线**（整节是「规划中」）：
   ① 名字只作**语义线索** ⇒ ⇒ 不许写「听到名字就响应」「唤醒词」；
   ② 两种模式**都整场录制、持续转写**，差别只在「是否允许作答」；
   ③ 「参与会议」**必须**写清前置条件：**用户自装虚拟麦克风声卡**（产品只引导与检测）；
   ④ 同意**必须显式点击**才有，没有默认动作；
   ⑤ **准确率／端到端延迟／模型体积／是否已上线／首批支持哪些会议软件** —— 一律「待核」或「未测到」，一个数字都不许自己编；
   ⑥ 录的是**系统声音（整机混音）**，**不是**「只录这一场会议」 ⇒ ⇒ 不许写「只录会议的声音」，隐私提示里要点一句；
   ⑦ 本地「参与会议」是**延迟答复**，**不是**自然接话 ⇒ ⇒ 不许写「实时应答」「像人一样接话」，只写「被问到时作答（本地生成，有延迟）」。

> ⚠️ 完整口径与差距清单见 `docs/superpowers/landing/2026-12-11-landing-user-stories-family-lan-sharing.md`。
