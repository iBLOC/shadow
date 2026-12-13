#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""**旧包（`com.ibloc.debug`）→ 新包（`com.ibloc.shadow`）的迁移工具**。

## 它做什么（三拍，各自可单独跑）

1. `inventory` —— 把旧包私有目录**逐项实读**并打印（路径／字节／mtime）。
   ⇒ ⇒ 「什么算记忆」这句话的**依据**在读数里，不在猜测里。
2. `extract`  —— 用 `run-as`（**不 root、不卸载旧包**）把旧包里**要迁的那几件**
   抽到本机目录。模型权重那一族**不抽**（可重新下载 ⇒ 搬过去成本高、收益低）。
3. `convert`  —— 把旧库（SQLite）读成**中立格式**（`records.jsonl` ＋
   `voiceprints.json` ＋ `manifest.json`）⇒ ⇒ 新包侧只做「落地」，
   不做「翻译旧产品语义」。
4. `stage`    —— 把迁移包推到**新包的外部目录**
   （`/sdcard/Android/data/com.ibloc.shadow/files/legacy-import/`）
   ⇒ ⇒ 新包读自己的外部目录**不需要任何运行时权限**，
   ⇒ ⇒ adb（shell）也读得到 ⇒ ⇒ **设备侧验收不需要 root**。
5. `verify`   —— 在**设备侧**逐件算 sha256，与清单**逐条比对**。

## 硬约束（写在文件里，是因为它们是这一刀的全部前提）

* **不 root**（只用 `run-as`，而旧包恰好是 debuggable 的）。
* **不卸载旧包**（全程**只读**它的私有目录）。
* **不改设备系统设置**（不碰 MIUI 开关、不碰 appops）。
* 旧包 `com.ibloc.debug` 是**数据源** ⇒ ⇒ **一个字节都不许改**。

## 用法

```
python scripts/legacy-mobile-migration/legacy_migration.py inventory
python scripts/legacy-mobile-migration/legacy_migration.py extract --out .local/mig-20261213/raw
python scripts/legacy-mobile-migration/legacy_migration.py convert --src .local/mig-20261213/raw --out .local/mig-20261213/bundle
python scripts/legacy-mobile-migration/legacy_migration.py stage --bundle .local/mig-20261213/bundle
python scripts/legacy-mobile-migration/legacy_migration.py verify --bundle .local/mig-20261213/bundle
```
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tarfile
from datetime import datetime, timedelta, timezone

SOURCE_PKG = "com.ibloc.debug"
TARGET_PKG = "com.ibloc.shadow"
TARGET_DIR = "/sdcard/Android/data/%s/files/legacy-import" % TARGET_PKG
CST = timezone(timedelta(hours=8))

# **不迁的东西** —— 写进清单 ⇒ ⇒「没迁」有据可查，不是「忘了」。
# 依据：这些都是**可重新下载**的模型权重／缓存 ⇒ ⇒ 搬过去成本高、收益低。
EXCLUDED = {
    "files/qwen3.5-2b-mnn": "LLM 权重（1.29 GiB）—— 可重新下载，搬过去收益低",
    "files/sherpa_asr": "ASR 权重（约 942 MiB）—— 可重新下载，且与下一条重复",
    "files/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25": "ASR 权重（约 942 MiB）—— 可重新下载",
    "files/sherpa_diarization": "说话人分离权重（约 27 MiB）—— 可重新下载",
    "files/sherpa_vad": "VAD 权重（636 KiB）—— 可重新下载",
    "cache": "缓存 —— 可重新生成",
    "code_cache": "代码缓存 —— 可重新生成",
    "no_backup/androidx.work.workdb": "WorkManager 任务表 —— 任务本身可重建",
    "/sdcard/Android/data/com.ibloc.debug/files/wanqing_models": "ASR 权重的外部副本 —— 可重新下载",
}


