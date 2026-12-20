import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:logging/logging.dart';

import '../app_config_service.dart';
// ⚠️ 记忆面（`PrefrontalClient`）—— 接管时要把门闩递给它（`/hippocampus/*`
// 是 `auto` 门 ⇒ 不带钥匙 ⇒ 401 ⇒ ⇒ 记忆页「读不到」）。
import '../prefrontal_client.dart';
import '../background/background_run_provider.dart';
import '../../l10n/current_l10n.dart';
import '../../providers/brain_model_source_provider.dart';
import '../../providers/encephalon_provider.dart';
import '../../asr_engine.dart';
import '../../tts_engine.dart';
import 'encephalon_mobile_service.dart';

/// **模型路由（远端引擎）**那一格的事实。
///
/// ⚠️ **为什么要独立成一族**（2026-12-06「大脑就绪」分级那一刀）——
/// 「大脑起来了」与「你要用的云端模型注册上了」是**两件事**：
/// · 脑面起来 ⇒ ⇒ 只是**能应答**了；
/// · 远端引擎注册进 neuron 的派发表 ⇒ ⇒ **第一条消息才打得出去**
///   （真机 2026-11-04 实证：不注册 ⇒ 报 `no engine registered for model 'xxx'`）。
/// ⇒ ⇒ 把它们混在一格里 ⇒ ⇒ 界面只能说「大脑就绪」⇒ ⇒ 而用户发第一条
/// 消息时才发现「其实没好」⇒ ⇒ 失败长得像成功。
enum BrainRoutingPhase {
  /// **还没发过**（还没起／还没走到那一步）⇒ ⇒ 预期内，**不许出声**。
  unknown,

  /// **已注册**（远端引擎进了 neuron 的派发表）。
  applied,

  /// **没注册上** ⇒ ⇒ **必须说真话**（[BrainRoutingStatus.error] 是原话）。
  failed,
}

/// 模型路由那一格的事实（[BrainRoutingPhase] ＋ 失败时的原话）。
///
/// ⚠️ **原话不许换成人话**（台账纪律「失败要说真话」）—— 界面照实显示它。
class BrainRoutingStatus {
  final BrainRoutingPhase phase;

  /// 失败的原因（**原话**）—— 只有 [BrainRoutingPhase.failed] 时非空。
  final String? error;

  const BrainRoutingStatus({this.phase = BrainRoutingPhase.unknown, this.error});

  /// 便捷构造：还没发过。
  static const BrainRoutingStatus unknown = BrainRoutingStatus();

  @override
  String toString() =>
      'BrainRoutingStatus(${phase.name}${error == null ? '' : ': $error'})';
}

/// **大脑的远端引擎有没有注册上** —— 前端要不要说真话。
/// **大脑的远端引擎有没有注册上** —— 前端要不要说真话。
///
/// ⚠️ **三态不许塌成两态**（2026-12-06「大脑就绪」分级那一刀）：
/// · [BrainRoutingPhase.unknown]（还没发过）⇒ ⇒ **不出声**（预期内）；
/// · [BrainRoutingPhase.applied]（已注册）⇒ ⇒ **不出声**；
/// · [BrainRoutingPhase.failed]（没注册上）⇒ ⇒ **必须出声**（原因带原话）。
///
/// ⇒ ⇒ 塌成两态的后果：要么失败时也闭嘴（用户撞一次「no engine
/// registered」才知道），要么还没注册就满屏警告（噪音）。
bool shouldReportRoutingFailure(EncephalonMobileState s) =>
    s.routing.phase == BrainRoutingPhase.failed;

/// Encephalon 移动端状态
class EncephalonMobileState {
  final EncephalonMobileStatus status;
  final int? port;

  /// 大脑 HTTP 面（shadow API / A2A / agent 管理）的端口。
  ///
  /// null = 大脑没在跑；0 = 大脑在跑但脑面没起来。
  final int? agentPort;
  final String? errorMessage;

  /// **用户主动停过大脑**（持久偏好，见 `AppConfigService().brainStoppedByUser`）。
  ///
  /// ⚠️ **为什么它必须在状态里**（2026-11-23）—— 「大脑就绪门」要分清
  /// 两种**看起来一样**的 `stopped`：
  /// · **还没开始启动**（App 刚起来，`_init()` 还没跑完）⇒ ⇒ 该**转圈**
  ///   （用户看到「正在启动」）；
  /// · **用户喊停过** ⇒ ⇒ 该说「**大脑已停止**」并给一个「启动大脑」按钮
  ///   ⇒ ⇒ **不许**一直转圈（转圈＝假装还在启动 ⇒ ⇒ 骗人）。
  ///
  /// 没有这一格 ⇒ ⇒ 门分不清 ⇒ ⇒ 两种都画成转圈 ⇒ ⇒ 用户喊停之后
  /// 整个 App 卡在「启动中」⇒ ⇒ **界面在骗人**。
  final bool stoppedByUser;

  /// 调试口（局域网 ＋ **免鉴权**）**真的**在监听的端口。
  ///
  /// `> 0` 真在监听；`0` 没开；`< 0` 起失败（原因在设备日志里）；
  /// [debugLanUnsupported] = 这个包没有调试口入口。**null = 还没问过。**
  ///
  /// ⚠️ 界面只能照实显示它 —— 不许拿配置里的开关冒充「已经开了」。
  final int? debugLanPort;

  /// **脑面已可应答**（client 已经指过去 ⇒ 那一面能答话了）。
  ///
  /// ⚠️ **为什么它要与 [status] 分开**（2026-12-06）——
  /// [status == running] 只说明「native 那次 boot 返回了」⇒ ⇒ 那一刻
  /// client 还没指过去、远端引擎也还没注册 ⇒ ⇒ 「大脑就绪」这个词在
  /// 界面上是**乐观**的 ⇒ ⇒ 这一格才是「面真的能应答了」那件事的事实。
  final bool agentSurfaceReady;

  /// **模型路由（远端引擎）注册结果** —— 见 [BrainRoutingStatus]。
  ///
  /// ⚠️ **整族替换**（不是逐字段 copyWith）⇒ ⇒ 失败原因不会被别的
  /// copyWith 调用悄悄抹掉 ⇒ ⇒ 界面看到的原因永远是真的那一条。
  final BrainRoutingStatus routing;

  const EncephalonMobileState({
    this.status = EncephalonMobileStatus.stopped,
    this.port,
    this.agentPort,
    this.errorMessage,
    this.stoppedByUser = false,
    this.debugLanPort,
    this.agentSurfaceReady = false,
    this.routing = BrainRoutingStatus.unknown,
  });

  EncephalonMobileState copyWith({
    EncephalonMobileStatus? status,
    int? port,
    int? agentPort,
    String? errorMessage,
    bool? stoppedByUser,
    int? debugLanPort,
    bool? agentSurfaceReady,
    BrainRoutingStatus? routing,
  }) {
    return EncephalonMobileState(
      status: status ?? this.status,
      port: port ?? this.port,
      agentPort: agentPort ?? this.agentPort,
      errorMessage: errorMessage,
      stoppedByUser: stoppedByUser ?? this.stoppedByUser,
      debugLanPort: debugLanPort ?? this.debugLanPort,
      agentSurfaceReady: agentSurfaceReady ?? this.agentSurfaceReady,
      routing: routing ?? this.routing,
    );
  }
}

/// Encephalon 移动端状态机
enum EncephalonMobileStatus { stopped, starting, running, stopping, error }

/// Encephalon 移动端 Notifier
class EncephalonMobileNotifier extends StateNotifier<EncephalonMobileState> {
  static final _log = Logger('EncephalonMobileNotifier');

  /// 启动尝试次数：首次 + 2 次重试。
  ///
  /// App 刚起来时端口、SQLite、native 库都可能在「还在就绪途中」，
  /// 一次失败不该让用户手动再点一次。
  static const int _maxStartAttempts = 3;

  /// 重试间隔（第一次重试等这么久，第二次翻倍）。
  static const Duration _retryDelay = Duration(seconds: 2);

  /// 等**脑面可应答**的上限（就绪门的兜底，不是启动链的节流阀）。
  ///
  /// ⚠️ **它现在只兜「用户发的请求」**（2026-12-05）—— 启动链本身**不再**
  /// 经过这道门（启动前那次目录读已挪走，理由见 [_startWithRetry]）⇒ ⇒
  /// 冷启的 30 秒空白没了（真机：30.02s → 亚秒级）⇒ ⇒ 这个上限退回它
  /// 本来的身份：**大脑实在起不来时，不许把用户永远吊在「发送中」**。
  ///
  /// ⚠️ **为什么留 30s 而不是 15s**（2026-11-20 的取证仍在案）：真机冷启动
  /// 实测 **15.4 秒**（本文件 2026-11-01 的取证）＞ 旧上限 15 秒 ⇒ ⇒
  /// 启动窗口里发的**第一条消息必然超时** ⇒ 请求落到没人监听的端口
  /// ⇒ 连接被拒 ⇒ 用户看到报警。30s = 一次完整冷启动 ＋ 退避 ＋ 余量；
  /// 配合对话页的「大脑启动中」横幅，这一段等待**看得见**。
  static const Duration _readyTimeout = Duration(seconds: 30);

