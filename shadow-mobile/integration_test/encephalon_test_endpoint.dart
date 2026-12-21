/// **真机联调那一族的端脑地址** —— **单一事实源**，且**不写死任何端口**。
///
/// ⚠️ **为什么这里没有默认端口**（2026-12-10，桌面端随机端口那一刀）：
///
/// 桌面端那张面（桌面脑面）改成**随机端口** ⇒ ⇒ 它实际占哪个口**运行时才知道**
/// ⇒ ⇒ 这一族**不许**把任何固定端口当默认 ⇒ ⇒ 「没配」就是**真的没配**。
///
/// ⚠️ **怎么给地址**：
///
/// · 设备上跑：
///   flutter test integration_test/xxx_test.dart \
///     --dart-define=ENCEPHALON_URL=http://127.0.0.1:<设备侧口>
/// · 设备侧那个口由 **adb reverse tcp:<设备侧口> tcp:<宿主实际口>** 决定 ⇒ ⇒
///   **宿主侧那个口就是桌面端脑面的实际口**（随机 ⇒ ⇒ 每次启动都不一样 ⇒ ⇒
///   **不许写死** ⇒ ⇒ 每次跑之前先看一眼桌面端那张面报出来的 addr）。
/// · 宿主上跑：$env:ENCEPHALON_URL='http://127.0.0.1:<口>'（环境变量回落）。
///
/// ⚠️ **探活探的是 /health** —— 这一族打的是**独立端脑 server**（neuron 的健康面
/// 挂在根）⇒ ⇒ 与「桌面脑面」（它**天生没有** /health）**不是同一条路** ⇒ ⇒
/// 不许拿两边的判据混用。
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

/// 编译期给的地址（--dart-define=ENCEPHALON_URL=...）⇒ ⇒ 设备上也拿得到。
const String _dartDefineUrl = String.fromEnvironment(
  'ENCEPHALON_URL',
  defaultValue: '',
);

/// ⚠️ **旧名的兼容回落**（2026-12-21）—— 新名是 ENCEPHALON_URL；
///   旧名 ENDBRAIN_URL **仍被接受** ⇒ ⇒ 零破坏（家族惯例：新名优先，旧名仍被接受）。
const String _dartDefineUrlLegacy = String.fromEnvironment('ENDBRAIN_URL');

/// 这一族的端脑地址（**空串 ＝ 没配**）。
String get encephalonTestUrl {
  final fromDefine = _dartDefineUrl.trim();
  if (fromDefine.isNotEmpty) return fromDefine;
  final fromLegacy = _dartDefineUrlLegacy.trim();
  if (fromLegacy.isNotEmpty) return fromLegacy;
  return Platform.environment['ENCEPHALON_URL']?.trim() ??
      Platform.environment['ENDBRAIN_URL']?.trim() ??
      '';
}

/// 「地址配了没有」。
bool get encephalonEndpointConfigured => encephalonTestUrl.isNotEmpty;

/// 没配时的说法（**要说清为什么跳过**，不许静默）。
const String encephalonNotConfiguredReason =
    '没有 ENCEPHALON_URL ⇒ 脑面地址**没配** ⇒ 这一族跳过'
    '（--dart-define=ENCEPHALON_URL=http://127.0.0.1:<设备侧口>；'
    '宿主侧那个口 ＝ 桌面端脑面的**实际**口，它现在是随机端口 ⇒ ⇒ 每次都不一样）';

/// 配了却探不通时的说法（**真问题，不许静默跳过** ⇒ ⇒ 失败长得像成功）。
String encephalonUnreachableReason(String url) =>
    '端脑地址**配了却探不通**（$url）—— ⇒ ⇒ 这一族**不许静默跳过**'
    '（连不上却算绿 ＝ 失败长得像成功）⇒ ⇒ 查两件事：'
    '① 那个口上真的有端脑吗（探活打的是 **/healthz**，回落 **/health** ——'
    '独立 server 挂 /healthz，桌面那张**进程内**的脑面挂 /health；'
    '两条都探不通 ⇒ ⇒ 就是真连不上）；② adb reverse 的**宿主侧**口 ＝ 端脑的'
    '**实际**口（独立 server 的口由 --port 给出；桌面那张脸是**随机端口**'
    '⇒ ⇒ 每次启动都不一样 ⇒ ⇒ 不许写死）';

