# 国家归属的离线判定（大脑侧内置边界表）

> **状态**：2026-12-11 首版已提交（端脑工作树分支 `feat/geo-country-20261211`）｜
> **权威等级**：主机级读数（本仓 CI **没跑过**这一刀 ⇒ ⇒ 不许说「CI 上它绿了」）。
> **数据集**：Natural Earth 10m Admin-0 Countries（**公共领域**）＋ IANA `zone1970.tab`（公共领域）。

## 1. 这一刀解决什么

「用户所在国家」这件事，**必须先有坐标**才有确定答案。本刀把一份量化过的
全球国家边界表**编译进端脑产物**，让端脑能**离线**回答：

> 这个坐标落在哪个国家？依据是什么？有多确定？

**它不解决**：用户在哪。坐标从哪来是**调用方**的事（移动端有 `get_current_location`，
且既有政策是**客户端直连**逆地理、坐标不经服务器中转）。

## 2. 取证：离线信号面（不申请额外权限时，各端能拿到什么）

| 信号 | 要什么权限 | 精度 | 离线能不能用 | 拿不到时的表现 | 仓内证据（实测） |
|---|---|---|---|---|---|
| **GPS／网络定位** | Android `ACCESS_COARSE_LOCATION`（manifest 里只有粗定位，无 FINE） | 网络定位通常几十米～几公里 | **不能**（要定位服务） | 原生桥返回 `PERMISSION_DENIED`／`LOCATION_UNAVAILABLE`，文案明说「不许编一个坐标」 | `shadow-mobile/android/app/src/main/kotlin/.../DeviceDataBridge.kt`（自建原生桥，非 geolocator 插件） |
| **系统地区码** | 无 | 国家级 | 能 | 仓内**零实现**（没有 `getNetworkCountryIso`／`getSimCountryIso`） | 实测 grep 零命中 |
| **时区** | 无（`TimeZone.getDefault().id`） | 国家级（且可能跨国家） | 能 | 仓里目前只喂日历 | 实测：原生层可读，Dart 层零命中 `timeZoneName` |
| **出口 IP** | 无 | 国家/城市级 | **不能**（要联网） | 移动端／桌面端／端脑**三处零命中** | 实测 grep 零命中 |
| **桌面端定位** | 无 | — | — | **桌面端根本没有定位面**：无 Geolocation API、无 Tauri geo 插件 | 实测：`navigator.*` 只有 clipboard／mediaDevices／userAgent |
| **locale** | 无 | **不是定位**（是格式区域） | 能 | 仓里的 locale 全是**界面与音色语言**（`zh-CN`／`en-US`／`ja-JP`／`ko-KR`／`zh-HK`），**与用户所在国家无关** | 实测：端脑 `UiLocale` 五档、桌面端 `src/lib/language.ts` |

**⇒ 结论**：离线且不申请定位权限时，只有**系统地区码／时区／locale**这类**弱信号**。
⇒ ⇒ 所以接口必须**坐标优先**、弱信号**只作兜底**，且输出必须带**置信度与判定依据** ——
**不许**把兜底结果说成「用户在某国」。

## 3. 数据集候选对照（许可／体积／更新节奏／署名义务）