  final EncephalonMobileService _service;
  final Ref<EncephalonMobileState> _ref;

  /// 正在跑的启动流程 —— 用来避免并发 boot 两次。
  Future<bool>? _startInFlight;

  /// 用户**主动**停过大脑。
  ///
  /// 有了这个标记，「等大脑就绪」的门才不会把用户刚停掉的大脑偷偷
  /// 拉回来 —— 那个语义是用户自己选的，要恢复得他自己点「启动大脑」。
  bool _stoppedByUser = false;

  /// 落盘「用户喊过停」的**队列**。
  ///
  /// 为什么是队列：连着「停 ⇒ 启」两次写入 ⇒ ⇒ 谁后落盘谁赢 ⇒ ⇒ 顺序反了
  /// ⇒ 标记就停在错的一边 ⇒ ⇒ 用一条队列保证顺序。
  Future<void> _persistQueue = Future<void>.value();

  /// 用户为**外部**大脑配的 admin token。
  ///
  /// 嵌入式大脑有**自己**那把（两个域：嵌入式那把只对嵌入式大脑有效）⇒
  /// 指回外部大脑时要把这把放回去，否则用户在设置页配的 token 会丢。
  String? _userAdminToken;

  /// 脑面就绪轮询在跑的标记 —— 防止 refreshStatus 连发把轮询叠罗汉。
  bool _agentSurfaceWaitInFlight = false;

  /// **「脑面可应答」这一个信号**（2026-12-05 真机 30 秒空白那一刀）。
  ///
  /// ⚠️ **为什么它必须与「启动流程跑完」分开**：启动链里**有一次要过
  /// 就绪门的读**（大脑的供应商目录）⇒ ⇒ 若就绪门等的是「启动流程跑完」
  /// ⇒ ⇒ 那次读就在等**自己**⇒ ⇒ 死锁 ⇒ ⇒ 真机实测：进程起到路由下发
  /// 整整 **30.02 秒**的空白（其中真启动只占 **0.25 秒**）⇒ ⇒ 死等
  /// 30 秒后那次读才超时失败 ⇒ ⇒ 目录读回来是空的 ⇒ ⇒ 首帧那份路由载荷
  /// 只有 54 字节（＝`{"providers":[],"default_model":null,"lobe_models":{}}`
  /// 逐字对上）⇒ ⇒ 拿空候选去注册 = 注册了个寂寞。
  ///
  /// ⇒ ⇒ 门等的是**这一格**：脑面起来了、client 已经指过去了
  /// （[_pointClientsAtAgentSurface] 是它唯一的落点）⇒ ⇒ 启动流程本身
  /// 永远不被门等 ⇒ ⇒ 自等待不可能再发生。
  Completer<void> _agentSurfaceReady = Completer<void>();

  /// 脑面可应答了 —— 唤醒所有等着这道门的请求，**并把那一格记进 state**。
  ///
  /// ⚠️ **为什么两处要同源**（2026-12-06）：请求路径等的是这一格、
  /// 前端看的也是这一格 ⇒ ⇒ 若只 complete 不落 state ⇒ ⇒ 界面与
  /// 请求路径会各说各话 ⇒ ⇒ 「面能应答了」这件事有两个事实源。
  void _markAgentSurfaceReady() {
    if (!_agentSurfaceReady.isCompleted) {
      _agentSurfaceReady.complete();
    }
    if (!mounted) return;
    if (!state.agentSurfaceReady) {
      state = state.copyWith(agentSurfaceReady: true);
    }
  }

  /// 脑面没了（停了 / 复原到外部大脑 / 被系统杀掉）—— 下一轮启动要重新发信号。
  ///
  /// ⚠️⚠️ **「面没了」与「引擎没了」是同一件事的两个格**（2026-12-06 补）——
  /// 只复位 [EncephalonMobileState.agentSurfaceReady] 而把
  /// [EncephalonMobileState.routing] 留在 `applied`，界面就会在**没有大脑**
  /// 的时候继续说「引擎已注册」⇒ ⇒ 用户发第一条消息才撞墙
  /// ⇒ ⇒ **失败长得像成功**（这正是本条台账要消灭的那一格）。
  /// 面都不在了，引擎当然也不在 ⇒ ⇒ 两格一起归零，且归到 `unknown`
  /// （**不是** `failed`：「脑停了」不是「注册失败」，预期内的事不出声）。
  void _resetAgentSurfaceReady() {
    if (_agentSurfaceReady.isCompleted) {
      _agentSurfaceReady = Completer<void>();
    }
    if (!mounted) return;
    if (state.agentSurfaceReady ||
        state.routing.phase != BrainRoutingPhase.unknown) {
      state = state.copyWith(
        agentSurfaceReady: false,
        routing: BrainRoutingStatus.unknown,
      );
    }
  }

  /// 把「路由注册结果」记进 state —— **前端要看得见**（失败要说真话）。
  ///
  /// ⚠️ **只有「运行时那发」才配得上 [BrainRoutingPhase.applied]** ——
  /// 槽位只是「下次启动用」⇒ ⇒ 大脑没在跑时写成功槽位，**现在仍然没有
  /// 引擎**⇒ ⇒ 拿它冒充「已注册」就是撒谎（失败长得像成功）。
  void _setRouting({required BrainRoutingPhase phase, String? error}) {
    if (!mounted) return;
    state = state.copyWith(
      routing: BrainRoutingStatus(phase: phase, error: error),
    );
    // ⚠️ **真机读数要看得见**（2026-12-06）—— 那一格只有界面看得见是不够的：
    //    装机后要能在 logcat 里直接读到「引擎注册上了／没注册上」。
    //    ⇒ ⇒ Dart 侧的 package:logging 走的是**面板**（不进 logcat）
    //    ⇒ ⇒ 这里额外 print 一行到 stdout（Android 上 stdout 进 logcat）。
    // ignore: avoid_print
    print('[encephalon] 模型路由: ${phase.name}'
        '${error == null ? '' : ' — $error'}');
    if (phase == BrainRoutingPhase.failed) {
      _log.warning('大脑模型路由没注册上: ${error ?? '(没有原因)'}');
    }
  }

  /// 设置 admin token —— 设置页给**外部**大脑配的那把。
  ///
  /// 记下来是为了「指回外部大脑」时能放回去。
  void setAdminToken(String? token) {
    _userAdminToken = (token == null || token.isEmpty) ? null : token;
    _ref.read(encephalonClientProvider).setAdminToken(_userAdminToken);
  }

  EncephalonMobileNotifier(this._service, this._ref)
    : super(const EncephalonMobileState()) {
    // 把 Rust TTS 的端口钩子挂上 —— 闭包每次调用**现读** `_service.port`
    // ⇒ 启动 / 重启换端口后自动跟，不需要每条启动路径都来同步一次。
    TtsEngine.runtimeNeuronPort = () => _service.port;
    // ⚠️ **脑面**（`voice/synthesize` ＝ 能力页那张默认模型说了算的那条腿）
    // 的端口 —— **与 neuron 面不是同一个**（neuron 面是本地模型那套 `/v1/*`）。
    // ⇒ ⇒ 同样用闭包现读 ⇒ ⇒ 大脑重启换端口后自动跟。
    TtsEngine.runtimeAgentPort = () => _service.agentPort;
    // ⚠️ **嵌入式大脑自己的 admin token**（写门的凭据）—— 与配置里那把
    // **不是同一把**（配置里那把是用户填的外部大脑的）⇒ ⇒ 不挂这个钩子
    // ⇒ ⇒ 打写门就是 401（真机实测 2026-11-15 22:23）。
    TtsEngine.runtimeAdminToken = () => _service.adminToken;
    // ⚠️ **语音输入**（大脑 `voice/transcribe`）走**同一张脑面** ⇒ ⇒
    // 端口与 admin token 与 TTS 那条腿**同一把** ⇒ ⇒ 两个钩子都挂上
    // （不挂 ⇒ 端口 0 ⇒ 一条请求都不该发出去）。
    AsrEngine.runtimeAgentPort = () => _service.agentPort;
    AsrEngine.runtimeAdminToken = () => _service.adminToken;
    // ⚠️ **「用户喊过停」是持久偏好，不是会话状态** ⇒ 从配置里读。
    //
    // 为什么必须落盘：那个标记原先只是**内存里的实例字段** ⇒ 而 Activity
    // 被重建（新 Dart isolate）时它就**归零** ⇒ ⇒ 大脑会自己回来
    // （真机实测 2026-11-01 17:18：BACK 退到底弹掉 Activity ⇒
    // onDetachedFromEngine ⇒ 新 isolate ⇒ main() 重跑 ⇒ 15.4 秒后大脑自己起来）。
    // ⇒ 「用户喊停必须赢」⇒ 赢到底 ⇒ 跨 isolate 也要赢。
    _stoppedByUser = AppConfigService().brainStoppedByUser;
    // ⚠️ **同一个标记也要进状态里** —— 「大脑就绪门」要靠它分清
    // 「还没开始启动」（该转圈）与「用户喊停过」（该说已停止并给按钮）。
    state = state.copyWith(stoppedByUser: _stoppedByUser);
    // 把「等大脑就绪」的门挂到大脑 client 上。
    //
    // 嵌入式大脑启动要几秒，这期间大脑 client 还指着没人监听的默认端口
    // ⇒ 请求会 connection refused。挂上门之后，**启动期间发出的第一条
    // 消息会等大脑起来**，而不是直接失败。
    _ref.read(encephalonClientProvider).setReadinessGate(waitUntilReady);
    _init();
  }

