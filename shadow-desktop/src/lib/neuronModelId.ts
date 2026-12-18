/**
 * **pull 该递哪一个 id** —— 两端客户端同一把尺。
 * ============================================================================
 *
 * ⚠️ **只剥引擎前缀，保留命名空间**。
 *
 * neuron's 目录面给的 id 是 `<engine>/<ns>/<name>`（如
 * `llm/Qwen/Qwen3-0.6B`）⇒ ⇒ neuron 落盘时把引擎前缀**拼回去**（落盘 id
 * ＝ `engine/` ＋ 提交的 id）⇒ ⇒ 提交 `Qwen/Qwen3-0.6B` 才落成
 * `llm/Qwen/Qwen3-0.6B` 点亮原行。
 *
 * ⚠️ **旧写法 `split('/').pop()` 把命名空间也剥掉** ⇒ ⇒ 落成
 * `llm/Qwen3-0.6B` ⇒ ⇒ registry 连不上目录面那一行 ⇒ ⇒ 「下成功却以
 * 额外行浮现、原行永远显示未下载」（盘上 `llm/qwen3-0.6b` 小写旧痕即此
 * 形状）⇒ ⇒ 这一格必须钉住。
 *
 * ⚠️ 2026-12-18「客户端只消费 neuron 模型面」那一刀把它搬进 lib ——
 * 两个面板（模型页／本机引擎面板）**共用一份** ⇒ ⇒ 免得一处修了一处忘。
 */

/**
 * `/v1/models/pull` 应提交的 id —— **只剥引擎前缀，保留命名空间**。
 *
 * @param row 目录面/可得面的一行（要 `id` 与 `engine`）。
 */
export function pullIdFor(row: { id: string; engine: string }): string {
  const prefix = `${row.engine}/`;
  return row.id.startsWith(prefix) ? row.id.slice(prefix.length) : row.id;
}
