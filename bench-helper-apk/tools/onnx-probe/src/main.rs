//! onnx-probe —— ORT EP 探针 ONNX 的生成器（零依赖）。
//!
//! 替代已退休的 `bench-helper-apk/tools/make_probe_model.py`。
//!
//! ⚠️ **两个要点**（README 有完整说明）：
//!   1) 权重与 `numpy.random.RandomState(seed).randn(...)` **逐位相同**（MT19937 ＋
//!      numpy legacy 的 `rk_double` 拼数 ＋ polar 高斯，规则见 rng 模块注释）；
//!   2) 种子方案是**确定性的**（FNV-1a）⇒ ⇒ **同输入 ⇒ 产物逐字节相同**。
//!      旧脚本用带盐的 `hash()` ⇒ ⇒ 连跑两次产物不同 ⇒ ⇒ 它的「可复现」声明是假的。

#![deny(warnings)]

use std::fmt::Write as _;
use std::fs;
use std::path::Path;

// ═══════════════════════════════════════════════════════════════
// SHA-256（零依赖；自检里对标准向量验过）
// ═══════════════════════════════════════════════════════════════

const K256: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
    0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
    0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
    0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
    0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2,
];

fn sha256(data: &[u8]) -> [u8; 32] {
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];
    let mut msg = data.to_vec();
    let bitlen = (data.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bitlen.to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 64];
        for (i, item) in w.iter_mut().enumerate().take(16) {
            let b = &chunk[4 * i..4 * i + 4];
            *item = u32::from_be_bytes([b[0], b[1], b[2], b[3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d) = (h[0], h[1], h[2], h[3]);
        let (mut e, mut f, mut g, mut hh) = (h[4], h[5], h[6], h[7]);
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K256[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    let mut out = [0u8; 32];
    for (i, item) in h.iter().enumerate() {
        out[4 * i..4 * i + 4].copy_from_slice(&item.to_be_bytes());
    }
    out
}

fn hex_of(data: &[u8]) -> String {
    let mut s = String::with_capacity(data.len() * 2);
    for b in data {
        let _ = write!(s, "{b:02x}");
    }
    s
}

fn sha256_hex(data: &[u8]) -> String {
    hex_of(&sha256(data))
}

// ═══════════════════════════════════════════════════════════════
// protobuf 写（ONNX 用到的最小子集）
// ═══════════════════════════════════════════════════════════════

fn put_varint(mut v: u64, out: &mut Vec<u8>) {
    loop {
        let b = (v & 0x7f) as u8;
        v >>= 7;
        if v == 0 {
            out.push(b);
            break;
        }
        out.push(b | 0x80);
    }
}

fn tag(field: u32, wire: u32) -> u64 {
    ((field as u64) << 3) | (wire as u64)
}

fn f_varint(out: &mut Vec<u8>, field: u32, v: u64) {
    put_varint(tag(field, 0), out);
    put_varint(v, out);
}

fn f_i64(out: &mut Vec<u8>, field: u32, v: i64) {
    f_varint(out, field, v as u64);
}

fn f_i32(out: &mut Vec<u8>, field: u32, v: i32) {
    f_varint(out, field, v as i64 as u64);
}

fn f_bytes(out: &mut Vec<u8>, field: u32, b: &[u8]) {
    put_varint(tag(field, 2), out);
    put_varint(b.len() as u64, out);
    out.extend_from_slice(b);
}

fn f_str(out: &mut Vec<u8>, field: u32, s: &str) {
    f_bytes(out, field, s.as_bytes());
}

fn f_packed_i64(out: &mut Vec<u8>, field: u32, vals: &[i64]) {
    let mut buf = Vec::new();
    for v in vals {
        put_varint(*v as u64, &mut buf);
    }
    f_bytes(out, field, &buf);
}

// ═══════════════════════════════════════════════════════════════
// protobuf 读
// ═══════════════════════════════════════════════════════════════

#[derive(Clone, Debug)]
enum Val {
    Varint(u64),
    Bytes(Vec<u8>),
}

fn parse_msg(buf: &[u8]) -> Result<Vec<(u32, Val)>, String> {
    let mut out = Vec::new();
    let mut i = 0usize;
    while i < buf.len() {
        let (t, n) = read_varint(buf, i)?;
        i += n;
        let field = (t >> 3) as u32;
        let wire = (t & 7) as u32;
        match wire {
            0 => {
                let (v, n) = read_varint(buf, i)?;
                i += n;
                out.push((field, Val::Varint(v)));
            }
            2 => {
                let (len, n) = read_varint(buf, i)?;
                i += n;
                let end = i + len as usize;
                if end > buf.len() {
                    return Err(format!("长度越界：field {field} len {len}"));
                }
                out.push((field, Val::Bytes(buf[i..end].to_vec())));
                i = end;
            }
            5 => {
                if i + 4 > buf.len() {
                    return Err("fixed32 越界".to_string());
                }
                let v = u32::from_le_bytes([buf[i], buf[i + 1], buf[i + 2], buf[i + 3]]);
                i += 4;
                out.push((field, Val::Varint(v as u64)));
            }
            1 => {
                if i + 8 > buf.len() {
                    return Err("fixed64 越界".to_string());
                }
                let mut b = [0u8; 8];
                b.copy_from_slice(&buf[i..i + 8]);
                i += 8;
                out.push((field, Val::Varint(u64::from_le_bytes(b))));
            }
            other => return Err(format!("不支持的 wire type {other}")),
        }
    }
    Ok(out)
}

fn read_varint(buf: &[u8], start: usize) -> Result<(u64, usize), String> {
    let mut v: u64 = 0;
    let mut shift = 0u32;
    let mut i = start;
    loop {
        if i >= buf.len() {
            return Err("varint 越界".to_string());
        }
        let b = buf[i];
        i += 1;
        v |= ((b & 0x7f) as u64) << shift;
        if b & 0x80 == 0 {
            break;
        }
        shift += 7;
        if shift >= 64 {
            return Err("varint 太长".to_string());
        }
    }
    Ok((v, i - start))
}

fn get_bytes(fields: &[(u32, Val)], field: u32) -> Vec<Vec<u8>> {
    fields
        .iter()
        .filter_map(|(f, v)| match (f, v) {
            (f2, Val::Bytes(b)) if *f2 == field => Some(b.clone()),
            _ => None,
        })
        .collect()
}

fn get_varint(fields: &[(u32, Val)], field: u32) -> Option<u64> {
    fields.iter().find_map(|(f, v)| match (f, v) {
        (f2, Val::Varint(x)) if *f2 == field => Some(*x),
        _ => None,
    })
}

fn get_string(fields: &[(u32, Val)], field: u32) -> String {
    match get_bytes(fields, field).first() {
        Some(b) => String::from_utf8_lossy(b).into_owned(),
        None => String::new(),
    }
}

/// 读 `repeated int64` —— ⚠️ **两种编码都要吃**（这一格是本刀最贵的一处）：
///   · **packed**（wire 2）：一个字节串里塞多个 varint（Rust 侧自己写的形状）；
///   · **非 packed**（wire 0）：逐个 varint（onnx 的 C++ 序列化器写的形状）。
///   proto3 允许两者，**解析器必须都接受** ⇒ ⇒ 只认一种的读回器就是**瞎的**。
fn get_int64s(fields: &[(u32, Val)], field: u32) -> Vec<i64> {
    let mut out = Vec::new();
    for (f, v) in fields {
        if *f != field {
            continue;
        }
        match v {
            Val::Bytes(b) => out.extend(decode_packed_i64(b)),
            Val::Varint(x) => out.push(*x as i64),
        }
    }
    out
}

fn decode_packed_i64(buf: &[u8]) -> Vec<i64> {
    let mut out = Vec::new();
    let mut i = 0usize;
    while i < buf.len() {
        match read_varint(buf, i) {
            Ok((v, n)) => {
                out.push(v as i64);
                i += n;
            }
            Err(_) => break,
        }
    }
    out
}
// ═══════════════════════════════════════════════════════════════
// 模型结构 ＋ 解析 ＋ 规范化行
// ═══════════════════════════════════════════════════════════════

#[derive(Clone, Debug)]
struct Attr {
    name: String,
    atype: i64,
    ints: Vec<i64>,
    ival: i64,
    fval: f32,
}

#[derive(Clone, Debug)]
struct Node {
    op_type: String,
    name: String,
    domain: String,
    inputs: Vec<String>,
    outputs: Vec<String>,
    attrs: Vec<Attr>,
}

#[derive(Clone, Debug)]
struct Tensor {
    name: String,
    dims: Vec<i64>,
    dtype: i64,
    raw: Vec<u8>,
}

#[derive(Clone, Debug)]
struct ValueInfo {
    name: String,
    elem: i64,
    dims: Vec<Option<i64>>,
}

#[derive(Clone, Debug)]
struct Model {
    ir_version: i64,
    opsets: Vec<(String, i64)>,
    graph_name: String,
    nodes: Vec<Node>,
    inits: Vec<Tensor>,
    inputs: Vec<ValueInfo>,
    outputs: Vec<ValueInfo>,
}

fn parse_attr(buf: &[u8]) -> Result<Attr, String> {
    let f = parse_msg(buf)?;
    Ok(Attr {
        name: get_string(&f, 1),
        atype: get_varint(&f, 20).unwrap_or(0) as i64,
        ints: get_int64s(&f, 8),
        ival: get_varint(&f, 3).unwrap_or(0) as i64,
        fval: f32::from_bits(get_varint(&f, 2).unwrap_or(0) as u32),
    })
}

fn parse_node(buf: &[u8]) -> Result<Node, String> {
    let f = parse_msg(buf)?;
    let mut attrs = Vec::new();
    for a in get_bytes(&f, 5) {
        attrs.push(parse_attr(&a)?);
    }
    Ok(Node {
        op_type: get_string(&f, 4),
        name: get_string(&f, 3),
        domain: get_string(&f, 7),
        inputs: get_bytes(&f, 1)
            .iter()
            .map(|b| String::from_utf8_lossy(b).into_owned())
            .collect(),
        outputs: get_bytes(&f, 2)
            .iter()
            .map(|b| String::from_utf8_lossy(b).into_owned())
            .collect(),
        attrs,
    })
}

fn parse_tensor(buf: &[u8]) -> Result<Tensor, String> {
    let f = parse_msg(buf)?;
    Ok(Tensor {
        name: get_string(&f, 8),
        dims: get_int64s(&f, 1),
        dtype: get_varint(&f, 2).unwrap_or(0) as i64,
        raw: get_bytes(&f, 9).first().cloned().unwrap_or_default(),
    })
}

fn parse_value_info(buf: &[u8]) -> Result<ValueInfo, String> {
    let f = parse_msg(buf)?;
    let mut elem = 0i64;
    let mut dims: Vec<Option<i64>> = Vec::new();
    if let Some(tp) = get_bytes(&f, 2).first() {
        let tf = parse_msg(tp)?;
        if let Some(tt) = get_bytes(&tf, 1).first() {
            let ttf = parse_msg(tt)?;
            elem = get_varint(&ttf, 1).unwrap_or(0) as i64;
            if let Some(sh) = get_bytes(&ttf, 2).first() {
                let shf = parse_msg(sh)?;
                for d in get_bytes(&shf, 1) {
                    let df = parse_msg(&d)?;
                    dims.push(match get_varint(&df, 1) {
                        Some(v) => Some(v as i64),
                        None => None,
                    });
                }
            }
        }
    }
    Ok(ValueInfo {
        name: get_string(&f, 1),
        elem,
        dims,
    })
}

fn parse_model(buf: &[u8]) -> Result<Model, String> {
    let f = parse_msg(buf)?;
    let mut opsets = Vec::new();
    for o in get_bytes(&f, 8) {
        let of = parse_msg(&o)?;
        opsets.push((get_string(&of, 1), get_varint(&of, 2).unwrap_or(0) as i64));
    }
    let graph_bytes = get_bytes(&f, 7);
    let g = graph_bytes
        .first()
        .ok_or_else(|| "模型里没有 graph".to_string())?;
    let gf = parse_msg(g)?;
    let mut nodes = Vec::new();
    for n in get_bytes(&gf, 1) {
        nodes.push(parse_node(&n)?);
    }
    let mut inits = Vec::new();
    for t in get_bytes(&gf, 5) {
        inits.push(parse_tensor(&t)?);
    }
    let mut inputs = Vec::new();
    for v in get_bytes(&gf, 11) {
        inputs.push(parse_value_info(&v)?);
    }
    let mut outputs = Vec::new();
    for v in get_bytes(&gf, 12) {
        outputs.push(parse_value_info(&v)?);
    }
    Ok(Model {
        ir_version: get_varint(&f, 1).unwrap_or(0) as i64,
        opsets,
        graph_name: get_string(&gf, 2),
        nodes,
        inits,
        inputs,
        outputs,
    })
}

fn dims_str(dims: &[Option<i64>]) -> String {
    dims.iter()
        .map(|d| match d {
            Some(v) => v.to_string(),
            None => "?".to_string(),
        })
        .collect::<Vec<_>>()
        .join(",")
}

fn attr_value(a: &Attr) -> String {
    match a.atype {
        7 => format!(
            "ints:{}",
            a.ints
                .iter()
                .map(|v| v.to_string())
                .collect::<Vec<_>>()
                .join(",")
        ),
        2 => format!("int:{}", a.ival),
        1 => format!("float:{:08x}", a.fval.to_bits()),
        t => format!("type:{t}"),
    }
}

/// 规范化行（摘要的输入）—— 与父仓 Python oracle 同一份口径。
fn canonical_lines(m: &Model) -> Vec<String> {
    let mut lines = Vec::new();
    lines.push(format!("ir_version={}", m.ir_version));
    for (d, v) in &m.opsets {
        lines.push(format!("opset={d}|{v}"));
    }
    lines.push(format!("graph_name={}", m.graph_name));
    for (i, n) in m.nodes.iter().enumerate() {
        let attrs: Vec<String> = n
            .attrs
            .iter()
            .map(|a| format!("{}:{}:{}", a.name, a.atype, attr_value(a)))
            .collect();
        lines.push(format!(
            "node|{}|{}|name={}|domain={}|in={}|out={}|attrs={}",
            i,
            n.op_type,
            n.name,
            n.domain,
            n.inputs.join(","),
            n.outputs.join(","),
            attrs.join(";")
        ));
    }
    for t in &m.inits {
        lines.push(format!(
            "init|{}|dims={}|dtype={}|sha256={}",
            t.name,
            t.dims
                .iter()
                .map(|d| d.to_string())
                .collect::<Vec<_>>()
                .join(","),
            t.dtype,
            sha256_hex(&t.raw)
        ));
    }
    for v in &m.inputs {
        lines.push(format!(
            "gin|{}|elem={}|dims={}",
            v.name,
            v.elem,
            dims_str(&v.dims)
        ));
    }
    for v in &m.outputs {
        lines.push(format!(
            "gout|{}|elem={}|dims={}",
            v.name,
            v.elem,
            dims_str(&v.dims)
        ));
    }
    lines
}

fn digest_of_lines(lines: &[String]) -> String {
    let mut blob = String::new();
    for l in lines {
        blob.push_str(l);
        blob.push('\n');
    }
    sha256_hex(blob.as_bytes())
}

/// structure 档：把 init 行里的 payload（权重字节的 sha256）掩掉。
fn mask_payload(line: &str) -> String {
    match line.rfind("|sha256=") {
        Some(cut) => format!("{}|sha256=*", &line[..cut]),
        None => line.to_string(),
    }
}
// ═══════════════════════════════════════════════════════════════
// numpy legacy 随机数（逐位复现）
// ═══════════════════════════════════════════════════════════════

/// 标准 MT19937（init_genrand 播种 ＋ 标准 twist ＋ 标准 tempering）。
struct Mt19937 {
    key: [u32; 624],
    pos: usize,
}

impl Mt19937 {
    fn new(seed: u32) -> Self {
        let mut key = [0u32; 624];
        key[0] = seed;
        for i in 1..624 {
            key[i] = 1812433253u32
                .wrapping_mul(key[i - 1] ^ (key[i - 1] >> 30))
                .wrapping_add(i as u32);
        }
        Mt19937 { key, pos: 624 }
    }

    fn twist(&mut self) {
        const N: usize = 624;
        const M: usize = 397;
        for i in 0..(N - M) {
            let y = (self.key[i] & 0x8000_0000) | (self.key[i + 1] & 0x7fff_ffff);
            self.key[i] = self.key[i + M] ^ (y >> 1) ^ if y & 1 != 0 { 0x9908_b0df } else { 0 };
        }
        for i in (N - M)..(N - 1) {
            let y = (self.key[i] & 0x8000_0000) | (self.key[i + 1] & 0x7fff_ffff);
            self.key[i] = self.key[i - (N - M)] ^ (y >> 1) ^ if y & 1 != 0 { 0x9908_b0df } else { 0 };
        }
        let y = (self.key[N - 1] & 0x8000_0000) | (self.key[0] & 0x7fff_ffff);
        self.key[N - 1] = self.key[M - 1] ^ (y >> 1) ^ if y & 1 != 0 { 0x9908_b0df } else { 0 };
    }

    fn next_u32(&mut self) -> u32 {
        if self.pos == 624 {
            self.twist();
            self.pos = 0;
        }
        let mut y = self.key[self.pos];
        self.pos += 1;
        y ^= y >> 11;
        y ^= (y << 7) & 0x9d2c_5680;
        y ^= (y << 15) & 0xefc6_0000;
        y ^= y >> 18;
        y
    }

    /// numpy legacy 的 `rk_double`：两次 32 位抽取各取 27/26 位拼成 53 位。
    fn rk_double(&mut self) -> f64 {
        let a = self.next_u32() >> 5;
        let b = self.next_u32() >> 6;
        ((a as u64) << 26 | (b as u64)) as f64 * (1.0 / 9007199254740992.0)
    }
}

/// numpy legacy 的 `RandomState.standard_normal`：polar（Marsaglia）法。
/// **先返回 f·x2，把 f·x1 缓存起来**（下一次调用取缓存）。
struct LegacyGauss {
    mt: Mt19937,
    has_cached: bool,
    cached: f64,
}

impl LegacyGauss {
    fn new(seed: u32) -> Self {
        LegacyGauss {
            mt: Mt19937::new(seed),
            has_cached: false,
            cached: 0.0,
        }
    }

    fn randn(&mut self) -> f64 {
        if self.has_cached {
            self.has_cached = false;
            return self.cached;
        }
        loop {
            let x1 = 2.0 * self.mt.rk_double() - 1.0;
            let x2 = 2.0 * self.mt.rk_double() - 1.0;
            let r2 = x1 * x1 + x2 * x2;
            if r2 > 0.0 && r2 < 1.0 {
                let f = (-2.0 * r2.ln() / r2).sqrt();
                self.cached = f * x1;
                self.has_cached = true;
                return f * x2;
            }
        }
    }
}

fn fnv1a64(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

// ═══════════════════════════════════════════════════════════════
// 建图
// ═══════════════════════════════════════════════════════════════

fn tensor_proto(name: &str, dims: &[i64], raw: &[u8]) -> Vec<u8> {
    let mut b = Vec::new();
    f_packed_i64(&mut b, 1, dims);
    f_i32(&mut b, 2, 1); // FLOAT
    f_str(&mut b, 8, name);
    f_bytes(&mut b, 9, raw);
    b
}

fn attr_ints(name: &str, vals: &[i64]) -> Vec<u8> {
    let mut b = Vec::new();
    f_str(&mut b, 1, name);
    f_packed_i64(&mut b, 8, vals);
    f_varint(&mut b, 20, 7); // AttributeType::INTS
    b
}

fn attr_int(name: &str, v: i64) -> Vec<u8> {
    let mut b = Vec::new();
    f_str(&mut b, 1, name);
    f_i64(&mut b, 3, v);
    f_varint(&mut b, 20, 2); // AttributeType::INT
    b
}

fn node_proto(op: &str, inputs: &[String], outputs: &[String], attrs: &[Vec<u8>]) -> Vec<u8> {
    let mut b = Vec::new();
    for i in inputs {
        f_str(&mut b, 1, i);
    }
    for o in outputs {
        f_str(&mut b, 2, o);
    }
    f_str(&mut b, 4, op);
    for a in attrs {
        f_bytes(&mut b, 5, a);
    }
    b
}

fn value_info_proto(name: &str, elem: i32, dims: &[i64]) -> Vec<u8> {
    let mut shape = Vec::new();
    for d in dims {
        let mut dim = Vec::new();
        f_i64(&mut dim, 1, *d);
        f_bytes(&mut shape, 1, &dim);
    }
    let mut tt = Vec::new();
    f_i32(&mut tt, 1, elem);
    f_bytes(&mut tt, 2, &shape);
    let mut tp = Vec::new();
    f_bytes(&mut tp, 1, &tt);
    let mut vi = Vec::new();
    f_str(&mut vi, 1, name);
    f_bytes(&mut vi, 2, &tp);
    vi
}

fn build_model(size: i64) -> Vec<u8> {
    let chans = [64usize, 64, 128, 128];
    let mut nodes: Vec<Vec<u8>> = Vec::new();
    let mut inits: Vec<Vec<u8>> = Vec::new();
    let mut cin = 3usize;
    let mut prev = String::from("input");
    for (i, cout) in chans.iter().enumerate() {
        let name = format!("c{i}");
        let seed = (fnv1a64(&name) % (1u64 << 31)) as u32;
        let mut g = LegacyGauss::new(seed);
        let mut data = Vec::with_capacity(cout * cin * 9 * 4);
        for _ in 0..(cout * cin * 9) {
            let v = (g.randn() as f32) * 0.02f32;
            data.extend_from_slice(&v.to_le_bytes());
        }
        inits.push(tensor_proto(
            &format!("{name}_w"),
            &[*cout as i64, cin as i64, 3, 3],
            &data,
        ));
        inits.push(tensor_proto(&format!("{name}_b"), &[*cout as i64], &vec![0u8; cout * 4]));
        nodes.push(node_proto(
            "Conv",
            &[prev.clone(), format!("{name}_w"), format!("{name}_b")],
            &[format!("{name}_o")],
            &[
                attr_ints("kernel_shape", &[3, 3]),
                attr_ints("pads", &[1, 1, 1, 1]),
                attr_ints("strides", &[1, 1]),
            ],
        ));
        nodes.push(node_proto(
            "Relu",
            &[format!("{name}_o")],
            &[format!("r{i}_o")],
            &[],
        ));
        prev = format!("r{i}_o");
        cin = *cout;
    }
    nodes.push(node_proto(
        "MaxPool",
        &[prev],
        &["pool_o".to_string()],
        &[attr_ints("kernel_shape", &[2, 2]), attr_ints("strides", &[2, 2])],
    ));
    nodes.push(node_proto(
        "GlobalAveragePool",
        &["pool_o".to_string()],
        &["gap_o".to_string()],
        &[],
    ));
    nodes.push(node_proto(
        "Flatten",
        &["gap_o".to_string()],
        &["flat_o".to_string()],
        &[attr_int("axis", 1)],
    ));
    let mut g = LegacyGauss::new(99);
    let mut data = Vec::with_capacity(cin * 128 * 4);
    for _ in 0..(cin * 128) {
        let v = (g.randn() as f32) * 0.02f32;
        data.extend_from_slice(&v.to_le_bytes());
    }
    inits.push(tensor_proto("gemm_w", &[cin as i64, 128], &data));
    inits.push(tensor_proto("gemm_b", &[128], &vec![0u8; 512]));
    nodes.push(node_proto(
        "Gemm",
        &["flat_o".to_string(), "gemm_w".to_string(), "gemm_b".to_string()],
        &["output".to_string()],
        &[],
    ));

    let mut graph = Vec::new();
    for n in &nodes {
        f_bytes(&mut graph, 1, n);
    }
    f_str(&mut graph, 2, "probe_conv_gemm");
    for t in &inits {
        f_bytes(&mut graph, 5, t);
    }
    let inp = value_info_proto("input", 1, &[1, 3, size, size]);
    let outp = value_info_proto("output", 1, &[1, 128]);
    f_bytes(&mut graph, 11, &inp);
    f_bytes(&mut graph, 12, &outp);

    let mut model = Vec::new();
    f_i64(&mut model, 1, 8); // ir_version
    f_bytes(&mut model, 7, &graph);
    let mut opset = Vec::new();
    f_str(&mut opset, 1, "");
    f_i64(&mut opset, 2, 13);
    f_bytes(&mut model, 8, &opset);
    model
}
/// hex 文本 → 字节（负控样本以 hex 文本入仓 ⇒ ⇒ 可 diff、可审计）。
fn hex_to_bytes(s: &str) -> Option<Vec<u8>> {
    // ⚠️ **只吃非注释行** —— 注释里也有十六进制字符（`Conv`、`c0_w`…）⇒ ⇒ 全文件
    //   过滤 hex 字符会把注释也编进去 ⇒ ⇒ 解出来的字节是垃圾（实测撞到 wire type 4）。
    let body: String = s
        .lines()
        .filter(|l| !l.trim_start().starts_with('#'))
        .collect::<Vec<_>>()
        .join("");
    let cleaned: String = body.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if cleaned.len() % 2 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(cleaned.len() / 2);
    let bytes = cleaned.as_bytes();
    for pair in bytes.chunks(2) {
        let hi = (pair[0] as char).to_digit(16)?;
        let lo = (pair[1] as char).to_digit(16)?;
        out.push(((hi << 4) | lo) as u8);
    }
    Some(out)
}

/// 负控样本的默认位置：`<repo>/fixtures/probe-model-python-shape.hex`
/// （相对可执行文件往上 5 级：`target/release` → `target` → crate → `tools` →
/// `bench-helper-apk` → `<repo>`）。
fn default_fixture_path() -> Option<std::path::PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    let repo = dir
        .parent()?
        .parent()?
        .parent()?
        .parent()?
        .parent()?;
    Some(repo.join("fixtures").join("probe-model-python-shape.hex"))
}

/// 与入仓的 Python 负控样本**同语义**、但用 **packed** 编码写的同一张图。
fn build_shape_fixture_packed() -> Vec<u8> {
    let mut w = Vec::new();
    for i in 0..(4 * 3 * 3 * 3) {
        w.extend_from_slice(&(i as f32).to_le_bytes());
    }
    let mut b = Vec::new();
    for i in 0..4 {
        b.extend_from_slice(&(i as f32).to_le_bytes());
    }
    let inits = vec![
        tensor_proto("c0_w", &[4, 3, 3, 3], &w),
        tensor_proto("c0_b", &[4], &b),
    ];
    let node = node_proto(
        "Conv",
        &["input".to_string(), "c0_w".to_string(), "c0_b".to_string()],
        &["c0_o".to_string()],
        &[
            attr_ints("kernel_shape", &[3, 3]),
            attr_ints("pads", &[1, 1, 1, 1]),
            attr_ints("strides", &[1, 1]),
        ],
    );
    let inp = value_info_proto("input", 1, &[1, 3, 8, 8]);
    let outp = value_info_proto("c0_o", 1, &[1, 4, 8, 8]);
    let mut graph = Vec::new();
    f_bytes(&mut graph, 1, &node);
    f_str(&mut graph, 2, "probe_shape_fixture");
    for t in &inits {
        f_bytes(&mut graph, 5, t);
    }
    f_bytes(&mut graph, 11, &inp);
    f_bytes(&mut graph, 12, &outp);
    let mut model = Vec::new();
    f_i64(&mut model, 1, 8);
    f_bytes(&mut model, 7, &graph);
    let mut opset = Vec::new();
    f_str(&mut opset, 1, "");
    f_i64(&mut opset, 2, 13);
    f_bytes(&mut model, 8, &opset);
    model
}

/// ⚠️ **负控：读回器读得懂「别人写的字节」吗？**
///
/// 本工具写的 `repeated int64` 是 **packed**，而 onnx 的 C++ 序列化器写的是**非 packed**
/// ⇒ ⇒ 只认一种的读回器就是**瞎的**（它只在自己造的尺子上量过）。
/// 这一格拿**入仓的 Python 产物**（hex 文本）与本工具写的 packed 版**对读**。
///
/// 返回：`Err(消息)` ＝ **判不了**（样本不在／读不动）；`Ok(问题列表)` ＝ 有红项。
fn check_foreign_encoding(args: &[String]) -> Result<Vec<String>, String> {
    let mut fixture: Option<String> = None;
    let mut i = 0usize;
    while i < args.len() {
        if args[i] == "--fixture" {
            i += 1;
            fixture = args.get(i).cloned();
        }
        i += 1;
    }
    let path = match fixture.or_else(|| default_fixture_path().map(|p| p.to_string_lossy().into_owned())) {
        Some(p) => p,
        None => return Err("找不到负控样本的默认位置（用 --fixture <path> 指定）".to_string()),
    };
    let text = fs::read_to_string(&path).map_err(|e| format!("读不动负控样本 {path}：{e}"))?;
    let py_bytes = hex_to_bytes(&text).ok_or_else(|| format!("负控样本不是合法 hex：{path}"))?;
    let py_m = parse_model(&py_bytes).map_err(|e| format!("读不回来 Python 写的样本：{e}"))?;
    let ru_m =
        parse_model(&build_shape_fixture_packed()).map_err(|e| format!("读不回来本工具写的 packed 版：{e}"))?;
    let mut problems: Vec<String> = Vec::new();
    let py_lines: Vec<String> = canonical_lines(&py_m).iter().map(|l| mask_payload(l)).collect();
    let ru_lines: Vec<String> = canonical_lines(&ru_m).iter().map(|l| mask_payload(l)).collect();
    if py_lines != ru_lines {
        problems.push(format!(
            "两种编码读出来的结构不一样（python={py_lines:?} / rust={ru_lines:?}）"
        ));
    }
    if py_m.inits.len() != 2 || py_m.inits[0].dims != vec![4, 3, 3, 3] {
        problems.push("读不出 Python 样本的 dims（非 packed）".to_string());
    }
    match py_m
        .nodes
        .first()
        .and_then(|n| n.attrs.iter().find(|a| a.name == "kernel_shape"))
    {
        Some(a) if a.ints == vec![3, 3] => {}
        _ => problems.push("读不出 Python 样本的 ints（非 packed）".to_string()),
    }
    if py_m.inputs.len() != 1
        || py_m.inputs[0].dims != vec![Some(1), Some(3), Some(8), Some(8)]
    {
        problems.push("读不出 Python 样本的 input dims（非 packed）".to_string());
    }
    Ok(problems)
}

// ═══════════════════════════════════════════════════════════════
// CLI
// ═══════════════════════════════════════════════════════════════

fn usage() {
    eprintln!("用法：");
    eprintln!("  onnx-probe make --out <PATH> [--size N] [--conv-seed-scheme fnv1a]");
    eprintln!("  onnx-probe digest <PATH> [--print-lines]");
    eprintln!("  onnx-probe verify <A> <B> [--scope structure|full]");
    eprintln!("  onnx-probe self-test");
    eprintln!("退出码：0=通过／1=判红／2=判不了");
}

fn load_lines(path: &str) -> Result<Vec<String>, String> {
    let bytes = fs::read(path).map_err(|e| format!("读不动 {path}：{e}"))?;
    let m = parse_model(&bytes).map_err(|e| format!("解析失败 {path}：{e}"))?;
    Ok(canonical_lines(&m))
}

fn cmd_make(args: &[String]) -> i32 {
    let mut out_path: Option<String> = None;
    let mut size: i64 = 256;
    let mut scheme = String::from("fnv1a");
    let mut i = 0usize;
    while i < args.len() {
        match args[i].as_str() {
            "--out" => {
                i += 1;
                out_path = args.get(i).cloned();
            }
            "--size" => {
                i += 1;
                size = args
                    .get(i)
                    .and_then(|s| s.parse::<i64>().ok())
                    .unwrap_or(-1);
            }
            "--conv-seed-scheme" => {
                i += 1;
                scheme = args.get(i).cloned().unwrap_or_default();
            }
            other => {
                eprintln!("判不了：未知参数 {other}");
                return 2;
            }
        }
        i += 1;
    }
    let Some(out_path) = out_path else {
        eprintln!("判不了：缺 --out");
        return 2;
    };
    if size <= 0 {
        eprintln!("判不了：--size 非法");
        return 2;
    }
    if scheme != "fnv1a" {
        eprintln!("判不了：未知的种子方案 {scheme}");
        return 2;
    }
    let bytes = build_model(size);
    let p = Path::new(&out_path);
    if let Some(parent) = p.parent() {
        if !parent.as_os_str().is_empty() {
            let _ = fs::create_dir_all(parent);
        }
    }
    if let Err(e) = fs::write(p, &bytes) {
        eprintln!("判不了：写不出去 {out_path}：{e}");
        return 2;
    }
    let lines = match parse_model(&bytes) {
        Ok(m) => canonical_lines(&m),
        Err(e) => {
            eprintln!("判不了：自己写的产物读不回来：{e}");
            return 2;
        }
    };
    println!("wrote {out_path} ({} bytes)", bytes.len());
    println!("DIGEST {}", digest_of_lines(&lines));
    0
}

fn cmd_digest(args: &[String]) -> i32 {
    let mut path: Option<String> = None;
    let mut print_lines = false;
    for a in args {
        if a == "--print-lines" {
            print_lines = true;
        } else if path.is_none() {
            path = Some(a.clone());
        } else {
            eprintln!("判不了：多余参数 {a}");
            return 2;
        }
    }
    let Some(path) = path else {
        eprintln!("判不了：缺路径");
        return 2;
    };
    let lines = match load_lines(&path) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("判不了：{e}");
            return 2;
        }
    };
    println!("DIGEST {}", digest_of_lines(&lines));
    if print_lines {
        for l in &lines {
            println!("{l}");
        }
    }
    0
}

fn cmd_verify(args: &[String]) -> i32 {
    let mut files: Vec<String> = Vec::new();
    let mut scope = String::from("structure");
    let mut i = 0usize;
    while i < args.len() {
        match args[i].as_str() {
            "--scope" => {
                i += 1;
                scope = args.get(i).cloned().unwrap_or_default();
            }
            s if s.starts_with("--") => {
                eprintln!("判不了：未知参数 {s}");
                return 2;
            }
            s => files.push(s.to_string()),
        }
        i += 1;
    }
    if files.len() != 2 {
        eprintln!("判不了：要两个路径");
        return 2;
    }
    if scope != "structure" && scope != "full" {
        eprintln!("判不了：未知 scope {scope}");
        return 2;
    }
    let la = match load_lines(&files[0]) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("判不了：{e}");
            return 2;
        }
    };
    let lb = match load_lines(&files[1]) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("判不了：{e}");
            return 2;
        }
    };
    let mut diffs: Vec<String> = Vec::new();
    if la.len() != lb.len() {
        diffs.push(format!("规范行条数：{} != {}", la.len(), lb.len()));
    }
    for (idx, (x, y)) in la.iter().zip(lb.iter()).enumerate() {
        let (x2, y2) = if scope == "structure" {
            (mask_payload(x), mask_payload(y))
        } else {
            (x.clone(), y.clone())
        };
        if x2 != y2 {
            diffs.push(format!("DIFF: line {idx}: {y2} != {x2}"));
        }
    }
    if diffs.is_empty() {
        println!("OK: {} == {} (scope={scope})", files[0], files[1]);
        0
    } else {
        for d in &diffs {
            eprintln!("{d}");
        }
        eprintln!("{} 处对不上", diffs.len());
        1
    }
}