  /// 等大脑就绪 —— 大脑 client 的就绪门。
  ///
  /// 语义：
  /// - 大脑在跑 ⇒ 立即返回；
  /// - 大脑没在跑 ⇒ **拉起来再等**（这就是「默认启动，不需要开关」）；
  /// - 用户主动停过 ⇒ 立即返回（不偷偷把用户刚停掉的大脑拉回来）。
  ///
  /// 带上限：起不来就让请求照常失败，别把用户永远吊在这儿。
  ///
  /// ⚠️⚠️ **不许 await 启动流程本身**（2026-12-05 真机 30 秒空白那一刀）
  /// —— 启动链里**有**一次要过这道门的读（大脑的供应商目录）⇒ ⇒
  /// `await ensureStarted()` 在那种情形下就是**等自己**⇒ ⇒ 死锁 ⇒ ⇒
  /// 真机实测空白 **30.02 秒**（其中真启动只要 **0.25 秒**）。
  /// ⇒ ⇒ 这里只保证「有人在启动」，然后等**脑面可应答**（那一格信号）。
  Future<void> waitUntilReady() async {
    if (_stoppedByUser) return;
    if (state.status == EncephalonMobileStatus.running) return;
    if (_agentSurfaceReady.isCompleted) return;
    // ⚠️ **不 await**（理由见上）—— 但「默认启动，不需要开关」这条约定
    // 得保住 ⇒ ⇒ 触发一下让它去跑；等的是**面**，不是**流程**。
    unawaited(_ensureStartedInBackground());
    try {
      await _agentSurfaceReady.future.timeout(_readyTimeout);
    } catch (_) {
      // 脑面没起来 —— 请求照常发出去，按它本来的语义失败。
    }
  }

  /// 在后台把大脑拉起来（**不 await**）—— 就绪门专用。
  ///
  /// ⚠️ **为什么不许 await**：见 [waitUntilReady] 的注释（自等待死锁）。
  Future<void> _ensureStartedInBackground() async {
    try {
      await ensureStarted();
    } catch (e) {
      _log.warning('后台拉起大脑失败: $e');
    }
  }

  /// 初始化：**默认把大脑拉起来**。
  ///
  /// 以前这个函数只查状态、查到没在跑就停在那儿 —— 于是用户必须去
  /// 「我 → 设置 → 嵌入式大脑」点一下「启动大脑」，否则移动端整条
  /// 「大脑 → 大脑 → 叶区」链路是断的（对话页会一直「初始化中…」，
  /// 大脑 client 也还**没有地址** —— 那时是写死的、没人监听的 `:60080`）。
  ///
  /// 现在：进程里已经在跑（App 被系统重建后进程还在）就接管它；
  /// 否则**自动启动**。用户不需要任何开关。
  Future<void> _init() async {
    // 检查运行时是否已经在跑（比如 App 被系统重建后进程还在）。
    try {
      final status = await _service.getStatus();
      if (!mounted) return;
      if (status['running'] == true) {
        state = state.copyWith(
          status: EncephalonMobileStatus.running,
          port: status['port'] as int?,
          agentPort: status['agentPort'] as int?,
        );
        _log.info('检测到嵌入式大脑已在运行, 端口: ${state.port}, 大脑面: ${state.agentPort}');
        _pointClientsAtAgentSurface(state.agentPort);
        // ⚠️ 接管的那颗大脑是**上一次**启动的 ⇒ 调试口开没开只有它知道。
        await _refreshDebugLanPort();
        // ⚠️⚠️ **接管 ≠ 配置继承** —— 那颗大脑是在**上一次**的路由下起来的
        // ⇒ ⇒ 它的 neuron 派发表里**没有**现在选的远端引擎
        // ⇒ ⇒ 只把路由写进「下次启动才读」的槽位**不够**
        // ⇒ ⇒ 接管后的第一条消息必报
        //     「neuron returned 404: no engine registered for model 'xxx'」
        // ⇒ ⇒ 真机 2026-11-04 实测（App 的 Dart 侧重启过、原生大脑一直在跑）。
        await _applyModelRouting();
        return;
      }
    } catch (e) {
      _log.fine('初始化检查失败: $e');
    }
    // 没在跑 —— **默认拉起来**。
    // ⚠️ 但「用户喊过停」优先：用户说过停 ⇒ 就**别自己拉起来** ⇒ 等他点「启动大脑」。
    if (_stoppedByUser) {
      _log.info('用户之前喊停过大脑 —— 不自动启动（等用户点「启动大脑」）');
      return;
    }
    await ensureStarted();
  }

  /// 拉起嵌入式大脑（幂等）。
  ///
  /// - 已经在跑 ⇒ 直接返回 true；
  /// - 已经在启动流程里 ⇒ 返回那个流程的结果，**不并发 boot 第二次**
  ///   （native 侧虽然也幂等，但没必要白跑一趟）。
  ///
  /// 这是「默认启动」的唯一入口：App 启动时调它，页面上的按钮走 start()
  /// （它会先解除「用户停过」这个标记）。
  ///
  /// ⚠️ **「用户主动停过 ⇒ 不许自动拉起」这条规则实现在 [_startWithRetry] 的
  /// 顶部**（**一处实现**）—— 以前它只挂在「就绪门」（waitUntilReady）上，
  /// 而自动启动这条路径不守 ⇒ ⇒ 两个入口两套语义 ⇒ ⇒ 用户刚停掉的大脑
  /// 会被偷偷拉回来 ⇒ ⇒ 而且没人会发现（界面只写「已停止」）。
  Future<bool> ensureStarted() {
    if (state.status == EncephalonMobileStatus.running) {
      return Future<bool>.value(true);
    }
    return _startInFlight ??= _startWithRetry().whenComplete(() {
      _startInFlight = null;
    });
  }

  /// 启动流程（带重试）。
  Future<bool> _startWithRetry() async {
    for (var attempt = 1; attempt <= _maxStartAttempts; attempt++) {
      if (!mounted) return false;
      // ⚠️ 用户在等的时候喊停 ⇒ 这一轮就别开始了。
      if (_stoppedByUser) {
        _log.info('用户主动停过大脑 —— 放弃启动');
        return false;
      }
      state = state.copyWith(
        status: EncephalonMobileStatus.starting,
        errorMessage: null,
      );

      try {
        // ⚠️⚠️ **这里不再下发模型路由**（2026-12-05 真机 30 秒空白那一刀）
        //    —— 启动**前**那次下发**注定失败**，而且失败得很贵：
        //
        //    ❶ **它读不到东西**：目录在大脑的供应商门面上（大脑是唯一数据
        //       源，2026-11-06 刀）⇒ ⇒ 大脑还没起来 ⇒ client 指着没人监听的
        //       默认端口 ⇒ ⇒ 读回来是空的 ⇒ ⇒ 真机取证：首帧那份载荷
        //       **54 字节**（＝`{"providers":[],"default_model":null,"lobe_models":{}}`
        //       逐字对上）⇒ ⇒ 拿空候选去注册 = 注册了个寂寞。
        //    ❷ **它把启动堵死了**：那次读要过就绪门 ⇒ ⇒ 门等的是「启动流程
        //       跑完」⇒ ⇒ 等自己 ⇒ ⇒ 死锁 ⇒ ⇒ 真机空白 **30.02 秒**
        //       （真启动只要 0.25 秒）。
        //
        //    ⇒ ⇒ 路由改成**起完再下发**（下面成功分支里那次）—— 那时脑面
        //    已经可应答 ⇒ ⇒ 目录读得到真候选 ⇒ ⇒ 运行时注册进 neuron 的
        //    派发表（`POST /api/encephalon/lobes/models` ⇒
        //    `register_remote_llm`）⇒ ⇒ 与开机回放**同一套规则**
        //    （`resolve_provider_api_key` 按 id 从大脑目录解析 key）。
        //    ⇒ ⇒ 顺带把「槽位」也写对了：那个槽位是**进程内**的
        //    （`OnceLock`，跨进程不持久）⇒ ⇒ 写在起完之后，下次
        //    `restartBrain()` 开机时照样读得到这份真路由。

        // ⚠️ 调试口（局域网 ＋ 免鉴权）必须在 start **之前**下发 —— 大脑在
        //    启动时读它；配置里没开 ⇒ 下发的就是「不要」。
        await _pushDebugLan();

        final success = await _service.start();
        if (!mounted) return false;
        // ⚠️⚠️ **启动途中用户喊停** —— native 那次 boot 可能**已经在跑**了
        // （冷启动要十几秒：抽 Flutter 资源 + 加载 150MB 的 so + boot 脑面）
        // ⇒ ⇒ 这时候「停」必须赢 ⇒ ⇒ 把刚起来的脑关掉
        // ⇒ ⇒ 否则界面说「已停止」而大脑其实在跑 ⇒ ⇒ 「失败长得像成功」。
        if (_stoppedByUser) {
          _log.info('启动途中用户叫停 —— 关掉刚启动的大脑');
          try {
            await _service.stop();
          } catch (e) {
            _log.warning('关掉刚启动的大脑失败: $e');
          }
          state = const EncephalonMobileState();
          _restoreExternalEndpoint();
          return false;
        }
        if (success) {
          final agentPort = _service.agentPort;
          state = state.copyWith(
            status: EncephalonMobileStatus.running,
            port: _service.port,
            agentPort: agentPort,
            errorMessage: null,
          );
          _log.info('嵌入式大脑启动成功, 端口: ${state.port}, 大脑面: ${state.agentPort}');
          _pointClientsAtAgentSurface(agentPort);
          // ⚠️ 调试口**真的**起来了吗 —— 读回真值，界面不许拿配置冒充。
          await _refreshDebugLanPort();
          // 后台常驻 —— 大脑起来了，前台服务跟着拉起（开关开着才拉）。
          // ⚠️ unawaited：保活是增强，失败不许把「启动成功」拖成红。
          unawaited(
            _ref.read(backgroundRunProvider.notifier).ensureRunningIfEnabled(),
          );
          // ⚠️⚠️ **起完必须再下发一次路由，且要拿「新目录」重算** ——
          // ❶ 那颗大脑可能是**早就在跑**的 ⇒ 「启动时读槽位」那条路没走
          // ⇒ 派发表里没有现在选的引擎（真机 2026-11-04 实证）；
          // ❷ 上面那份 payload 是 start **前**算的 —— 那时 client 还指着
          // 没人监听的地方 ⇒ 供应商目录读了个空（失败还被缓存进
          // brainProviderOptionsProvider）⇒ 拿它下发 = 注册了个寂寞。
          // 接管刚把 client 指到大脑并作废了缓存 ⇒ 走 _applyModelRouting
          // 重读目录（DeepSeek 就回来了）、重写槽位、打到大脑。
          await _applyModelRouting();
          return true;
        }
        state = state.copyWith(
          status: EncephalonMobileStatus.error,
          errorMessage: currentL10n().encephalonStartFailed,
        );
      } catch (e, stack) {
        _log.severe('启动嵌入式大脑失败', e, stack);
        if (!mounted) return false;
        state = state.copyWith(
          status: EncephalonMobileStatus.error,
          errorMessage: e.toString(),
        );
      }

      if (attempt < _maxStartAttempts) {
        _log.info('嵌入式大脑启动失败（第 $attempt 次）—— 稍后重试');
        await Future.delayed(_retryDelay * attempt);
      }
    }
    return false;
  }