| 候选 | 许可 | 署名义务 | 共享义务 | 体积 | 更新节奏 | 结论 |
|---|---|---|---|---|---|---|
| **Natural Earth 10m/50m Admin-0** | **公共领域**（原文：*"All versions of Natural Earth raster + vector map data … are in the **public domain**. … **No permission is needed** … **Crediting the authors is unnecessary**."*） | **无**（我们仍然署名） | **无** | 10m 定制后 **1.48 MiB**（见 `4） | 半年一版（版本号在 zip 内 `VERSION.txt`） | ✅ **选用** |
| geoBoundaries | CC BY 4.0 | **有**（必须署名） | 无 | 中 | 不定期 | ❌ 许可更重（同样能商用，但多一道署名义务） |
| GADM | 非商用限制 | 有 | 有 | 大 | 季度 | ❌ **不许**用于产品 |
| OSM | ODbL | 有 | **有**（衍生库要开放） | 很大 | 每天 | ❌ 共享义务与体积都不合适 |
| MaxMind GeoLite2 | EULA（需账号／密钥） | **有** | 有 | 中 | 每周 | ❌ 需密钥＋EULA；而且它是**IP 库**，不是边界集 |
| db-ip／IP2Location LITE | 逐个核 | 视档位 | 视档位 | 小 | 每月 | ❌ **IP 库**（我们要的是边界），许可要逐个核 |
| ISO-3166 | 标准文本 | — | — | 极小 | 不定期 | ❌ **只是码表，没有几何** |

**选 Natural Earth 的理由**：公共领域 ⇒ ⇒ **可产品内分发与再分发、无署名义务、无共享义务**；
而且它**自带** `ISO_A2_EH`／`ISO_A3_EH`／`NAME_EN`／`NAME_ZH`／`CONTINENT` ⇒ ⇒
**中英文名与 alpha-2／alpha-3 一张表就够** ⇒ ⇒ 不需要再挂一个 ISO 库（省一份依赖与体积）。
（`i18n-iso-countries@7.14.0`（MIT）实测取到并核过，sha256
`BB418EBFB965789FCFBCCE7DEE59888D901EF64B03601DA78B2E224CD6F5825C`，170,766 B ——
**只当交叉核对用，不进产物**。）

## 4. 精度档位与体积（**实测**，不是估的）

同一台机器、同一份生成器，只换「源比例尺 × 简化容差」：

| 源 | 简化容差 | 国家数 | 环数 | 点数 | 索引体积 | 纽约市中心（**整条判定**） | 结论 |
|---|---|---|---|---|---|---|---|
| 110m | 0.01° | 175 | 287 | 10,350 | **63,699 B**（62 KiB） | ✅ 命中（但整体粗） | |
| 50m | 0.01° | 237 | 1,623 | 72,217 | **322,222 B**（315 KiB） | ⚠️ **判得出，但只 `low`**（US／贴边推断／离边 2.43 km） | |
| 50m | 0.002° | 239 | 1,629 | 95,023 | **408,509 B**（399 KiB） | ⚠️ **判得出，但只 `low`**（与上一行**逐字相同**） | |
| 10m | 0.01° | 242 | 3,897 | 189,333 | 791,397 B（773 KiB） | ✅ | |
| 10m | 0.005° | 244 | 4,030 | 281,702 | 1,121,303 B（1.07 MiB） | ✅ | ✅ 上一刀选用（**已换档**） |
| **10m** | **0.002°** | **244** | **4,199** | **412,680** | **1,552,574 B（1.48 MiB）** | ✅（`high`／离边 447.34 km） | ✅ **本刀选用** |
| 10m | 0.001° | 244 | 4,245 | 489,694 | 1,779,278 B（1.70 MiB） | ✅ | |

⚠️ **为什么从 50m 换到 10m**（**实测**，不是偏好）：NE **50m 的美国多边形本身就不含下曼哈顿**
⇒ ⇒ 纽约市中心那一点**落在多边形外** ⇒ ⇒ **但它仍然判得出** —— 靠「≤25 km 贴边推断」
答成 **US／`low`**（实测离边 2.43 km）⇒ ⇒ **改简化容差救不了**（50m 的 0.002° 与 0.01°
两档实测**逐字相同**）⇒ ⇒ 更细的 10m 买到的是 **`high` 置信度 ＋ 更贴的边界**
（纽约 US／`high`／离边 447.34 km），**不是**「判得出 vs 判不出」。
⇒ ⇒ **比例尺比简化容差更决定城市级可用性** —— 而买到的是**置信度**，不是「有没有答案」；
⚠️ ⚠️ 2026-12-11 订正：这一段先前写成「50m ⇒ ⇒ 纽约市中心**判不出国家**」⇒ ⇒ **那是错的**
（**贴边推断**那一格本来就救得回来）⇒ ⇒ 见台账同日的订正条目。

**许可与来源（可复现）**

| 件 | URL | sha256 | 字节 |
|---|---|---|---|
| 10m 国界 | `https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_0_countries.zip` | `CE1AC7036499A0EDD641FBC093CD209A98F96A49D2ECA8480AAACAD35138A7F6` | 4,930,492 |
| 50m 国界 | `https://naciscdn.org/naturalearth/50m/cultural/ne_50m_admin_0_countries.zip` | `5FED433373581FA648920435F937D95F2D3C0200E067409C6478DCDF1B853139` | 799,734 |
| 110m 国界 | `https://naciscdn.org/naturalearth/110m/cultural/ne_110m_admin_0_countries.zip` | `0F243AEAC8AC6CF26F0417285B0BD33AC47F1B5BDB719FD3E0DF37D03EA37110` | 214,976 |
| IANA 时区 | `https://data.iana.org/time-zones/tzdb-2025b/zone1970.tab` | `57194E43B001B8F832987B21B82953D997AEEAEBEB53A8520140BC12D7D8CFCC` | 17,597 |

## 5. 落点裁决：**端脑 telencephalon**

| 候选 | 证据 | 结论 |
|---|---|---|
| **端脑 telencephalon** | `/shadow/v1/*` 这张面**只有**端脑注册（`src/api/shadow.rs` 的 `router_with_store`）；端脑是**脑侧 crate**（被 `encephalon` 宿主依赖）；它**自己不起 http-server**（纯库），由宿主合并 | ✅ **承载**：HTTP 路由 ＋ Rust agent 工具 ＋ 数据集 crate |
| neuron（推理运行时） | `/v1/*` 是 OpenAI 兼容**模型面**；把「查国家表」混进模型面＝把非模型能力塞进推理面；且 `encephalon/Cargo.toml` 有**绝对红线**：「neuron 只有大脑能引用」 | ❌ |
| hippocampus | 记忆域，与国家无关 | ❌ |
| 宿主 APK／Dart／TS | 既有硬约束：数据集与判定算子**进大脑侧产物**，宿主只通过接口取 | ❌ |

## 6. 二进制格式与量化方案

数据集在**构建期**由 `crates/geo-country/scripts/build-index.mjs` 生成，
Rust 侧用 `include_bytes!` **编译进产物** ⇒ ⇒ **运行时零文件读、零网络**。

