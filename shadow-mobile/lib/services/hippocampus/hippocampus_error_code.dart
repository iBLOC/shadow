/// **海马体那一族**的机器码 —— 移动端这一跳解得出来。
///
/// ⚠️⚠️ **为什么它和 `TelencephalonException` 那套不是同一个东西**（2026-12-02）：
///   · **端脑面**（`/api/telencephalon/*`）的失败体是
///     `{"error":{"code":4040,"message":"…"}}` ⇒ ⇒ **数字码**（端脑自己的码空间）；
///   · **海马体面**（`/hippocampus/*`）的失败体是
///     `{"code":"not_found","message":"…"}` ⇒ ⇒ **字符串族码**（海马体自己的）。
///   ⇒ ⇒ 两个码空间**不许互相冒充** ⇒ ⇒ 两套解析**分开放**，各自说清是哪一面。
///
/// ⚠️ **码不是文案** —— 文案会改，码是契约 ⇒ ⇒ 调用方**按族分支**。
///
/// ⚠️⚠️ **跨端两份实现**（桌面端 `hippocampusErrorCode.ts` 有一份同族表）
///   ⇒ ⇒ 桌面端与移动端**各有一份** ⇒ ⇒ **不许没有尺子**
///   ⇒ ⇒ 跨端一致性由父仓 ⟪S18⟫ 判据**逐字钉住**（两份表漂了 ⇒ ⇒ 闸红）
///   ⇒ ⇒ 通形:**同一张表两份实现** ⇒ ⇒ 必须有一道尺子盯着两份一起。
library;

import 'dart:convert';

import '../../utils/failure_kind.dart';

/// 从海马体的错误体里解出那枚**族码**。
///
/// ⚠️ 解不出就返回 `null` ⇒ ⇒ **不许编**一枚 ⇒ ⇒
///    「没有机器码」与「机器码是空串」是**两件事**。
/// ⚠️ 老形状也认：`{"error":"<纯文本>"}` ⇒ ⇒ 解不出 ⇒ ⇒ `null`
/// ⇒ ⇒ 那不是失败，是「这台大脑还没升级」。
String? parseHippocampusErrorCode(String body) {
  if (body.isEmpty) return null;
  Object? parsed;
  try {
    parsed = jsonDecode(body);
  } catch (_) {
    return null;
  }
  if (parsed is! Map) return null;
  final Object? code = parsed['code'];
  if (code is! String || code.isEmpty) return null;
  return code;
}

/// 界面那一格：**族** ⇒ ⇒ 「没有」「没配」「不成立」「重了」「坏了」不是一件事。
///
/// ⚠️ 族码表与海马体 core 的 `ErrorCode::as_str()` **逐字一致**（那是一张表，
///    只此一份）⇒ ⇒ 这里**不抄第二张码表**，只把族**归类**给界面。
///
/// ⚠️ **族是跨面共用的**（记忆／任务／人格／会话）⇒ ⇒ 用 `FailureKind`
///    （`lib/utils/failure_kind.dart`）⇒ ⇒ 那个文件里**只有一份族**。

/// 族码 ⇒ 界面那一格。解不出／不认识 ⇒ ⇒ `unknown`（「读不到」，不撒谎）。
///
/// ⚠️⚠️ **这张表与桌面端那张必须逐字一致** ⇒ ⇒ 父仓 ⟪S18⟫ 判据钉住
///    （改一边、另一边还在 ⇒ ⇒ 变异打掉其中一份**测不出来** ⇒ ⇒ 尺子钝了
///    没人知道 ⇒ ⇒ 所以要有尺子盯着两份一起）。
/// ⚠️⚠️ **没有码 ⇒ ⇒ 没有族**（守卫**下沉**到这里，2026-12-02）——
///
/// 以前这道守卫在**界面层**（每个面各写一遍）⇒ ⇒ 三个面**三份实现**
/// ⇒ ⇒ 改一边、另一边还在 ⇒ ⇒ 同一族规则漂了没人知道 ⇒ ⇒
/// ⇒ 规矩：**守卫只有一处** ⇒ ⇒ 就在这里（码 ⇒ 族的那一层）。
///
/// ⚠️ **有码但不认识** ⇒ ⇒ 才是 `FailureKind.unknown`（说「读不到」，不撒谎）
/// ⇒ ⇒ 「没有机器码」与「不认识那一族」是**两件事**。
FailureKind? hippocampusFailureKind(String? code) {
  if (code == null || code.isEmpty) return null;
  switch (code) {
    case 'config_error':
      return FailureKind.notConfigured;
    case 'not_found':
    case 'blob_not_found':
      return FailureKind.notFound;
    case 'invalid_input':
    case 'blob_invalid_config':
      return FailureKind.invalidInput;
    case 'already_exists':
      return FailureKind.conflict;
    case 'storage_error':
    case 'llm_error':
    case 'embedding_error':
    case 'rerank_error':
    case 'session_error':
    case 'extraction_error':
    case 'parse_error':
    case 'blob_permission_denied':
      return FailureKind.serverError;
    default:
      return FailureKind.unknown;
  }
}
