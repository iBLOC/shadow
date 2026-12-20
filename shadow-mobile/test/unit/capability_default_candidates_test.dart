import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';

/// 「按能力分档的默认模型」这一段的**纯逻辑**判据。
///
/// ⚠️ 这些是**纯函数**层面的读数（分组口径 ＋ 解析口径 ＋ 整份合并口径）
/// ⇒ ⇒ 界面那一层（渲染 ＋ 下发顺序）不在这里 ⇒ ⇒ 不许拿这层绿冒充
/// 「界面可用」的读数。
void main() {
  RegisteredProvider provider(
    String id,
    String name,
    List<({String id, String name, String? capability})> models,
  ) {
    return RegisteredProvider(
      id: id,
      name: name,
      baseUrl: 'https://example.invalid',
      apiStandard: 'openai',
      enabled: true,
      models: [
        for (final m in models)
          RegisteredModel(
            id: m.id,
            name: m.name,
            capability: m.capability,
          ),
      ],
    );
  }

  group('capabilityCandidatesByCapability', () {
    test('按模型的能力标注分组', () {
      final out = capabilityCandidatesByCapability([
        provider('openai', 'OpenAI', [
          (id: 'gpt-4o', name: 'GPT-4o', capability: 'llm'),
          (id: 'whisper-1', name: 'Whisper', capability: 'asr'),
          (id: 'tts-1', name: 'TTS-1', capability: 'tts'),
        ]),
      ]);

      expect(out.keys.toSet(), {'llm', 'asr', 'tts'});
      expect(out['asr']!.single.id, 'whisper-1');
      expect(out['asr']!.single.label, 'OpenAI · Whisper');
      expect(out['tts']!.single.id, 'tts-1');
    });

    test('没有能力标注的模型不进任何一档（不猜）', () {
      final out = capabilityCandidatesByCapability([
        provider('x', 'X', [
          (id: 'mystery', name: 'Mystery', capability: null),
        ]),
      ]);
      expect(out, isEmpty);
    });

    test('同一个 id 在两个供应商下 ⇒ 只留一条（不重复）', () {
      final out = capabilityCandidatesByCapability([
        provider('a', 'A', [(id: 'whisper-1', name: 'W1', capability: 'asr')]),
        provider('b', 'B', [(id: 'whisper-1', name: 'W2', capability: 'asr')]),
      ]);
      expect(out['asr']!.length, 1);
    });

    test('空 id 不进候选（大脑按 id 选引擎 ⇒ 空 id 必失败）', () {
      final out = capabilityCandidatesByCapability([
        provider('a', 'A', [(id: '  ', name: 'Blank', capability: 'asr')]),
      ]);
      // ⚠️ 空 id 的模型**整条丢掉** ⇒ ⇒ 这一档连键都不该有
      // （有一个空候选比没有候选更糟：用户能选中，选了必失败）。
      expect(out['asr'] ?? const <CapabilityModelCandidate>[], isEmpty);
    });
  });

  group('capabilityOptionsByCapability —— 「此刻能不能用」', () {
    // ⚠️ **目录面 ≠ 已注册面** —— 2026-11-09 实测的根因：
    //   目录面（`GET /models/providers`）的 asr id 形如 `whisper-base`，
    //   而大脑真解析引擎时用的是**已注册面**（`asr_registry.runtime_for(id)`
    //   ⇒ 精确匹配已注册的 model_id）⇒ ⇒ 形如 `whisper-model`。
    //   两套只有 `sensevoice-small` / `voxcpm2` 恰好同名 ⇒ ⇒ 客户端拿目录面
    //   的 id 去填 asr 档 ⇒ ⇒ 大脑永远解析不到 ⇒ ⇒ **存得进去、用不了**。
    final catalog = {
      'asr': [
        const CapabilityModelCandidate(id: 'whisper-base', label: '本地 · whisper-base'),
        const CapabilityModelCandidate(id: 'whisper-tiny', label: '本地 · whisper-tiny'),
        const CapabilityModelCandidate(id: 'sensevoice-small', label: '本地 · sensevoice-small'),
      ],
      'tts': [
        const CapabilityModelCandidate(id: 'voxcpm2', label: '本地 · voxcpm2'),
      ],
      'llm': [
        const CapabilityModelCandidate(id: 'Qwen/Qwen3-0.6B', label: '本地 · Qwen3'),
      ],
    };

    test('按引擎 id 解析的档 ⇒ 候选取「已注册面」，不取目录面', () {
      final out = capabilityOptionsByCapability(
        catalog,
        const ['asr', 'tts'],
        const {
          'asr': ['sensevoice-small'],
          'tts': ['voxcpm2'],
        },
      );
      // ⚠️ whisper-base 在目录面里，但**没注册** ⇒ ⇒ 不许出现在可选项里
      //    （出现了就是「用户选了大脑永远解析不到」）。
      expect(out['asr']!.map((o) => o.id).toList(), ['sensevoice-small']);
      expect(out['tts']!.map((o) => o.id).toList(), ['voxcpm2']);
    });

    test('不按引擎 id 解析的档 ⇒ 候选不受影响（仍取目录面）', () {
      final out = capabilityOptionsByCapability(
        catalog,
        const ['asr', 'tts'],
        const {
          'asr': ['sensevoice-small'],
          'tts': ['voxcpm2'],
        },
      );
      expect(out['llm']!.map((o) => o.id).toList(), ['Qwen/Qwen3-0.6B']);
    });

    test('已注册的 id 也可能在目录面里 ⇒ 显示名用目录面那份', () {
      final out = capabilityOptionsByCapability(
        catalog,
        const ['asr'],
        const {'asr': ['sensevoice-small']},
      );
      expect(out['asr']!.single.label, '本地 · sensevoice-small');
    });

    test('已注册的 id 不在目录面里 ⇒ 也要列出来（部署自建的 id 才是唯一真相）', () {
      final out = capabilityOptionsByCapability(
        const {},
        const ['asr'],
        const {'asr': ['self-hosted-asr']},
      );
      expect(out['asr']!.map((o) => o.id).toList(), ['self-hosted-asr']);
      expect(out['asr']!.single.label, 'self-hosted-asr');
    });

    test('这台大脑没注册任何引擎 ⇒ 那一档是空列表（不是「没有这一档」）', () {
      final out = capabilityOptionsByCapability(
        catalog,
        const ['asr', 'tts'],
        const {'asr': [], 'tts': []},
      );
      expect(out['asr'], isEmpty);
      expect(out['tts'], isEmpty);
      // ⚠️ llm 档不受影响。
      expect(out['llm']!.length, 1);
    });

    test('大脑没给 engineResolved ⇒ 全部按目录面（老大脑不许把界面画空）', () {
      final out = capabilityOptionsByCapability(catalog, const [], const {});
      expect(out['asr']!.length, 3);
      expect(out['tts']!.length, 1);
    });
  });

  group('image_gen：候选＝已注册 ∪ 目录面（大脑那条云端腿）', () {
    test('⚠️ 已注册的在前、目录面的排后、同 id 只留一条且用目录面的显示名', () {
      final out = capabilityOptionsByCapability(
        const {
          'image_gen': [
            CapabilityModelCandidate(id: 'moss-image', label: 'Candle · MOSS'),
            CapabilityModelCandidate(id: 'cogview-4', label: 'Zhipu · CogView-4'),
          ],
        },
        const ['image_gen'],
        const {
          'image_gen': ['moss-image'],
        },
      );
      expect(
        out['image_gen']!.map((o) => o.id).toList(),
        ['moss-image', 'cogview-4'],
        reason: '本地注册的先列（它们一定解析得到），云端目录的补在后面',
      );
      expect(
        out['image_gen']!.first.label,
        'Candle · MOSS',
        reason: '同一个 id 两套显示名更让人困惑 ⇒ 用目录面那份',
      );
    });

    test('⚠️ asr 不许把目录面的 id 并进来（voice 面没有云端腿 ⇒ 选了必然失败）',
        () {
      final out = capabilityOptionsByCapability(
        const {
          'asr': [
            CapabilityModelCandidate(id: 'whisper-base', label: 'Whisper base'),
          ],
        },
        const ['asr'],
        const {
          'asr': ['whisper-model'],
        },
      );
      expect(out['asr']!.map((o) => o.id).toList(), ['whisper-model']);
    });

    test('⚠️ asr/tts：**云供应商**的目录 id 并进来（云腿落地，小米 MiMo）', () {
      final out = capabilityOptionsByCapability(
        const {
          'asr': [
            CapabilityModelCandidate(id: 'whisper-base', label: '本地 · whisper-base'),
            CapabilityModelCandidate(
              id: 'mimo-v2.5-asr',
              label: 'Xiaomi MiMo · mimo-v2.5-asr',
              cloud: true,
            ),
          ],
          'tts': [
            CapabilityModelCandidate(
              id: 'mimo-v2.5-tts',
              label: 'Xiaomi MiMo · mimo-v2.5-tts',
              cloud: true,
            ),
            CapabilityModelCandidate(
              id: 'mimo-v2.5-tts-voiceclone',
              label: 'Xiaomi MiMo · mimo-v2.5-tts-voiceclone',
              cloud: true,
            ),
            CapabilityModelCandidate(
              id: 'mimo-v2.5-tts-voicedesign',
              label: 'Xiaomi MiMo · mimo-v2.5-tts-voicedesign',
              cloud: true,
            ),
          ],
          // ⚠️ 官方目录里的**对话**那三条（2026-11-15 逐字）⇒ ⇒ 负控：
          // 它们不许混进语音档。
          'llm': [
            CapabilityModelCandidate(
              id: 'mimo-v2.6-pro',
              label: 'Xiaomi MiMo · mimo-v2.6-pro',
              cloud: true,
            ),
            CapabilityModelCandidate(
              id: 'mimo-v2.6-flash',
              label: 'Xiaomi MiMo · mimo-v2.6-flash',
              cloud: true,
            ),
            CapabilityModelCandidate(
              id: 'mimo-v2.6-pro-ultraspeed',
              label: 'Xiaomi MiMo · mimo-v2.6-pro-ultraspeed',
              cloud: true,
            ),
          ],
        },
        const ['asr', 'tts'],
        const {
          'asr': ['whisper-model'],
          'tts': <String>[],
        },
      );
      // 已注册的在前；目录面里**只有云的**补进来，内置的 whisper-base
      // 不许回来（那是「选了必然失败」的另一族）。
      expect(
        out['asr']!.map((o) => o.id).toList(),
        ['whisper-model', 'mimo-v2.5-asr'],
      );
      // 本地一个都没注册 ⇒ 目录面里云的 MiMo（官方三条 TTS）就是全部候选。
      expect(out['tts']!.map((o) => o.id).toList(), [
        'mimo-v2.5-tts',
        'mimo-v2.5-tts-voiceclone',
        'mimo-v2.5-tts-voicedesign',
      ]);
    });

    test('⚠️ 不可用提醒：云模型 id（在目录面里）不算「用不了」', () {
      final out = unusableCapabilityDefaults(
        const {'asr': 'mimo-v2.5-asr', 'tts': 'mimo-v2.5-tts', 'image_gen': 'cogview-4'},
        const ['asr', 'tts', 'image_gen'],
        const {
          'asr': ['whisper-model'],
          'tts': <String>[],
          'image_gen': <String>[],
        },
        catalog: const {
          'asr': ['mimo-v2.5-asr'],
          'tts': ['mimo-v2.5-tts'],
          'image_gen': ['cogview-4'],
        },
      );
      expect(out, isEmpty);
    });

    test('⚠️ 内置目录的本地 id 照旧要报 —— 界面不给的 id（云腿分流后）', () {
      // 调用方（capability_default_section）传的是**下拉里真有的 id**
      // （已注册 ∪ 目录面云条目）⇒ 内置的 whisper-base 被并集排除 ⇒
      // 不在放行表里 ⇒ ⇒ 照旧「用不了」。
      final out = unusableCapabilityDefaults(
        const {'asr': 'whisper-base'},
        const ['asr'],
        const {
          'asr': ['whisper-model'],
        },
        catalog: const {
          'asr': ['mimo-v2.5-asr'],
        },
      );
      expect(out, hasLength(1));
      expect(out.single.modelId, 'whisper-base');
    });

    test('⚠️ 不可用提醒：image_gen 的云模型 id（在目录面里）不算「用不了」', () {
      final out = unusableCapabilityDefaults(
        const {'image_gen': 'cogview-4'},
        const ['image_gen'],
        const {'image_gen': <String>[]},
        catalog: const {
          'image_gen': ['cogview-4'],
        },
      );
      expect(out, isEmpty);
    });

    test('⚠️ 放行不是「一律不报」：真解析不到的 id 照旧要说', () {
      // asr 档里**不在**放行表的 id（既没注册、界面也没给）⇒ 照旧要说。
      // （whisper-base 这类内置 id 已由云腿分流挡在下拉外 ⇒ 不传进来。）
      final asr = unusableCapabilityDefaults(
        const {'asr': 'gone-model'},
        const ['asr'],
        const {
          'asr': ['whisper-model'],
        },
        catalog: const {
          'asr': ['mimo-v2.5-asr'],
        },
      );
      expect(asr, hasLength(1));
      // image_gen 里两处都不在的 id：同样要说。
      final img = unusableCapabilityDefaults(
        const {'image_gen': 'not-anywhere'},
        const ['image_gen'],
        const {'image_gen': <String>[]},
        catalog: const {
          'image_gen': ['cogview-4'],
        },
      );
      expect(img, hasLength(1));
    });
  });

  group('unusableCapabilityDefaults —— 当前默认值此刻用不了', () {
    test('指向没注册的 id ⇒ 判为「用不了」（存得进去、用不了）', () {
      final out = unusableCapabilityDefaults(
        const {'asr': 'whisper-base', 'tts': 'voxcpm2'},
        const ['asr', 'tts'],
        const {
          'asr': ['sensevoice-small'],
          'tts': ['voxcpm2'],
        },
      );
      expect(out.length, 1);
      expect(out.single.capability, 'asr');
      expect(out.single.modelId, 'whisper-base');
    });

    test('不按引擎 id 解析的档 ⇒ 不说「用不了」（客户端没有依据判断）', () {
      final out = unusableCapabilityDefaults(
        const {'llm': 'some-cloud-model'},
        const ['asr'],
        const {'asr': ['sensevoice-small']},
      );
      expect(out, isEmpty);
    });

    test('空值 / 没配 ⇒ 不算「用不了」', () {
      final out = unusableCapabilityDefaults(
        const {'asr': '   '},
        const ['asr'],
        const {'asr': ['sensevoice-small']},
      );
      expect(out, isEmpty);
    });

    test('大脑没给 engineResolved ⇒ 一条都不判（不许凭空指控）', () {
      final out = unusableCapabilityDefaults(
        const {'asr': 'whisper-base'},
        const [],
        const {},
      );
      expect(out, isEmpty);
    });

    test('⚠️「盘上有」⇒ 放行（2026-12-20 真机读数驱动 —— 报假红条就是这一格）',
        () {
      // ⚠️ 真机逐字：「向量模型 · wemm-embedding-2b」被报成「这台大脑还没
      // 注册 —— 设置存住了，但引擎注册前跑不起来」⇒ ⇒ 而**盘上真的有**那份
      // 权重（2,227,999,488 B，两件并排）⇒ ⇒ 真机 POST `/v1/embeddings`
      // ⇒ ⇒ **2048 维、26 s 出结果** ⇒ ⇒ **那条路本来就能跑** ⇒ ⇒
      // 红条是**假话**。
      final out = unusableCapabilityDefaults(
        const {'embedding': 'wemm-embedding-2b'},
        const [],
        const {
          'embedding': <String>[],
        },
        localOnDisk: const {
          'embedding': <String>['wemm-embedding-2b'],
        },
      );
      expect(out, isEmpty);
    });

    test('⚠️ 负控：盘上没有 ⇒ 照旧要报（放行不是「一律不报」）', () {
      // 盘上是**别的**那一枚 ⇒ ⇒ 这一枚不在盘上 ⇒ ⇒ 照旧报。
      final out = unusableCapabilityDefaults(
        const {'embedding': 'wemm-embedding-2b'},
        const [],
        const {
          'embedding': <String>[],
        },
        localOnDisk: const {
          'embedding': <String>['all-minilm-l6-v2'],
        },
      );
      expect(out.length, 1);
      expect(out.single.modelId, 'wemm-embedding-2b');
      // 这一档压根不在「盘上」那张表里 ⇒ ⇒ 照旧报。
      final out2 = unusableCapabilityDefaults(
        const {'embedding': 'wemm-embedding-2b'},
        const [],
        const {
          'embedding': <String>[],
        },
      );
      expect(out2.length, 1);
      expect(out2.single.modelId, 'wemm-embedding-2b');
    });
  });
  // ⚠️ **一键修复**（2026-12-20）—— 判据说真话之后，红条里剩下那一批是
  // **真的**用不了 ⇒ ⇒ 只报一条红字 ＝ 把活留给用户 ⇒ ⇒ 给一个「重置成
  // 「不指定」」的一键出口。
  group('clearedCapabilityDefaults —— 一键修复（重置成「不指定」）', () {
    test('只清掉点名的那几档；别的档位一个字不许动', () {
      final next = clearedCapabilityDefaults(
        local: const {
          'llm': 'mimo-v2.6-flash',
          'embedding': 'wemm-embedding-2b',
        },
        remote: const {
          'llm': 'mimo-v2.6-flash',
          'asr': 'mimo-v2.5-asr',
          'embedding': 'wemm-embedding-2b',
        },
        capabilities: const ['embedding'],
      );
      expect(next.containsKey('embedding'), isFalse);
      expect(next['asr'], 'mimo-v2.5-asr');
      expect(next['llm'], 'mimo-v2.6-flash');
    });

    test('⚠️ 基线是「本地副本 ∪ 大脑当前值」（大脑那一面是整份替换）', () {
      // 只拿本地那份去发 ⇒ ⇒ 大脑那边设过的档位会被抹掉。
      final next = clearedCapabilityDefaults(
        local: const {'llm': 'mimo-v2.6-flash'},
        remote: const {'asr': 'mimo-v2.5-asr'},
        capabilities: const ['embedding'],
      );
      expect(next, {'llm': 'mimo-v2.6-flash', 'asr': 'mimo-v2.5-asr'});
    });

    test('空名单 ⇒ 原样返回（不许顺手抹别的档）', () {
      final next = clearedCapabilityDefaults(
        local: const {'llm': 'mimo-v2.6-flash'},
        remote: const {'asr': 'x'},
        capabilities: const [],
      );
      expect(next, {'llm': 'mimo-v2.6-flash', 'asr': 'x'});
    });
  });
  // ⚠️ **两件事分居两面**（2026-11-20）—— 大脑面说「大脑有哪些档」（能力
  // 目录），大脑面说「用哪个」（默认模型）⇒ ⇒ 下面这两个 view 各读各的那
  // 一半 ⇒ ⇒ 混在一处读 = 读到空表（失败长得像成功）。
  group('CapabilityDefaultsView.fromJson —— 能力目录面（大脑）', () {
    test('解析词表', () {
      final view = CapabilityDefaultsView.fromJson({
        'capabilities': ['llm', 'asr'],
      });
      expect(view.capabilities, ['llm', 'asr']);
    });

    test('形状不对时不炸（大脑改了形状也不能白屏）', () {
      final view = CapabilityDefaultsView.fromJson({
        'capabilities': 'not-a-list',
        'engine_resolved': 'not-a-list',
        'registered': 'not-a-map',
        'per_lobe_capable': 'not-a-list',
        'served': 'not-a-list',
      });
      expect(view.capabilities, isEmpty);
      expect(view.engineResolved, isEmpty);
      expect(view.registered, isEmpty);
      expect(view.perLobeCapable, isNull);
      expect(view.served, isEmpty);
    });

    test('engine_resolved / registered 一起解析（两套 id 命名空间的分界线）', () {
      final view = CapabilityDefaultsView.fromJson({
        'capabilities': ['asr', 'tts'],
        // ⚠️ **目录面不带默认值了**（2026-11-20 默认模型迁大脑面）⇒ ⇒ 载荷
        // 里那个 defaults 键不再存在 ⇒ ⇒ 这一面只说「大脑有哪些档」。
        'engine_resolved': ['asr', 'tts'],
        'registered': {
          'asr': ['sensevoice-small'],
          'tts': [],
        },
      });
      expect(view.engineResolved, ['asr', 'tts']);
      expect(view.registered['asr'], ['sensevoice-small']);
      // ⚠️ **空列表 = 这台大脑此刻没注册这类引擎**（不是「没有这个能力」）。
      expect(view.registered['tts'], isEmpty);
    });

    test('⚠️ global_default_consumed 解析（新大脑那一格：全局默认有人读）', () {
      final view = CapabilityDefaultsView.fromJson({
        'capabilities': ['asr', 'tts', 'video_gen', 'translation'],
        'engine_resolved': ['asr', 'tts'],
        // ⚠️ **翻译那一档的读者是颞叶进程**（大脑自己没有翻译端点）⇒ ⇒
        // 它**不在** engine_resolved 里，却**在**这一格里 ⇒ ⇒ 两列是
        // **两句话**（合并成一个字段 ⇒ 客户端会把「按 id 解析」误当成
        // 「没人读」）。
        'global_default_consumed': [
          'asr',
          'tts',
          'video_gen',
          'translation',
        ],
      });
      expect(view.globalDefaultConsumed, [
        'asr',
        'tts',
        'video_gen',
        'translation',
      ]);
    });

    test('⚠️ 老大脑（没有 global_default_consumed）⇒ null（大脑没说）', () {
      final view = CapabilityDefaultsView.fromJson({
        'capabilities': ['asr'],
        'engine_resolved': ['asr'],
      });
      expect(
        view.globalDefaultConsumed,
        isNull,
        reason: 'null ＝ 大脑没说 ⇒ ⇒ 客户端退回旧口径（不许当成「一档都不支持」）',
      );
    });

    test('老大脑（没有 engine_resolved）⇒ 不许编出 registered', () {
      final view = CapabilityDefaultsView.fromJson({
        'capabilities': ['asr'],
        // ⚠️ 目录面不带默认值了（2026-11-20 默认模型迁大脑面）⇒ ⇒ 当前
        // 默认值那一格在大脑面那份（见下面那个 group）。
      });
      expect(view.engineResolved, isEmpty);
      expect(view.registered, isEmpty);
    });
  });

  group('BrainModelDefaultsView.fromJson —— 大脑面那份（默认模型的唯一真源）', () {
    test('⚠️ 大脑面那份是**平铺两格**（defaults / lobe_defaults 不套两层）', () {
      // ⚠️ 这一条钉的是**线形**：大脑面那条路由（GET /model/defaults）的
      // 线形已定为**平铺两格** ⇒ ⇒ 套两层（{defaults:{defaults:{…}}}）是
      // **老形** ⇒ ⇒ 认它是兼容期的事，不许当成新线形。
      final view = BrainModelDefaultsView.fromJson({
        'defaults': {'asr': 'whisper-1'},
        'lobe_defaults': {
          'temporal': {'asr': 'whisper-1'},
        },
      });
      expect(view.defaults, {'asr': 'whisper-1'});
      expect(view.lobeDefaults, {
        'temporal': {'asr': 'whisper-1'},
      });
    });

    test('⚠️ 嵌套两层的老形状也认（兼容期不许把老客户端打瞎）', () {
      final view = BrainModelDefaultsView.fromJson({
        'defaults': {
          'defaults': {'asr': 'whisper-1'},
        },
        'lobe_models': {
          'lobe_models': {
            'temporal': {'asr': 'whisper-1'},
          },
        },
      });
      expect(view.defaults, {'asr': 'whisper-1'});
      expect(view.lobeDefaults, {
        'temporal': {'asr': 'whisper-1'},
      });
    });

    test('⚠️ 空串值不进表（配了但没配 = 失败长得像成功）', () {
      final view = BrainModelDefaultsView.fromJson({
        'defaults': {'asr': '   '},
        'lobe_defaults': {
          'temporal': {'asr': '   '},
        },
      });
      expect(view.defaults, isEmpty);
      expect(view.lobeDefaults, isEmpty);
    });

    test('形状不对时不炸（大脑改了形状也不能白屏）', () {
      final view = BrainModelDefaultsView.fromJson({
        'defaults': 'not-a-map',
        'lobe_defaults': 'not-a-map',
      });
      expect(view.defaults, isEmpty);
      expect(view.lobeDefaults, isEmpty);
    });
  });

  group('mergeCapabilityDefaultsForPush', () {
    test('基线 = 本地副本 ∪ 大脑当前值（别把另一边的档位抹掉）', () {
      final next = mergeCapabilityDefaultsForPush(
        local: {'tts': 'tts-local'},
        remote: {'asr': 'whisper-1'},
        capability: 'llm',
        model: 'gpt-4o',
      );
      expect(next, {
        'tts': 'tts-local',
        'asr': 'whisper-1',
        'llm': 'gpt-4o',
      });
    });

    test('清空一档 ⇒ 那一档被删掉（不是空串）', () {
      final next = mergeCapabilityDefaultsForPush(
        local: {'asr': 'whisper-1', 'tts': 'tts-1'},
        remote: const {},
        capability: 'asr',
        model: null,
      );
      expect(next.containsKey('asr'), isFalse);
      expect(next['tts'], 'tts-1');
    });
  });

  group('consumedCapabilityTiers / unconsumedCapabilityTiers —— 哪几档选了真有用', () {
    // 大脑 HEAD 的词表（11 档，逐字照大脑的顺序）。
    const capabilities = [
      'llm',
      'asr',
      'tts',
      'vad',
      'rerank',
      'embedding',
      'vision',
      'forecast',
      'image_gen',
      // ⚠️ **第 10 档**（2026-11-16）—— 视频生成有自己的桶了。
      'video_gen',
      // ⚠️ **第 11 档**（2026-11-19）—— 翻译（翻译模型 ＝ 一枚 chat 模型）。
      'translation',
    ];
    const engineResolved = ['asr', 'tts', 'image_gen'];
    // ⚠️ **大脑 2026-11-22 新下发的那一格**：「全局默认**真的有人读**」的
    // 那几档 —— 语音识别 / 语音合成 / 图片生成 / **视频生成** / **翻译**。
    //
    // ⚠️ **翻译那一档的读者是颞叶进程**（不是大脑自己）⇒ ⇒ 它不在
    // `engine_resolved` 里（那一列说的是「按引擎 id 到注册表解析」）⇒ ⇒
    // 拿 `engine_resolved` 当代理 ⇒ ⇒ 视频与翻译**拿不到下拉**＝「存得进去、
    // 没人用」（用户原话：「全局视频模型 翻译模型 也需要支持配置」）。
    const globalDefaultConsumed = [
      'asr',
      'tts',
      'image_gen',
      'video_gen',
      'translation',
    ];

    test('只给大脑说「全局默认有人读」的档；顺序跟大脑词表走', () {
      expect(
        consumedCapabilityTiers(capabilities, globalDefaultConsumed),
        ['asr', 'tts', 'image_gen', 'video_gen', 'translation'],
      );
    });

    test('⚠️ 对话档不在分档里 —— 它走路由面（写进分档默认是死槽）', () {
      expect(
        consumedCapabilityTiers(capabilities, globalDefaultConsumed),
        isNot(contains(chatCapability)),
      );
      // 也不算「大脑不读」—— 它有读者，只是不在这张表里。
      expect(
        unconsumedCapabilityTiers(capabilities, globalDefaultConsumed),
        isNot(contains(chatCapability)),
      );
    });

    test('大脑不读的档单独列出来（拿去告诉用户，不给下拉）', () {
      expect(
        unconsumedCapabilityTiers(capabilities, globalDefaultConsumed),
        // ⚠️ **视频与翻译不在这一列了**（2026-11-22）—— 它们各自的全局
        // 默认**真的有人读**（大脑的 videos 门面 ＋ 颞叶的翻译档）⇒ ⇒
        // 界面给它们下拉是对的；说「没人读」才是撒谎。
        ['vad', 'rerank', 'embedding', 'vision', 'forecast'],
      );
    });

    test('两张表互补：词表 − 对话档 ＝ 有读者 ∪ 没读者，且不相交', () {
      final read = consumedCapabilityTiers(capabilities, globalDefaultConsumed);
      final notRead = unconsumedCapabilityTiers(capabilities, globalDefaultConsumed);
      expect(
        {...read, ...notRead},
        capabilities.where((c) => c != chatCapability).toSet(),
      );
      expect(read.toSet().intersection(notRead.toSet()), isEmpty);
    });

    test('⚠️ 大脑没说（老大脑没这一格）⇒ 退回旧口径（engine_resolved）', () {
      expect(
        consumedCapabilityTiers(capabilities, null, engineResolved),
        ['asr', 'tts', 'image_gen'],
      );
      expect(
        unconsumedCapabilityTiers(capabilities, null, engineResolved),
        ['vad', 'rerank', 'embedding', 'vision', 'forecast', 'video_gen', 'translation'],
      );
    });

    test('⚠️ 两处都没说 ⇒ 不替它判：除对话档外原样全给', () {
      expect(
        consumedCapabilityTiers(const ['llm', 'asr', 'tts'], null, const []),
        ['asr', 'tts'],
      );
      expect(
        unconsumedCapabilityTiers(const ['llm', 'asr', 'tts'], null, const []),
        isEmpty,
        reason: '没有依据 ⇒ 不许编一句「这几类没人读」',
      );
    });

    test('⚠️ 大脑说了「一档都不支持」⇒ 就一档都不给（不许退回全给）', () {
      expect(consumedCapabilityTiers(capabilities, const [], engineResolved), isEmpty);
      expect(
        unconsumedCapabilityTiers(capabilities, const [], engineResolved),
        capabilities.where((c) => c != chatCapability).toList(),
      );
    });
  });

  /// ⚠️ **第 10 档 `video_gen`**（2026-11-16）—— 「词表里有」与「大脑
  /// 服务」是**两句话**。
  ///
  /// ⚠️ 大脑 → neuron **整条链没有视频生成端点** ⇒ ⇒ 这一档在词表里、
  /// 大脑**不服务** ⇒ ⇒ 客户端必须说清「这一档现在调不了」。
  group('第 10 档 video_gen —— 「词表里有」≠「大脑服务」', () {
    test('大脑没给 served（老大脑）⇒ 视频那一档判为「不服务」', () {
      expect(isServedCapability('video_gen', null), isFalse);
      // 负控：别的档照旧服务（不许一刀切全灭）。
      expect(isServedCapability('image_gen', null), isTrue);
      expect(isServedCapability('llm', null), isTrue);
      expect(encephalonUnservedTiers, {'video_gen'});
    });

    test('大脑给了 served ⇒ 以大脑为准（将来大脑真加了门面就自动放行）', () {
      expect(isServedCapability('video_gen', const ['llm', 'image_gen']), isFalse);
      expect(
        isServedCapability('video_gen', const ['llm', 'image_gen', 'video_gen']),
        isTrue,
      );
    });

    test('配了视频那一档 ⇒ 要报「用不了」（大脑不服务，不是引擎没注册）', () {
      final out = unusableCapabilityDefaults(
        const {'video_gen': 'MiniMax-H3'},
        const [],
        const {},
      );
      expect(out, hasLength(1));
      expect(out.single.capability, 'video_gen');
      expect(out.single.modelId, 'MiniMax-H3');
    });

    test('大脑说服务了这一档 ⇒ 不再报（大脑说了算）', () {
      final out = unusableCapabilityDefaults(
        const {'video_gen': 'MiniMax-H3'},
        const [],
        const {},
        served: const ['llm', 'video_gen'],
      );
      expect(out, isEmpty);
    });

    test('CapabilityDefaultsView 解析 served（老大脑没这个字段 ⇒ 空表）', () {
      final view = CapabilityDefaultsView.fromJson({
        'capabilities': ['llm', 'video_gen'],
        'served': ['llm'],
      });
      expect(view.served, ['llm']);
      final old = CapabilityDefaultsView.fromJson({
        'capabilities': ['llm', 'video_gen'],
      });
      expect(old.served, isEmpty);
    });
  });

  /// ⚠️⚠️ **2026-12-06 用户逐字**：「生成图片的模型我没有下载 mossimage
  /// 但是还是能选是为什么」⇒ ⇒ 根因：**目录面里「还没下载」的本地权重被
  /// 整档并进下拉**（`image_gen` 在 `catalogResolvedTiers` 里、而**不在**
  /// `cloudOnlyUnionTiers` 里 ⇒ ⇒ 内置目录那半**整档并**）⇒ ⇒ 选它 ⇒ ⇒
  /// 出图时大脑按 id 去引擎注册表找 ⇒ ⇒ 没下载就没注册 ⇒ ⇒
  /// `ModelNotRegistered`（**存得进去、用不了**）。
  ///
  /// ⚠️ **判据是大脑那一列 `available`（盘上真的有吗）** ⇒ ⇒ 客户端只搬运。
  group('本地候选：没下载的权重不许进下拉（2026-12-06 那一刀）', () {
    test('⚠️ 本地（内置目录）候选 available=false ⇒ 不进下拉', () {
      final out = capabilityOptionsByCapability(
        const {
          'image_gen': [
            CapabilityModelCandidate(
              id: 'moss-image',
              label: '本地 neuron（内置） · moss-image',
              available: false,
            ),
            CapabilityModelCandidate(
              id: 'cogview-4',
              label: 'Zhipu · CogView-4',
              cloud: true,
            ),
          ],
        },
        const ['image_gen'],
        const {'image_gen': <String>[]},
      );
      expect(
        out['image_gen']!.map((o) => o.id).toList(),
        ['cogview-4'],
        reason: 'moss-image 没下载 ⇒ 选了必然 ModelNotRegistered ⇒ 不许进下拉',
      );
    });

    test('⚠️ 本地候选 available=true ⇒ 进下拉（下载过就选得动）', () {
      final out = capabilityOptionsByCapability(
        const {
          'image_gen': [
            CapabilityModelCandidate(
              id: 'moss-image',
              label: '本地 neuron（内置） · moss-image',
              available: true,
            ),
          ],
        },
        const ['image_gen'],
        const {'image_gen': <String>[]},
      );
      expect(out['image_gen']!.map((o) => o.id).toList(), ['moss-image']);
    });

    test('⚠️ available 缺席（老大脑没这字段）⇒ 照旧进下拉', () {
      final out = capabilityOptionsByCapability(
        const {
          'image_gen': [
            CapabilityModelCandidate(
              id: 'moss-image',
              label: '本地 neuron（内置） · moss-image',
            ),
          ],
        },
        const ['image_gen'],
        const {'image_gen': <String>[]},
      );
      expect(
        out['image_gen']!.map((o) => o.id).toList(),
        ['moss-image'],
        reason: '「判不了」不许被当成「没有」⇒ ⇒ 老大脑不许把候选清空',
      );
    });

    test('⚠️ 云候选不受这一格约束（云模型不在本机跑）', () {
      final out = capabilityOptionsByCapability(
        const {
          'image_gen': [
            CapabilityModelCandidate(
              id: 'cogview-4',
              label: 'Zhipu · CogView-4',
              cloud: true,
              available: false,
            ),
          ],
        },
        const ['image_gen'],
        const {'image_gen': <String>[]},
      );
      expect(out['image_gen']!.map((o) => o.id).toList(), ['cogview-4']);
    });

    test('⚠️ 负控：已注册面里的 id 不受这一格约束（注册过就解析得到）', () {
      final out = capabilityOptionsByCapability(
        const {
          'image_gen': [
            CapabilityModelCandidate(
              id: 'moss-image',
              label: '本地 neuron（内置） · moss-image',
              available: false,
            ),
          ],
        },
        const ['image_gen'],
        const {
          'image_gen': ['moss-image'],
        },
      );
      expect(
        out['image_gen']!.map((o) => o.id).toList(),
        ['moss-image'],
        reason: '已注册面是「大脑此刻真的解析得到」的那一份 ⇒ 不许被目录面的标志挡掉',
      );
    });

    test('⚠️ 搬运判据：大脑那一列 available 真的被带进候选', () {
      final out = capabilityCandidatesByCapability([
        const RegisteredProvider(
          id: 'builtin-neuron',
          name: '本地 neuron（内置）',
          baseUrl: 'http://127.0.0.1:60080',
          apiStandard: 'openai',
          enabled: true,
          builtin: true,
          providerType: 'neuron',
          models: [
            RegisteredModel(
              id: 'moss-image',
              name: 'moss-image',
              capability: 'image_gen',
              available: false,
            ),
            RegisteredModel(
              id: 'moss-image-2',
              name: 'moss-image-2',
              capability: 'image_gen',
              available: true,
            ),
          ],
        ),
      ]);
      expect(
        out['image_gen']!.map((c) => (c.id, c.available)).toList(),
        [
          ('moss-image', false),
          ('moss-image-2', true),
        ],
        reason: '不搬运这一列 ⇒ ⇒ 下拉里分不出「有没有下载」',
      );
      expect(out['image_gen']!.every((c) => c.cloud == false), isTrue);
    });
  });

  group('盘上有的本地模型也并进来（2026-12-06 查出来的两端不同形）', () {
    // ⚠️ **为什么要有这一格**：asr/tts 那两档的目录面本地条目被
    // 「大脑按 id 解析」挡在外面 ⇒ ⇒ 产品里「已注册面」是**空的**（没人设
    // NEURON_TTS_RUNTIME）⇒ ⇒ 「下载完就能选」落空 ⇒ ⇒ 用户装了 42 MB 的
    // vits-zh-aishell3 却在下拉里看不见它。
    //
    // ⚠️ 移动端 2026-12-04 补过这一段、桌面端一直没补 ⇒ ⇒ **两端不同形**
    // ⇒ ⇒ 桌面端 2026-12-06 补齐，两端各钉一条同款判据。
    final ttsCatalog = <String, List<CapabilityModelCandidate>>{
      'tts': [
        const CapabilityModelCandidate(
          id: 'vits-zh-aishell3',
          label: '本地 neuron（内置） · vits-zh-aishell3',
          available: true,
        ),
        const CapabilityModelCandidate(
          id: 'mimo-v2.5-tts',
          label: 'Xiaomi MiMo · mimo-v2.5-tts',
          cloud: true,
        ),
      ],
    };

    test('下载完的本地模型 ⇒ 进 tts 下拉（裸名 id）', () {
      final out = capabilityOptionsByCapability(
        ttsCatalog,
        const ['tts'],
        const {'tts': <String>[]},
        localOnDisk: const {'tts': <String>['vits-zh-aishell3']},
      );
      expect(out['tts']!.map((o) => o.id).toList(), [
        'mimo-v2.5-tts',
        'vits-zh-aishell3',
      ]);
    });

    test('负控：不在「盘上」那张表里 ⇒ 不许进下拉（没下载＝选了必然失败）', () {
      final out = capabilityOptionsByCapability(
        ttsCatalog,
        const ['tts'],
        const {'tts': <String>[]},
      );
      expect(out['tts']!.map((o) => o.id).toList(), ['mimo-v2.5-tts']);
    });

    test('目录面里没有这一档 ⇒ 「盘上」那批也要列出来（不许整档跳过）', () {
      final out = capabilityOptionsByCapability(
        const {},
        const ['tts'],
        const {'tts': <String>[]},
        localOnDisk: const {'tts': <String>['vits-zh-aishell3']},
      );
      expect(out['tts']!.map((o) => o.id).toList(), ['vits-zh-aishell3']);
    });
  });

  group('localOnDiskIdsByCapability —— 盘上事实按能力档分组', () {
    test('下载完的那枚 ⇒ 归到它那一档（裸名 id）', () {
      final out = localOnDiskIdsByCapability([
        const NeuronCatalogEntry(
          id: 'tts/vits-zh-aishell3',
          engine: 'tts',
          available: true,
          // ⚠️ **真值**：42,148,978 B ／ 7 件（int8 onnx 39,870,124 ＋
          // lexicon 2,042,943 ＋ tokens 1,671 ＋ 四个 .fst 234,240）。
          sizeBytes: 42148978,
          fileCount: 7,
          capabilities: ['tts'],
        ),
      ]);
      expect(out['tts'], ['vits-zh-aishell3']);
    });

    test('负控：目录里有、目录是空的（零字节＋零文件）⇒ 不算盘上', () {
      final out = localOnDiskIdsByCapability([
        const NeuronCatalogEntry(
          id: 'tts/vits-zh-aishell3',
          engine: 'tts',
          available: true,
          sizeBytes: 0,
          fileCount: 0,
          capabilities: ['tts'],
        ),
      ]);
      expect(out['tts'], isNull);
    });

    test('负控：没下载的（available=false）⇒ 不算盘上', () {
      final out = localOnDiskIdsByCapability([
        const NeuronCatalogEntry(
          id: 'tts/vits-zh-aishell3',
          engine: 'tts',
          available: false,
          sizeBytes: 42148978,
          fileCount: 7,
          capabilities: ['tts'],
        ),
      ]);
      expect(out['tts'], isNull);
    });
  });
}
