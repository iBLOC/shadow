import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/identity_provider.dart';
import 'package:shadow_mobile/services/pcm_audio_recorder.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/services/voiceprint_client.dart';
import 'package:shadow_mobile/widgets/settings/voiceprint_section.dart';

/// **桩身份** —— 只给 principal，不碰网络（widget 只读这一格）。
class _StubIdentity extends IdentityNotifier {
  _StubIdentity(String? principal)
      : super(TelencephalonClient(), PrefrontalClient()) {
    if (principal != null) state = state.copyWith(principal: principal);
  }
}

/// **假录音器** —— 不碰方法通道（测试里原生层不响应）。
class _FakeRecorder extends PcmAudioRecorder {
  @override
  // ⚠️ **签名必须跟产品面那个逐字一致** —— `PcmAudioRecorder.startRecording`
  // ⚠️ 有**三个**具名参数：`source`（回声取证要逐档音源）／`aec`
  // ⚠️ （回声消除）／`aecDelayFrames`（参考延后多少帧）⇒ ⇒ 假类少写一个
  // ⚠️ 具名参数 ⇒ ⇒ **覆盖不成立 ⇒ ⇒ 编译期就红**。
  //
  // ⚠️ **同一个病犯了第二次** —— 2026-12-08 为 `source` 修过一次（那次
  // ⚠️ 是「全量才抓到」）；2026-12-09 产品面为 WebRTC APM 那一刀**又**加了
  // ⚠️ `aec`／`aecDelayFrames` ⇒ ⇒ 假类**又**没跟上 ⇒ ⇒ 同一个文件
  // ⚠️ **加载期就红** ⇒ ⇒ 那一族断言**一条都没跑** ⇒ ⇒ 2026-12-10 补齐。
  Future<bool> startRecording({
    String? source,
    bool? aec,
    int? aecDelayFrames,
  }) async => true;

  @override
  Future<Uint8List?> stopRecording() async => Uint8List.fromList([1, 2, 3]);
}

/// **假客户端** —— 预设脚本化回包，并**捕获收到的 personId**。
class _FakeClient implements VoiceprintClient {
  _FakeClient({this.enrollResult, this.identifyResult, this.error});

  final VoiceprintEnrollResult? enrollResult;
  final VoiceprintIdentifyResult? identifyResult;
  final Object? error;
  String? seenPersonId;

  @override
  Future<VoiceprintEnrollResult> enroll(
    Uint8List pcm, {
    required String personId,
    String source = 'settings-enroll',
  }) async {
    seenPersonId = personId;
    if (error != null) throw error!;
    return enrollResult!;
  }

  @override
  Future<VoiceprintIdentifyResult> identify(Uint8List pcm) async {
    if (error != null) throw error!;
    return identifyResult!;
  }
}

Future<void> _pump(
  WidgetTester tester, {
  required Widget child,
  String? principal = 'principal:alice',
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        identityProvider.overrideWith((ref) => _StubIdentity(principal)),
      ],
      child: MaterialApp(
        locale: const Locale('zh'),
        supportedLocales: const [Locale('zh'), Locale('en')],
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(body: SingleChildScrollView(child: child)),
      ),
    ),
  );
  await tester.pump();
}

void main() {
  testWidgets('没建身份 ⇒ 登记钮不亮 ＋ 提示那句在', (tester) async {
    await _pump(
      tester,
      principal: null,
      child: VoiceprintSection(
        client: _FakeClient(),
        recorder: _FakeRecorder(),
      ),
    );
    expect(find.text('先在「身份」里建立账号身份，再来登记声纹'), findsOneWidget);
    final enrollButton = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, '登记声纹'),
    );
    expect(enrollButton.onPressed, isNull, reason: '没身份不许亮');
  });

  testWidgets('登记成功 ⇒ 递的是 principal ＋「共 N 条」照实说', (tester) async {
    final client = _FakeClient(
      enrollResult: const VoiceprintEnrollResult(
        personId: 'principal:alice',
        samplesForPerson: 3,
        dim: 192,
      ),
    );
    await _pump(
      tester,
      child: VoiceprintSection(client: client, recorder: _FakeRecorder()),
    );
    await tester.tap(find.text('登记声纹'));
    await tester.pump();
    await tester.tap(find.text('停止并登记'));
    await tester.pumpAndSettle();
    expect(client.seenPersonId, 'principal:alice');
    expect(find.text('登记成功 · 这个人共 3 条声纹（192 维）'), findsOneWidget);
  });

  testWidgets('确认命中且是本人 ⇒ 「是你」；灰区 ⇒ 候选那句（不冒充命中）', (tester) async {
    final client = _FakeClient(
      identifyResult: const VoiceprintIdentifyResult(
        attempted: true,
        matched: true,
        confirmed: true,
        personId: 'principal:alice',
        similarity: 0.93,
        dim: 192,
        reason: '确认命中',
      ),
    );
    await _pump(
      tester,
      child: VoiceprintSection(client: client, recorder: _FakeRecorder()),
    );
    await tester.tap(find.text('识别一下'));
    await tester.pump();
    await tester.tap(find.text('停止并识别'));
    await tester.pumpAndSettle();
    expect(find.text('是你（相似度 0.93，确认命中）'), findsOneWidget);

    // 灰区：matched 但 confirmed=false ⇒ 候选文案，**不许**说「是你」。
    final gray = _FakeClient(
      identifyResult: const VoiceprintIdentifyResult(
        attempted: true,
        matched: true,
        confirmed: false,
        personId: 'principal:bob',
        similarity: 0.75,
        dim: 192,
        reason: '候选',
      ),
    );
    await _pump(
      tester,
      child: VoiceprintSection(client: gray, recorder: _FakeRecorder()),
    );
    await tester.tap(find.text('识别一下'));
    await tester.pump();
    await tester.tap(find.text('停止并识别'));
    await tester.pumpAndSettle();
    expect(find.text('是你（相似度 0.75，确认命中）'), findsNothing);
    expect(find.text('灰区候选：principal:bob（相似度 0.75，不够格，要人确认）'),
        findsOneWidget);
  });

  testWidgets('端脑原话照贴（不许把失败画成没匹配）', (tester) async {
    final client = _FakeClient(
      error: const VoiceprintException(
        'neuron 没有 /v1/audio/speaker-embeddings 这条路由 ⇒ 这个产物没编声纹那一档',
        statusCode: 404,
      ),
    );
    await _pump(
      tester,
      child: VoiceprintSection(client: client, recorder: _FakeRecorder()),
    );
    await tester.tap(find.text('识别一下'));
    await tester.pump();
    await tester.tap(find.text('停止并识别'));
    await tester.pumpAndSettle();
    expect(
      find.textContaining('这个产物没编声纹那一档'),
      findsOneWidget,
      reason: '端脑原话要原样到界面',
    );
    expect(find.text('没匹配上 —— 这个声音可能还没登记过'), findsNothing);
  });
}
