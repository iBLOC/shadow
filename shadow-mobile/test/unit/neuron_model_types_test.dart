import 'package:flutter/widgets.dart' show Locale;
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
// ⚠️ **面与解析住在 client 那一侧**（施工单 M1）⇒ ⇒ 判据也从那儿取。
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/services/models/neuron_model_surface.dart';

/// **类型/分类面**（neuron 的 GET /v1/models/categories）—— 夹具照着
/// neuron 侧 src/models/category.rs 的 categories_surface 写。
///
/// ⚠️ **那三条「仅云端 API、没有开放权重」的条目在真面上是这么长的**：
/// engine ＝ engine_impl ＝ cloud、capabilities ＝ ['cloud']、type ＝
/// **null**（它们**没有**本地类型）⇒ ⇒ 客户端若再从 capabilities 派生
/// 档位 ⇒ ⇒ 就会长出一档「Cloud」。
Map<String, dynamic> faceJson({Map<String, dynamic> overrides = const {}}) {
  return <String, dynamic>{
    'object': 'model_categories',
    'contract': 'neuron.models.categories/1',
    'types': <Map<String, dynamic>>[
      <String, dynamic>{
        'id': 'llm',
        'label': 'llm',
        'kind': 'local',
        'local': true,
        'count': 12,
      },
      <String, dynamic>{
        'id': 'asr',
        'label': 'asr',
        'kind': 'local',
        'local': true,
        'count': 3,
      },
    ],
    'categories': <Map<String, dynamic>>[
      <String, dynamic>{
        'id': 'local_downloadable',
        'label': 'Local (downloadable)',
        'kind': 'local',
        'local': true,
        'count': 12,
      },
      <String, dynamic>{
        'id': 'cloud_only',
        'label': 'Cloud API only',
        'kind': 'cloud',
        'local': false,
        'reason': 'Cloud API model only — no open weights',
        'count': 3,
      },
    ],
    'model_types': <String, dynamic>{
      'llm/qwen3-0.6b': 'llm',
      'asr/whisper-base': 'asr',
    },
    'model_categories': <String, dynamic>{
      'llm/qwen3-0.6b': <String, dynamic>{
        'category': 'local_downloadable',
        'type': 'llm',
        'state': 'downloadable',
        'reason': null,
      },
      'cloud/qwen3.8-max': <String, dynamic>{
        'category': 'cloud_only',
        'type': null,
        'state': null,
        'reason': 'Cloud API model only — no open weights',
      },
    },
    ...overrides,
  };
}