  /// 启动嵌入式大脑（页面上「启动大脑」按钮走这条）。
  ///
  /// 按钮**只在没在跑的时候出现** —— 大脑默认就在跑，那个按钮是
  /// 失败/手动停掉之后的恢复入口，不是「用这个功能之前要先打开的开关」。
  ///
  /// 点它 = 用户明确要大脑跑起来 ⇒ 解除「用户主动停过」的标记，
  /// 之后大脑请求又可以自动等它就绪了。
  Future<bool> start() async {
    _stoppedByUser = false;
    // ⚠️ 状态里那一格也要跟着清 —— 否则门还停在「已停止」，
    // 用户点了「启动大脑」却还停在那一屏 ⇒ ⇒ **点了没反应**。
    state = state.copyWith(stoppedByUser: false);
    // ⚠️ **落盘不许挡用户的路**：用户点了「启动大脑」⇒ ⇒ 大脑必须**立刻**开始起
    //    ⇒ ⇒ 落盘是**记账**，不是前置条件 ⇒ ⇒ 慢盘/通道卡住都不能挡住他。
    //    ⇒ ⇒ 只排队、不 await（理由见 [_persistBrainStoppedByUser]）。
    _persistBrainStoppedByUser(false);
    return ensureStarted();
  }

  /// 把「大脑的模型路由」交给嵌入式大脑（**启动前**）。
  ///
  /// 路由有两层（见 `BrainModelRouting`）：
  /// - **全局默认** —— 各叶区都走本地，还是都走云端；
  /// - **per-lobe 覆盖** —— 某个叶区单独换一边（前额叶本地、实际执行
  ///   任务的区域云端、颞叶本地……）。
  ///
  /// 两层合起来就是「每个叶区用哪个模型」的有效路由，一次性下发。
  ///
  /// 远端引擎**可以在运行时注册**（neuron 的派发表能后加引擎），所以
  /// 这一份只是「下次启动时用的默认值」—— 改路由**不必重启大脑**
  /// （见 [applyModelRouting] 的第 2 步）。
  ///
  /// 没配云端供应商时**不报错**：大脑照样起来，只是叶区没有远端模型可用
  /// （会回 `NO_MODEL_CONFIGURED`），本地权重那条路仍然可用。
  Future<Map<String, dynamic>?> _applyModelRouting() async {
    // 等「用户选了哪个来源」读完 —— 没选过就是自动。
    try {
      await _ref.read(brainModelSourceProvider.notifier).ready;
    } catch (e) {
      _log.warning('模型来源设置读取失败: $e');
    }

    // ⚠️ **直读大脑的供应商目录**（2026-11-06「大脑是唯一数据源」刀 ——
    // App 本地不再镜像供应商）。启动链不许被目录拉取失败挡住：大脑照样
    // 起来，只是这一次没有远端模型可注册；失败要在日志里说真话。
    List<BrainModelOption> options;
    try {
      options = await _readAllChatOptions();
    } catch (e) {
      // ⚠️⚠️ **读不到目录 ⇒ 这一发整个不发**（不许拿空目录去下发）——
      //    「读不到」与「目录里真的没有」是两件事 ⇒ ⇒ 空目录那份负载会把
      //    用户配的路由**静默盖掉**（`default_model` 变 null、`lobe_models`
      //    变空 ⇒ 大脑那边 `set_global_default_model(None)` ⇒ 用户选的模型
      //    当场消失）⇒ ⇒ 失败长得像成功。
      //    ⇒ ⇒ 槽位与脑面都**保持原样**；大脑照常起来（本地那条路可用），
      //    等下一次读到真目录再补发（改模型 / 重启大脑都会补）。
      _log.warning('大脑供应商目录读取失败，本次不注册远端模型（路由保持原样）: $e');
      // ⚠️ **前端要看得见这次失败**（2026-12-06「大脑就绪」分级那一刀）——
      //    不许只在日志里说：用户发第一条消息会得到「no engine registered」
      //    ⇒ ⇒ 界面提前说真话，比让他撞一次强。
      _setRouting(
        phase: BrainRoutingPhase.failed,
        error: '大脑供应商目录读取失败，本次不注册远端模型: $e',
      );
      return null;
    }

    final routing = _ref.read(brainModelSourceProvider).routing;
    final payload = buildModelRoutingPayload(routing: routing, options: options);

    final ok = await _service.setModelRouting(payload);
    if (ok) {
      _log.info(
        '大脑模型路由已交付: 默认=${payload['default_model']}, '
        '供应商=${(payload['providers'] as List).length}, '
        '叶区覆盖=${(payload['lobe_models'] as Map).length}',
      );
    } else {
      _log.warning('大脑模型路由交付失败');
    }

    // ⚠️⚠️ **槽位只是「下次启动用」** —— 大脑**已经在跑**的时候没人读它
    // ⇒ ⇒ 必须再往脑面下发一次（远端引擎可以运行时注册进派发表）
    // ⇒ ⇒ 否则接管一颗已经在跑的大脑时，第一条消息必然报
    //     「no engine registered for model 'xxx'」（真机 2026-11-04 实证）。
    //
    // ⚠️ **闸门用「脑面在不在」（agentPort != null），不用
    //    `state.status == running`** —— 原生那颗大脑可能是**上一个
    //    Activity** 留下的（原生进程还活着、Dart 侧却是新 isolate）
    // ⇒ ⇒ 那时 Dart 侧的状态位还停在「没起来」⇒ ⇒ 用状态位判会把
    //    「该下发」的那一次判成「不用下发」（真机 2026-11-04 实测踩到）。
    if (state.agentPort != null) {
      final pushError = await _pushLobeModels(payload);
      // ⚠️ **分档默认模型**也要下发（它决定「语音用哪个模型」）。
      await _pushCapabilityDefaults();
      // ⚠️ **这一格只认「运行时那发」** ⇒ ⇒ 槽位写成功**不代表**现在有
      //    引擎（它只是「下次启动用」）⇒ ⇒ 不许拿槽位冒充已注册。
      _setRouting(
        phase: pushError == null
            ? BrainRoutingPhase.applied
            : BrainRoutingPhase.failed,
        error: pushError,
      );
    }
    return payload;
  }

  /// 改**全局默认**的模型来源。
  ///
  /// **不必重启大脑** —— 远端引擎可以在运行时注册进 neuron 的派发表，
  /// 叶区的 `default_model` 也能随时改 ⇒ 换来源即时生效。
  Future<bool> applyModelSource(BrainModelSource source) async {
    await _ref.read(brainModelSourceProvider.notifier).setSource(source);
    return applyModelRouting();
  }

  /// 改**某个叶区**的模型来源（覆盖全局默认）。
  ///
  /// 同样**不必重启大脑**。
  Future<bool> applyLobeOverride(String lobe, BrainModelSource source) async {
    await _ref
        .read(brainModelSourceProvider.notifier)
        .setLobeOverride(lobe, source);
    return applyModelRouting();
  }

