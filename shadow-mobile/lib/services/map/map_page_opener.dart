import 'amap_uri.dart';

/// **打开内置地图页** —— 工具层与界面层之间的那一根线。
///
/// ## 为什么是「注册」而不是直接 import 路由
///
/// 工具注册表在 `providers/chat_provider.dart` 里被构造，而路由
/// `router/app_router.dart` 又 import 了 `chat_provider.dart`
/// ⇒ ⇒ 让工具层直接 import 路由就是**一个环**。
/// ⇒ ⇒ 这里只留一个函数指针：`main.dart` 在起 App 之前把
/// 「真的去 push 地图页」那一下注册进来。
///
/// ⚠️ **没注册 ≠ 成功**：`openMapPage` 在没注册时**响亮抛**
/// ⇒ ⇒ 工具失败得清清楚楚，绝不假装「已经打开了」。
typedef MapPageOpener = Future<void> Function(MapRequest request);

MapPageOpener? _opener;

/// 注册（或清空）地图页的打开方式。
///
/// ⚠️ 传 `null` 是**断开**（单测之间互不影响）。
void registerMapPageOpener(MapPageOpener? opener) {
  _opener = opener;
}

/// 这个 build 里有没有接过地图页。
bool get hasMapPageOpener => _opener != null;

/// 打开地图页 —— **没接线就抛**，不静默。
Future<void> openMapPage(MapRequest request) {
  final opener = _opener;
  if (opener == null) {
    throw StateError(
      'the map page is not wired in this build — refusing to pretend it opened',
    );
  }
  return opener(request);
}
