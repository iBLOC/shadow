import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/providers/model_metadata_provider.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/screens/model_management_screen.dart';
import 'package:shadow_mobile/services/database/app_settings.dart';
import 'package:shadow_mobile/services/database/model_metadata.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'test_helper.dart';

/// **本地模型页**的 widget 测试（2026-12-04 重做刀）。
///
/// 用户逐字：「重构本地模型页面作为卡片列表只展示本地已经成功下载的
/// 模型和下载中的模型 支持的模型通过下载按钮展开卡片列表抽屉用户点击
/// 下载按钮下载」⇒ ⇒ 这一组钉四件事：
/// ① 页面叫「Local models」（不再是一把抓的「模型」目录页）；
/// ② **只**展示「盘上真有」与「下载中」—— 云供应商的模型**不许**出现在
///    这页（负控：listProviders 给了云供应商，它的模型不许出现）；
/// ③ 云端引导卡（跳供应商页的那张）**退场**；
/// ④ 下载中的任务有进度卡，跑完 ⇒ 默认参数落盘 ＋ ASR 自动注册 ＋
///    卡片翻到「已下载」段。
void main() {
  testSetup();

  const channel = MethodChannel('com.ibloc.shadow/encephalon_runtime');

  setUp(() {
    // 页面顶上的状态条看的是**嵌入式大脑**的运行态。
    //
    // 这里把 native 那边报成「已经在跑」⇒ provider 的 `_init()` 直接
    // 早退，**不会**去调 `start()`（也就不会进 2s/4s 的重试退避，
    // 更不会去等数据库 —— 那两样在 widget 测试的 fake-async 区里
    // 会把 `pumpAndSettle` 拖死）。
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          switch (call.method) {
            case 'getStatus':
              return {
                'running': true,
                'port': 41234,
                'agentPort': 41235,
                'healthy': true,
              };
            case 'setLlmProvider':
              return true;
          }
          return null;
        });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  Future<void> pumpModels(
    WidgetTester tester, {
    EncephalonClient? client,
    ModelMetadataRepository? metadata,
    bool settle = true,
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          // ⚠️ 大脑供应商目录直读大脑 ⇒ 注入空目录：启动链不再真发 HTTP
          // （fake-async 里 socket 的 Timer 会挂到测试结束，
          // `!timersPending` 直接红）。
          brainProviderOptionsProvider.overrideWith(
            (ref) => Future.value(const <BrainModelOption>[]),
          ),
          // 设置仓储换内存版 —— 真库的读是真实文件 I/O，fake-async 里
          // 永远不会完成。
          appSettingsRepositoryProvider.overrideWithValue(_FakeAppSettings()),
          // 大脑 client 换假的 —— 页面只打 neuron 目录 ＋ 任务面。
          encephalonClientProvider.overrideWithValue(
            client ?? _FakeEncephalonClient(),
          ),
          // ⚠️⚠️ 模型元数据仓储换内存版 —— 真库（SQLite）的读是**真实
          // 文件 I/O**，fake-async 区里**永远不会完成** ⇒ pending 句柄挂
          // 到测试结束 ⇒ `!timersPending` 直接红（下载完成侧效那一格会
          // 真的写它，所以这一格必须有）。
          modelMetadataRepositoryProvider.overrideWithValue(
            metadata ?? _FakeModelMetadata(),
          ),
        ],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: const [Locale('en')],
          locale: const Locale('en'),
          home: const ModelManagementScreen(),
        ),
      ),
    );
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      // ⚠️ 有活动任务的测试**不许** pumpAndSettle —— 它一拍一拍推进假
      // 时钟，轮询的 2 秒间隔在夹具还没被断言前就跑完了（tick 已把任务
      // 翻到终态 ⇒ 断言「下载中」那一刻找的是已完成的世界）。这里只
      // 放两拍：一拍放行 initState 微任务（load），一拍渲染它的结果。
      await tester.pump();
      await tester.pump();
    }
  }

  group('ModelsScreen Widget Tests', () {
    testWidgets('renders model management screen with scaffold', (
      WidgetTester tester,
    ) async {
      await pumpModels(tester);

      expect(find.byType(Scaffold), findsOneWidget);
    });

    testWidgets('页面叫「Local models」（能力模型改为本地模型）', (
      WidgetTester tester,
    ) async {
      await pumpModels(tester);

      expect(find.text('Local models'), findsOneWidget);
    });

    testWidgets('不再有两个 tab 的旧布局', (WidgetTester tester) async {
      await pumpModels(tester);

      // 以前是两个 tab：「本地模型」/「模型商店」。
      expect(find.byType(TabBar), findsNothing);
    });

    testWidgets('云端引导卡退场 —— 这页不再往供应商页跳转', (
      WidgetTester tester,
    ) async {
      final client = _FakeEncephalonClient();
      await pumpModels(tester, client: client);

      // 负控：假 client 明明给了**云供应商**（带一个云模型）——
      // 它的任何痕迹都不许出现在这页（本地模型页只看盘上与下载中）。
      expect(find.text('DeepSeek Cloud'), findsNothing);
      expect(find.text('deepseek-chat'), findsNothing);
      expect(find.textContaining('providers'), findsNothing);
      // 云端引导卡的那朵云图标也不许回来。
      expect(find.byIcon(Icons.cloud_outlined), findsNothing);
    });

    testWidgets('已下载的本地模型是卡片（绿勾 ＋ 删除），云模型不在场', (
      WidgetTester tester,
    ) async {
      final client = _FakeEncephalonClient();
      await pumpModels(tester, client: client);

      // 盘上真有的那枚（available=true）⇒ 卡片 ＋ 绿勾。
      expect(find.text('sensevoice-small'), findsOneWidget);
      expect(find.byIcon(Icons.check_circle), findsOneWidget);
      expect(find.text('Delete'), findsOneWidget);
      // 未下载的目录条目**不许**出现在这页（它们住在下载抽屉里）。
      expect(find.text('qwen3-0.6b'), findsNothing);
    });

    testWidgets('下载中的任务有进度卡；跑完 ⇒ 落盘默认参数 ＋ 注册 ASR ＋ 卡片翻到已下载段', (
      WidgetTester tester,
    ) async {
      final metadata = _FakeModelMetadata();
      final client = _FakePullClient();
      await pumpModels(tester, client: client, metadata: metadata, settle: false);

      // 任务在跑 ⇒ 「Downloading」段 ＋ 进度条；这条**不许**同时出现在
      // 「Downloaded」段（重下中的那枚归下载中）。
      expect(find.text('Downloading'), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      expect(find.text('Downloaded'), findsNothing);

      // 轮询一拍（notifier 的表 ≈2 秒）—— 任务翻到 completed。
      await tester.pump(const Duration(milliseconds: 2100));
      // 再放一拍：确认轮询已经停表（没有活动任务 ⇒ 不许留 pending timer）。
      await tester.pump(const Duration(milliseconds: 2100));

      // ⚠️ 完成侧效：默认参数落盘 ＋ ASR 引擎自动注册（目录条目带了
      // asr 能力词 ＋ engine_impl）。
      expect(metadata.rows.containsKey('sensevoice-small'), isTrue,
          reason: '下载成功 ⇒ 出厂默认参数要自动落 model_metadata');
      expect(client.registerCalls, ['asr/sensevoice-small@candle'],
          reason: 'ASR 条目下载完 ⇒ 自动注册（engine 用目录自报的 engine_impl）');

      // 卡片翻段：进度条没了，绿勾 ＋ 已下载段在场。
      expect(find.byType(LinearProgressIndicator), findsNothing);
      expect(find.text('Downloading'), findsNothing);
      expect(find.text('Downloaded'), findsOneWidget);
      expect(find.byIcon(Icons.check_circle), findsOneWidget);
    });

    testWidgets('状态条显示的是大脑运行时，不是本地引擎', (
      WidgetTester tester,
    ) async {
      await pumpModels(tester);

      // 以前那根条显示的是本地 LiteRT 引擎的状态 ⇒ `isLitertReady` 恒假
      // ⇒ 永远显示「引擎未运行」。
      expect(find.text('Engine not running'), findsNothing);
      expect(find.text('Engine running'), findsNothing);
      // 现在显示大脑运行时（native 那边报的是 running）。
      // ⚠️ 2026-11-07 刀三：入口文案「嵌入式大脑」改名「大脑运行时」，
      // 状态条跟着键走 ⇒ 断言钉新值。
      expect(find.text('Brain Runtime'), findsOneWidget);
      expect(find.text('Running'), findsOneWidget);
    });
  });
}