  /// 改**某个叶区某一档**（asr / tts / image_gen）的模型 —— 覆盖全局分档默认。
  ///
  /// [model] 传 null / 空串 ⇒ 删掉这一格 ⇒ 该叶区该档回到跟随全局。
  ///
  /// ## 写路径：**先大脑、后本地**，且带**合并基线**
  ///
  /// 大脑的 `PUT /lobes/capability-defaults` 对 `defaults` 与 `lobe_defaults`
  /// 都是**整份替换**（`replace_capability_defaults` /
  /// `replace_lobe_capability_defaults`）⇒ ⇒ 只把本机那一份发过去 ⇒ ⇒
  /// **桌面矩阵卡设的覆盖会被抹掉**（两端各留一半的镜像事故）。
  ///
  /// 所以顺序钉死：
  /// 1. **读大脑当前值**（权威基线）—— 读不到就**不写**（拿不到基线就发
  ///    全量＝盲发，抹掉别人 ⇒ 失败长得像成功）；
  /// 2. **合并**（[mergeLobeDefaultsForPush]）：基线 = 本地 ∪ 大脑，
  ///    而**改的这一格以本地这次动作为准**；
  /// 3. **整份 PUT**（两张表一起发 —— 只发表化一份，另一份会被 `defaults`
  ///    的整份替换清空）；
  /// 4. **大脑收下才落本地**（存**合并后**的那一份 —— 本地副本是「开机
  ///    重放」的源，存窄了 ⇒ 重启一次就把对方的格子重放没了）；
  /// 5. 作废 `capabilityDefaultsProvider` 让界面从大脑重读。
  ///
  /// ⚠️ **与 [applyLobeOverride] 不是一条链**：那个走 `lobes/models` 路由面
  /// （只管对话档），这个走分档默认面（只管引擎档）。两面的读者不同，
  /// 硬塞进一份负载会被 serde 静默丢掉。
  ///
  /// ⚠️ **能力词的合法性由大脑判**（词表严格 4005、空值 4006、`llm` 4008
  /// 指路到路由面）—— 界面只渲染 `engine_resolved` ∩ 词表 ＝ asr / tts /
  /// image_gen 那几档，所以正常路径撞不到这些 400。
  Future<bool> applyLobeCapability(
    String lobe,
    String capability,
    String? model,
  ) async {
    final client = _ref.read(encephalonClientProvider);
    final notifier = _ref.read(brainModelSourceProvider.notifier);
    final routing = _ref.read(brainModelSourceProvider).routing;

    // 1) 读**大脑面**基线（读不到 ⇒ 不盲发）。
    //    ⚠️⚠️ **读大脑面，不是能力目录**（2026-11-20）—— 默认模型的唯一
    //    真源在大脑面（`/model/defaults`）⇒ ⇒ 能力目录那份**不带**默认值
    //    ⇒ ⇒ 从那儿读 ⇒ ⇒ 基线是空的 ⇒ ⇒ 下发时把别处的配置**抹掉**
    //    （失败长得像成功：界面看着「设好了」，其实发的是残缺载荷）。
    BrainModelDefaultsView view;
    try {
      view = BrainModelDefaultsView.fromJson(
        await client.getBrainModelDefaults(),
      );
    } catch (e) {
      _log.warning('分档默认基线读取失败，叶区覆盖未下发: $e');
      return false;
    }

    // 2) 合并（两张表都要 —— PUT 是整份替换）。
    //    ⚠️ **两张表的基线口径不一样**（2026-12-20 订正，见下）——
    //    · **能力档那张表**：脑面优先（[capabilityDefaultsBaseline]）——
    //      脑面非空 ⇒ 以脑面为准 ⇒ **副本里的残留格不推进脑面**；
    //      脑面全空 ⇒ 以副本为准 ⇒ 回灌源不丢配置。
    //    · **叶区那张表**：**仍是并集** —— 叶区表是**多写者按格写**的
    //      （桌面矩阵卡 ＋ 本机分档卡）⇒ ⇒ 那一面是**整份替换** ⇒ ⇒ 只发
    //      一份 ⇒ ⇒ **另一端设的格子会被抹掉** ⇒ ⇒ 必须并集
    //      （[mergeLobeDefaultsForPush] 内部已并）⇒ ⇒ **不许**在这里把
    //      本机的叶区格子整表换成脑面那份。
    //    ⚠️ **这条订正是被老测试当场逮到的**（2026-12-20）：
    //    encephalon_mobile_provider_test.dart 的「重放是「本地 ∪ 大脑」」
    //    那一条在 master 侧全绿、在本刀这侧红 ⇒ ⇒ 整表替换会**抹掉本机叶区
    //    格子**（桌面矩阵卡设的格子不许被本机一次重放抹掉 ⇒ 那条测试钉的
    //    就是这件事）⇒ ⇒ 叶区表回到并集。
    final nextDefaults = capabilityDefaultsBaseline(
      local: routing.capabilityDefaults,
      remote: view.defaults,
    );
    final nextLobe = mergeLobeDefaultsForPush(
      local: routing.lobeCapabilityOverrides,
      remote: view.lobeDefaults,
      lobe: lobe,
      capability: capability,
      model: model,
    );

    // 3) 先大脑。
    try {
      await client.setCapabilityDefaults(
        nextDefaults,
        lobeDefaults: nextLobe,
      );
    } catch (e) {
      // ⚠️ **说真话**：带出大脑原话（是词不认识、值为空，还是 llm 走错面）。
      _log.warning('叶区分档覆盖下发失败: $e');
      return false;
    }

    // 4) 后本地（存合并后那一份）。
    final persisted = await notifier.replaceCapabilitySnapshot(
      defaults: nextDefaults,
      lobeDefaults: nextLobe,
    );
    // 5) 让界面从大脑重读（不拿本地副本冒充「生效」）。
    _ref.invalidate(capabilityDefaultsProvider);
    if (!persisted) {
      _log.warning('叶区分档覆盖已下发，但本地副本没存住（重启会回默认）');
    }
    return true;
  }

  /// **云端候选 ＋ 本地候选**（一份合成面）。
  ///
  /// ⚠️⚠️ **两个来源必须合成一份**（2026-12-03「本地也要按枚选」刀）——
  /// 下发链算 `default_model` / `lobe_models` 时用的是 `upstreamModelIdOf`
  /// ⇒ ⇒ 它只在一份 options 里找 ⇒ ⇒ **本地那一枚不在里面 ⇒ 找不
  /// 到 ⇒ `default_model` 静默变 null**（回落笼统本地）⇒ ⇒ 「选了那一
  /// 枚」＝「选了没生效」（失败长得像成功）。
  ///
  /// ⚠️ **本地读不到不许挡住云端** —— 本地那一面（大脑「已注册」面）
  /// 读不通时只丢本地候选，云端照样下发（目录面是主路）。
  Future<List<BrainModelOption>> _readAllChatOptions() async {
    // ⚠️⚠️ **云端那一读必须带超时**（2026-12-05 真机 30 秒空白那一刀）：
    //    它读的是大脑的供应商目录 ⇒ 大脑没起 / 钥匙不对 / 那张面不通时
    //    ⇒ ⇒ 不带超时会**一直挂着**⇒ ⇒ 启动链卡在等目录 ⇒ ⇒ 大脑起不来。
    //    ⇒ ⇒ 与本地那一读**同一纪律**（各自带各自的超时 ⇒ 谁挂住不许拖死谁）。
    //
    // ⚠️ **超时/失败要当失败抛出去**（不许悄悄回空表）—— 「读不到」与
    //    「目录里真的没有云端模型」是两件事 ⇒ ⇒ 空表会让上层拿一份**没有
    //    云端引擎**的负载去下发 ⇒ ⇒ 把用户配的路由静默盖掉（失败长得像成功）。
    final cloud = await _ref
        .read(brainProviderOptionsProvider.future)
        .timeout(_cloudOptionsReadTimeout);
    var local = const <BrainModelOption>[];
    try {
      // ⚠️⚠️ **本地那一读必须带超时**（2026-12-03）：它读的是大脑的
      // 「已注册」面 —— 大脑没起 / 钥匙不对 / 那一面不通时 ⇒ ⇒ 不带
      // 超时会**一直挂着** ⇒ ⇒ 启动链卡在等目录 ⇒ ⇒ 大脑起不来（真机
      // 症状：转圈到超时）⇒ ⇒ 云端那一半明明是好的，却被本地拖死。
      local = await _ref
          .read(brainLocalChatOptionsProvider.future)
          .timeout(_localOptionsReadTimeout);
    } catch (e) {
      _log.warning('本地已注册模型读取失败/超时（云端候选照常下发）: $e');
    }
    return [...cloud, ...local];
  }

  /// 本地候选那一读的超时（短）—— 宁可丢本地候选，也不许拖死启动链。
  static const Duration _localOptionsReadTimeout = Duration(seconds: 3);