def adb(*args, binary=False, check=True):
    """跑 adb。**binary=True** ⇒ 走 `exec-out`（二进制安全，不经行尾转换）。"""
    if binary:
        cmd = ["adb", "exec-out"] + list(args)
    else:
        cmd = ["adb", "shell"] + list(args)
    proc = subprocess.run(cmd, capture_output=True)
    if check and proc.returncode != 0:
        raise RuntimeError(
            "adb failed (%d): %s\n%s"
            % (proc.returncode, " ".join(cmd), proc.stderr.decode("utf-8", "replace"))
        )
    if binary:
        return proc.stdout
    return proc.stdout.decode("utf-8", "replace")


def adb_direct(*args):
    """跑 adb 的**顶层**子命令（`adb push` / `adb pull`）—— 不是 `adb shell …`。"""
    proc = subprocess.run(["adb"] + list(args), capture_output=True)
    if proc.returncode != 0:
        raise RuntimeError(
            "adb %s failed (%d): %s"
            % (args[0], proc.returncode, proc.stderr.decode("utf-8", "replace"))
        )
    return proc.stdout.decode("utf-8", "replace")


def run_as(*args, binary=False):
    """在旧包的私有目录里跑一条命令（**只读**）。"""
    return adb("run-as", SOURCE_PKG, *args, binary=binary)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def cmd_inventory(args):
    """把旧包私有目录**逐项**打出来。"""
    print("=== 旧包 %s 私有目录逐项 ===" % SOURCE_PKG)
    print(run_as("pwd").strip())
    for path in [
        "files",
        "files/datastore",
        "files/voiceprints",
        "files/recordings",
        "files/profileInstalled",
        "databases",
        "shared_prefs",
        "no_backup",
        "cache",
        "code_cache",
    ]:
        print("--- %s ---" % path)
        sys.stdout.write(run_as("ls", "-la", path))
    print("--- 各条目字节数（du -sk）---")
    for path in [
        "files/datastore",
        "files/profileInstalled",
        "files/qwen3.5-2b-mnn",
        "files/recordings",
        "files/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25",
        "files/sherpa_asr",
        "files/sherpa_diarization",
        "files/sherpa_vad",
        "files/voiceprints",
        "databases",
        "shared_prefs",
        "no_backup",
        "cache",
        "code_cache",
    ]:
        sys.stdout.write(run_as("du", "-sk", path))


def _extract_tar(remote_dir, out_path):
    """用 `run-as tar` 把旧包的一个目录整包抽出来（**只读**）。"""
    data = run_as("tar", "-c", remote_dir, binary=True)
    if len(data) < 1024:
        raise RuntimeError("tar 输出过短（%d 字节）—— 抽包失败" % len(data))
    with open(out_path, "wb") as f:
        f.write(data)
    return out_path


def cmd_extract(args):
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)

    print("[1/4] 抽 SQLite 库（含 WAL/SHM —— 少一个就读到旧快照）")
    for name in [
        "sunset_database.db",
        "sunset_database.db-wal",
        "sunset_database.db-shm",
    ]:
        data = run_as("cat", "databases/%s" % name, binary=True)
        with open(os.path.join(out, name), "wb") as f:
            f.write(data)
        print("      %s  %d B" % (name, len(data)))

    print("[2/4] 抽声纹登记音频（files/voiceprints）")
    tar_path = _extract_tar("files/voiceprints", os.path.join(out, "voiceprints.tar"))
    with tarfile.open(tar_path) as tf:
        tf.extractall(out)
    os.remove(tar_path)

    print("[3/4] 抽通话录音（files/recordings）—— 898 段 mp3")
    tar_path = _extract_tar("files/recordings", os.path.join(out, "recordings.tar"))
    with tarfile.open(tar_path) as tf:
        tf.extractall(out)
    os.remove(tar_path)

    print("[4/4] 抽旧包的小配置（datastore／shared_prefs／profileInstalled）")
    for remote, local in [
        ("files/datastore", "datastore"),
        ("files/profileInstalled", "profileInstalled"),
        ("shared_prefs", "shared_prefs"),
    ]:
        tar_path = _extract_tar(remote, os.path.join(out, "_tmp.tar"))
        with tarfile.open(tar_path) as tf:
            tf.extractall(out)
        os.remove(tar_path)
        print("      %s -> %s" % (remote, local))

    n_rec = len(
        os.listdir(
            os.path.join(out, "files", "recordings")
            if os.path.isdir(os.path.join(out, "files", "recordings"))
            else os.path.join(out, "recordings")
        )
    )
    print("抽完：录音 %d 段" % n_rec)


