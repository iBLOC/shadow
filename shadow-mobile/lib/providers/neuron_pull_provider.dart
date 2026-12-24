import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:logging/logging.dart';

import '../asr_engine.dart';
import '../l10n/current_l10n.dart';
// ⚠️ **通知点回来的落点** —— `AppRoutes.models`（那一页就是下载面所在）。
import '../router/app_router.dart';
import '../services/background/background_run_provider.dart';
import '../services/models/known_models.dart';
import '../services/models/neuron_model_surface.dart';
import '../services/encephalon/encephalon_client.dart';
import 'model_metadata_provider.dart';
import 'encephalon_provider.dart';

/// neuron 本地模型**拉取状态**的唯一主人 —— 本地模型页与下载抽屉
/// **同看这一份**。
///
/// ## 为什么要有这一层（2026-12-04「本地模型页重做」刀）
///
/// 以前「目录＋任务＋轮询＋完成侧效」整个住在下载抽屉
/// （`NeuronDownloadSheet`）的 widget state 里 ⇒ 本地模型页要显示
/// 「已下载／下载中」就得自己再来一套 ⇒ ⇒ 同一件事两处实现 ⇒ 漂
/// （两份轮询、两份完成侧效 —— 元数据落两遍、ASR 注册两遍）。
/// 现在状态与动作搬进这一个 notifier，两个面只是**渲染**它。
///
/// ## 完成侧效（谁来做）
///
/// 任务从「在跑」翻到「成功」的那一拍（只有**盯着轮询的那一位**看得见
/// 翻转）：默认参数落 `model_metadata` ＋ ASR 条目自动注册引擎。
/// ⚠️ 用户把页面和抽屉都关掉之后没人轮询 ⇒ 那一拍没人看见 ⇒ 与旧
/// 行为同格（抽屉关了也一样）⇒ 重新进面时任务已是终态，元数据补不上
/// —— 已知边界，如实记。
class NeuronPullState {
  /// neuron 目录（null ＝ 还在拉）。
  final List<NeuronCatalogEntry>? catalog;

  /// ⚠️ **支持面**（neuron `GET /v1/models/supported`）—— 引擎当前真能跑
  /// 的模型，**含「支持但没有一键下载的办法」与「明确不支持」那两族**。
  ///
  /// ⚠️ **为什么目录面不够** —— 目录面（`/v1/models`）只收**可下载**的
  /// 条目 ⇒ ⇒ OCR 那一族（runtime-only）压根不在里面 ⇒ ⇒ 客户端**看不见**
  /// 它们 ⇒ ⇒ 用户以为「这产品没有 OCR」⇒ ⇒ 这一族必须从**支持面**来。
  final List<NeuronSupportedEntry>? supported;

  /// ⚠️ **类型/分类面**（neuron `GET /v1/models/categories`）—— 「模型类型」
  /// 与「为什么下不了」的**唯一来源**（2026-12-19「两端模型页改走 neuron
  /// 类型面」那一刀）。
  ///
  /// ⚠️ **读不到 ⇒ null**（不是空面）—— 「读不到」与「这台大脑没有类型」
  /// 是两件不同的事 ⇒ ⇒ 界面要能说「读不到」，不许假装「没有类型」。
  final NeuronCategoryFace? categories;

  /// 类型面读不到的原因（界面说真话）。
  final String? categoriesError;

  /// **读不到目录**的原因（界面说真话，不画成「没有模型」）。
  final String? error;

  /// 最近一次任务快照（jobId → job）。
  final Map<String, NeuronPullJob> jobs;

  /// 受理中的条目（防双击重复发起）。
  final Set<String> starting;

  /// 删除中的条目（防双击重复发起）。
  final Set<String> deleting;

  /// 要带给界面的一句话（ASR 注册失败等 —— notifier 没有 context，
  /// SnackBar 由界面 `ref.listen` 弹）。
  final String? notice;

