//! 跨档一致性（cross-tier parity）—— 「加速档算的是不是同一件事」。
//!
//! # 为什么要有这一层
//!
//! 「输出含期望串」只能证明「**这一题**答对了」⇒ ⇒ 证明不了「加速路径与 CPU 路径
//! 算出来的是同一个东西」⇒ ⇒ 一个**算错了**的加速档完全可能**碰巧**答对那一题
//! ⇒ ⇒ 只靠期望串这一道判据，加速档可以「算错却报可用」。
//!
//! # 判据
//!
//! 同一 **后端 ＋ 同一模型 ＋ 同一能力槽 ＋ 同一权重件** 的一族格子里，CPU 档是
//! **基准**，其余（加速）档的**正确性输出**必须与基准**逐字一致**（归一化后）
//! ⇒ ⇒ 不一致 ⇒ 「可用但结果不对」（**不是**「可用」）。
//!
//! # 口径
//!
//! - 只比**正确性题**的输出（固定题、固定期望串）⇒ ⇒ 吞吐题那 150 字自由文本在
//!   CPU 与 GPU 上本来就可能逐 token 不同 ⇒ ⇒ 拿它比是**假判据**。
//! - 归一化 ＝ 去首尾空白 ＋ 去尾部成句标点 ⇒ ⇒ 「42」「42。」「**42**」算同一个；
//!   「42」与「43」是**分歧**。
//! - 基准档自己没跑出结果 ⇒ **不比**（未判定）⇒ ⇒ **不许**拿别的档当基准。
//! - 加速档回落 CPU（accel_effective ＝ false）⇒ **不比**（它的读数不是那一档的）。
//! - 权重件身份没采到 ⇒ **不比**（没法确认与基准档是同一份权重）。

use crate::neuron_android::{CellOutcome, CellResult, CorrectnessVerdict, Reason, ReasonKind};
use std::collections::BTreeMap;

/// 一格的跨档一致性结论。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CrossTierParity {
    /// 这一格是**基准档**（CPU）—— 不参与比较。
    Reference,
    /// 与基准档**逐字一致**（归一化后）⇒ 算的是同一件事。
    Consistent,
    /// 与基准档**不一致** ⇒ 加速路径算出来的不是同一件事。
    Divergent,
    /// 没得比（基准档没跑出来 / 权重不是同一份 / 这一格没跑 / 回落 CPU）。
    NotComparable,
}

impl CrossTierParity {
    /// 人话标签。
    pub fn label(&self) -> &'static str {
        match self {
            CrossTierParity::Reference => "基准档",
            CrossTierParity::Consistent => "与基准档逐字一致",
            CrossTierParity::Divergent => "与基准档不一致",
            CrossTierParity::NotComparable => "未判定",
        }
    }
}

/// 一格的跨档一致性结论（带人话说明）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CrossTierVerdict {
    /// 这一格的 cell id。
    pub cell_id: String,
    /// 基准档的 cell id（`None` ⇒ 没有基准）。
    pub reference_cell_id: Option<String>,
    /// 结论。
    pub parity: CrossTierParity,
    /// 人话说明（**不许**留白）。
    pub detail: String,
}

/// 归一化：去首尾空白 ＋ 去尾部成句标点 ＋ 去尾部包裹记号。
///
/// ⚠️ **只动尾部**：中间的符号是有意义的（「4-2」与「42」不是一回事）⇒ ⇒ 归一化
///    只许把「同一句话的不同标点写法」并成同一个。
pub fn normalize_answer(text: &str) -> String {
    let t = text.trim();
    let deco = |c: char| {
        matches!(
            c,
            '.' | '。' | ',' | '，' | '!' | '！' | '?' | '？' | ';' | '；' | ':'
            | '：' | '、' | '~' | '～' | '`' | '*' | '_' | '"' | '\'' | '“' | '”'
            | '‘' | '’'
        )
    };
    let t = t.trim_end_matches(deco);
    let t = t.trim_start_matches(deco);
    let t = t.trim();
    // ⚠️ 全是装饰符（例如「...」）⇒ ⇒ 归一化后不许变成空串（空串会与别的空串「一致」）。
    if t.is_empty() {
        return text.trim().to_string();
    }
    t.to_string()
}

