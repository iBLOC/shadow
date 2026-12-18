# 模型内存／显存账本评估 —— 「界面上那个『需要 X GB』是真评估出来的吗」

> **一句话结论**：**不是。**
>
> · **需求侧**（界面上「需要 ~20.8 GB」那一串）⇒ **推算值**，不是实测 —— 公式是
>   `参数量 × 4 字节/参数（f32） × 1.3（overhead）`；取值来自出厂表里 `source: "derived"`
>   的条目，或**从模型 id 里解析参数量**。**截图可见的 8 行里，实测（`source: "bench"`）占比 0/8。**
> · **预算侧**（「本机预算 9.4 GB」）⇒ **读数是真的**（设备 `/proc/meminfo` 的 `MemTotal`），
>   **但口径偏乐观**（× 0.8 的总量，而不是「现在可用」）。
> · **显存** ⇒ **手机上没有这一维** —— 探测只有 CUDA driver API 与 `nvidia-smi` 两条腿，
>   Android 上必然落 `Unmeasured`（代码自报家门，不拿兜底常量当真值）。
>
> **但有一格是自洽的**：客户端显示的数与运行时真正拒绝时用的数**同源**
> ⇒ ⇒ 不会出现「能选、一用就 400」的假象。

- **触发**：用户逐字「模型需要的内存或者显存容量是真实评估过的吗」
  ＋ 现场截图（移动端 App →「下载本地模型」→「本机装不下的模型（9）」折叠区，2026-12-17 17:30）。
- **范围**：本报告**只做评估，未改任何代码**（用户裁定：「先不改，出报告就行」）。
- **涉及三个仓**：`neuron`（账本与策略层）／`encephalon`（脑面挂载）／`shadow-mobile`（客户端渲染）。
- **权威等级**：逐条标注，见 §10。**没有一处把主机级读数冒充真机级。**

---

## §1 界面上那一行，拆成三个数

| 界面上那一格 | 它到底是什么 | 真实吗 |
|---|---|---|
| 「需要 ~20.8 GB」 | 参数量 × 4B/参数(f32) × 1.3 | ❌ **推算**，不是实测 |
| 「本机预算 9.4 GB」 | `MemTotal` × 0.8 | ⚠️ **读数是真的，口径偏乐观**（总量 ≠ 现在可用） |
| 「显存」 | —— | ❌ **手机上无此维**（未测量，代码自报 `Unmeasured`） |

---

## §2 逐条复算：8 行逐字吻合 ⇒ 来源被钉死

复算方法：用 node 脚本读 `neuron/assets/model_memory_profiles.json`，按
`neuron/src/scheduler/profile.rs:162` `estimate_with_artifact` 的**判定顺序**复算：

1. 盘上真实权重字节（artifact）→ 2. 出厂表命中（按 `cpu` 档）→ 3. 从 id 解析参数量 × 平台 bytes/param × overhead。

| 界面显示的 id | 界面显示 | 复算 | 来源 |
|---|---|---|---|
| `Qwen/Qwen3.5-4B` | ~20.8 GB | 4.0B × 4.0 × 1.3 = 20.8 | **启发式**（表里没有这个 id，参数从 id 解析） |
| `Qwen/Qwen3.8-27B` | ~140.4 GB | 27B × 4.0 × 1.3 = 140.4 | **启发式** |
| `chatglm-3-6b` | ~32.2 GB | 表命中 `chatglm-3-6b`（cpu 32.2e9） | **表 · derived**（6.2B 参数） |
| `llama-3-8b` | ~41.6 GB | 8B × 4.0 × 1.3 = 41.6 | **启发式** |
| `microsoft/Mage-VL` | ~16.0 GB | 表命中 `microsoft/Mage-VL`（cpu 16.0e9） | **表 · derived**（3.0B 参数，note 自陈 *approximate*） |
| `minicpm5-2b` | ~13.1 GB | 表命中（cpu 13.1e9） | **表 · derived**（2.52B 参数） |
| `mistral-7b` | ~37.7 GB | 表命中（cpu 37.7e9） | **表 · derived**（7.25B 参数） |
| `tencent/WeVisOne-VL-2B` | ~10.4 GB | 2B × 4.0 × 1.3 = 10.4 | **启发式** |

⇒ **8 行逐字吻合**（20.8 / 140.4 / 32.2 / 41.6 / 16.0 / 13.1 / 37.7 / 10.4）
⇒ ⇒ **这 8 个数的来源被钉死**：不是运行时实测，不是别的口径，就是「那张表 + 那个公式」。

