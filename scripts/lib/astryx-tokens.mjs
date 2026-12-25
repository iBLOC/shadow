/**
 * 跨端 astryx 角色表 —— 共享库（生成器 / 比对器 / 闸 三处共用）
 *
 * ## 它解决什么
 *
 * 两端的 astryx 底座**不是同一个**（桌面 @astryxdesign/core 0.7.17 ／
 * 移动端社区移植 astryx_ui 0.0.8-dev，对齐上游 0.3.0 血统）⇒ ⇒ 「同一个角色
 * 在两端是不是同一个值」**不能靠比源码文本**，只能靠
 *
 *   ① 一份**冻结的角色表**（astryx-tokens.json）—— 语义角色的唯一清单；
 *   ② 一份**解析结果**（astryx-slots.resolved.json）—— 角色 → 明暗两值的投影；
 *   ③ 两端**各自渲染出来的实测值**（desktop-resolved.json / mobile-resolved.json）。
 *
 * 比对的是「解析后的值」与「渲染出来的值」，不是源码 —— 这是本库存在的理由。
 *
 * 纯函数，无 IO —— 生成 / 比对 / 判据共用。
 */

/** 解析 #RGB / #RRGGBB / #RRGGBBAA / rgb() / rgba() → {r,g,b,a} */
export function parseCssColor(input) {
  const s = String(input).trim();
  if (!s) return null;
  const hex = s.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) {
      h = [...h].map((c) => c + c).join('');
    }
    if (h.length !== 6 && h.length !== 8) return null;
    const n = parseInt(h.slice(0, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
  }
  const fn = s.match(/^rgba?\(([^)]+)\)$/i);
  if (fn) {
    const parts = fn[1].split(/[,\s/]+/).filter(Boolean);
    const num = (v) => (v.endsWith('%') ? (parseFloat(v) / 100) * 255 : parseFloat(v));
    const r = Math.round(num(parts[0]));
    const g = Math.round(num(parts[1]));
    const b = Math.round(num(parts[2]));
    let a = 1;
    if (parts[3] !== undefined) {
      a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    }
    return { r, g, b, a };
  }
  return null;
}

/** {r,g,b,a} → #RRGGBB / #RRGGBBAA（a=1 时省略 alpha） */
export function rgbaToHex({ r, g, b, a = 1 }) {
  const to = (v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  const base = `#${to(r)}${to(g)}${to(b)}`.toUpperCase();
  if (a >= 0.999) return base;
  return `${base}${to(a * 255)}`;
}

/** 把带 alpha 的前景压到不透明底色上（浏览器/Flutter 的合成语义） */
export function compositeOver(fg, bg) {
  const a = fg.a ?? 1;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

/** 两个色值的逐通道差（不做合成 —— 比的是「名义值」） */
export function deltaRgb(a, b) {
  if (!a || !b) return null;
  const dr = Math.abs(a.r - b.r);
  const dg = Math.abs(a.g - b.g);
  const db = Math.abs(a.b - b.b);
  const da = Math.abs((a.a ?? 1) - (b.a ?? 1));
  return { dr, dg, db, da, max: Math.max(dr, dg, db) };
}

/** 两个色值的逐通道差（先合成到同一底色 —— 比的是「渲染出来的像素」） */
export function deltaRgbOverBackdrop(a, b, backdrop) {
  if (!a || !b) return null;
  return deltaRgb(compositeOver(a, backdrop), compositeOver(b, backdrop));
}

/** 从 design-tokens.json 里取值（支持 'a.b.c' 路径） */
export function pick(obj, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), obj);
}

/**
 * 角色表 → 明暗两值的名义投影。
 *
 * source.kind:
 *   'design-tokens' —— light/dark 各给一条 design-tokens.json 路径
 *   'runtime'       —— 主题色派生（accent / on-accent / accent.muted）
 */
