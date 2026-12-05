import 'dart:convert';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../generated/l10n/app_localizations.dart';
import '../services/error_reporter.dart';
import '../services/ontology_client.dart';
import '../services/prefrontal_client.dart';

/// 本体客户端 —— 跟记忆面**同一个端脑地址、同一套门闩**。
///
/// ⚠️ 为什么每次都**现读**地址与钥匙：端脑起来之后宿主会把影子锁递进来
/// ⇒ ⇒ 存一份拷贝 ⇒ ⇒ 用的是**旧钥匙** ⇒ ⇒ 401 ⇒ ⇒ 失败长得像成功。
final ontologyClientProvider = Provider<OntologyClient>((ref) {
  return OntologyClient(endpoint: ref.watch(prefrontalClientProvider));
});

/// 编辑态的一行表映射（比线上的多两块：属性列／关系列是文本）。
class TableDraft {
  String table;
  String className;
  String keyColumn;
  String attributesText;
  String relationsText;
  String sampleText;

  TableDraft({
    this.table = '',
    this.className = '',
    this.keyColumn = '',
    this.attributesText = '',
    this.relationsText = '',
    this.sampleText = '',
  });
}

/// **文件名 ⇒ MIME**（只认那四种）。
///
/// ⚠️ 认不出 ⇒ ⇒ 给一个**通用类型** ⇒ ⇒ 顶叶那边靠**扩展名**判格式
/// ⇒ ⇒ 两边判的是同一件事 ⇒ ⇒ 不会「这边说 csv、那边说 xlsx」。
String mimeOf(String fileName) {
  final parts = fileName.split('.');
  final ext = parts.length > 1 ? parts.last.toLowerCase() : '';
  switch (ext) {
    case 'xlsx':
      return
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xlsm':
      return 'application/vnd.ms-excel.sheet.macroEnabled.12';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'csv':
      return 'text/csv';
    default:
      return 'application/octet-stream';
  }
}

/// 一条口径。
class GlossaryDraft {
  String key;
  String value;

  GlossaryDraft({this.key = '', this.value = ''});
}

class OntologyState {
  final String tenant;
  final String templateId;
  final int version;
  final List<ClassTemplate> classes;
  final List<RelationTypeTemplate> relationTypes;
  final List<AttributeTypeTemplate> attributeTypes;
  final List<TableDraft> tables;
  final List<GlossaryDraft> glossary;
  final List<TemplateSummary> summaries;
  final bool isBusy;
  final String? error;
  final String? notice;
  final DryRunReport? report;
  /// 摄取按钮的**武装态**（两段式确认的第一段：点一次武装，再点一次才发）。
  final bool ingestArmed;
  /// 摄取的回执（**这一发真写事实**之后的账）。
  final PackageIngestOutcome? ingestResult;
  /// **选中的表格文件名**（**只存着**，不立刻动作）⇒ ⇒ 旁边两个动作自己挑。
  final String? pickedFileName;
  /// 「直接摄取」的**武装态**（两段式确认的第一段：点一次武装，再点一次才发）。
  final bool directArmed;
  /// 直接摄取的回执（**这一发真写事实**之后的账）。
  final DirectIngestOutcome? directResult;
  /// 重建计数 —— 载入后表单要**整体重建**（`TextFormField` 的 `initialValue`
  /// 只在首次生效 ⇒ ⇒ 不重建就看不到载入的那份）⇒ ⇒ 载入一次 +1。
  final int revision;

  const OntologyState({
    this.tenant = '',
    this.templateId = '',
    this.version = 1,
    this.classes = const [],
    this.relationTypes = const [],
    this.attributeTypes = const [],
    this.tables = const [],
    this.glossary = const [],
    this.summaries = const [],
    this.isBusy = false,
    this.error,
    this.notice,
    this.report,
    this.ingestArmed = false,
    this.ingestResult,
    this.pickedFileName,
    this.directArmed = false,
    this.directResult,
    this.revision = 0,
  });