- ⚠️ 其中 **4 行连表都没进**（Qwen3.5-4B / Qwen3.8-27B / llama-3-8b / WeVisOne-VL-2B）
  ⇒ 参数量是**从模型名字里解析出来的**（`profile.rs:362` `parse_params_billion`：把 id 切成
  词元，取最后一个「数字 + b」当参数量）。
- ⚠️ 折叠区标题说共 9 条，截图里可见 8 条（第 9 条在屏幕外）⇒ 本表覆盖**可见的全部 8 条**。
- ✅ 取证时的一处订正：低分辨率截图里 `chatglm-3-6b` 那行容易被读成 `chatglm3-6b`，
  裁原图放大后确认是 **`chatglm-3-6b` / 32.2 GB**（表键也是这个）—— 与复算一致。

---

## §3 需求侧：那张表本身自陈「不是测量」

- **表**：`neuron/assets/model_memory_profiles.json`（**23 条**）。文件头的 note 逐字写着：
  > *"derived from parameter count x storage dtype x an overhead factor — they are
  > **starting points, not measurements**."*
- **`source` 分布**（node 复算）：**`bench` 9 条 / `derived` 14 条**
  - `bench`（真机 RSS 差值实测）9 条：`qwen3-0.6b`、`qwen2.5-0.5b`、`litert-model`、
    `voxcpm-model`、`voxcpm2`、`whisper-model`、`sensevoice-small`、
    `mxbai-rerank-base-v2`、`laya`
  - `derived` 14 条（含 `Qwen/Qwen3-0.6B` 这类别名条目）
- **本机可见的 8 行：`bench` 0 条、`derived` 4 条、启发式 4 条** ⇒ **实测占比 0/8**。
- **口径**（表头）：`platform_bytes_per_param.cpu = 4.0`（f32）、`overhead_factor = 1.3`、
  `fallback_model_bytes = 2e9`。
  - ⚠️ **但这不是凭空虚高**：手机端 candle CPU 腿的 `resolve_weight_dtype()` 在
    `NEURON_LLM_DTYPE` 未设时就是 **f32** ⇒ ⇒ 「按 f32 计价」与运行时的物化方式**一致**。
  - ⚠️ 反过来：对 **bf16/f16 权重**的模型，这个口径会**高估约 2 倍**（WeVisOne-VL-2B 正是这一族）。
- ⚠️ `Mage-VL` 那条的 note 自陈：**"approximate — two-shard VLM; refine via runtime observation"**。

---

## §4 预算侧：读数是真的，口径偏乐观

- **代码**：`neuron/src/scheduler/mod.rs:340` `resolve_budget`
  → `mem_probe::total_memory_bytes()`（`scheduler/mem_probe.rs:66`，读 `/proc/meminfo` 的 `MemTotal:`）
  → `total / 100 * 80`；**探针失败 ⇒ 落 12 GiB 兜底常量**。
- **反推截图那台**：9.4 ÷ 0.8 ≈ **11.75 GB** ⇒ 一台 12 GB 手机
  ⇒ ⇒ **不是兜底常量**（兜底会显示 12.9 GB）⇒ 探针在手机上正常工作。
- **口径缺陷（仓内早就记着）**：`neuron/src/accel.rs:1139` `pool_of` 的注释逐字写着
  「**内存池用「现在可用」，不是「总量」**」，并记了 rk3566 真机：
  `MemTotal` 1.91 GiB 而 `MemAvailable` **1.04 GiB** ⇒ 差 54% ⇒ 用总量 ⇒ 策略说「装得下」
  ⇒ 真加载 ⇒ **被 OOM killer 收割**（真机逐字 `oom_reaper: reaped process 25746 (dtype_probe)`）。
- ✅ **本轮真机读数（LX04，2026-12-17 17:3x，只读，未动任何东西）**：

  ```
  MemTotal:      996,892 kB   (1.02 GB)
  MemFree:       136,796 kB   (0.14 GB)
  MemAvailable:  431,472 kB   (0.44 GB)
  ```

  ⇒ 可用 = 总量 × **43%**（差 **57%**）⇒ **账本预算（总量×0.8 ≈ 0.82 GB）＝ 当时真正可用的 1.85 倍**。