  /// 云端候选那一读的超时（短）—— 宁可报失败，也不许拖死启动链。
  ///
  /// ⚠️ **为什么云端这一份反而比本地长**（2026-12-05）：它是**主路**
  /// （供应商目录），要穿过脑面那道门、还要读大脑自己的供应商存储 ⇒ ⇒
  /// 比本地那一面（大脑的「已注册」清单）重一点 ⇒ ⇒ 给它 5s。
  /// ⚠️ 但**不许更长**：大脑还没起来时，这一读是**注定读不通**的 ⇒ ⇒
  /// 长超时＝把「读不通」拖成一整段空白（真机 30.02 秒那一刀的形状）。
  static const Duration _cloudOptionsReadTimeout = Duration(seconds: 5);

  /// 把当前路由**落地**（用户改了全局默认或某个叶区）。
  ///
  /// 两步：
  /// 1. **写进 Rust 侧的槽位** —— 大脑下次启动时用它（保证「下次起来
  ///    也是这份路由」）；
  /// 2. **立刻打到脑面** —— 远端引擎可以在运行时注册进 neuron 的派发表、
  ///    叶区的 `default_model` 也能随时改 ⇒ **不用重启大脑**。
  ///
  /// 大脑没在跑时第 2 步打不通，但那不影响正确性：设置已经落库、第 1 步
  /// 也已经写进槽位，下次启动自然生效。
  Future<bool> applyModelRouting() async {
    final routing = _ref.read(brainModelSourceProvider).routing;
    // ⚠️ 直读大脑的供应商目录（2026-11-06「大脑是唯一数据源」刀）。
    // 读不到 = 落地失败 = 如实报 false（UI 会说「下发失败」），不许静默
    // 拿空目录把用户已配的路由盖掉。
    List<BrainModelOption> options;
    try {
      options = await _readAllChatOptions();
    } catch (e) {
      _log.warning('大脑供应商目录读取失败，路由未下发: $e');
      return false;
    }
    final payload = buildModelRoutingPayload(routing: routing, options: options);

    // 1) 槽位（下次启动用）。
    final slotOk = await _service.setModelRouting(payload);
    if (!slotOk) {
      _log.warning('模型路由写进大脑槽位失败');
    }

    // 2) 大脑在跑 ⇒ 立刻生效。
    if (state.status == EncephalonMobileStatus.running) {
      final pushError = await _pushLobeModels(payload);
      // ⚠️ 分档默认模型**单独一条面** ⇒ ⇒ 不许塞进模型路由那个负载
      // （serde 会**静默丢掉**没定义的字段 ⇒ ⇒ 「看起来下发了、其实没生效」
      // ⇒ ⇒ 失败长得像成功）。
      await _pushCapabilityDefaults();
      // ⚠️ **改模型也要更新那一格**（2026-12-06）—— 用户换了模型 ⇒ ⇒
      //    引擎注册的结果变了 ⇒ ⇒ 界面那一格不许停在旧值上。
      _setRouting(
        phase: pushError == null
            ? BrainRoutingPhase.applied
            : BrainRoutingPhase.failed,
        error: pushError,
      );
      return pushError == null;
    }
    return slotOk;
  }

  /// 把**分档默认模型**（能力词 → 模型 id）**＋ 逐叶区覆盖**打到脑面。
  ///
  /// ⚠️ **它不走模型路由那条面** —— `POST /api/encephalon/lobes/models`
  /// 的请求体里没有这两档 ⇒ ⇒ serde 会**静默丢掉** ⇒ ⇒ 所以单独一条面
  /// （`PUT /lobes/capability-defaults`）。
  ///
  /// ⚠️ **`lobe_defaults` 必须一起发**（2026-11-13）：手机的大脑随 App
  /// 起停 ⇒ ⇒ 大脑那张表是**内存态** ⇒ ⇒ 不带 ⇒ 冷启一次，用户配的
  /// 「颞叶用哪个语音模型」全丢。
  ///
  /// ⚠️ **发之前先读大脑、按并集合并**（2026-11-13 订正）—— 这一条面是
  /// **整份替换**，而大脑那张表现在**有两个写者**（本机的分档卡 ＋ 桌面
  /// 端的叶区矩阵卡）。以前这里直接发本地那一份全量 ⇒ ⇒ 用户只是改了个
  /// **对话模型**，连带把桌面配的「颞叶用 whisper」抹掉了 ⇒ ⇒ 一次无关的
  /// 写造成另一族配置消失（比「没生效」更坏）。
  /// ⇒ 现在：基线 = 本地 ∪ 大脑，并把合并结果**回写本地副本**（下次重放
  /// 的是同一份，不会来回摆）。读不到大脑 ⇒ 退回「只发本地」（大脑冷启时
  /// 那张表本来就是空的，发全量正是重放的本职）。
  Future<bool> _pushCapabilityDefaults() async {
    final client = _ref.read(encephalonClientProvider);
    final routing = _ref.read(brainModelSourceProvider).routing;
    var defaults = routing.capabilityDefaults;
    var lobeDefaults = routing.lobeCapabilityOverrides;
    try {
      // ⚠️ **读大脑面那份**（默认模型的唯一真源）—— 不是能力目录那份。
      final view = BrainModelDefaultsView.fromJson(
        await client.getBrainModelDefaults(),
      );
      // ⚠ **脑面非空 ⇒ 副本跟着脑面走；脑面全空 ⇒ 副本不动**（2026-12-20
      // 真机读数驱动）—— **不是并集**：并集会把**副本里脑面没有的残留格**
      // （例如 `embedding: wemm-embedding-2b`）一起推进脑面 ⇒ ⇒ 残留默认
      // 继续生效 ⇒ ⇒ 根除点（依据见 [capabilityDefaultsBaseline]）。
      defaults = capabilityDefaultsBaseline(
        local: defaults,
        remote: view.defaults,
      );
      // ⚠️ **叶区那张表仍是并集**（2026-12-20 订正）—— 与
      // [applyLobeCapability] 同一理由：叶区表是多写者按格写的 ⇒ ⇒ 整份
      // 替换 ⇒ ⇒ 本机叶区格子不许被脑面那份整表挤掉。
      lobeDefaults = unionLobeDefaults(lobeDefaults, view.lobeDefaults);
      // 合并结果回写本地副本（失败只影响「下次重放的完整度」，不影响本次
      // 下发 ⇒ ⇒ 不改变返回值，但要记一行）。
      if (!sameCapabilityDefaults(defaults, routing.capabilityDefaults) ||
          !sameLobeDefaults(lobeDefaults, routing.lobeCapabilityOverrides)) {
        final saved = await _ref
            .read(brainModelSourceProvider.notifier)
            .replaceCapabilitySnapshot(
              defaults: defaults,
              lobeDefaults: lobeDefaults,
            );
        if (!saved) {
          _log.warning('分档默认合并结果没落进本地副本（下次重放可能不带对方的格子）');
        }
      }
    } catch (e) {
      // ⚠️⚠️ **读不到基线 ⇒ 这一面干脆不发**（2026-11-13 订正）。
      // 以前这里退回「按本地副本发全量」，理由是「冷启重放这条腿断了更糟」。
      // 但大脑把那一格改成**三态**之后（`04a8f78`：缺席＝不动／非空＝整份
      // 替换／**出现且空表＝清空**），「盲发本地」的代价变了：
      // 本机这份如果是**空的**（用户从没在手机上配过叶区分档），盲发就
      // 等于**把桌面矩阵卡设的覆盖整张清空** —— 从「白写一次」升级成
      // 「主动删别人的配置」。
      // ⇒ 而「不发」并不丢东西：本地副本还在，下一次成功的重放会把它带上；
      //   且读写打的是**同一张面** —— 读都读不通，那次写多半也写不进去。
      _log.warning('分档默认基线读取失败 —— 这一面本次不发（避免拿半份基线整张清空）: $e');
      return false;
    }
    try {
      await client.setCapabilityDefaults(defaults, lobeDefaults: lobeDefaults);
      _log.info('分档默认模型已下发: $defaults / 叶区覆盖: $lobeDefaults');
      return true;
    } catch (e) {
      _log.warning('分档默认模型下发失败: $e');
      return false;
    }
  }

  /// 把路由**整份**打到脑面。
  ///
  /// ⚠️ **返回值＝失败原话**（`null` ＝ 成功）—— 2026-12-06：失败原因
  /// 要**原样**冒到界面上（不许在服务层就吃掉只剩一行日志）。
  ///
  /// 下发的形状与写进大脑槽位的**完全一样**（`providers` + `default_model`
  /// + `lobe_models`）—— 两个面说的是同一件事，就该用同一份 JSON。
  ///
  /// ⚠️ **`lobe_models` 只装**显式覆盖**的叶区**。
  /// 「不在表里」= 跟随全局默认 —— 要是把每个叶区的**有效值**都塞进去，
  /// 「跟随全局」就被钉死了，改全局默认时那些叶区不会跟着变。
  Future<String?> _pushLobeModels(Map<String, dynamic> payload) async {
    final client = _ref.read(encephalonClientProvider);
    final lobeModels = <String, String?>{};
    final rawLobes = payload['lobe_models'];
    if (rawLobes is Map) {
      rawLobes.forEach((key, value) {
        lobeModels['$key'] = value is String ? value : null;
      });
    }
    try {
      await client.applyLobeModels(
        defaultModel: payload['default_model'] as String?,
        lobeModels: lobeModels,
        // 用**负载里那份**供应商列表 —— 槽位与脑面必须收到一模一样的。
        providers: (payload['providers'] as List)
            .cast<Map<String, String>>()
            .toList(growable: false),
      );
      _log.info(
        '模型路由已下发: 默认=${payload['default_model']}, 覆盖=$lobeModels',
      );
      return null;
    } catch (e) {
      _log.warning('模型路由下发失败: $e');
      // ⚠️ **失败原话要冒到界面上**（2026-12-06）—— 在服务层就把它
      //    吃掉只剩一行日志 ⇒ ⇒ 前端永远不知道「引擎没注册上」。
      return '模型路由下发失败: $e';
    }
  }

