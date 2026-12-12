# 真机判据：「影」的**关键词唤醒权重**真的随包到了设备上（原生这一刀）。
#
# ## 这一刀要证明的是什么
#
# 用户逐字：「kws权重可以直接内置在app里这样就不用用户下载了」
# ⇒ ⇒ 「内置」的兑现**不是**清单上写一行、也不是发行脚本里加一个 --only
# ⇒ ⇒ 而是**设备上那一份字节**真在 App 的私有目录里 ⇒ ⇒ **用户零配置**。
#
# ## 清单加了「语言」这一维之后，尺子也得跟着长
#
# ⚠️⚠️ **尺子不许禁止纪律允许的事** —— 清单现在允许**一个渠道带多族（多语言）**
# ⇒ ⇒ 而只认**一个**族的尺子 ⇒ ⇒ 加一族英文权重 ⇒ ⇒ 它会直接 exit 2
# ⇒ ⇒ （「KWS 那几件不在同一个家族目录里」）⇒ ⇒ 那不是产品坏了，是**尺子过期了**
# ⇒ ⇒ ⇒ 这一版改成**按族通用**：每一族各验一遍 ＋ 设备上的族集合必须
# ⇒ ⇒ **不多不少**（少了＝没装；多了＝装了个没登记的）。
#
# ## 三类读数必须**分开报**
#
# 1. **权重在不在**（filesDir/models/kws/<family>/）—— 承重那一格。
# 2. **字节对不对**（设备上的 sha256 vs 清单里钉的那一份）—— 承重那一格。
# 3. **大脑认不认**（neuron 的 boot 扫盘有没有把它登记上）—— 这一格要**新的
#    .so**（带 KWS 那条腿的 libencephalon.so）⇒ ⇒ 旧 .so ⇒ ⇒ 这一格是红的
#    ⇒ ⇒ **不许拿「权重在盘上」冒充「引擎在跑」**。
#
# ## 退出码
#
# 0 = 全绿 ｜ 1 = 有红 ｜ **2 = 判不了**（设备不在 / 影没装 / 不是 debug 包 /
# 日志读不到）⇒ ⇒ 「判不了」与「判红」必须**不同码**。
param(
    # adb 设备序号；留空 => 取第一台在线设备。
    [string]$Device = "",
    [string]$Package = "com.ibloc.shadow",
    # 引擎那一格打在哪一族（**族目录名**＝目录名，也是 neuron 那边的模型 id）。
    # 留空 => 自动选（先按 -ExpectWord 找；找不到且只有一族 ⇒ ⇒ 选那一族）。
    [string]$Family = "",
    # 期望的那个唤醒词（留空 => 从设备上的词表读出来）。
    [string]$ExpectWord = "",
    # 等 App 进前台的秒数。
    [int]$TimeoutSec = 120,
    # 一段**已知内容**的音频（宿主上的 wav）—— 打给设备上的 KWS 端点用。
    # ⚠️ **不给 ⇒ ⇒ 「引擎在设备上真能检出」那一格判不了**（不是红）。
    [string]$Audio = "",
    # 负控音频（里面**没有**唤醒词）—— 给了就多跑一条负控。
    [string]$NegativeAudio = ""
)

$ErrorActionPreference = "Stop"

$script:Pass = 0
$script:Fail = 0

function Say([string]$text) { Write-Output $text }

function Check([string]$name, [bool]$pass, [string]$detail) {
    if ($pass) {
        $script:Pass++
        Say ("  [PASS] " + $name + " -- " + $detail)
    } else {
        $script:Fail++
        Say ("  [FAIL] " + $name + " -- " + $detail)
    }
}

function Note([string]$name, [string]$detail) {
    Say ("  [STATE] " + $name + " -- " + $detail)
}

# ⚠️ **函数名不许叫 Adb** —— PowerShell 的命令解析**不区分大小写**
# => => 函数 Adb 会把命令 adb **自己**叫起来 => => 无限递归。
function Invoke-Adb([string[]]$argv) {
    $out = & adb -s $Device @argv 2>&1 | Out-String
    return $out
}

