// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Chinese (`zh`).
class AppLocalizationsZh extends AppLocalizations {
  AppLocalizationsZh([String locale = 'zh']) : super(locale);

  @override
  String get appTitle => '影';

  @override
  String get surfaceOntology => '本体';

  @override
  String get ontologyTitle => '本体';

  @override
  String get ontologySubtitle => '本体＝模板包：骨架 ＋ 每张表的映射 ＋ 口径。场景差异全在包里，换场景只换数据。';

  @override
  String get ontologyTenant => '租户';

  @override
  String get ontologyTemplateId => '本体 id';

  @override
  String get ontologyVersion => '版本';

  @override
  String get ontologySave => '保存本体';

  @override
  String get ontologyDryRun => '试运行（不落库）';

  @override
  String get ontologyInferFromTable => '从表格推断（LLM，回填表单）';

  @override
  String get ontologyPickFile => '选一份表格（xlsx / xls / csv）';

  @override
  String get ontologyDirectIngest => '直接摄取（agent 推断，不存模板包）';

  @override
  String get ontologyDirectConfirm => '确认直接摄取？会真的写事实';

  @override
  String get ontologyDirectHint => '「直接摄取」不用模板包：映射仍由 agent 推断（不按列名猜），写完看得见账。';

  @override
  String get ontologyDirectReport => '直接摄取报告（没有模板包）';

  @override
  String get ontologyDirectMapping => '用到的映射（agent 推的）';

  @override
  String ontologyDirectMappingLine(
    Object cls,
    Object key,
    Object keyColumn,
    Object table,
  ) {
    return '$table → $cls（$keyColumn：$key）';
  }

  @override
  String get ontologyRefresh => '刷新列表';

  @override
  String get ontologyClasses => '类';

  @override
  String get ontologyRelationTypes => '关系类型';

  @override
  String get ontologyAttributeTypes => '属性类型';

  @override
  String get ontologyTables => '表映射';

  @override
  String get ontologyGlossary => '口径';

  @override
  String get ontologyTableName => '表名';

  @override
  String get ontologyClassName => '类';

  @override
  String get ontologyKeyColumn => '主键列';

  @override
  String get ontologyAttributesHint => '属性列：每行「列名=属性名」';

  @override
  String get ontologyRelationsHint => '关系列：每行「列名=关系名=目标类」';

  @override
  String get ontologySampleHint => '样本（首行表头）—— 试运行要用';

  @override
  String get ontologyGlossaryKey => '词';

  @override
  String get ontologyGlossaryValue => '口径';

  @override
  String get ontologyList => '已建的本体';

  @override
  String get ontologyEmpty => '还没有本体 —— 先在上面建一个。';

  @override
  String get ontologyDryRunReport => '试运行报告';

  @override
  String get ontologyWouldAdd => '会新增';

  @override
  String get ontologyWouldSkip => '会跳过（重复）';

  @override
  String get ontologyWouldOutrank => '会被压住';

  @override
  String get ontologyUnresolved => '落不到实体的关系';

  @override
  String get ontologyIngest => '摄取（写库）';

  @override
  String get ontologyIngestConfirm => '确认摄取？会真的写事实';

  @override
  String get ontologyIngestReport => '摄取报告';

  @override
  String get ontologyAdded => '新增';

  @override
  String get ontologyDuplicates => '跳过（重复）';

  @override
  String get ontologyOutranked => '被压住';

  @override
  String get ontologyEntities => '个实体';

  @override
  String get ontologyTriples => '条三元组';

  @override
  String get modelsLocal => '本地模型';

  @override
  String get modelsDownloading => '下载中';

  @override
  String get modelsDownloaded => '已下载';

  @override
  String get modelsBuiltinSection => '内置';

  @override
  String get modelsBuiltinBadge => '内置';

  @override
  String get modelsBuiltinCurrent => '当前实现';

  @override
  String get modelsBuiltinFallback => '兜底';

  @override
  String get modelsBuiltinInstalled => '已随包安装';

  @override
  String get modelsBuiltinNotEnabled => '随包未启用';

  @override
  String get modelsBuiltinDeleteHint => '内置模型随应用发布，不可删除。';

  @override
  String get modelsSetAsCurrent => '设为当前实现';

  @override
  String modelsSetAsCurrentDone(String model) {
    return '「$model」现在是这一档的当前实现（内置件留作兜底）。';
  }

  @override
  String get modelsCurrentTag => '当前';

  @override
  String get modelsLocalEmptyHint => '右下角的下载按钮里有支持的模型目录，挑一个开始下载。';

  @override
  String get modelBenchmark => '本机模型评估';

  @override
  String get modelBenchmarkRun => '开始评估';

  @override
  String get modelBenchmarkRunning => '评估中…';

  @override
  String get modelBenchmarkNoModels => '本机还没有可评估的模型';

  @override
  String modelBenchmarkSaved(Object path) {
    return '画像已保存到 $path';
  }

  @override
  String get settings => '设置';

  @override
  String get askSomething => '输入内容…';

  @override
  String get initializing => '初始化中…';

  @override
  String get resetEngine => '重置引擎';

  @override
  String get theme => '主题';

  @override
  String get accessibilityControl => '无障碍控制';

  @override
  String get accessibilityOn => '已开启，可控制设备点击/滑动';

  @override
  String get accessibilityOff => '未开启，点击进入设置';

  @override
  String get searchModels => '搜索模型…';

  @override
  String get filterAll => '全部';

  @override
  String get local => '本地';

  @override
  String get cloud => '云端';

  @override
  String get loaded => '已加载';

  @override
  String get modelSettings => '模型设置';

  @override
  String get cancel => '取消';

  @override
  String get messageActionCopy => '复制';

  @override
  String get messageActionCopyJson => '复制为 JSON';

  @override
  String get messageActionCopyConversationJson => '复制聊天记录为 JSON';

  @override
  String get messageDebugJsonCopiedToast => '聊天 JSON 已复制到剪贴板';

  @override
  String get messageActionRetry => '重试';

  @override
  String get messageActionUndo => '撤销';

  @override
  String get chatStopGenerating => '停止生成';

  @override
  String get chatCancelling => '正在取消…';

  @override
  String get chatStopped => '已停止';

  @override
  String get chatStoppedHint => '这一轮是你按停的，半截回复留在这里；它仍然算在对话里（模型下一轮看得见）。';

  @override
  String get chatQueued => '排队中';

  @override
  String get chatSendNow => '立即发送';

  @override
  String get chatRemoveFromQueue => '从队列里移除';

  @override
  String get chatSendModeLabel => '这一轮在飞时，新消息';

  @override
  String get chatSendModeQueue => '排队';

  @override
  String get chatSendModeQueueHint => '新消息排队等这一轮跑完再发（不会丢消息）。';

  @override
  String get chatSendModeInterrupt => '打断';

  @override
  String get chatSendModeInterruptHint => '新消息立刻掐掉当前轮并马上发（当前轮仍算在对话里）。';

  @override
  String get messageActionQuote => '引用';

  @override
  String get chatQuoteMarker => '引用：';

  @override
  String get chatQuoteFromUser => '你的消息';

  @override
  String get chatQuoteFromAssistant => '助手的回复';

  @override
  String get chatQuoteDismiss => '取消引用';

  @override
  String get messageCopiedToast => '已复制到剪贴板';

  @override
  String messageTokenStatsSummary(int tokens, String speed) {
    return '$tokens tokens · $speed tok/s';
  }

  @override
  String get apply => '应用';

  @override
  String get noModels => '暂无模型';

  @override
  String get cloudModel => '云端模型';

  @override
  String get endpoint => '端点';

  @override
  String get model => '模型';

  @override
  String get apiKey => 'API 密钥';

  @override
  String get save => '保存';

  @override
  String get provider => '提供商';

  @override
  String errorGeneric(String detail) {
    return '错误：$detail';
  }

  @override
  String get chatBrainStarting => '大脑启动中，稍等几秒…';

  @override
  String get chatBrainNotReady => '大脑还没就绪（可能还在启动，或已被手动停止），稍等几秒再试一次。';

  @override
  String get chatBrainRoutingFailed => '大脑起来了，但你选的云端模型没注册上 —— 现在发消息会失败。';

  @override
  String chatBrainRoutingFailedWithReason(Object reason) {
    return '大脑起来了，但你选的云端模型没注册上 —— 现在发消息会失败（$reason）。';
  }

  @override
  String chatSessionCreateFailed(String reason) {
    return '这一段聊天没建起来（大脑那一步失败）：$reason';
  }

  @override
  String get chatNoModelGoDownload => '去下载模型';

  @override
  String get videoTapToPlay => '轻触播放视频';

  @override
  String get previewFileMissing => '文件已经不在了（清缓存或换机）';

  @override
  String get previewNoSource => '没有可预览的内容';

  @override
  String get mobileNetworkDetected => '检测到移动网络';

  @override
  String get waitForWifi => '等待 WiFi';

  @override
  String get downloadNow => '立即下载';

  @override
  String get gallery => '相册';

  @override
  String get camera => '相机';

  @override
  String get file => '文件';

  @override
  String get voiceMode => '对话模式';

  @override
  String get a2uiReady => 'A2UI 就绪';

  @override
  String get askMeAnything => '问我任何问题，我会为您生成界面';

  @override
  String get connectedToShadowA2AServer => '已连接到 Shadow A2A 服务器';

  @override
  String get connectingToShadow => '正在连接 Shadow...';

  @override
  String get connectionError => '连接错误';

  @override
  String get disconnected => '已断开';

  @override
  String get connecting => '连接中...';

  @override
  String get disconnect => '断开连接';

  @override
  String get holdToRecord => '按住录音';

  @override
  String get recording => '录音中...';

  @override
  String get tapToTypeHoldToTalk => '轻触输入 · 长按说话';

  @override
  String get releaseToSend => '松手发送';

  @override
  String get releaseToCancel => '松手放弃';

  @override
  String get releaseToCamera => '松手打开相机';

  @override
  String get photoOrVideo => '轻触拍照 · 长按录像';

  @override
  String get longConversation => '长对话';

  @override
  String get longConversationEnd => '结束长对话';

  @override
  String get longConversationTapToTalk => '点按说话，说完再点一次';

  @override
  String get longConversationRecording => '正在录音...';

  @override
  String get longConversationTranscribing => '正在转写...';

  @override
  String get longConversationThinking => '正在思考...';

  @override
  String get longConversationHeard => '听到你说话...';

  @override
  String get longConversationVideo => '视频对话';

  @override
  String get companionMode => '陪伴模式';

  @override
  String get companionModeEnd => '结束陪伴模式';

  @override
  String get companionModeIdle => '我在听 —— 你说完我就回';

  @override
  String get companionModePaused => '聆听已暂停 —— 点大钮继续';

  @override
  String get companionModeStarting => '正在打开麦克风...';

  @override
  String get companionModeBusy => '正在处理...';

  @override
  String get companionModePause => '暂停聆听';

  @override
  String get companionModeResume => '继续聆听';

  @override
  String companionModeTurns(int count) {
    return '第 $count 轮';
  }

  @override
  String get companionModeMicStartFailed => '麦克风没开起来（权限？设备占用？）';

  @override
  String get companionModeMicResumeFailed => '麦克风没再开起来（权限？设备占用？）';

  @override
  String companionModeVadFailed(String reason) {
    return 'VAD 那一面打不通：$reason';
  }

  @override
  String get companionModeVadDownloading => '正在下载语音活动检测模型（1.7MB）……';

  @override
  String get companionModeVadModelMissing => '这台大脑还没装语音活动检测模型 —— 去『能力→模型』下载它';

  @override
  String get companionModeVadUnavailable => '连不上大脑的语音活动检测服务 —— 大脑还没起来？';

  @override
  String get companionModeUtteranceFailed => '这一句没送出去（转写没成？大脑没回？）';

  @override
  String get companionModeAudioStalled => '麦克风开着，但没收到音频数据 —— 说话没被听见';

  @override
  String companionModeBrainFailed(String reason) {
    return '大脑没能起来 —— 陪伴模式接不上（$reason）';
  }

  @override
  String get companionModeBrainStopped => '大脑被停掉了 —— 先把大脑开起来，陪伴模式才能接上';

  @override
  String companionModeCameraReleaseFailed(String reason) {
    return '摄像头没能还回去 —— 相机可能还占着（$reason）';
  }

  @override
  String companionModeExitFailed(String reason) {
    return '没能干净退出陪伴模式（$reason）';
  }

  @override
  String get micPermissionDenied => '麦克风权限被拒';

  @override
  String get takePhoto => '拍照';