/// 空任务面的大脑假 client —— 本地模型页打的两张脸（neuron 目录 ＋ 任务
/// 面）都在这里桩死，其余**不该**被本页触到（listProviders 只为负控
/// 存在：云模型不许出现在这页）。
class _FakeEncephalonClient extends EncephalonClient {
  _FakeEncephalonClient()
      : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<List<RegisteredProvider>> listProviders() async => [
        const RegisteredProvider(
          id: 'p1',
          name: 'DeepSeek Cloud',
          baseUrl: 'https://api.deepseek.com/v1',
          apiStandard: 'openai',
          enabled: true,
          models: [
            RegisteredModel(
              id: 'deepseek-chat',
              name: 'deepseek-chat',
              capability: 'llm',
            ),
          ],
        ),
      ];

  @override
  Future<List<NeuronCatalogEntry>> neuronCatalog() async => const [
        // 盘上真有的那枚（available=true ＋ 非零字节 ⇒ isOnDisk）。
        NeuronCatalogEntry(
          id: 'asr/sensevoice-small',
          engine: 'asr',
          available: true,
          sizeBytes: 123456,
          fileCount: 3,
          defaultRepo: 'modelscope:owner/sensevoice',
          engineImpl: 'candle',
          source: 'modelscope',
          capabilities: ['asr'],
        ),
        // 目录里有、还没下载的 —— 只住在下载抽屉里，这页**不许**出现。
        NeuronCatalogEntry(
          id: 'llm/qwen3-0.6b',
          engine: 'llm',
          engineImpl: 'candle',
          source: 'modelscope',
          available: false,
          defaultRepo: 'modelscope:Qwen/Qwen3-0.6B',
          capabilities: ['llm'],
        ),
      ];