```text
header  (32 B)  magic "SHGEO01" | version u32 | scale u32 |
                  countries u32 | rings u32 | points u32 | strings_len u32
country (64 B)  iso2[2] | iso3[3] | flags u8 | pad | ring_first u32 |
                  ring_count u32 | str offsets/lengths (en/zh/continent) |
                  bbox x4 (i32, quantized) | pad
ring    (8 B)   point_start u32 | point_count u32
point           varint(zigzag(delta_x)) varint(zigzag(delta_y))  x 2 per point
strings         utf-8 blob (name_en | name_zh | continent per country)
```

- **量化**：`scale = 10000`（1 单位 = 1e-4 度 ≈ **11 m**）⇒ ⇒ 坐标用 i32 存。
- **简化**：Douglas–Peucker，容差 **0.002°**（≈ 0.22 km）。
- **压缩**：点流按环做**增量 varint（LEB128 + zigzag）** ⇒ ⇒ 412,680 个点只占 **1,496,092 B**（约 3.6 B/点）。
- **时区表**（`assets/tz_index.bin`，5,814 B）：`SHTZ001` 头 ＋ 每时区 2 字节 ISO 码 ＋ 时区名 blob。

## 7. 判定算法

1. **坐标优先**：有坐标 ⇒ 先查表；无坐标 ⇒ 只走时区／locale 兜底。
2. **点在多边形**：**奇偶环（even-odd）**规则 ⇒ ⇒ 一个国家的多个环（外环＋洞＋飞地）统一处理。
   ⚠️ **不用缠绕数** —— Natural Earth 的要素里**环朝向混合**（实测 121 个多环要素中 8 个混合）。
3. **边界容差**：算出「到最近**他国**边界的距离」（公里）⇒ ⇒ 分档：
   - ≥ 25 km ⇒ `high`
   - 5–25 km ⇒ `medium`
   - < 5 km ⇒ `low`（贴边 ⇒ 简化误差可能跨界）
   ⚠️ 只算**别的国家**的环 ⇒ ⇒ 海岸线不算边界（本国海岸线不改变判定结果）。
4. **贴边推断**（坐标落在多边形**外**、但离某国边界 ≤ 25 km）⇒ ⇒ 判成那个国家、
   置信度 `low`，且依据里明写「这是**推断**（数据集分辨率所致），不是坐标命中」。
   ⚠️ 没有这一格，**迈阿密**（市中心坐标落在比斯坎湾水面）会判「不在任何国家」。
5. **特例**：
   - **海上／公海**（不在任何多边形内、且离任何国家 > 25 km）⇒ ⇒ **判不了**
     （`determined: false`），不猜。
   - **南极洲**：10m 档里是 `AQ`（ISO 码）⇒ ⇒ 判得出（实测：麦克默多 AQ／`high`／离边 330.00 km）；
     **50m 档里也是 `AQ`**（直读 50m 的 DBF：`ISO_A2_EH = 'AQ'`）⇒ ⇒ 50m 索引把麦克默多判成
     **AQ／`low`／离边 3.73 km**（贴边推断）⇒ ⇒ ⇒ **南极洲不是选 10m 的理由**
     ⚠️ 2026-12-11 订正：这一条先前写成「50m 给的是 `-99` ⇒ ⇒ 判不出」⇒ ⇒ **那是错的**。
   - **飞地**：数据集怎么画就怎么判（例：布辛根（德国在瑞士的飞地）在 NE 里画成瑞士
     ⇒ ⇒ 判成 CH，**这是数据事实**，不是判定器的错）。
   - **争议地区**：NE 里没有正式 ISO 码的（索马里兰、北塞浦路斯、锡亚琴冰川）**不在索引里**
     ⇒ ⇒ 判不了（不猜）。

## 8. 接口契约（脑面 HTTP）

**`POST /shadow/v1/geo/country`**（落在 `/shadow/v1/*` 那条**读门**下 ⇒ ⇒ **门型表不用改**）

请求（全部可选）：

```json
{
  "latitude": 48.8566,
  "longitude": 2.3522,
  "timezone": "Europe/Paris",
  "locale": "zh-CN"
}
```

- `latitude`／`longitude` **要么都给，要么都不给**（只给一个 ⇒ ⇒ 400，不猜）。
- `timezone`／`locale` 是**弱信号**兜底（给了才会用）。

响应 200：

```json
{
  "determined": true,
  "iso2": "FR",
  "iso3": "FRA",
  "name_en": "France",
  "name_zh": "法国",
  "continent": "Europe",
  "confidence": "high",
  "evidence": [{"source": "coordinate", "detail": "坐标 (48.8566, 2.3522) 落在 法国（FR）的边界多边形内；离最近的他国边界约 90 公里"}],
  "distance_to_border_km": 90.18,
  "dataset_version": "natural-earth-10m-admin0/0.1.0",
  "offline": true,
  "attribution": "Country boundaries: Natural Earth (public domain) …"
}
```

- `confidence` ∈ `high` ／ `medium` ／ `low` ／ `undetermined`。
- `determined: false` ⇒ ⇒ **调用方必须说「判不了」**。
- 错误：坐标越界 ⇒ **400**；只给一个坐标 ⇒ **400**；内嵌资产不可用 ⇒ **500**。

## 9. agent 工具契约