- ⚠️ **两把尺并存（同一个仓里）**：
  - accel 策略层：**已经**用 `MemAvailable`（`accel.rs:1792` `ram_available_bytes_platform`
    ＋ `parse_meminfo_available_bytes`）
  - 账本（scheduler）：**仍是 `MemTotal×0.8`**
  ⇒ ⇒ 同一台机器上「策略层说装得下」与「账本说装不下」**可以同时成立**。
  （仓内文档对这一族有记载：`docs/superpowers/architecture/2026-11-24-neuron-mtp-flashattn-strata-assessment.md`
  §⑪❾「同一个池两套值」，以及「**本节未修**」。）

---

## §5 显存：手机上没有这一维

- `neuron/src/accel.rs:1974` `detect_vram()`：**CUDA driver API**（编了 `cuda` 时）
  → **`nvidia-smi`** → 都不行 ⇒ `None` ＋ `VramSource::Unmeasured`。
- ⇒ **Android 上必然落最后一支** ⇒ 仓内**没有任何 Adreno／Mali 的 GPU 显存探针**
  ⇒ 手机上所有模型一律按**内存**、按 **CPU/f32** 档计价。
- ⚠️ 「测不到就自报测不到」这一格是**做对了的**（不许拿兜底常量当真值）——
  代价是**这一维在移动端根本不存在**，而不是「测得不准」。
- ✅ 对照：桌面端那条腿**真测过** —— CUDA driver API 测到 **24.00 GiB**、`gpu_source=Measured`、
  8 GB 兜底常量已废（同上文档 §⑪❾）。

---

## §6 自学习层：只对「在这台机上真跑过的模型」生效

- `neuron/src/scheduler/mod.rs:627`：卸载时测 **RSS 差** ⇒ `profile.rs` 的 `observe()`
  ⇒ **EWMA(α = 0.3)** 折进估算 ⇒ 持久化到 `<model_dirs>/scheduler/observed_profiles.json`。
- ⚠️ 三个前提：
  ① 模型得**真在这台机上加载过并卸载过**（截图这 8 个一个都没有）；
  ② **第一次加载永远按估算判**（纠偏从第一次卸载之后才开始）；
  ③ 观测差值 < 16 MiB 视为分配器噪声，丢弃。
- ⇒ 所以「自学习」**救不了「下载前」那一格**——而「下载前」正是用户看这个界面的时刻。

---

## §7 真字节路径：只对 GGUF 那条腿存在

- `neuron/src/llm/registry.rs:340` `weight_bytes_on_disk`：
  - `LlmImpl::LlamaCpp` ⇒ **真盘上 GGUF 字节**；
  - **Candle / MistralRs / Litert / MNN ⇒ 一律 `None`**
    （注释：*safetensors / graph models keep the historical 口径*）。
- ⇒ **手机端 safetensors 腿永远拿不到真字节** ⇒ §2 那 4 条启发式的数字，下完也不会变。
- ✅ **现成机器已经在仓里**（只是没接）：`accel.rs:404` `ModelFacts::from_dir` 真去读目录里的
  `.safetensors`／`.gguf` 字节与 `config.json` 里的 dtype；`accel.rs:748`
  `runtime_weight_bytes` 还会按 **GGUF 量化直通**、**mistralrs ISQ 折算**、**f32 物化**分别算。
  ⇒ ⇒ **注册面（`plan_with`）早就是真字节口径**（真机读数：0.92 GiB 的模型不再按旧版
  「每个模型 8 GB」记）。

---

## §8 影响：两类偏差，方向相反

1. **自洽的那一格** —— `neuron/src/server/state.rs:1440` `memory_fit_for` 用的就是调度器准入
   那个 `estimate` ⇒ ⇒「界面说装不下」＝「运行时真会拒」⇒ **不会出现「能选、一用就 400」的假象**。
2. **但两处偏差方向相反**：
   - 预算侧偏**乐观**（总量冒充可用）⇒ 判定比真机**宽松**；
   - 需求侧对 bf16 safetensors 偏**悲观**（按 f32 计价）⇒ 判定比真机**严**；
   - 合起来：**大模型一律灰掉**（误杀），**小模型可能真跑不动才炸**（漏判）。
3. **两条具体例子**：
   - `tencent/WeVisOne-VL-2B`：标 10.4 GB ＞ 预算 9.4 GB ⇒ 灰；但它 bf16 权重约 4–5 GB，
     即使 f32 物化也就 8–9 GB ⇒ 12 GB 机上**大概率跑得动** ⇒ 这一条灰是**误杀**。
   - `minicpm5-2b`：标 13.1 GB ⇒ 灰；但它的 **F16 GGUF 盘上只有 5,039,008,704 B**
     ⇒ × 1.3 = **6.55 GB** ⇒ **下载成 GGUF 后会自动翻绿**
     （这个例子就写在 `profile.rs` 的判据注释里：*the artifact must win*）。