/// 端脑在不在（探活）。
///
/// ⚠️⚠️ **探两条路由，先 `/healthz` 再回落 `/health`**（2026-12-11 真机实测）：
///
/// · 本机跑起来的**独立**端脑 server（`encephalon-server`）上：
///   - `GET /healthz` ⇒ **200** ＋ 体检 JSON ⇒ ⇒ **它在**；
///   - `GET /health` ⇒ **403**（`encephalon_door_unclassified`）⇒ ⇒ **门没开口**
///   ⇒ ⇒ 只探 `/health` 的话，**端脑明明在**也会被读成「探不通」⇒ ⇒
///   ⇒ ⇒ 那不是「连不上却算绿」，而是**反过来**：**明明连上了却判红** ⇒ ⇒
///   ⇒ ⇒ 但红得**没有信息**（读数说「探不通」，真因是「探错了路由」）。
/// · 桌面端那张**进程内**的脑面（随机端口那一张）**天生没有** `/healthz`
///   ⇒ ⇒ 所以要**回落** `/health`（neuron 面的健康路由）。
///
/// ⇒ ⇒ 这与桌面端那一族**同一个形状**（`tests/e2e-ui/encephalon-endpoints.spec.ts`
///    的「先 /healthz，再回落 /health」是 2026-11-05 真 CI 实测后改的）。
///
/// ⚠️ **判据没放宽** —— 仍然是「探不通 ⇒ 红」；这里改的是**探哪条路由**，
///   不是「探不通算不算绿」。
Future<bool> encephalonReachable() async {
  if (!encephalonEndpointConfigured) return false;
  for (final path in const ['/healthz', '/health']) {
    try {
      final response = await http
          .get(Uri.parse('$encephalonTestUrl$path'))
          .timeout(const Duration(seconds: 2));
      if (response.statusCode == 200) return true;
    } catch (_) {
      // ⇒ ⇒ 这一条探不通 ⇒ ⇒ 试下一条（**不是**「探不通就算绿」）。
    }
  }
  return false;
}

/// ⚠️⚠️ **这一族的闸**（**判据只在这一处**）——
///
/// · **没配** ⇒ ⇒ **明确跳过**（说清为什么）⇒ ⇒ 本地没端脑是常态。
/// · **配了却探不通** ⇒ ⇒ **红**（`fail`）⇒ ⇒ **不许静默跳过** ⇒ ⇒
///   「连不上却算绿」＝ 失败长得像成功 ⇒ ⇒ 那一格会**假装测过**。
///
/// ⚠️ **为什么拆成「纯判据 ＋ 执行体」两半**——
///   纯判据（decideEncephalon）不碰网络、不碰运行时 ⇒ ⇒ **单测能直接钉**
///   三档；执行体只把那三档翻译成动作（skip／fail／放行）⇒ ⇒ 判据钉的
///   是**语义**，不是**实现** ⇒ ⇒ 改实现不改语义 ⇒ ⇒ 判据仍绿。
enum EncephalonGate {
  /// 没配 ⇒ 明确跳过（说清为什么）。
  skipped,

  /// 配了却探不通 ⇒ 红（不许静默跳过）。
  failed,

  /// 配了且探得通 ⇒ 这一格真跑。
  ready,
}

/// **纯判据** —— 三档，不碰网络、不碰运行时。
EncephalonGate decideEncephalon({
  required bool configured,
  required bool reachable,
}) {
  if (!configured) return EncephalonGate.skipped;
  if (!reachable) return EncephalonGate.failed;
  return EncephalonGate.ready;
}

/// 闸的**执行体** —— 把三档翻译成动作。
///
/// ⚠️ **返回值 ＝ 这一格要不要继续跑**（false ⇒ 调用方**必须** return）
///   ⇒ ⇒ 「跳过」这一档**不许**悄悄把测试体跑下去。
///
/// ⚠️ **onSkip 是给判据用的缝**（默认＝ markTestSkipped）⇒ ⇒ 判据能钉
///   「跳过那一档**真的**通知了、而且这一格**不跑**」⇒ ⇒ 而**不许**拿它
///   改行为（默认那一份就是产品行为）。
bool gateEncephalon({
  required bool configured,
  required bool reachable,
  required String url,
  void Function(String reason)? onSkip,
}) {
  switch (decideEncephalon(configured: configured, reachable: reachable)) {
    case EncephalonGate.skipped:
      (onSkip ?? markTestSkipped)(encephalonNotConfiguredReason);
      return false;
    case EncephalonGate.failed:
      // ⚠️ `fail` 返回 **Never** ⇒ ⇒ 后面**不许**再写 `return false`
      //    （那是**死代码** ⇒ ⇒ analyzer 会报 dead_code）。
      fail(encephalonUnreachableReason(url));
    case EncephalonGate.ready:
      return true;
  }
}

/// 闸的**便捷包装**（六个文件共用这一行）⇒ ⇒ 判据仍只在 gateEncephalon 一处。
Future<bool> requireEncephalonReachable(String url, {void Function(String reason)? onSkip}) async {
  return gateEncephalon(
    configured: encephalonEndpointConfigured,
    reachable: await encephalonReachable(),
    url: url,
    onSkip: onSkip,
  );
}