function Flat([string]$s) { return ($s -replace "\s+", " ").Trim() }

# ---- 清单（唯一真相）：每一件出厂字节的 sha256 ----
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$manifestPath = Join-Path $repoRoot "scripts\neuron-bundled-models.json"
if (-not (Test-Path $manifestPath)) {
    Say ("判不了：读不到 " + $manifestPath + "（退出码 2）")
    exit 2
}
$manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
$kwsModels = @($manifest.models | Where-Object { $_.feature -eq "kws" })
if ($kwsModels.Count -eq 0) {
    Say "判不了：清单里没有 feature=kws 的权重（退出码 2）"
    exit 2
}

# ---- 按**族**分组（一族＝一种语言的建模单元） ------------------------
# ⚠️ **不许再假设「只有一族」** —— 清单允许一个渠道带多族（多语言）⇒ ⇒
# ⇒ ⇒ 尺子必须按族通用，否则加一族就会把尺子自己变成禁令。
$families = @()
foreach ($g in ($kwsModels | Group-Object { $_.family_dir })) {
    $dir = ($g.Name -replace '\\', '/')
    if ([string]::IsNullOrWhiteSpace($dir)) {
        Say "判不了：清单里有 KWS 条目没写 family_dir（退出码 2）"
        exit 2
    }
    $ms = @($g.Group)
    $langs = @($ms | ForEach-Object { $_.lang } | Sort-Object -Unique)
    $families += [pscustomobject]@{
        dir = $dir
        name = (Split-Path -Leaf $dir)
        models = $ms
        names = @($ms | ForEach-Object { Split-Path -Leaf $_.file })
        lang = $(if ($langs.Count -eq 1) { $langs[0] } else { "" })
        keywordFile = ($ms | Where-Object { $_.file -like "*keywords.txt" } | Select-Object -First 1)
    }
}
# ⚠️ **一族只许一种语言** —— 清单自相矛盾 ⇒ ⇒ 那是**判不了**（不是红：
# ⇒ ⇒ 红是「产品坏了」，这里是「尺子读的东西自己跟自己打架」）。
foreach ($f in $families) {
    if ([string]::IsNullOrWhiteSpace($f.lang)) {
        Say ("判不了：族 " + $f.name + " 的语言不是一种（清单自相矛盾）（退出码 2）")
        exit 2
    }
}
# ⚠️ **设备上的路径必须是 POSIX 斜杠** —— Split-Path 在 Windows 上给的是
# ⇒ ⇒ "models\kws\..." ⇒ ⇒ adb shell 那条 ls 收到反斜杠 ⇒ ⇒ 「No such file
# ⇒ ⇒ or directory」⇒ ⇒ **假红**（红的**原因不对** ⇒ ⇒ 那不是产品坏了，
# ⇒ ⇒ 是探针自己的路径写错了）⇒ ⇒ ⇒ 这里统一换成正斜杠。
$deviceRoot = "files/models/kws"
Say ("KWS 族：" + $families.Count + " 个（" + (($families | ForEach-Object { $_.name + "(" + $_.lang + ")" }) -join " ／ ") + "）")
Say ("设备上的族根：" + $deviceRoot)

# -- 1. 设备在不在 ----------------------------------------------
if ([string]::IsNullOrWhiteSpace($Device)) {
    $online = @(adb devices | Select-String "device$" | ForEach-Object { ($_ -split "\s+")[0] })
    if ($online.Count -eq 0) {
        Say "判不了：没有在线的 adb 设备（退出码 2）"
        exit 2
    }
    $Device = $online[0]
}
$state = (Invoke-Adb @("get-state")).Trim()
if ($state -ne "device") {
    Say ("判不了：设备 " + $Device + " 不在线（get-state = " + $state + "）（退出码 2）")
    exit 2
}
Say ("设备：" + $Device)