| 项 | 值 |
|---|---|
| 注册表全名 | `geo:detect_country` |
| **模型看到的裸名** | `detect_country`（`bare_tool_name` 取最后一段 ⇒ ⇒ 白名单写裸名） |
| provider kind | `local`（**新增**的一档：数据编译进产物，既不是 MCP 也不是设备工具） |
| user_only | 否（只读） |
| description | 离线判定经纬度落在哪个国家（**内置 Natural Earth 10m 边界表，简化容差 0.002°**）；坐标优先，时区／locale 只是弱信号；判不出就返回 determined=false，不要自己编一个国家 |

输入 schema：

```json
{
  "type": "object",
  "properties": {
    "latitude":  {"type": "number"},
    "longitude": {"type": "number"},
    "timezone":  {"type": "string"},
    "locale":    {"type": "string"}
  },
  "required": []
}
```

输出：与 `8` 的响应**同一套字段**（少一个 `attribution`）⇒ ⇒ **工具不会说一套话、接口说另一套**。

## 10. 失败模式与兜底口径

| 情形 | 口径 |
|---|---|
| 坐标越界 | **400**（不猜、不截断） |
| 只给半个坐标 | **400** |
| 坐标在公海 | `determined: false`、`confidence: undetermined`、依据写明「不在任何国家」 |
| 坐标在多边形外但离某国 ≤ 25 km | 判成那个国家、**`low`**、依据写明「**推断**（数据集分辨率所致）」 |
| 坐标离边界 < 5 km | **`low`**（简化误差可能跨界） |
| 没有坐标，只有时区 | 弱信号 ⇒ **`low`**，依据写明「一个时区可能跨几个国家」 |
| 没有坐标，只有 locale | 弱信号 ⇒ **`low`**，依据写明「区域码是**格式区域**，不是定位结果」 |
| 什么信号都没有 | **`determined: false`** —— 不许拿界面语言冒充国家 |

## 11. 实跑读数（主机级，2026-12-11）

**数据体积**：`country_index.bin` **1,552,574 B**（1.48 MiB）＋ `tz_index.bin` **5,814 B**
⇒ ⇒ **合计 1,558,388 B**；判定侧 Rust 源码 **48,794 B**（4 个文件）。

⚠️ **换档的代价（实测，不是估的）** —— 容差 0.005° ⇒ 0.002° ⇒ ⇒ 索引 **1.07 → 1.48 MiB（+38%）**
⇒ ⇒ 判定**均值 0.1500 → ≈0.20 ms（≈1.35×，空载机四跑）** ⇒ ⇒ **判定结论不变**（同一批真实点判定逐字相同，
只有「斯特拉斯堡离他国边界」从 0.71 km 变成 0.67 km）⇒ ⇒ **换来的是边界更贴地**（简化误差更小）。

**判定延迟**（release，20,000 个全球随机坐标，机器级）：

| 指标 | 读数（**空载机**四跑） |
|---|---|
| 首次调用（**含索引解析**） | **6.740 ／ 7.290 ／ 6.851 ms** |
| 平均 | **0.2032 ／ 0.2026 ／ 0.2185 ／ 0.1921 ms** |
| p50 | **0.1388 ／ 0.1391 ／ 0.1509 ／ 0.1327 ms** |
| p90 | **0.4933 ／ 0.4980 ／ 0.5279 ／ 0.4716 ms** |
| p99 | **0.9461 ／ 0.9454 ／ 1.0238 ／ 0.8688 ms** |
| p999 | **1.3579 ／ 1.2624 ／ 1.5742 ／ 1.1016 ms** |
| max | **3.1750 ／ 2.0380 ／ 5.0812 ／ 1.8554 ms** |
| 命中率（落在某个国家内） | **7,482 / 20,000 ＝ 37.4%**（四跑逐字一致） |

⚠️ **延迟读数必须空载测** —— 中途有两跑（均值 **0.3146 ／ 0.2788 ms**、p999 **13.98 ／ 8.10 ms**、
max **34.35 ／ 20.40 ms**）是在**后台那次 24 分钟 cargo 编译仍在跑**时测的 ⇒ ⇒ 机器负载把读数
抬高了**一个量级** ⇒ ⇒ 上表只取**空载**四跑 ⇒ ⇒ 「均值 ≈0.20 ms」才是这台机器上的真实档位。

真实点（北京 0.4344 ms／东京 0.1910 ms／巴黎 0.5111 ms／纽约 0.6246 ms／悉尼 0.0437 ms／
圣保罗 0.0709 ms／开普敦 0.1347 ms／斯特拉斯堡 0.5118 ms／大西洋中间 0.1400 ms）。

**命中对照**：

| 点 | 判定 | 置信度 | 到最近他国边界 |
|---|---|---|---|
| 巴黎（48.8566, 2.3522） | FR 法国 | high | 90.18 km |
| 北京（39.9042, 116.4074） | CN 中华人民共和国 | high | 506.97 km |
| 东京（35.6762, 139.6503） | JP 日本 | high | 2,472.34 km |
| 纽约（40.7128, -74.0060） | US 美国 | high | 447.34 km |
| 斯特拉斯堡（48.5734, 7.7521） | FR 法国 | **low** | **0.67 km** |
| 日内瓦（46.2276, 6.1372） | CH 瑞士 | low | 3.90 km |
| 亚琛（50.7753, 6.0839） | DE 德国 | medium | 6.84 km |
| 迈阿密（25.7617, -80.1918） | US 美国 | **low（推断）** | 0.38 km |
| 大西洋中间（0, 0） | **判不了** | undetermined | — |
| 北极（89.9, 0） | **判不了** | undetermined | — |
| 麦克默多（-77.8463, 166.6686） | AQ 南极洲 | high | 330.00 km |