void main() {
  group('neuron 类型/分类面（客户端这一层）', () {
    test('❶ 面解析：类型轴 ＋ 分类轴 ＋ 两张查找表都要在手', () {
      final face = parseNeuronCategoriesFace(faceJson());
      expect(face, isNotNull);
      expect(face!.contract, 'neuron.models.categories/1');
      expect(face.types.map((t) => t.id).toList(), ['llm', 'asr']);
      expect(face.categories.map((c) => c.id).toList(), [
        'local_downloadable',
        'cloud_only',
      ]);
      expect(face.modelTypes['llm/qwen3-0.6b'], 'llm');
      expect(face.modelCategories['cloud/qwen3.8-max']?.category, 'cloud_only');
    });

    test('❷ 本地档位＝类型面里 local 的那些，顺序＝neuron 给的顺序', () {
      final face = parseNeuronCategoriesFace(faceJson());
      expect(neuronLocalTypeIds(face), ['llm', 'asr']);
    });

    test('❸ 「Cloud」那一档结构上进不来 —— cloud 那一族没有本地类型', () {
      final face = parseNeuronCategoriesFace(faceJson());
      // ⚠️ **负控** —— 支持面里那几行的 capabilities 写的是 engine_impl
      //    （`cloud`）⇒ ⇒ 那一族在类型面的 `model_types` 里**没有** ⇒ ⇒
      //    查表查不到 ⇒ ⇒ 空。
      expect(neuronTypeOf(face, 'cloud/qwen3.8-max'), '');
      expect(neuronLocalTypeIds(face), isNot(contains('cloud')));
    });

    test('❹ 同族的那一条（engine_impl=mistralrs）也一样进不来', () {
      final face = parseNeuronCategoriesFace(faceJson());
      expect(neuronTypeOf(face, 'mistralrs/Qwen/Qwen3.8-2.4T-A95B'), '');
    });

    test('❺ 类型只来自 model_types 查找表 —— 条目自带的字面一概不算', () {
      final face = parseNeuronCategoriesFace(faceJson());
      // ⚠️ **面里的 `model_types` 有它 ⇒ 认**。
      expect(neuronTypeOf(face, 'llm/qwen3-0.6b'), 'llm');
      // ⚠️ **面里的 `model_types` 没有它 ⇒ 空**（不再按条目字面兜底 ——
      //    施工单 M4：类型**只**来自查找表）。
      expect(neuronTypeOf(face, 'llm/some-unknown'), '');
      expect(neuronTypeOf(face, 'whatever/x'), '');
    });

    test('❻ 云端那一族：分类＝cloud_only ＋ 带 neuron 的原话理由', () {
      final face = parseNeuronCategoriesFace(faceJson());
      final c = neuronCategoryOf(face, 'cloud/qwen3.8-max');
      expect(c?.category, 'cloud_only');
      expect(c?.reason, contains('no open weights'));
    });

    test('❼ 读不到面 ⇒ null（不是空面）—— 「读不到」与「没有类型」是两件事', () {
      expect(parseNeuronCategoriesFace(null), isNull);
      expect(parseNeuronCategoriesFace(<String, dynamic>{}), isNull);
      expect(
        parseNeuronCategoriesFace(<String, dynamic>{
          'types': <dynamic>[],
          'categories': <dynamic>[],
        }),
        isNull,
      );
      // ⚠️ **正控** —— 探针不是恒零的假读数。
      expect(parseNeuronCategoriesFace(faceJson()), isNotNull);
    });

    test('❽ 类型词那一行：类型面给了就只给那一个（不掺 capabilities）', () {
      final face = parseNeuronCategoriesFace(faceJson());
      expect(
        neuronTypeWords(
          face,
          'llm/qwen3-0.6b',
          capabilities: <String>['llm', 'vision'],
        ),
        <String>['llm'],
      );
      // ⚠️ **负控** —— 有类型面却没给 ⇒ 空（不拿 capabilities 顶）。
      expect(
        neuronTypeWords(
          face,
          'cloud/qwen3.8-max',
          capabilities: <String>['cloud'],
        ),
        isEmpty,
      );
      // ⚠️ **没有类型面 ⇒ 退回 capabilities**（老大脑没这一面时的旧口径；
      //    界面同时给一句提示说「类型面读不到」）。
      expect(
        neuronTypeWords(
          null,
          'llm/x',
          capabilities: <String>['llm'],
        ),
        <String>['llm'],
      );
    });

    test('❾ 分类 ⇒ 用户语言（未知分类原词透出，不许说成「其它」）', () async {
      final l10n = await AppLocalizations.delegate.load(const Locale('zh'));
      expect(
        neuronCategoryLabel(l10n, 'cloud_only'),
        '仅云端 API（没有开放权重）',
      );
      expect(neuronCategoryLabel(l10n, 'brand_new_family'), 'brand_new_family');
      expect(neuronCategoryLabel(l10n, ''), '');
    });

    test('❿ 分类轴按 id 查 —— local 是 true 还是 false 由 neuron 说', () {
      final face = parseNeuronCategoriesFace(faceJson());
      // ⚠️ **云端那一族 `local == false`** ⇒ ⇒ 客户端据此把它**挡在**本地
      //    档位之外（并进「下不了的那族」的那一族）。
      expect(neuronCategoryById(face, 'cloud_only')?.local, isFalse);
      expect(neuronCategoryById(face, 'local_downloadable')?.local, isTrue);
      // ⚠️ **认不出的分类 ⇒ null**（不许客户端自己补一族）。
      expect(neuronCategoryById(face, 'brand_new_family'), isNull);
    });
  });
}