# -- 2. 影装没装 ----------------------------------------------
$pkgDump = Invoke-Adb @("shell", "dumpsys", "package", $Package)
if ($pkgDump -notmatch [regex]::Escape($Package)) {
    Say ("判不了：设备上没有 " + $Package + "（先装上去再看）（退出码 2）")
    exit 2
}

# -- 3. 把 App 拉起来（安装面那一刀在启动时跑） ------------------
# ⚠️ **必须先 force-stop** —— 拷贝只发生在**大脑启动**那一次（Kotlin 的平台通道
#    「start」处理器）⇒ ⇒ App 已经在跑 ⇒ ⇒ 「am start」只是回到前台 ⇒ ⇒ 拷贝
#    **不会再跑** ⇒ ⇒ 「等在位」永远等不到 ⇒ ⇒ **假红**（红的**原因不对**）。
#    ⇒ ⇒ 这里先 force-stop 再 start ⇒ ⇒ 每次探针都从**冷启动**开始。
$component = $Package + "/.MainActivity"
Invoke-Adb @("shell", "am", "force-stop", $Package) | Out-Null
Start-Sleep -Seconds 1
Invoke-Adb @("shell", "am", "start", "-n", $component) | Out-Null
$top = ""
for ($i = 0; $i -lt $TimeoutSec; $i++) {
    $top = Invoke-Adb @("shell", "dumpsys", "activity", "activities")
    if ($top -match "topResumedActivity=.*com\.ibloc\.shadow/\.MainActivity") { break }
    Start-Sleep -Seconds 1
}
if ($top -notmatch "topResumedActivity=.*com\.ibloc\.shadow/\.MainActivity") {
    # ⚠️ **「判不了」要说清**为什么 —— 真机实测踩到（2026-12-09）：**全新安装**
    #    会弹**系统授权**（`GrantPermissionsActivity`）⇒ ⇒ 它顶在前台 ⇒ ⇒
    #    `MainActivity` 不是 topResumedActivity ⇒ ⇒ 只说「没进前台」⇒ ⇒ 看不出
    #    「授权弹窗把它顶了」⇒ ⇒ ⇒ **判不了要说原因**（不是红，也不是「没起来」）。
    $who = ""
    if ($top -match "topResumedActivity=.*?([\w\.]+/[\w\.]+)") { $who = $Matches[1] }
    if ($who -match "permissioncontroller") {
        Say ("判不了：系统授权弹窗顶在前台（" + $who + "）⇒ ⇒ 这一格量不了 —— 授完权限再跑（退出码 2）")
    } else {
        Say ("判不了：MainActivity 没进前台（当前前台：" + $who + "）⇒ ⇒ 这一格量不了（退出码 2）")
    }
    exit 2
}
Note "前台" "MainActivity 已在前台（冷启动）"

# -- 4. 私有目录读得到吗（run-as 只有 debug 包才行） -------------
$rootLs = Invoke-Adb @("shell", "run-as", $Package, "ls", $deviceRoot)
if ($rootLs -match "run-as|Package .* is not debuggable|not debuggable") {
    Say ("判不了：run-as 读不了 " + $Package + " 的私有目录（不是 debug 包）（退出码 2）")
    exit 2
}