  const NeuronPullState({
    this.catalog,
    this.supported,
    this.categories,
    this.categoriesError,
    this.error,
    this.jobs = const {},
    this.starting = const {},
    this.deleting = const {},
    this.notice,
  });

  /// ⚠️ **可空字段是「保留」语义**（`?? this.X`）—— 部分更新不许把
  /// 还没弹出去的 [notice]／还没显示的 [error] 顺手抹掉；真要清空走
  /// [clearNotice]／[NeuronPullNotifier.load] 开头那份**整字段重建**。
  NeuronPullState copyWith({
    List<NeuronCatalogEntry>? catalog,
    List<NeuronSupportedEntry>? supported,
    NeuronCategoryFace? categories,
    String? categoriesError,
    String? error,
    Map<String, NeuronPullJob>? jobs,
    Set<String>? starting,
    Set<String>? deleting,
    String? notice,
  }) {
    return NeuronPullState(
      catalog: catalog ?? this.catalog,
      supported: supported ?? this.supported,
      categories: categories ?? this.categories,
      categoriesError: categoriesError ?? this.categoriesError,
      error: error ?? this.error,
      jobs: jobs ?? this.jobs,
      starting: starting ?? this.starting,
      deleting: deleting ?? this.deleting,
      notice: notice ?? this.notice,
    );
  }

  /// 任务 → 目录条目（engine ＋ reference 各自对上就算同一条）。
  NeuronCatalogEntry? entryForJob(NeuronPullJob job) {
    for (final e in catalog ?? const <NeuronCatalogEntry>[]) {
      if (e.engine == job.engine && (e.defaultRepo ?? '') == job.reference) {
        return e;
      }
    }
    return null;
  }

  /// 一条目录条目对应的任务（我们发起的按 jobId；接上的按 engine＋reference）。
  NeuronPullJob? jobFor(NeuronCatalogEntry entry) {
    for (final j in jobs.values) {
      if (j.isActive &&
          j.engine == entry.engine &&
          j.reference == (entry.defaultRepo ?? '')) {
        return j;
      }
    }
    return null;
  }

  /// **还在跑的任务**（本地模型页「下载中」那一段）。
  List<NeuronPullJob> get activeJobs =>
      jobs.values.where((j) => j.isActive).toList(growable: false);
}

class NeuronPullNotifier extends StateNotifier<NeuronPullState> {
  static final _log = Logger('NeuronPullNotifier');

  final Ref _ref;
  Timer? _poll;

  /// ⚠️ **这一轮是不是「因为下载而拉起了前台服务」** —— 用来决定下载跑完
  /// 之后该不该把常驻服务停掉（用户自己开着「后台常驻」时**不许**停）。
  bool _downloadEngaged = false;

  NeuronPullNotifier(this._ref) : super(const NeuronPullState());

