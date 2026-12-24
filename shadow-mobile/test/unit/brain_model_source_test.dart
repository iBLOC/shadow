import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';

/// 「大脑模型来源」的解析规则（2026-11-06「大脑是唯一数据源」刀）。
///
/// 数据源 = **大脑的供应商目录**（`GET /models/providers` 的读视图，
/// 不带 key）；路由 payload 的 providers 条目**不带 api_key** —— 大脑
/// 按 id 从自己的商店解析。这条规则决定大脑启动时用哪个 LLM 上游：
/// - **本地 neuron 权重** —— 不注册远端引擎；
/// - **云端供应商** —— 注册一条远端引擎，叶区按那个模型 id 去请求。
void main() {
  /// 大脑目录里的一条供应商（默认 = 一条可对话的 DeepSeek 形状）。
  RegisteredProvider provider({
    String id = 'deepseek',
    String name = 'DeepSeek',
    String baseUrl = 'https://api.deepseek.com/v1',
    String? selectedModel = 'deepseek-chat',
    List<RegisteredModel> models = const [
      RegisteredModel(
        id: 'deepseek-chat',
        name: 'DeepSeek Chat',
        capability: 'llm',
      ),
    ],
    bool builtin = false,
  }) {
    return RegisteredProvider(
      id: id,
      name: name,
      baseUrl: baseUrl,
      apiStandard: 'openai',
      enabled: true,
      selectedModel: selectedModel,
      models: models,
      builtin: builtin,
    );
  }

  /// 本地（neuron 权重）候选面 —— **已注册**的那一枚（注册表里的裸名）。
  ///
  /// ⚠️ 这一份放在 main() 里 ⇒ 别的组也能用（「本地按枚选」那一组
  /// 自己有一个同名的小helper，组内那个优先）。
  List<BrainModelOption> localOptions(String id) {
    return usableLocalChatOptions(
      [
        NeuronRegisteredModel(
          capability: 'llm',
          modelId: id,
          engine: 'candle',
        ),
      ],
      const [],
    );
  }

  group('usableBrainOptions（大脑目录 → 可对话选项）', () {
    test('正常供应商在列，视图带 id/模型/地址', () {
      final options = usableBrainOptions([provider()]);
      expect(options, hasLength(1));
      expect(options.first.id, 'deepseek');
      expect(options.first.model, 'deepseek-chat');
      expect(options.first.baseUrl, 'https://api.deepseek.com/v1');
    });

    test('内置条目（neuron）不进 —— 本地权重在大脑页是独立选项', () {
      final options = usableBrainOptions([
        provider(id: 'neuron', name: 'neuron', builtin: true),
      ]);
      expect(options, isEmpty);
    });

    test('⚠️ 没选模型 ⇒ 回退第一条能对话的（2026-12-03 mimo 那一刀）', () {
      final options = usableBrainOptions([provider(selectedModel: null)]);
      expect(options, hasLength(1));
      expect(options.first.model, 'deepseek-chat',
          reason: '路由下发链发显式 model id，不依赖 selected_model');
      expect(options.first.chatCategory, ModelChatCategory.text);
    });

    test('⚠️ 没选模型且目录里没有能对话的 ⇒ 不给（没有可发的 model id）', () {
      final options = usableBrainOptions([
        provider(
          selectedModel: null,
          models: const [
            RegisteredModel(id: 'tts-1', name: 'TTS', capability: 'tts'),
          ],
        ),
      ]);
      expect(options, isEmpty,
          reason: '目录里一条能对话的都没有 ⇒ 没有可发的 model id，失败不许长得像成功');
    });

    test('⚠️ 选中的是 tts、但还有能对话的 ⇒ 回退那条', () {
      final mixed = provider(
        id: 'ds-mixed',
        selectedModel: 'tts-1',
        models: const [
          RegisteredModel(id: 'tts-1', name: 'TTS', capability: 'tts'),
          RegisteredModel(id: 'deepseek-chat', name: 'Chat', capability: 'llm'),
        ],
      );
      final options = usableBrainOptions([mixed]);
      expect(options, hasLength(1));
      expect(options.first.model, 'deepseek-chat');
      expect(options.first.chatCategory, ModelChatCategory.text);
    });

    test('选中那条的标注未知（目录没回模型列表）⇒ 仍给，按文本处理', () {
      final options = usableBrainOptions([
        provider(selectedModel: 'my-model', models: const []),
      ]);
      expect(options, hasLength(1),
          reason: '用户明确选过这条 ⇒ 不藏');
      expect(options.first.model, 'my-model');
      expect(options.first.chatCategory, ModelChatCategory.text);
    });

    test('缺地址 ⇒ 不给（失败长得像成功要避免）', () {
      expect(usableBrainOptions([provider(baseUrl: '')]), isEmpty);
    });

    test('⚠️ 选中 tts 且目录里只有 tts ⇒ 不给', () {
      final tts = provider(
        id: 'ds-tts',
        selectedModel: 'tts-1',
        models: const [
          RegisteredModel(id: 'tts-1', name: 'TTS', capability: 'tts'),
        ],
      );
      expect(
        usableBrainOptions([tts]),
        isEmpty,
        reason: '把 tts 端点当 chat 端点打的引擎，本就不该注册进 llm 派发表',
      );
    });

    // ── 2026-12-03 真机 5030 那一刀（slm 词义错位）──────────────────

    test('⚠️ slm 形态（吃音频）不是文本对话候选 —— 真机那格的中毒形状', () {
      // 与真机那份小米供应商同形：selected_model = mimo-v2.5-asr，
      // 出厂判据给的形态是 slm（synapse 词表：slm ＝ 吃音频）。
      // 以前 slm 被当成「纯文本」放行 ⇒ ASR 模型混进对话候选
      // ⇒ 拿语音模型发 chat（上游 400：ASR request requires input_audio）。
      final asr = provider(
        id: 'xiaomi',
        selectedModel: 'mimo-v2.5-asr',
        models: const [
          RegisteredModel(
            id: 'mimo-v2.5-asr',
            name: 'MiMo ASR',
            capability: 'asr',
            inputModalities: ['audio'],
            modelClass: 'slm',
          ),
        ],
      );
      expect(
        usableBrainOptions([asr]),
        isEmpty,
        reason: '对话链不会构造 input_audio 那一格 ⇒ 吃音频的上游不可喂 ⇒ 不给',
      );
    });

    test('⚠️ 形态 slm 压过能力档 llm —— 形态优先那一格不许放行音频模型', () {
      // 钉住优先级本身：即便能力档（误）标成 llm，形态说了算
      // （形态是事实陈述「吃什么」，能力档是标签）。
      final asr = provider(
        id: 'mislabelled',
        selectedModel: 'voice-in',
        models: const [
          RegisteredModel(
            id: 'voice-in',
            name: 'Voice In',
            capability: 'llm',
            inputModalities: ['audio'],
            modelClass: 'slm',
          ),
        ],
      );
      expect(usableBrainOptions([asr]), isEmpty);
    });

    test('⚠️ 选中 slm（asr）但还有能对话的 ⇒ 回退那条（真机自愈那一格）', () {
      // 真机那份供应商的完整形状：asr 排字母序第一被自动选中 ⇒
      // 修复后生效模型回退到目录里能对话的那条（mimo-v2.6-flash）。
      final mixed = provider(
        id: 'xiaomi-full',
        selectedModel: 'mimo-v2.5-asr',
        models: const [
          RegisteredModel(
            id: 'mimo-v2.5-asr',
            name: 'MiMo ASR',
            capability: 'asr',
            inputModalities: ['audio'],
            modelClass: 'slm',
          ),
          RegisteredModel(
            id: 'mimo-v2.6-flash',
            name: 'MiMo Flash',
            capability: 'llm',
          ),
        ],
      );
      final options = usableBrainOptions([mixed]);
      expect(options, hasLength(1));
      expect(options.first.model, 'mimo-v2.6-flash',
          reason: '选中的那条不是对话上游 ⇒ 回退第一条能对话的');
    });

    test('capability=vision 归视觉组；目录没给标注时按文本处理', () {
      final vision = provider(
        id: 'gpt4o',
        selectedModel: 'gpt-4o',
        models: const [
          RegisteredModel(id: 'gpt-4o', name: 'GPT-4o', capability: 'vision'),
        ],
      );
      final options = usableBrainOptions([vision, provider()]);
      expect(options[0].chatCategory, ModelChatCategory.vision);
      expect(options[1].chatCategory, ModelChatCategory.text);
    });
  });

  group('firstChatModelOf（自动选中与候选回退共用的一把尺）', () {
    // ⚠️ 为什么有这个函数：加供应商的「自动选中」以前自己写了
    // 「取清单第一条」，而小米官方目录按字母序排 ⇒ 第一条恰好是
    // mimo-v2.5-asr ⇒ 加完 selected_model 就成了语音模型 ⇒ 全局默认
    // 指向它 ⇒ 每轮对话都拿 ASR 模型发 chat（2026-12-03 真机 5030）。
    test('⚠️ 目录按字母序 asr 在前 ⇒ 跳过它取能对话的（真机那一单的形状）', () {
      final picked = firstChatModelOf(const [
        RegisteredModel(
          id: 'mimo-v2.5-asr',
          name: 'MiMo ASR',
          capability: 'asr',
          inputModalities: ['audio'],
          modelClass: 'slm',
        ),
        RegisteredModel(
          id: 'mimo-v2.5-tts',
          name: 'MiMo TTS',
          capability: 'tts',
        ),
        RegisteredModel(
          id: 'mimo-v2.6-flash',
          name: 'MiMo Flash',
          capability: 'llm',
        ),
      ]);
      expect(picked?.id, 'mimo-v2.6-flash');
    });

    test('全部不能对话 ⇒ null（不许拿必坏的选择当默认）', () {
      final picked = firstChatModelOf(const [
        RegisteredModel(id: 'asr-1', name: 'ASR', capability: 'asr'),
        RegisteredModel(id: 'tts-1', name: 'TTS', capability: 'tts'),
      ]);
      expect(picked, isNull);
    });

    test('空清单 ⇒ null', () {
      expect(firstChatModelOf(const []), isNull);
    });

    test('能对话的直接取第一条', () {
      final picked = firstChatModelOf(const [
        RegisteredModel(id: 'chat-1', name: 'Chat', capability: 'llm'),
      ]);
      expect(picked?.id, 'chat-1');
    });
  });

  group('BrainModelSource.resolve', () {
    test('显式选本地 ⇒ 不用任何云端供应商', () {
      final resolved = BrainModelSource.resolve(
        BrainModelSource.localSource,
        usableBrainOptions([provider()]),
      );
      expect(resolved, isNull);
    });

    test('显式选某个云端 ⇒ 就是它', () {
      final options = usableBrainOptions([
        provider(id: 'a'),
        provider(
          id: 'b',
          baseUrl: 'https://b.invalid/v1',
          selectedModel: 'b-model',
          models: const [
            RegisteredModel(id: 'b-model', name: 'B', capability: 'llm'),
          ],
        ),
      ]);
      final resolved = BrainModelSource.resolve(
        BrainModelSource.cloud('b'),
        options,
      );
      expect(resolved?.id, 'b');
      expect(resolved?.model, 'b-model');
    });

    test('显式选的那个被删了 ⇒ 退回本地权重，不悄悄换一个供应商', () {
      final resolved = BrainModelSource.resolve(
        BrainModelSource.cloud('gone'),
        usableBrainOptions([provider(id: 'a')]),
      );
      expect(resolved, isNull, reason: '用户选的就是它 —— 换一个供应商是擅自做主');
    });

    test('没选过（自动）⇒ 第一个可对话选项', () {
      final resolved = BrainModelSource.resolve(
        const BrainModelSource.auto(),
        usableBrainOptions([provider(id: 'a')]),
      );
      expect(resolved?.id, 'a');
    });

    test('没选过（自动）且没有可对话选项 ⇒ 本地权重', () {
      final resolved = BrainModelSource.resolve(
        const BrainModelSource.auto(),
        usableBrainOptions([provider(id: 'neuron', builtin: true)]),
      );
      expect(resolved, isNull);
    });
  });

  group('BrainModelSource 取值', () {
    test('local 与 cloud 的解析', () {
      expect(BrainModelSource.localSource.isLocal, isTrue);
      expect(BrainModelSource.localSource.cloudModelId, isNull);

      final c = BrainModelSource.cloud('abc');
      expect(c.isLocal, isFalse);
      expect(c.cloudModelId, 'abc');

      const auto = BrainModelSource.auto();
      expect(auto.isAuto, isTrue);
      expect(auto.cloudModelId, isNull);
    });

    test('持久化的字符串能还原回来', () {
      expect(
        BrainModelSource.parse(BrainModelSource.local).isLocal,
        isTrue,
      );
      expect(
        BrainModelSource.parse('cloud:xyz').cloudModelId,
        'xyz',
      );
      expect(BrainModelSource.parse(null).isAuto, isTrue);
    });
  });

  /// 「全局默认 + per-lobe 覆盖」两层结构的语义。
  group('BrainModelRouting', () {
    test('不在覆盖表里的叶区 ⇒ 跟随全局默认', () {
      const routing = BrainModelRouting(
        defaultSource: BrainModelSource.localSource,
      );
      expect(routing.effectiveFor('temporal').isLocal, isTrue);

      final cloudRouting = BrainModelRouting(
        defaultSource: BrainModelSource.localSource,
        lobeOverrides: {'prefrontal': BrainModelSource.cloud('a')},
      );
      expect(cloudRouting.effectiveFor('prefrontal').cloudModelId, 'a');
      expect(
        cloudRouting.effectiveFor('temporal').isLocal,
        isTrue,
        reason: '没被覆盖的叶区跟着全局默认',
      );
    });

    test('编码 → 解码 能原样还原', () {
      final routing = BrainModelRouting(
        defaultSource: BrainModelSource.cloud('cloud_a'),
        lobeOverrides: {
          'prefrontal': BrainModelSource.localSource,
          'temporal': BrainModelSource.cloud('cloud_b'),
        },
      );
      final decoded = BrainModelRouting.decode(routing.encode());
      expect(decoded.defaultSource.cloudModelId, 'cloud_a');
      expect(decoded.lobeOverrides['prefrontal']?.isLocal, isTrue);
      expect(decoded.lobeOverrides['temporal']?.cloudModelId, 'cloud_b');
    });

    test('坏数据退回「自动」，不把设置页卡死', () {
      expect(BrainModelRouting.decode('not json').defaultSource.isAuto, isTrue);
      expect(BrainModelRouting.decode(null).defaultSource.isAuto, isTrue);
      expect(BrainModelRouting.decode('').defaultSource.isAuto, isTrue);
    });

    // ⚠️ 这是**本地持久化**的形状（设置里的那份副本，开机重放用）；
    // 下发给大脑时它走 `setCapabilityDefaults(lobeDefaults: …)`，
    // 不进 `buildModelRoutingPayload`（见下面那一组）。
    group('per-lobe 分档覆盖（本地副本 lobe_defaults）', () {
      test('编码 → 解码 能原样还原（叶区 → 能力词 → 引擎 id）', () {
        const routing = BrainModelRouting(
          lobeCapabilityOverrides: {
            'temporal': {'asr': 'whisper-model', 'tts': 'voxcpm2'},
          },
        );
        final decoded = BrainModelRouting.decode(routing.encode());
        expect(decoded.lobeCapabilityOverrides['temporal'], {
          'asr': 'whisper-model',
          'tts': 'voxcpm2',
        });
        expect(decoded, routing);
      });

      test('⚠️ 两层都只认非空 ⇒ 坏数据不进表（不留空表）', () {
        final decoded = BrainModelRouting.decode(jsonEncode({
          'lobe_defaults': {
            'temporal': {'asr': '  ', 'tts': 'voxcpm2'},
            'prefrontal': {'asr': ''},
            'parietal': 'not-a-map',
          },
        }));
        expect(decoded.lobeCapabilityOverrides['temporal'], {'tts': 'voxcpm2'});
        expect(
          decoded.lobeCapabilityOverrides.containsKey('prefrontal'),
          isFalse,
          reason: '一格都没剩 ⇒ 那个叶区整个不进表',
        );
        expect(decoded.lobeCapabilityOverrides.containsKey('parietal'), isFalse);
      });

      test('⚠️ 旧本地键名（lobe_capability_models）只读兼容 —— 不丢用户设置', () {
        final decoded = BrainModelRouting.decode(jsonEncode({
          'lobe_capability_models': {
            'temporal': {'asr': 'whisper-model'},
          },
        }));
        expect(decoded.lobeCapabilityOverrides['temporal'], {
          'asr': 'whisper-model',
        });
      });

      test('顺序不是身份：同一份配置换个写法算相等', () {
        const a = BrainModelRouting(
          lobeCapabilityOverrides: {
            'temporal': {'asr': 'w', 'tts': 'v'},
          },
        );
        const b = BrainModelRouting(
          lobeCapabilityOverrides: {
            'temporal': {'tts': 'v', 'asr': 'w'},
          },
        );
        expect(a, b);
        expect(a.hashCode, b.hashCode);
      });

      test('值不同 ⇒ 不相等（不是恒真的比较）', () {
        const a = BrainModelRouting(
          lobeCapabilityOverrides: {
            'temporal': {'asr': 'w'},
          },
        );
        const b = BrainModelRouting(
          lobeCapabilityOverrides: {
            'temporal': {'asr': 'other'},
          },
        );
        expect(a == b, isFalse);
      });

      test('旧数据（没有这个键）⇒ 空表，其余照旧', () {
        final decoded = BrainModelRouting.decode(jsonEncode({
          'default': 'local',
          'lobes': {'temporal': 'cloud:deepseek'},
          'capability_defaults': {'asr': 'w'},
        }));
        expect(decoded.lobeCapabilityOverrides, isEmpty);
        expect(decoded.defaultSource.isLocal, isTrue);
        expect(decoded.capabilityDefaults['asr'], 'w');
      });
    });
  });

  /// 写路径的**合并基线** —— 大脑那张 `lobe_defaults` 表有**两个写者**
  /// （本机分档卡 ＋ 桌面叶区矩阵卡），而 PUT 是整份替换。
  group('mergeLobeDefaultsForPush —— 整份替换面上的并集写', () {
    test('⚠️ 基线 = 本地 ∪ 大脑：对方写的叶区必须原样带上', () {
      final next = mergeLobeDefaultsForPush(
        local: const {
          'prefrontal': {'asr': 'local-asr'},
        },
        remote: const {
          'temporal': {'asr': 'sensevoice-small', 'tts': 'voxcpm2'},
        },
        lobe: 'prefrontal',
        capability: 'tts',
        model: 'voxcpm-model',
      );
      expect(next['prefrontal'], {'asr': 'local-asr', 'tts': 'voxcpm-model'});
      expect(
        next['temporal'],
        {'asr': 'sensevoice-small', 'tts': 'voxcpm2'},
        reason: '本机没配过的叶区不许在这次 PUT 里消失',
      );
    });

    test('没动的格以大脑为准（那张表是权威），改的这一格以本地动作为准', () {
      final next = mergeLobeDefaultsForPush(
        local: const {
          'temporal': {'asr': 'stale-id'},
        },
        remote: const {
          'temporal': {'asr': 'brain-id', 'tts': 'voxcpm2'},
        },
        lobe: 'temporal',
        capability: 'tts',
        model: 'new-tts',
      );
      expect(next['temporal']!['asr'], 'brain-id');
      expect(next['temporal']!['tts'], 'new-tts');
    });

    test('⚠️ 删掉一个叶区的最后一格 ⇒ 整个叶区退出表（不发空 inner）', () {
      final next = mergeLobeDefaultsForPush(
        local: const {
          'prefrontal': {'asr': 'whisper-model'},
        },
        remote: const {},
        lobe: 'prefrontal',
        capability: 'asr',
        model: null,
      );
      expect(next.containsKey('prefrontal'), isFalse);
    });

    test('删格只删那一格，同叶区别的档不动', () {
      final next = mergeLobeDefaultsForPush(
        local: const {},
        remote: const {
          'temporal': {'asr': 'a', 'tts': 'b'},
        },
        lobe: 'temporal',
        capability: 'asr',
        model: '',
      );
      expect(next['temporal'], {'tts': 'b'});
    });
  });

  /// 「有没有变化」的比较必须按**内容** —— Dart 的 `Map.==` 是身份比较。
  group('sameLobeDefaults / sameCapabilityDefaults', () {
    test('内容相同 ⇒ 算相同（不同实例也一样）', () {
      expect(
        sameLobeDefaults({
          'a': {'asr': 'x'},
        }, {
          'a': {'asr': 'x'},
        }),
        isTrue,
      );
      expect(sameCapabilityDefaults({'asr': 'x'}, {'asr': 'x'}), isTrue);
    });

    test('⚠️ 值不同 / 键不同 ⇒ 算不同（不是恒真的比较）', () {
      expect(
        sameLobeDefaults({
          'a': {'asr': 'x'},
        }, {
          'a': {'asr': 'y'},
        }),
        isFalse,
      );
      expect(
        sameLobeDefaults({
          'a': {'asr': 'x'},
        }, {
          'b': {'asr': 'x'},
        }),
        isFalse,
      );
      expect(sameCapabilityDefaults({'asr': 'x'}, {'asr': 'y'}), isFalse);
    });

    test('钉住「为什么需要这两个函数」：Map 的 == 会把相同内容判成不同', () {
      final a = <String, Map<String, String>>{
        'x': {'asr': '1'},
      };
      final b = <String, Map<String, String>>{
        'x': {'asr': '1'},
      };
      expect(a == b, isFalse);
      expect(sameLobeDefaults(a, b), isTrue);
    });
  });

  /// 路由 → 大脑要的负载。
  group('buildModelRoutingPayload', () {
    test('⚠️ 逐叶区分档覆盖**不进**这份负载（它走分档默认面）', () {
      final payload = buildModelRoutingPayload(
        routing: const BrainModelRouting(
          lobeCapabilityOverrides: {
            'temporal': {'asr': 'whisper-model'},
          },
        ),
        options: usableBrainOptions([provider()]),
      );
      // ⚠️ 这份负载的两个读者（Rust 槽位的 `ModelRouting`、大脑的
      // `lobes/models`）**都没有**那个字段 ⇒ ⇒ 塞进来会被 serde 静默丢掉
      // ⇒ ⇒ 「看起来下发了、其实没生效」。它走
      // `setCapabilityDefaults(lobeDefaults: …)`。
      expect(payload.containsKey('lobe_capability_models'), isFalse);
      expect(payload.containsKey('lobe_defaults'), isFalse);
    });

    test('⚠️ providers 条目带 id/base_url/model 且**不带 api_key**', () {
      final payload = buildModelRoutingPayload(
        routing: const BrainModelRouting(),
        options: usableBrainOptions([provider(id: 'deepseek')]),
      );
      final providers = payload['providers'] as List;
      expect(providers, hasLength(1));
      final entry = providers.first as Map;
      expect(entry['id'], 'deepseek');
      expect(entry['base_url'], 'https://api.deepseek.com/v1');
      expect(entry['model'], 'deepseek-chat');
      expect(
        entry.containsKey('api_key'),
        isFalse,
        reason: '供应商材料不出大脑 —— 大脑按 id 从自己的商店解析',
      );
    });

    test('全局默认「自动」⇒ 第一个可对话选项的上游模型 id', () {
      final payload = buildModelRoutingPayload(
        routing: const BrainModelRouting(),
        options: usableBrainOptions([provider(id: 'deepseek')]),
      );
      expect(payload['default_model'], 'deepseek-chat');
    });

    test('全局默认「本地」⇒ default_model 为 null，云端引擎照样注册', () {
      final payload = buildModelRoutingPayload(
        routing: const BrainModelRouting(
          defaultSource: BrainModelSource.localSource,
        ),
        options: usableBrainOptions([provider()]),
      );
      expect(payload['default_model'], isNull);
      // 云端引擎**照样注册** —— 否则某个叶区想单独用云端就不行了。
      expect((payload['providers'] as List).length, 1);
    });

    test('per-lobe 覆盖：写的是**上游模型 id**，不是供应商 id；本地那枚是它的裸名', () {
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.localSource,
          lobeOverrides: {
            'prefrontal': BrainModelSource.localModel('qwen3-0.6b'),
            'temporal': BrainModelSource.cloud('deepseek'),
          },
        ),
        options: [
          ...usableBrainOptions([provider()]),
          ...localOptions('qwen3-0.6b'),
        ],
      );
      final lobes = payload['lobe_models'] as Map;
      expect(
        lobes['prefrontal'],
        'qwen3-0.6b',
        reason: '本地也按枚选 ⇒ 发那一枚的裸名（不是 null）',
      );
      expect(lobes['temporal'], 'deepseek-chat');
    });

    test('**只装显式覆盖**的叶区 —— 没点名的不能被钉死', () {
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.cloud('deepseek'),
          // ⚠️ 本地也按枚选（2026-12-03）—— 覆盖值是**点名的那一枚**。
          lobeOverrides: {
            'prefrontal': BrainModelSource.localModel('qwen3-0.6b'),
          },
        ),
        options: [
          ...usableBrainOptions([provider()]),
          ...localOptions('qwen3-0.6b'),
        ],
      );
      final lobes = payload['lobe_models'] as Map;
      expect(lobes.keys.toSet(), {'prefrontal'});
      expect(
        lobes.containsKey('temporal'),
        isFalse,
        reason: '没被覆盖的叶区必须能跟着全局默认变（不能发全量有效值）',
      );
      expect(payload['default_model'], 'deepseek-chat');
    });

    test('覆盖指向的供应商被删了 ⇒ 那个覆盖作废 ⇒ 回到跟随全局', () {
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.cloud('deepseek'),
          lobeOverrides: {'temporal': BrainModelSource.cloud('gone')},
        ),
        options: usableBrainOptions([provider()]),
      );
      final lobes = payload['lobe_models'] as Map;
      expect(
        lobes.containsKey('temporal'),
        isFalse,
        reason: '供应商没了 ⇒ 覆盖作废 ⇒ 回到跟随全局默认',
      );
      expect(payload['default_model'], 'deepseek-chat');
    });
  });

  /// 某个叶区**实际生效**的来源 —— 界面显示与路由负载用同一套算法。
  group('effectiveLobeSource', () {
    test('覆盖赢过全局默认', () {
      final routing = BrainModelRouting(
        defaultSource: BrainModelSource.cloud('deepseek'),
        lobeOverrides: {
          'prefrontal': BrainModelSource.localModel('qwen3-0.6b'),
        },
      );
      final options = [
        ...usableBrainOptions([provider()]),
        ...localOptions('qwen3-0.6b'),
      ];
      expect(
        effectiveLobeSource(
          routing: routing,
          lobe: 'prefrontal',
          options: options,
        ).isLocal,
        isTrue,
      );
      expect(
        effectiveLobeSource(
          routing: routing,
          lobe: 'temporal',
          options: options,
        ).cloudModelId,
        'deepseek',
      );
    });

    test('覆盖指向的供应商被删了 ⇒ 回到全局默认', () {
      final routing = BrainModelRouting(
        defaultSource: BrainModelSource.cloud('deepseek'),
        lobeOverrides: {'temporal': BrainModelSource.cloud('gone')},
      );
      expect(
        effectiveLobeSource(
          routing: routing,
          lobe: 'temporal',
          options: usableBrainOptions([provider()]),
        ).cloudModelId,
        'deepseek',
        reason: '供应商没了 ⇒ 那个覆盖作废',
      );
    });
  });

  /// 「全局默认 + per-lobe 覆盖」合成**有效路由**。
  group('effectiveLobeModels', () {
    test('覆盖赢过全局默认；每个叶区都有一个明确的值', () {
      final effective = effectiveLobeModels(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.cloud('deepseek'),
          lobeOverrides: {
            'prefrontal': BrainModelSource.localModel('qwen3-0.6b'),
          },
        ),
        lobes: ['temporal', 'prefrontal', 'parietal'],
        options: [
          ...usableBrainOptions([provider()]),
          ...localOptions('qwen3-0.6b'),
        ],
      );
      // ⚠️ 本地也按枚选 ⇒ 那一格是**点名的那一枚**（不是笼统的 null）。
      expect(effective['prefrontal'], 'qwen3-0.6b');
      expect(effective['temporal'], 'deepseek-chat');
      expect(effective['parietal'], 'deepseek-chat');
    });
  });
  /// ⚠️ 2026-12-03「默认对话模型要选具体模型」刀 —— 候选从供应商级升到
  /// 模型级：来源串带模型段（cloud:<pid>|<model>），解析与下发**精确匹配**
  /// 那一枚；旧格式（只有供应商段）读兼容 = 回退第一条能对话的。
  group('模型级候选与精确解析（2026-12-03 模型级默认刀）', () {
    RegisteredModel m(String id, String name, String capability,
        {List<String> modalities = const [], String? modelClass}) {
      return RegisteredModel(
        id: id,
        name: name,
        capability: capability,
        inputModalities: modalities,
        modelClass: modelClass,
      );
    }

    test('⚠️ 一家供应商多枚模型 ⇒ 每枚对话模型各出一条候选（用户能挑具体那枚）', () {
      final p = provider(
        id: 'xiaomi',
        name: '小米',
        selectedModel: 'mimo-v2.5-asr',
        models: [
          m('mimo-v2.5-asr', 'MiMo ASR', 'asr',
              modalities: ['audio'], modelClass: 'slm'),
          m('mimo-v2.6-flash', 'MiMo Flash', 'llm'),
          m('mimo-v2.6', 'MiMo', 'llm', modalities: ['image', 'video'],
              modelClass: 'vlm'),
        ],
      );
      final options = usableBrainOptions([p]);
      // asr 不进；两枚对话模型各一条 —— 旧实现只有一条（供应商级）⇒
      // 用户永远挑不了 mimo v2.6（真机读数）。
      expect(options, hasLength(2));
      expect(options[0].model, 'mimo-v2.6-flash');
      expect(options[1].model, 'mimo-v2.6');
      expect(options[1].chatCategory, ModelChatCategory.vision);
      // 显示名带供应商前缀（同枚模型可挂两家，裸模型名分不清是谁家的）。
      expect(options[0].displayName, '小米 · MiMo Flash');
    });

    test('⚠️ 候选的来源串带模型段：cloud:<pid>|<model>（分隔符不是 /）', () {
      final options = usableBrainOptions([provider()]);
      expect(
        BrainModelSource.cloudModel('deepseek', 'deepseek-chat').raw,
        'cloud:deepseek|deepseek-chat',
      );
      expect(options.first.modelName, 'DeepSeek Chat');
    });

    test('⚠️ 模型段里的 / 原样保留（OpenRouter / HF 形状的模型 id 不被劈开）', () {
      final src = BrainModelSource.cloudModel('or', 'Qwen/Qwen2.5-7B');
      expect(src.cloudModelId, 'or');
      expect(src.cloudModel, 'Qwen/Qwen2.5-7B');
      expect(src.raw, 'cloud:or|Qwen/Qwen2.5-7B');
    });

    test('⚠️ resolve 带模型段 ⇒ 精确匹配那一枚（不是该供应商第一条）', () {
      final p = provider(
        id: 'x',
        selectedModel: 'a-text',
        models: [
          m('a-text', 'A Text', 'llm'),
          m('b-vision', 'B Vision', 'llm', modalities: ['image'],
              modelClass: 'vlm'),
        ],
      );
      final resolved = BrainModelSource.resolve(
        BrainModelSource.cloudModel('x', 'b-vision'),
        usableBrainOptions([p]),
      );
      expect(resolved?.model, 'b-vision');
      expect(resolved?.chatCategory, ModelChatCategory.vision);
    });

    test('⚠️ resolve 选的那枚被删 ⇒ 退回本地，不悄悄换一枚', () {
      final resolved = BrainModelSource.resolve(
        BrainModelSource.cloudModel('deepseek', 'deleted-model'),
        usableBrainOptions([provider()]),
      );
      expect(
        resolved,
        isNull,
        reason: '用户选的就是它 —— 悄悄换成另一枚是擅自做主',
      );
    });

    test('⚠️ 旧格式 cloud:<pid>（没有模型段）⇒ 回退该供应商第一条能对话的（老选择不变义）', () {
      final p = provider(
        id: 'x',
        selectedModel: 'old-chat',
        models: [m('old-chat', 'Old', 'llm'), m('newer-chat', 'New', 'llm')],
      );
      final resolved = BrainModelSource.resolve(
        BrainModelSource.cloud('x'),
        usableBrainOptions([p]),
      );
      expect(resolved?.model, 'old-chat',
          reason: '目录顺序 = 目录给的顺序 ⇒ 第一条能对话的就是旧语义的生效模型');
    });

    test('⚠️ upstreamModelIdOf：模型段精确匹配；旧格式回退；删了 ⇒ null', () {
      final p = provider(
        id: 'x',
        models: [m('m1', 'M1', 'llm'), m('m2', 'M2', 'llm')],
      );
      final options = usableBrainOptions([p]);
      expect(
        upstreamModelIdOf(BrainModelSource.cloudModel('x', 'm2'), options),
        'm2',
      );
      expect(
        upstreamModelIdOf(BrainModelSource.cloud('x'), options),
        'm1',
        reason: '旧格式回退第一条能对话的（与 resolve 同一格）',
      );
      expect(
        upstreamModelIdOf(BrainModelSource.cloudModel('x', 'gone'), options),
        isNull,
        reason: '那枚没了 ⇒ 回落本地（不悄悄换）',
      );
      expect(upstreamModelIdOf(BrainModelSource.localSource, options), isNull);
    });

    test('⚠️ 下发链按上游模型 id 去重：同一枚模型挂两家 ⇒ providers 只注册一份', () {
      final shared = provider(
        id: 'a',
        name: 'A',
        baseUrl: 'https://a.invalid/v1',
        models: [m('same-model', 'Same', 'llm')],
      );
      final mirror = provider(
        id: 'b',
        name: 'B',
        baseUrl: 'https://b.invalid/v1',
        models: [m('same-model', 'Same', 'llm')],
      );
      final options = usableBrainOptions([shared, mirror]);
      // ⚠️ 候选面**不去重** —— 用户要能在两家之间挑（displayName 带前缀）。
      expect(options, hasLength(2));
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.cloudModel('b', 'same-model'),
        ),
        options: options,
      );
      final providers = payload['providers'] as List;
      expect(
        providers,
        hasLength(1),
        reason: '注册面同 model id 注册两次 ⇒ 后一条顶掉前一条 ⇒ 一枚一份',
      );
      expect((providers.first as Map)['id'], 'a');
      expect(payload['default_model'], 'same-model');
    });

    test('⚠️ effectiveLobeSource：覆盖指着一枚被删的模型 ⇒ 回到全局默认', () {
      final routing = BrainModelRouting(
        defaultSource: BrainModelSource.cloudModel('deepseek', 'deepseek-chat'),
        lobeOverrides: {
          'temporal': BrainModelSource.cloudModel('deepseek', 'gone'),
        },
      );
      final effective = effectiveLobeSource(
        routing: routing,
        lobe: 'temporal',
        options: usableBrainOptions([provider()]),
      );
      expect(
        effective.raw,
        'cloud:deepseek|deepseek-chat',
        reason: '那枚没了 ⇒ 覆盖作废 ⇒ 跟随全局默认',
      );
    });
  });
  /// ⚠️ 2026-12-03「本地也要按枚选」刀 —— 本地（neuron 权重）不再是「整个
  /// neuron」一个桶，而是**盘上那一枚枚**；来源串 `local:<id>`；本地 id
  /// **绝不进路由负载的 `providers`**（那会被打成大脑自调用）。
  group('本地按枚选（2026-12-03 本地也要按枚选刀）', () {
    NeuronRegisteredModel registered(
        String id, {
        String capability = 'llm',
        String engine = 'candle'}) {
      return NeuronRegisteredModel(
        capability: capability,
        modelId: id,
        engine: engine,
      );
    }

    NeuronCatalogEntry catalog(
        String id, {
        String engine = 'llm',
        bool available = true}) {
      return NeuronCatalogEntry(
        id: id,
        engine: engine,
        available: available,
        sizeBytes: available ? 1024 : 0,
        fileCount: available ? 1 : 0,
        capabilities: const ['llm'],
      );
    }

    test('⚠️ 本地候选：已注册的那批按枚列出（id 就是裸名）', () {
      final options = usableLocalChatOptions(
        [registered('qwen3-0.6b'), registered('minicpm5-1b')],
        const [],
      );
      expect(options, hasLength(2));
      expect(options[0].model, 'qwen3-0.6b');
      expect(options[0].isLocal, isTrue);
      // ⚠️ **显示名只出现一次**（本地没有供应商 ⇒ 不拼前缀）。
      expect(options[0].displayName, 'qwen3-0.6b');
    });

    test('⚠️ 本地候选：盘上有但还没注册的那批**也给**（下载完就能选）', () {
      final options = usableLocalChatOptions(
        const [],
        [catalog('llm/newly-downloaded', engine: 'llm')],
      );
      expect(options, hasLength(1));
      expect(options.first.model, 'newly-downloaded',
          reason: '目录面的 id 是 `llm/<name>` ⇒ 取裸名那一段');
      expect(options.first.isLocal, isTrue);
    });

    test('⚠️ 本地候选：盘上**没有**的（目录里有、还没下载）⇒ 不给', () {
      final options = usableLocalChatOptions(
        const [],
        [catalog('llm/not-downloaded', available: false)],
      );
      expect(options, isEmpty,
          reason: '选了跑不起来的 ⇒ 失败长得像成功');
    });

    test('⚠️ 本地候选：不是对话上游的（语音识别那一族）⇒ 不给', () {
      final options = usableLocalChatOptions(
        [registered('asr-1', capability: 'asr')],
        const [],
      );
      expect(options, isEmpty,
          reason: '语音识别模型当对话上游必坏');
    });

    test('⚠️ 来源串：local:<id>（本地那一枚）', () {
      final src = BrainModelSource.localModel('qwen3-0.6b');
      expect(src.raw, 'local:qwen3-0.6b');
      expect(src.localModel, 'qwen3-0.6b');
      expect(src.isLocal, isTrue);
      // ⚠️ **笼统的 local 与 local:<id> 是两档**（前者不点名哪一枚）。
      expect(BrainModelSource.localSource.localModel, isNull);
      expect(BrainModelSource.localSource.isLocal, isTrue);
    });

    test('⚠️ resolve：local:<id> ⇒ 精确匹配那一枚；找不到 ⇒ null', () {
      final options = usableLocalChatOptions(
        [registered('qwen3-0.6b')],
        const [],
      );
      final resolved = BrainModelSource.resolve(
        BrainModelSource.localModel('qwen3-0.6b'),
        options,
      );
      expect(resolved?.model, 'qwen3-0.6b');
      expect(resolved?.isLocal, isTrue);
      expect(
        BrainModelSource.resolve(
          BrainModelSource.localModel('gone'),
          options,
        ),
        isNull,
        reason: '选的那枚没了 ⇒ 回落（不悄悄换一枚）',
      );
    });

    test('⚠️ 下发链：本地 id **不进 providers**（会被 register_remote_llm 打成自调用）', () {
      final local = usableLocalChatOptions(
        [registered('qwen3-0.6b')],
        const [],
      );
      final cloud = usableBrainOptions([provider()]);
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.localModel('qwen3-0.6b'),
        ),
        options: [...cloud, ...local],
      );
      final providers = payload['providers'] as List;
      final models = [
        for (final e in providers) (e as Map)['model'],
      ];
      expect(
        models,
        isNot(contains('qwen3-0.6b')),
        reason: '本地那一枚进 providers 会被大脑注册成远端引擎 ⇒ 大脑自调用',
      );
      // ⚠️ **但 `default_model` 就是它**（叶区请求时点名那一枚）。
      expect(payload['default_model'], 'qwen3-0.6b');
    });

    test('⚠️ per-lobe 覆盖：local:<id> ⇒ lobe_models 里是那枚裸名（不是 null）', () {
      final local = usableLocalChatOptions(
        [registered('qwen3-0.6b')],
        const [],
      );
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.localSource,
          lobeOverrides: {
            'temporal': BrainModelSource.localModel('qwen3-0.6b'),
          },
        ),
        options: local,
      );
      final lobes = payload['lobe_models'] as Map;
      expect(
        lobes['temporal'],
        'qwen3-0.6b',
        reason: '点名本地那一枚 ≠ 强制本地 ⇒ 发了 null 就是「选了没生效」',
      );
    });

    test('⚠️ per-lobe 覆盖：旧存值（笼统 local）⇒ 归一化成那一枚（不是 null）', () {
      final local = usableLocalChatOptions(
        [registered('qwen3-0.6b')],
        const [],
      );
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.localSource,
          lobeOverrides: {'temporal': BrainModelSource.localSource},
        ),
        options: local,
      );
      final lobes = payload['lobe_models'] as Map;
      expect(
        lobes['temporal'],
        'qwen3-0.6b',
        reason: '旧存值归一化成那一枚 ⇒ 界面显示的那一枚就是下发链算的',
      );
    });

    test('⚠️ per-lobe 覆盖：旧存值（笼统 local）且本地一个候选都没有 ⇒ 仍在表里且为 null（不静默改掉用户设的）',
        () {
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.localSource,
          lobeOverrides: {'temporal': BrainModelSource.localSource},
        ),
        options: const [],
      );
      final lobes = payload['lobe_models'] as Map;
      expect(
        lobes.containsKey('temporal'),
        isTrue,
        reason: '本地候选为空**分不清**是「真没有本地模型」还是「本地那一面读失败/超时」⇒ ⇒ 不许把用户显式设的覆盖作废（那会静默改成跟全局默认、可能云端）',
      );
      expect(lobes['temporal'], isNull, reason: 'null = 强制本地（旧契约）');
    });

    test('⚠️ 归一化只取**已注册**的那一枚（注册面为空 ⇒ 不点名没注册的那枚）', () {
      final options = usableLocalChatOptions(
        const [], // 已注册面是空的（这一枚是本次会话刚下载的）
        [catalog('llm/just-downloaded', engine: 'llm')],
      );
      expect(options, hasLength(1));
      expect(options.first.isRegistered, isFalse);
      // ⚠️ 点名一枚**没注册**的权重 ⇒ 请求必败（旧值本来发 null ⇒ 由
      // neuron 自己挑一个已注册的）⇒ ⇒ 不许点名它。
      expect(firstLocalChatOption(options), isNull);
      expect(
        BrainModelSource.resolve(BrainModelSource.localSource, options),
        isNull,
      );
      expect(
        upstreamModelIdOf(BrainModelSource.localSource, options),
        isNull,
      );
      final payload = buildModelRoutingPayload(
        routing: const BrainModelRouting(
          defaultSource: BrainModelSource.localSource,
        ),
        options: options,
      );
      expect(payload['default_model'], isNull);
    });

    test('⚠️ 旧存值（笼统 local）⇒ 界面显示的那一枚 == 下发链算的那一枚', () {
      final local = usableLocalChatOptions(
        [registered('qwen3-0.6b')],
        const [],
      );
      // 界面显示的那一枚（resolve）。
      expect(
        BrainModelSource.resolve(BrainModelSource.localSource, local)?.model,
        'qwen3-0.6b',
      );
      // 下发链点名的那一枚（upstreamModelIdOf）。
      expect(
        upstreamModelIdOf(BrainModelSource.localSource, local),
        'qwen3-0.6b',
      );
      // 全局默认那一份（default_model）。
      final payload = buildModelRoutingPayload(
        routing: BrainModelRouting(
          defaultSource: BrainModelSource.localSource,
        ),
        options: local,
      );
      expect(payload['default_model'], 'qwen3-0.6b');
    });
  });

  group('⚠️ 2026-12-04 真机截图那一刀（TTS 混进对话候选 ＋ 本地 VLM 误标）', () {
    // 真机读数：对话模型全局默认的下拉里，`mimo-v2.5-tts` /
    // `-voiceclone` / `-voicedesign` 三枚合成模型挂着「文本模型」的
    // 标签混在候选里；本地那一段冒出裸名 `tencent`（组织容器目录被
    // 当成模型 —— neuron 那一侧修）＋ `tencent/WeVisOne-VL-4B`
    // （真 VLM）被标成「文本模型」。

    test('⚠️ 吃文本的 TTS 不许混进对话候选 —— 即便形态（旧线上）谎报 llm', () {
      // 病根链：TTS 的输入模态是 `text`（合成吃文本，出厂清单逐字）
      // ⇒ 大脑读面「模态优先」把它推成 `llm` 形态 ⇒ 客户端「形态优先」
      // 放行。能力档先否决 ⇒ ⇒ 「做什么」已经排除了的，「吃什么」
      // 不许翻案（这一格同时挡住旧 `.so` 还在线上的窗口）。
      final tts = provider(
        id: 'xiaomi',
        selectedModel: 'mimo-v2.5-tts',
        models: const [
          RegisteredModel(
            id: 'mimo-v2.5-tts',
            name: 'MiMo TTS',
            capability: 'tts',
            inputModalities: ['text'],
            modelClass: 'llm',
          ),
        ],
      );
      expect(
        usableBrainOptions([tts]),
        isEmpty,
        reason: '合成模型当对话上游必坏 —— 界面不给必然失败的选项',
      );
    });

    test('⚠️ 修好后的线上形状（能力档 tts ＋ 形态空串）同样不给；真对话档照旧', () {
      final mixed = provider(
        id: 'xiaomi-fixed',
        models: const [
          // 大脑同一刀修过形态层 ⇒ 线上是「tts ＋ 空形态」这一形状。
          RegisteredModel(
            id: 'mimo-v2.5-tts',
            name: 'MiMo TTS',
            capability: 'tts',
            inputModalities: ['text'],
            modelClass: '',
          ),
          // ✅ 正控：全模态对话档（MiMo v2.6 族）照旧进、标视觉。
          RegisteredModel(
            id: 'mimo-v2.6-flash',
            name: 'MiMo Flash',
            capability: 'llm',
            inputModalities: ['text', 'image', 'audio', 'video'],
            modelClass: 'vslm',
          ),
        ],
      );
      final options = usableBrainOptions([mixed]);
      expect(options, hasLength(1));
      expect(options.first.model, 'mimo-v2.6-flash');
      expect(options.first.chatCategory, ModelChatCategory.vision);
    });

    test('⚠️ 本地 VLM（目录自报能看图）标视觉模型 —— 不再一律按文本说', () {
      // `tencent/WeVisOne-VL-4B` 是 qwen3-vl 背骨的感知 VLM；目录面
      // 引擎自报输入模态（text + image）⇒ 同一把分类器该说「能看」。
      final options = usableLocalChatOptions(
        const [
          NeuronRegisteredModel(
            capability: 'llm',
            modelId: 'tencent/WeVisOne-VL-4B',
            engine: 'mistralrs',
          ),
        ],
        const [
          NeuronCatalogEntry(
            id: 'llm/tencent/WeVisOne-VL-4B',
            engine: 'llm',
            available: true,
            sizeBytes: 8,
            fileCount: 2,
            capabilities: ['llm'],
            inputModalities: ['text', 'image'],
          ),
        ],
      );
      expect(options, hasLength(1));
      expect(options.first.model, 'tencent/WeVisOne-VL-4B',
          reason: '裸名保住组织段（按第一个斜杠拆）');
      expect(options.first.chatCategory, ModelChatCategory.vision,
          reason: '模态自报能看图 ⇒ 标「视觉模型」，标文本就是界面撒谎');
    });

    test('✅ 没有模态自报的本地模型照旧标文本（兜底层不许动）', () {
      final options = usableLocalChatOptions(
        const [
          NeuronRegisteredModel(
            capability: 'llm',
            modelId: 'qwen3-0.6b',
            engine: 'candle',
          ),
        ],
        const [],
      );
      expect(options, hasLength(1));
      expect(options.first.chatCategory, ModelChatCategory.text);
    });
  });

  // ── 内存账本置灰（2026-12-05「选得进 ≠ 跑得动」刀）──────────────────

  group('内存账本置灰（目录面 memory 列 → 下拉置灰）', () {
    NeuronRegisteredModel registered(String id) => NeuronRegisteredModel(
          capability: 'llm',
          modelId: id,
          engine: 'candle',
        );

    NeuronCatalogEntry fitCatalog(
      String id, {
      required bool fits,
      int requiredBytes = 13100000000,
      int budgetBytes = 12885573600,
      bool available = true,
      bool withFit = true,
    }) {
      return NeuronCatalogEntry(
        id: 'llm/$id',
        engine: 'llm',
        available: available,
        sizeBytes: available ? 1024 : 0,
        fileCount: available ? 1 : 0,
        capabilities: const ['llm'],
        memory: withFit
            ? NeuronMemoryFit(
                requiredBytes: requiredBytes,
                budgetBytes: budgetBytes,
                fits: fits,
              )
            : null,
      );
    }

    test('⚠️ 已注册但账本判「装不下」⇒ 置灰（registered ≠ 装得下）', () {
      final options = usableLocalChatOptions(
        [registered('minicpm5-2b')],
        [fitCatalog('minicpm5-2b', fits: false)],
      );
      expect(options, hasLength(1));
      expect(options.single.memoryBlocked, isTrue,
          reason: '注册的是引擎，账本在真加载时才拦 ⇒ 已注册 ≠ 装得下');
      expect(options.single.memoryNote, contains('13.1 GB'));
    });

    test('⚠️ 盘上有、判「装不下」⇒ 也置灰（minicpm5-2b 真机那一格）', () {
      final options = usableLocalChatOptions(
        const [],
        [fitCatalog('minicpm5-2b', fits: false)],
      );
      expect(options, hasLength(1));
      expect(options.single.memoryBlocked, isTrue);
    });

    test('⚠️ 判「装得下」⇒ 不置灰（voxcpm-0.5b 那一族）', () {
      final options = usableLocalChatOptions(
        const [],
        [fitCatalog('qwen3-0.6b', fits: true, requiredBytes: 2000000000)],
      );
      expect(options.single.memoryBlocked, isFalse);
      expect(options.single.memoryNote, isNull);
    });

    test('⚠️ 判不了（memory 缺席＝旧大脑）⇒ **不置灰**（不判 ≠ 判成装不下）',
        () {
      final options = usableLocalChatOptions(
        const [],
        [fitCatalog('no-fit-column', fits: false, withFit: false)],
      );
      expect(options.single.memoryBlocked, isFalse);
      expect(options.single.memoryNote, isNull);
    });

    test('⚠️ 能力页各档：fitById 只对本地 id 生效（云供应商永不置灰）', () {
      // ⚠️ 用 **tts 档**当夹具 —— 那一档同时有「本地并（注册/盘上）」与
      // 「云只并」（cloudOnlyUnionTiers）两条路，正是置灰规则所在的那条。
      final options = capabilityOptionsByCapability(
        const {
          'tts': [
            CapabilityModelCandidate(
              id: 'mimo-v2.5-tts',
              label: '小米 · mimo-v2.5-tts',
              cloud: true,
            ),
          ],
        },
        const ['tts'],
        const {
          'tts': ['voxcpm2'],
        },
        localOnDisk: const {
          'tts': ['voxcpm2'],
        },
        fitById: {
          'voxcpm2': const NeuronMemoryFit(
            requiredBytes: 10000000000,
            budgetBytes: 9664178040,
            fits: false,
          ),
          // ⚠️ 云 id 也塞进表里 ⇒ 也不许置灰（账本管不到云模型）。
          'mimo-v2.5-tts': const NeuronMemoryFit(
            requiredBytes: 99900000000,
            budgetBytes: 9664178040,
            fits: false,
          ),
        },
      );
      final local = options['tts']!.singleWhere((o) => o.id == 'voxcpm2');
      expect(local.memoryBlocked, isTrue,
          reason: 'voxcpm2 的 10 GB 预算超过 9.66 GB 账本 ⇒ 置灰');
      expect(local.memoryNote, contains('10.0 GB'));
      final cloud =
          options['tts']!.singleWhere((o) => o.id == 'mimo-v2.5-tts');
      expect(cloud.memoryBlocked, isFalse,
          reason: '云供应商的模型不在本机跑 ⇒ 账本管不到它');
      expect(cloud.memoryNote, isNull);
    });

    test('⚠️ fitById 缺席（读不到目录）⇒ 全部不置灰', () {
      final options = capabilityOptionsByCapability(
        const {},
        const ['llm'],
        const {
          'llm': ['local-2b'],
        },
        fitById: const {},
      );
      expect(options['llm']!.single.memoryBlocked, isFalse);
    });
  });

  // ── 宿主推通道那一刀（2026-12-23「语音输入失败误报」刀）─────────────
  //
  // ⚠️ **这一族钉的是**：大脑的 voice 面（`api/voice.rs` 的 `select_asr`）
  // —— **asr 档没指** ⇒ ⇒ 才回落「按注册表挑」⇒ ⇒ 挑不出来才是
  // `NoRegisteredModel`；**asr 档指了** ⇒ ⇒ 走那一枚 ⇒ ⇒ 挑不出来是
  // `ModelNotRegistered` ⇒ ⇒ 客户端**不递语种** ⇒ ⇒ **「这台大脑还没装
  // 语音识别引擎」那句话只在「档没指」的时候才成立** ⇒ ⇒ 档一指上 ⇒ ⇒
  // 那句话当场不算数 ⇒ ⇒ 旧失败作废（真失败族原样留着）。

  group('applyAsrModelConfigured（宿主把 asr 档推给转写引擎）', () {
    setUp(() {
      AsrEngine.clearFailure();
      AsrEngine.hasConfiguredAsrModel = false;
    });

    test('档指上了 ⇒ ⇒ 「没装引擎」那一条旧失败当场作废', () {
      AsrEngine.reportFailure(
        '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
        kind: AsrFailureKind.noEngineRegistered,
      );

      applyAsrModelConfigured(
        AsyncValue.data(
          const BrainModelDefaultsView(defaults: {'asr': 'mimo-v2.5-asr'}),
        ),
      );

      expect(AsrEngine.hasConfiguredAsrModel, isTrue);
      expect(AsrEngine.lastFailure, isNull);
      expect(AsrEngine.lastFailureKind, isNull);
    });

    test('负控：真失败族不许被这一刀作废（不许把真错误一起吞掉）', () {
      AsrEngine.reportFailure('转写失败（HTTP 500）', kind: AsrFailureKind.failed);

      applyAsrModelConfigured(
        AsyncValue.data(
          const BrainModelDefaultsView(defaults: {'asr': 'mimo-v2.5-asr'}),
        ),
      );

      expect(AsrEngine.lastFailure, contains('HTTP 500'));
      expect(AsrEngine.lastFailureKind, AsrFailureKind.failed);
    });

    test('负控：档还没指 ⇒ ⇒ 那条失败原样留着（不许凭空作废）', () {
      AsrEngine.reportFailure(
        '这台大脑还没装语音识别引擎',
        kind: AsrFailureKind.noEngineRegistered,
      );

      applyAsrModelConfigured(AsyncValue.data(const BrainModelDefaultsView()));

      expect(AsrEngine.hasConfiguredAsrModel, isFalse);
      expect(AsrEngine.lastFailureKind, AsrFailureKind.noEngineRegistered);
    });

    test('负控：读不到大脑面那份 ⇒ ⇒ 什么都不推（判不了 ≠ 没有）', () {
      AsrEngine.reportFailure(
        '这台大脑还没装语音识别引擎',
        kind: AsrFailureKind.noEngineRegistered,
      );

      applyAsrModelConfigured(const AsyncValue<BrainModelDefaultsView>.loading());

      expect(AsrEngine.hasConfiguredAsrModel, isFalse);
      expect(AsrEngine.lastFailureKind, AsrFailureKind.noEngineRegistered);
    });
  });
}