// ═══════════════════════════════════════════════════════════════
// 自检
// ═══════════════════════════════════════════════════════════════

/// numpy 2.3.1 的真值（父仓用 numpy 实测并逐位对拍过）。
const TRUTH_99: [f64; 8] = [
    -0.14235884270194815,
    2.0572217375814947,
    0.2832619411060342,
    1.329811978256545,
    -0.1546218510474288,
    -0.06903085913008591,
    0.7551804850779186,
    0.8256466485126221,
];

/// 同一个序列转 f32 再乘 0.02 之后的值（**产物真正用到的那一档**）。
const TRUTH_99_F32: [f64; 8] = [
    -0.002847176743671298,
    0.04114443063735962,
    0.005665238946676254,
    0.02659623883664608,
    -0.0030924370512366295,
    -0.0013806171482428908,
    0.015103609301149845,
    0.016512932255864143,
];

const TRUTH_0: [f64; 4] = [
    1.764052345967664,
    0.4001572083672233,
    0.9787379841057392,
    2.240893199201458,
];

const TRUTH_12345: [f64; 4] = [
    -0.20470765948471295,
    0.47894333805754824,
    -0.5194387150567381,
    -0.55573030434749,
];

const TRUTH_999: [f64; 4] = [
    0.12715784398970825,
    1.4018908824849983,
    0.31481498673474084,
    -0.8584491643464739,
];