**断网可判**：**物理禁网没测到**（本机没有管理员权限改防火墙 ⇒ ⇒ 造不出那个读数）。
⇒ ⇒ 改用**结构级事实**代替，并由单测钉住：
① `geo-country` 这个 crate **零依赖**（`[dependencies]` 是空的）⇒ ⇒ 没有 HTTP 栈、没有 socket、没有 TLS；
② 判定路径的源码里**不许出现** `reqwest`／`TcpStream`／`std::net`／`std::fs::`（单测逐个字符串查）；
③ 数据集是 `include_bytes!` 的**编译期常量** ⇒ ⇒ 运行时零文件读。
⇒ ⇒ 「判定路径在**结构上**不可能联网」——这比「断网跑了一次」更强，但**不等于**真机断网演练。

**单测**：`geo-country` **29/29 绿**（命中／边界／贴边／海上／无坐标／越界／多边形外／时区／locale／
南极／零依赖／无网络调用／资产内嵌）。

**变异级证据**（改坏一处 ⇒ ⇒ 对应判据当场红、其余照绿；复原后 sha256 逐字一致）：

| 变异 | 红了的判据 | 其余 |
|---|---|---|
| 高置信度阈值 25 km → 400 km | 3 条「high」判据（巴黎／远离边界／坐标优先） | 其余全绿 |
| 中置信度阈值 5 km → 0.5 km | 1 条（贴边 ⇒ 降级） | 其余全绿 |
| 关掉「贴边推断」兜底（25 km → 0） | 1 条（海面近岸 ⇒ 推断） | 其余全绿 |
| 坐标命中后仍走时区兜底 | 1 条（坐标优先） | 其余全绿 |
| 生成器读错时区列（第 2 列 ＝ 坐标） | 2 条（时区相关） | 其余全绿 |

**换档后复跑（10m／0.002°，clean 构建）**：上表里最关键的两条在**新索引**上重跑 ⇒ ⇒ **红 3**
（高置信度阈值 25→400 km：巴黎／远离边界／坐标优先）｜**红 1**（关掉贴边推断兜底：海面近岸 ⇒ 推断）
⇒ ⇒ 复原后 **29/29 绿**、`lookup.rs` sha256 **逐字一致** ⇒ ⇒ **尺子在新档位仍有牙**。

⚠️ **「红」有两个读数：「尺子咬到了」与「构建陈旧」** —— 变异复原后重跑，有一条判据**假红**
（「海面近岸 ⇒ 推断」）⇒ ⇒ 查下去是 **cargo 的指纹没把「源码 ＋ 资产复原」当成变更**
（`include_bytes!` 的资产 mtime 没变）⇒ ⇒ `cargo clean -p geo-country` 后**立刻 29/29 绿**
⇒ ⇒ ⇒ **纪律：判据红了先 `clean` 再下结论**，否则会把「构建陈旧」读成「产品真错」。

## 12. 移动端接入（Dart 侧，2026-12-11 追加）

**用户逐字**：「移动端也要接」⇒ ⇒ 这一族（坐标 ⇒ 国家）**两端都有调用口**了。

### 12.1 落点（**不进 APK 的那一半**）

| 件 | 位置 | 作用 |
|---|---|---|
| `TelencephalonClient.detectCountry()` | `shadow-mobile/lib/services/telencephalon/telencephalon_client.dart` | **客户端方法** —— 走既有 `_post()` ⇒ ⇒ 读门凭据（`X-Shadow-Key`／`X-Admin-Token`）**自动带上** |
| `GeoCountryClient` | `shadow-mobile/lib/services/location/geo_country_client.dart`（**新**） | **封装** —— `GeoCountryResult`／`GeoEvidence`／`GeoCountryException` ＋ 三个入口 |
| 端点对照表 | `scripts/client-endpoint-map.txt`（**新登记一行**） | 移动端调用点 ↔ 端脑路由对齐 |

⚠️ **移动端**不内置**边界表**、**不内置**判定算子** ⇒ ⇒ 数据集与算子仍然只在大脑侧产物里
⇒ ⇒ APK 体积**零增长**（这一刀移动端新增 Dart 源码 **≈ 7 KB**）。

⚠️ **移动端**不新增**客户端工具**（不注册 `detect_country` 到 `client_tool_registry.dart`）⇒ ⇒
跨端工具一致性闸**不受影响**（这一族是**端脑侧**工具，两端模型看到的都是它）。

### 12.2 三个入口（强弱信号分档）

| 方法 | 信号 | 权限 | 置信度 | 备注 |
|---|---|---|---|---|
| `countryForCoordinates(latitude, longitude)` | **坐标（强）** | **零**（坐标由调用方给，本方法**不碰定位**、不申请权限） | 端脑给（high／medium／low） | 判定本体在大脑侧 |
| `countryForDeviceLocale()` | **区域码（弱）** | 零 | **必 low** | 读 `PlatformDispatcher.instance.locale.countryCode`；**没有区域码 ⇒ 直接抛「判不了」**，一个请求都不发 |
| `countryForTimeZone(timeZone)` | **IANA 时区名（弱）** | 零 | **必 low** | 一个时区可能跨几国 ⇒ ⇒ 端脑只在唯一对应一国时给结论 |

