/// **引擎自报生效档** —— 「模型已就绪／可以服务」的**唯一**判据来源。
///
/// ## 为什么 `/health` 不算就绪
///
/// ⚠️ **2026-12-13 独立复跑实测**：neuron 的 `/health` 返回 healthy 时
/// **权重尚未加载**（进程工作集 15 MB、loader 日志 0 行）；模型要到
/// **第一条** `/v1/embeddings` 请求里才装进去（工作集升到 2127 MB）。
/// ⇒ ⇒ 「面通」≠「模型可服务」⇒ ⇒ 拿 `/health` 当就绪判据 = 失败长得像成功。
///
/// ## 三态（不许塌成两态）
///
/// · [EngineTierState.effective] —— 引擎**自报**了那一槽的生效档 ⇒ ⇒
///   引擎自己说「我生效在某档」；
/// · [EngineTierState.notReported] —— 面**答了**，但那一格**没有** ⇒ ⇒
///   引擎还没报生效档（权重没装／那一槽还没实例化）；
/// · [EngineTierState.unknown] —— 面**问不到** ⇒ ⇒ **不知道**（不猜）。
///
/// ⚠️ **unknown ≠ 不可用** —— 问不到只是问不到 ⇒ ⇒ 不许说「起不来」
/// （脑面还没合进引擎那个分支时，这一格就是 unknown）。
///
/// ## 按槽
///
/// ⚠️ `engine_effective` 是一个**按槽**的表 ⇒ ⇒ 这里只判**我要的那一槽**
/// （默认 llm）⇒ ⇒ 那一栏**不是全局就绪闸**（asr 有没有生效，与 llm 无关）。
library;

/// **抓 `/v1/accel/status` 的那一发** —— 注入进来 ⇒ ⇒ 判据不碰网络。
typedef AccelStatusFetcher = Future<Map<String, dynamic>> Function();

/// 引擎自报生效档的三态。
enum EngineTierState {
  /// 引擎自报了那一槽的生效档。
  effective,

  /// 面答了，但那一槽**没有**自报生效档。
  notReported,

  /// 面**问不到** —— 不知道（不猜）。
  unknown,
}

/// **一槽的生效档读数**。
class EngineTier {
  final EngineTierState state;

  /// 槽名（默认 `llm`）—— **按槽**，不是全局。
  final String slot;

  final String? engine;
  final String? provider;
  final String? device;
  final String? deviceClass;
  final String? note;

  /// [EngineTierState.unknown] 时：**为什么**问不到（真话，不编）。
  final String? reason;

  const EngineTier({
    required this.state,
    this.slot = 'llm',
    this.engine,
    this.provider,
    this.device,
    this.deviceClass,
    this.note,
    this.reason,
  });

  /// 「问不到」的默认读数 —— **不许**说成「不可用」。
  const EngineTier.unknown({this.slot = 'llm', this.reason})
      : state = EngineTierState.unknown,
        engine = null,
        provider = null,
        device = null,
        deviceClass = null,
        note = null;

  /// 「引擎还没报生效档」—— **不等于**「起不来」。
  const EngineTier.notReported({this.slot = 'llm', this.note})
      : state = EngineTierState.notReported,
        engine = null,
        provider = null,
        device = null,
        deviceClass = null,
        reason = null;

  /// 引擎**自报**了 ⇒ ⇒ 这一格才叫「可以服务」。
  const EngineTier.effective({
    this.slot = 'llm',
    this.engine,
    this.provider,
    this.device,
    this.deviceClass,
    this.note,
  })  : state = EngineTierState.effective,
        reason = null;

  /// 人类可读的一句（**不编**：只说读到了什么）。
  String describe() {
    switch (state) {
      case EngineTierState.effective:
        final parts = <String>[
          if (engine != null) 'engine=$engine',
          if (provider != null) 'provider=$provider',
          if (device != null) 'device=$device',
        ];
        return '引擎自报 $slot 生效档：${parts.isEmpty ? '（空）' : parts.join(' / ')}';
      case EngineTierState.notReported:
        return '引擎还没报 $slot 的生效档（第一句话会触发加载）';
      case EngineTierState.unknown:
        return '引擎生效档**问不到**${reason == null ? '' : '：$reason'}（不是「起不来」）';
    }
  }

  @override
  String toString() => 'EngineTier(${describe()})';
}

/// **从 `/v1/accel/status` 的响应里取那一槽** —— 纯函数。
///
/// ⚠️ **不猜**：面答了但没有那一格 ⇒ ⇒ [EngineTierState.notReported]；
/// 解析不动 ⇒ ⇒ [EngineTierState.unknown]。
EngineTier engineTierFromAccelStatus(
  Map<String, dynamic> payload, {
  String slot = 'llm',
}) {
  final raw = payload['engine_effective'];
  if (raw is! Map) {
    return EngineTier.notReported(slot: slot, note: 'engine_effective 这一栏不在');
  }
  final cell = raw[slot];
  if (cell is! Map) {
    return EngineTier.notReported(slot: slot, note: '那一槽没有自报');
  }
  String? s(String k) {
    final v = cell[k];
    return v is String && v.isNotEmpty ? v : null;
  }

  return EngineTier.effective(
    slot: slot,
    engine: s('engine'),
    provider: s('provider'),
    device: s('device'),
    deviceClass: s('device_class'),
    note: s('note'),
  );
}

/// **探一格** —— 打 `/v1/accel/status`（脑面把 neuron 的路由并在自己的根上
/// ⇒ ⇒ 打脑面就行，不必直连 neuron）。
///
/// ⚠️ **抓取失败 ⇒ unknown（不猜、不谎报）** ⇒ ⇒ 而且**不抛** ——
/// 这一格**不许**把整条状态链带崩。
Future<EngineTier> probeEngineTier(
  // ⚠️ **参数不叫 fetch** —— 端点表闸的抽取器按「fetch 加左括号」这个词元
  // ⇒ ⇒ 参数叫 fetch 会让本文件被误报成「有请求但 URL 是运行时值」
  // ⇒ ⇒ 报告里那条会变成**假盲区** ⇒ ⇒ 尺子的视野边界必须诚实。
  AccelStatusFetcher fetcher, {
  String slot = 'llm',
}) async {
  try {
    final payload = await fetcher();
    return engineTierFromAccelStatus(payload, slot: slot);
  } catch (e) {
    return EngineTier.unknown(slot: slot, reason: e.toString());
  }
}