  /// 把「调试口（局域网 ＋ **免鉴权**）」的开关交给大脑（**启动前**）。
  ///
  /// ⚠️ 默认关 ⇒ 配置里没开就下发「不要」。下发失败只记日志 —— 大脑照旧
  /// 按「没开」启动（界面随后从 [_refreshDebugLanPort] 读回真值）。
  Future<void> _pushDebugLan() async {
    final cfg = AppConfigService();
    final ok = await _service.setDebugLan(
      enabled: cfg.debugLanEnabled,
      port: cfg.debugLanPort,
    );
    if (!ok && cfg.debugLanEnabled) {
      _log.warning('调试口下发失败 —— 大脑仍按「没开」启动');
    }
  }

  /// 问大脑「调试口真的起来了吗」—— 界面只照实显示，不拿配置冒充。
  Future<void> _refreshDebugLanPort() async {
    final port = await _service.getDebugLanPort();
    if (!mounted) return;
    state = state.copyWith(debugLanPort: port);
    if (port > 0) {
      _log.warning('⚠️ 调试口正在监听 0.0.0.0:$port（免鉴权，局域网可达）');
    } else if (port < 0 && port != debugLanUnsupported) {
      _log.warning('调试口起失败（port=$port，原因见设备日志）');
    }
  }

  /// 改调试口开关（持久）。**重启大脑后生效** —— 大脑在 `start` 之前读它。
  ///
  /// 大脑没在跑时顺手把槽位递下去（下次 start 就按新的来）；在跑时**只能等
  /// 重启** —— 界面必须说清这一点，不许假装已经生效。
  Future<void> setDebugLanEnabled(bool enabled, {int port = 0}) async {
    await AppConfigService().setDebugLan(enabled: enabled, port: port);
    if (state.status != EncephalonMobileStatus.running) {
      await _pushDebugLan();
    }
  }

  /// 重启大脑 —— 让调试口的改动生效（大脑在 `start` 之前读那个开关）。
  Future<bool> restartBrain() async {
    await stop();
    return start();
  }

  /// 停止嵌入式大脑
  Future<bool> stop() async {
    if (state.status == EncephalonMobileStatus.stopped) {
      return true;
    }

    state = state.copyWith(
      status: EncephalonMobileStatus.stopping,
      stoppedByUser: true,
    );
    // 用户主动停的 —— 记一笔，免得「等大脑就绪」的门把它偷偷拉回来。
    _stoppedByUser = true;
    // ⚠️ **落盘**：「用户喊停」是**持久偏好** ⇒ 跨 isolate 也要赢
    //    （真机实测：Activity 重建 ⇒ 新 isolate ⇒ 内存标记归零 ⇒ 大脑自己回来）。
    //    ⚠️ 但它**不许挡用户的路** ⇒ ⇒ 只排队、不 await
    //    （理由见 [_persistBrainStoppedByUser]）。
    _persistBrainStoppedByUser(true);

    try {
      await _service.stop();
      // ⚠️ **「用户喊停」这一格不许被重置掉** —— 重置成「没喊停」
      // ⇒ ⇒ 门会把「已停止」画成「启动中」⇒ ⇒ 用户看到 App 永远在转圈
      // ⇒ ⇒ **界面在骗人**（而真相是用户自己喊的停）。
      state = const EncephalonMobileState(stoppedByUser: true);
      _log.info('嵌入式大脑已停止');
      _restoreExternalEndpoint();
      return true;
    } catch (e, stack) {
      _log.severe('停止嵌入式大脑失败', e, stack);
      state = state.copyWith(
        status: EncephalonMobileStatus.error,
        errorMessage: e.toString(),
      );
      return false;
    }
  }

  /// 把「用户喊过停」落盘 —— **有序、不阻塞、失败只记日志**。
  ///
  /// ⚠️ **为什么不能 `await`**：落盘要走平台通道（`path_provider`）⇒ ⇒ 慢盘 /
  ///    通道卡住 ⇒ ⇒ 用户的「停止大脑」「启动大脑」会被**拖住**⇒ ⇒ 大脑还在跑、
  ///    界面却在转圈 ⇒ ⇒ **失败长得像成功**。
  ///    ⚠️ 这不是推测 —— widget 测试就是这么红的：`点「停止大脑」会调 native 的 stop`
  ///    ⇒ `Expected: true / Actual: false` ⇒ 因为 `stop()` 还没轮到 native
  ///    就卡在落盘上了（widget 测试的 fake-async 区里，平台通道**永不返回**）。
  ///
  /// ⇒ 所以：**记账不许挡路** ⇒ 内存标记立刻改（守卫马上生效）⇒ 落盘只排队。
  void _persistBrainStoppedByUser(bool value) {
    _persistQueue = _persistQueue.then((_) async {
      try {
        await AppConfigService().setBrainStoppedByUser(value);
      } catch (e) {
        _log.warning('落盘「用户喊停」失败: $e');
      }
    });
  }

  /// 健康检查
  Future<bool> healthCheck() async {
    return _service.isHealthy();
  }

  /// 重新读一次运行态。
  ///
  /// 用途：App 被系统重建后进程可能还活着（native 侧仍在跑），
  /// 页面下拉刷新时用它把 UI 状态同步过来。
  Future<void> refreshStatus() async {
    // 正在启动中就别覆盖状态 —— 启动流程自己会把状态改成 running /
    // error，被这里抢先写成 stopped 会让 UI 闪一下。
    if (_startInFlight != null) return;
    try {
      final status = await _service.getStatus();
      if (status['running'] == true) {
        state = state.copyWith(
          status: EncephalonMobileStatus.running,
          port: status['port'] as int?,
          agentPort: status['agentPort'] as int?,
          errorMessage: null,
        );
        _pointClientsAtAgentSurface(state.agentPort);
        // ⚠️ 调试口也要重新问一次 —— 下拉刷新就是为了「界面说真话」。
        await _refreshDebugLanPort();
      } else {
        // ⚠️⚠️ **整份重建，不是 copyWith**（2026-12-06）—— 两个理由：
        //   ❶ `copyWith` 对 [port] / [agentPort] 走的是 `?? this.x`
        //      ⇒ ⇒ 传 null **清不掉** ⇒ ⇒ 大脑都没了，界面仍显示着一个
        //      已经不存在的端口（失败长得像成功）；
        //   ❷ 大脑没了 ⇒ ⇒「面可应答」与「引擎已注册」也必须跟着归零
        //      ⇒ ⇒ 否则就绪门看到旧的「已就绪」直接放行 ⇒ ⇒ 请求打到死端口。
        //   ⇒ ⇒ 保留 `stoppedByUser`（那是用户的意愿，不是这次观测的结论）。
        state = EncephalonMobileState(stoppedByUser: state.stoppedByUser);
        // 门闩（那个 Completer）不归 state 管 ⇒ ⇒ 单独复位；顺带作废
        // 「指着一个已经没人监听的大脑」的 client 指针与目录缓存。
        _restoreExternalEndpoint();
      }
    } catch (e) {
      _log.fine('刷新运行态失败: $e');
    }
  }