⚠️ **弱信号那一路不许偷偷带坐标**（单测钉住：`locale`／`timezone` 两路的 body 里**不许**出现
`latitude`／`longitude`）⇒ ⇒ 「坐标优先」在客户端这层也是**承重的**。

⚠️ **失败要说真话** —— 端脑这一跳失败（4xx／5xx／网络错）⇒ ⇒ 抛
`GeoCountryException`（**带 HTTP 状态码**）⇒ ⇒ **不许**静默降级成「判定为空」
⇒ ⇒ 否则界面会把「没问成」画成「没判定出来」。

⚠️ **判不了 ≠ 失败** —— 端脑答 `determined: false` ⇒ ⇒ 这是**正常回答**（不抛错）⇒ ⇒
调用方拿到 `GeoCountryResult(determined: false)` ⇒ ⇒ 必须把「判不了」说出来。

### 12.3 移动端读数（主机级，2026-12-11）

| 级 | 手段 | 读数 |
|---|---|---|
| 判据级 | `flutter test test/unit/geo_country_client_test.dart` | **6/6 绿**（EXIT=0） |
| 编译级 | `dart analyze`（两个改动文件） | **零 error／零 warning**；新码**零 issue**（另有 5 条**既有** info 在 `telencephalon_client.dart` 的老行上，与本刀无关） |
| 闸级（父仓） | `check-client-endpoint-map`（指端脑工作树） | **EXIT=0**（新调用点与新路由对齐） |
| 闸级（父仓） | `check-provider-admin-headers` | **EXIT=0** —— 新调用点读成「**条件递**」（`_headers()` 的钥匙**挂在条件里**）⇒ ⇒ 与移动端其余 106 处同形 ⇒ ⇒ **不算绿**（可达性是另一刀） |
| 闸级（父仓） | `check-client-tools` | **EXIT=0**（两端工具集没变 ⇒ ⇒ 跨端一致性不受影响） |
| 真机级 | **未测到** | 手机上没跑过这一跳（本刀只动了 Dart 侧调用口，**没接 UI**） |

**变异级证据**（改坏一处 ⇒ ⇒ **恰好一条判据红、其余照绿**；复原后 sha256 逐字一致）：

| 变异 | 红了的判据 | 其余 |
|---|---|---|
| `hasCountry` 恒真（判不了也说有国家） | 1 条（「判不了 ⇒ 如实说判不了」） | 其余全绿 |
| locale 路**偷偷带坐标** | 1 条（「弱信号那一路 body 里只有 locale」） | 其余全绿 |
| 失败**静默降级**（吞掉异常返 `determined:false`） | 1 条（「失败要说真话」） | 其余全绿 |

### 12.4 移动端既有形状取证（**已提交** vs **在飞面**）

⚠️ **口径**：下表的「已提交」＝ **工作树 `HEAD`（`2b6ab159`）里的 `git show HEAD:` 读数**；
「在飞面」＝ **父仓主检出的未提交改动**（`git status` 报 M／??）⇒ ⇒ **不在 master 里**
⇒ ⇒ 本刀**只描述已提交行为**，在飞面那一半**只当背景**。

| 面 | 已提交行为（`HEAD`） | 在飞面（主检出未提交，本刀不碰） |
|---|---|---|
| **端脑客户端** | `lib/services/telencephalon/telencephalon_client.dart`：`setApiKey`（:894）／`setAdminToken`（:896）／`_headers()`（:911，**读门两把钥匙**：`X-Shadow-Key` ＋ `X-Admin-Token`，**空串绝不塞**）／`_post()`（:1077）／`defaultTelencephalonClient`（:3233） | — |
| **凭据注入** | `lib/providers/telencephalon_provider.dart`：`_client = client ?? defaultTelencephalonClient`（:130）⇒ ⇒ **全局那一个**；配置面把 admin token ＋ 影子锁 `setApiKey`（:157-166）；内嵌端脑接管时 **先设钥匙再改地址**（:176-188）；放手时放回**外部端脑**那把（:226-240） | — |
| **钥匙的来源** | `android/.../HostSecrets.kt`：`shadow.key`（:23）／`admin.key`（:26）—— **宿主生成、客户端同一把敲门** | — |
| **定位能力** | ⚠️ **零** —— `HEAD` 的 `AndroidManifest.xml` **没有** `ACCESS_COARSE_LOCATION`；`DeviceDataBridge.kt` **没有** location 能力；`lib/services/location/` **不在树里** | 主检出未提交：`AndroidManifest.xml:11` 加 `ACCESS_COARSE_LOCATION`；`DeviceDataBridge.kt` 加 `Capability.LOCATION`（:85）／`getCurrentLocation`（:476、:516）／`requiredPermissions`（:667）；`lib/services/location/reverse_geocode_client.dart`（**未跟踪新文件**）；`client_tool_registry.dart:1083` 加 `get_current_location` 工具 |
| **时区** | Kotlin 层 `TimeZone.getDefault().id` **可读**，但**只喂日历**（`DeviceDataBridge.kt:642` 写 `EVENT_TIMEZONE`）⇒ ⇒ **Dart 层零出口** | — |
| **客户端工具注册表** | `lib/services/client_tools/client_tool_registry.dart` 共 **29 个**工具（`buildMobileClientTools`，:690 起）—— **没有**国家判定这一档 | 主检出未提交加了 `get_current_location` |