# -- 5. 设备上的族集合 == 清单里的族集合（**不多不少**） ----------
# ⚠️ 这一格是「枚举」那一刀的**承重读数**：安装面是**枚举家族根**的 ⇒ ⇒
# ⇒ ⇒ 设备上的族**集合**必须正好等于清单里的族集合 ⇒ ⇒ 多了＝装了个没登记的，
# ⇒ ⇒ 少了＝没装上 ⇒ ⇒ 两个方向都红。
#
# ⚠️⚠️ **这一格必须等拷贝跑完再看** —— 真机实测踩到（2026-12-09，第 2 次）：
#    它原本排在「等在位」**之前** ⇒ ⇒ 那时候族目录还没建出来 ⇒ ⇒ 报「缺：…」
# ⇒ ⇒ **假红**（红的**原因不对** ⇒ ⇒ 不是产品坏了，是尺子查得太早）⇒ ⇒
# ⇒ ⇒ ⇒ 它现在挪到**每一族都等到在位之后**再跑（第 6 段末尾调用）。
function Check-FamilySet() {
    $rootLsNow = Invoke-Adb @("shell", "run-as", $Package, "ls", $deviceRoot)
    $deviceFamilies = @()
    foreach ($line in ($rootLsNow -split ([char]10))) {
        $t = $line.Trim()
        if ($t -and $t -notmatch "No such file" -and $t -notmatch ":") { $deviceFamilies += $t }
    }
    $wantFamilies = @($families | ForEach-Object { $_.name } | Sort-Object)
    $gotFamilies = @($deviceFamilies | Sort-Object)
    $missingFamilies = @($wantFamilies | Where-Object { $gotFamilies -notcontains $_ })
    $extraFamilies = @($gotFamilies | Where-Object { $wantFamilies -notcontains $_ })
    $missingText = $(if ($missingFamilies.Count -eq 0) { "无" } else { $missingFamilies -join "，" })
    $extraText = $(if ($extraFamilies.Count -eq 0) { "无" } else { $extraFamilies -join "，" })
    Check ("设备上的 KWS 族集合 == 清单（" + $wantFamilies.Count + " 族）") (($missingFamilies.Count -eq 0) -and ($extraFamilies.Count -eq 0)) ("缺：" + $missingText + " ／ 多：" + $extraText + "（清单：" + ($wantFamilies -join "，") + "）")
}

# -- 6. 每一族：字节在不在 ＋ 字节对不对 --------------------------
# ⚠️ **「App 进前台」≠「内置权重装好了」** —— 拷贝跑在**平台通道线程**上
# ⇒ ⇒ 前台那一格过了，拷贝**可能还在跑** ⇒ ⇒ 真机实测踩到（2026-12-09）：
#    19:07:16 才开始拷，而探针在 19:07:1x 就查了 ⇒ ⇒ 「目录是空的」
# ⇒ ⇒ **假红**（红的原因不对 ⇒ ⇒ 那不是产品坏了，是尺子查得太早）。
# ⇒ ⇒ 这里**轮询等**那几件真的在位（到超时为止）⇒ ⇒ 还没在位 ⇒ ⇒ 判红。
foreach ($f in $families) {
    Say ("族 " + $f.name + "（lang=" + $f.lang + "）")
    $haveNames = @()
    $deadline = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $deadline) {
        $lsNow = Invoke-Adb @("shell", "run-as", $Package, "ls", ($deviceRoot + "/" + $f.name))
        $haveNames = @()
        foreach ($n in $f.names) {
            if ($lsNow -match [regex]::Escape($n)) { $haveNames += $n }
        }
        if ($haveNames.Count -eq $f.names.Count) { break }
        Start-Sleep -Seconds 3
    }
    Check ("出厂字节在设备上：" + $f.name) ($haveNames.Count -eq $f.names.Count) ("{0}/{1} 件在位（等 90 秒）" -f $haveNames.Count, $f.names.Count)

    foreach ($m in $f.models) {
        $name = Split-Path -Leaf $m.file
        $shaOut = Flat (Invoke-Adb @("shell", "run-as", $Package, "sha256sum", ($deviceRoot + "/" + $f.name + "/" + $name)))
        if ($shaOut -notmatch "([0-9a-fA-F]{64})") {
            Check ("字节对不对：" + $f.name + "/" + $name) $false ("设备上读不到 sha256（" + $shaOut + "）⇒ ⇒ 这一件没在位")
            continue
        }
        $got = $Matches[1].ToUpper()
        $want = $m.sha256.ToUpper()
        Check ("字节对不对：" + $f.name + "/" + $name) ($got -eq $want) ("设备上 " + $got + " ／ 清单 " + $want + "（" + $m.bytes + " B）")
    }

    # 唤醒词表（引擎建起来必需）
    if ($null -eq $f.keywordFile) {
        Check ("唤醒词表在设备上：" + $f.name) $false "清单里这一族没有产品词表 ⇒ ⇒ 引擎建不起来"
    } else {
        $kwText = Invoke-Adb @("shell", "run-as", $Package, "cat", ($deviceRoot + "/" + $f.name + "/keywords.txt"))
        $flat = Flat $kwText
        # ⚠️⚠️ **不许把「cat 的报错」当成「读到内容」** —— 真机实测踩到（2026-12-09）：
        #    文件不在时 adb 回的是**一行错误文本**（长度 > 0）⇒ ⇒ 「非空即在位」
        #    ⇒ ⇒ **假绿** ⇒ ⇒ 这里必须先看**有没有报错**，再看内容。
        $hasErr = ($flat -match "No such file" -or $flat -match "cat:" -or $flat -match "Permission denied")
        Check ("唤醒词表在设备上：" + $f.name) ((-not $hasErr) -and $flat.Length -gt 0) ("设备上读到：" + $flat)
    }
}

