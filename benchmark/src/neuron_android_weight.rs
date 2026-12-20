use crate::neuron_android_data::{WeightArtifact, WeightFile};
use sha2::{Digest, Sha256};
use std::path::Path;

/// 扫一个权重目录 ⇒ 权重件身份（**逐文件** sha256 ＋ 字节数）。
///
/// ⚠️ 为什么必须有：同一模型有 f16 / q8_0 / q4_k_m 多档 ⇒ 只用模型 id 当身份
/// ⇒ 三档会**塌成一格** ⇒ 读数互相覆盖 ⇒ 回归对比失真。
///
/// ⚠️ **只读宿主那一份**（设备上的可能是推过去的副本，但内容同源 ⇒ 身份一致；
/// 宿主这份是权威源 ⇒ 跑测前后都不变 ⇒ cell id 稳定）。
pub fn scan_weight_dir(dir: &Path) -> Option<WeightArtifact> {
    let mut files: Vec<WeightFile> = Vec::new();
    let entries = std::fs::read_dir(dir).ok()?;
    let mut names: Vec<String> = Vec::new();
    for e in entries.flatten() {
        let p = e.path();
        if p.is_file() {
            if let Some(n) = p.file_name().and_then(|x| x.to_str()) {
                names.push(n.to_string());
            }
        }
    }
    names.sort();
    for n in &names {
        let p = dir.join(n);
        let bytes = std::fs::metadata(&p).ok()?.len();
        // ⚠️ **流式读**（8 MiB 一块）—— 权重件动辄几百 MB～几 GB（实测这一族的
        //    safetensors 单个 988 097 824 B）⇒ ⇒ 整读进内存会把宿主内存吃穿
        //    （实测本机当时只有 0.22 GiB 空闲）⇒ ⇒ **摘要一样，内存不爆**。
        let sha = sha256_file(&p)?;
        files.push(WeightFile { name: n.clone(), bytes, sha256: sha });
    }
    if files.is_empty() {
        return None;
    }
    let total_bytes = files.iter().map(|f| f.bytes).sum();
    // 合并 sha256：逐文件的 (名, sha256) 按名排序后串起来再哈希 ⇒
    // **文件改名也会变身份**（这是对的：换了文件就不是同一件权重了）。
    let mut h = Sha256::new();
    for f in &files {
        h.update(f.name.as_bytes());
        h.update(b"\x00");
        h.update(f.sha256.as_bytes());
        h.update(b"\n");
    }
    let total_sha256 = h.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>();
    // ---- 量化 / dtype：**从权重件本身读**（目录名只是「自称」）----
    let (mut quantization, dtype) = quantization_dtype_of_dir(dir, &names);
    if quantization.is_none() {
        quantization = quantization_of_dir_name(dir);
    }
    Some(WeightArtifact {
        files,
        total_bytes,
        total_sha256,
        quantization,
        dtype,
        source: Some(dir.display().to_string()),
        note: None,
    })
}

/// 一个文件的 sha256（**流式** ⇒ ⇒ 不整读进内存）。
fn sha256_file(path: &Path) -> Option<String> {
    use std::io::Read;
    let mut f = std::fs::File::open(path).ok()?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 8 * 1024 * 1024];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Some(h.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>())
}

/// 读一个文件的**头若干字节**（不整读 —— GGUF 有几个 GB，整读会炸内存）。
fn read_head(path: &Path, n: usize) -> Option<Vec<u8>> {
    use std::io::Read;
    let mut f = std::fs::File::open(path).ok()?;
    let mut buf = vec![0u8; n];
    let mut got = 0usize;
    while got < n {
        match f.read(&mut buf[got..]) {
            Ok(0) => break,
            Ok(k) => got += k,
            Err(_) => break,
        }
    }
    buf.truncate(got);
    if buf.is_empty() {
        None
    } else {
        Some(buf)
    }
}