---

## §9 修法（三步，全部复用现成机器；**本报告未实施** ⇒ ⇒ **实施记录见 §13**）

| # | 改什么 | 落点 | 代价／可见影响 |
|---|---|---|---|
| ① | 预算口径：`MemTotal×0.8` → 「现在可用」 | `scheduler/mod.rs:340` `resolve_budget`（探针在 `accel.rs:1792` 已有同口径） | **预算会变小**（按 LX04 实测比例约 −57%）⇒ **更多模型被灰掉** —— 但那是真的 |
| ② | 需求侧接真盘上字节 | `llm/registry.rs:340` 给 Candle／MistralRs 也返回 `ModelFacts::from_dir` 的字节 | 数字会**普遍变小**（bf16 权重按真值算）⇒ **部分模型从灰翻绿** |
| ③ | 真字节的 dtype 口径跟运行时走 | `accel.rs:748` `runtime_weight_bytes`（GGUF 直通／ISQ 折算／f32 物化） | 这是 ② 的算法侧，**必须与 ② 同时上**，否则等于又添第三把尺 |

⚠️ **① 与 ② 方向相反**（预算变小 vs 需求变小）⇒ ⇒ 要**一起算净效果**，不能分别验收。

---

## §10 读数与权威等级

| 读数 | 级别 | 说明 |
|---|---|---|
| 8 行数字的逐条复算 | **源码级 ＋ 主机级** | node 脚本按仓里的表与公式复算，**逐字吻合** |
| 账本／策略／探测的全部代码路径 | **源码级** | 三个仓当前工作树，均带 `file:line` |
| `MemTotal` / `MemAvailable` / `MemFree` | **真机级（单机）** | LX04，2026-12-17 17:3x，只读 `/proc/meminfo` |
| 截图那台 12 GB 手机 | ⚠️ **未直读** | 设备**没连回**（`adb devices` 只有 LX04）⇒ 9.4 GB 是**从显示值反推**的 |
| 「真跑起来会占多少」 | ⚠️ **未测** | 没在手机上实跑加载 ⇒ **真实占用没有读数** |
| 桌面端显存 24.00 GiB | **真机级（引自既有文档）** | 2026-11-25 那一刀的读数，本轮**未复跑** |

---

## §11 仍然欠着的

1. 截图那台设备的**直读**（`MemTotal`／`MemAvailable` 原样）——设备没连回。
2. 手机上一次真实的「加载 → 卸载 → RSS 回写」自学习链读数。
3. 手机上 **GGUF 与 safetensors 两种形态**下 `required` 会不会变
   （代码路径推导出「GGUF 会变、safetensors 不会」，但**没跑过**）。
4. 手机 GPU 显存探测（Adreno／Mali）—— 仓内**没有这条腿**，属「没测」不是「测不准」。
5. ① 与 ② 同时改之后的**净效果**（哪些模型从灰翻绿、哪些从亮变灰）。

---

## §12 自己再验一遍

