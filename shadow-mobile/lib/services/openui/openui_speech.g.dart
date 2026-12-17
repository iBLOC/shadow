// ============================================================
// Shadow OpenUI Lang 朗读口径 —— 由 scripts/gen-openui-catalog.mjs 生成
// 请勿手改。改 fixtures/openui/catalog.json 后重新运行：
//     node scripts/gen-openui-catalog.mjs
// 另见：scripts/check-openui-catalog.mjs（漂移闸）
// ============================================================

/// 一个朗读槽位 —— 「这个组件的哪一格、怎么念」。
class OpenUiSpeechSlot {
  const OpenUiSpeechSlot.text(this.prop)
      : vocab = null,
        label = const <String, String>{};

  /// ⚠️ 名字里带 enumSlot 而不是 enum —— enum 是 Dart 的保留字。
  const OpenUiSpeechSlot.enumSlot(this.prop, this.vocab, this.label);

  /// 组件的哪一格。
  final String prop;

  /// 这一格是词表值时，词表的名字（null ⇒ 这一格是自由文本）。
  final String? vocab;

  /// 这一格念出来时的前缀（按语种）。
  final Map<String, String> label;

  /// 这一格是不是自由文本。
  bool get isText => vocab == null;
}

/// 一个组件的朗读槽位表。
class OpenUiSpeechComponent {
  const OpenUiSpeechComponent(this.slots);

  final List<OpenUiSpeechSlot> slots;
}

/// 一个语种的拼句规矩（怎么分段、怎么收尾）。
class OpenUiSpeechLocale {
  const OpenUiSpeechLocale(this.join, this.end);

  final String join;
  final String end;
}

/// 语种 ⇒ 拼句规矩（跨端一份真相）。
const Map<String, OpenUiSpeechLocale> openUiSpeechLocales =
    <String, OpenUiSpeechLocale>{
  'zh-CN': OpenUiSpeechLocale('。', '。'),
  'en-US': OpenUiSpeechLocale('. ', '.'),
};

/// 兜底语种（内容语种不在上面那张表里时用这一档）。
const String openUiSpeechFallbackLocale = 'en-US';

/// 组件名 ⇒ 它的朗读槽位表。
const Map<String, OpenUiSpeechComponent> openUiSpeechComponents =
    <String, OpenUiSpeechComponent>{
  'TaskCard': OpenUiSpeechComponent(<OpenUiSpeechSlot>[
    OpenUiSpeechSlot.text('title'),
    OpenUiSpeechSlot.text('description'),
    OpenUiSpeechSlot.enumSlot(
      'status',
      'task_status',
      <String, String>{'zh-CN': '状态：', 'en-US': 'Status: '},
    ),
    OpenUiSpeechSlot.enumSlot(
      'priority',
      'task_priority',
      <String, String>{'zh-CN': '优先级：', 'en-US': 'Priority: '},
    ),
  ]),
  'AgentStatusIndicator': OpenUiSpeechComponent(<OpenUiSpeechSlot>[
    OpenUiSpeechSlot.text('agentName'),
    OpenUiSpeechSlot.text('message'),
    OpenUiSpeechSlot.enumSlot(
      'status',
      'agent_status',
      <String, String>{'zh-CN': '状态：', 'en-US': 'Status: '},
    ),
  ]),
};

/// 词表名 ⇒ 档位 ⇒ 语种 ⇒ 念出来的那句话。
const Map<String, Map<String, Map<String, String>>> openUiSpeechLabels =
    <String, Map<String, Map<String, String>>>{
  'task_status': <String, Map<String, String>>{
    'pending': <String, String>{'zh-CN': '待办', 'en-US': 'pending'},
    'in_progress': <String, String>{'zh-CN': '进行中', 'en-US': 'in progress'},
    'completed': <String, String>{'zh-CN': '已完成', 'en-US': 'completed'},
    'cancelled': <String, String>{'zh-CN': '已取消', 'en-US': 'cancelled'},
    'overdue': <String, String>{'zh-CN': '已逾期', 'en-US': 'overdue'},
  },
  'task_priority': <String, Map<String, String>>{
    'low': <String, String>{'zh-CN': '低', 'en-US': 'low'},
    'medium': <String, String>{'zh-CN': '中', 'en-US': 'medium'},
    'high': <String, String>{'zh-CN': '高', 'en-US': 'high'},
  },
  'agent_status': <String, Map<String, String>>{
    'idle': <String, String>{'zh-CN': '空闲', 'en-US': 'idle'},
    'thinking': <String, String>{'zh-CN': '思考中', 'en-US': 'thinking'},
    'executing': <String, String>{'zh-CN': '执行中', 'en-US': 'executing'},
    'error': <String, String>{'zh-CN': '出错', 'en-US': 'error'},
    'unknown': <String, String>{'zh-CN': '状态未知', 'en-US': 'status unknown'},
  },
};