  EncephalonClient get _client => _ref.read(encephalonClientProvider);

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  /// 拉目录 ＋ 顺带接上**已经在跑**的任务（重开面不丢进度）。
  Future<void> load() async {
    // 显式清掉上一轮的 error（copyWith 是「保留」语义 ⇒ 清空走整字段
    // 重建；notice 不动 —— 它可能还没被界面弹出去）。
    state = NeuronPullState(
      catalog: state.catalog,
      supported: state.supported,
      categories: state.categories,
      // ⚠️ 显式清掉上一轮的类型面错误（copyWith 是「保留」语义 ⇒ 清空走
      // 整字段重建）。
      categoriesError: null,
      jobs: state.jobs,
      starting: state.starting,
      deleting: state.deleting,
      notice: state.notice,
    );
    try {
      final catalogFuture = _client.neuronCatalog();
      final jobsFuture = _client.neuronPullJobs();
      final catalog = await catalogFuture;
      final jobs = await jobsFuture;
      if (!mounted) return;
      state = state.copyWith(
        catalog: catalog,
        jobs: {for (final j in jobs) j.jobId: j},
      );
      _syncPolling();
      // ⚠️ **下载在跑 ⇒ ⇒ 前台服务保活**（见 [_syncBackgroundService]）。
      _syncBackgroundService();
      // ⚠️⚠️ **支持面**另读 —— **不挡列表**。
      //
      // ❶ 「支持但没有一键下载的办法」与「明确不支持」那两族**不在目录面
      //    里** ⇒ ⇒ 不读这一面 ⇒ ⇒ 用户看不见它们（用户以为「这产品没有
      //    OCR」）⇒ ⇒ 那一族必须露。
      // ❷ 但这一读**不许拖住列表** —— 老大脑没有这一面（404）／它慢 ⇒ ⇒
      //    目录那一面**先出**，那一族**后到** ⇒ ⇒ 「整个下载页卡在转圈」
      //    比「那一族晚到几秒」糟得多。
      unawaited(_loadSupported());
      // ⚠️⚠️ **类型/分类面**另读 —— **不挡列表**。
      //
      // ❶ 档位（本地模型页那一组的分组）**只**从这一面来 ⇒ ⇒ 客户端
      //    不许再从 `capabilities`／`engine` 两个字面自己派生（那样会把
      //    `engine_impl="cloud"` 的那几行派生成一档「Cloud」）。
      // ❷ 读不到 ⇒ ⇒ **只丢档位分组**（目录照常）⇒ ⇒ 老大脑（没有这一面）
      //    也能用这一页 ⇒ ⇒ 失败长得像「没有模型」比「下载页打不开」更糟。
      unawaited(_loadCategories());
    } catch (e) {
      // ⚠️ **读不到 ≠ 没有** —— 原因必须留给界面说真话。
      if (!mounted) return;
      state = state.copyWith(error: e.toString());
    }
  }

  /// **读支持面**（neuron `GET /v1/models/supported`）—— **不挡列表**。
  ///
  /// ⚠️ 读不到 ⇒ ⇒ **只丢那一族**（目录照常）⇒ ⇒ 老大脑（没有这一面）
  /// 也能用这一页 ⇒ ⇒ 失败长得像「没有模型」比「下载页打不开」更糟。
  Future<void> _loadSupported() async {
    try {
      final supported = await _client.neuronSupported();
      if (!mounted) return;
      state = state.copyWith(supported: supported);
    } catch (e) {
      _log.warning('读 neuron 支持面失败（那一族不露，目录照常）：$e');
    }
  }

  /// **读类型/分类面**（neuron `GET /v1/models/categories`）—— **不挡列表**。
  ///
  /// ⚠️ 读不到 ⇒ ⇒ **只丢档位分组**（目录照常）⇒ ⇒ 老大脑（没有这一面）
  /// 也能用这一页 ⇒ ⇒ 失败长得像「没有模型」比「下载页打不开」更糟。
  Future<void> _loadCategories() async {
    try {
      final face = await _client.neuronCategories();
      if (!mounted) return;
      state = state.copyWith(categories: face);
    } catch (e) {
      _log.warning('读 neuron 类型面失败（档位分组退回旧口径，目录照常）：$e');
      if (!mounted) return;
      state = state.copyWith(categoriesError: e.toString());
    }
  }

