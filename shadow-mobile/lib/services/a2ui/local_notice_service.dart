import 'dart:async';

import 'package:a2ui_core/a2ui_core.dart';
import 'package:a2ui_flutter/a2ui_flutter.dart';
import 'package:a2ui_flutter/basic_catalog.dart';

import 'shadow_catalog.dart';

/// **本地通知面** —— 客户端自己当「agent」，产出一块 **A2UI v1.0** 的面。
///
/// ## 为什么是本地产的
///
/// ⚠️ **失败常常正是因为端脑不在**（「端脑没起来」「Android 内置 TTS 没
/// 初始化」⇒ ⇒ 那条路就是端脑）⇒ ⇒ 让端脑来画这条通知 ⇒ ⇒ **通知自己
/// 出不来** ⇒ ⇒ 「失败长得像成功」。⇒ ⇒ 这一块面**由客户端产**（同一套
/// 官方协议、同一套目录、同一个官方渲染器）⇒ ⇒ 端脑在不在都画得出来。
///
/// ## 它与对话里那些面**分开**
///
/// ⚠️ 对话那些面走 [A2uiAgentService] 的 processor ⇒ ⇒ 每轮对话会把上一
/// 轮的面全删掉 ⇒ ⇒ 通知面放在那儿会被清掉 ⇒ ⇒ **自己一份 processor**
/// ⇒ ⇒ 两边互不干扰（通知不会被对话清掉，对话也不会被通知顶掉）。
class LocalNoticeService {
  /// 通知面那块固定 id（一个进程里同时只有一条语音告警）。
  static const String voiceNoticeSurfaceId = 'shadow.voiceNotice';

  late final MessageProcessor<ComponentImplementation> _processor;
  final StreamController<A2uiRendererAction> _actionController =
      StreamController<A2uiRendererAction>.broadcast();

  /// **上一条消息为什么没画出来** —— 画不出来时界面要回落成纯文本
  /// ⇒ ⇒ 但**不许装成功** ⇒ ⇒ 这一格留痕。
  String? _lastError;

  LocalNoticeService() {
    _processor = MessageProcessor<ComponentImplementation>(
      // ⚠️ **目录与对话那边逐字相同**（官方基础目录 ＋ 本仓自建目录）
      // ⇒ ⇒ 同一块面在两端画出来是同一副样子。
      catalogs: <Catalog<ComponentImplementation, FunctionImplementation>>[
        basicCatalog(),
        shadowCatalog(),
      ],
      defaultVersion: A2uiProtocolVersion.v1_0,
      // ⚠️ **坏消息不许把整批带崩** ⇒ ⇒ 只报不抛（错误走 onError）。
      reportErrorsOnly: true,
      onAction: (action) {
        if (_actionController.isClosed) return;
        _actionController.add(action);
      },
      onError: (error) {
        _lastError = error.message;
      },
    );
  }

  /// 面里的按钮动作（界面层按名字决定去哪儿）。
  Stream<A2uiRendererAction> get actionStream => _actionController.stream;

  /// **上一条消息为什么没画出来**（null ⇒ 上一条画出来了）。
  String? get lastError => _lastError;

  /// **当前有几块面**（判据用：反复画不许越画越多）。
  int get surfaceCount => _processor.model.allSurfaces.length;

  /// 取一块面（渲染用）。
  SurfaceModel<ComponentImplementation>? surfaceById(String id) =>
      _processor.model.getSurface(id);

  /// **画一块面** —— 收**已经造好的消息**（信封列表，见
  /// [buildNoticeSurface]）⇒ ⇒ 同一块 id 反复画 ⇒ ⇒ **先删后建**（官方
  /// SDK 不许对同一个面重复 create）。
  ///
  /// ⚠️ **收的是「信封」，不是「组件」** —— 官方校验器把信封当组件解析
  /// ⇒ ⇒ 报「Component missing an id」⇒ ⇒ 面建不出来（失败长得像成功）。
  ///
  /// 返回**画出来没有** ⇒ ⇒ 界面拿它决定要不要回落成纯文本。
  bool show(String surfaceId, List<Map<String, Object?>> messages) {
    _lastError = null;
    final batch = <Map<String, Object?>>[
      if (_processor.model.getSurface(surfaceId) != null)
        <String, Object?>{
          'version': '1.0',
          'deleteSurface': <String, Object?>{'surfaceId': surfaceId},
        },
      ...messages,
    ];
    _processor.processMessages(batch);
    return _processor.model.getSurface(surfaceId) != null;
  }

  /// **把一块面删掉**（通知被关掉时 ⇒ ⇒ 不许留在那儿占位）。
  void clear(String surfaceId) {
    if (_processor.model.getSurface(surfaceId) == null) return;
    _processor.processMessages(<Map<String, Object?>>[
      <String, Object?>{
        'version': '1.0',
        'deleteSurface': <String, Object?>{'surfaceId': surfaceId},
      },
    ]);
  }

  /// 关掉一切。
  Future<void> dispose() async {
    await _actionController.close();
    _processor.dispose();
  }
}
