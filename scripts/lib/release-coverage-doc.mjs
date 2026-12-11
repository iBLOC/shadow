/**
 * **「文档是矩阵的投影」的对账判据**（纯函数 · 零 I/O）
 * ============================================================================
 *
 * ## 它守什么
 *
 * ⚠️ **病**：「矩阵是 JSON，文档是 Markdown」⇒ ⇒ 两份**各写各的**
 *   ⇒ ⇒ 矩阵说「已覆盖」，文档说「有但不对」，**没有任何东西会红**
 *   ⇒ ⇒ 那就是「假绿」的第四族：**真相表漂了**。
 *
 * ⇒ ⇒ 所以文档**必须**是矩阵的**投影** ⇒ ⇒ 两者漂移 ⇒ ⇒ **判红**。
 *
 * ## 它判什么（**R5**）
 *
 * · **双向**：矩阵里的每一条**必须**在文档表里出现；文档表里的每一行**必须**
 *   在矩阵里出现 ⇒ ⇒ 两边不许多、不许少。
 * · **状态一致**：同一格（功能 × 端）的**状态**必须一致（文档用中文档位，
 *   这里做**双向字面映射**⇒ ⇒ 映射不出来的档位名 = 拼错了 ⇒ ⇒ 判红）。
 * · **证据不弱于矩阵**：矩阵里列出的每一条证据文件，文档那一格**必须提到它**
 *   ⇒ ⇒ 「矩阵说有证据、文档不写」= 文档弱于真相表 ⇒ ⇒ 判红。
 *
 * ⚠️ **不判「文档的缺口措辞与矩阵逐字相同」** —— 文档是**给人读的**，
 *   措辞可以更长 ⇒ ⇒ 那一格判「**弱**」（缺证据）而不是判「**异**」
 *   ⇒ ⇒ 免得把「写得更好」判成错。
 *
 * ## 用法
 *
 *   node scripts/lib/release-coverage-doc.mjs --self-test
 */

/** 文档里的中文档位 ⇔ 矩阵里的字面量（**双向**）。 */
export const STATUS_LABELS = {
  covered: '已覆盖',
  wrong: '有但不对',
  empty: '空',
  device: '需真机',
};

/** 中文档位 ⇒ 字面量（**不认识就返回 null** ⇒ ⇒ 拼错即判红）。 */
export function labelToStatus(label) {
  const s = String(label || '').replace(/\*\*/g, '').trim();
  for (const k of Object.keys(STATUS_LABELS)) {
    if (STATUS_LABELS[k] === s) return k;
  }
  return null;
}

/**
 * 把文档里的**七列表**（功能／端／实现文件／覆盖手段／状态／证据／缺口）切出来。
 *
 * ⚠️ **只认七列** ⇒ ⇒ 文档里那些两列三列的小表（缺口清单／假绿点名）**不参与**
 *   ⇒ ⇒ 对账只对「那张总表」。
 *
 * @returns {{feature:string,end:string,surface:string,means:string,statusLabel:string,evidence:string,gap:string}[]}
 */
export const ENDS = ['desktop', 'mobile'];

export function parseDocTable(docText) {
  const rows = [];
  for (const raw of String(docText || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim());
    // 分行后的首尾是空串 ⇒ ⇒ 七列 ⇒ ⇒ cells.length === 9
    if (cells.length !== 9) continue;
    const [, feature, end, surface, means, statusLabel, evidence, gap] = cells;
    if (feature === '功能' || /^-+$/.test(feature)) continue; // 表头／分隔行
    // ⚠️ **「端」那一列必须是已知端名** ⇒ ⇒ 这是「哪张表」的判据。
    // ⚠️ **为什么必须有这一格** ⇒ ⇒ 文档里别的表（缺口清单／假绿点名）
    //   也可能是七列 ⇒ ⇒ 而它们的第二列**不是** desktop／mobile ⇒ ⇒ 不参与对账。
    // ⚠️ **另外**：正文里写 `a || b` 时裸竖线会把一行切成七列
    //   ⇒ ⇒ 那一行会被误认成总表行 ⇒ ⇒ 所以这里用「端」把它挡掉。
    if (!ENDS.includes(end)) continue;
    rows.push({ feature, end, surface, means, statusLabel, evidence, gap });
  }
  return rows;
}

/** 证据栏里的文件名（`<br>` 分隔 ／ 反引号包裹）。 */
function evidenceFiles(cell) {
  return String(cell || '')
    .split(/<br\s*\/?>/i)
    .map((s) => s.trim().replace(/`/g, ''))
    .filter(Boolean);
}

/**
 * 对账（纯函数）。
 *
 * @param {{features: object[]}} matrix
 * @param {string} docText 文档全文
 * @returns {{violations: object[], checked: number}}
 */
export function judgeDocProjection(matrix, docText) {
  const violations = [];
  const features = (matrix && matrix.features) || [];
  const rows = parseDocTable(docText);

  // ── 文档侧的索引：功能 × 端 ────────────────────────────────────────
  const docIndex = new Map();
  for (const r of rows) {
    const key = r.feature + '\u0000' + r.end;
    if (docIndex.has(key)) {
      violations.push({
        rule: 'R5-doc-drift', id: key.replace('\u0000', ' × '),
        message: '文档总表里同一格出现两次 ⇒ ⇒ 文档有重复行',
      });
      continue;
    }
    docIndex.set(key, r);
  }

  // ── 矩阵 → 文档（矩阵有的，文档必须也有）──────────────────────────
  const matIndex = new Map();
  for (const f of features) {
    const key = f.feature + '\u0000' + f.end;
    matIndex.set(key, f);
    const row = docIndex.get(key);
    if (!row) {
      violations.push({
        rule: 'R5-doc-drift', id: f.id,
        message: '矩阵里有这一格，文档总表里**没有** ⇒ ⇒ 文档不是矩阵的投影',
      });
      continue;
    }

    // 状态一致（不认识的中文档位 = 拼错）
    const docStatus = labelToStatus(row.statusLabel);
    if (docStatus === null) {
      violations.push({
        rule: 'R5-doc-drift', id: f.id,
        message: '文档这一格的状态写的是「' + row.statusLabel + '」⇒ ⇒ 不在四档内（拼错了？）',
      });
    } else if (docStatus !== f.status) {
      violations.push({
        rule: 'R5-doc-drift', id: f.id,
        message: '状态漂移：矩阵是「' + STATUS_LABELS[f.status] + '」，文档写「' +
                 STATUS_LABELS[docStatus] + '」',
      });
    }

    // 证据不许弱于矩阵
    const docEv = evidenceFiles(row.evidence);
    for (const ev of f.evidence || []) {
      if (!docEv.some((d) => d === ev || d.endsWith('/' + ev) || ev.endsWith('/' + d))) {
        violations.push({
          rule: 'R5-doc-drift', id: f.id,
          message: '矩阵列了证据「' + ev + '」，文档那一格**没提到它** ⇒ ⇒ 文档弱于真相表',
        });
      }
    }
  }

  // ── 文档 → 矩阵（文档有的，矩阵必须也有）──────────────────────────
  for (const [key, row] of docIndex) {
    if (!matIndex.has(key)) {
      violations.push({
        rule: 'R5-doc-drift', id: key.replace('\u0000', ' × '),
        message: '文档总表里有这一格，矩阵里**没有** ⇒ ⇒ 文档多出了一条（或者名字漂了）',
      });
    }
  }

  return { violations, checked: features.length };
}