  /// ⚠️⚠️ **下载在跑 ⇒ ⇒ 前台服务必须在**（2026-12-05「后台下载」那一刀）
  ///
  /// App 退到后台 / 息屏 ⇒ ⇒ 系统可能掐掉进程 ⇒ ⇒ 大脑（连同正在下的
  /// 模型）一起没 ⇒ ⇒ 下载停在半路 ⇒ ⇒ 「切出去一会儿回来，下载不动了」。
  /// ⇒ ⇒ 下载期间拉起前台服务保活，**通知里带百分比** ⇒ ⇒ 用户在通知
  /// 栏看得见「下到哪儿了」。
  ///
  /// ⚠️ **下载跑完 ⇒ ⇒ 恢复常态** —— 用户自己开着「后台常驻」就保留
  /// 常驻通知（内容换回去）；没开 ⇒ ⇒ 停掉（别留用户没要求的常驻）。
  void _syncBackgroundService() {
    final active = state.activeJobs;
    if (active.isEmpty) {
      if (_downloadEngaged) {
        _downloadEngaged = false;
        _ref.read(backgroundRunProvider.notifier).releaseAfterDownload();
      }
      return;
    }
    _downloadEngaged = true;
    // ⚠️ **多条在跑 ⇒ 显示最靠前的那条**（百分比最高 ⇒ 最接近完成）。
    final job = active.reduce(
      (a, b) => (a.progressPercent ?? 0) >= (b.progressPercent ?? 0) ? a : b,
    );
    final l10n = currentL10n();
    final percent = job.percentLabel;
    final name = _shortModelName(job.reference);
    final text = percent == null ? name : '$percent · $name';
    _ref.read(backgroundRunProvider.notifier).ensureAliveForDownload(
      title: l10n.modelDownloadRunningTitle,
      text: text,
      // ⚠️ **通知点回去落在本地模型页**（2026-12-06「通知点回 App」
      // 那一刀）—— 用户点那条下载通知 ⇒ ⇒ 期望直接看到「下到哪儿了」
      // ⇒ ⇒ 落在 `/models`（下载抽屉所在的那一页）。
      initialRoute: AppRoutes.models,
    );
  }

  /// 引用 → 短名（`modelscope:Qwen/Qwen3-0.6B` ⇒ ⇒ `Qwen3-0.6B`）。
  static String _shortModelName(String reference) {
    var s = reference;
    final colon = s.indexOf(':');
    if (colon >= 0) s = s.substring(colon + 1);
    final slash = s.lastIndexOf('/');
    if (slash >= 0) s = s.substring(slash + 1);
    return s.isEmpty ? reference : s;
  }

  /// 有活动任务 ⇒ 保证轮询在跑；没有 ⇒ 停表。
  void _syncPolling() {
    final anyActive = state.jobs.values.any((j) => j.isActive);
    if (anyActive) {
      _poll ??= Timer.periodic(
        const Duration(milliseconds: 2000),
        (_) => _tick(),
      );
    } else {
      _poll?.cancel();
      _poll = null;
    }
  }

  /// 轮询一拍：刷新任务快照；有任务刚跑到终态 ⇒ 刷目录（available 翻绿）。
  Future<void> _tick() async {
    try {
      final jobs = await _client.neuronPullJobs();
      if (!mounted) return;
      final finishedNow = jobs
          .where(
            (j) =>
                (j.isDone || j.isFailed) &&
                state.jobs[j.jobId]?.isActive == true,
          )
          .map((j) => j.jobId)
          .toList();
      state = state.copyWith(
        jobs: {for (final j in jobs) j.jobId: j},
      );
      // ⚠️ **下载在跑 ⇒ ⇒ 前台服务保活**（通知里带百分比）。
      _syncBackgroundService();
      if (finishedNow.isNotEmpty) {
        // ⚠️ **下载成功 ⇒ 默认参数自动落**（catalog_download 那一刀）——
        // 只挑「这一拍刚跑完且成功」的任务，失败/取消不落（盘上没有的
        // 模型不该有元数据徽章）。
        final succeeded = jobs
            .where((j) => finishedNow.contains(j.jobId) && j.isDone)
            .toList();
        for (final j in succeeded) {
          final entry = state.entryForJob(j);
          if (entry == null) continue;
          await _saveDefaultsFor(entry);
          // ⚠️ **ASR 模型下载完 ⇒ 自动注册那枚引擎**（「添加自持模型」
          // 这条出口自己把注册接上 —— 用户不用知道「注册」这一手）。
          await _registerAsrIfNeeded(entry);
        }
        await load();
      } else {
        _syncPolling();
      }
    } catch (_) {
      // 轮询失败不弹全局错误 —— 下一拍再试（界面已有任务快照可看）。
    }
  }