def _load_db(src):
    """读旧库（带 WAL ⇒ ⇒ 读到的是**最后一次提交**的样子）。"""
    db = os.path.join(src, "sunset_database.db")
    con = sqlite3.connect(db)
    con.row_factory = sqlite3.Row
    return con


def _parse_recording_name(name):
    """解析录音文件名。

    形如 `1785754622382_17366304156_17366304156__20260803061940.mp3`：

    * 字段 1 ＝ **落盘时刻**（ms，会随重录漂）；
    * 字段 2/3 ＝ 号码（**有时是空的**，号码可能落在第 4 段）；
    * 尾段 `__YYYYMMDDHHMMSS`（**14 位**）＝ **通话时刻**。

    ⚠️ **两个坑（都是实测撞出来的）**：

    1. 尾段用 `split("__")` **会错位** —— 文件名里有 `____`（四下划线）
       ⇒ ⇒ `split` 会把它切成两个空段 ⇒ ⇒ 必须用 `rsplit("__", 1)`
       （**从右切**）⇒ ⇒ 尾段一定是最后一段。
    2. 尾段是 **14 位**（`%Y%m%d%H%M%S`）—— 截成 12 位会把
       `20260803061940` 读成 `06:01:09` ⇒ ⇒ **时间整体偏 18 分钟**
       ⇒ ⇒ 挂到错的通话上。
    """
    stem = os.path.splitext(name)[0]
    out = {"stored_at_ms": None, "number": None, "call_stamp": None}
    if "__" in stem:
        rest, stamp = stem.rsplit("__", 1)
    else:
        rest, stamp = stem, None
    head = rest.split("_")
    if head and head[0].isdigit():
        out["stored_at_ms"] = int(head[0])
    for field in head[1:]:
        if field:
            out["number"] = field
            break
    if stamp:
        m = re.match(r"(\d{14})", stamp)
        if m:
            try:
                dt = datetime.strptime(m.group(1), "%Y%m%d%H%M%S").replace(tzinfo=CST)
                out["call_stamp"] = int(dt.timestamp() * 1000)
            except ValueError:
                pass
    return out