export function resolveRoleValue(role, tokens, mode, deriveAccentTones) {
  const src = role.source || {};
  if (src.kind === 'runtime' && src.derived) {
    // 主题色派生值：两端运行时算的是**同一个算法**（deriveAccentTones），
    // 而不是 design-tokens.json 里那对「名义色调」⇒ ⇒ 解析值必须取派生结果。
    const tones = deriveAccentTones(tokens.color.accent.seed);
    const key = mode === 'dark' ? src.derived.dark : src.derived.light;
    const hex = tones[key];
    if (!hex) return null;
    return { hex, path: 'derived:' + key };
  }
  if (src.kind === 'design-tokens') {
    const path = mode === 'dark' ? src.dark : src.light;
    const raw = pick(tokens, path);
    if (raw == null) return null;
    return { hex: String(raw), path };
  }
  if (src.kind === 'runtime') {
    const path = mode === 'dark' ? src.dark : src.light;
    const raw = pick(tokens, path);
    if (raw == null) return null;
    return { hex: String(raw), path };
  }
  return null;
}


/**
 * 阴影串归一化 —— 两端的阴影写法不同，值必须同形才能比。
 *
 * 桌面端读到的是**浏览器计算后的** box-shadow：
 *   "rgba(0, 0, 0, 0.05) 0px 1px 2px 0px"（颜色在前、px 串在后）
 * 移动端读到的是**移植引擎里的原始串**：
 *   "0 1px 2px 0 rgba(0,0,0,0.05)"（长度在前、颜色在后）
 *
 * ⇒ ⇒ 两边先各自拆成「颜色 + 四个长度 + inset 标记」，再拼成同一句规范形式，
 *    比的才是「同一道阴影」，不是「同一串文本」。
 */