  /// 默认参数落盘 —— **best-effort**：失败只记日志（徽章缺一块 ≠ 下载
  /// 失败，轮询不该被它打断）。
  Future<void> _saveDefaultsFor(NeuronCatalogEntry entry) async {
    try {
      // ⚠️ **类型来自 neuron's 类型面** —— 客户端**不许**用自己那张
      //    「出厂默认表」里的能力词（那是客户端自造的第二份词表 ⇒ ⇒ 与
      //    neuron 的类型面必然漂 ⇒ ⇒ 两端看到的不是同一个东西）。
      final typeId = neuronTypeOf(state.categories, entry.id);
      await _ref
          .read(modelMetadataProvider.notifier)
          .save(
            catalogDownloadMetadata(
              modelId: entry.modelId,
              neuronTypes: typeId.isEmpty ? const <String>[] : <String>[typeId],
            ),
          );
    } catch (e) {
      _log.warning('目录模型默认参数落盘失败 (${entry.id}): $e');
    }
  }

  /// **下载完的 ASR 模型 ⇒ 自动注册**（大脑注册面 `engine=candle|whisper`
  /// ⇒ 200；`sherpa`／`tract` 那一族 ⇒ 500「Invalid ASR engine」）。
  ///
  /// ⚠️ **引擎名不猜**：用目录条目自带的 `engine_impl`（大脑自报的真
  /// AsrImpl 名），客户端不许自己拼。
  /// ⚠️ **失败要带出去**（[NeuronPullState.notice] ⇒ 界面弹 SnackBar，
  /// 不许静悄悄、也不许换个引擎名糊过去）。
  Future<void> _registerAsrIfNeeded(NeuronCatalogEntry entry) async {
    if (!shouldRegisterAsrEngine(entry)) {
      // ⚠️ 不注册的理由**要说清楚**（条目没带 asr 能力词／engine_impl）。
      _log.warning(
        '不注册 ASR 引擎（条目没带可用的 asr 能力词／engine_impl）(${entry.id})',
      );
      return;
    }
    final engine = entry.engineImpl;
    try {
      await _client.neuronRegisterModel(
        capability: 'asr',
        modelId: entry.modelId,
        engine: engine,
        pathOrRepo: entry.path,
      );
      _log.info('ASR 引擎已注册 (${entry.id}, engine=$engine)');
      // ⚠️⚠️ **有一枚引擎注册了 ⇒ ⇒ 「这台大脑还没装语音识别引擎」当场不
      // 算数** ⇒ ⇒ 旧的那条失败作废。
      //
      // ⚠️ **只作废那一句** —— 「配的那枚还没注册」可能仍然成立（注册的
      // 未必是档指的那一枚）⇒ ⇒ **不许把真错误一起吞掉**。
      AsrEngine.invalidateNoEngineFailure();
    } catch (e) {
      // ⚠️ **说真话**：注册失败 ≠ 下载失败，但**不许当没事发生**。
      _log.warning('ASR 引擎注册失败 (${entry.id}, engine=$engine): $e');
      if (mounted) state = state.copyWith(notice: '语音识别引擎注册失败：$e');
    }
  }

  /// 界面弹完 SnackBar 后把话收走（下一次变化才再触发监听）。
  void clearNotice() {
    if (state.notice != null) {
      state = NeuronPullState(
        catalog: state.catalog,
        supported: state.supported,
        error: state.error,
        jobs: state.jobs,
        starting: state.starting,
        deleting: state.deleting,
      );
    }
  }

