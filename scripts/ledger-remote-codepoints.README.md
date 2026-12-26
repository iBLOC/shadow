# 跨机台账占号预检（`scripts/ledger-remote-codepoints.mjs`）

**只读**读数工具 —— 落笔**之前**跑：把「**各仓远端 master 那一面**」也算进「已占」。

## 为什么有它（2026-12-26 实撞出来的那一族病）

家族台账取号闸（`scripts/check-ledger-codepoint-take.mjs --verify`）的**扫描面**是
**本机**家族根 —— Windows 侧 `C:\Projects\iBLOC`、Ubuntu 侧 `/home/ibloc/Projects`
⇒ ⇒ **两台机互不可见** ⇒ ⇒ 同一轮两台机各取一号 ⇒ ⇒ **撞号**。

2026-12-26 实撞：Ubuntu 侧落 shadow 父仓 **U+3E40（㹀）**（`cfbde756` → GitHub `shadow` master
`7d5a0872`），Windows 侧落 neuron **U+3E40（㹀）**（`4ef1c58` → GitHub `neuron` main）
⇒ ⇒ 同一枚码位被两仓各占一次 ⇒ ⇒ 撞了才靠人工改号收尾。

**治法**：落笔取号之前，除了本机家族根，还要把**各仓远端 master 的 AGENTS.md** 一起算进「已占」。

## 怎么用

```bash
# 候选窗读数（水位＋窗口都由官方口径 `nextCandidates` 给）
node scripts/ledger-remote-codepoints.mjs

# 连**本机没检出**的家族仓也纳入已占面（组织面扫描）
node scripts/ledger-remote-codepoints.mjs --org-scan

# 查**指定**的那一枚（落笔自带校验用）
node scripts/ledger-remote-codepoints.mjs --verify U+3E47

# 禁网络（只用本机已 fetch 的对象 ⇒ ⇒ 远端实况看不见 ⇒ ⇒ 那一格**判不了**）
node scripts/ledger-remote-codepoints.mjs --offline

# 机器可读摘要
node scripts/ledger-remote-codepoints.mjs --json
```

**落笔之前的那一遍才作数**（取号与落笔之间有窗口 ⇒ ⇒ 那一遍的读数几分钟后就不作数了）。

## 退出码

| 码 | 含义 |
| --- | --- |
| **0** | 候选窗里**有**双零可取的号 |
| **1** | 窗内**没有**双零可取的号（要换号） |
| **2** | **判不了**（负控零命中 ／ 水位读不出 ／ 远端面有盲区） |

## 读数怎么看

- **双零才算真空闲**（字形命中 0 ＋ 码位串命中 0）⇒ ⇒ **占用即占号，预留也是占号**。
- **负控必带** ⇒ ⇒ 负控（默认＝水位那一枚）**必须非零** ⇒ ⇒ 否则报「判不了」（退出码 2）
  ⇒ ⇒ 「真空闲」是**假读数**时，不许放行。
- **计数一律字面 split（禁正则）** —— 落盘链路会吃掉一级反斜杠 ⇒ ⇒ 正则会静悄悄扫空。
- **「本机追踪引用陈旧」那一行** ⇒ ⇒ 本机看到的远端比远端实况**旧** ⇒ ⇒ 以远端实况为准。
- **盲区** ＝ 远端那一本账本**读不到** ⇒ ⇒ 按保守口径**当已占** ⇒ ⇒ 那一格**判不了**。

## 撞号了怎么办（既有规矩：**后占者改号**）

1. **后占者**取当前水位之上窗内**最高**的一枚双零号；
2. 旧号在正文里**只以裸号出现、不带字形**（闸按「退役」放行）；
3. **删除声明独占一行**写在提交信息里；
4. 改号后以**快进**一条 ref、**零 force** 推回默认分支。

## 它**不做**什么（边界）

- **不许** fetch ／ pull ／ checkout ／ push；
- **不许**改任何仓的 remote 配置或 gitconfig；
- **不许**写任何仓（一个字都不写）⇒ ⇒ 只往 stdout 印读数；
- **不是闸** ⇒ ⇒ 文件名**不带 `check-` 前缀** ⇒ ⇒ 纪律闸不把它当闸治理
  ⇒ ⇒ 不产生任何新增纪律红。
