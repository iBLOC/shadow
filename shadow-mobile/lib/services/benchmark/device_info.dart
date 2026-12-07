/// **本机设备信息**（画像里那一格 "device"）—— 一处实现，两处共用。
///
/// ## 为什么抽出来
///
/// 画像（`shadow.device-model-profile/1`）有两个生产者：
/// · **端脑档**（`device_benchmark.dart`）—— 评估端脑真跑得起来的模型；
/// · **MNN 档**（`mnn_runtime.dart` 的评估器）—— 评估 MNN 格式模型。
///
/// ⇒ ⇒ 两边读的是**同一批系统属性**（`getprop`）⇒ ⇒ 同一套口径就该
/// **只有一份实现** ⇒ ⇒ 否则「这台机器叫什么」会有两个答案，画像对不上。
library;

import 'dart:io';

/// 读一批系统属性，组装画像里的 `device{}`。
///
/// ⚠️ **读不到就留占位，不许抛** —— 一份设备字段是 unknown 的画像**仍然
/// 可用**，一份缺 device 的画像**不可用**（推荐脚本按 schema 校验）。
Future<Map<String, dynamic>> deviceInfo() async {
  Map<String, dynamic> info = <String, dynamic>{
    'id': 'unknown',
    'model': 'unknown',
    'soc': 'unknown',
    'abi': 'unknown',
  };
  try {
    final release = await readSystemProperty('ro.build.version.release');
    final model = await readSystemProperty('ro.product.model');
    final brand = await readSystemProperty('ro.product.brand');
    final soc = await readSystemProperty('ro.board.platform');
    final abi = await readSystemProperty('ro.product.cpu.abi');
    info = <String, dynamic>{
      'id': model,
      'model': model,
      if (brand.isNotEmpty) 'brand': brand,
      'soc': soc,
      'abi': abi,
      'note': 'Android $release',
    };
  } catch (_) {
    // Keep the placeholder: a profile with unknown device fields is still
    // usable, a missing one is not.
  }
  return info;
}

/// 读一个系统属性（`getprop <key>`）。
///
/// ⚠️ 读不到 ⇒ **空串**（不是抛）—— 调用方自己判「有没有」。
Future<String> readSystemProperty(String key) async {
  final result = await Process.run('getprop', <String>[key]);
  return (result.stdout as String).trim();
}