# -- 6b. 族集合对账（**等每一族都在位之后**才判） ----------------
Check-FamilySet

# -- 7. 大脑认不认 —— **用功能面判，不靠日志** ------------------
#
# ⚠️⚠️ **为什么不能看日志** —— 真机实测（2026-12-09）：neuron's boot 扫盘那一行
#    （"auto-registered downloaded kws"）**在设备上根本看不到**（neuron 的
#    eprintln 到不了 logcat）⇒ ⇒ 而「看不到」有两种：**没发生** 与 **看不到**
# ⇒ ⇒ 它们长得**一模一样** ⇒ ⇒ ⇒ 判据必须站在**功能面**那一侧：
#    **直接打设备上那个 KWS 端点**（neuron 的面挂在**大脑那张面**上）⇒ ⇒
#    200 ＋ 命中 ⇒ ⇒ 「权重在 ＋ 引擎建得起来 ＋ 认得这个词」三格一次证完。
$log = Invoke-Adb @("logcat", "-d")
$bm = ($log -split ([char]10)) | Where-Object { $_ -match "BuiltinModels" } | Select-Object -Last 6
if ($bm) {
    foreach ($line in $bm) { Say ("  | " + $line.Trim()) }
    Note "安装面的拷贝日志" "见上面几行（已经在位 ⇒ ⇒ 幂等跳过 ⇒ ⇒ 没有拷贝行也**不代表**没装）"
} else {
    Note "安装面的拷贝日志" "这一轮没有拷贝行（已经在位 ⇒ ⇒ 幂等跳过）"
}

# -- 8. 选一族来打引擎那一格 ------------------------------------
$target = $null
if (-not [string]::IsNullOrWhiteSpace($Family)) {
    $want = ($Family -replace '\\', '/')
    $target = $families | Where-Object { ($_.name -eq $want) -or ($_.dir -eq $want) } | Select-Object -First 1
    if ($null -eq $target) {
        Say ("判不了：-Family " + $Family + " 不在清单里（退出码 2）")
        exit 2
    }
} elseif (-not [string]::IsNullOrWhiteSpace($ExpectWord)) {
    foreach ($f in $families) {
        $kwProbe = Flat (Invoke-Adb @("shell", "run-as", $Package, "cat", ($deviceRoot + "/" + $f.name + "/keywords.txt")))
        if ($kwProbe -match [regex]::Escape($ExpectWord)) { $target = $f; break }
    }
}
if ($null -eq $target -and $families.Count -eq 1) { $target = $families[0] }
if ($null -eq $target) {
    Say ("判不了：多族且说不清引擎那一格打哪一族（给 -Family 或 -ExpectWord）（退出码 2）")
    exit 2
}
Say ("引擎那一格打这一族：" + $target.name + "（lang=" + $target.lang + "）")