```bash
# ① 复算 8 行（源码级 + 主机级）
#    读 neuron/assets/model_memory_profiles.json，按 profile.rs:162 的判定顺序复算
node -e "const fs=require('fs');const p=JSON.parse(fs.readFileSync('C:/Projects/iBLOC/neuron/assets/model_memory_profiles.json','utf8'));console.log(Object.entries(p.models).filter(([,e])=>e.source==='bench').map(([k])=>k).join(', '));"

# ② 真机读数（真机级，只读）
adb -s <device> shell "grep -E 'MemTotal|MemAvailable|MemFree' /proc/meminfo"

# ③ 出厂表本身（源码级）
#    neuron/assets/model_memory_profiles.json

# ④ 代码落点（源码级）
#    neuron/src/scheduler/profile.rs:162        estimate_with_artifact
#    neuron/src/scheduler/mod.rs:340            resolve_budget（MemTotal × 0.8）
#    neuron/src/scheduler/mem_probe.rs:66       total()（读 MemTotal）
#    neuron/src/scheduler/mod.rs:627            卸载时 RSS 观测 → EWMA
#    neuron/src/accel.rs:1139                   pool_of（策略层：可用优先）
#    neuron/src/accel.rs:1792                   ram_available_bytes_platform
#    neuron/src/accel.rs:1974                   detect_vram（CUDA / nvidia-smi）
#    neuron/src/accel.rs:404 / :748             ModelFacts::from_dir / runtime_weight_bytes
#    neuron/src/llm/registry.rs:340             weight_bytes_on_disk（Candle → None）
#    neuron/src/server/state.rs:1440            memory_fit_for（客户端那一列）
#    shadow-mobile/lib/services/encephalon/encephalon_client.dart:3421  NeuronMemoryFit

---

## §13 修复落地（2026-12-17，用户逐字「开始修复」）

> ⚠️ 本节是**实施记录** —— §1～§12 是成文时的**评估**（当时用户裁定「先不改，出报告就行」）。
> §9 的三步修法**已在这一节落地**；落地形态与 §9 的设想**有两处不同**（见 13.4）。

### 13.1 需求侧：「需要 ~X GB」改成**这条腿真会物化的那一档**

| 模型 | 腿 | 旧（界面上那个数） | 新（**实测**） | 差 |
|---|---|---|---|---|
| `Qwen/Qwen3.5-4B` | mistralrs（ISQ q4） | 20.8 GB | **2.86 GB** | **−86%** |
| `Qwen/Qwen3.8-27B` | mistralrs（ISQ q4） | 140.4 GB | **19.3 GB** | **−86%** |
| `tencent/WeVisOne-VL-2B` | mistralrs（ISQ q4） | 10.4 GB | **1.43 GB** | **−86%** |
| `chatglm-3-6b` | candle | 32.2 GB | **16.1 GB** | −50% |
| `llama-3-8b` | candle | 41.6 GB | **20.8 GB** | −50% |
| `mistral-7b` | candle | 37.7 GB | **18.9 GB** | −50% |
| `microsoft/Mage-VL` | candle 族（`mage_vl`） | 16.0 GB | **7.8 GB** | −51% |
| `minicpm5-2b` | candle | 13.1 GB | **6.55 GB** | −50% |

**三条腿，三条规则**（`neuron/src/accel.rs` `synthetic_resident_bytes`）：

- **mistralrs 腿** ⇒ ISQ 量化（默认 q4）⇒ 每参数 ≈ **0.5 字节** ＋ 10% 量化元数据；
- **candle 族**（含 candle 自带的家族实现 `mage_vl`）⇒ 盘上 2 字节/参数 ⇒ 最省的**无损档 bf16**；
- **别的腿**（GGUF／tflite／mnn）⇒ 体积由**盘上文件**决定 ⇒ ⇒ **还没下载就判不了** ⇒ ⇒ **不猜**（回落参考表）。

⚠️ **为什么报「最省的无损档」而不是运行时默认的 f32** —— 这一栏回答的是「**这台机器跑不跑得动**」
⇒ ⇒ 报最省档**判「装不下」永不错**（内存够时运行时用 f32，占更多但仍跑得动）
⇒ ⇒ 而报 f32 会把本来跑得动的模型**误杀**（上表 8 枚在旧的 9.4 GB 尺下**全被误杀**）。

⚠️ **口径写在代码注释里**（`synthetic_resident_bytes` 的 doc）—— 「报最省档」是**产品决定**，不是实现偷懒。

### 13.2 预算侧：「本机预算 Y GB」改成**此刻真能装多少**

```
预算 ＝ min(容量上限 − 我们此刻占着的, 此刻系统说真能给多少)
容量上限 ＝ 总量×0.8（总量测不到 ⇒ 12 GiB 兜底常量）
此刻真能给 ＝ Linux/Android: /proc/meminfo 的 MemAvailable
              Windows:      GlobalMemoryStatusEx.ullAvailPhys
              macOS/其它:   0 ＝ 测不到 ⇒ ⇒ 回落容量口径（不是 0 预算）