/// 一个权重目录 ⇒ （量化档, dtype）——**都从文件本身读**。
///
/// ⚠️ GGUF ⇒ `general.file_type`（llama.cpp 的权威编号）；
///    safetensors ⇒ `config.json` 的 `torch_dtype`。
///    两者都读不到 ⇒ 落 `None`（**不猜**）。
pub fn quantization_dtype_of_dir(dir: &Path, names: &[String]) -> (Option<String>, Option<String>) {
    let mut quant: Option<String> = None;
    let mut dtype: Option<String> = None;
    for n in names {
        if n.ends_with(".gguf") {
            if let Some(head) = read_head(&dir.join(n), 65536) {
                if let Some(ft) = parse_gguf_file_type(&head) {
                    quant = gguf_file_type_name(ft).map(|s| s.to_string());
                }
            }
        } else if n == "config.json" {
            if let Ok(txt) = std::fs::read_to_string(dir.join(n)) {
                dtype = parse_torch_dtype(&txt);
            }
        }
    }
    (quant, dtype)
}

/// 从权重目录名里认量化档（`qwen2.5-0.5b-q4_k_m` ⇒ `q4_k_m`）。
///
/// ⚠️ 认不出的就落 `None`（**不猜**）⇒ cell id 里那一段落 `-`。
pub fn quantization_of_dir_name(dir: &Path) -> Option<String> {
    dir.file_name()
        .and_then(|x| x.to_str())
        .and_then(quantization_of)
}

/// 从模型 id 里认量化档。
///
/// 认得的形态（**逐个列出来，不猜**）：`-q4_k_m` / `-q8_0` / `-q4_0` /
/// `-bf16` / `-f16` / `-f32`。
pub fn quantization_of(model_id: &str) -> Option<String> {
    for q in ["q4_k_m", "q8_0", "q4_0", "q4_1", "q5_0", "q5_1", "bf16", "f16", "f32"] {
        if model_id.ends_with(&format!("-{q}")) {
            return Some(q.to_string());
        }
    }
    None
}

/// 把一批「文件名 ＋ 字节数 ＋ sha256」三元组并成一件权重件的身份。
///
/// ⚠️ **为什么要有这个入口**：宿主模型库里常常**只有原始档**（`llm/qwen2.5-0.5b`），
///    量化档（`-q8_0` / `-q4_k_m` …）**只在设备上** ⇒ ⇒ 扫宿主目录扫不到
///    ⇒ ⇒ 身份得从**设备侧**采（`ls -l` ＋ `sha256sum`）⇒ ⇒ 由调用方把
///    采到的三元组喂进来。
///
/// ⚠️ **不许**用「模型 id 后缀」冒充 sha256 —— 那是两回事：id 后缀只说「自称是 q8_0」，
///    sha256 说的是「这份文件就是这些字节」。缺了真 sha256 ⇒ 身份不完整 ⇒
///    cell id 里那一段落 `unknown`（**不编**）。
pub fn weight_artifact_from_triples(
    triples: &[(String, u64, String)],
    quantization: Option<String>,
    dtype: Option<String>,
    source: Option<String>,
) -> Option<WeightArtifact> {
    if triples.is_empty() {
        return None;
    }
    let mut files: Vec<WeightFile> = triples
        .iter()
        .map(|(name, bytes, sha256)| WeightFile {
            name: name.clone(),
            bytes: *bytes,
            sha256: sha256.clone(),
        })
        .collect();
    files.sort_by(|a, b| a.name.cmp(&b.name));
    let total_bytes = files.iter().map(|f| f.bytes).sum();
    let mut h = Sha256::new();
    for f in &files {
        h.update(f.name.as_bytes());
        h.update(b"\x00");
        h.update(f.sha256.as_bytes());
        h.update(b"\n");
    }
    let total_sha256 = h.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>();
    Some(WeightArtifact {
        files,
        total_bytes,
        total_sha256,
        quantization,
        dtype,
        source,
        note: None,
    })
}

