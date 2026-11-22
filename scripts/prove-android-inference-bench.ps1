<#
.SYNOPSIS
    One-shot on-device inference benchmark for the Samsung phone (WiFi adb).

.DESCRIPTION
    What this script does, in order:
      1. Finds the phone's current wireless-debugging port via mDNS
         (the port changes every re-pair; we re-probe each run).
      2. Runs `adb connect <ip>:<port>` and waits for the device.
      3. Dumps device facts (SoC, RAM, QNN/OpenCL/Vulkan vendor libs) into
         bench-results/<timestamp>/device-info.txt - this is the QNN
         feasibility evidence.
      4. Pushes the prepared payload (llama-bench, MNN bench, models) from
         payload/ to /data/local/tmp/bench/ on the phone.
      5. Runs llama-bench (CPU threads 4 and 8) and MNN benchmark/llm_demo
         (CPU / OpenCL / QNN backends as available), capturing stdout.
      6. Pulls all raw outputs back and writes summary.md.

    IMPORTANT: keep the phone screen ON during the run. With the screen off,
    adbd gets suspended and adb stalls (verified on this device 2026-11-18).

    This script is intentionally ASCII-only: Windows PowerShell 5.1 reads
    UTF-8 files without a BOM as ANSI/GBK, and non-ASCII text has already
    corrupted probes on this machine once.

.PARAMETER DeviceIp
    Phone IP on LAN. Default 192.168.31.235 (current Samsung zflod5 address).

.PARAMETER LocalIp
    This machine's WiFi LAN IPv4 used for mDNS multicast membership.
    Default 192.168.31.147. Only needed if mDNS finds nothing.

.PARAMETER PayloadDir
    Directory with prepared push payload. Default: sibling payload/ dir.

.PARAMETER SkipPush / SkipLlama / SkipMnn / ProbeOnly
    Stage switches for reruns.

.EXAMPLE
    pwsh -File prove-android-inference-bench.ps1 -ProbeOnly
#>
param(
    [string]$DeviceIp   = "192.168.31.235",
    [string]$LocalIp    = "192.168.31.147",
    [string]$Serial     = "",
    [string]$PayloadDir = (Join-Path $PSScriptRoot "..\..\bench-tools\android-bench-payload"),
    [string]$ResultsDir = (Join-Path $PSScriptRoot "..\..\bench-tools\android-bench-results"),
    [switch]$ProbeOnly,
    [switch]$SkipPush,
    [switch]$SkipLlama,
    [switch]$SkipMnn
)

$ErrorActionPreference = "Continue"
$adb = "C:\Users\87462\AppData\Local\Android\Sdk\platform-tools\adb.exe"
if (-not (Test-Path $adb)) { Write-Error "adb.exe not found at $adb"; exit 1 }
if (-not (Test-Path $PayloadDir)) { New-Item -ItemType Directory -Force -Path $PayloadDir | Out-Null }
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$runDir = Join-Path $ResultsDir $stamp
New-Item -ItemType Directory -Force -Path $runDir | Out-Null
$transcriptFile = Join-Path $runDir "run.log"

function Log([string]$msg) {
    $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $msg
    Write-Host $line
    Add-Content -Path $transcriptFile -Value $line -Encoding UTF8
}