/// 加速档的值（`device=cpu` ⇒ `cpu`）。
pub fn accel_value(accel: &str) -> &str {
    accel.rsplit_once('=').map(|(_, v)| v).unwrap_or(accel)
}

/// 这一格是不是**基准档**（CPU）。
pub fn is_reference_tier(accel: &str) -> bool {
    accel_value(accel).eq_ignore_ascii_case("cpu")
}

/// 族键：同后端 ＋ 同模型 ＋ 同能力槽 ＋ 同权重件 ＝ 同一族。
///
/// ⚠️ 权重件身份是**必须**的：同一模型有 f16 / q8_0 / q4_k_m 多档 ⇒ ⇒ 不带权重
///    身份 ⇒ 两档会互相比 ⇒ ⇒ 那是**假判据**。
fn family_key(c: &CellResult) -> Option<String> {
    let w = c.weight.as_ref()?;
    Some(format!("{}|{}|{}|{}", c.backend, c.model, c.capability, w.short_id()))
}

/// 摘一小段（人话说明用）。
fn excerpt(text: &str, n: usize) -> String {
    let t = text.trim();
    if t.chars().count() <= n {
        t.to_string()
    } else {
        format!("{}…", t.chars().take(n).collect::<String>())
    }
}

/// 跨档一致性判定（纯函数）—— 逐格给出结论。
///
/// ⚠️ **顺序与输入一致**（下标对得上）⇒ ⇒ 应用层可以直接按序 zip。
pub fn judge_cross_tier_parity(cells: &[CellResult]) -> Vec<CrossTierVerdict> {
    let mut families: BTreeMap<String, Vec<usize>> = BTreeMap::new();
    for (i, c) in cells.iter().enumerate() {
        if let Some(k) = family_key(c) {
            families.entry(k).or_default().push(i);
        }
    }
    let mut out = Vec::with_capacity(cells.len());
    for i in 0..cells.len() {
        out.push(verdict_for(cells, i, &families));
    }
    out
}