  /// 把 App 的大脑 client 指向嵌入式大脑的脑面。
  ///
  /// **只改 client 自己的 baseUrl，不重建 provider 树** —— 重建会把
  /// 聊天历史等 Riverpod 状态一起丢掉。
  ///
  /// **只动说「脑面方言」的 client**（`EncephalonClient`）。移动端
  /// 还有一个 `PrefrontalClient`，它说的是**前额叶方言**
  /// （`/api/sessions`、`/api/agents`、`/api/skills`、`/api/soul/*`、
  /// `/hippocampus/api/*`）—— 脑面上一条都不存在（大脑是
  /// `/shadow/v1/*` + `/api/encephalon/*`）。把它指过来只会把
  /// 「连接被拒」换成「404」，反而更难排查。
  void _pointClientsAtAgentSurface(int? agentPort) {
    // ⚠️ **局域网大脑让位那一格已退场**（2026-12-04 用户裁定：局域网发现
    // 很不安全，整条删除）⇒ ⇒ 内嵌大脑**照旧接管**；要连远端大脑走零信任
    // 客户端模式（本机代理端口），不再有「明文直连局域网那台」这条路。
    if (agentPort == null || agentPort <= 0) {
      // ⚠️⚠️ 脑面这会儿还没起来 —— **不能**再「保持指向外部大脑」了事。
      // native `start()` 回来时脑面经常还在 boot 途中（agentPort==0），
      // 而这条分支以前直接 return ⇒ 之后没人补跑 ⇒ client 永远停在外部
      // 大脑 / 那个写死的默认口 ⇒ 大脑页整页 401 / connection refused
      // （真机 2026-11-06 实证：干净重启后大脑页红屏，uri=127.0.0.1:60080）。
      // 指向一个没人监听的端口比指向外部大脑更糟：所有调用都会
      // connection refused ⇒ ⇒ 改成后台轮询等就绪再接管（unawaited，
      // 失败不许拖垮主流程），一处实现覆盖全部调用点。
      _log.warning('大脑面未启动（agentPort=$agentPort）—— 后台轮询等就绪再接管');
      _waitForAgentSurfaceAndTakeOver();
      return;
    }
    final url = 'http://127.0.0.1:$agentPort';
    // ⚠️ 接管交给 `EncephalonNotifier`（**唯一的主人**）—— 它管着
    // 「谁在占着脑面」这件事 ⇒ ⇒ 配置一改就知道该不该动 client
    // ⇒ 而以前是这里直接改 client ⇒ 「配置」和「client」两个事实源
    // ⇒ 内嵌大脑一放手就把用户配的远端地址弄丢了。
    final shadowKey = _service.shadowKey;
    final adminToken = _service.adminToken;
    // ⚠️ 钥匙为空 = client 指到了大脑但**打不开门**（HTTP 面 401）。
    // 不打断接管（指针照旧），但日志要说真话，别让 401 没名没姓。
    if (shadowKey == null || shadowKey.isEmpty) {
      _log.warning('大脑面已指向嵌入式大脑，但 shadow key 为空 ⇒ HTTP 面将 401');
    }
    _ref
        .read(encephalonProvider.notifier)
        .takeOverByAgentSurface(
          url,
          shadowKey: shadowKey,
          adminToken: adminToken,
        );
    // ⚠️ **门闩也要递给记忆面**（2026-11-17）——
    // `/hippocampus/*` 归 `auto` 门（`encephalon/src/api/door_policy.txt`）
    // ⇒ ⇒ 读面要 shadow key ∪ admin token ⇒ ⇒ 而**内嵌大脑这把一定非空**
    // ⇒ ⇒ 记忆面不带 ⇒ **401** ⇒ ⇒ 本机海马体建好了也读不到
    // （失败长得像成功：海马体在、路由在、就是打不开）。
    // ⇒ ⇒ 这里递的是**内嵌大脑那把**（地址也指着它 ⇒ 同一台 ⇒ 对得上）。
    sharedPrefrontalClient.setShadowKey(shadowKey);
    // ⚠️ admin token 一并递（写门只认它 ⇒ ⇒ 写操作要它）。
    sharedPrefrontalClient.setAdminToken(adminToken);
    // ⚠️⚠️ **client 的上游换人了 ⇒ 目录缓存必须作废** ——
    // `brainProviderOptionsProvider` 是直读 client 的 FutureProvider，
    // 而接管是**原位改 baseUrl**（同一个 client 对象）⇒ Riverpod 不认为
    // 依赖变过 ⇒ 之前指向 60080 时读失败的缓存会**永远**留着 ⇒ 路由
    // payload 永远空 providers ⇒ 第一条消息必报 no_engine_for_model。
    // 作废后下一次读 = 从大脑拿真目录（钥匙与指针此刻都已就位）。
    _ref.invalidate(brainProviderOptionsProvider);
    // ⚠️⚠️ **默认档那份也得作废** —— 冷启动时大脑还没起来 ⇒ ⇒ 那次读
    // 失败 ⇒ ⇒ FutureProvider 不会自己重读 ⇒ ⇒ 「这台大脑有没有配语音合成
    // 模型」永远停在「判不了」⇒ ⇒ 默认腿永远是大脑 ⇒ ⇒ 用户那句
    // 「不配置模型默认初始化 Android 内置 tts」**根本没落到默认腿上**
    // ⇒ ⇒ 上游换了 ⇒ ⇒ 缓存一样不许跨上游幸存。
    _ref.invalidate(brainModelDefaultsProvider);
    _log.info('大脑 client 已指向嵌入式大脑: $url（供应商目录缓存已作废）');
    // ⚠️ **「脑面可应答」就是这一格**（2026-12-05）—— client 指过去了、
    //   端口有了 ⇒ ⇒ 脑面能应答了 ⇒ ⇒ 就绪门在这里放行。
    //   ⇒ ⇒ 这是**唯一**的放行点（接管 / 冷启成功 / 迟到接管都走它）
    //   ⇒ ⇒ 门等的是「面能应答」，**不是**「启动流程跑完」⇒ ⇒
    //   启动链里那次要过门的读**不可能**再等自己。
    _markAgentSurfaceReady();
  }

  /// 轮询等脑面（agent surface）就绪，拿到端口后把 client 接管过去。
  ///
  /// - 每 2s 问一次 `getStatus()`，最多 15 次（30s 预算 —— 冷启动要加载
  ///   150MB 的 so 再 boot 脑面，真机要十几秒，预算必须盖得住）；
  /// - 期间用户喊停 ⇒ 立刻放弃 —— 那时停脑流程会把 client 复原到外部
  ///   大脑（[_restoreExternalEndpoint]），轮询不许再抢；
  /// - 超时只打日志：下一次 refreshStatus / 重启大脑会再触发。
  Future<void> _waitForAgentSurfaceAndTakeOver() async {
    if (_agentSurfaceWaitInFlight) return; // 已有轮询在跑，别叠罗汉。
    _agentSurfaceWaitInFlight = true;
    try {
      for (var i = 1; i <= 15; i++) {
        await Future<void>.delayed(const Duration(seconds: 2));
        if (!mounted) return;
        if (_stoppedByUser || state.status == EncephalonMobileStatus.stopped) {
          _log.info('等待大脑面期间大脑已停 —— 放弃接管轮询');
          return;
        }
        try {
          final status = await _service.getStatus();
          final ap = status['agentPort'] as int?;
          if (status['running'] == true && ap != null && ap > 0) {
            if (!mounted) return;
            state = state.copyWith(
              status: EncephalonMobileStatus.running,
              port: status['port'] as int?,
              agentPort: ap,
              errorMessage: null,
            );
            _log.info('大脑面就绪: $ap（第 $i 次轮询）—— 接管大脑 client');
            _pointClientsAtAgentSurface(ap);
            // ⚠️⚠️ **迟到的接管 ⇒ 早前的路由下发多半打在没人监听的旧指针上**
            // ⇒ 接管后必须补一发（重读目录 + 重写槽位 + 打到大脑），
            // 否则第一条消息必报 no_engine_for_model。unawaited 语义：
            // 失败只记日志，不许把「接管成功」拖成红。
            try {
              await _applyModelRouting();
            } catch (e) {
              _log.warning('接管后补发模型路由失败: $e');
            }
            return;
          }
        } catch (e) {
          _log.fine('轮询大脑面就绪失败（第 $i 次）: $e');
        }
      }
      _log.warning('大脑面 30s 内未就绪 —— client 保持指向外部大脑（下次刷新/重启会再试）');
    } finally {
      _agentSurfaceWaitInFlight = false;
    }
  }

  /// 大脑停掉后把 client 复原到「**配置里那个大脑**」。
  void _restoreExternalEndpoint() {
    // ⚠️ 复原到**配置里那个**，不是 `EncephalonClient.defaultBaseUrl`
    // （那是「没配过」的默认值）⇒ ⇒ 用户配了远端、内嵌大脑一停就被拽回
    // 本机默认 ⇒ 「配了、存了、重启后却不生效」的同一族坑。
    _ref.read(encephalonProvider.notifier).releaseAgentSurface();
    // 同接管一族：client 的上游换回「配置那个」⇒ 目录缓存作废，
    // 下一次读按当前指针拿数据（大脑是唯一数据源，缓存不许跨上游幸存）。
    _ref.invalidate(brainProviderOptionsProvider);
    // ⚠️ 同上：上游换回「配置那个」⇒ ⇒ 默认档那份也得作废（读的是同
    // 一把地址 ⇒ ⇒ 缓存不许跨上游幸存）。
    _ref.invalidate(brainModelDefaultsProvider);
    // ⚠️ **脑面没了 ⇒ 那格信号要重置**（2026-12-05）—— 否则下一次启动
    //   起来时，门看到「已就绪」就放行 ⇒ ⇒ 请求打到一个还没起来的面上
    //   ⇒ ⇒ connection refused（失败长得像成功）。
    _resetAgentSurfaceReady();
    _log.info('大脑 client 已复原到配置里的大脑');
  }

  @override
  void dispose() {
    _service.dispose();
    super.dispose();
  }
}

/// 默认服务实例 Provider
final encephalonMobileServiceProvider = Provider<EncephalonMobileService>((
  ref,
) {
  return EncephalonMobileService();
});

/// Encephalon 移动端 Provider
final encephalonMobileProvider =
    StateNotifierProvider<EncephalonMobileNotifier, EncephalonMobileState>((
      ref,
    ) {
      final service = ref.watch(encephalonMobileServiceProvider);
      return EncephalonMobileNotifier(service, ref);
    });

/// 运行时状态 Provider
final encephalonMobileStatusProvider = Provider<EncephalonMobileStatus>((ref) {
  return ref.watch(encephalonMobileProvider).status;
});

/// 端口 Provider
final encephalonMobilePortProvider = Provider<int?>((ref) {
  return ref.watch(encephalonMobileProvider).port;
});