# ---------------------------------------------------------------------------
# 1. mDNS discovery of the current adb wireless-debugging port.
#    The phone advertises legacy `_adb._tcp` (USB-debugging without TLS
#    pairing) and/or `_adb-tls-connect._tcp`. We send one PTR query per
#    service and parse PTR/SRV/A answers for ~4 seconds.
# ---------------------------------------------------------------------------
function Find-AdbPortViaMdns {
    param([string]$Ip)
    $services = @("_adb._tcp.local", "_adb-tls-connect._tcp.local")
    $found = $null

    try {
        $udp = New-Object System.Net.Sockets.UdpClient(0)
        $localAddr = [System.Net.IPAddress]::Parse($Ip)
        $mcast = [System.Net.IPAddress]::Parse("224.0.0.251")
        $udp.JoinMulticastGroup($mcast, $localAddr) | Out-Null
        $udp.Client.ReceiveTimeout = 4000
        $udp.TTL = 2

        # Build a DNS PTR query per service name (label-length encoded).
        foreach ($svc in $services) {
            $q = New-Object System.Collections.Generic.List[byte]
            $q.AddRange([byte[]](0x00,0x00,0x00,0x00,0x00,0x01,0x00,0x00,0x00,0x00,0x00,0x00))
            foreach ($label in $svc.Split('.')) {
                if ($label.Length -gt 0) {
                    $bytes = [System.Text.Encoding]::ASCII.GetBytes($label)
                    $q.Add([byte]$bytes.Length)
                    $q.AddRange($bytes)
                }
            }
            $q.Add(0x00); $q.AddRange([byte[]](0x00,0x0c)); $q.AddRange([byte[]](0x00,0x01))
            $payloadBytes = $q.ToArray()
            $udp.Send($payloadBytes, $payloadBytes.Length, $mcast, 5353) | Out-Null
        }

        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        while ($sw.ElapsedMilliseconds -lt 4000) {
            try {
                $ep = New-Object System.Net.IPEndPoint([System.Net.IPAddress]::Any, 0)
                $data = $udp.Receive([ref]$ep)
                $text = [System.Text.Encoding]::ASCII.GetString($data)
                # Answers contain "<port>/B9SA...>._adb._tcp.local" style instance names,
                # and SRV records with the target "adb-<port>/<serial>._adb._tcp.local".
                if ($text -match '_adb' -and $data.Length -gt 20) {
                    # Parse answers: skip header+questions, walk records.
                    $off = 12
                    $qd = ($data[4] -shl 8) -bor $data[5]
                    $an = ($data[6] -shl 8) -bor $data[7]
                    for ($i = 0; $i -lt $qd; $i++) {
                        # skip question name (labels until 0)
                        while ($data[$off] -ne 0) { $off += $data[$off] + 1 }
                        $off += 5
                    }
                    for ($i = 0; $i -lt $an; $i++) {
                        # name (skip, handle compression lightly)
                        if (($data[$off] -band 0xC0) -eq 0xC0) { $off += 2 } else {
                            while ($data[$off] -ne 0) { $off += $data[$off] + 1 }
                            $off += 1
                        }
                        $type = ($data[$off] -shl 8) -bor $data[$off+1]; $off += 2
                        $off += 6 # class + ttl
                        $rdlen = ($data[$off] -shl 8) -bor $data[$off+1]; $off += 2
                        if ($type -eq 33 -and $rdlen -ge 8) { # SRV
                            $port = ($data[$off+4] -shl 8) -bor $data[$off+5]
                            $found = $port
                        }
                        if ($type -eq 1 -and $rdlen -eq 4) { # A record
                            $ipStr = "$($data[$off]).$($data[$off+1]).$($data[$off+2]).$($data[$off+3])"
                            Log ("mDNS A record: {0}" -f $ipStr)
                        }
                        $off += $rdlen
                    }
                }
            } catch [System.Net.Sockets.SocketException] {
                break # ReceiveTimeout
            }
            if ($found) { break }
        }
        $udp.Close()
    } catch {
        Log ("mDNS discovery failed: {0}" -f $_.Exception.Message)
    }
    return $found
}