⇒ ⇒ **两个关键结论**：
① **已提交的移动端没有定位** ⇒ ⇒ 本刀的 `countryForCoordinates(latitude, longitude)` **坐标由调用方给**，
   本方法**不碰定位、不申请权限** ⇒ ⇒ 不依赖在飞面那一半；
② **已提交的 Dart 层没有时区出口** ⇒ ⇒ `countryForTimeZone(timeZone)` 的时区名**也是调用方给**。

### 12.5 最小改动清单与阻塞项

**已落（本刀，工作树内）**：

| # | 改动 | 文件 |
|---|---|---|
| 1 | **客户端方法** | `lib/services/telencephalon/telencephalon_client.dart`（`detectCountry()`，走既有 `_post()` ⇒ ⇒ 读门凭据**自动带上**） |
| 2 | **封装** | `lib/services/location/geo_country_client.dart`（**新**：`GeoCountryResult`／`GeoEvidence`／`GeoCountryException` ＋ 三个入口） |
| 3 | **判据** | `test/unit/geo_country_client_test.dart`（**新**，6 条） |
| 4 | **端点表** | `scripts/client-endpoint-map.txt`（**新登记一行**） |
| 5 | **文档** | 本文件 §12 |

**阻塞项（逐条落到移动端 Dart 侧的具体面）**：

| # | 阻塞 | 卡在哪一面 | 归属 |
|---|---|---|---|
| ❶ | **界面那一格没接** | 本刀**只做调用口**（客户端方法 ＋ 封装）⇒ ⇒ 没有 widget、没有路由、没有 l10n 键 ⇒ ⇒ 手机上**看不到**国家判定 | **另一刀**（要动 `lib/widgets/**` ＋ `lib/l10n/*.arb` ＋ `flutter gen-l10n`） |
| ❷ | **坐标从哪来没有已提交来源** | 已提交的移动端**零定位**（见 12.4）⇒ ⇒ **宿主侧那一段已补**（`DeviceCountryService`，见 `12.6`）⇒ ⇒ 但**平台那一半**（Kotlin 定位桥 ＋ 权限 ＋ manifest）仍在在飞面 ⇒ ⇒ 真机路径**还没跑过** | **主检出在飞面**（`get_current_location`／`reverse_geocode_client.dart` **不在 master**）⇒ ⇒ 本刀**不碰** |
| ❸ | **时区没有 Dart 出口** | `countryForTimeZone()` 要调用方给 IANA 名 ⇒ ⇒ 已提交的 Kotlin 层**只把时区喂日历** | 要新开一个原生出口 ⇒ ⇒ **另一刀** |
| ❹ | **端脑侧那个工具**已注册（`geo:detect_country`）⇒ ⇒ **模型在手机上就能直接调它** —— 不经过本刀的 Dart 封装 | 端脑仓工作树 `44e2f3e`（已提交，未推远端） | 无阻塞 |
| ❺ | **真机级未测到** | 手机上没跑过这一跳（本机无设备链路读数） | **未测到** |

### 12.6 宿主侧闭环接线（坐标 ⇒ 国家，本刀追加）

**用户逐字**：「把移动端定位坐标接入 detectCountry，完成国家判定闭环」

**落点**：`lib/services/location/device_country_service.dart`（**新**）
⇒ ⇒ `DeviceCountryService.currentCountry()` = **读设备坐标** ⇒ ⇒ **问端脑**
`POST /shadow/v1/geo/country` ⇒ ⇒ **国家（含置信度与依据）**。
⚠️ **端脑侧零改动**（路由与工具已具备）⇒ ⇒ 这一段**纯宿主侧** ⇒ ⇒ APK 体积零增长。

**线协议（与原生桥一字不差，不许另起名字）**：
通道 `com.ibloc.shadow/device_data` ＋ 方法 `getCurrentLocation` ⇒ ⇒ 回
`{ latitude, longitude, accuracyMeters, timestampMs, provider, stale }`；
错误码 `PERMISSION_DENIED` ／ `LOCATION_UNAVAILABLE`。
⚠️ `stale = true` ⇒ 回的是十分钟内的缓存 ⇒ ⇒ **不许**说成「刚刚定位」。
⚠️ 坐标形状不对／越界 ⇒ ⇒ **报错带真因**（不许拿 `0,0` 顶）。

**三档失败语义（必须分开，混了就等于骗人）**：

| 情形 | 类型 | 处置 |
|---|---|---|
| 原生桥**没有**这个方法（接线缺失） | `DeviceLocationUnsupported` | **抛**（不许被弱信号兜底掩盖 ⇒ ⇒ 「接线漏了」要看得见） |
| 原生**有**、这次没拿到（权限没批／定位关着） | `DeviceLocationUnavailable` | 可退到弱信号（标 low）；`allowWeakFallback: false` ⇒ ⇒ **抛** |
| 端脑这一跳失败 | `GeoCountryException` | **抛**（不许降级成「判定为空」） |
| 端脑答 `determined: false` | **正常回答** | 如实「判不了」（**不抛**） |