def cmd_convert(args):
    src = os.path.abspath(args.src)
    out = os.path.abspath(args.out)
    os.makedirs(os.path.join(out, "recordings"), exist_ok=True)
    os.makedirs(os.path.join(out, "voiceprints"), exist_ok=True)

    con = _load_db(src)
    cur = con.cursor()

    # ── 判定按 (call_time, number) 关联 ──
    verdicts = {}
    verdict_rows = 0
    for r in cur.execute(
        "SELECT id, call_time, number, is_fraud, risk_score, category, reason,"
        " keywords, transcript FROM verdicts"
    ):
        verdict_rows += 1
        # ⇒ ⇒ 同一通电话可能有多条判定 ⇒ ⇒ 取**最后一条**（行号最大）当这次通话的判定。
        verdicts[(r["call_time"], r["number"])] = dict(r)

    # ── 录音归位 ──
    # tar 抽出来的成员名带 `files/` 前缀 ⇒ ⇒ 两种落点都认。
    rec_dir = os.path.join(src, "recordings")
    if not os.path.isdir(rec_dir):
        rec_dir = os.path.join(src, "files", "recordings")
    files = sorted(os.listdir(rec_dir)) if os.path.isdir(rec_dir) else []
    parsed = [(f, _parse_recording_name(f)) for f in files]

    rows = list(
        cur.execute(
            "SELECT id, number, call_time, duration_ms, direction, contact_name,"
            " recording_path, recording_size, analysis_status, transcript,"
            " persuasion_script, llm_stage, attempt_count, last_error, vad_done,"
            " asr_done, stage_progress, cloud_reassessment, server_record_id"
            " FROM call_records ORDER BY call_time ASC, id ASC"
        )
    )
    rows = [dict(r) for r in rows]

    # 归位：**号码相同 ＋ 通话时刻最近** ⇒ ⇒ 一段录音挂到一条记录上
    unmatched = []
    assigned = {}
    for fname, meta in parsed:
        best = None
        best_delta = None
        for row in rows:
            if row["number"] != meta["number"]:
                continue
            if meta["call_stamp"] is None:
                continue
            delta = abs(row["call_time"] - meta["call_stamp"])
            if best_delta is None or delta < best_delta:
                best, best_delta = row, delta
        # ±10 分钟内才认（同一次通话的重录会落在几分钟内）
        if best is not None and best_delta is not None and best_delta <= 600000:
            assigned.setdefault(best["id"], []).append(fname)
        else:
            unmatched.append(fname)

    records_path = os.path.join(out, "records.jsonl")
    with open(records_path, "w", encoding="utf-8", newline="\n") as f:
        for row in rows:
            v = verdicts.get((row["call_time"], row["number"]))
            rec_files = assigned.get(row["id"], [])
            rec = {
                "legacy_id": row["id"],
                "call_time_ms": row["call_time"],
                "direction": row["direction"] or "",
                "number": row["number"] or "",
                "contact_name": row["contact_name"] or "",
                "duration_ms": row["duration_ms"] or 0,
                "analysis_status": row["analysis_status"] or "",
                "llm_stage": row["llm_stage"] or "",
                "transcript": row["transcript"] or "",
                "persuasion_script": row["persuasion_script"] or "",
                "recording_files": rec_files,
                "recording_size": row["recording_size"] or 0,
                "verdict": (
                    {
                        "legacy_id": v["id"],
                        "call_time_ms": v["call_time"],
                        "number": v["number"],
                        "is_fraud": v["is_fraud"],
                        "risk_score": v["risk_score"],
                        "category": v["category"],
                        "reason": v["reason"],
                        "keywords": v["keywords"],
                        "transcript": v["transcript"],
                    }
                    if v
                    else None
                ),
            }
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    # ── 声纹 ──
    vp_out = []
    for r in cur.execute(
        "SELECT id, speaker_id, contact_name, phone_number, embedding_json,"
        " created_at FROM speaker_identities"
    ):
        speaker_id = r["speaker_id"] or ""
        vp_dir = os.path.join(src, "voiceprints")
        if not os.path.isdir(vp_dir):
            vp_dir = os.path.join(src, "files", "voiceprints")
        src_wav = os.path.join(vp_dir, "%s.wav" % speaker_id)
        if not os.path.exists(src_wav):
            continue
        shutil.copy2(src_wav, os.path.join(out, "voiceprints", os.path.basename(src_wav)))
        vp_out.append(
            {
                "speaker_id": speaker_id,
                "label": r["contact_name"] or "",
                "phone": r["phone_number"] or "",
                "file": "voiceprints/%s.wav" % speaker_id,
                "bytes": os.path.getsize(src_wav),
                "sha256": sha256_file(src_wav),
                # **旧包里的向量到底存下来没有**（实测：空串 ⇒ ⇒ 没存）
                "embedding_present": bool((r["embedding_json"] or "").strip()),
            }
        )

    # ── 录音拷进包 ──
    rec_bytes = 0
    for fname, _meta in parsed:
        shutil.copy2(os.path.join(rec_dir, fname), os.path.join(out, "recordings", fname))
        rec_bytes += os.path.getsize(os.path.join(out, "recordings", fname))

    # ── 清单 ──
    artifacts = []
    for sub in ("recordings", "voiceprints"):
        d = os.path.join(out, sub)
        if not os.path.isdir(d):
            continue
        for fname in sorted(os.listdir(d)):
            p = os.path.join(d, fname)
            if not os.path.isfile(p):
                continue
            artifacts.append(
                {"path": "%s/%s" % (sub, fname), "bytes": os.path.getsize(p), "sha256": sha256_file(p)}
            )

    with open(os.path.join(out, "records.jsonl"), "r", encoding="utf-8") as f:
        record_count = sum(1 for line in f if line.strip())
    with_transcript = sum(
        1 for r in rows if (r["transcript"] or "").strip()
    )

    # ⚠️ **先写声纹清单，再写迁移包清单** ⇒ ⇒ 迁移包清单里才能带上
    #    两个**数据文件**的逐字校验和（见下面 files 那一段）。
    with open(os.path.join(out, "voiceprints.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(vp_out, f, ensure_ascii=False, indent=2)
        f.write("\n")

    # ⚠️ **数据文件也要带校验和** —— artifacts 只覆盖**媒体**（录音／
    #    声纹音频）⇒ ⇒ records.jsonl（1637 条记录）与 voiceprints.json
    #    **本来没有**逐字校验和 ⇒ ⇒ 设备侧只能「数条数」⇒ ⇒ 数得对
    #    **不代表字节没坏** ⇒ ⇒ 这里补上 ⇒ ⇒ 落地后能逐字比。
    files = {}
    for fname in ("records.jsonl", "voiceprints.json"):
        fp = os.path.join(out, fname)
        if os.path.isfile(fp):
            files[fname] = {"bytes": os.path.getsize(fp), "sha256": sha256_file(fp)}

    manifest = {
        "bundle_version": 2,
        "created_at": datetime.now(CST).isoformat(),
        # ⚠️ **幂等键要把数据文件也算进去** ⇒ ⇒ 同一批媒体但不同的
        #    records.jsonl ⇒ ⇒ 不同的 bundle_id ⇒ ⇒ 不会被当成「同一份」。
        "bundle_id": hashlib.sha256(
            (
                "|".join(
                    sorted(a["sha256"] for a in artifacts)
                    + sorted(v["sha256"] for v in files.values())
                )
            ).encode("utf-8")
        ).hexdigest()[:32],
        "source_package": SOURCE_PKG,
        "source_version_name": "0.20",
        "source_version_code": 20,
        "counts": {
            "call_records": record_count,
            "call_records_with_transcript": with_transcript,
            "verdict_rows": verdict_rows,
            "verdict_keys": len(verdicts),
            "speaker_identities": len(vp_out),
            "recording_files": len(parsed),
            "recording_bytes": rec_bytes,
            "voiceprint_files": len(vp_out),
            "recordings_unassigned": len(unmatched),
        },
        "artifacts": artifacts,
        "files": files,
        "excluded": EXCLUDED,
    }
    with open(os.path.join(out, "manifest.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print("=== 迁移包已生成：%s ===" % out)
    print(json.dumps(manifest["counts"], ensure_ascii=False, indent=2))
    print("产物件数（逐件带 sha256）：%d" % len(artifacts))
    print("未挂到任何记录上的录音：%d 段（**照样进包**，不丢）" % len(unmatched))
    for f in unmatched[:5]:
        print("    未挂上：%s" % f)


def cmd_stage(args):
    """把迁移包推到**新包的外部目录**。

    ⚠️ **用 tar 一次推**（不是 899 次 push）—— 逐件 push 要几分钟，
    而且中途失败会留下**半份**包 ⇒ ⇒ 半份包看起来像「有包」（少了东西）。
    ⇒ ⇒ 一次推 ＋ 一次解 ⇒ ⇒ 要么整份到位，要么什么都没有。
    """
    bundle = os.path.abspath(args.bundle)
    device_dir = args.device or TARGET_DIR

    print("=== 打包（tar）===")
    tar_path = os.path.join(os.path.dirname(bundle), "legacy-import.tar")
    with tarfile.open(tar_path, "w") as tf:
        for name in sorted(os.listdir(bundle)):
            tf.add(os.path.join(bundle, name), arcname=name)
    print("      %s  %d B" % (tar_path, os.path.getsize(tar_path)))

    print("=== 建目标目录 %s ===" % device_dir)
    r = adb("mkdir", "-p", device_dir, check=False)
    if "Permission denied" in r or "Read-only" in r:
        print("!! 建目录被拒：%s" % r.strip())
        return 2

    print("=== 推（单文件）===")
    adb_direct("push", tar_path, "/data/local/tmp/legacy-import.tar")

    print("=== 解到目标目录 ===")
    r = adb("tar", "-xf", "/data/local/tmp/legacy-import.tar", "-C", device_dir, check=False)
    if r.strip():
        print("    tar 输出：%s" % r.strip())

    print("=== 设备侧读回 ===")
    sys.stdout.write(adb("ls", "-la", device_dir))
    n = adb("ls", "%s/recordings" % device_dir, check=False)
    print("设备侧录音件数：%d" % len([x for x in n.splitlines() if x.strip()]))
    return 0


def cmd_verify(args):
    """在**设备侧**逐件算 sha256，与清单**逐条比对**。

    ⚠️ **一条设备命令算完**（不是 899 次 adb 往返）⇒ ⇒ 快，而且读到的
    是**设备自己算的**摘要 ⇒ ⇒ 不是「PC 算的、PC 念的」。
    """
    bundle = os.path.abspath(args.bundle)
    device_dir = args.device or TARGET_DIR
    with open(os.path.join(bundle, "manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)

    cmd = (
        "cd %s && find . -type f "
        "\( -name '*.mp3' -o -name '*.wav' -o -name '*.json' -o -name '*.jsonl' \\) "
        "-print0 | xargs -0 sha256sum"
    ) % device_dir
    out = adb(cmd, check=False)
    device_map = {}
    for line in out.splitlines():
        parts = line.split()
        if len(parts) != 2:
            continue
        digest, path = parts
        rel = path[2:] if path.startswith("./") else path
        device_map[rel] = digest

    print("=== 设备侧逐件 sha256 比对（清单 %d 件 / 设备读到 %d 件）==="
          % (len(manifest["artifacts"]), len(device_map)))
    ok = 0
    bad = []
    missing = []
    for a in manifest["artifacts"]:
        got = device_map.get(a["path"])
        if got is None:
            missing.append(a["path"])
        elif got == a["sha256"]:
            ok += 1
        else:
            bad.append((a["path"], got, a["sha256"]))
    print("一致：%d ／ 不一致：%d ／ 设备上读不到：%d" % (ok, len(bad), len(missing)))
    for p, got, want in bad[:10]:
        print("    ✗ %s  设备=%s  清单=%s" % (p, got[:16], want[:16]))
    for p in missing[:10]:
        print("    ✗ %s  设备上读不到" % p)

    # ⚠️ **两个数据文件也要逐字比** —— 1637 条记录与声纹清单不是媒体，
    #    不在 artifacts 里 ⇒ ⇒ 单独比一遍（否则「记录条数对得上」会被
    #    当成「记录内容没坏」⇒ ⇒ **两回事**）。
    f_ok = 0
    f_bad = []
    f_missing = []
    for fname, meta in (manifest.get("files") or {}).items():
        got = device_map.get(fname)
        if got is None:
            f_missing.append(fname)
        elif got == meta["sha256"]:
            f_ok += 1
        else:
            f_bad.append((fname, got, meta["sha256"]))
    print(
        "数据文件（records.jsonl / voiceprints.json）逐字比对："
        "一致 %d ／ 不一致 %d ／ 读不到 %d" % (f_ok, len(f_bad), len(f_missing))
    )
    for p, got, want in f_bad:
        print("    ✗ %s  设备=%s  清单=%s" % (p, got[:16], want[:16]))
    for p in f_missing:
        print("    ✗ %s  设备上读不到" % p)
    return 0 if (not bad and not missing and not f_bad and not f_missing) else 1


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("inventory", help="逐项实读旧包私有目录")

    p = sub.add_parser("extract", help="用 run-as 抽出要迁的那几件（不 root）")
    p.add_argument("--out", required=True)

    p = sub.add_parser("convert", help="把旧库读成中立格式的迁移包")
    p.add_argument("--src", required=True)
    p.add_argument("--out", required=True)

    p = sub.add_parser("stage", help="把迁移包推到新包的外部目录")
    p.add_argument("--bundle", required=True)
    p.add_argument("--device", default=None)

    p = sub.add_parser("verify", help="在设备侧逐件比对 sha256")
    p.add_argument("--bundle", required=True)
    p.add_argument("--device", default=None)

    args = ap.parse_args()
    if args.cmd == "inventory":
        cmd_inventory(args)
    elif args.cmd == "extract":
        cmd_extract(args)
    elif args.cmd == "convert":
        cmd_convert(args)
    elif args.cmd == "stage":
        return cmd_stage(args)
    elif args.cmd == "verify":
        return cmd_verify(args)
    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)