fn check_truth(failures: &mut Vec<String>, seed: u32, truth: &[f64]) {
    let mut g = LegacyGauss::new(seed);
    for (i, t) in truth.iter().enumerate() {
        let got = g.randn();
        let diff = (got - t).abs();
        let tol = 1e-15 * t.abs().max(1.0);
        if diff > tol {
            failures.push(format!(
                "numpy 真值对不上：seed {seed} 第 {i} 个：{got} vs {t}（差 {diff}）"
            ));
        }
    }
}

fn cmd_self_test(args: &[String]) -> i32 {
    let mut failures: Vec<String> = Vec::new();

    if sha256_hex(b"abc") != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" {
        failures.push("sha256(\"abc\") 不对".to_string());
    }
    if sha256_hex(b"") != "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" {
        failures.push("sha256(\"\") 不对".to_string());
    }

    check_truth(&mut failures, 99, &TRUTH_99);
    check_truth(&mut failures, 0, &TRUTH_0);
    check_truth(&mut failures, 12345, &TRUTH_12345);
    check_truth(&mut failures, 999, &TRUTH_999);

    // f32 那一档（产物真正用的）必须**逐位**相同。
    {
        let mut g = LegacyGauss::new(99);
        for (i, t) in TRUTH_99_F32.iter().enumerate() {
            let got = (g.randn() as f32) * 0.02f32;
            if got.to_bits() != (*t as f32).to_bits() {
                failures.push(format!("f32 权重对不上：第 {i} 个：{got} vs {t}"));
            }
        }
    }

    // 结构规格。
    // ⚠️ **大小是 Rust 侧的定值**：Python 的 onnx 序列化多写 11 B（框架细节），
    //   而**语义**由规范化摘要承担 ⇒ ⇒ 这里比的是本工具自己的字节数。
    let bytes = build_model(256);
    if bytes.len() != 1_107_604 {
        failures.push(format!("产物大小不对：{} != 1107604", bytes.len()));
    }
    let m = match parse_model(&bytes) {
        Ok(m) => m,
        Err(e) => {
            failures.push(format!("自己写的产物读不回来：{e}"));
            Model {
                ir_version: 0,
                opsets: Vec::new(),
                graph_name: String::new(),
                nodes: Vec::new(),
                inits: Vec::new(),
                inputs: Vec::new(),
                outputs: Vec::new(),
            }
        }
    };
    if m.ir_version != 8 {
        failures.push(format!("ir_version 不对：{}", m.ir_version));
    }
    if m.opsets.len() != 1 || m.opsets[0].0 != "" || m.opsets[0].1 != 13 {
        failures.push(format!("opset 不对：{:?}", m.opsets));
    }
    if m.graph_name != "probe_conv_gemm" {
        failures.push(format!("图名不对：{}", m.graph_name));
    }
    let expect_ops = [
        "Conv", "Relu", "Conv", "Relu", "Conv", "Relu", "Conv", "Relu", "MaxPool",
        "GlobalAveragePool", "Flatten", "Gemm",
    ];
    if m.nodes.len() != expect_ops.len() {
        failures.push(format!("节点数不对：{} != {}", m.nodes.len(), expect_ops.len()));
    } else {
        for (i, want) in expect_ops.iter().enumerate() {
            if m.nodes[i].op_type != *want {
                failures.push(format!(
                    "节点 {} 的 op_type 不对：{} != {}",
                    i, m.nodes[i].op_type, want
                ));
            }
        }
    }
    let expect_dims: Vec<Vec<i64>> = vec![
        vec![64, 3, 3, 3],
        vec![64],
        vec![64, 64, 3, 3],
        vec![64],
        vec![128, 64, 3, 3],
        vec![128],
        vec![128, 128, 3, 3],
        vec![128],
        vec![128, 128],
        vec![128],
    ];
    if m.inits.len() != expect_dims.len() {
        failures.push(format!("初始化器数不对：{} != {}", m.inits.len(), expect_dims.len()));
    } else {
        for (i, want) in expect_dims.iter().enumerate() {
            if m.inits[i].dims != *want {
                failures.push(format!(
                    "初始化器 {} 的维度不对：{:?} != {:?}",
                    i, m.inits[i].dims, want
                ));
            }
            if m.inits[i].dtype != 1 {
                failures.push(format!("初始化器 {} 的 dtype 不是 FLOAT", i));
            }
        }
    }
    if m.inputs.len() != 1 || m.inputs[0].name != "input" {
        failures.push("图输入不对".to_string());
    }
    if m.outputs.len() != 1 || m.outputs[0].name != "output" {
        failures.push("图输出不对".to_string());
    }

    // 两次生成必须逐字节相同（**旧脚本做不到这一条**）。
    if build_model(256) != bytes {
        failures.push("两次生成的产物不是逐字节相同".to_string());
    }

    // 摘要稳定。
    let lines = canonical_lines(&m);
    let mut blob = String::new();
    for l in &lines {
        blob.push_str(l);
        blob.push('\n');
    }
    if digest_of_lines(&lines) != sha256_hex(blob.as_bytes()) {
        failures.push("摘要与独立复算不一致".to_string());
    }
    if lines.len() != 27 {
        failures.push(format!("规范行条数不对：{} != 27", lines.len()));
    }

    // ⚠️ **负控必须过** —— 读回器读不懂「别人写的字节」⇒ ⇒ 那些对照读数就是**尺子失明**。
    match check_foreign_encoding(args) {
        Ok(problems) => failures.extend(problems),
        Err(msg) => {
            eprintln!("判不了：{msg}");
            return 2;
        }
    }

    if !failures.is_empty() {
        for f in &failures {
            eprintln!("FAIL：{f}");
        }
        eprintln!("{} 处自检不过", failures.len());
        return 1;
    }
    println!("OK: self-test");
    0
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let code = if args.is_empty() {
        usage();
        2
    } else {
        match args[0].as_str() {
            "make" => cmd_make(&args[1..]),
            "digest" => cmd_digest(&args[1..]),
            "verify" => cmd_verify(&args[1..]),
            "self-test" => cmd_self_test(&args[1..]),
            other => {
                eprintln!("未知子命令：{other}");
                usage();
                2
            }
        }
    };
    std::process::exit(code);
}