/// 单格的跨档一致性结论。
fn verdict_for(
    cells: &[CellResult],
    idx: usize,
    families: &BTreeMap<String, Vec<usize>>,
) -> CrossTierVerdict {
    let c = &cells[idx];
    let cell_id = c.cell_id.clone();
    let push = |parity: CrossTierParity, reference_cell_id: Option<String>, detail: String| {
        CrossTierVerdict {
            cell_id: cell_id.clone(),
            reference_cell_id,
            parity,
            detail,
        }
    };

    // 基准档自己：不参与比较。
    if is_reference_tier(&c.accel) {
        return push(
            CrossTierParity::Reference,
            Some(cell_id.clone()),
            "这一格是 CPU 基准档（参考）—— 同族加速档要与它的输出逐字一致才算同源".to_string(),
        );
    }

    let Some(key) = family_key(c) else {
        return push(
            CrossTierParity::NotComparable,
            None,
            "这一格没采到权重件身份 ⇒ 没法确认与基准档是同一份权重 ⇒ 未判定".to_string(),
        );
    };
    let Some(family) = families.get(&key) else {
        return push(
            CrossTierParity::NotComparable,
            None,
            "同族里只有这一格 ⇒ 没有可比的基准档".to_string(),
        );
    };
    let Some(ref_idx) = family.iter().copied().find(|i| is_reference_tier(&cells[*i].accel)) else {
        return push(
            CrossTierParity::NotComparable,
            None,
            "同族里没有 CPU 基准档 ⇒ 未判定（不许拿别的档当基准）".to_string(),
        );
    };
    let reference_cell_id = cells[ref_idx].cell_id.clone();

    // 回落 CPU 的格：它的读数不是那一档的 ⇒ 不参与比较。
    if c.accel_effective == Some(false) {
        return push(
            CrossTierParity::NotComparable,
            Some(reference_cell_id),
            format!(
                "加速档回落 CPU（accel_effective=false，{}）⇒ 这一格的读数不是那一档的 ⇒ 不参与比较",
                c.accel_fallback_reason.clone().unwrap_or_default()
            ),
        );
    }

    // 基准档自己得先跑出结果。
    let reference = &cells[ref_idx];
    let Some(rc) = reference.correctness.as_ref() else {
        return push(
            CrossTierParity::NotComparable,
            Some(reference_cell_id),
            "CPU 基准档没有正确性判定 ⇒ 未判定".to_string(),
        );
    };
    if rc.verdict != CorrectnessVerdict::Pass {
        return push(
            CrossTierParity::NotComparable,
            Some(reference_cell_id),
            format!("CPU 基准档自己没答对（{}）⇒ 没有可信基准 ⇒ 未判定", rc.detail),
        );
    }
    let Some(ref_text) = rc.text.as_deref() else {
        return push(
            CrossTierParity::NotComparable,
            Some(reference_cell_id),
            "CPU 基准档没有输出原文 ⇒ 未判定".to_string(),
        );
    };

    // 这一格也得有输出。
    let Some(cc) = c.correctness.as_ref() else {
        return push(
            CrossTierParity::NotComparable,
            Some(reference_cell_id),
            "这一格没有正确性判定 ⇒ 未判定".to_string(),
        );
    };
    let Some(cur_text) = cc.text.as_deref() else {
        return push(
            CrossTierParity::NotComparable,
            Some(reference_cell_id),
            "这一格没有输出原文 ⇒ 未判定".to_string(),
        );
    };

    let a = normalize_answer(ref_text);
    let b = normalize_answer(cur_text);
    if a == b {
        push(
            CrossTierParity::Consistent,
            Some(reference_cell_id),
            format!("与 CPU 基准档的输出逐字一致（归一化后都是「{}」）", excerpt(&a, 80)),
        )
    } else {
        push(
            CrossTierParity::Divergent,
            Some(reference_cell_id),
            format!(
                "与 CPU 基准档的输出不一致：基准档「{}」vs 这一档「{}」",
                excerpt(&a, 80),
                excerpt(&b, 80)
            ),
        )
    }
}

/// 把跨档一致性结论落到格子上。
///
/// ⚠️ **只在「这一格自己答对了期望串」时才降级** ⇒ ⇒ 一个本来就「可用但结果不对」
///    的格不会被改口径（它已经是那个结论了）⇒ ⇒ 只把「答对了但与基准不是一回事」
///    的格从「可用」改成「可用但结果不对」。
pub fn apply_cross_tier_parity(cells: &mut [CellResult], verdicts: &[CrossTierVerdict]) {
    for (c, v) in cells.iter_mut().zip(verdicts.iter()) {
        match v.parity {
            CrossTierParity::Reference => {
                c.notes.push(format!("跨档一致性：{}", v.detail));
            }
            CrossTierParity::Consistent => {
                c.notes.push(format!(
                    "跨档一致性：与 CPU 基准档（{}）{} ⇒ 加速路径与 CPU 路径算的是同一件事",
                    v.reference_cell_id.clone().unwrap_or_default(),
                    v.detail
                ));
            }
            CrossTierParity::Divergent => {
                c.notes.push(format!("跨档一致性：{}", v.detail));
                let was_pass = c
                    .correctness
                    .as_ref()
                    .map(|x| x.verdict == CorrectnessVerdict::Pass)
                    .unwrap_or(false);
                if !was_pass {
                    continue;
                }
                if let Some(corr) = c.correctness.as_mut() {
                    corr.verdict = CorrectnessVerdict::Mismatch;
                    corr.detail = format!("可运行，但与 CPU 基准档输出不一致（跨档分歧）：{}", v.detail);
                }
                if c.accel_effective != Some(false) {
                    c.outcome = CellOutcome::UsableButWrongResult;
                }
                c.reason = Some(Reason {
                    kind: ReasonKind::CrossTierMismatch,
                    detail: format!("跨档分歧：{}", v.detail),
                });
            }
            CrossTierParity::NotComparable => {
                c.notes.push(format!("跨档一致性：未判定（{}）", v.detail));
            }
        }
    }
}