/// 解析设备侧 `ls -l` ＋ `sha256sum` 的输出 ⇒ 「文件名 ＋ 字节数 ＋ sha256」三元组。
///
/// 期望输入（两段，用 `---` 分隔）：
/// ```text
/// -rw-rw-rw- 1 shell shell 491400032 2026-11-19 23:45 model.gguf
/// ---
/// 0123abcd…  model.gguf
/// ```
///
/// ⚠️ **解析不出就返回空 vec**（**不编**）⇒ ⇒ 身份落 `unknown`，而不是假 sha256。
pub fn parse_device_weight_listing(raw: &str) -> Vec<(String, u64, String)> {
    let mut sizes: Vec<(String, u64)> = Vec::new();
    let mut hashes: Vec<(String, String)> = Vec::new();
    let mut in_hash_part = false;
    for line in raw.lines() {
        let t = line.trim();
        if t == "---" {
            in_hash_part = true;
            continue;
        }
        if t.is_empty() {
            continue;
        }
        if in_hash_part {
            let mut it = t.split_whitespace();
            let Some(sha) = it.next() else { continue };
            let Some(name) = it.next() else { continue };
            if sha.len() == 64 && sha.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
            {
                hashes.push((name.to_string(), sha.to_string()));
            }
            continue;
        }
        // `ls -l`：权限 链接数 属主 属组 字节数 时间 文件名
        let mut it = t.split_whitespace();
        let mut fields = Vec::new();
        for _ in 0..5 {
            match it.next() {
                Some(x) => fields.push(x.to_string()),
                None => break,
            }
        }
        if fields.len() < 5 {
            continue;
        }
        let Ok(bytes) = fields[4].parse::<u64>() else {
            continue;
        };
        let rest = t.split_whitespace().skip(5).collect::<Vec<_>>().join(" ");
        // 时间戳占两段（日期 ＋ 时间）⇒ 文件名从第 7 段起。
        let name = rest.split_whitespace().skip(2).collect::<Vec<_>>().join(" ");
        if name.is_empty() {
            continue;
        }
        sizes.push((name, bytes));
    }
    // 只认**同时**有大小与 sha256 的文件（缺一个 ⇒ 身份不完整 ⇒ 不收）。
    let mut out = Vec::new();
    for (name, bytes) in sizes {
        if let Some((_, sha)) = hashes.iter().find(|(n, _)| n == &name) {
            out.push((name, bytes, sha.clone()));
        }
    }
    out
}

/// 设备侧 `od -An -tx1` 的输出 ⇒ 字节序列。
///
/// ⚠️ 设备上没有 `xxd`（toybox 不带）⇒ 用 `od` ⇒ ⇒ 解析失败就落空 vec
///    ⇒ ⇒ 调用方据此「采不到」⇒ ⇒ **不编**（不拿目录名冒充真值）。
pub fn parse_hex_bytes(text: &str) -> Vec<u8> {
    let mut out = Vec::new();
    for tok in text.split_whitespace() {
        if tok.len() != 2 || !tok.chars().all(|c| c.is_ascii_hexdigit()) {
            continue;
        }
        match u8::from_str_radix(tok, 16) {
            Ok(b) => out.push(b),
            Err(_) => continue,
        }
    }
    out
}

/// GGUF 头里的 `general.file_type` ⇒ 量化名。
///
/// ⚠️ **权威表**：llama.cpp 的 `enum llama_ftype`（`llama-cpp-sys-2 0.1.161`
///    ⇒ `llama.cpp/include/llama.h`）—— 逐条抄的是上游原文：
///    `0=ALL_F32 1=MOSTLY_F16 2=Q4_0 3=Q4_1 7=Q8_0 8=Q5_0 9=Q5_1 10=Q2_K`
///    `11=Q3_K_S 12=Q3_K_M 13=Q3_K_L 14=Q4_K_S 15=Q4_K_M 16=Q5_K_S 17=Q5_K_M`
///    `18=Q6_K 19=IQ2_XXS 20=IQ2_XS 21=Q2_K_S 22=IQ3_XS 23=IQ3_XXS 24=IQ1_S`
///    `25=IQ4_NL 26=IQ3_S 27=IQ3_M 28=IQ2_S 29=IQ2_M 30=IQ4_XS 31=IQ1_M`
///    `32=MOSTLY_BF16 36=TQ1_0 37=TQ2_0 38=MXFP4_MOE 39=NVFP4 40=Q1_0 41=Q2_0`
///
/// ⚠️ **这份表抄错过一次**（把 `Q8_0` 写成 9、`Q5_0` 写成 7）⇒ ⇒ 是真机上
///    「目录名自称 vs 文件真值」对质时抓出来的（权重 `-q8_0` 的文件里 file_type=7）
///    ⇒ ⇒ 上面这段原文必须逐条对得上 ⇒ ⇒ 改表时先改这里。
pub fn gguf_file_type_name(ft: u32) -> Option<&'static str> {
    Some(match ft {
        0 => "f32",
        1 => "f16",
        2 => "q4_0",
        3 => "q4_1",
        7 => "q8_0",
        8 => "q5_0",
        9 => "q5_1",
        10 => "q2_k",
        11 => "q3_k_s",
        12 => "q3_k_m",
        13 => "q3_k_l",
        14 => "q4_k_s",
        15 => "q4_k_m",
        16 => "q5_k_s",
        17 => "q5_k_m",
        18 => "q6_k",
        19 => "iq2_xxs",
        20 => "iq2_xs",
        21 => "q2_k_s",
        22 => "iq3_xs",
        23 => "iq3_xxs",
        24 => "iq1_s",
        25 => "iq4_nl",
        26 => "iq3_s",
        27 => "iq3_m",
        28 => "iq2_s",
        29 => "iq2_m",
        30 => "iq4_xs",
        31 => "iq1_m",
        32 => "bf16",
        36 => "tq1_0",
        37 => "tq2_0",
        38 => "mxfp4_moe",
        39 => "nvfp4",
        40 => "q1_0",
        41 => "q2_0",
        _ => return None,
    })
}