/** 按括号深度切逗号（rgba(0,0,0,.5) 里的逗号不能切） */
export function splitTopLevel(value, separator = ',') {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of String(value)) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (ch === separator && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** 把一层阴影拆成规范形式 */
export function normalizeShadowLayer(layer) {
  const text = String(layer).trim();
  const inset = /\binset\b/i.test(text);
  const colorMatch = text.match(/(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/);
  const color = colorMatch ? colorMatch[1] : 'transparent';
  // ⚠️ 先把颜色**摘掉**再取长度：rgba(0, 0, 0, 0.05) 里也有数字。
  //    CSS 里 0 可以不写单位（"0 1px 2px 0 rgba(...)"）⇒ ⇒ 单位缺省也当 px。
  const withoutColor = colorMatch ? text.replace(colorMatch[1], ' ') : text;
  const lengths = [...withoutColor.matchAll(/(-?[\d]*\.?[\d]+)(px)?/g)].map((m) =>
    parseFloat(m[1]),
  );
  const [x = 0, y = 0, blur = 0, spread = 0] = lengths;
  const rgb = parseCssColor(color);
  const normalizedColor = rgb
    ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number((rgb.a ?? 1).toFixed(3))})`
    : color;
  return {
    color: normalizedColor,
    x,
    y,
    blur,
    spread,
    inset,
    canonical:
      normalizedColor +
      ' ' + x + 'px ' + y + 'px ' + blur + 'px ' + spread + 'px' +
      (inset ? ' inset' : ''),
  };
}

/**
 * light-dark(a, b) 取档 —— 两端写法的最后一个差别：
 * 浏览器读到的永远是**已解析**的一侧；移植引擎给出的可能还是 light-dark(...) 原文。
 */
export function selectLightDark(value, mode) {
  const s = String(value);
  const idx = s.indexOf('light-dark(');
  if (idx === -1) return s;
  const inner = s.slice(idx + 'light-dark('.length);
  const parts = splitTopLevel(inner, ',');
  if (parts.length < 2) return s;
  const pick = mode === 'dark' ? parts[1] : parts[0];
  return s.slice(0, idx) + pick + s.slice(idx + 'light-dark('.length + inner.length + 1);
}

/** 整串阴影（多层）归一化 */
export function normalizeShadow(value, mode) {
  if (!value || value === 'none') return [];
  return splitTopLevel(selectLightDark(value, mode)).map(normalizeShadowLayer);
}

/** 两串阴影是否等价（逐层比规范形式） */
export function shadowsEqual(a, b, mode) {
  const la = normalizeShadow(a, mode);
  const lb = normalizeShadow(b, mode);
  if (la.length !== lb.length) return false;
  return la.every((layer, i) => layer.canonical === lb[i].canonical);
}


/**
 * 角色表 → 解析结果（**生成器与闸共用同一支**）。
 *
 * 为什么要共用：闸的 R2「真源同步」判的就是「重新解析一遍，结果与落盘的那份
 * 逐字相同」⇒ ⇒ 如果闸自己另写一份解析逻辑 ⇒ ⇒ 那它判的就是「它自己和自己」
 * ⇒ ⇒ 同一支函数在这里（闸调它、生成器也调它）才是真的判。
 */
export function buildResolved(roleTable, tokens, deriveAccentTones) {
  const roles = {};
  for (const role of roleTable.roles) {
    const light = resolveRoleValue(role, tokens, 'light', deriveAccentTones);
    const dark = resolveRoleValue(role, tokens, 'dark', deriveAccentTones);
    if (!light || !dark) {
      throw new Error(
        `角色 ${role.id} 的取值来源取不到：${role.source.light} / ${role.source.dark}`,
      );
    }
    roles[role.id] = {
      family: role.family,
      measure: role.measure,
      sheet: Boolean(role.sheet),
      desktopSlot: role.desktop.slot,
      mobileSlot: role.mobile.slot,
      desktopProjection: role.desktop.projection,
      mobileProjection: role.mobile.projection,
      light: light.hex,
      dark: dark.hex,
      lightSource: light.path,
      darkSource: dark.path,
      note: role.note ?? null,
    };
  }

  const sheet = buildSheet(roleTable._meta.sheet, roleTable.roles);

  return {
    _note:
      '跨端 astryx 角色表的解析结果 —— 由 scripts/gen_astryx_tokens.mjs 生成（请勿手改）。' +
      'roles.*.light/dark 是**名义值**（未经合成）；两端各自的实测值在 desktop-resolved.json / mobile-resolved.json。',
    generatedBy: 'scripts/gen_astryx_tokens.mjs',
    baselineLineage: roleTable._meta.baseline.lineage,
    desktopPackages: roleTable._meta.desktop.packages,
    mobilePackage: {
      package: roleTable._meta.mobile.package,
      version: roleTable._meta.mobile.version,
      lineage: roleTable._meta.mobile.lineage,
    },
    sheet,
    roles,
    noEquivalent: roleTable.noEquivalent,
  };
}

/** 版本号比较（只比三段数字，够用即可） */
export function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/** 角色表里的 sheet 布局：格位 → 角色 id（顺序即冻结顺序） */
export function buildSheet(sheetSpec, roles) {
  const sheetRoles = roles.filter((r) => r.sheet);
  const cols = sheetSpec.columns;
  const rows = sheetSpec.rows;
  const needed = cols * rows;
  if (sheetRoles.length !== needed) {
    throw new Error(
      `sheet 布局与角色数对不上：${cols}x${rows}=${needed} 格，角色表里 sheet=true 的有 ${sheetRoles.length} 个`,
    );
  }
  const cell = sheetSpec.cell;
  return {
    columns: cols,
    rows,
    cell,
    gap: sheetSpec.gap ?? 0,
    backdrop: sheetSpec.backdrop,
    sampleInset: sheetSpec.sampleInset,
    tolerance: sheetSpec.tolerance,
    width: cols * cell + (cols - 1) * (sheetSpec.gap ?? 0),
    height: rows * cell + (rows - 1) * (sheetSpec.gap ?? 0),
    // ⚠️ 槽名取 **desktop.slot**：两端用的是同一套 astryx 词汇表
    //    （astryx-ui 的 token 名与上游逐字同形）⇒ ⇒ 一格的槽名两端通用。
    cells: sheetRoles.map((r, i) => ({
      index: i,
      role: r.id,
      slot: r.desktop.slot,
      x: (i % cols) * (cell + (sheetSpec.gap ?? 0)),
      y: Math.floor(i / cols) * (cell + (sheetSpec.gap ?? 0)),
    })),
  };
}
