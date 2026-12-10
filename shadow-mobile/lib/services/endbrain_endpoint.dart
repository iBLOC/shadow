/// 端脑面（brain surface）的地址 —— **单一事实源**。
///
/// ⚠️ **为什么这里没有「默认端口」**（2026-12-10，桌面端随机端口那一刀）：
///
/// 桌面端那张面（桌面脑面）改成**随机端口** —— Rust 侧绑 `127.0.0.1:0`，
/// 取 `listener.local_addr()` 的**真实端口** ⇒ ⇒ 那个端口**运行时才知道**
/// ⇒ ⇒ 移动端**不许**把任何固定端口当桌面脑面的默认 ⇒ ⇒
/// 「还没配」就是**真的没配**（[unconfiguredEndpoint]）⇒ ⇒ **不许**静默
/// 兜底到任何端口（那会让「连不上」长得像「连上了别的东西」）。
///
/// ⚠️ **移动端自己的嵌入式端脑面**从来就是**随机端口**
/// （JNI `nativeGetAgentPort` → `EncephalonMobileService.start()` →
/// `takeOverByAgentSurface()`）⇒ ⇒ 那条既有流程**不重做**，也不受这里影响。
///
/// ⚠️ **桌面端那一刀已在同一分支提交**（3f4f30f7，**未推远端**） —— 这一面（移动端）已经不再假设固定端口，
///    但「桌面端运行时把真实端口报上来」那一条**还没落地** ⇒ ⇒ 在那之前
///    「跨设备续接」只能靠**用户手填** `host:port`。
library;

/// 「端脑面还没配」—— **空串**，不是任何端口。
///
/// ⚠️ 空串 = 「没配」⇒ ⇒ 拼地址的那一格必须**先判它** ⇒ ⇒ 判不过就
///    **报错**（不许拼出 `/api/...` 这种相对 URI —— 那会让失败长得像
///    「连接错误」，很难诊断）。
const String unconfiguredEndpoint = '';

/// 「这个地址配了没有」。
bool isEndpointConfigured(String? url) =>
    url != null && url.trim().isNotEmpty;

/// 端口的合法区间（TCP）。
const int minPort = 1;
const int maxPort = 65535;

/// `host:port` —— 解析结果（**成功才有值**）。
class EndpointAddress {
  final String host;
  final int port;

  const EndpointAddress({required this.host, required this.port});

  /// `host:port`（peer 的 id / 显示形状）。
  String get hostPort => '$host:$port';

  /// `http://host:port` —— 探活 URL。
  String get httpUrl => 'http://$host:$port';

  @override
  String toString() => hostPort;
}

/// 解析 `host:port` —— **非法就返回 null**（**不兜底任何端口**）。
///
/// ⚠️ **空 / 非数字 / 越界 ⇒ ⇒ null** ⇒ ⇒ 由调用方给**用户可见提示**
///    （不许静默吞掉 —— 静默兜底会让用户以为连上了别的东西）。
///
/// ⚠️ 也接受 `http://host:port` / `https://host:port`（用户可能整个粘进来）。
EndpointAddress? parseHostPort(String input) {
  final raw = input.trim();
  if (raw.isEmpty) return null;

  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    final uri = Uri.tryParse(raw);
    if (uri == null) return null;
    if (uri.host.isEmpty) return null;
    if (!uri.hasPort) return null;
    final port = uri.port;
    if (port < minPort || port > maxPort) return null;
    return EndpointAddress(host: uri.host, port: port);
  }

  final parts = raw.split(':');
  if (parts.length != 2) return null;
  final host = parts[0].trim();
  final portText = parts[1].trim();
  if (host.isEmpty || portText.isEmpty) return null;
  final port = int.tryParse(portText);
  if (port == null || port < minPort || port > maxPort) return null;
  return EndpointAddress(host: host, port: port);
}

/// 从一个**完整 URL** 里取出 `host` / `port`（端脑面报上来的地址用）。
///
/// ⚠️ 取不到就返回 null —— **不许**拿默认端口补齐（那个端口运行时才知道）。
EndpointAddress? hostPortOfUrl(String? url) {
  if (!isEndpointConfigured(url)) return null;
  final uri = Uri.tryParse(url!.trim());
  if (uri == null || uri.host.isEmpty) return null;
  if (!uri.hasPort) return null;
  final port = uri.port;
  if (port < minPort || port > maxPort) return null;
  return EndpointAddress(host: uri.host, port: port);
}

/// 「端脑面还没配」时给**用户/调用方**看的一句话（**短** —— 它会被塞进
/// 既有那枚**横幅**里当参数用 ⇒ ⇒ 太长会把横幅撑高 ⇒ ⇒ 布局回归）。
///
/// ⚠️ **技术细节在注释与日志里**（`ErrorReporter` 记的是整个异常对象）
///    ⇒ ⇒ 这一句只负责**说清是「没配」**，不负责解释为什么。
const String endpointNotConfiguredMessage = 'endpoint not configured';

/// 端脑方言那一族的**本地**错误体（「没配」这一跳是**客户端自己**判的，
/// 不是端脑回的）。
///
/// ⚠️ **为什么客户端自己造这个体**：族码是**契约**（界面按族分支，不读
///    文案）⇒ ⇒ 「没配」必须归到 `notConfigured` 那一族 ⇒ ⇒ 而族码
///    只从**错误体**派生 ⇒ ⇒ 形状与端脑的规范错误体**逐字同款**
///    （`{"error":{"code":5030,…}}`）⇒ ⇒ 派生走**同一条**通路。
/// ⚠️ **5030 = `config_error`** —— 与端脑自己的族映表一致
///    （`telencephalonFailureKind`：5030 ⇒ `FailureKind.notConfigured`）。
const String endpointNotConfiguredBody =
    '{"error":{"code":5030,"message":"endpoint not configured"}}';

/// 海马体那一族的**本地**错误体（「没配」这一跳，形状同款）。
///
/// ⚠️ `{"code":"config_error"}` ⇒ ⇒ `hippocampusFailureKind` ⇒
///    `FailureKind.notConfigured` ⇒ ⇒ 界面显示「没配」而不是「读不到」。
const String endpointNotConfiguredBodyHippocampus =
    '{"code":"config_error","message":"endpoint not configured"}';