  OntologyState copyWith({
    String? tenant,
    String? templateId,
    int? version,
    List<ClassTemplate>? classes,
    List<RelationTypeTemplate>? relationTypes,
    List<AttributeTypeTemplate>? attributeTypes,
    List<TableDraft>? tables,
    List<GlossaryDraft>? glossary,
    List<TemplateSummary>? summaries,
    bool? isBusy,
    Object? error = _omit,
    Object? notice = _omit,
    Object? report = _omit,
    bool? ingestArmed,
    Object? ingestResult = _omit,
    Object? pickedFileName = _omit,
    bool? directArmed,
    Object? directResult = _omit,
    int? revision,
  }) {
    return OntologyState(
      tenant: tenant ?? this.tenant,
      templateId: templateId ?? this.templateId,
      version: version ?? this.version,
      classes: classes ?? this.classes,
      relationTypes: relationTypes ?? this.relationTypes,
      attributeTypes: attributeTypes ?? this.attributeTypes,
      tables: tables ?? this.tables,
      glossary: glossary ?? this.glossary,
      summaries: summaries ?? this.summaries,
      isBusy: isBusy ?? this.isBusy,
      // ⚠️ **哨兵**（与记忆面同一族）—— 以前写的是 `error: error`
      // ⇒ ⇒ 任何一次**没提 error**的更新都把错误**清成 null**
      // ⇒ ⇒ 「加载失败」那条横幅下一次更新就没了 ⇒ ⇒ 失败长得像成功。
      error: identical(error, _omit) ? this.error : error as String?,
      notice: identical(notice, _omit) ? this.notice : notice as String?,
      report: identical(report, _omit) ? this.report : report as DryRunReport?,
      ingestArmed: ingestArmed ?? this.ingestArmed,
      ingestResult: identical(ingestResult, _omit)
          ? this.ingestResult
          : ingestResult as PackageIngestOutcome?,
      pickedFileName: identical(pickedFileName, _omit)
          ? this.pickedFileName
          : pickedFileName as String?,
      directArmed: directArmed ?? this.directArmed,
      directResult: identical(directResult, _omit)
          ? this.directResult
          : directResult as DirectIngestOutcome?,
      revision: revision ?? this.revision,
    );
  }
}

const Object _omit = Object();

class OntologyNotifier extends StateNotifier<OntologyState> {
  final OntologyClient _client;

  /// **选中的那份表格的字节**（放在 notifier 里 ⇒ ⇒ **不进 state** ⇒ ⇒
  /// state 每复制一次不用搬几十兆）。
  Uint8List? _pickedBytes;
  /// 那份表格的 MIME（**判格式的那一处** ⇒ ⇒ 与顶叶那边同一件事）。
  String? _pickedMime;

  OntologyNotifier(this._client) : super(const OntologyState());

  // ── 编辑（⚠️ 界面**只能**调这些方法：`state` 是 protected）──────────────

  void setTenant(String value) => state = state.copyWith(tenant: value);

  void setTemplateId(String value) =>
      state = state.copyWith(templateId: value);

  void setVersion(String value) =>
      state = state.copyWith(version: int.tryParse(value) ?? 1);

  void addClass() => state = state.copyWith(
        classes: [...state.classes, const ClassTemplate(id: '')],
      );

  void updateClassId(int index, String value) => state = state.copyWith(
        classes: [
          for (var i = 0; i < state.classes.length; i++)
            if (i == index)
              ClassTemplate(
                id: value,
                label: state.classes[i].label,
                parent: state.classes[i].parent,
              )
            else
              state.classes[i],
        ],
      );

  void removeClass(int index) => state = state.copyWith(
        classes: [
          for (var i = 0; i < state.classes.length; i++)
            if (i != index) state.classes[i],
        ],
      );

  void addRelationType() => state = state.copyWith(
        relationTypes: [
          ...state.relationTypes,
          const RelationTypeTemplate(id: ''),
        ],
      );

  void updateRelationId(int index, String value) => state = state.copyWith(
        relationTypes: [
          for (var i = 0; i < state.relationTypes.length; i++)
            if (i == index)
              RelationTypeTemplate(
                id: value,
                domain: state.relationTypes[i].domain,
                range: state.relationTypes[i].range,
              )
            else
              state.relationTypes[i],
        ],
      );

  void removeRelationType(int index) => state = state.copyWith(
        relationTypes: [
          for (var i = 0; i < state.relationTypes.length; i++)
            if (i != index) state.relationTypes[i],
        ],
      );

  void addAttributeType() => state = state.copyWith(
        attributeTypes: [
          ...state.attributeTypes,
          const AttributeTypeTemplate(id: ''),
        ],
      );

  void updateAttributeId(int index, String value) => state = state.copyWith(
        attributeTypes: [
          for (var i = 0; i < state.attributeTypes.length; i++)
            if (i == index)
              AttributeTypeTemplate(
                id: value,
                datatype: state.attributeTypes[i].datatype,
              )
            else
              state.attributeTypes[i],
        ],
      );

  void removeAttributeType(int index) => state = state.copyWith(
        attributeTypes: [
          for (var i = 0; i < state.attributeTypes.length; i++)
            if (i != index) state.attributeTypes[i],
        ],
      );

  void addTable() => state = state.copyWith(
        tables: [...state.tables, TableDraft()],
      );

  void updateTable(int index, void Function(TableDraft) edit) {
    final tables = [...state.tables];
    if (index < 0 || index >= tables.length) return;
    edit(tables[index]);
    state = state.copyWith(tables: tables);
  }

  void removeTable(int index) => state = state.copyWith(
        tables: [
          for (var i = 0; i < state.tables.length; i++)
            if (i != index) state.tables[i],
        ],
      );

  void addGlossary() => state = state.copyWith(
        glossary: [...state.glossary, GlossaryDraft()],
      );

