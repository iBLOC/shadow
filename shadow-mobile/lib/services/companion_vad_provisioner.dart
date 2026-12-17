import 'encephalon/encephalon_client.dart';

/// **「那枚语音活动检测模型」备货** —— 「盘上有没有；没有 ⇒ 下它；下好了没有」。
///
/// ## 为什么走**产品链**（`POST /v1/models/pull`）
///
/// ⚠️ 与「能力 → 模型」那个下载按钮**同一张面、同一套钥匙、同一套
/// 任务表** ⇒ ⇒ 不另造一条下载实现 ⇒ ⇒ 「一份实现」那条纪律不许破。
/// ⇒ ⇒ 真机依据 2026-12-16：那台手机上 App 自己的下载按钮**当场就下成了**
/// （1.7 MB，hf-mirror）⇒ ⇒ 下完**不用重启大脑**（懒登记）⇒ ⇒ 这一格承重。
///
/// ## 为什么**不在客户端**塞权重
///
/// ⚠️ 手工把 `silero_vad.onnx` 塞进 `filesDir/models` ⇒ ⇒ 证的是
/// 「盘上有图就能切」⇒ ⇒ **证不到「用户自己下的那份能不能切」**
/// ⇒ ⇒ 走产品链才是真的。
class CompanionVadProvisioner {
  /// **目录里那一枚**（neuron 目录行的 id 形状＝`engine/model`）。
  ///
  /// ⚠️ 真机读数（2026-12-16）：目录面里那行的 id 逐字是
  /// `vad/silero-vad` ⇒ ⇒ 这里写死的是**目录的形状**，不是「模型名」。
  static const String catalogId = 'vad/silero-vad';

  /// **拉目录**（⇒ ⇒ 目录里有这一枚才有得下）。
  final Future<List<NeuronCatalogEntry>> Function() loadCatalog;

  /// **发起下载**（⇒ ⇒ 同一个 notifier 的那套：任务表 ＋ 轮询 ＋ 完成侧效）。
  final Future<void> Function(NeuronCatalogEntry entry) startDownload;

  /// **任务快照**（轮询那一拍的状态）。
  final List<NeuronPullJob> Function() jobs;

  /// **等一会儿**（可注入 ⇒ ⇒ 判据不用真等）。
  final Future<void> Function(Duration) delay;

  /// **等多久算超时**。
  final Duration timeout;

  CompanionVadProvisioner({
    required this.loadCatalog,
    required this.startDownload,
    required this.jobs,
    required this.delay,
    this.timeout = const Duration(seconds: 180),
  });

  /// **备货** —— 「那枚模型现在能用吗」。
  ///
  /// ⚠️ **只回答「能用吗」** ⇒ ⇒ 失败的原因由**界面**说（那儿有
  /// 「去下载本地模型」那一格出口）⇒ ⇒ 这里不抛 ⇒ ⇒ 抛了只会把「没下成」
  /// 压成「异常」。
  Future<bool> ensureReady() async {
    NeuronCatalogEntry? entry;
    try {
      final catalog = await loadCatalog();
      for (final e in catalog) {
        if (e.id == catalogId) {
          entry = e;
          break;
        }
      }
    } catch (_) {
      // ⚠️ **读不到目录 ⇒ 判不了** ⇒ ⇒ 不许当成「没装」⇒ ⇒ 更不许乱下。
      return false;
    }
    // ⚠️ **收成 final**（Dart 的提升在闭包里会丢 ⇒ ⇒ 引擎名那一格读的是
    // **这一枚**的，不许读成别的）。
    final target = entry;
    if (target == null) return false;

    // ⚠️ **盘上已经有了 ⇒ 不用下**（幂等 ⇒ ⇒ 重进陪伴模式不会重下一遍）。
    // ⚠️ **「available」单独不算数**（真机读数 2025-11-25：available=true 而
    // size_bytes=0／file_count=0 ⇒ ⇒ 那个目录**是空的**）⇒ ⇒ 要看**字节数
    // 或文件数**也非零才算真在盘上。
    final reallyThere =
        target.available &&
        ((target.sizeBytes ?? 0) > 0 || (target.fileCount ?? 0) > 0);
    if (reallyThere) return true;

    try {
      await startDownload(target);
    } catch (_) {
      return false;
    }

    // ⚠️ **等它跑完**（有界）—— 任务表那一族：成 ⇒ 完；败 ⇒ 停。
    final deadline = DateTime.now().add(timeout);
    while (DateTime.now().isBefore(deadline)) {
      await delay(const Duration(seconds: 1));
      final mine = jobs().where((j) => j.engine == target.engine).toList();
      if (mine.any((j) => j.isDone)) return true;
      if (mine.any((j) => j.isFailed)) return false;
    }
    return false;
  }
}