  /// **删除一枚已下载模型** —— 走 **neuron's 删除面**
  /// （`POST /v1/models/delete`）⇒ ⇒ **neuron 执行删除**（客户端**不许**
  /// 自己删盘上的文件）⇒ ⇒ 回执三态由界面分型透出。
  ///
  /// ⚠️ **回执三态** —— `deleted`（删掉了）／`not_installed`（本来就没装
  /// ＝ **幂等成功**）／`partial`（删了一部分 ＝ 失败）。
  /// ⚠️ **失败抛给调用方** —— 确认对话框与 SnackBar 是界面那一格的事
  /// （页面与抽屉各自说真话）；这里的 `deleting` 闩只防双击。
  Future<NeuronRemovalReport> delete(NeuronCatalogEntry entry) async {
    state = state.copyWith(deleting: {...state.deleting, entry.id});
    try {
      final report = await _client.neuronDeleteModel(
        engine: entry.engine,
        id: entry.modelId,
      );
      await load();
      return report;
    } finally {
      if (mounted) {
        state = state.copyWith(
          deleting: state.deleting.where((id) => id != entry.id).toSet(),
        );
      }
    }
  }

  /// 发起下载：reference 用条目的 default_repo，id 用去前缀的 modelId。
  ///
  /// ⚠️ **[source] ＝ 点名一个源**（`modelscope` / `hf-mirror` /
  /// `huggingface`）—— 空 ⇒ ⇒ 让 **neuron 按优先级回退**（客户端**不许
  /// 自己排源、不许自己试哪个通** ⇒ ⇒ 那是 neuron 的事）。
  /// ⚠️ 失败**抛给调用方**（SnackBar 由界面弹）。
  Future<void> download(NeuronCatalogEntry entry, {String? source}) async {
    final reference = entry.defaultRepo;
    if (reference == null || reference.isEmpty) return;
    final key = entry.id;
    state = state.copyWith(starting: {...state.starting, key});
    try {
      final jobId = await _client.neuronPull(
        reference: reference,
        engine: entry.engine,
        // ⚠ **提交的是 [pullId]**（只剥引擎段、保留命名空间），不是
        // `modelId`（无条件剥第一段）—— 否则 neuron 落盘 id ＝ `engine/` ＋
        // 提交值 ⇒ ⇒ 目录面那一行永远点不亮（依据见
        // [NeuronCatalogEntry.pullId]）。
        id: entry.pullId,
        source: source,
      );
      if (!mounted) return;
      state = state.copyWith(
        jobs: {
          ...state.jobs,
          jobId: NeuronPullJob(
            jobId: jobId,
            status: 'pending',
            reference: reference,
            engine: entry.engine,
            bytesDownloaded: 0,
          ),
        },
      );
      _syncPolling();
    } finally {
      if (mounted) {
        state = state.copyWith(
          starting: state.starting.where((id) => id != key).toSet(),
        );
      }
    }
  }

  /// **某一枚模型的候选源**（neuron 的源清单面）—— 按优先级排 ＝
  /// 服务端回退的次序。
  ///
  /// ⚠️ **这一面要触网**（摘要住在源那边）⇒ ⇒ 慢一点是正常的 ⇒ ⇒ 界面
  /// 该转圈，不该报错。
  Future<List<NeuronModelSource>> sourcesFor(NeuronCatalogEntry entry) =>
      _client.neuronModelSources(entry.modelId, engine: entry.engine);

  /// 取消一个任务。失败抛给调用方（界面弹 SnackBar）。
  Future<void> cancel(String jobId) async {
    await _client.neuronPullCancel(jobId);
    await _tick();
  }
}

/// **keepAlive**（非 autoDispose）—— 页面与抽屉共用一份；轮询只在有
/// 活动任务时跑（`_syncPolling` 自己停表），没有任务时不占任何循环。
///
/// ⚠️ 构造**不发请求** —— 首次 `load()` 由进面的那一格（页面/抽屉的
/// initState 微任务）触发，不许在 provider 初始化的同步栈里碰网络。
final neuronPullProvider =
    StateNotifierProvider<NeuronPullNotifier, NeuronPullState>((ref) {
      return NeuronPullNotifier(ref);
    });