  void updateGlossary(int index, {String? key, String? value}) =>
      state = state.copyWith(
        glossary: [
          for (var i = 0; i < state.glossary.length; i++)
            if (i == index)
              GlossaryDraft(
                key: key ?? state.glossary[i].key,
                value: value ?? state.glossary[i].value,
              )
            else
              state.glossary[i],
        ],
      );

  void removeGlossary(int index) => state = state.copyWith(
        glossary: [
          for (var i = 0; i < state.glossary.length; i++)
            if (i != index) state.glossary[i],
        ],
      );

  // ── 动作 ──────────────────────────────────────────────────────────────

  /// 列出本租户的本体。
  Future<void> refresh() async {
    state = state.copyWith(isBusy: true, error: null);
    try {
      final list = await _client.listTemplates(tenantId: state.tenant);
      state = state.copyWith(isBusy: false, summaries: list);
    } catch (e) {
      ErrorReporter.report(tag: 'ontology_screen', error: e);
      state = state.copyWith(isBusy: false, error: message(e));
    }
  }

  /// 保存（＝新建本体）。
  Future<void> save() async {
    if (state.templateId.trim().isEmpty) {
      state = state.copyWith(error: '先给本体一个 id（同一租户内唯一）。');
      return;
    }
    state = state.copyWith(isBusy: true, error: null, notice: null);
    try {
      final outcome =
          await _client.saveTemplate(buildPackage(), tenantId: state.tenant);
      state = state.copyWith(
        isBusy: false,
        notice: outcome.entity +
            (outcome.created ? '' : '（幂等：内容逐字相同，没有新建）'),
      );
      await refresh();
    } catch (e) {
      ErrorReporter.report(tag: 'ontology_screen', error: e);
      state = state.copyWith(isBusy: false, error: message(e));
    }
  }

  /// 试运行 —— **什么都不写**。
  ///
  /// ⚠️ 服务端是「先 load_template 再跑」⇒ ⇒ **没保存过就跑不了**
  /// ⇒ ⇒ 界面上的顺序必须是「先保存，再试运行」。
  Future<void> dryRun() async {
    if (state.templateId.trim().isEmpty) {
      state = state.copyWith(error: '先给本体一个 id。');
      return;
    }
    final samples = sampleTables();
    if (samples.isEmpty) {
      state = state.copyWith(
          error: '试运行要数据 —— 在表映射下面粘一份样本（首行表头）。');
      return;
    }
    state = state.copyWith(isBusy: true, error: null, report: null);
    try {
      final report = await _client.dryRunTemplate(
        state.templateId.trim(),
        samples,
        tenantId: state.tenant,
      );
      state = state.copyWith(isBusy: false, report: report);
    } catch (e) {
      ErrorReporter.report(tag: 'ontology_screen', error: e);
      state = state.copyWith(isBusy: false, error: message(e));
    }
  }

  /// 摄取按钮的**第一段**：只武装，**不发请求**。
  ///
  /// ⚠️ 摄取**真写事实** ⇒ ⇒ 误触一次就写进去了 ⇒ ⇒ 必须两段式
  /// （武装 ⇒ 按钮变红变「确认摄取？」⇒ 再点才真发）。
  void armIngest() => state = state.copyWith(ingestArmed: true);

  /// 摄取 —— **这一发会真的把事实写进海马体**。
  ///
  /// ⚠️ 服务端是「先 load_template 再跑」⇒ ⇒ **没保存过就跑不了**
  /// ⇒ ⇒ 界面上的顺序必须是「先保存，再摄取」。
  Future<void> ingest() async {
    if (state.templateId.trim().isEmpty) {
      state = state.copyWith(error: '先给本体一个 id。');
      return;
    }
    final samples = sampleTables();
    if (samples.isEmpty) {
      state = state.copyWith(
          error: '摄取要数据 —— 在表映射下面粘一份样本（首行表头）。');
      return;
    }
    state = state.copyWith(
        isBusy: true, error: null, ingestArmed: false, ingestResult: null);
    try {
      final outcome = await _client.ingestTemplatePackage(
        state.templateId.trim(),
        samples,
        tenantId: state.tenant,
      );
      state = state.copyWith(isBusy: false, ingestResult: outcome);
    } catch (e) {
      ErrorReporter.report(tag: 'ontology_screen', error: e);
      state = state.copyWith(isBusy: false, error: message(e));
    }
  }