  @override
  Future<List<NeuronSupportedEntry>> neuronSupported() async =>
      const <NeuronSupportedEntry>[];

  @override
  Future<List<NeuronPullJob>> neuronPullJobs() async => const [];

  @override
  Future<List<NativeLobeInfo>> listNativeLobes() async => const [
        NativeLobeInfo(
          name: 'temporal',
          openaiBaseUrl: 'http://127.0.0.1:1',
        ),
        NativeLobeInfo(
          name: 'prefrontal',
          openaiBaseUrl: 'http://127.0.0.1:1',
        ),
        NativeLobeInfo(
          name: 'parietal',
          openaiBaseUrl: 'http://127.0.0.1:1',
        ),
      ];

  @override
  Future<Map<String, dynamic>> applyLobeModels({
    required String? defaultModel,
    required Map<String, String?> lobeModels,
    List<Map<String, String>> providers = const [],
  }) async {
    return {
      'default_model': defaultModel,
      'applied': lobeModels,
    };
  }
}

/// **会翻面的**假 client —— 首拍任务在跑，此后一律 completed；注册面
/// 记调用（完成侧效的判据就在这上面）。
class _FakePullClient extends _FakeEncephalonClient {
  int _jobsCalls = 0;
  final List<String> registerCalls = <String>[];

  @override
  Future<List<NeuronPullJob>> neuronPullJobs() async {
    _jobsCalls += 1;
    const reference = 'modelscope:owner/sensevoice';
    if (_jobsCalls == 1) {
      return const [
        NeuronPullJob(
          jobId: 'j1',
          status: 'in_progress',
          reference: reference,
          engine: 'asr',
          bytesDownloaded: 100,
          totalBytes: 200,
        ),
      ];
    }
    return const [
      NeuronPullJob(
        jobId: 'j1',
        status: 'completed',
        reference: reference,
        engine: 'asr',
        bytesDownloaded: 200,
        totalBytes: 200,
      ),
    ];
  }

  @override
  Future<void> neuronRegisterModel({
    required String capability,
    required String modelId,
    required String engine,
    String? pathOrRepo,
  }) async {
    registerCalls.add('$capability/$modelId@$engine');
  }
}

/// 内存版的模型元数据仓储 —— 真库（SQLite）的读是**真实文件 I/O**，
/// fake-async 区里**永远不会完成** ⇒ ⇒ pending 句柄挂到测试结束 ⇒ ⇒
/// `!timersPending` 直接红（与下面 `_FakeAppSettings` 同一个道理）。
class _FakeModelMetadata implements ModelMetadataRepository {
  final Map<String, ModelMetadata> rows = {};

  @override
  Future<ModelMetadata?> get(String modelId) async => rows[modelId];

  @override
  Future<Map<String, ModelMetadata>> getAll() async => Map.of(rows);

  @override
  Future<void> put(ModelMetadata metadata) async {
    rows[metadata.modelId] = metadata;
  }

  @override
  Future<void> delete(String modelId) async {
    rows.remove(modelId);
  }
}

/// 内存版的 App 设置仓储（真库的读是真实文件 I/O，fake-async 里
/// 永远不会完成）。
class _FakeAppSettings implements AppSettingsRepository {
  final Map<String, String> values = {};

  @override
  Future<String?> get(String key) async => values[key];

  @override
  Future<void> set(String key, String value) async {
    values[key] = value;
  }

  @override
  Future<void> remove(String key) async {
    values.remove(key);
  }
}
