import 'package:flutter/services.dart';

/// **Intent 快捷路径的动作词表** —— wire 名（**与 Kotlin 侧逐字对齐**）。
///
/// ⚠️ **为什么要写死在这一层**：模型看到的是工具名，工具名背后是动作名，
/// 动作名背后是 Android 的 Intent ⇒ ⇒ 三处一旦漂移，就是「点了 A 却做了 B」
/// ⇒ ⇒ 所以词表**只有一份**，两边各写一份但**由闸钉住**
/// （`scripts/check-mobile-intent-contract.mjs`）。
class IntentActions {
  const IntentActions._();

  /// 发一封邮件草稿（交给邮件 app，**用户自己按发送**）。
  static const String sendEmail = 'send_email';

  /// 新建一个联系人（交给通讯录 app，**用户自己按保存**）。
  static const String createContact = 'create_contact';

  /// 新建一条日历事件（交给日历 app，**用户自己按保存**）。
  static const String createCalendarEvent = 'create_calendar_event';

  /// 在地图 app 里找地方。
  static const String showOnMap = 'show_on_map';

  /// 打开系统的 Wi-Fi 设置页。
  static const String openWifiSettings = 'open_wifi_settings';

  /// 全集（与 Kotlin 侧 `IntentActionSpecs.ACTIONS` 逐字对齐）。
  static const List<String> all = <String>[
    sendEmail,
    createContact,
    createCalendarEvent,
    showOnMap,
    openWifiSettings,
  ];
}

/// **一次 Intent 动作的结论** —— 成功 / 失败，**失败必有原因**。
///
/// ⚠️ **为什么不是一个 bool**：「目标 app 没装」与「参数不对」对模型来说是
/// **两种不同的下一步**（前者换工具，后者改参数）⇒ ⇒ 混成一个 false
/// ⇒ ⇒ 模型只会盲目重试 ⇒ ⇒ 一个回合白费。
class IntentActionOutcome {
  /// 成了吗。
  final bool ok;

  /// 结论码（成功 = [IntentOutcomeCodes.ok]；失败 = 具体原因）。
  final String code;

  /// 人话说明（失败时是**为什么**）。
  final String message;

  const IntentActionOutcome({
    required this.ok,
    required this.code,
    required this.message,
  });

  /// 失败的一个结论。
  const IntentActionOutcome.failed(this.code, this.message) : ok = false;

  /// 从原生回的 Map 还原（字段名与 Kotlin 侧**一字不差**）。
  factory IntentActionOutcome.fromMap(Map<Object?, Object?> raw) {
    return IntentActionOutcome(
      ok: raw['ok'] == true,
      code: (raw['code'] as String?) ?? IntentOutcomeCodes.unknown,
      message: (raw['message'] as String?) ?? '',
    );
  }
}

/// **结论码**（与 Kotlin 侧**逐字对齐**）。
///
/// ⚠️ ⚠️ **「通道不在」绝不能算成功** —— 原生桥没装（单测 / 裁剪版）
/// ⇒ ⇒ 动作**根本没发生** ⇒ ⇒ 回成功 = 「谎报执行」。
class IntentOutcomeCodes {
  const IntentOutcomeCodes._();

  /// 成功（**只代表「已转交」**，不代表目标 app 里已经保存/发送）。
  static const String ok = 'ok';

  /// 参数不合法（模型给错了）。
  static const String badArgs = 'bad_args';

  /// 动作名不认识。
  static const String unknownAction = 'unknown_action';

  /// **这台手机上没有能接这个动作的 app**（目标 app 没装）。
  static const String noActivity = 'no_activity';

  /// 启 Activity 失败（别的原因）。
  static const String startFailed = 'start_failed';

  /// 原生桥不在（通道没装 / 版本对不上）。
  static const String bridgeUnavailable = 'bridge_unavailable';

  /// 原生回了一个看不懂的形状。
  static const String unknown = 'unknown';
}

/// **Intent 快捷路径那一层** —— 工具层只认它，不认实现。
///
/// ⚠️ **为什么要这一层**（与 [AccessibilityOps] 同一个理由）：工具层若直接调
/// 静态的 MethodChannel，单测就只能拿到「通道不在 ⇒ 失败」⇒ ⇒ **测不到**
/// 「真的转交了」那条正路径 ⇒ ⇒ 等于把最要紧的那一半钉不住。
/// ⇒ ⇒ 这里抽一层 ⇒ ⇒ 生产走真机、单测塞假的。
abstract class IntentOps {
  const IntentOps();

  /// 执行一个动作。
  ///
  /// ⚠️ **失败不许抛异常** ⇒ ⇒ 统一回 [IntentActionOutcome]
  /// ⇒ ⇒ 调用方（工具层）决定怎么把它变成给模型看的失败。
  Future<IntentActionOutcome> perform(
    String action,
    Map<String, dynamic> params,
  );
}

/// **真机实现** —— 走 Kotlin 侧 [IntentActionBridge]。
class PlatformIntentOps implements IntentOps {
  const PlatformIntentOps();

  /// 通道名（**与 MainActivity 的常量逐字对齐**）。
  static const MethodChannel channel = MethodChannel(
    'com.ibloc.shadow/intent_actions',
  );

  @override
  Future<IntentActionOutcome> perform(
    String action,
    Map<String, dynamic> params,
  ) async {
    try {
      final raw = await channel.invokeMapMethod<Object?, Object?>(
        'performAction',
        <String, dynamic>{'action': action, 'params': params},
      );
      if (raw == null) {
        return const IntentActionOutcome.failed(
          IntentOutcomeCodes.unknown,
          'the intent bridge answered nothing',
        );
      }
      return IntentActionOutcome.fromMap(raw);
    } on MissingPluginException {
      // ⚠️ 原生桥没装 ⇒ ⇒ 动作**没发生** ⇒ ⇒ **明确失败**（不假装成功）。
      return const IntentActionOutcome.failed(
        IntentOutcomeCodes.bridgeUnavailable,
        'the intent bridge is not available in this build',
      );
    } on PlatformException catch (e) {
      return IntentActionOutcome.failed(
        e.code,
        e.message ?? 'the intent action failed',
      );
    }
  }
}