  /// **选一份表格** —— **只存着**，不立刻动作。
  ///
  /// ⚠️ 以前是「点一下就送去推断」⇒ ⇒ 一不留神就把一份文件送去要 LLM
  /// ⇒ ⇒ 现在**两个动作分开**：
  ///   · 「从表格推断」⇒ ⇒ **不写任何事实**（只拿建议回填表单）；
  ///   · 「直接摄取」⇒ ⇒ **真写事实** ⇒ ⇒ **两段式确认**。
  Future<void> pickTableFile() async {
    final picked = await FilePicker.platform.pickFiles(
      withData: true,
      type: FileType.custom,
      allowedExtensions: const ['xlsx', 'xlsm', 'xls', 'csv'],
    );
    final file = picked?.files.single;
    if (file == null) return;
    final bytes = file.bytes;
    if (bytes == null) {
      state = state.copyWith(error: '没读到那个文件的字节 —— 换一份再试。');
      return;
    }
    _pickedBytes = bytes;
    _pickedMime = mimeOf(file.name);
    // ⚠️ 换文件 ⇒ ⇒ **武装失效**（免得对着 A 的确认去摄 B）。
    state = state.copyWith(
      pickedFileName: file.name,
      directArmed: false,
      error: null,
      notice: null,
    );
  }

  /// **从一份表格推断本体**（**不落库**）⇒ ⇒ 回填表单。
  ///
  /// ⚠️ 推断那一发**不写任何事实**（服务端 `inferOnly`）⇒ ⇒ 表单里出现的
  /// 是**建议**，人工看过、想改就改 ⇒ ⇒ 再自己点「保存」。
  Future<void> inferFromTable() async {
    final bytes = _pickedBytes;
    final name = state.pickedFileName;
    if (bytes == null || name == null) {
      state = state.copyWith(error: '先选一份表格文件。');
      return;
    }
    state = state.copyWith(isBusy: true, error: null, notice: null);
    try {
      final pkg = await _client.inferTemplatePackage(
        fileName: name,
        mediaType: _pickedMime ?? mimeOf(name),
        dataBase64: base64Encode(bytes),
        tenantId: state.tenant,
      );
      state = state.copyWith(
        isBusy: false,
        // ⚠️ 服务端没给 id ⇒ ⇒ **不动**用户已经起好的 id。
        templateId: pkg.id.isEmpty ? state.templateId : pkg.id,
        version: pkg.version,
        classes: pkg.ontology?.classes ?? const [],
        relationTypes: pkg.ontology?.relationTypes ?? const [],
        attributeTypes: pkg.ontology?.attributeTypes ?? const [],
        tables: pkg.tables
            .map((row) => TableDraft(
                  table: row.table,
                  className: row.template.className,
                  keyColumn: row.template.keyColumn,
                  attributesText: row.template.attributes
                      .map((a) => a.datatype == null
                          ? '${a.column}=${a.name}'
                          : '${a.column}=${a.name}=${a.datatype}')
                      .join('\n'),
                  relationsText: row.template.relations
                      .map((r) => '${r.column}=${r.name}=${r.targetClass}')
                      .join('\n'),
                ))
            .toList(),
        glossary: pkg.glossary.entries
            .map((e) => GlossaryDraft(key: e.key, value: e.value))
            .toList(),
        notice: '已从表格推断出本体（还没保存 —— 看完再保存）。',
      );
    } catch (e) {
      ErrorReporter.report(tag: 'ontology_screen', error: e);
      state = state.copyWith(isBusy: false, error: message(e));
    }
  }

  /// 「直接摄取」的**第一段**：只武装，**不发请求**。
  ///
  /// ⚠️ 这一发**真写事实** ⇒ ⇒ 误触一次就写进去了 ⇒ ⇒ 必须两段式
  /// （武装 ⇒ 按钮变红变「确认直接摄取？」⇒ 再点才真发）。
  void armDirect() => state = state.copyWith(directArmed: true);

  /// **直接摄取一份表格** —— **不建模板包**，映射**仍由 agent 推断**（不按列名猜）。
  ///
  /// ⚠️ 「模板包不是必要的，没有模板包也应该支持用户任意格式的表格」⇒ ⇒
  /// 这一格**不要求**先有模板包：服务端按默认规则（**类＝表名、键＝第一列、
  /// 键列／属性／关系**）推断映射 ⇒ ⇒ **直接**把事实写进海马体。
  Future<void> ingestDirect() async {
    final bytes = _pickedBytes;
    final name = state.pickedFileName;
    if (bytes == null || name == null) {
      state = state.copyWith(error: '先选一份表格文件。');
      return;
    }
    state = state.copyWith(
        isBusy: true,
        error: null,
        notice: null,
        directArmed: false,
        directResult: null);
    try {
      final outcome = await _client.ingestSpreadsheetDirect(
        fileName: name,
        mediaType: _pickedMime ?? mimeOf(name),
        dataBase64: base64Encode(bytes),
        tenantId: state.tenant,
      );
      state = state.copyWith(isBusy: false, directResult: outcome);
    } catch (e) {
      ErrorReporter.report(tag: 'ontology_screen', error: e);
      state = state.copyWith(isBusy: false, error: message(e));
    }
  }