/// 解析 GGUF 文件头 ⇒ `general.file_type` 的数值。
///
/// GGUF 布局：magic(4) ＋ version(u32) ＋ tensor_count ＋ kv_count ＋ kv*
///   （kv ＝ key:u64长度＋字节 ＋ value_type:u32 ＋ value）。
/// ⚠️ **只取 `general.file_type` 这一个 kv** ⇒ ⇒ 解析不出来就落 `None`
///    ⇒ ⇒ 调用方据实落 unknown（**不编**）。
pub fn parse_gguf_file_type(head: &[u8]) -> Option<u32> {
    if head.len() < 24 || &head[0..4] != b"GGUF" {
        return None;
    }
    let version = u32::from_le_bytes([head[4], head[5], head[6], head[7]]);
    let mut p = 8usize;
    // v1 的计数是 u32，v2 起是 u64。
    let count_width = if version == 1 { 4 } else { 8 };
    let read_count = |p: &mut usize| -> Option<u64> {
        if *p + count_width > head.len() {
            return None;
        }
        let v = if count_width == 4 {
            u32::from_le_bytes([head[*p], head[*p + 1], head[*p + 2], head[*p + 3]]) as u64
        } else {
            let mut b = [0u8; 8];
            b.copy_from_slice(&head[*p..*p + 8]);
            u64::from_le_bytes(b)
        };
        *p += count_width;
        Some(v)
    };
    let _tensor_count = read_count(&mut p)?;
    let kv_count = read_count(&mut p)?;
    for _ in 0..kv_count {
        // key：u64 长度 ＋ 字节
        if p + 8 > head.len() {
            return None;
        }
        let mut kb = [0u8; 8];
        kb.copy_from_slice(&head[p..p + 8]);
        let key_len = u64::from_le_bytes(kb) as usize;
        p += 8;
        if p + key_len > head.len() {
            return None;
        }
        let key = String::from_utf8_lossy(&head[p..p + key_len]).to_string();
        p += key_len;
        // value_type：u32
        if p + 4 > head.len() {
            return None;
        }
        let vt = u32::from_le_bytes([head[p], head[p + 1], head[p + 2], head[p + 3]]);
        p += 4;
        if key == "general.file_type" {
            if vt != 4 || p + 4 > head.len() {
                return None;
            }
            return Some(u32::from_le_bytes([head[p], head[p + 1], head[p + 2], head[p + 3]]));
        }
        // 跳过这个 value
        match vt {
            0 | 1 | 7 => p += 1,
            2 | 3 => p += 2,
            4 | 5 | 6 => p += 4,
            10 | 11 | 12 => p += 8,
            8 => {
                if p + 8 > head.len() {
                    return None;
                }
                let mut lb = [0u8; 8];
                lb.copy_from_slice(&head[p..p + 8]);
                let l = u64::from_le_bytes(lb) as usize;
                p += 8;
                if p + l > head.len() {
                    return None;
                }
                p += l;
            }
            9 => {
                // array：elem_type(u32) ＋ count(u64) ＋ 元素
                if p + 4 > head.len() {
                    return None;
                }
                let et = u32::from_le_bytes([head[p], head[p + 1], head[p + 2], head[p + 3]]);
                p += 4;
                if p + 8 > head.len() {
                    return None;
                }
                let mut cb = [0u8; 8];
                cb.copy_from_slice(&head[p..p + 8]);
                let cnt = u64::from_le_bytes(cb) as usize;
                p += 8;
                let elem = match et {
                    0 | 1 | 7 => 1,
                    2 | 3 => 2,
                    4 | 5 | 6 => 4,
                    10 | 11 | 12 => 8,
                    8 => {
                        // 字符串数组：每项自带长度
                        for _ in 0..cnt {
                            if p + 8 > head.len() {
                                return None;
                            }
                            let mut lb = [0u8; 8];
                            lb.copy_from_slice(&head[p..p + 8]);
                            let l = u64::from_le_bytes(lb) as usize;
                            p += 8;
                            if p + l > head.len() {
                                return None;
                            }
                            p += l;
                        }
                        continue;
                    }
                    _ => return None,
                };
                p += cnt * elem;
            }
            _ => return None,
        }
    }
    None
}

