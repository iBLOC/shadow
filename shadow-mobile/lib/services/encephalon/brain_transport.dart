import 'dart:io';

/// **传输层失败那一族** —— 连接**本身**断了，**不是**大脑回的判决。
///
/// ⚠️ **为什么要单列一族** —— 大脑回了 4xx／5xx 那是**判决** ⇒ ⇒ 重试没有
/// 意义（重试还是那个判决）⇒ ⇒ 那一族**不许重试**；而这一族是**连接断了**
/// （对端复位／写不进去／应答没到）⇒ ⇒ 换一条**新连接**再发一次就好。
///
/// ⚠️ **形状是量出来的，不是猜的**（2026-12-16 主机实测，Dart 3.13.7 的
/// `package:http` ＋ 原始 TCP 服务端）：
///   * 对端在**请求写完之前**就没了 ⇒ `ClientException` ＋ 内层
///     `SocketException`（Android／Linux 的 errno 32 ⇒ **Broken pipe**）
///     —— 用户截图里那一条逐字就是这个形状；
///   * 对端在**请求写完之后**没了 ⇒ `Connection closed before full header
///     was received`（那一族是「没等到应答」，不是「写不出去」）；
///   * 没人监听 ⇒ `Connection refused`。
/// ⇒ ⇒ 三者**形状不同** ⇒ ⇒ 判据按**这三句话**认，不按「是不是
/// `ClientException`」认（后者会把「大脑回 500」也拖进来）。
bool isBrokenConnection(Object error) {
  if (error is SocketException) return true;
  if (error is HttpException) return true;
  final text = error.toString();
  for (final marker in const <String>[
    'Broken pipe',
    'Connection reset',
    'Connection closed',
    'Connection aborted',
    'Connection refused',
    'Write failed',
    'SocketException',
    'HttpException',
  ]) {
    if (text.contains(marker)) return true;
  }
  return false;
}

/// **传输层失败**（带着原话 ＋ 「有没有重试过」）。
///
/// ⚠️ **原话必须留着** —— 排查要靠它（是哪条连接断的、断在写还是在读）。
/// ⇒ ⇒ 这一条**不许替掉**大脑那侧的判决（那是 `EncephalonException`）。
class BrainTransportException implements Exception {
  /// 出事的那条路径（脑面路径，不含主机名）。
  final String path;

  /// **原话**（socket 层的那个异常）。
  final Object cause;

  /// **有没有用新连接重试过**。
  final bool retried;

  const BrainTransportException(this.path, this.cause, {this.retried = false});

  @override
  String toString() =>
      'BrainTransportException: brain transport failure on $path'
      '${retried ? ' (retried once on a fresh connection)' : ''}: $cause';
}

/// **拉模型列表那一档的超时** —— 上游慢到没边时，界面不能永远转圈。
///
/// ⚠️ **为什么客户端也要有这一档** —— 脑侧那一档（上游超时）只在**新
/// 脑二进制**里才有 ⇒ ⇒ 手机上这一版可能还是旧的 ⇒ ⇒ 客户端这一档是
/// **当下就生效**的兜底（外层 30 秒 ＝ 脑侧 20 秒 ＋ 余量）。
const Duration providerModelsTimeout = Duration(seconds: 30);