**兜底口径**：坐标 ⇒（没有）**格式区域** ⇒（也没有）**IANA 时区** ⇒（也没有）**判不了**。
⚠️ 兜底结果**一律 `low`** ⇒ ⇒ 不许对外说成「用户在某国」。
⚠️ **时区那一路默认不走** —— Dart 层目前**没有**系统时区出口（原生只把时区喂日历）⇒ ⇒ 宁可**不猜**（可注入）。

**接线点（在飞面那一族落地后接上即可）**：
- 模型那一路**已经**能走两跳：在飞面的客户端工具 `get_current_location` 给坐标 ⇒ ⇒ 模型再调端脑工具
  `geo:detect_country`（裸名已在白名单）⇒ ⇒ 国家；
- 想要**一跳**（宿主自己判）⇒ ⇒ 用本刀的 `defaultDeviceCountryService.currentCountry()`。

**读数（主机级，2026-12-11）**：
- `flutter test --no-pub test/unit/device_country_service_test.dart` ⇒ **11/11 绿**（连上一刀那 6 条 ⇒ **17/17**）；
- `dart analyze`（新服务 ＋ 新判据两个文件）⇒ **零 error／零 warning／零 info**（新码零 issue）；
- **变异级**（每处改坏 ⇒ ⇒ 对应判据当场红、其余照绿，复原后 sha256 逐字一致）：
  M1「平台没这个能力」被兜底掩盖 ⇒ ⇒ **红 2**（两条「不许掩盖接线缺失」）；
  M2「端脑失败」静默降级成判不了 ⇒ ⇒ **红 1**（失败要说真话）；
  M3「坐标路」偷偷带 `locale` ⇒ ⇒ **红 1**（坐标优先）；
- ⚠️ **真机级未测到** —— 平台那一半（Kotlin 定位桥 ＋ 权限 ＋ manifest）**仍在主检出的在飞面里**
  ⇒ ⇒ 这一条路径**在真机上还没跑过**（原因：平台那一半未落地）⇒ ⇒ 本刀**不代提交**在飞面。

## 13. 已知缺口与欠项

- **物理禁网读数**：本机无管理员权限 ⇒ ⇒ **未测到**（用结构级事实代替，见 `11）。
- **CI**：本仓／端脑仓都**没推远端** ⇒ ⇒ 这一刀的 CI 读数**没有**。
- **移动端已接 ✅**（见 `12`）—— `TelencephalonClient.detectCountry()` ＋ `GeoCountryClient`
  ＋ 端点表登记 ＋ 6 条单测 ⇒ ⇒ **宿主侧闭环段也接上了 ✅**（`DeviceCountryService`，见 `12.6`）
  ⇒ ⇒ 但**没接 UI**（界面那一格是**另一刀**），
  且**移动端定位链路在主检出的未提交在飞面里**（`reverse_geocode_client.dart`／
  `get_current_location` **不在 master**）⇒ ⇒ 本刀**不碰**它们。
- **端脑仓既有债**：端脑的 **lib 测试目标今天编不过**（`Intent` 非穷尽匹配、`CatalogEntry` 缺字段、
  `phase_a_e2e` 的 FlowError 类型不匹配 —— **与本刀无关**）⇒ ⇒ 本刀的判据单独占一个
  **集成测试目标**（`tests/geo_country_surface.rs`）⇒ ⇒ 今天就能跑。
- **精度档位：已裁决 ✅** —— 取 **10m／0.002°**（1.48 MiB，见 `4` 与 `11`）；**110m（62 KiB 省体积）未取**
  ⇒ ⇒ 代价＝判定均值 0.15 → 0.31 ms（实测，见 `11`）。
- **飞地与争议地区**：按数据集画法判（布辛根判 CH）；要产品口径另议。
- **更新节奏**：Natural Earth 半年一版 ⇒ ⇒ 需要一条「更新内置表」的流程（本刀没做）。

## 14. 怎么验证

| 级 | 手段 | 读数归属 |
|---|---|---|
| 判据级 | `cargo test -p geo-country` | 29/29 绿（主机级） |
| 承载级 | `cargo check -p telencephalon --lib` **EXIT=0**（7m09s）／ `cargo test --test geo_country_surface` **14/14 绿**（11m55s 编完，HTTP 面 ＋ 工具 provider ＋ 白名单三条都在真模块上跑过） | 编译级／承载级（主机级） |
| 宿主级 | `scripts/check-client-endpoint-map.mjs`、`check-door-policy.mjs`、`check-endpoint-matrix.mjs`（都指端脑工作树） | 主机级，三道全绿 |
| 宿主级（移动端） | `flutter test --no-pub test/unit/device_country_service_test.dart`（**11/11**）＋ `test/unit/geo_country_client_test.dart`（**6/6**）＋ `dart analyze`（新码零 issue） | 主机级（**真机未测到**：平台那一半未落地） |
| 真机级 | **未测到**（手机／桌面端真机没跑过这一跳） | — |