# ---------------------------------------------------------------------------
# 2. Connect.
# ---------------------------------------------------------------------------
$serial = $null
if ($Serial -ne "") { $serial = $Serial }
if (-not $serial) {
    # prefer an already-connected WiFi device (ip:port OR mDNS long-name serial)
    foreach ($d in (& $adb devices)) {
        if ($d.Trim() -match "^(\S+:\d+)\s+device$") { $serial = $Matches[1]; break }
        if ($d.Trim() -match "^(adb-\S+\._adb-tls-connect\._tcp)\s+device$") { $serial = $Matches[1]; break }
    }
}
if (-not $serial) {
    $port = Find-AdbPortViaMdns -Ip $LocalIp
    if ($port) {
        Log ("mDNS found adb service, port {0}" -f $port)
        $target = "{0}:{1}" -f $DeviceIp, $port
        Log ("adb connect {0}" -f $target)
        & $adb connect $target | ForEach-Object { Log ("adb: {0}" -f $_) }
    } else {
        # no WiFi phone reachable - fall back to a USB device if one is present
        foreach ($d in (& $adb devices)) {
            if ($d.Trim() -match "^(\S+)\s+device$") { $serial = $Matches[1]; break }
        }
        if ($serial) {
            Log ("No WiFi phone found via mDNS; falling back to USB device {0}" -f $serial)
        } else {
            Log "mDNS found nothing and no USB device present. Phone may be off/sleeping. Keep screen ON and rerun."
            exit 2
        }
    }
}

Start-Sleep -Seconds 2
$devLine = (& $adb devices) | ForEach-Object { $_.Trim() } | Where-Object { $_ -match "^\S+\s+device$" } | Select-Object -First 1
if ($devLine -match "^(\S+)\s+device$") { $serial = $Matches[1] }
if (-not $serial) {
    Log "No device in 'device' state after connect attempt. Output:"
    (& $adb devices) | ForEach-Object { Log ("  {0}" -f $_) }
    Log "If state is 'offline': phone screen is off (adbd suspended) - turn the screen on and rerun."
    exit 3
}
Log ("Using device serial: {0}" -f $serial)
$sh = { & $adb -s $serial shell @args }

# ---------------------------------------------------------------------------
# 3. Device probe (QNN feasibility evidence).
# ---------------------------------------------------------------------------
Log "=== DEVICE PROBE ==="
$probe = Join-Path $runDir "device-info.txt"
$probeOut = & $adb -s $serial shell 'getprop ro.product.model; getprop ro.product.brand; getprop ro.soc.model; getprop ro.soc.manufacturer; getprop ro.board.platform; getprop ro.build.version.release; getprop ro.build.fingerprint; getprop ro.product.cpu.abi'
$probeOut | ForEach-Object { Log ("prop: {0}" -f $_) }
$probeOut | Set-Content -Path $probe -Encoding UTF8

& $adb -s $serial shell 'cat /proc/cpuinfo | grep -E "processor|Hardware" | head -30' 2>$null | Add-Content $probe
& $adb -s $serial shell 'cat /proc/meminfo | head -3' 2>$null | Add-Content $probe

# Vendor NPU/GPU libraries - the core QNN question.
$vendorLibs = & $adb -s $serial shell 'ls /vendor/lib64/ 2>/dev/null; ls /odm/lib64/ 2>/dev/null; ls /system/lib64/ 2>/dev/null' 2>$null
$vendorLibs | Add-Content $probe
$qnnLibs  = $vendorLibs | Where-Object { $_ -match 'Qnn|Hexagon' }
$openclOk = ($vendorLibs | Where-Object { $_ -match '^libOpenCL\.so' }).Count -gt 0
$vkOk     = ($vendorLibs | Where-Object { $_ -match '^libvulkan\.so' }).Count -gt 0
Log ("QNN/Hexagon vendor libs: {0}" -f ($(if ($qnnLibs) { ($qnnLibs -join '; ') } else { "NONE FOUND" })))
Log ("libOpenCL.so present: {0}" -f $openclOk)
Log ("libvulkan.so present: {0}" -f $vkOk)
$qnnLibs | Set-Content -Path (Join-Path $runDir "qnn-vendor-libs.txt") -Encoding UTF8