if ([string]::IsNullOrWhiteSpace($Audio)) {
    Say ("  [STATE] 引擎在设备上真能检出 —— 没给 -Audio ⇒ ⇒ 这一格**判不了**（不是红）")
} else {
    if (-not (Test-Path $Audio)) {
        Say ("  [STATE] 引擎在设备上真能检出 —— -Audio 指向的文件不存在（" + $Audio + "）⇒ ⇒ 判不了")
    } else {
        # ❶ 大脑那一面的端口（Kotlin 起来时打过日志）。
        $brainPort = ""
        foreach ($line in ($log -split ([char]10))) {
            if ($line -match "Encephalon started on port (\d+)") { $brainPort = $Matches[1] }
        }
        if ([string]::IsNullOrWhiteSpace($brainPort)) {
            Say ("  [STATE] 引擎在设备上真能检出 —— logcat 里读不到大脑的端口 ⇒ ⇒ 判不了")
        } else {
            # ❷ 宿主秘密（App 私有目录里那两份 key）⇒ ⇒ 大脑那张面要它们。
            $sk = (Invoke-Adb @("shell", "run-as", $Package, "cat", "files/shadow.key")).Trim()
            $at = (Invoke-Adb @("shell", "run-as", $Package, "cat", "files/admin.key")).Trim()
            $localPort = 41999
            Invoke-Adb @("forward", ("tcp:" + $localPort), ("tcp:" + $brainPort)) | Out-Null
            # ❸ **期望的那个词** —— 从设备上那份词表读出来（不写死）。
            $deviceKeywords = Flat (Invoke-Adb @("shell", "run-as", $Package, "cat", ($deviceRoot + "/" + $target.name + "/keywords.txt")))
            $expectWord = ""
            if ($deviceKeywords -match "@([^\s]+)") { $expectWord = $Matches[1] }
            if ([string]::IsNullOrWhiteSpace($expectWord)) {
                Say ("  [STATE] 引擎在设备上真能检出 —— 设备上的词表读不出 @ 后面那串 ⇒ ⇒ 判不了")
            } else {
                $resp = (& curl.exe -s -m 120 -X POST -H ("X-Shadow-Key: " + $sk) -H ("X-Admin-Token: " + $at) -F ("file=@" + $Audio) -F ("model=" + $target.name) ("http://127.0.0.1:" + $localPort + "/v1/audio/kws") 2>&1 | Out-String).Trim()
                Say ("  | 设备回话：" + $resp)
                $okHit = ($resp -match '"hits":\s*\[') -and ($resp -match [regex]::Escape($expectWord))
                # ⚠️ **名字要带括号** —— PowerShell 的参数解析会把
                #    "a" + $x + "b" 当成**三个参数** ⇒ ⇒ pass 位收到的是字符串
                #    ⇒ ⇒ 「无法将值 System.String 转换为类型 System.Boolean」。
                Check ("引擎在设备上真能检出「" + $expectWord + "」") $okHit ("设备回话里要有命中且是那个词")
                # ❹ **负控**（给了就跑）：一段**没有**唤醒词的音频 ⇒ ⇒ 不许命中。
                if (-not [string]::IsNullOrWhiteSpace($NegativeAudio) -and (Test-Path $NegativeAudio)) {
                    $neg = (& curl.exe -s -m 120 -X POST -H ("X-Shadow-Key: " + $sk) -H ("X-Admin-Token: " + $at) -F ("file=@" + $NegativeAudio) -F ("model=" + $target.name) ("http://127.0.0.1:" + $localPort + "/v1/audio/kws") 2>&1 | Out-String).Trim()
                    Say ("  | 负控回话：" + $neg)
                    $negHit = ($neg -match '"hits":\s*\[\s*\{')
                    Check "负控：没有唤醒词的那段不许命中" (-not $negHit) ("负控回话里不该有命中项")
                }
            }
        }
    }
}

# -- 9. 收口 ---------------------------------------------------
Say ("真判 " + $script:Pass + " | 红 " + $script:Fail)
if ($script:Fail -gt 0) { exit 1 }
exit 0
