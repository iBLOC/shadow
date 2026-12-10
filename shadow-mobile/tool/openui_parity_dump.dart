// 移动端 vendor 的 Dart 移植（ai_sdk_openui）⇒ 对拍用的规范化输出。
//
// ⚠️ **这个脚本是「尺子的一半」** —— 另一半是官方 TS 解析器
// （scripts/openui-parity/official-dump.mjs）⇒ ⇒ 两边吐同一份规范 JSON
// ⇒ ⇒ 由父仓 scripts/check-openui-port-parity.mjs 逐字对账。
//
// 用法（在 shadow-mobile 目录下）：
//   dart run tool/openui_parity_dump.dart <cases.json> <schema.json> <out.json>
import 'dart:convert';
import 'dart:io';

import 'package:ai_sdk_openui/lang_core.dart';

Object? canonValue(Object? v) {
  if (v == null) return null;
  if (v is ElementNode) return canonElement(v);
  if (v is List) return v.map(canonValue).toList();
  if (v is Map) {
    final out = <String, Object?>{};
    v.forEach((k, vv) => out['$k'] = canonValue(vv));
    return out;
  }
  if (v is num || v is String || v is bool) return v;
  return v.toString();
}

Map<String, Object?>? canonElement(ElementNode? node) {
  if (node == null) return null;
  final props = <String, Object?>{};
  node.props.forEach((k, v) => props[k] = canonValue(v));
  return {
    'typeName': node.typeName,
    'props': props,
    'partial': node.partial,
    'hasDynamicProps': node.hasDynamicProps,
    'statementId': node.statementId,
  };
}

List<String> errorCodes(List<ValidationError> errs) => errs
    .map((e) => '${e.code.wire}@${e.component}:${e.path}')
    .toList()
  ..sort();

Map<String, Object?> snapshot(ParseResult res) => {
  'rootPresent': res.root != null,
  'rootType': res.root?.typeName,
  'rootProps': res.root == null ? null : canonElement(res.root)!['props'],
  'rootPartial': res.root?.partial,
  'rootHasDynamic': res.root?.hasDynamicProps,
  'incomplete': res.meta.incomplete,
  'unresolved': (res.meta.unresolved.toList()..sort()),
  'orphaned': (res.meta.orphaned.toList()..sort()),
  'statementCount': res.meta.statementCount,
  'errorCodes': errorCodes(res.meta.errors),
};

void main(List<String> args) {
  if (args.length < 3) {
    stderr.writeln('用法：dart run tool/openui_parity_dump.dart <cases> <schema> <out>');
    exitCode = 2;
    return;
  }
  final cases = jsonDecode(File(args[0]).readAsStringSync()) as Map<String, dynamic>;
  final schema = jsonDecode(File(args[1]).readAsStringSync()) as JsonSchema;

  final oneShot = <Map<String, Object?>>[];
  final streaming = <Map<String, Object?>>[];

  for (final c in (cases['cases'] as List)) {
    final cc = c as Map<String, dynamic>;
    final id = cc['id'] as String;
    final text = cc['text'] as String;

    final one = createParser(schema, rootName: 'root').parse(text);
    oneShot.add({'id': id, ...snapshot(one)});

    final p = createStreamingParser(schema, rootName: 'root');
    final half = (text.length / 2).floor();
    p.set(text.substring(0, half));
    final res = p.set(text, complete: true);
    streaming.add({'id': id, ...snapshot(res)});
  }

  final out = <String, Object?>{
    'oneShot': oneShot,
    'streaming': streaming,
  };
  File(args[2]).writeAsStringSync(
    const JsonEncoder.withIndent('  ').convert(out),
  );
}