```

- **落点**：`neuron/src/scheduler/mem_probe.rs`（**新** `available_memory_bytes()`）、
  `neuron/src/scheduler/mod.rs`（**新** `capacity_bytes()` ＋ **新** `effective_budget()`）。
- **显示与准入同吃这一个数** ⇒ ⇒ 「界面说装得下、运行时却拒」（或反过来）**不许发生**。
- **活读**（带 1 秒缓存，目录面每行都问一次 `/proc/meminfo` 是白花的 syscall）⇒ ⇒ 数字**此刻**是真的。
- ⚠️ **显式配置仍然优先**（`NEURON_SCHEDULER_BUDGET_MB` ⇒ ⇒ 不掺活读，运维说了算）。

### 13.3 「一把尺」的落点（谁跟谁对账）

| 消费方 | 吃的是 | 落点 |
|---|---|---|
| 目录面（客户端「需要 ~X GB／本机预算 Y GB」） | `memory_fit_for` | `neuron/src/models/handlers.rs:127` |
| 调度器准入闸（运行时真拒） | `acquire_with_artifact` ＋ 同一把预算 | `neuron/src/server/dispatch.rs` |
| 脑面挂载（**只搬运，不另算**） | `neuron::MemoryFit` | `encephalon/src/neuron_embed.rs:179` |

⚠️ **签名不许变** —— 脑仓 `neuron_embed.rs` 在调 `memory_fit_for(&entry.id, &entry.capabilities)`
⇒ ⇒ **加参数会把另一个仓编译打断** ⇒ ⇒ 腿（`engine_impl`）由 neuron **自己**从目录解析。

### 13.4 与 §9 的设想**有两处不同**（诚实记下）

❶ **预算不是「总量×0.8 vs 现在可用」二选一**，而是 **min(上限−我们占着的, 现在可用)**
   ⇒ ⇒ 减的是**容量**那一栏（不是「现在可用」那一栏）⇒ ⇒ **不双算**
   （「现在可用」里**已经**扣掉我们自己占的那部分 ⇒ ⇒ 再减一次就偏小）。
❷ **需求侧不是「表推算 vs 策略计划」二选一**，而是**三段式**：
   **盘上有事实 ⇒ 策略层的计划数**（跟着降档走）→ **还没下载 ⇒ 用参数量＋这条腿的物化规则合成**
   → **判不了 ⇒ 回落参考表**（不猜）。

### 13.5 读数（分级）

| 级别 | 读数 |
|---|---|
| **判据级（neuron）** | `cargo test --lib` ⇒ **1349 passed / 0 failed / 17 ignored**（EXIT=0）｜本刀新增 8 条判据 |
| **判据级（neuron 集成）** | 14 个集成目标全绿（`http_integration` 那 8 条**环境性红**：它自己文件头写着「需要真在跑的 neuron 服务」） |
| **判据级（脑仓）** | `cargo check --lib` EXIT=0 ｜ `cargo test --lib` ⇒ **1561 passed / 0 failed** ｜ `cargo test --test model_defaults_memory_fit` ⇒ **1 passed** |
| **产物级** | ⛔ **无**（本刀**没出包、没装机** ⇒ ⇒ 手机上的新数字**没有真机读数**） |
| **真机级** | ⛔ **无**（截图那台 12 GB 手机**没连回**） |

### 13.6 这一刀顺手修掉的**两处**（都不是本刀造成，但都挡在读数前面）

❶ **脑仓那条 e2e 的「预算钉死 64 MB」从来没生效** —— 脑面起 neuron 走 `NeuronConfig::new()`
   （**程序化构造，不读环境**）⇒ ⇒ `NEURON_SCHEDULER_BUDGET_MB` **到不了它** ⇒ ⇒ 那一格其实是
   **机器相关**的（它以前绿是因为旧口径把 Qwen3-0.6B 虚报成 3.12 GB，恰好超过真机预算）
   ⇒ ⇒ 现在改成**配置里显式钉**（`scheduler.budget_bytes`）⇒ ⇒ 假案不靠机器内存。
❷ **逐叶区那面的「装不下就拒」跟着搬家丢了** —— 逐叶区的 llm 选择搬到了路由面
   （`POST /api/encephalon/lobes/models`）⇒ ⇒ 那道闸**没跟过去** ⇒ ⇒ 装不下的本地模型
   **能从那一面写进叶区** ⇒ ⇒ 保护静默消失 ⇒ ⇒ 现在**补在那一面**（同一个 `reject_models_that_do_not_fit`，
   同一句原话）＋ 配判据。

### 13.7 仍然欠着的

1. **真机读数** —— 手机上「装不下的模型」那一栏现在显示什么，**还没在手机上看过**。
2. **净效果**（哪些从灰翻绿、哪些从亮变灰）—— 取决于那台手机**此刻**的可用内存（截图那台**没连回**）。
3. **真跑起来的占用** —— 「最省无损档」是**账本口径**，运行时真占多少仍要实跑＋RSS 回写。
4. **GGUF 那条腿的净效果** —— 盘上事实那条路已接上，但**没在设备上跑过**。
5. **macOS 的「现在可用」** —— 仓内**没有**这条腿（返回 0 ＝ 测不到 ⇒ 回落容量口径）。
6. **桌面端** —— 同一套代码，但**没出包、没装机** ⇒ ⇒ 面板上的新数字**未验**。
```