  /// 载入一个已建的本体。
  Future<void> load(String id) async {
    state = state.copyWith(isBusy: true, error: null);
    try {
      final pkg = await _client.getTemplate(id, tenantId: state.tenant);
      state = state.copyWith(
        isBusy: false,
        templateId: pkg.id,
        version: pkg.version,
        classes: pkg.ontology?.classes ?? const [],
        relationTypes: pkg.ontology?.relationTypes ?? const [],
        attributeTypes: pkg.ontology?.attributeTypes ?? const [],
        tables: pkg.tables
            .map(
              (row) => TableDraft(
                table: row.table,
                className: row.template.className,
                keyColumn: row.template.keyColumn,
                attributesText: row.template.attributes
                    .map((a) => a.datatype == null
                        ? '\${a.column}=\${a.name}'
                        : '\${a.column}=\${a.name}=\${a.datatype}')
                    .join('\n'),
                relationsText: row.template.relations
                    .map((r) =>
                        '\${r.column}=\${r.name}=\${r.targetClass}')
                    .join('\n'),
              ),
            )
            .toList(),
        glossary: pkg.glossary.entries
            .map((e) => GlossaryDraft(key: e.key, value: e.value))
            .toList(),
        notice: pkg.id,
        revision: state.revision + 1,
      );
    } catch (e) {
      ErrorReporter.report(tag: 'ontology_screen', error: e);
      state = state.copyWith(isBusy: false, error: message(e));
    }
  }

  /// 把编辑态组装成线上的模板包（**空的块就不发**）。
  TemplatePackage buildPackage() {
    final schemaClasses =
        state.classes.where((c) => c.id.trim().isNotEmpty).toList();
    final schemaRelations =
        state.relationTypes.where((r) => r.id.trim().isNotEmpty).toList();
    final schemaAttributes = state.attributeTypes
        .where((a) => a.id.trim().isNotEmpty)
        .toList();
    final packageTables = state.tables
        .where((row) =>
            row.table.trim().isNotEmpty && row.className.trim().isNotEmpty)
        .map(
          (row) => TableTemplate(
            table: row.table.trim(),
            template: ImportTemplate(
              className: row.className.trim(),
              keyColumn: row.keyColumn.trim(),
              attributes: parseAttributes(row.attributesText),
              relations: parseRelations(row.relationsText),
            ),
          ),
        )
        .toList();
    final entries = state.glossary.where((g) => g.key.trim().isNotEmpty).toList();
    return TemplatePackage(
      id: state.templateId.trim(),
      version: state.version,
      ontology: (schemaClasses.isEmpty &&
              schemaRelations.isEmpty &&
              schemaAttributes.isEmpty)
          ? null
          : SchemaTemplate(
              classes: schemaClasses,
              relationTypes: schemaRelations,
              attributeTypes: schemaAttributes,
            ),
      tables: packageTables,
      glossary: {for (final g in entries) g.key.trim(): g.value},
    );
  }

  /// 样本 CSV ⇒ 表头 ＋ 行（**行长度不齐不补齐**）。
  List<TableData> sampleTables() {
    final out = <TableData>[];
    for (final row in state.tables) {
      if (row.table.trim().isEmpty || row.sampleText.trim().isEmpty) continue;
      final parsed = parseCsv(row.sampleText);
      out.add(
        TableData(
          name: row.table.trim(),
          headers: parsed.headers,
          rows: parsed.rows,
        ),
      );
    }
    return out;
  }

  static List<AttributeMapping> parseAttributes(String text) {
    return text
        .split(RegExp(r'\r?\n'))
        .map((line) => line.trim())
        .where((line) => line.isNotEmpty)
        .map((line) {
          final parts = line.split('=').map((s) => s.trim()).toList();
          return AttributeMapping(
            column: parts.isNotEmpty ? parts[0] : '',
            name: parts.length > 1 ? parts[1] : '',
            datatype: parts.length > 2 && parts[2].isNotEmpty ? parts[2] : null,
          );
        })
        .where((m) => m.column.isNotEmpty && m.name.isNotEmpty)
        .toList();
  }

  static List<RelationMapping> parseRelations(String text) {
    return text
        .split(RegExp(r'\r?\n'))
        .map((line) => line.trim())
        .where((line) => line.isNotEmpty)
        .map((line) {
          final parts = line.split('=').map((s) => s.trim()).toList();
          return RelationMapping(
            column: parts.isNotEmpty ? parts[0] : '',
            name: parts.length > 1 ? parts[1] : '',
            targetClass: parts.length > 2 ? parts[2] : '',
          );
        })
        .where((m) =>
            m.column.isNotEmpty && m.name.isNotEmpty && m.targetClass.isNotEmpty)
        .toList();
  }

  /// 错误文本 —— 把 Dart 的 `Exception: ` 前缀去掉，其余**原样**。
  static String message(Object e) =>
      e.toString().replaceFirst('Exception: ', '');
}