/// 解析 `config.json` 里的 `torch_dtype`（safetensors 腿的 dtype 出处）。
///
/// ⚠️ 认不出的就落 `None` ⇒ ⇒ dtype 那一栏是空值而不是猜的值。
pub fn parse_torch_dtype(config_json: &str) -> Option<String> {
    let key = "\"torch_dtype\"";
    let at = config_json.find(key)?;
    let rest = &config_json[at + key.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    let q1 = after.find('"')?;
    let after2 = &after[q1 + 1..];
    let q2 = after2.find('"')?;
    let v = &after2[..q2];
    if v.is_empty() {
        None
    } else {
        Some(v.to_string())
    }
}

// ---------------------------------------------------------------------------
// MNN 腿的量化口径（**从权重件自己读**）
// ---------------------------------------------------------------------------

/// MNN 权重件的量化口径 ＋ **出处留痕**。
///
/// ⚠️ 为什么 MNN 要单独一条路：MNN 的权重件**既不是** GGUF、**也不是** safetensors
///    ⇒ ⇒ `general.file_type` 与 `torch_dtype` 都读不到 ⇒ ⇒ 那一栏会落 `None`
///    ⇒ ⇒ 「int4 量化」这个事实会**消失**（而不是被记成假值）⇒ ⇒ 读者按量化档
///    筛的时候，MNN 那一族会跟「没有量化信息」混在一起。
#[derive(Debug, Clone, Default, PartialEq)]
pub struct MnnQuant {
    /// 量化档（`int4` / `int8` …）—— 与 dtype 分栏。
    pub quantization: Option<String>,
    /// 权重 dtype（scale 的存储 dtype / alpha 的 dtype）。
    pub dtype: Option<String>,
    /// 出处与口径的留痕（**不许留空**：读者得知道这个值是从哪读出来的）。
    pub note: Option<String>,
}

/// 递归收集 MNN 图里**所有** `quanParameter` 的位宽与 scale 存储。
fn collect_mnn_quan(
    v: &serde_json::Value,
    bits: &mut std::collections::BTreeSet<u64>,
    storages: &mut std::collections::BTreeSet<String>,
    ops: &mut usize,
) {
    match v {
        serde_json::Value::Object(map) => {
            if let Some(b) = map.get("aMaxOrBits").and_then(|x| x.as_u64()) {
                bits.insert(b);
                *ops += 1;
            }
            if let Some(s) = map.get("scaleStorage").and_then(|x| x.as_str()) {
                storages.insert(s.to_string());
            }
            for val in map.values() {
                collect_mnn_quan(val, bits, storages, ops);
            }
        }
        serde_json::Value::Array(items) => {
            for it in items {
                collect_mnn_quan(it, bits, storages, ops);
            }
        }
        _ => {}
    }
}

/// MNN 腿的**整件**量化口径 —— 读图的 JSON 导出（`llm.mnn.json`）。
///
/// ⚠️ **为什么这一档能代表「整件」**：图里**每一个**带量化的 op 都报自己的位宽
///    （`aMaxOrBits`）与 scale 的存储 dtype（`scaleStorage`）⇒ ⇒ 全部 op 的位宽
///    一致 ⇒ ⇒ 那就是整件的量化档；全部 op 的 scale 存储一致 ⇒ ⇒ 那就是整件的
///    scale dtype。
///
/// ⚠️ **认不出就落 `None`**（位宽不一致 ⇒ ⇒ 那不是「一个」量化档 ⇒ ⇒ 不编；
///    解析失败 ⇒ ⇒ 落 `None` ＋ 留痕，**不拿别的值顶上**）。
pub fn parse_mnn_graph_quant(json: &str) -> MnnQuant {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(json) else {
        return MnnQuant {
            quantization: None,
            dtype: None,
            note: Some("图 JSON 解析失败 ⇒ ⇒ 量化口径落 unknown（**不编**）".to_string()),
        };
    };
    let mut bits = std::collections::BTreeSet::new();
    let mut storages = std::collections::BTreeSet::new();
    let mut ops = 0usize;
    collect_mnn_quan(&v, &mut bits, &mut storages, &mut ops);
    let quantization = if bits.len() == 1 {
        Some(format!("int{}", bits.iter().next().copied().unwrap_or_default()))
    } else {
        None
    };
    let dtype = if storages.len() == 1 {
        Some(
            storages
                .iter()
                .next()
                .cloned()
                .unwrap_or_default()
                .to_lowercase(),
        )
    } else {
        None
    };
    let note = Some(format!(
        "整件量化口径来自 llm.mnn.json 的 quanParameter：{ops} 个带量化的 op；位宽集合 {{{}}}；scale 存储集合 {{{}}}",
        bits.iter().map(|b| b.to_string()).collect::<Vec<_>>().join(","),
        storages.iter().cloned().collect::<Vec<_>>().join(","),
    ));
    MnnQuant {
        quantization,
        dtype,
        note,
    }
}

/// MNN 腿的**局部**量化口径 —— 读 `llm_config.json` 的 `tie_embeddings`。
///
/// ⚠️ **口径比整件窄**：`tie_embeddings` 只描述**一组**张量（embedding 那一块）
///    ⇒ ⇒ 拿它当整件口径是**外推** ⇒ ⇒ 只当兜底，且**必须**留痕说明它只覆盖这一组。
pub fn parse_mnn_llm_config_quant(json: &str) -> MnnQuant {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(json) else {
        return MnnQuant {
            quantization: None,
            dtype: None,
            note: Some("llm_config.json 解析失败 ⇒ ⇒ 量化口径落 unknown（**不编**）".to_string()),
        };
    };
    let Some(te) = v.get("tie_embeddings") else {
        return MnnQuant {
            quantization: None,
            dtype: None,
            note: Some(
                "llm_config.json 里没有 tie_embeddings ⇒ ⇒ 量化口径落 unknown（**不编**）"
                    .to_string(),
            ),
        };
    };
    let bit = te.get("quant_bit").and_then(|x| x.as_u64());
    let block = te.get("quant_block").and_then(|x| x.as_u64());
    let alpha = te.get("alpha_dtype").and_then(|x| x.as_str());
    let quantization = bit.map(|b| format!("int{b}"));
    let dtype = alpha.map(|a| a.to_lowercase());
    let note = Some(format!(
        "量化口径来自 llm_config.json 的 tie_embeddings（**只覆盖这一组张量**，不是整件口径）：quant_bit={}；quant_block={}；alpha_dtype={}",
        bit.map(|v| v.to_string()).unwrap_or_else(|| "?".to_string()),
        block.map(|v| v.to_string()).unwrap_or_else(|| "?".to_string()),
        alpha.unwrap_or("?"),
    ));
    MnnQuant {
        quantization,
        dtype,
        note,
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    /// 流式摘要必须与「整读进内存」那版**逐字一致** ⇒ ⇒ 换实现不改身份。
    #[test]
    fn the_streaming_digest_matches_the_whole_file_digest() {
        let mut p = std::env::temp_dir();
        p.push(format!("neuron-bench-sha-{}.bin", std::process::id()));
        // 造一个**比缓冲块大**的文件（⇒ ⇒ 一定会跨块）＋ 非零内容。
        let mut data = vec![0u8; 8 * 1024 * 1024 + 12345];
        for (i, b) in data.iter_mut().enumerate() {
            *b = (i % 251) as u8;
        }
        std::fs::write(&p, &data).unwrap();
        let whole = {
            let mut h = Sha256::new();
            h.update(&data);
            h.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>()
        };
        assert_eq!(sha256_file(&p).unwrap(), whole);
        let _ = std::fs::remove_file(&p);
    }
}