  @override
  String get retry => '重试';

  @override
  String get manage => '管理';

  @override
  String get providers => '提供商';

  @override
  String get skills => '技能';

  @override
  String get agents => '代理';

  @override
  String get memory => '记忆';

  @override
  String get mcp => 'MCP';

  @override
  String get tasks => '任务';

  @override
  String get healthy => '正常';

  @override
  String get offline => '离线';

  @override
  String get checking => '检查中...';

  @override
  String get unhealthy => '异常';

  @override
  String get unknown => '未知';

  @override
  String get custom => '自定义';

  @override
  String get a2ui => 'A2UI';

  @override
  String get removeAttachment => '移除附件';

  @override
  String get dimensionUser => '用户';

  @override
  String get dimensionAgent => '代理';

  @override
  String get dimensionSession => '聊天记录';

  @override
  String score(String value) {
    return '评分：$value';
  }

  @override
  String get toDo => '待办';

  @override
  String get inProgress => '进行中';

  @override
  String get done => '已完成';

  @override
  String get welcomeMessage => '你好！我能听到你的声音。';

  @override
  String get tellMeStory => '给我讲个故事';

  @override
  String get whatCanYouHelp => '有什么可以帮助你的？';

  @override
  String get howAudioWorks => '音频输入是如何工作的？';

  @override
  String get ttsEngine => '语音引擎';

  @override
  String get ttsEngineBrain => '大脑（跟随默认模型）';

  @override
  String ttsSpeakFailed(Object reason) {
    return '语音没播出来：$reason';
  }

  @override
  String ttsDowngraded(Object reason) {
    return '配置的语音模型本机跑不动，已改用系统语音：$reason';
  }

  @override
  String get modelMemoryBlockedLabel => '本机内存装不下';

  @override
  String ttsSkipped(Object reason) {
    return '已跳过朗读：$reason';
  }

  @override
  String ttsSkippedNotice(Object reason) {
    return '已跳过朗读（$reason）';
  }

  @override
  String get voiceNoticeOpenSettings => '语音设置';

  @override
  String get voiceNoticePickTtsModel => '去选语音合成模型';

  @override
  String get ttsSpeakAnyway => '仍要朗读';

  @override
  String asrFailed(Object reason) {
    return '语音输入失败：$reason';
  }

  @override
  String get asrAddCloudProvider => '添加云供应商';

  @override
  String get asrDownloadLocalModel => '下载本地模型';

  @override
  String get asrPickVoiceModel => '指定语音识别模型';

  @override
  String get asrTierNotSet => '这台大脑的语音识别档还没指到任何模型 —— 先加供应商或下载本地模型，再回来指定它';

  @override
  String get ttsEngineAndroid => 'Android 内置';

  @override
  String get ttsEngineExternal => '外部服务';

  @override
  String get ttsStatus => '引擎状态';

  @override
  String get ttsReady => '就绪';

  @override
  String get ttsNotReady => '未就绪';

  @override
  String get ttsExternalUrl => '外部 TTS 服务地址';

  @override
  String get ttsExternalUrlHint => '输入外部 TTS API 地址';

  @override
  String get ttsTest => '测试朗读';

  @override
  String get ttsTestText => '你好，这是语音合成测试';

  @override
  String get continueDesktopTitle => '在桌面端继续';

  @override
  String get continueDesktopDescription =>
      '选择一个桌面端节点，把当前对话交接过去。音频和 TTS 保留在手机上，推理移动到桌面端。';

  @override
  String get continueDesktopConfirm => '开始交接';

  @override
  String get continueDesktopNoPeers => '未发现桌面端节点。请确认桌面端已启动且在同一网络。';

  @override
  String get continueDesktopProvider => '桌面端节点';