# Hexagon DSP loader presence (CDSP userspace for QNN HTP).
& $adb -s $serial shell 'ls /vendor/dsp/cdsp/ 2>/dev/null | head -5; ls /vendor/lib/rfsa/adsp/ 2>/dev/null | head -10' 2>$null | Add-Content $probe

# Thermal state before benchmarks.
& $adb -s $serial shell 'dumpsys thermalservice 2>/dev/null | grep -E "mIsStatusOverride|Status:|Temperature \(" | head -10' 2>$null | Add-Content $probe

# Disable thermal throttling is NOT possible without root; record baseline instead.
& $adb -s $serial shell 'svc power stayon true' 2>$null
Log "svc power stayon true (keep screen on during bench)"

if ($ProbeOnly) {
    Log "ProbeOnly requested - stopping after device probe."
    exit 0
}

# ---------------------------------------------------------------------------
# 4. Push payload.
# ---------------------------------------------------------------------------
$deviceBench = "/data/local/tmp/bench"
if (-not $SkipPush) {
    Log "=== PUSH PAYLOAD ==="
    & $adb -s $serial shell "mkdir -p $deviceBench/models" | Out-Null
    Get-ChildItem -Recurse -File $PayloadDir | ForEach-Object {
        $rel = $_.FullName.Substring((Resolve-Path $PayloadDir).Path.Length).TrimStart('\', '/') -replace '\\', '/'
        $dest = "$deviceBench/$rel"
        Log ("push {0}  ({1:N1} MB)" -f $rel, ($_.Length / 1MB))
        & $adb -s $serial push $_.FullName $dest | Out-Null
    }
    & $adb -s $serial shell "chmod -R 755 $deviceBench" | Out-Null
} else { Log "SkipPush - reusing previously pushed payload." }

# ---------------------------------------------------------------------------
# 5a. llama.cpp runs (binaries live in payload/llama-bench/, models in models/).
#     llama-bench is the measurement tool; no separate CLI sanity step (the
#     new llama-cli defaults to conversation mode and hangs waiting on stdin
#     under adb shell - text verification is covered by MNN llm_demo).
# ---------------------------------------------------------------------------
if (-not $SkipLlama) {
    Log "=== LLAMA-BENCH (CPU) ==="
    & $adb -s $serial shell "pkill -f llama-cli; pkill -f llama-bench" 2>$null | Out-Null
    $models = & $adb -s $serial shell "ls $deviceBench/models/*.gguf 2>/dev/null" 2>$null
    $models = $models | Where-Object { $_.Trim() -ne "" }
    foreach ($m in $models) {
        $m = $m.Trim()
        $name = [IO.Path]::GetFileName($m)
        foreach ($threads in @(4, 8)) {
            Log ("llama-bench {0} -t {1} (prefill pp128 + gen tg128, 3 reps)" -f $name, $threads)
            $out = & $adb -s $serial shell "cd $deviceBench/llama-bench && LD_LIBRARY_PATH=`$LD_LIBRARY_PATH:. timeout 600 ./llama-bench -m $m -p 128 -n 128 -r 3 -t $threads 2>&1" 2>&1
            $tag = "llama-bench_{0}_t{1}" -f ($name -replace '\.gguf$', ''), $threads
            $out | Out-String | Set-Content -Path (Join-Path $runDir "$tag.txt") -Encoding UTF8
            $out | Where-Object { $_ -match '^\|' } | ForEach-Object { Log ("  {0}" -f $_) }
            $out | Where-Object { $_ -match 'error|Error|failed' } | ForEach-Object { Log ("  !! {0}" -f $_) }
        }
    }
} else { Log "SkipLlama" }

# ---------------------------------------------------------------------------
# 5b. MNN runs. Two tools:
#     - benchmark.out <models_folder> [loop] [warmup] [forwardtype] [threads]
#       forwardtype is NUMERIC (MNNForwardType.h): CPU=0 OPENCL=3 VULKAN=7 QNN=16.
#     - llm_demo <config.json> [prompt.txt]; backend comes from config.json's
#       backend_type field (cpu/opencl/vulkan/npu/qnn/hexagon per llm.cpp), so
#       per-backend runs use per-backend config copies generated on-device.
#     QNN needs HTP skel libs reachable via ADSP_LIBRARY_PATH (payload/qnn/
#     carries the V73 skel+stub; 8 Gen 2 Hexagon = V73) and the QNN host libs
#     on LD_LIBRARY_PATH.
# ---------------------------------------------------------------------------
if (-not $SkipMnn) {
    Log "=== MNN ==="
    $mnnRoot = "$deviceBench/mnn"
    $benchBin = "$mnnRoot/benchmark.out"
    $llmBin   = "$mnnRoot/llm_demo"
    $ldPath   = "`$LD_LIBRARY_PATH:${mnnRoot}:${deviceBench}/qnn"
    $adspPath = "$deviceBench/qnn"

    # Generic op benchmark per backend (numeric forward types).
    if (& $adb -s $serial shell "test -f $benchBin && echo yes") {
        foreach ($ft in @(@("0", "CPU"), @("3", "OPENCL"), @("7", "VULKAN"), @("16", "QNN"))) {
            $num = $ft[0]; $label = $ft[1]
            Log ("MNN benchmark.out forward={0}({1})" -f $label, $num)
            $out = & $adb -s $serial shell "cd $deviceBench && LD_LIBRARY_PATH=$ldPath ADSP_LIBRARY_PATH=$adspPath $benchBin mnn-benchmodels 10 5 $num 4 2" 2>&1
            $out | Out-String | Set-Content -Path (Join-Path $runDir "mnn_opbench_$label.txt") -Encoding UTF8
            ($out | Where-Object { $_ -match 'Speed|time=|Forward|error|Error|Aborted|unsupported' } | Select-Object -First 10) | ForEach-Object { Log ("  {0}" -f $_) }
        }
    } else { Log "MNN benchmark.out not pushed - skipping op bench." }

    # LLM decode/prefill speed per backend via config.json copies.
    $llmModels = & $adb -s $serial shell "ls -d $deviceBench/models/*mnn*/ $deviceBench/models/*MNN*/ 2>/dev/null" 2>$null
    $llmModels = $llmModels | Where-Object { $_.Trim() -ne "" } | Select-Object -Unique
    foreach ($mdir in $llmModels) {
        $mdir = $mdir.Trim()
        $tag = "mnn_llm_" + (([IO.Path]::GetFileName($mdir.Trim('/'))) -replace '[^A-Za-z0-9_.-]', '_')
        # push prompt file once
        & $adb -s $serial push "$PayloadDir\prompt.txt" "$deviceBench/prompt.txt" | Out-Null
        foreach ($backend in @("cpu", "opencl", "vulkan", "qnn")) {
            Log ("MNN llm_demo {0} backend={1}" -f $mdir, $backend)
            # per-backend config files are pre-generated host-side in the payload
            $out = & $adb -s $serial shell "cd $deviceBench && LD_LIBRARY_PATH=$ldPath ADSP_LIBRARY_PATH=$adspPath timeout 600 $llmBin $mdir/config-bench-$backend.json $deviceBench/prompt.txt 2>&1" 2>&1
            $out | Out-String | Set-Content -Path (Join-Path $runDir "$tag-$backend.txt") -Encoding UTF8
            $out | Where-Object { $_ -match 'prefill|decode|speed|tok/s|Error|error|backend|Aborted' } | Select-Object -First 12 | ForEach-Object { Log ("  {0}" -f $_) }
        }
    }
} else { Log "SkipMnn" }

# ---------------------------------------------------------------------------
# 6. Summary.
# ---------------------------------------------------------------------------
Log "=== DONE ==="
Log ("Results directory: {0}" -f $runDir)
Write-Host ""
Write-Host "Results: $runDir"
exit 0
