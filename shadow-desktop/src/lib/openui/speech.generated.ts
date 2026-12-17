// ============================================================
// Shadow OpenUI Lang 朗读口径 —— 由 scripts/gen-openui-catalog.mjs 生成
// 请勿手改。改 fixtures/openui/catalog.json 后重新运行：
//     node scripts/gen-openui-catalog.mjs
// 另见：scripts/check-openui-catalog.mjs（漂移闸）
// ============================================================

/** 一个朗读槽位 —— 「这个组件的哪一格、怎么念」。 */
export type OpenUiSpeechSlot =
  | { kind: 'text'; prop: string }
  | { kind: 'enum'; prop: string; vocab: string; label: Record<string, string> };

/** 一个组件的朗读槽位表。 */
export interface OpenUiSpeechComponent {
  slots: OpenUiSpeechSlot[];
}

/** 一个语种的拼句规矩（怎么分段、怎么收尾）。 */
export interface OpenUiSpeechLocale {
  /** 段与段之间。 */
  join: string;
  /** 整句收尾。 */
  end: string;
}

/** 语种 ⇒ 拼句规矩（跨端一份真相）。 */
export const OPENUI_SPEECH_LOCALES: Record<string, OpenUiSpeechLocale> = {
  "zh-CN": { join: "。", end: "。" },
  "en-US": { join: ". ", end: "." },
};

/** 兜底语种（内容语种不在上面那张表里时用这一档）。 */
export const OPENUI_SPEECH_FALLBACK_LOCALE = "en-US";

/** 组件名 ⇒ 它的朗读槽位表。 */
export const OPENUI_SPEECH_COMPONENTS: Record<string, OpenUiSpeechComponent> = {
  "TaskCard": {
    slots: [
      { kind: 'text', prop: "title" },
      { kind: 'text', prop: "description" },
      {
        kind: 'enum',
        prop: "status",
        vocab: "task_status",
        label: { "zh-CN": "状态：", "en-US": "Status: " },
      },
      {
        kind: 'enum',
        prop: "priority",
        vocab: "task_priority",
        label: { "zh-CN": "优先级：", "en-US": "Priority: " },
      },
    ],
  },
  "AgentStatusIndicator": {
    slots: [
      { kind: 'text', prop: "agentName" },
      { kind: 'text', prop: "message" },
      {
        kind: 'enum',
        prop: "status",
        vocab: "agent_status",
        label: { "zh-CN": "状态：", "en-US": "Status: " },
      },
    ],
  },
};

/** 词表名 ⇒ 档位 ⇒ 语种 ⇒ 念出来的那句话。 */
export const OPENUI_SPEECH_LABELS: Record<string, Record<string, Record<string, string>>> = {
  "task_status": {
    "pending": { "zh-CN": "待办", "en-US": "pending" },
    "in_progress": { "zh-CN": "进行中", "en-US": "in progress" },
    "completed": { "zh-CN": "已完成", "en-US": "completed" },
    "cancelled": { "zh-CN": "已取消", "en-US": "cancelled" },
    "overdue": { "zh-CN": "已逾期", "en-US": "overdue" },
  },
  "task_priority": {
    "low": { "zh-CN": "低", "en-US": "low" },
    "medium": { "zh-CN": "中", "en-US": "medium" },
    "high": { "zh-CN": "高", "en-US": "high" },
  },
  "agent_status": {
    "idle": { "zh-CN": "空闲", "en-US": "idle" },
    "thinking": { "zh-CN": "思考中", "en-US": "thinking" },
    "executing": { "zh-CN": "执行中", "en-US": "executing" },
    "error": { "zh-CN": "出错", "en-US": "error" },
    "unknown": { "zh-CN": "状态未知", "en-US": "status unknown" },
  },
};

