/// **neuron 目录面 id 的归一** —— 两端同一把尺（引擎段词表）。
/// ============================================================================
///
/// ## 它是什么
///
/// neuron 的**目录面**（`GET /v1/models`）给的 id 是 `<引擎段>/<名字>`
/// （如 `llm/Qwen/Qwen3-0.6B`）⇒ ⇒ 而 **pull 端点要提交的是去掉引擎段
/// 之后的那截** ⇒ ⇒ **命名空间必须留着**（neuron 落盘 id ＝ `engine/` ＋
/// 提交的 id ⇒ ⇒ 提交 `Qwen/Qwen3-0.6B` 才落成 `llm/Qwen/Qwen3-0.6B`
/// 点亮目录面那一行）。
///
/// ## ⚠ 服务端的原话（这一格的依据）
///
/// neuron `src/server/dispatch.rs:473` 的 `llm_bare_id` ＝ 只剥 `llm/`
/// 前缀；`src/embedding/registry.rs:172` 的 `embedding_bare_id` ＝ 只剥
/// `embedding/` 前缀 —— 服务端**只剥族前缀**，其余原样 ⇒ ⇒ 客户端也只许
/// 剥**引擎段**，不许无条件剥第一段。
///
/// ## ⚠ 为什么「无条件剥第一段」是真故障
///
/// 旧写法 `id.substring(id.indexOf('/') + 1)` 会把 `Qwen/Qwen3-0.6B` 剥成
/// `Qwen3-0.6B`（第一段 `Qwen` **不是**引擎段）⇒ ⇒ 命名空间被吃掉 ⇒ ⇒
/// ① **pull**：neuron 落盘成 `llm/Qwen3-0.6B` ⇒ ⇒ 目录面原行永远显示
///    未下载，还多出一行重复条目（桌面端
///    `shadow-desktop/src/lib/neuronModelId.ts:12-19` 记的原话）；
/// ② **点名**：大脑按 id 查引擎注册表查不到 ⇒ ⇒ 404 `no engine registered`。
///
/// ⚠ 与桌面端 `shadow-desktop/src/lib/neuronModelId.ts` 的 `pullIdFor`
/// **同一口径**：那边按「行自带的 engine 字段」判，这里按「引擎段词表」
/// 判 —— 对目录面真实行（第一段就是 engine 段）两者**逐字相同**；词表版
/// 在行缺 engine 字段时仍判得对。
library;

/// **neuron 的引擎段词表** —— 目录面 id 的第一段（真机实测只有这 9 段）。
///
/// ⚠ **词表不许由客户端自己扩** —— 客户端扩一段 ⇒ ⇒ 那一段的名字会被
/// 当成引擎段剥掉 ⇒ ⇒ 命名空间被吃掉（上面那条真故障）。
const List<String> kNeuronEngineSegments = <String>[
  'asr',
  'embedding',
  'imagegen',
  'llm',
  'ocr',
  'rerank',
  'tts',
  'vad',
  'vision',
];

/// **只剥引擎段、保留命名空间** —— 目录面 id ⇒ pull 端点要提交的 id。
///
/// ⚠ 第一段**不**命中引擎段词表 ⇒ ⇒ **原样返回**（不许无条件剥第一段）。
String neuronModelIdWithoutEngineSegment(String raw) {
  final id = raw.trim();
  if (id.isEmpty) return id;
  final slash = id.indexOf('/');
  if (slash < 0) return id;
  final head = id.substring(0, slash).toLowerCase();
  if (!kNeuronEngineSegments.contains(head)) return id;
  return id.substring(slash + 1);
}