  @override
  String continueDesktopMessageCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count 条消息',
      one: '1 条消息',
      zero: '暂无消息',
    );
    return '$_temp0';
  }

  @override
  String continueDesktopSizeKb(int size) {
    return '$size KB';
  }

  @override
  String get continueDesktopPreparing => '正在准备交接...';

  @override
  String continueDesktopInProgress(String peer) {
    return '正在交接至 $peer...';
  }

  @override
  String continueDesktopSuccess(String peer) {
    return '与 $peer 的交接完成。请在桌面端打开对话。';
  }

  @override
  String continueDesktopError(String message) {
    return '交接失败：$message';
  }

  @override
  String get addManually => '手动添加';

  @override
  String get confirm => '确认';

  @override
  String get encephalonFlows => '大脑流程';

  @override
  String get active => '活跃';

  @override
  String get drafts => '草稿';

  @override
  String get liveStreamMode => '直播模式';

  @override
  String get audioOutput => '音频输出';

  @override
  String get shadowEsp32ReceivesAudio => 'shadow-esp32 正在接收音频';

  @override
  String get routeViaBluetoothA2dp => '通过蓝牙';

  @override
  String get routeViaPhoneSpeaker => '通过手机扬声器';

  @override
  String get modeMismatch => '当前模式与此页面不匹配。点击右上角麦克风图标切换到语音模式。';

  @override
  String get ttsInputLabel => '朗读文本';

  @override
  String get ttsInputHint => '输入数字人要说的话…';

  @override
  String get startTts => '开始';

  @override
  String get stopTts => '停止';

  @override
  String get shadowEsp32PlayingFromUsbAudio => 'shadow-esp32 已通过 USB Audio 连接';

  @override
  String get customerServiceMode => '智能客服';

  @override
  String get aiAutoAnswer => 'AI 自动应答';

  @override
  String get openLiveStreamMode => '直播模式';

  @override
  String get openVoiceAssistant => '语音助手';

  @override
  String get customerServiceHint =>
      'AI 会自动接听电话并回复。shadow-esp32 播放来电方语音和 AI 回复。插入耳机后自动切到耳机。';

  @override
  String get visualQaPickCamera => '请选择摄像头';

  @override
  String get conversationToolReadScreen => '读屏';

  @override
  String get conversationToolTap => '点击';

  @override
  String get conversationToolLongPress => '长按';

  @override
  String get conversationToolSwipe => '滑动';

  @override
  String get conversationToolFindAndClick => '按文字点';

  @override
  String get conversationToolGlobalAction => '全局动作';

  @override
  String conversationActionFailed(String error) {
    return '操作失败：$error';
  }

  @override
  String get commonConfirmDelete => '确认删除';

  @override
  String get commonCancel => '取消';

  @override
  String get commonDelete => '删除';

  @override
  String get discoveryTitle => '设备发现';

  @override
  String get discoveryScanning => '正在扫描网络设备...';

  @override
  String get discoveryNoDevices => '未发现设备';

  @override
  String get discoveryNoDevicesHint => '点击右上角刷新按钮重新扫描';

  @override
  String get discoveryAddManually => '手动添加设备';

  @override
  String get commonHostAddress => '主机地址';

  @override
  String get commonPort => '端口';

  @override
  String get commonInvalidEndpoint => '端点要写成 host:port（端口 1-65535）。';

  @override
  String get commonHostRequired => '必须填主机地址。';

  @override
  String get discoveryDeviceNameOptional => '设备名称（可选）';

  @override
  String get commonAdd => '添加';

  @override
  String get discoveryActive => '活跃';

  @override
  String get discoverySetActive => '设为活跃';

  @override
  String get discoveryRequiresZiti => '设备发现需要先开启零信任';

  @override
  String get discoveryRequiresZitiDesc =>
      '零信任没开时只有本机可用。局域网里的明文扫描会把设备暴露给同一网络上的任何人，所以这一面只在零信任开启后可用。';

  @override
  String get discoveryGoToSettings => '去设置里开启';

  @override
  String get commonRemove => '移除';

  @override
  String get commonClearFilters => '清除筛选';

  @override
  String get logsEncephalonStarted => '大脑服务启动成功';

  @override
  String get logsDbTimeoutRetry => '数据库连接超时，正在重试...';

  @override
  String get logsHippocampusUnreachable => '无法连接到Hippocampus服务';

  @override
  String get logsTitle => '系统日志';

  @override
  String get logsClearFilter => '清除过滤';

  @override
  String get logsClearAll => '清除日志';

  @override
  String get logsClearConfirm => '确定要清除所有日志吗？';

  @override
  String get logsClear => '清除';

  @override
  String get logsEmpty => '暂无日志';

  @override
  String get logsNoMatch => '无匹配日志';

  @override
  String get logsAutoScroll => '自动滚动';

  @override
  String get logsCopied => '已复制到剪贴板';

  @override
  String get logsCopyIssueReport => '复制问题报告（错误＋告警）';

  @override
  String get logsIssueReportCopied => '问题报告已复制，可直接发给 agent';

  @override
  String get logsIssueReportEmpty => '当前没有错误或告警可复制';

  @override
  String logsCopyFailed(String reason) {
    return '复制失败：$reason';
  }

  @override
  String get logsEntryCopied => '这条日志已复制';

  @override
  String get logsCopyEntry => '复制这条';

  @override
  String get mcpTitle => 'MCP 服务管理';

  @override
  String get mcpAddServer => '添加服务器';

  @override
  String get mcpEmpty => '暂无 MCP 服务器';

  @override
  String get mcpEmptyHint => '点击右下角添加服务器';

  @override
  String get mcpAddServerTitle => '添加 MCP 服务器';

  @override
  String get commonName => '名称';

  @override
  String get mcpServerUrl => '服务器 URL';

  @override
  String get mcpAuthTokenOptional => '认证 Token (可选)';

  @override
  String get mcpLoadFailed => '读不到大脑的 MCP 服务器清单';

  @override
  String get mcpTemplateLabel => '模板';

  @override
  String get mcpTemplateCustom => '自定义';

  @override
  String get mcpHaMcpUrlPlaceholder =>
      'http://<HA主机>:9584/private_… 或 …/api/webhook/mcp_…';

  @override
  String get mcpHaMcpUrlHint =>
      '填 HA-MCP 集成 Configure 页给出的连接地址：局域网直连是 http://<HA 地址>:9584/private_…，远程走 webhook。secret URL 本身就是凭证。';

  @override
  String get mcpHaMcpBearerHint =>
      '通常留空——URL 即凭证；ha-mcp 的「Home Assistant 登录」模式走 OAuth，大脑暂不支持。';

  @override
  String get mcpHaMcpDescription => 'Home Assistant 控制与自动化（ha-mcp）';

  @override
  String get memoryEmpty => '暂无记忆';

  @override
  String get memoryUnavailable => '读不到记忆库';

  @override
  String memoryUnavailableHint(String brain, String reason) {
    return '这台设备的 $brain 没有记忆面（海马体未启用），或请求失败。原因：$reason';
  }

  @override
  String failureKindReason(Object reason) {
    return '原因：$reason';
  }

  @override
  String get failureKindNotConfigured => '这台大脑没配好这一面（后端没起，或缺配置）。';

  @override
  String get failureKindNotFound => '这一格没有东西。';

  @override
  String get failureKindInvalidInput => '这条请求不成立。';

  @override
  String get failureKindConflict => '已经有一样的东西了。';

  @override
  String get failureKindServerError => '大脑那边出错了。';

  @override
  String get failureKindUnknown => '读不到这一面。';

  @override
  String get commonAll => '全部';

  @override
  String get promptSaved => '提示词已保存';

  @override
  String get promptRestored => '已恢复默认提示词';

  @override
  String get promptSettingsTitle => '提示词设置';

  @override
  String get commonSave => '保存';

  @override
  String get promptMainAgentLabel => '主Agent系统提示词';

  @override
  String get promptInputHint => '输入系统提示词...';

  @override
  String get promptRestoreDefault => '恢复默认';

  @override
  String get shadowNameLabel => '影的名字';

  @override
  String get shadowNameHint => '给影起个名字（留空则显示「影」）';

  @override
  String get providerBuiltin => '内置';

  @override
  String get providerModelNotDownloaded => '未下载';

  @override
  String get providerModelsFromDocs => '这份清单按官方文档预设（不是实时拉的）';

  @override
  String get providerInputModalitiesSource => '输入模态来源';

  @override
  String get providerInputModalitiesSourceUpstream => '上游标注';

  @override
  String get providerInputModalitiesSourceCatalog => '按官方文档预设';

  @override
  String get providerInputModalitiesSourceDefault => '默认（只支持文本）';

  @override
  String get modelCategoryText => '文本模型';

  @override
  String get modelCategoryVision => '视觉模型';

  @override
  String get capLlm => '文本模型';

  @override
  String get capVision => '视觉';

  @override
  String get modelClassLlm => '文本模型';

  @override
  String get modelClassVlm => '视觉模型';

  @override
  String get modelClassSlm => '语音模型';

  @override
  String get modelClassVslm => '音视频模型';

  @override
  String get capAsr => '语音识别';

  @override
  String get capTts => '语音合成';

  @override
  String get capEmbedding => '向量';

  @override
  String get capRerank => '重排';

  @override
  String get capOcr => '文字识别';

  @override
  String get capImageGen => '图片生成';

  @override
  String get capVideoGen => '视频生成';

  @override
  String get capVad => '语音活动检测';

  @override
  String get capKws => '关键词唤醒';

  @override
  String get capSpeakerEmbedding => '声纹';

  @override
  String get ttsVoiceLabel => '音色';

  @override
  String get ttsVoiceUnset => '跟随模型默认音色';

  @override
  String ttsVoiceNoList(String model) {
    return '「$model」没有内置音色清单，将使用模型默认音色。';
  }

  @override
  String ttsVoiceNotInList(String voice, String model) {
    return '当前音色「$voice」不在「$model」的内置清单里（换了模型请重选，或选「跟随模型默认音色」清除）。';
  }

  @override
  String get capForecast => '时序预测';

  @override
  String get capTranslation => '翻译';

  @override
  String get providersTitle => '大模型服务提供商';

  @override
  String get providersEmpty => '暂未配置提供商';

  @override
  String get providersEmptyHint => '点击右下角添加第一个提供商';

  @override
  String get providersAdd => '添加提供商';

  @override
  String get commonEdit => '编辑';

  @override
  String get providersEditTitle => '编辑提供商';

  @override
  String get commonProvider => '提供商';

  @override
  String get commonApiAddress => 'API 地址';

  @override
  String get providersApiKeyRequired => '请输入 API Key';

  @override
  String get providersAlreadyExists => '这个 API Key 已经添加过了（同一个提供商不用重复添加）。';

  @override
  String get providersNameRequired => '请输入提供商名称';

  @override
  String get providersStandard => '接口标准';

  @override
  String get providersPreviewModels => '预览模型';

  @override
  String get providersSelectModel => '选择模型';

  @override
  String get providersRefreshModels => '刷新模型';

  @override
  String providersRefreshFailed(Object reason) {
    return '刷新失败：$reason';
  }

  @override
  String get providersModelsNotFetched => '尚未获取';

  @override
  String get settingsMemoryUsage => '内存使用';

  @override
  String get settingsDeviceDiscovery => '设备发现';

  @override
  String get settingsDeviceDiscoveryDesc => '扫描和发现网络设备';

  @override
  String get settingsLogsDesc => '查看应用日志和错误信息';

  @override
  String get skillsTitle => '技能管理';

  @override
  String get skillsEmpty => '暂无技能';

  @override
  String get skillsEmptyHint => '点击右下角添加自定义技能';

  @override
  String get skillsBuiltIn => '内置技能';

  @override
  String get skillsCustom => '自定义技能';

  @override
  String get skillsAddCustom => '添加自定义技能';

  @override
  String get skillsNameField => '技能名称';

  @override
  String get commonDescription => '描述';

  @override
  String get soulSaved => 'Soul 已保存';

  @override
  String get soulTitle => 'Soul 设置';

  @override
  String get soulSubtitle => 'Soul - 你的个人助理灵魂';

  @override
  String get soulDescHint => '描述你的个人助理的性格、习惯和偏好。';

  @override
  String get soulVersionHistory => '版本历史';

  @override
  String get soulNoHistory => '暂无版本历史';

  @override
  String get soulUserModified => '用户修改';

  @override
  String get soulAgentReview => 'Agent 评估';

  @override
  String get soulNoReason => '无原因';

  @override
  String get soulChangeReason => '修改原因';

  @override
  String get soulConversationSummary => '对话摘要';

  @override
  String get soulContent => '内容';

  @override
  String get taskBoardTitle => '任务看板';

  @override
  String get taskStatusBacklog => '待规划';

  @override
  String get taskStatusTodo => '待办';

  @override
  String get taskStatusInProgress => '进行中';

  @override
  String get taskStatusDone => '已完成';

  @override
  String get taskStatusFailed => '失败';

  @override
  String get taskStatusCancelled => '已取消';

  @override
  String get taskRetry => '重试';

  @override
  String get taskEmpty => '暂无任务';

  @override
  String get taskAdd => '添加任务';

  @override
  String get taskTitleField => '任务标题';

  @override
  String get taskPriority => '优先级';

  @override
  String get priorityLow => '低';

  @override
  String get priorityMedium => '中';

  @override
  String get priorityHigh => '高';

  @override
  String get priorityUrgent => '紧急';

  @override
  String get taskEditTitle => '编辑任务';

  @override
  String get taskStatus => '状态';

  @override
  String get taskEditPersistenceNote => '大脑任务：状态随时可改；标题、描述、优先级与标签只在创建时写入。';

  @override
  String get taskDueTime => '截止时间';

  @override
  String get taskDueTimeField => '截止时间';

  @override
  String get taskDueTimeHint => '可留空。支持「明天下午3点」这类相对时间。';

  @override
  String get taskConfirmationPoints => '确认点';

  @override
  String get taskNoConfirmationPoints => '此任务暂无确认点';

  @override
  String get taskConfirmState => '确认状态';

  @override
  String get taskConfirmed => '已确认';

  @override
  String get taskAwaitingConfirm => '待确认';

  @override
  String get taskConfirmAction => '确认任务';

  @override
  String get taskOverview => '概览';

  @override
  String get taskLogs => '日志';

  @override
  String get commonRefresh => '刷新';

  @override
  String get taskCreatedAt => '创建时间';

  @override
  String get taskCompletedAt => '完成时间';

  @override
  String get taskTags => '标签';

  @override
  String get logsClient => '客户端';

  @override
  String get logsApp => '应用';

  @override
  String get logsDevice => '本机组件';

  @override
  String get logsAllLevels => '所有级别';

  @override
  String get logsExport => '导出日志';

  @override
  String get soulPriorityNote => 'System Prompt 优先级最高。';

  @override
  String commonLoadFailed(String error) {
    return '读取失败: $error';
  }

  @override
  String commonErrorDetail(String error) {
    return '错误: $error';
  }

  @override
  String commonDeleteConfirmNamed(String name) {
    return '确定要删除 \"$name\" 吗？';
  }

  @override
  String commonDeleteFailed(String error) {
    return '删除失败: $error';
  }

  @override
  String commonMinutesAgo(int count) {
    return '$count 分钟前';
  }

  @override
  String commonHoursAgo(int count) {
    return '$count 小时前';
  }

  @override
  String commonDaysAgo(int count) {
    return '$count 天前';
  }

  @override
  String settingsMemUsed(int mb) {
    return '已用: $mb MB';
  }

  @override
  String settingsMemTotal(int mb) {
    return '总计: $mb MB';
  }

  @override
  String settingsMemFree(int mb) {
    return '空闲: $mb MB';
  }

  @override
  String settingsMemUsage(String percent) {
    return '使用率: $percent%';
  }

  @override
  String get settingsEncephalonEmbedded => '大脑运行时';

  @override
  String get settingsEncephalonEmbeddedDesc =>
      '大脑运行状态、启停与进程内推理探针（模型选择在能力 tab：默认模型首卡与叶区 Agents 页）';

  @override
  String get soulDescHintExample => '例如：\n- 语气友好、简洁\n- 称呼用户为“你”\n- 主动提供有用的建议';

  @override
  String soulHistoryLoadFailed(String error) {
    return '无法加载历史: $error';
  }

  @override
  String soulLoadFailed(Object error) {
    return '无法加载人格: $error';
  }

  @override
  String soulVersion(int version) {
    return '版本 $version';
  }

  @override
  String logsFilterLabel(String level, String source) {
    return '过滤: $level $source';
  }

  @override
  String logsTotalCount(int count) {
    return '共 $count 条日志';
  }

  @override
  String logsShownCount(int count) {
    return '显示 $count 条';
  }

  @override
  String discoveryLastScan(String time) {
    return '上次扫描: $time';
  }

  @override
  String discoveryDeviceCount(int count) {
    return '发现 $count 个设备';
  }

  @override
  String get cameraOff => '摄像头关闭';

  @override
  String get cameraReady => '摄像头就绪';

  @override
  String get cameraStreaming => '采集中...';

  @override
  String get cameraFlip => '翻转';

  @override
  String get cameraClose => '关闭';

  @override
  String get shutter => '拍照';

  @override
  String get recordVideo => '录像';

  @override
  String get stopRecording => '停止录像';

  @override
  String get cameraPermissionDenied => '相机权限被拒绝';

  @override
  String get cameraUnavailable => '相机不可用';

  @override
  String get cameraOpenFailed => '相机打开失败';

  @override
  String get cameraFrameNotDelivered => '摄像头画面没送到大脑';

  @override
  String get captureFailed => '拍摄失败';

  @override
  String get chatGreeting => '你好，我是Shadow，有什么可以帮你的吗？';

  @override
  String chatAttachmentFailed(String reason) {
    return '这个文件发不出去：$reason';
  }

  @override
  String chatSorryError(String error) {
    return '抱歉，发生了错误: $error';
  }

  @override
  String get chatSorryErrorShort => '抱歉，发生了错误';

  @override
  String get deviceThisMachine => '本机';

  @override
  String get encephalonStartFailed => '嵌入式大脑启动失败';

  @override
  String get encephalonEmbeddedTitle => '大脑运行时';

  @override
  String get encephalonEmbeddedRuntime => '嵌入式大脑运行时';

  @override
  String encephalonPort(int port) {
    return '端口：$port';
  }

  @override
  String get encephalonStart => '启动大脑';

  @override
  String get encephalonStop => '停止大脑';

  @override
  String get encephalonStatusStopped => '已停止';

  @override
  String get encephalonStatusStarting => '启动中...';

  @override
  String get encephalonStatusRunning => '运行中';

  @override
  String get encephalonStatusStopping => '停止中...';

  @override
  String get encephalonStatusError => '错误';

  @override
  String get encephalonInferTitle => '进程内推理';

  @override
  String get encephalonInferHint =>
      '请求直接进入进程内 neuron 的 adapter 管线 —— 不走 socket，没有 CORS。';

  @override
  String get encephalonInferPrompt => '提示词';

  @override
  String get encephalonInferRun => '执行推理';

  @override
  String get encephalonInferFailed => '推理失败';

  @override
  String get encephalonModelSourceTitle => '默认模型';

  @override
  String get encephalonModelSourceHint =>
      '每一类模型各选各的，互不影响 —— 对话可以走云端，语音识别留在本地。叶区默认跟随这里的对话模型，也可以在下面单独指定。';

  @override
  String get encephalonModelLocalNeuron => '本地 neuron 权重';

  @override
  String get encephalonModelNoCloudProvider => '还没有配置云端供应商 —— 先去「模型管理」加一个。';

  @override
  String get encephalonModelSourceApplied => '已应用新的模型来源';

  @override
  String get encephalonModelSourceFailed => '模型来源切换失败';

  @override
  String get encephalonModelOptionsUnavailable => '读不到大脑的供应商目录 —— 大脑可能没在跑。';

  @override
  String get capabilityDefaultsAppliedButNotCached =>
      '已下发到大脑，但本地副本没存住 —— 重启后这一档会回到默认。';

  @override
  String get capabilityDefaultUnset => '不指定';

  @override
  String get capabilityDefaultsEmpty => '这台大脑没有暴露任何能力档位。';

  @override
  String get brainChatModelLabel => '对话模型';

  @override
  String get brainVisionModelLabel => '默认视觉模型';

  @override
  String brainLocalModelRegisterFailed(String model) {
    return '本地模型 $model 现在用不了：注册失败（内存装不下或引擎不支持）。请换一枚或释放内存后重试。';
  }

  @override
  String get brainVisionModelHint => '当前对话默认模型看不了图片或视频时，带图的那一问会自动改用这一档发送。';

  @override
  String get brainVisionModelEmpty => '目录里还没有能看图的模型 —— 先在模型管理里加一家带视觉模型的云供应商。';

  @override
  String get brainVisionModelCapableNotice => '当前对话默认模型本身就能看图，这一档暂时用不上。';

  @override
  String get brainModelBadgeLocal => '本地';

  @override
  String get brainModelBadgeCloud => '云端';

  @override
  String brainTiersNotReadNote(String tiers) {
    return '$tiers：大脑目前不读取这几类的默认模型，暂不提供选择。';
  }

  @override
  String get brainLobeSectionHint =>
      '每个叶区默认跟随上面的对话模型，也可以单独指定；语音识别 / 语音合成还能各自再单独选一个引擎。';

  @override
  String get brainLobeListEmpty => '这台大脑没有可单独指定模型的叶区。';

  @override
  String brainLobeSlotMissing(String lobe) {
    return '大脑没给「$lobe」定义模型槽位。';
  }

  @override
  String brainLobeSlotEmpty(String lobe) {
    return '大脑给「$lobe」定义的模型槽位是空的。';
  }

  @override
  String brainLobeSlotFallback(String capability, String fallback) {
    return '$capability：未选（暂由$fallback顶上）';
  }

  @override
  String brainLobeSlotNoEngine(String capability) {
    return '$capability：支持逐叶区配置，但此刻这台大脑没有已注册的这类引擎（没有可选的模型）';
  }

  @override
  String brainLobeSlotUnconsumed(String capability) {
    return '$capability：未选（大脑暂不读这一档）';
  }

  @override
  String get brainLobeVisionMismatch => '当前生效的模型不支持看图 —— 这一叶区需要能看图的模型。';

  @override
  String get brainModelCardLobeHint => '各叶区用哪个模型，在下面这一页设置。';

  @override
  String get agentsGlobalDefaultModels => '全局默认模型';

  @override
  String brainLobeCapabilityCurrent(String model) {
    return '当前：$model';
  }

  @override
  String brainLobeCapabilityFollowsGlobal(String model) {
    return '跟随全局：$model';
  }

  @override
  String get encephalonLobeRoutingTitle => '叶区模型路由';

  @override
  String get encephalonLobeFollowGlobal => '跟随全局';

  @override
  String get encephalonLobeRoutingApplied => '叶区模型已更新';

  @override
  String get encephalonLobeRoutingFailed => '叶区模型更新失败';

  @override
  String get encephalonLobeEffectiveLocal => '当前：本地 neuron 权重';

  @override
  String encephalonLobeEffectiveCloud(String name) {
    return '当前：$name';
  }

  @override
  String get settingsAppearance => '外观';

  @override
  String get settingsThemeColor => '主题色';

  @override
  String get settingsThemeColorHint => '影子本身没有颜色 —— 挑一个属于你的光。';

  @override
  String get settingsGlassIntensity => '玻璃强度';

  @override
  String get settingsGlassOff => '关闭';

  @override
  String get settingsGlassFull => '全强度';

  @override
  String get settingsDialogBackground => '对话框背景';

  @override
  String get settingsFollowTheme => '跟随主题';

  @override
  String get settingsSurfaceDeep => '深';

  @override
  String get settingsSurfaceLight => '浅';

  @override
  String get settingsSurfaceNeutral => '中性';

  @override
  String get settingsSurfaceInk => '墨';

  @override
  String get appearanceAccentNeutral => '中性';

  @override
  String get appearanceAccentSlate => '石板';

  @override
  String get appearanceAccentIndigo => '靛蓝';

  @override
  String get appearanceAccentCyan => '月青';

  @override
  String get appearanceAccentEmerald => '竹青';

  @override
  String get appearanceAccentAmber => '琥珀';

  @override
  String get appearanceAccentRose => '绛';

  @override
  String get surfaceChat => '对话';

  @override
  String get surfaceConversations => '对话记录';

  @override
  String get surfaceVoice => '语音对话';

  @override
  String get surfaceLivestream => '直播';

  @override
  String get surfaceCustomerService => '智能客服';

  @override
  String get surfaceTasks => '任务';

  @override
  String get surfaceGroup => '群组';

  @override
  String get surfaceDocument => '文档';

  @override
  String get surfacePreviews => '预览';

  @override
  String get surfaceAgents => '智能体';

  @override
  String get surfaceModels => '模型';

  @override
  String get surfaceModelDownload => '模型下载';

  @override
  String get surfaceModelOnboarding => '模型引导';

  @override
  String get surfaceModelSettings => '模型设置';

  @override
  String get surfaceMotionLibrary => '动作库';

  @override
  String get surfaceProviders => '提供商';

  @override
  String get surfaceMcp => 'MCP 工具';

  @override
  String get surfaceSkills => '技能';

  @override
  String get surfaceMemory => '记忆';

  @override
  String get surfaceMemoryGraph => '本体图谱';

  @override
  String get surfaceResources => '资源管理';

  @override
  String get surfacePromptSettings => '提示词';

  @override
  String get surfaceFlows => '流程';

  @override
  String get surfaceWorkflowStudio => '编排';

  @override
  String get surfaceWorkflowExperience => '任务经验';

  @override
  String get surfaceComputerUse => '电脑操作';

  @override
  String get surfaceJdmEditor => '规则编辑器';

  @override
  String get surfaceProvisioning => '设备配网';

  @override
  String get surfaceDiscovery => '设备发现';

  @override
  String get surfaceLogs => '日志';

  @override
  String get surfaceTrace => '追踪';

  @override
  String get surfaceEncephalon => '大脑';

  @override
  String get surfaceSettings => '设置';

  @override
  String get surfaceSetup => '初始设置';

  @override
  String get navSectionConverse => '对话与表达';

  @override
  String get navSectionWork => '任务与产出';

  @override
  String get navSectionCapability => '能力';

  @override
  String get navSectionMore => '更多';

  @override
  String get navTabChat => '对话';

  @override
  String get navTabTasks => '任务';

  @override
  String get navTabCapability => '能力';

  @override
  String get navTabMe => '我';

  @override
  String get settingsRenderTier => '默认渲染档';

  @override
  String get settingsRenderTierDesc => '对话内容默认怎么渲染：自动、完整 OpenUI，或普通文本。';

  @override
  String get renderTierAuto => '自动';

  @override
  String get renderTierOpenUi => '完整 OpenUI';

  @override
  String get renderTierText => '普通文本';

  @override
  String get renderTierAutoDesc => '今天的默认行为：普通对话一个字都不受影响。';

  @override
  String get renderTierOpenUiDesc => '每一轮都要求模型用 OpenUI Lang 回，回复画成界面。';

  @override
  String get renderTierTextDesc => '正文当普通文本，不按程序渲染。';

  @override
  String get chatRenderTierHint => '这一轮按哪一档渲染。点这里临时改；默认档在设置页「外观」组里。';

  @override
  String get chatRenderTierSheetTitle => '渲染档';

  @override
  String get chatRenderTierSheetDesc => '临时改这一轮的渲染方式（只影响后续消息）。';

  @override
  String get chatRenderTierFollowDefault => '跟随默认';

  @override
  String get settingsGroupAppearance => '外观';

  @override
  String get settingsGroupVoice => '语音与辅助';

  @override
  String get settingsGroupRemote => '连接与远端大脑';

  @override
  String get settingsGroupRemoteDesc => '零信任角色、设备发现、大脑流程、身份与大脑运行时';

  @override
  String get settingsGroupMemory => '记忆';

  @override
  String get settingsGroupMemoryDesc => '长期记忆落在哪、留多久，以及完全重置';

  @override
  String get settingsGroupDiagnostics => '系统与诊断';

  @override
  String get settingsGroupDiagnosticsDesc => '运行时状态、日志与不常用选项';

  @override
  String get identityTitle => '身份';

  @override
  String get identityTitleDesc => '这台设备是谁，读写哪一份记忆';

  @override
  String get identityCurrentTitle => '当前是谁';

  @override
  String get identityCurrentDesc => '租户由大脑说了算 —— 它报出的人格就是记忆的隔离单元。';

  @override
  String get identityPrincipal => '人';

  @override
  String get identityPersona => '人格';

  @override
  String get identityDevice => '设备';

  @override
  String get identityTenant => '记忆桶';

  @override
  String get identityNobody => '（背后没有人）';

  @override
  String get identityExportTitle => '导出账号';

  @override
  String get identityExportDesc => '把账号密钥拿出来，拿到另一台设备导入 —— 两端就是同一个人、写进同一份记忆。';

  @override
  String get identityExportAction => '导出账号密钥';

  @override
  String get identityExportActionDesc => '账号密钥就是身份本身 —— 持有它的人就是那个人。';

  @override
  String get identityExportFailed => '导出失败 —— 大脑可能还没起来。';

  @override
  String get identityImportTitle => '导入账号';

  @override
  String get identityImportDesc => '贴入另一台设备导出的账号密钥 —— 这台设备从此是那个人。';

  @override
  String get identityImportAction => '导入它';

  @override
  String get identityImportActionDesc => '导入立即生效，不用重启大脑。';

  @override
  String get identityImportPlaceholder => '账号密钥';

  @override
  String get identityImportFailed => '导入失败 —— 密钥不合法，或者大脑拒绝了。';

  @override
  String get identityImportDone => '导入完成 —— 这台设备现在是那个人了。';

  @override
  String get identityCopy => '复制';

  @override
  String get identityCopied => '已复制到剪贴板';

  @override
  String get settingsAdvancedLogs => '日志';

  @override
  String get settingsAdvancedRuntime => '运行时状态';

  @override
  String get settingsAdvancedRuntimeDesc => '内存占用、服务状态与后台常驻';

  @override
  String get settingsAppInfo => '应用信息';

  @override
  String get settingsAppInfoDesc => '当前安装的应用版本与构建信息';

  @override
  String get settingsAppInfoVersion => '应用版本';

  @override
  String get settingsAppInfoBuildTime => '构建时间';

  @override
  String get settingsAppInfoCommit => '构建提交';

  @override
  String get settingsAppInfoPlatform => '运行平台';

  @override
  String get settingsAppInfoUnreadable => '读不到应用信息 —— 宿主桥没有应答。';

  @override
  String get settingsBackendAdminTokenHint => '留空则用内嵌大脑那把（外部大脑需自行填写）';

  @override
  String get settingsBackendShadowKeyHint => '外部大脑的影子锁（没有就留空）';

  @override
  String get settingsDangerZone => '危险操作';

  @override
  String get settingsDangerZoneDesc => '这些操作不可撤销，请谨慎使用。';

  @override
  String get resetEngineDesc => '重新初始化引擎';

  @override
  String get resetEngineConfirmDesc => '重置会重新初始化运行时，未保存的聊天记录将丢失。此操作不可撤销。';

  @override
  String get resetEngineConfirm => '重置';

  @override
  String get encephalonFlowsDesc => '浏览并运行大脑流程';

  @override
  String get flowRunCompleted => '运行完成';

  @override
  String get flowRunPaused => '这次运行暂停了 —— 在等你的回答：';

  @override
  String get flowRunCancelled => '这次运行已放弃。';

  @override
  String get flowAnswer => '回答';

  @override
  String get flowAbandon => '放弃';

  @override
  String get flowAnswerPlaceholder => '写下你的回答…';

  @override
  String get settingsThemeModeLight => '浅色';

  @override
  String get settingsThemeModeDark => '深色';

  @override
  String get settingsThemeModeSystem => '跟随系统';

  @override
  String get settingsDialogBackgroundDesc => '覆盖对话框与面板的底色。';

  @override
  String get settingsBackground => '背景';

  @override
  String get settingsBackgroundDesc => '聊天页背景图与对话框底色。';

  @override
  String get settingsAccentCustom => '自定义';

  @override
  String get settingsAccentCustomPick => '自定义色号…';

  @override
  String get settingsAccentHue => '色相';

  @override
  String get settingsAccentSat => '饱和度';

  @override
  String get settingsAccentLight => '亮度';

  @override
  String get settingsAccentApply => '应用';

  @override
  String get settingsChatBackground => '聊天背景';

  @override
  String get settingsChatBackgroundDesc => '为聊天页选一张背景图。';

  @override
  String get settingsChatBackgroundPick => '选择图片';

  @override
  String get settingsChatBackgroundClear => '清除';

  @override
  String get settingsChatBackgroundFromChat => '从对话里选';

  @override
  String settingsChatBackgroundFailed(String error) {
    return '设置背景失败：$error';
  }

  @override
  String settingsConfigSaveFailed(String error) {
    return '没存上：$error';
  }

  @override
  String get surfaceA2ui => '生成式界面';

  @override
  String get surfaceIdentity => '身份';

  @override
  String get a2uiNoConnection => '未连接到大脑';

  @override
  String get a2uiWaiting => '正在连接大脑…';

  @override
  String get a2uiNoSurface => '已连接，但大脑这次没有给出界面';

  @override
  String get a2uiSurfaceHint => '大脑把界面画出来后会显示在这里';

  @override
  String get ttsEngineRust => 'Rust';

  @override
  String logsExported(String path) {
    return '日志已导出到 $path';
  }

  @override
  String get askA2ui => '让大脑画界面...';

  @override
  String get a2uiSurfaceReportTasks => '已展开「任务看板」。';

  @override
  String get a2uiSurfaceReportAgents => '已展开「Agent 列表」。';

  @override
  String get a2uiSurfaceReportNoSurface => '大脑这次没有画界面。';

  @override
  String a2uiSurfaceReportNoSurfaceSaid(String words) {
    return '大脑这次没有画界面，它说：$words';
  }

  @override
  String get settingsGroupCapabilities => '能力授权';

  @override
  String get memoryStorageTitle => '记忆存储';

  @override
  String get memoryStorageDesc => '长期记忆落在哪里（本地目录 / S3 兼容 / 阿里云 OSS）';

  @override
  String get memoryStorageBackendLocal => '本地';

  @override
  String get memoryStorageBackendS3 => 'S3 兼容';

  @override
  String get memoryStorageBackendRustfs => 'RustFS';

  @override
  String get memoryStorageInvalidRustfsEndpoint =>
      'RustFS 必须填写 endpoint（例如 http://127.0.0.1:9000）';

  @override
  String memoryStorageDefaultRootHint(String path) {
    return '留空 = 用默认位置：$path';
  }

  @override
  String get memoryStorageCopyIfNotExists => 'copy_if_not_exists';

  @override
  String get memoryStorageCopyIfNotExistsHint =>
      '对象存储需要「不存在才创建」时的头（RustFS：header: if-none-match: *；AWS S3 不支持，留空）';

  @override
  String get memoryStorageBackendOss => '阿里云 OSS';

  @override
  String get memoryStorageLocation => '存储位置';

  @override
  String get memoryStorageLocationLocalHint => '本地目录的绝对路径';

  @override
  String get memoryStorageLocationRemoteHint =>
      '形如 s3://bucket/prefix 或 oss://bucket/prefix';

  @override
  String get memoryStorageEndpoint => 'Endpoint';

  @override
  String get memoryStorageEndpointHint => '自建对象存储或非默认区域时填写；OSS 必填';

  @override
  String get memoryStorageRegion => 'Region';

  @override
  String get memoryStorageAccessKey => 'Access Key';

  @override
  String get memoryStorageSecretKey => 'Secret Key';

  @override
  String get memoryStorageSecretHint => '已配置时显示 ***（原样保存即保留原值）';

  @override
  String get memoryStorageAllowHttp => '允许 HTTP endpoint（局域网自建对象存储）';

  @override
  String get memoryStorageSave => '保存';

  @override
  String get memoryStorageSaving => '保存中…';

  @override
  String get memoryStorageSavedPending => '已保存 —— 重启大脑后生效';

  @override
  String get memoryStorageConfigured => '已配置';

  @override
  String get memoryStorageNotConfigured => '未配置（走默认位置）';

  @override
  String get memoryStorageUnreadable => '读不到配置中心';

  @override
  String get memoryStorageRetry => '重试';

  @override
  String get memoryStorageBuildHint =>
      '注意：默认构建未编入记忆体（需 mobile-memory 构建），配了也只在那样的构建里生效';

  @override
  String get memoryStoragePendingHint => '⚠️ 存储位置在启动时读取一次 —— 保存后需要重启大脑才生效';

  @override
  String get memoryStorageMigrationHint =>
      '⚠️ 换存储位置会自动迁移已有记忆（搬完再切换、旧位置的数据会删掉）；迁移期间聊天与记忆操作会暂停，请勿关闭应用';

  @override
  String get memoryStorageMigrationTitle => '正在迁移记忆存储';

  @override
  String get memoryStorageMigrationRunningHint =>
      '把记忆、聊天记录与图数据搬到新位置 —— 完成前请勿操作；中途退出应用也会在下次打开时接着搬';

  @override
  String get memoryStorageMigrationFailedHint => '迁移没有完成。旧数据没有被改动，可以重试或放弃';

  @override
  String memoryStorageMigrationDatasets(int done, int total) {
    return '数据集 $done/$total';
  }

  @override
  String memoryStorageMigrationCurrent(String name) {
    return '正在搬：$name';
  }

  @override
  String get memoryStorageMigrationAbort => '放弃并保留原存储';

  @override
  String get memoryStorageMigrationRetry => '重试';

  @override
  String get memoryStorageMigrationRestarting => '迁移完成，正在重启大脑…';

  @override
  String get memoryStorageInvalidLocation => '存储位置不能为空';

  @override
  String memoryStorageInvalidScheme(String scheme) {
    return '位置必须以 $scheme 开头';
  }

  @override
  String get memoryStorageInvalidOssEndpoint => 'OSS 必须填写 endpoint';

  @override
  String get settingsGroupCapabilitiesDesc => '模型能读这台手机上的哪些东西，由你逐项决定';

  @override
  String get capabilityCalendarRead => '读取日历';

  @override
  String get capabilityCalendarWrite => '写入日历';

  @override
  String get capabilityContacts => '读取联系人';

  @override
  String get capabilitySms => '读取短信';

  @override
  String get capabilityPhotos => '读取相册';

  @override
  String get capabilityMediaGenerate => '生成图片/视频';

  @override
  String get capabilityAuthAsk => '每次询问';

  @override
  String get capabilityAuthFull => '完全访问';

  @override
  String get capabilityAuthDisabled => '彻底关闭';

  @override
  String get capabilityAuthAskDesc => '每次调用前都先问你';

  @override
  String get capabilityAuthAskMobileUseDesc => '每轮任务问一次；进入支付等敏感应用后每步都问';

  @override
  String get capabilityAuthFullDesc => '不再逐次询问';

  @override
  String get capabilityAuthDisabledDesc => '模型看不到这个能力';

  @override
  String get capabilitySystemGranted => '系统权限已授予';

  @override
  String get capabilitySystemMissing => '系统权限未授予';

  @override
  String get capabilityRejectedDisabled => '这个能力已在设置中关闭';

  @override
  String get capabilityUnsupportedPlatform => '当前平台不支持这个能力';

  @override
  String get capabilityNoSystemPermission => '这一档没有系统权限';

  @override
  String get capabilityMobileUse => '手机操作';

  @override
  String get capabilityRequestMediaGenerate => '要生成一张图片或一段视频（会消耗你的模型额度）';

  @override
  String capabilityArgMediaGenerate(String prompt) {
    return '它想画的是：$prompt';
  }

  @override
  String get capabilityArgMediaGenerateEmpty => '一张图片或一段视频（没给提示词）';

  @override
  String get capabilityRequestMobileUse => '要操作这台手机';

  @override
  String get capabilityRequestMobileReadScreen => '要读取这台手机当前屏幕上的内容';

  @override
  String get capabilityRequestMobileTap => '要点这台手机屏幕上的一个位置';

  @override
  String get capabilityRequestMobileLongPress => '要长按这台手机屏幕上的一个位置';

  @override
  String get capabilityRequestMobileSwipe => '要在这台手机屏幕上滑动';

  @override
  String get capabilityRequestMobileFindAndClick => '要点这台手机屏幕上某个文字的控件';

  @override
  String get capabilityRequestMobileGlobalAction => '要在这台手机上触发一个系统动作';

  @override
  String capabilityArgMobilePoint(String x, String y) {
    return '位置 $x, $y';
  }

  @override
  String capabilityArgMobileSwipe(String x1, String y1, String x2, String y2) {
    return '从 $x1, $y1 滑到 $x2, $y2';
  }

  @override
  String capabilityArgMobileText(String text) {
    return '文字「$text」';
  }

  @override
  String capabilityArgMobileAction(String action) {
    return '动作：$action';
  }

  @override
  String get capabilityServiceGranted => '无障碍服务已开启';

  @override
  String get capabilityServiceMissing => '无障碍服务未开启';

  @override
  String get capabilityGrantService => '去开启';

  @override
  String get capabilityIntentAction => '快捷动作';

  @override
  String get capabilityRequestIntentAction => '要在这台手机上执行一个快捷动作';

  @override
  String get capabilityRequestIntentSendEmail => '要在这台手机上打开邮件 app 写一封邮件草稿';

  @override
  String get capabilityRequestIntentCreateContact => '要在这台手机上打开通讯录 app 新建一个联系人';

  @override
  String get capabilityRequestIntentCreateCalendarEvent =>
      '要在这台手机上打开日历 app 新建一条日程';

  @override
  String get capabilityRequestIntentShowOnMap => '要在这台手机上打开地图 app 找地方';

  @override
  String get capabilityRequestIntentOpenWifiSettings => '要在这台手机上打开 Wi-Fi 设置页';

  @override
  String get conversationToolIntentEmail => '写邮件';

  @override
  String get conversationToolIntentContact => '建联系人';

  @override
  String get conversationToolIntentCalendar => '建日程';

  @override
  String get conversationToolIntentMap => '看地图';

  @override
  String get conversationToolIntentWifi => 'Wi-Fi 设置';

  @override
  String capabilityArgIntentEmail(String to) {
    return '发给：$to';
  }

  @override
  String capabilityArgIntentContact(String name) {
    return '联系人：$name';
  }

  @override
  String capabilityArgIntentCalendar(String title) {
    return '日程：$title';
  }

  @override
  String capabilityArgIntentMap(String query) {
    return '找：$query';
  }

  @override
  String get capabilityArgIntentWifi => '打开 Wi-Fi 设置页';

  @override
  String get toolCallAllow => '允许';

  @override
  String get toolCallDeny => '拒绝';

  @override
  String get capabilityRequestCalendarRead => '要读取你手机上的日历事件';

  @override
  String get capabilityRequestCalendarWrite => '要往你手机上的日历里写一条日程';

  @override
  String get capabilityRequestContacts => '要读取你手机上的联系人';

  @override
  String get capabilityRequestSms => '要读取你手机上的短信';

  @override
  String get capabilityRequestPhotos => '要读取你手机上相册的图片信息';

  @override
  String capabilityArgTimeRange(String from, String to) {
    return '时间范围 $from ~ $to';
  }

  @override
  String get capabilityArgTimeRangeDefault => '接下来 7 天';

  @override
  String capabilityArgTitle(String title) {
    return '标题「$title」';
  }

  @override
  String capabilityArgStartAt(String time) {
    return '$time 开始';
  }

  @override
  String capabilityArgKeyword(String query) {
    return '姓名包含「$query」';
  }

  @override
  String capabilityArgContactsHead(String count) {
    return '通讯录前 $count 条';
  }

  @override
  String capabilityArgRecentSms(String count) {
    return '最近 $count 条短信';
  }

  @override
  String capabilityArgRecentPhotos(String count) {
    return '最近 $count 张图片';
  }

  @override
  String get capabilityLocation => '位置';

  @override
  String get capabilityRequestLocation => '要读取你手机的大致位置（城市级，用于天气等场景）';

  @override
  String get capabilityArgCurrentLocation => '读取这台手机的大致位置';

  @override
  String get capabilityLocationPurpose => '用途：天气等场景；只取城市级，不做精确轨迹';

  @override
  String get capabilityLocationDataTitle => '清除已采集的位置数据';

  @override
  String get capabilityLocationDataDesc => '位置读数只在内存里留一份，从不落盘；对话里问过的位置随那一轮对话存在';

  @override
  String get capabilityLocationDataCleared => '已清除本机留存的位置数据（本机从不落盘）';

  @override
  String get capabilityNotificationsRead => '读取通知';

  @override
  String get capabilityRequestNotificationsRead => '要读取你手机通知栏里的近期通知';

  @override
  String capabilityArgRecentNotifications(String count) {
    return '最近 $count 条通知';
  }

  @override
  String get capabilityListenerGranted => '通知使用权已授予';

  @override
  String get capabilityListenerMissing => '通知使用权未授予，去开启';

  @override
  String get capabilityGrantSystemPermission => '去授权';

  @override
  String get capabilityGrantSucceeded => '已授权';

  @override
  String get capabilityGrantDenied => '已取消授权';

  @override
  String get capabilityGrantNeedsSettingsTitle => '系统不会再弹这个框了';

  @override
  String get capabilityGrantNeedsSettingsBody => '需要到系统设置里开启';

  @override
  String get capabilityGrantGoToSettings => '去设置';

  @override
  String capabilityPermissionRequired(String permission) {
    return '需要的系统权限：$permission';
  }

  @override
  String get capabilityPermissionRequiredAccessibility => '无障碍服务（手机操作）';

  @override
  String capabilityDeclarationMismatch(String declared, String required) {
    return '权限声明对不上：模型声明了 $declared，而这个工具真正需要 $required';
  }

  @override
  String get backgroundKeepAlive => '后台常驻';

  @override
  String get backgroundKeepAliveHint => '切到后台或息屏时，大脑与本地引擎继续运行（显示常驻通知）';

  @override
  String get backgroundServiceStatus => '前台服务';

  @override
  String get backgroundServiceOn => '运行中';

  @override
  String get backgroundServiceOff => '未运行';

  @override
  String get backgroundServiceTitle => 'Shadow 正在后台运行';

  @override
  String get backgroundServiceText => '大脑与本地引擎保持可用';

  @override
  String get modelDownloadRunningTitle => '正在下载模型';

  @override
  String get backgroundStop => '停止';

  @override
  String get batteryOptimization => '电池优化白名单';

  @override
  String get batteryOptimizationExempt => '已在白名单 —— 后台运行有保障';

  @override
  String get batteryOptimizationAsk => '未加入白名单（MIUI 等系统需要）';

  @override
  String get batteryOptimizationRequest => '去申请';

  @override
  String get selfHostedAdd => '添加自持模型';

  @override
  String get selfHostedTitle => '添加自持模型';

  @override
  String get selfHostedModelId => '模型 ID';

  @override
  String get selfHostedModelIdRequired => '模型 ID 必填';

  @override
  String get selfHostedDisplayName => '显示名（可选）';

  @override
  String get selfHostedEndpoint => '接入点（OpenAI 兼容地址）';

  @override
  String get selfHostedEndpointRequired => '接入点必填';

  @override
  String get selfHostedApiKeyOptional => 'API Key（可选）';

  @override
  String get selfHostedContextWindow => '上下文窗口';

  @override
  String get selfHostedMaxOutput => '最大输出 Token';

  @override
  String get selfHostedInputTypes => '输入类型';

  @override
  String get selfHostedCapabilities => '模型能力';

  @override
  String get selfHostedReasoningLevels => '推理等级（从低到高）';

  @override
  String get selfHostedReasoningOff => '不支持';

  @override
  String get selfHostedAdvanced => '高级配置';

  @override
  String get selfHostedReasoningMapping => '推理参数映射';

  @override
  String get selfHostedReasoningMappingHint => 'JSON 快照：标准 × 档位 → 请求体参数';

  @override
  String get selfHostedAdvancedConfig => '高级配置（JSON）';

  @override
  String get selfHostedProbe => '从接入点探测模型';

  @override
  String get selfHostedProbeEmpty => '接入点没有返回模型';

  @override
  String get selfHostedProbePick => '选择模型 ID';

  @override
  String get selfHostedSubmit => '添加';

  @override
  String get selfHostedSaving => '添加中…';

  @override
  String get smartConfigBadge => '已智能配置';

  @override
  String get inputTypeText => '文本';

  @override
  String get inputTypeImage => '图片';

  @override
  String get inputTypeAudio => '音频';

  @override
  String get inputTypeVideo => '视频';

  @override
  String get voiceNoteBrainAsrPending => '语音转写还没接上大脑的语音识别面 —— 打字问，或者等大脑那边接通。';

  @override
  String get zitiMode => '角色';

  @override
  String get zitiModeOff => '不走零信任';

  @override
  String get zitiModeOffDesc => '本机跑自己的大脑，不进零信任网';

  @override
  String get zitiModeClient => '连远端大脑';

  @override
  String get zitiModeClientDesc => '本地不起大脑，那个端口上坐的是零信任代理';

  @override
  String get zitiModeServer => '发布本机大脑';

  @override
  String get zitiModeServerDesc => '把本机大脑发到零信任网，别的设备反过来用它的脑子';

  @override
  String get zitiService => '服务名';

  @override
  String get zitiServicePlaceholder => 'shadow-brain';

  @override
  String get zitiServiceHint => '要拨／要发布的那条零信任服务名';

  @override
  String get zitiIdentity => '身份';

  @override
  String get zitiIdentityNone => '还没导入身份';

  @override
  String zitiIdentityLoaded(String api, String id) {
    return '已导入：控制器 $api · 身份 $id';
  }

  @override
  String zitiIdentityLoadedNoId(String api) {
    return '已导入：控制器 $api';
  }

  @override
  String get zitiIdentityPlaceholder =>
      '粘贴身份 JSON（含 ztAPI / id / ca / cert / key）';

  @override
  String get zitiIdentityHint =>
      '身份里必须含内联的 ca / cert / key 三段 PEM；写文件路径的会明确报错（那台机器上没有那个文件）';

  @override
  String get zitiImport => '导入身份';

  @override
  String get zitiClearIdentity => '删除身份';

  @override
  String get zitiIdentityImportTitle => '粘贴身份 JSON';

  @override
  String get zitiLoadFailed => '读不到零信任配置';

  @override
  String get zitiSavedHint => '已保存（重启 App 生效）';

  @override
  String get zitiRestartHint => '零信任角色在启动时定死 ⇒ 保存只落盘，重启 App 后生效。';

  @override
  String get zitiSecretHint =>
      '身份含私钥，存在 App 私有目录；shadow key / admin token 仍走宿主，不在这里填。';

  @override
  String get zitiImportFailed => '导入失败';

  @override
  String get zitiSaveFailed => '保存失败';

  @override
  String get capabilityDefaultsUnusableNow =>
      '下面这几档指向的模型这台大脑还没注册 —— 设置存住了，但引擎注册前跑不起来。';

  @override
  String get capabilityDefaultsUnservedNow =>
      '下面这几档这台大脑还没服务（背后没有对应的调用入口）—— 设置存住了，但大脑现在调不了。';

  @override
  String get capabilityDefaultsRepairUnusable => '一键重置这些档（改成「不指定」）';

  @override
  String capabilityDefaultsRepaired(int count) {
    return '已重置 $count 档的默认值（改成「不指定」）';
  }

  @override
  String get providersDownloadModels => '下载本地模型';

  @override
  String get providersDownloadedOnly => '已下载';

  @override
  String get providersDownloadAction => '下载';

  @override
  String get providersDownloading => '下载中…';

  @override
  String get providersDeleteAction => '删除';

  @override
  String get providersDeleteTitle => '删除这个模型？';

  @override
  String providersDeleteBody(String model) {
    return '将删除 $model 已下载的权重文件，需要时可重新下载。';
  }

  @override
  String get providersDeleteConfirm => '删除';

  @override
  String get providersDeleteFailed => '删除失败';

  @override
  String get providersTestInference => '推理测试';

  @override
  String get providersTestingInference => '推理测试中…';

  @override
  String get providersTestOk => '测试通过';

  @override
  String get providersTestFailed => '测试未通过';

  @override
  String get providersTestRegistered => '已顺带注册这个模型';

  @override
  String providersTestLatency(Object ms) {
    return '耗时 $ms';
  }

  @override
  String get providersDownloadFailed => '下载失败';

  @override
  String get providersDownloadNoLocal => '还没有已下载的本地模型';

  @override
  String get providersDownloadRetry => '重试';

  @override
  String get providersDownloadDone => '下载完成';

  @override
  String providersDownloadProgress(int received, int total) {
    return '下载中 $received / $total';
  }

  @override
  String providersDownloadReceived(int received) {
    return '已下载 $received';
  }

  @override
  String get providersDownloadEmpty => '大脑没有返回模型目录';

  @override
  String get providersDownloadRecommended => '推荐';

  @override
  String providersDownloadTooLarge(Object count) {
    return '本机装不下的模型（$count）';
  }

  @override
  String get providersDownloadTooLargeHint =>
      '账本判「需要的内存超过本机预算」——下载了也跑不动，折叠在此不占推荐位';

  @override
  String providersDownloadLegacy(int count) {
    return '历史支持模型库（$count）';
  }

  @override
  String get providersDownloadLegacyHint => '老一代模型：不再推荐，仍可下载。';

  @override
  String clientToolsImageGenerated(int count, String size) {
    return '已生成 $count 张图片（$size），已展示给用户。';
  }

  @override
  String clientToolsVideoGenerated(String url) {
    return '视频已生成并展示给用户：$url';
  }

  @override
  String clientToolsVideoProcessing(String taskId, String model) {
    return '视频还在生成中（任务 $taskId，模型 $model）—— 过一会儿再让我取一次。';
  }

  @override
  String get imageActionSaveToGallery => '保存到相册';

  @override
  String get imageActionShareToWeChat => '分享到微信';

  @override
  String get imageActionSaved => '已保存到相册';

  @override
  String get imageActionSharedToWeChat => '已分享到微信';

  @override
  String get imageActionSharedSystem => '没检测到微信，已打开系统分享';

  @override
  String imageActionSaveFailed(String reason) {
    return '保存失败：$reason';
  }

  @override
  String imageActionShareFailed(String reason) {
    return '分享失败：$reason';
  }

  @override
  String get imageActionNoImage => '这张图已经读不到了（可能已被系统清理）';

  @override
  String get libraryTitle => '资料库';

  @override
  String get libraryFilterAll => '全部';

  @override
  String get libraryFilterDocuments => '文档';

  @override
  String get libraryFilterImages => '图片';

  @override
  String get libraryFilterVideos => '视频';

  @override
  String get libraryFilterReports => '报告';

  @override
  String get libraryEmpty => '这里还没有文件。聊天里生成的图片和视频会自动归档到这里；你传上来的文件也会列在这里。';

  @override
  String get libraryEmptyCategory => '这一类还是空的。';

  @override
  String get libraryKindArtifact => '产物';

  @override
  String get libraryKindFile => '文件';

  @override
  String get libraryOpenReport => '打开报告';

  @override
  String get libraryOpenDocument => '打开';

  @override
  String get libraryDownloadFile => '下载到本机';

  @override
  String libraryCannotPreview(String mime) {
    return '这一份在 App 里看不了（$mime）——请下载到本机再打开。';
  }

  @override
  String libraryReportLoadFailed(String reason) {
    return '这一份读不出来：$reason';
  }

  @override
  String libraryLoadFailed(String error) {
    return '资料库读不出来：$error';
  }

  @override
  String get libraryDownloadVideo => '下载到本机';

  @override
  String get libraryPlayVideo => '播放视频';

  @override
  String libraryDownloadedTo(String path) {
    return '已下载到 $path';
  }

  @override
  String libraryDeleteBytesRemain(String error) {
    return '索引已删，字节未删净：$error';
  }

  @override
  String get libraryDeleteFailed => '索引那条没删掉';

  @override
  String get lobePrefrontal => '前额叶';

  @override
  String get lobeTemporal => '颞叶';

  @override
  String get lobeParietal => '顶叶';

  @override
  String get lobeOccipital => '枕叶';

  @override
  String get lobeHippocampus => '海马体';

  @override
  String get lobeAmygdala => '杏仁核';

  @override
  String get navTabMemory => '记忆';

  @override
  String get memoryTabLibrary => '资料库';

  @override
  String get memoryFactsTab => '本体';

  @override
  String get memoryFactsSubGraph => '图';

  @override
  String get memoryFactsMine => '我的模型';

  @override
  String get memoryFactsSchema => '本体模型';

  @override
  String get memoryFactsSchemaEmpty => '还没有本体模型';

  @override
  String get memoryFactsEmpty => '还没有本体事实';

  @override
  String get memoryFactsUnreadable => '读不到本体面';

  @override
  String get memoryFactsSourceTaught => '用户新增';

  @override
  String get memoryFactsSourceImported => '外部导入';

  @override
  String get memoryFactsSourceBuiltin => '内置';

  @override
  String get memoryFactsKindClass => '类';

  @override
  String get memoryFactsKindRelation => '关系类型';

  @override
  String get memoryFactsKindAttribute => '属性类型';

  @override
  String get memoryTabGraph => '本体图谱';

  @override
  String get memoryTabOntology => '本体记忆';

  @override
  String get memoryTabExperience => '任务经验';

  @override
  String get memoryRowsTitle => '记忆条目';

  @override
  String get memoryGraphCenterLabel => '中心节点';

  @override
  String get memoryGraphNoCenter => '还没有「我自己」的节点 —— 图谱里一个自我节点都还没有。';

  @override
  String get memoryGraphBackToSelf => '回到我自己';

  @override
  String get memoryGraphNodeList => '节点（点一下可以改中心）';

  @override
  String memoryGraphCounts(
    Object shownNodes,
    Object shownEdges,
    Object totalNodes,
  ) {
    return '图上 $shownNodes 个节点 · $shownEdges 条关系（图谱里一共 $totalNodes 个节点）';
  }

  @override
  String get memoryGraphEmpty => '图谱里还没有节点。';

  @override
  String get memoryGraphUnreadable => '读不到本体图谱';

  @override
  String get memoryGraphReload => '重新读取';

  @override
  String get memoryGraphCopyJson => '复制为 JSON';

  @override
  String get memoryExperienceSuccess => '成功工作流经验';

  @override
  String get memoryExperienceFailure => '失败工作流经验';

  @override
  String get memoryExperienceEmpty => '这一档还没有记录。';

  @override
  String get memoryExperienceUnreadable => '读不到执行轨迹';

  @override
  String memoryExperienceUnknown(Object count) {
    return '另有 $count 条没有质量分 —— 既不算成功，也不算失败。';
  }

  @override
  String get memoryExperienceNoInput => '（这一次没有留下输入）';

  @override
  String memoryExperienceMeta(Object source, Object score) {
    return '来源 $source · 质量分 $score';
  }

  @override
  String get capabilityTabModels => '模型';

  @override
  String get capabilityTabSystem => '系统';

  @override
  String get capabilitySectionDefaults => '默认模型';

  @override
  String get capabilitySectionResources => '模型与资源';

  @override
  String get capabilitySectionLobes => '叶区';

  @override
  String get capabilityCardGlobalDefaults => '全局默认模型';

  @override
  String get capabilityCardDefaultsDesc => '在 Agent 页面设置';

  @override
  String get brainStartupStarting => '大脑启动中...';

  @override
  String get brainStartupStopping => '大脑正在停止...';

  @override
  String get brainStartupFailed => '大脑起不来';

  @override
  String get brainStartupUnknownError => '没有拿到原因（看日志）';

  @override
  String get brainStartupStopped => '大脑已停止';

  @override
  String get brainStartupStoppedHint => '你之前喊停过大脑 —— 点「启动大脑」它就回来。';

  @override
  String get brainStartupHint => '第一次启动要十几秒 —— 这期间页面不请求大脑（不报错，只等）。';

  @override
  String get brainStartupRetry => '重试';

  @override
  String get brainStartupStart => '启动大脑';

  @override
  String get memoryManageTitle => '记忆管理';

  @override
  String get memoryManageReload => '重新读取';

  @override
  String memoryManageCounts(int hot, int cold) {
    return '$hot 条热记忆（还没进向量空间）· $cold 条冷记忆';
  }

  @override
  String get memoryManageHot => '热记忆';

  @override
  String get memoryManageCold => '冷记忆';

  @override
  String get memoryManageGraph => '图记忆';

  @override
  String get memoryManageDocuments => '文档';

  @override
  String get memoryManageHotHint => '刚写进来、还没进向量空间';

  @override
  String get memoryManageColdHint => '已进向量空间，能被按意思找';

  @override
  String get memoryManageGraphHint => '本体图谱：节点与关系';

  @override
  String get memoryManageDocumentsHint => '资料库：文件、正文与向量';

  @override
  String get memoryManageSearchHint => '按文件名、正文或意思找';

  @override
  String get memoryManageSearchByName => '按文件找';

  @override
  String get memoryManageSearchByContent => '按内容找';

  @override
  String get memoryManageSearchByMeaning => '按意思找';

  @override
  String get memoryManageSearchEmpty => '没有命中。';

  @override
  String get memoryManageNoDocuments => '这一档还没有文档。';

  @override
  String get memoryManageTextSourceCaller => '正文：调用方给的';

  @override
  String get memoryManageTextSourceBytes => '正文：文件本身就是文本';

  @override
  String get memoryManageTextSourceOcr => '正文：OCR 认出来的';

  @override
  String get memoryManageTextSourceVision => '正文：图像理解读出来的';

  @override
  String get memoryManageTextSourceNone => '正文：没有（只能按文件名找）';

  @override
  String get memoryManageTextSourceUnknown => '正文：没记来源';

  @override
  String get memoryManageVectorSourceModel => '向量：向量模型算的';

  @override
  String get memoryManageVectorSourceMultimodal => '向量：多模态向量模型算的';

  @override
  String get memoryManageVectorSourceHashBag => '向量：哈希兜底（这台机器上没有向量模型，按意思找没有语义）';

  @override
  String get memoryManageVectorSourceUnknown => '向量：没记来源';

  @override
  String get memoryManageHotEmpty => '热层现在没有条目 —— 刚写进来的那几条还没晋升到冷层。';

  @override
  String get memoryManageColdEmpty => '冷层现在没有条目。';

  @override
  String get memoryManageFromChat => '记忆从对话里长出来——说过的事、教过的关系，影都会记住。';

  @override
  String get memoryGoToChat => '去对话';

  @override
  String get memoryExperienceUnscored => '没有质量分';

  @override
  String get memoryExperienceNoScore => '无分';

  @override
  String get memoryManagePickHint => '点上面任意一类，这里会列出它的明细。';

  @override
  String get commonOk => '确定';

  @override
  String get flowRunCompletedNoOutput => '这次运行跑完了，没有返回内容。';

  @override
  String hubCountActive(int count) {
    return '$count 个可用';
  }

  @override
  String hubCountServers(int count) {
    return '$count 个服务';
  }

  @override
  String hubCountFlows(int count) {
    return '$count 条流程';
  }

  @override
  String hubCountOnline(int count) {
    return '$count 个在线';
  }

  @override
  String hubCountModels(int count) {
    return '已下载 $count 个';
  }

  @override
  String get surfaceOntologyBrowser => '本体浏览器';

  @override
  String get ontologyBrowserTitle => '本体浏览器';

  @override
  String get ontologyBrowserTabStructure => '结构';

  @override
  String get ontologyBrowserTabData => '数据';

  @override
  String get ontologyBrowserTabQuery => '查询';

  @override
  String get ontologyBrowserSubjectHint => '主体（留空＝全部）';

  @override
  String get ontologyBrowserPrefixHint => '谓词前缀';

  @override
  String get ontologyBrowserApply => '查询';

  @override
  String get ontologyBrowserLoadMore => '加载更多';

  @override
  String get ontologyBrowserTruncated => '还有更多没显示（已到本页上限）';

  @override
  String get ontologyBrowserEmpty => '没有命中的三元组';

  @override
  String get ontologyBrowserEntityTitle => '实体剖面';

  @override
  String get ontologyBrowserEntityClasses => '类';

  @override
  String get ontologyBrowserEntityAttributes => '属性';

  @override
  String get ontologyBrowserEntityRelations => '关系';

  @override
  String get ontologyBrowserSqlHint =>
      '列：subject、predicate、object_value、source_kind、created_at 等';

  @override
  String get ontologyBrowserSqlRun => '运行';

  @override
  String ontologyBrowserSqlRows(int count) {
    return '$count 行';
  }

  @override
  String get bookkeepingReverses => '冲正';

  @override
  String get bookkeepingDirectionExpense => '支出';

  @override
  String get bookkeepingDirectionIncome => '收入';

  @override
  String get bookkeepingCatFood => '餐饮';

  @override
  String get bookkeepingCatTransport => '交通';

  @override
  String get bookkeepingCatShopping => '购物';

  @override
  String get bookkeepingCatHousing => '居住';

  @override
  String get bookkeepingCatEntertainment => '娱乐';

  @override
  String get bookkeepingCatMedical => '医疗';

  @override
  String get bookkeepingCatEducation => '教育';

  @override
  String get bookkeepingCatSalary => '工资';

  @override
  String get bookkeepingCatRedPacket => '红包';

  @override
  String get bookkeepingCatRefund => '退款';

  @override
  String get bookkeepingCatOther => '其他';

  @override
  String get bookkeepingCardPending => '待入账';

  @override
  String get bookkeepingCardCommitted => '已入账';

  @override
  String get bookkeepingCardFailed => '入账失败';

  @override
  String get bookkeepingCardMissing => '还缺：';

  @override
  String get bookkeepingCardMerchant => '商家';

  @override
  String get bookkeepingCardCategory => '分类';

  @override
  String get bookkeepingCardNote => '备注';

  @override
  String get bookkeepingCardEntryId => '账目 id';

  @override
  String get memoryRetentionTitle => '记忆保留';

  @override
  String get memoryRetentionDesc =>
      '多久自动忘记你告诉过它的事。超过保留期的记忆会立刻不再被想起，并在下一次清扫时从存储里删掉。';

  @override
  String get memoryRetentionEnabled => '已启用';

  @override
  String get memoryRetentionDisabled => '未启用';

  @override
  String get memoryRetentionEmptyMeansNever => '留空＝永不自动忘记';

  @override
  String get memoryRetentionPlaceholder => '天数，例如 30';

  @override
  String get memoryRetentionSave => '保存';

  @override
  String get memoryRetentionSaved => '已保存。';

  @override
  String get memoryRetentionUnreadable => '读不到这一格配置';

  @override
  String get memoryRetentionInvalid => '请填一个正整数（天）';

  @override
  String get memoryRetentionTooLarge => '最多 3650 天（十年）';

  @override
  String get memoryRetentionTakesEffect =>
      '保存后：过期的记忆立刻不再被想起；存储里的行在下一次清扫时删除（默认一小时一轮）。';

  @override
  String get memoryResetTitle => '分格清理这台大脑的记忆';

  @override
  String get memoryResetDesc =>
      '按格清理：记忆与图谱、人脸库、声纹库、文件（资料库）。每一格都要打字确认；也有一个「全部清理」。';

  @override
  String get memoryResetKeeps =>
      '任何一格都不会动：聊天记录、账本、身份与人格、本体模板包。文件那一格只清索引，你设备上的原文件不动。';

  @override
  String get memoryRowMemoriesTitle => '记忆与图谱';

  @override
  String get memoryRowMemoriesDesc =>
      '热记忆、冷记忆、闪念、图谱事实与图谱节点——清完回到刚装好（内置骨架会自己回来）。';

  @override
  String get memoryWipeFacesTitle => '清理人脸库';

  @override
  String get memoryWipeFacesDesc => '把登记过的人脸与人的关联全部删掉——清掉之后这些脸再也认不出来。';

  @override
  String get memoryWipeVoiceprintsTitle => '清理声纹库';

  @override
  String get memoryWipeVoiceprintsDesc => '把登记过的声纹全部删掉——清掉之后这些声音再也认不出来。';

  @override
  String get memoryWipeDocumentsTitle => '清理文件（资料库）';

  @override
  String get memoryWipeDocumentsDesc => '把资料库的索引全部删掉（正文与向量）。你设备上的原文件不动。';

  @override
  String get memoryWipeAllTitle => '全部清理';

  @override
  String get memoryWipeAllDesc => '按顺序清四格：人脸 → 声纹 → 文件 → 记忆与图谱。';

  @override
  String get memoryWipeAction => '清理';

  @override
  String get memoryWipeConfirmAction => '确定删除';

  @override
  String memoryWipeResult(int count) {
    return '已删除 $count 项。';
  }

  @override
  String get memoryResetPhrase => '完全重置';

  @override
  String memoryResetConfirmLabel(String phrase) {
    return '请输入「$phrase」以确认';
  }

  @override
  String get memoryResetAction => '完全重置所有记忆';

  @override
  String get memoryResetWorking => '正在清空…';

  @override
  String get memoryResetMismatch => '口令逐字不符，照着填。';

  @override
  String memoryResetResult(int memories, int triples, int nodes) {
    return '已删除 $memories 条记忆、$triples 条图谱事实、$nodes 个图谱节点。';
  }

  @override
  String memoryResetPartial(int memories, int triples, int nodes, int failed) {
    return '已删除 $memories 条记忆、$triples 条图谱事实、$nodes 个图谱节点；仍有 $failed 条没删掉（可以再试一次）。';
  }

  @override
  String get memoryResetCapped => '列举到了上限，可能还有没列出来的记忆。';

  @override
  String get memoryResetEmpty => '这台大脑里本来就没有记忆。';

  @override
  String memoryResetFailed(String reason) {
    return '清不掉：$reason';
  }

  @override
  String get debugLanTitle => '调试口（局域网 · 免鉴权）';

  @override
  String get debugLanWarning => '开启后，同一局域网内的任何人都能读写这台大脑的记忆与配置。用完请关。';

  @override
  String get debugLanSwitch => '把大脑接口敞给局域网';

  @override
  String get debugLanStatusUnknown => '调试口状态：读取中…';

  @override
  String get debugLanStatusOff => '调试口状态：未开启';

  @override
  String debugLanStatusListening(int port) {
    return '调试口状态：正在监听 $port（免鉴权）';
  }

  @override
  String get debugLanStatusFailed => '调试口状态：启动失败（原因见设备日志）';

  @override
  String get debugLanStatusUnsupported => '调试口状态：当前安装的包不支持（要装新包才生效）';

  @override
  String get debugLanShowAddresses => '查看本机地址';

  @override
  String get debugLanRestart => '重启大脑';

  @override
  String get debugLanRestartHint => '开关改动在重启大脑后生效。';

  @override
  String get debugLanThisDevice => '本机 IP';

  @override
  String get voiceprintTitle => '声纹识别';

  @override
  String get voiceprintDesc =>
      '登记你自己的声纹，这一台大脑就能认出「这段声音是谁」。声纹向量只存海马体、只在本机判定，不会回传。';

  @override
  String get voiceprintEnroll => '登记声纹';

  @override
  String get voiceprintEnrollStop => '停止并登记';

  @override
  String get voiceprintIdentify => '识别一下';

  @override
  String get voiceprintIdentifyStop => '停止并识别';

  @override
  String get voiceprintRecording => '录音中…（再点一次结束）';

  @override
  String get voiceprintWorking => '处理中…';

  @override
  String get voiceprintNeedIdentity => '先在「身份」里建立账号身份，再来登记声纹';

  @override
  String voiceprintEnrollOk(String count, String dim) {
    return '登记成功 · 这个人共 $count 条声纹（$dim 维）';
  }

  @override
  String voiceprintIsYou(String sim) {
    return '是你（相似度 $sim，确认命中）';
  }

  @override
  String voiceprintOther(String person, String sim) {
    return '认出的是别人：$person（相似度 $sim，确认命中）';
  }

  @override
  String voiceprintCandidate(String person, String sim) {
    return '灰区候选：$person（相似度 $sim，不够格，要人确认）';
  }

  @override
  String get voiceprintNoMatch => '没匹配上 —— 这个声音可能还没登记过';

  @override
  String voiceprintFailed(String reason) {
    return '失败：$reason';
  }

  @override
  String get legacyImportTitle => '旧版数据迁移';

  @override
  String get legacyImportDesc => '把旧包 com.ibloc.debug 的通话记录、录音与声纹搬进本包。';

  @override
  String get legacyImportNoBundle => '没有检测到迁移包';

  @override
  String legacyImportDetected(int records, int recordings, int voiceprints) {
    return '检测到迁移包：$records 条通话记录 · $recordings 段录音 · $voiceprints 条声纹';
  }

  @override
  String legacyImportBundleHint(String package, String version) {
    return '来源：$package（$version）';
  }

  @override
  String get legacyImportAction => '导入到本机';

  @override
  String get legacyImportActionDesc => '把迁移包复制进本包的私有目录；旧包只读，绝不改动。';

  @override
  String get legacyImportRunning => '正在导入…';

  @override
  String legacyImportDone(
    int records,
    int recordings,
    int voiceprints,
    String path,
  ) {
    return '已导入 $records 条记录 · $recordings 段录音 · $voiceprints 条声纹\n报告：$path';
  }

  @override
  String get legacyImportClose => '知道了';

  @override
  String get legacyImportUnreadable => '读不到旧包数据';

  @override
  String get legacyImportRetry => '重试';

  @override
  String legacyImportFailed(String reason) {
    return '导入失败：$reason';
  }

  @override
  String legacyImportArchived(int records, int recordings) {
    return '已归档：$records 条记录 · $recordings 段录音';
  }

  @override
  String legacyImportArchivePath(String path) {
    return '归档位置：$path';
  }

  @override
  String get legacyArchiveTitle => '旧版数据';

  @override
  String get legacyArchiveEmpty => '还没有导入过旧版数据';

  @override
  String legacyArchiveRecordLine(
    String time,
    String direction,
    String transcript,
    int recordings,
  ) {
    return '$time · $direction · $transcript · $recordings 段录音';
  }

  @override
  String get legacyArchiveNoTranscript => '（无转写）';

  @override
  String legacyArchiveFieldNumber(String number) {
    return '号码：$number';
  }

  @override
  String legacyArchiveFieldTime(String time) {
    return '时间：$time';
  }

  @override
  String legacyArchiveFieldDirection(String direction) {
    return '方向：$direction';
  }

  @override
  String legacyArchiveFieldStatus(String status) {
    return '状态：$status';
  }

  @override
  String legacyArchiveFieldRecordings(int count) {
    return '录音：$count 段';
  }

  @override
  String legacyArchiveFieldVerdict(String category, int score, String reason) {
    return '判定：$category（风险 $score）· $reason';
  }

  @override
  String get legacyArchiveVerdictPlaceholder => '这条判定在旧包里是占位（“正在分析...”），不是真判定。';

  @override
  String get legacyArchiveFieldTranscript => '转写';

  @override
  String legacyImportArchiveDamaged(String reason) {
    return '归档不完整：$reason';
  }

  @override
  String get lanSharedTitle => '局域网大脑共享';

  @override
  String get lanSharedDesc => '把你的大脑共享给同一网络里的白名单设备。';

  @override
  String get lanSharedEnable => '允许局域网共享';

  @override
  String get lanSharedEnableHint => '默认关闭。打开后，只有白名单里的设备能用你的大脑。';

  @override
  String get lanSharedCurrent => '当前网络';

  @override
  String lanSharedCurrentWifi(String ssid) {
    return 'Wi-Fi：$ssid';
  }

  @override
  String lanSharedCurrentCidr(String cidr) {
    return '网段：$cidr';
  }

  @override
  String lanSharedCurrentKind(String kind) {
    return '网络类型：$kind';
  }

  @override
  String get lanSharedIdentityUnknown => '读不到当前网络（系统还没报上来）';

  @override
  String get lanSharedDegraded => '降级说明';

  @override
  String get lanSharedNoSsid => '读不到 Wi-Fi 名称 ⇒ 只能按网段判定';

  @override
  String get lanSharedNoCidr => '读不到当前网段 ⇒ 共享已暂停';

  @override
  String get lanSharedCellular => '当前是蜂窝网络 ⇒ 局域网共享不适用';

  @override
  String get lanSharedPeers => '附近的大脑设备';

  @override
  String get lanSharedNoPeers => '还没发现到附近的大脑设备。';

  @override
  String get lanSharedAdd => '加入白名单';

  @override
  String get lanSharedEntries => '白名单设备';

  @override
  String get lanSharedEmpty => '还没有白名单设备。';

  @override
  String get lanSharedRemove => '移除';

  @override
  String lanSharedEntryDims(String dims) {
    return '要求：$dims';
  }

  @override
  String get lanPairTitle => '局域网配对';

  @override
  String get lanPairTitleHint => '发起配对、输入配对码、确认或拒绝、查看状态、吊销。';

  @override
  String get lanPairProviderTitle => '我提供（对端来连我）';

  @override
  String get lanPairConsumerTitle => '我消费（我去连对端）';

  @override
  String get lanPairAddress => '本机地址';

  @override
  String get lanPairBegin => '生成配对码';

  @override
  String get lanPairCodeHint => '把这枚码当面给对端（带外走，不进网络）';

  @override
  String get lanPairCode => '配对码';

  @override
  String get lanPairClaims => '待确认的连接';

  @override
  String get lanPairNoPending => '还没有待确认的连接';

  @override
  String get lanPairCapabilities => '给什么能力';

  @override
  String get lanPairTierInference => '模型推理';

  @override
  String get lanPairTierFiles => '模型文件分发';

  @override
  String get lanPairTierMemory => '记忆区';

  @override
  String get lanPairTierAgents => '逐个 agent';

  @override
  String get lanPairTierPending => '这一刀还没通（第 3 刀）';

  @override
  String get lanPairMemoryReadOnly => '记忆区 v1 只给读';

  @override
  String get lanPairApprove => '允许';

  @override
  String get lanPairDeny => '拒绝';

  @override
  String get lanPairGrants => '已建立的配对';

  @override
  String get lanPairEmptyGrants => '还没有建立的配对';

  @override
  String get lanPairHost => '对端地址';

  @override
  String get lanPairPort => '端口';

  @override
  String get lanPairChoosePeer => '选一个对端';

  @override
  String get lanPairEnterCode => '输入配对码';

  @override
  String get lanPairClaim => '发起连接';

  @override
  String get lanPairTickets => '已连接的对端';

  @override
  String get lanPairNoTickets => '还没有连上的对端';

  @override
  String get lanPairAudit => '审计记录';

  @override
  String get lanPairNoAudit => '还没有审计记录';

  @override
  String lanPairClaimState(String state) {
    return '状态：$state';
  }

  @override
  String get lanPairReserved => '本刀还没通（留位）';

  @override
  String get lanPairIdentityUnavailable => '当前网络身份不可用';

  @override
  String get lanPairIdentityUnavailableHint =>
      '读不到 Wi-Fi 名称（Android 12 及以下需要位置权限）⇒ 白名单里含 Wi-Fi 名称的对端连不上；可把条目改成只按网段判定。';

  @override
  String get layoutBrandName => 'Shadow';

  @override
  String get layoutBrandSubtitle => '影';

  @override
  String get neuronFailureInsufficientDiskSpace => '磁盘空间不足';

  @override
  String get neuronFailureNetwork => '网络失败';

  @override
  String get neuronFailureVerification => '校验失败（sha256 对不上）';

  @override
  String get neuronFailureSourceUnavailable => '下载源不可用';

  @override
  String get neuronFailureOther => '其他失败';

  @override
  String get neuronRemovalDeleted => '已删除';

  @override
  String get neuronRemovalNotInstalled => '本来就没装（幂等成功）';

  @override
  String get neuronRemovalPartial => '只删了一部分';

  @override
  String get neuronDownloadPickSource => '选择下载源';

  @override
  String get neuronDownloadSourceAuto => '自动（按优先级回退）';

  @override
  String get neuronDownloadSourceUnreachable => '这一源此刻取不到';

  @override
  String get neuronUnavailableTitle => '此刻下不了 / 用不了的模型（neuron 给了原因）';

  @override
  String get neuronUnavailableUnsupported => 'neuron 明确不支持';

  @override
  String get neuronUnavailableRuntimeOnly => '支持，但没有一键下载的办法';

  @override
  String get neuronUnavailableUnknown => 'neuron 没给原因';

  @override
  String get neuronCategoryLocalReady => '本地已就绪';

  @override
  String get neuronCategoryLocalDownloadable => '本地可下载';

  @override
  String get neuronCategoryRuntimeOnly => '支持，但没有一键下载的办法';

  @override
  String get neuronCategoryCloudOnly => '仅云端 API（没有开放权重）';

  @override
  String get neuronCategoryHardwareInsufficient => '硬件不够（这台机器放不下）';

  @override
  String get neuronCategoryArchitectureUnsupported => '架构不支持';

  @override
  String get neuronTypeFaceUnavailable =>
      '模型类型面读不到 —— 下面的分组暂时退回旧的引擎分组口径（下载与删除照常用）。';

  @override
  String get neuronTypeUnknownGroup => 'neuron 没给类型';

  @override
  String get proactiveTitle => '主动消息';

  @override
  String proactiveNotificationText(String label, String body) {
    return '$label：$body';
  }

  @override
  String get chatTimelineTitle => '聊天记录';

  @override
  String get chatTimelineEmptyTitle => '还没有聊天记录';

  @override
  String get chatTimelineEmptyHint => '说第一句就行，历史会一直留在这儿';

  @override
  String get chatTimelineNoHistory => '没有更早的了';

  @override
  String chatTimelineLoadFailed(String error) {
    return '历史没取到：$error';
  }

  @override
  String get chatTimelineRetry => '重试';

  @override
  String get chatTimelineJumpToLatest => '跳到最新';

  @override
  String get chatTimelineLoadingOlder => '正在取更早的…';

  @override
  String get chatTimelineRecallUnavailable => '这一格还答不了：历史检索还没接上';

  @override
  String get chatTimelineRecallUnavailableHint => '先往上翻，或等接口就绪';

  @override
  String get chatTimelineRecallHitsTitle => '引用了这些';

  @override
  String get chatTimelineCitedByRecall => '被检索引用';

  @override
  String get chatTimelineSelectionMode => '多选';

  @override
  String chatTimelineSelectionCount(int count) {
    return '已选 $count 条';
  }

  @override
  String get chatTimelineCopySelectionJson => '复制为聊天记录 JSON';

  @override
  String get chatTimelineExitSelection => '退出多选';

  @override
  String get chatTimelineAskHint => '想找过去的事？直接在下面问，比如「我们昨天聊了什么」';

  @override
  String get chatTimelineRecallNoMatch => '没找到相关的内容';

  @override
  String get chatTimelineRecallDegraded => '部分检索源没接上，结果可能不全';

  @override
  String get chatTimelineNotLoadedYet => '这条还没加载到，先往上翻';

  @override
  String get chatTimelineRecallNoHistory => '还没有聊天记录';

  @override
  String get chatTimelineRecallPending => '正在检索历史…';
}