/// 极简 CSV 解析 —— **逗号分隔 ＋ 双引号包裹**。
///
/// ⚠️ 只为「用户粘一份样本」这一格服务 ⇒ ⇒ 不追求完整 RFC 4180。
/// ⚠️ **行长度不齐不补齐**（海马体那一侧会报错 —— 不静默补）。
({List<String> headers, List<List<String>> rows}) parseCsv(String text) {
  final lines = text
      .split(RegExp(r'\r?\n'))
      .map((line) => line.trim())
      .where((line) => line.isNotEmpty)
      .toList();
  if (lines.isEmpty) return (headers: <String>[], rows: <List<String>>[]);
  List<String> split(String line) {
    final cells = <String>[];
    var current = '';
    var quoted = false;
    for (var i = 0; i < line.length; i += 1) {
      final ch = line[i];
      if (quoted) {
        if (ch == '"') {
          if (i + 1 < line.length && line[i + 1] == '"') {
            current += '"';
            i += 1;
          } else {
            quoted = false;
          }
        } else {
          current += ch;
        }
      } else if (ch == '"') {
        quoted = true;
      } else if (ch == ',') {
        cells.add(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.add(current.trim());
    return cells;
  }

  return (
    headers: split(lines.first),
    rows: lines.skip(1).map(split).toList(),
  );
}

final ontologyNotifierProvider =
    StateNotifierProvider<OntologyNotifier, OntologyState>((ref) {
  return OntologyNotifier(ref.watch(ontologyClientProvider));
});

/// 「新建本体」那一屏（移动端）。
///
/// ## 它是什么
///
/// 本体 = **模板包**：骨架（类／关系类型／属性类型）＋ 每张表的映射 ＋ 口径。
/// **场景差异全在包里** ⇒ ⇒ 这里给的是**空白骨架 ＋ 结构化表单**
/// （不是裸 JSON 编辑器，**不预置任何场景模板**）。
///
/// ## 走哪条路
///
/// ⇒ ⇒ 端脑 `/hippocampus/api/ontology/*`（透传到海马体）⇒ ⇒ 见
/// `services/ontology_client.dart`（门闩 ＋ 端点契约都在那儿）。
class OntologyScreen extends ConsumerWidget {
  const OntologyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // ⚠️ `of(context)` 返回**可空** ⇒ ⇒ 不加 `!` ⇒ ⇒ 几十条
    // `unchecked_use_of_nullable_value`（analyze 每次都报）⇒ ⇒ 这里一次钉死。
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(ontologyNotifierProvider);
    final notifier = ref.read(ontologyNotifierProvider.notifier);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.ontologyTitle)),
      body: state.isBusy
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              // ⚠️ 键＝重建计数 ⇒ ⇒ 载入后整体重建 ⇒ ⇒ `initialValue` 生效
              key: ValueKey(state.revision),
              padding: const EdgeInsets.all(16),
              children: [
                Text(l10n.ontologySubtitle),
                const SizedBox(height: 12),
                _field(l10n.ontologyTenant, state.tenant, notifier.setTenant),
                _field(
                    l10n.ontologyTemplateId, state.templateId, notifier.setTemplateId),
                _field(l10n.ontologyVersion, '${state.version}', notifier.setVersion),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    FilledButton(
                      onPressed: () => notifier.save(),
                      child: Text(l10n.ontologySave),
                    ),
                    OutlinedButton(
                      onPressed: () => notifier.dryRun(),
                      child: Text(l10n.ontologyDryRun),
                    ),
                    OutlinedButton(
                      onPressed: () => notifier.refresh(),
                      child: Text(l10n.ontologyRefresh),
                    ),
                    // ⚠️ 「从表格推断」**不在这一排** —— 它要**先选文件**
                    //    ⇒ ⇒ 放在下面「选文件」那一段里（否则点了只会报
                    //    「先选一份表格文件」）⇒ ⇒ 一条路，不两处。
                    // ⚠️ 摄取**真写事实** ⇒ ⇒ 两段式确认：第一段只武装。
                    if (state.ingestArmed)
                      FilledButton(
                        style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFB3261E)),
                        onPressed: () => notifier.ingest(),
                        child: Text(l10n.ontologyIngestConfirm),
                      )
                    else
                      OutlinedButton(
                        onPressed: () => notifier.armIngest(),
                        child: Text(l10n.ontologyIngest),
                      ),
                  ],
                ),
                // ⚠️ **选文件 ≠ 立刻动作** —— 选完只**存着** ⇒ ⇒ 两个动作自己挑。
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: () => notifier.pickTableFile(),
                  icon: const Icon(Icons.attach_file, size: 18),
                  label: Text(l10n.ontologyPickFile),
                ),
                if (state.pickedFileName != null) ...[
                  Text(state.pickedFileName!),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      // ⚠️ 「从表格推断」⇒ ⇒ **不写任何事实**（只回填表单）。
                      OutlinedButton.icon(
                        onPressed: () => notifier.inferFromTable(),
                        icon: const Icon(Icons.auto_awesome, size: 18),
                        label: Text(l10n.ontologyInferFromTable),
                      ),
                      // ⚠️ 「直接摄取」⇒ ⇒ **真写事实** ⇒ ⇒ 两段式确认。
                      if (state.directArmed)
                        FilledButton(
                          style: FilledButton.styleFrom(
                              backgroundColor: const Color(0xFFB3261E)),
                          onPressed: () => notifier.ingestDirect(),
                          child: Text(l10n.ontologyDirectConfirm),
                        )
                      else
                        OutlinedButton(
                          onPressed: () => notifier.armDirect(),
                          child: Text(l10n.ontologyDirectIngest),
                        ),
                    ],
                  ),
                  Text(l10n.ontologyDirectHint),
                ],
                if (state.error != null) ...[
                  const SizedBox(height: 8),
                  Text(state.error!,
                      style: const TextStyle(color: Color(0xFFB3261E))),
                ],
                if (state.notice != null) ...[
                  const SizedBox(height: 8),
                  Text(state.notice!),
                ],
                const Divider(height: 32),
                _sectionTitle(l10n.ontologyClasses, notifier.addClass),
                ...state.classes.asMap().entries.map((entry) {
                  final index = entry.key;
                  return Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          initialValue: entry.value.id,
                          decoration: const InputDecoration(labelText: 'id'),
                          onChanged: (v) => notifier.updateClassId(index, v),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () => notifier.removeClass(index),
                      ),
                    ],
                  );
                }),
                const Divider(height: 32),
                _sectionTitle(
                    l10n.ontologyRelationTypes, notifier.addRelationType),
                ...state.relationTypes.asMap().entries.map((entry) {
                  final index = entry.key;
                  return Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          initialValue: entry.value.id,
                          decoration: const InputDecoration(labelText: 'id'),
                          onChanged: (v) => notifier.updateRelationId(index, v),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () => notifier.removeRelationType(index),
                      ),
                    ],
                  );
                }),
                const Divider(height: 32),
                _sectionTitle(
                    l10n.ontologyAttributeTypes, notifier.addAttributeType),
                ...state.attributeTypes.asMap().entries.map((entry) {
                  final index = entry.key;
                  return Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          initialValue: entry.value.id,
                          decoration: const InputDecoration(labelText: 'id'),
                          onChanged: (v) =>
                              notifier.updateAttributeId(index, v),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () => notifier.removeAttributeType(index),
                      ),
                    ],
                  );
                }),
                const Divider(height: 32),
                _sectionTitle(l10n.ontologyTables, notifier.addTable),
                ...state.tables.asMap().entries.map((entry) {
                  final index = entry.key;
                  final row = entry.value;
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextFormField(
                          initialValue: row.table,
                          decoration: InputDecoration(
                              labelText: l10n.ontologyTableName),
                          onChanged: (v) =>
                              notifier.updateTable(index, (t) => t.table = v),
                        ),
                        TextFormField(
                          initialValue: row.className,
                          decoration: InputDecoration(
                              labelText: l10n.ontologyClassName),
                          onChanged: (v) => notifier.updateTable(
                              index, (t) => t.className = v),
                        ),
                        TextFormField(
                          initialValue: row.keyColumn,
                          decoration: InputDecoration(
                              labelText: l10n.ontologyKeyColumn),
                          onChanged: (v) => notifier.updateTable(
                              index, (t) => t.keyColumn = v),
                        ),
                        TextFormField(
                          initialValue: row.attributesText,
                          maxLines: 2,
                          decoration: InputDecoration(
                              labelText: l10n.ontologyAttributesHint),
                          onChanged: (v) => notifier.updateTable(
                              index, (t) => t.attributesText = v),
                        ),
                        TextFormField(
                          initialValue: row.relationsText,
                          maxLines: 2,
                          decoration: InputDecoration(
                              labelText: l10n.ontologyRelationsHint),
                          onChanged: (v) => notifier.updateTable(
                              index, (t) => t.relationsText = v),
                        ),
                        TextFormField(
                          initialValue: row.sampleText,
                          maxLines: 3,
                          decoration: InputDecoration(
                              labelText: l10n.ontologySampleHint),
                          onChanged: (v) => notifier.updateTable(
                              index, (t) => t.sampleText = v),
                        ),
                        Align(
                          alignment: Alignment.centerRight,
                          child: IconButton(
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () => notifier.removeTable(index),
                          ),
                        ),
                      ],
                    ),
                  );
                }),
                const Divider(height: 32),
                _sectionTitle(l10n.ontologyGlossary, notifier.addGlossary),
                ...state.glossary.asMap().entries.map((entry) {
                  final index = entry.key;
                  return Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          initialValue: entry.value.key,
                          decoration: InputDecoration(
                              labelText: l10n.ontologyGlossaryKey),
                          onChanged: (v) =>
                              notifier.updateGlossary(index, key: v),
                        ),
                      ),
                      Expanded(
                        child: TextFormField(
                          initialValue: entry.value.value,
                          decoration: InputDecoration(
                              labelText: l10n.ontologyGlossaryValue),
                          onChanged: (v) =>
                              notifier.updateGlossary(index, value: v),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () => notifier.removeGlossary(index),
                      ),
                    ],
                  );
                }),
                const Divider(height: 32),
                Text(l10n.ontologyList,
                    style: Theme.of(context).textTheme.titleMedium),
                if (state.summaries.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Text(l10n.ontologyEmpty),
                  )
                else
                  ...state.summaries.map((s) => ListTile(
                        title: Text(s.id),
                        subtitle: Text(
                            'v${s.version} · ${l10n.ontologyClasses} ${s.classes}'
                            ' · ${l10n.ontologyTables} ${s.tables}'),
                        onTap: () => notifier.load(s.id),
                      )),
                if (state.report != null) ...[
                  const Divider(height: 32),
                  Text(l10n.ontologyDryRunReport,
                      style: Theme.of(context).textTheme.titleMedium),
                  Text(
                      '${l10n.ontologyWouldAdd} ${state.report!.totalWouldAdd}'
                      ' · ${l10n.ontologyWouldSkip} ${state.report!.totalWouldSkipDuplicates}'
                      ' · ${l10n.ontologyWouldOutrank} ${state.report!.totalWouldSkipOutranked}',
                  ),
                  if (state.report!.unresolvedRelations.isNotEmpty)
                    Text(
                      '${l10n.ontologyUnresolved}: '
                      '${state.report!.unresolvedRelations.join(', ')}',
                      style: const TextStyle(color: Color(0xFFB3261E)),
                    ),
                ],
                if (state.directResult != null) ...[
                  const Divider(height: 32),
                  Text(l10n.ontologyDirectReport,
                      style: Theme.of(context).textTheme.titleMedium),
                  Text(
                    '${l10n.ontologyAdded} '
                    '${state.directResult!.tables.fold<int>(0, (sum, r) => sum + r.added)}'
                    ' · ${l10n.ontologyDuplicates} '
                    '${state.directResult!.tables.fold<int>(0, (sum, r) => sum + r.duplicatesSkipped)}'
                    ' · ${l10n.ontologyOutranked} '
                    '${state.directResult!.tables.fold<int>(0, (sum, r) => sum + r.outrankedSkipped)}',
                  ),
                  ...state.directResult!.tables.map((r) => Text(
                        '${r.report.entities} ${l10n.ontologyEntities}'
                        ' · ${r.report.triples} ${l10n.ontologyTriples}',
                      )),
                  if (state.directResult!.package != null &&
                      state.directResult!.package!.tables.isNotEmpty) ...[
                    Text(l10n.ontologyDirectMapping,
                        style: const TextStyle(fontWeight: FontWeight.w600)),
                    ...state.directResult!.package!.tables.map((row) => Text(
                          // ⚠️ **位置参数是字母序**（cls, key, keyColumn, table）
                          //    ⇒ ⇒ 传错顺序 ⇒ ⇒ 界面上「类」与「键」会互换
                          //    ⇒ ⇒ 看着像「映射算错了」。
                          l10n.ontologyDirectMappingLine(
                            row.template.className,
                            row.template.keyColumn,
                            l10n.ontologyKeyColumn,
                            row.table,
                          ),
                        )),
                  ],
                ],
                if (state.ingestResult != null) ...[
                  const Divider(height: 32),
                  Text(l10n.ontologyIngestReport,
                      style: Theme.of(context).textTheme.titleMedium),
                  Text(
                    '${l10n.ontologyAdded} '
                    '${state.ingestResult!.tables.fold<int>(0, (sum, r) => sum + r.added)}'
                    ' · ${l10n.ontologyDuplicates} '
                    '${state.ingestResult!.tables.fold<int>(0, (sum, r) => sum + r.duplicatesSkipped)}'
                    ' · ${l10n.ontologyOutranked} '
                    '${state.ingestResult!.tables.fold<int>(0, (sum, r) => sum + r.outrankedSkipped)}',
                  ),
                  ...state.ingestResult!.tables.map((r) => Text(
                        '${r.report.entities} ${l10n.ontologyEntities}'
                        ' · ${r.report.triples} ${l10n.ontologyTriples}',
                      )),
                ],
              ],
            ),
    );
  }

  Widget _sectionTitle(String title, VoidCallback onAdd) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        IconButton(icon: const Icon(Icons.add), onPressed: onAdd),
      ],
    );
  }

  Widget _field(String label, String value, ValueChanged<String> onChanged) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: TextFormField(
        initialValue: value,
        decoration: InputDecoration(labelText: label),
        onChanged: onChanged,
      ),
    );
  }
}

