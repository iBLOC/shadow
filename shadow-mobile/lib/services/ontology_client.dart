import 'dart:convert';

import 'package:http/http.dart' as http;

import 'prefrontal_client.dart';

/// 本体（ontology）客户端 —— 「在界面上新建本体」那一格。
///
/// ## 它是什么
///
/// 海马体那一面存的是**模板包**（`TemplatePackage`）：本体骨架 ＋ 每张表的
/// 映射 ＋ 口径。**场景差异全在包里** ⇒ ⇒ 服务端不认识任何场景 ⇒ ⇒ 这一层
/// 只搬 JSON，不解释场景。
///
/// ## 走哪条路
///
/// ⚠️ ⚠️ **2026-12-09 订正**：原文写「手机**不编本地海马体**」⇒ ⇒ **已作废**
/// （发行默认档 `mobile-memory` 带海马体 ⇒ ⇒ 本机那张面挂着）⇒ ⇒ 这一面经
/// **端脑**透传那一层**仍然成立**（端脑方言是它的入口）。
/// ⇒ ⇒ 这一面经**端脑**透传：`{端脑}/hippocampus/api/ontology/...`
/// （判据源 `telencephalon/src/api/door.rs` ⇒ `/hippocampus/*` 全路径透传；
/// 门型 `/hippocampus/*` ＝ `auto` ⇒ 读认影子锁 ∪ admin token、写只认 admin token）
/// ⇒ ⇒ 与记忆面**同一套**门闩 ⇒ ⇒ 读面与写面都过（只带一把 ⇒ 读过了、写不过
/// ⇒ ⇒ 失败长得像成功）。
///
/// ⚠️ 为什么另开一个客户端（而不是往 `PrefrontalClient` 里加方法）—— 同一族理由：
/// 那一本是**记忆／任务面**，这一本是**本体面** ⇒ ⇒ 面不同、判据不同。
///
/// ⚠️ 为什么**持有** `PrefrontalClient` 而不是各存一份地址与钥匙 ——
/// 端脑起来之后门闩会**变**（宿主递进来的影子锁）⇒ ⇒ 存一份拷贝 ⇒ ⇒ 用的是
/// **旧钥匙** ⇒ ⇒ 401 ⇒ ⇒ 失败长得像成功 ⇒ ⇒ 这里每次请求都**现读**。
class OntologyClient {
  final PrefrontalClient _endpoint;
  final http.Client _client;

  OntologyClient({required PrefrontalClient endpoint, http.Client? client})
      : _endpoint = endpoint,
        _client = client ?? http.Client();

  /// 当前租户 —— **不编**：拿不到就当场报错。
  String tenantId() => _endpoint.tenantId;

  Future<T> _request<T>(
    String method,
    String path, {
    Map<String, dynamic>? body,
    T Function(dynamic)? parser,
  }) async {
    final base = _endpoint.baseUrl;
    final uri = Uri.parse('$base$path');
    final shadowKey = _endpoint.shadowKey;
    final adminToken = _endpoint.adminToken;
    final headers = <String, String>{
      'Content-Type': 'application/json',
      // ⚠️ 空值**绝不下发**（塞空串 ⇒ 等于把门骗开 ⇒ ⇒ 401 且看不出原因）。
      if (shadowKey != null && shadowKey.isNotEmpty) 'X-Shadow-Key': shadowKey,
      if (adminToken != null && adminToken.isNotEmpty) 'X-Admin-Token': adminToken,
    };

    final response = switch (method.toUpperCase()) {
      'GET' => await _client.get(uri, headers: headers),
      'POST' => await _client.post(
          uri,
          headers: headers,
          body: body == null ? null : jsonEncode(body),
        ),
      _ => throw ArgumentError('本体面只支持 GET / POST，收到：$method'),
    };

    final text = response.body;
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw StateError(
        'HTTP ${response.statusCode}: ${text.isEmpty ? '(空)' : text.substring(0, text.length > 300 ? 300 : text.length)}',
      );
    }

    // ⚠️ **失败长得像成功**那一族：服务端在存储出错时回的是 **200 ＋ 纯文本**
    // ⇒ ⇒ 直接 jsonDecode 抛的是一句 Dart 语法错 ⇒ ⇒ 真正的理由被换掉
    // ⇒ ⇒ 先读文本 ⇒ 是 JSON 就解析 ⇒ 不是 ⇒ **把那句话原样说出来**。
    if (text.trim().isEmpty) {
      if (parser == null) return null as T;
      throw StateError('服务端回的是空 body（HTTP ${response.statusCode}）');
    }
    try {
      final decoded = jsonDecode(text);
      return parser == null ? decoded as T : parser(decoded);
    } on FormatException {
      throw StateError(
        '服务端回的不是 JSON（HTTP ${response.statusCode}）：${text.substring(0, text.length > 300 ? 300 : text.length)}',
      );
    }
  }

  /// 列出本租户的模板（每个 id 的最新版本）。
  Future<List<TemplateSummary>> listTemplates({String? tenantId}) async {
    final tenant = _tenant(tenantId);
    return _request<List<TemplateSummary>>(
      'GET',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/templates',
      parser: (raw) => (raw as List)
          .map((e) => TemplateSummary.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  /// 取一个模板（缺省＝最新版本；`version` 取指定版本）。
  Future<TemplatePackage> getTemplate(
    String id, {
    String? tenantId,
    int? version,
  }) async {
    final tenant = _tenant(tenantId);
    final suffix = version == null ? '' : '?version=$version';
    return _request<TemplatePackage>(
      'GET',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/templates/${Uri.encodeComponent(id)}$suffix',
      parser: (raw) => TemplatePackage.fromJson(raw as Map<String, dynamic>),
    );
  }

  /// 存一个模板包 —— **这就是「新建本体」的那一格**。
  ///
  /// ⚠️ 同 id 同版本、内容**逐字相同** ⇒ ⇒ 幂等（`created: false`）；
  /// 同 id 同版本、内容**不同** ⇒ ⇒ 服务端**报错**（不是静默覆盖）。
  Future<TemplateSaveOutcome> saveTemplate(
    TemplatePackage pkg, {
    String? tenantId,
  }) async {
    final tenant = _tenant(tenantId);
    return _request<TemplateSaveOutcome>(
      'POST',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/templates',
      body: {'package': pkg.toJson()},
      parser: (raw) => TemplateSaveOutcome.fromJson(raw as Map<String, dynamic>),
    );
  }

  /// 试运行 —— **什么都不写**，只报「会」发生什么。
  ///
  /// ⚠️ 服务端是「**先 load_template 再跑**」⇒ ⇒ **没保存过的模板跑不了**
  /// ⇒ ⇒ 界面上的顺序必须是「先保存，再试运行」。
  Future<DryRunReport> dryRunTemplate(
    String id,
    List<TableData> tables, {
    String? tenantId,
  }) async {
    final tenant = _tenant(tenantId);
    return _request<DryRunReport>(
      'POST',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/templates/${Uri.encodeComponent(id)}/dry-run',
      body: {
        'tables': tables.map((t) => t.toJson()).toList(),
      },
      parser: (raw) => DryRunReport.fromJson(raw as Map<String, dynamic>),
    );
  }

  /// 按模板包摄取（多张表，按给的顺序）—— **这一发会真的写事实**。
  ///
  /// ⚠️ 与试运行的差别：**试运行什么都不写**；这一发**写**。
  /// ⇒ ⇒ 界面上的按钮必须**两段式确认**（先点一次变「确认」，再点才发）
  /// ⇒ ⇒ 否则误触就把事实写进海马体了。
  Future<PackageIngestOutcome> ingestTemplatePackage(
    String id,
    List<TableData> tables, {
    String? tenantId,
  }) async {
    final tenant = _tenant(tenantId);
    return _request<PackageIngestOutcome>(
      'POST',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/templates/${Uri.encodeComponent(id)}/ingest',
      body: {
        'tables': tables.map((t) => t.toJson()).toList(),
      },
      parser: (raw) =>
          PackageIngestOutcome.fromJson(raw as Map<String, dynamic>),
    );
  }

  // ============ 本体**事实**面（2026-11-23）============

  /// ⚠️ 模板包那一族是「**用户自己定义本体骨架**」；这一族是「**本体的事实**」
  /// （三元组 ＋ schema ＋ 实体剖面）⇒ ⇒ 面不同、判据不同 ⇒ ⇒ 分开的方法名。
  ///
  /// ⚠️ 走的是**同一张透传路**（`{端脑}/hippocampus/api/ontology/{租户}/…`）⇒ ⇒
  /// 门闩与模板包那一族**完全一样**（读认影子锁 ∪ admin token）⇒ ⇒ 不另造一套头。
  ///
  /// ⚠️ 这一族此前**零调用方** ⇒ ⇒ 本体数据面**没有界面**（那两页是模板包
  /// 编辑器）⇒ ⇒ 「本体网络里没有任何记忆」＝**没人读它**，不是「没有它」。
  Future<OntologySchemaView> getSchema({String? tenantId}) async {
    final tenant = _tenant(tenantId);
    return _request<OntologySchemaView>(
      'GET',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/schema',
      parser: (raw) => OntologySchemaView.fromJson(raw as Map<String, dynamic>),
    );
  }

  /// 本体的三元组（**现状**：被更高优先级的事实取代的那一条**不返回**）。
  ///
  /// `predicatePrefix` ＋ `offset`（2026-12-03）—— 本体浏览器那一面的两格：
  /// 同一族谓词（`bookkeeping_` 这类）不用逐个精确点名；分页不用把全部
  /// 拉回客户端自己切。⚠️ **「还有没有下一页」由调用方判**：请求
  /// `limit + 1` 条、回来超过 `limit` 条 ⇒ 有下一页（展示时截掉多的那条）。
  Future<List<OntologyTriple>> listTriples({
    String? tenantId,
    String? subject,
    String? predicate,
    String? predicatePrefix,
    int offset = 0,
    int limit = 200,
  }) async {
    final tenant = _tenant(tenantId);
    final query = <String, String>{
      'limit': '$limit',
      if (offset > 0) 'offset': '$offset',
      if (subject != null && subject.isNotEmpty) 'subject': subject,
      if (predicate != null && predicate.isNotEmpty) 'predicate': predicate,
      if (predicatePrefix != null && predicatePrefix.isNotEmpty)
        'predicate_prefix': predicatePrefix,
    };
    final suffix = Uri(queryParameters: query).query;
    return _request<List<OntologyTriple>>(
      'GET',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/triples'
          '${suffix.isEmpty ? '' : '?$suffix'}',
      parser: (raw) => (raw as List)
          .map((e) => OntologyTriple.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  /// **SQL 查询面**（`POST /hippocampus/api/ontology/{tenant}/query`）——
  /// 对**本租户**的三元组表跑任意 SQL（隔离是结构性的：只有这一张表）。
  ///
  /// 表的列（与海马体 `triples_to_batch` 逐字一致）：`subject` ／
  /// `predicate` ／ `object_kind` ／ `object_value` ／ `object_datatype` ／
  /// `source_kind` ／ `source_ref` ／ `confidence` ／ `tenant_id` ／
  /// `created_at`。
  Future<OntologyQueryResult> query(String sql, {String? tenantId}) async {
    final tenant = _tenant(tenantId);
    return _request<OntologyQueryResult>(
      'POST',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/query',
      body: <String, dynamic>{'sql': sql},
      parser: (raw) =>
          OntologyQueryResult.fromJson(raw as Map<String, dynamic>),
    );
  }

  /// 一个实体的剖面（类 ＋ 属性 ＋ 关系）。
  Future<OntologyEntityView> getEntity(
    String name, {
    String? tenantId,
  }) async {
    final tenant = _tenant(tenantId);
    return _request<OntologyEntityView>(
      'GET',
      '/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/entity/'
          '${Uri.encodeComponent(name)}',
      parser: (raw) => OntologyEntityView.fromJson(raw as Map<String, dynamic>),
    );
  }

  /// **从一份表格推断本体** —— 拿回**可回填的模板包**（**不落库**）。
  ///
  /// ⇒ 走端脑的**专用入口** `{端脑}/api/telencephalon/data/task` ⇒ ⇒ 端脑
  /// 把附件**原样**交给顶叶的 `ingest_spreadsheet` ⇒ ⇒ 顶叶解包、采样、**调
  /// 前额叶推断** ⇒ ⇒ 回一份模板包（骨架 ＋ 每张表的映射 ＋ 口径）。
  ///
  /// ⚠️ `inferOnly` ⇒ ⇒ **只推断**：不保存、不试运行、不摄取 ⇒ ⇒ 这一发
  /// **不写任何事实** ⇒ ⇒ 回填表单、人工看过、再自己点「保存」。
  ///
  /// ⚠️ 那一格是**写门**（admin token）—— 那条路由**能**写事实 ⇒ ⇒ 门型是
  /// admin。
  Future<TemplatePackage> inferTemplatePackage({
    required String fileName,
    required String mediaType,
    required String dataBase64,
    String? tenantId,
  }) async {
    final tenant = _tenant(tenantId);
    final outcome = await _request<DataTaskOutcome>(
      'POST',
      '/api/telencephalon/data/task',
      body: {
        'userId': tenant,
        'fileName': fileName,
        'mediaType': mediaType,
        'dataBase64': dataBase64,
        'tenant': tenant,
        'inferOnly': true,
      },
      parser: (raw) =>
          DataTaskOutcome.fromJson(raw as Map<String, dynamic>),
    );
    // ⚠️ 「回执里没有包」⇒ ⇒ **当场报错**（不悄悄给一份空模板 ⇒ ⇒ 表单被
    // 清空 ⇒ ⇒ 看着像「推断没结果」，其实是服务端没给包）。
    final pkg = outcome.package;
    if (pkg == null) {
      throw StateError(
        '服务端没有回推断出来的模板包（只推断的回执里 package 是空的）。',
      );
    }
    return pkg;
  }

  /// **直接摄取**那一路 —— 写了多少 ＋ **agent 推断出来的**映射。
  ///
  /// ⚠️ 「模板包不是必要的，没有模板包也应该支持用户任意格式的表格」⇒ ⇒
  /// 这一格**不要求**先有模板包：映射**仍然由 agent 推断**（不按列名猜 ——
  /// 猜出来的主键／类名会**写进本体** ⇒ ⇒ 长得像成功）⇒ ⇒ **直接**把事实写进海马体。
  ///
  /// ⚠️ 这一发**真写事实** ⇒ ⇒ 界面上必须是**两段式确认**。
  Future<DirectIngestOutcome> ingestSpreadsheetDirect({
    required String fileName,
    required String mediaType,
    required String dataBase64,
    String? tenantId,
  }) async {
    final tenant = _tenant(tenantId);
    final outcome = await _request<DataTaskOutcome>(
      'POST',
      '/api/telencephalon/data/task',
      body: {
        'userId': tenant,
        'fileName': fileName,
        'mediaType': mediaType,
        'dataBase64': dataBase64,
        'tenant': tenant,
        'defaultMap': true,
      },
      parser: (raw) =>
          DataTaskOutcome.fromJson(raw as Map<String, dynamic>),
    );
    // ⚠️ 「回执里没有逐表的账」⇒ ⇒ **当场报错**（不悄悄给一份空账 ⇒ ⇒
    // 界面上「写了 0 条」⇒ ⇒ 看着像「没写进去」，其实是服务端没给账）。
    final direct = outcome.direct;
    if (direct == null) {
      throw StateError('服务端没有回直接摄取的账（这一路的回执里 direct 是空的）。');
    }
    return DirectIngestOutcome(tables: direct, package: outcome.package);
  }

  /// 租户 —— **不编**。拿不到就当场报错，不悄悄用 `default`。
  String _tenant(String? override) {
    // ⚠️ `_endpoint.tenantId` 是**非空 String**（兜底 `'default'`）⇒ ⇒ 这里的
    // `?? ''` 是死码（analyze 会报 dead_null_aware_expression）⇒ ⇒ 去掉。
    final tenant = (override ?? _endpoint.tenantId).trim();
    if (tenant.isEmpty) {
      throw StateError('本体面要一个租户（tenant）—— 先登录或选一个身份，再新建本体。');
    }
    return tenant;
  }
}

/// 属性值的数据类型 —— `types.rs` 的 `LiteralType`（snake_case）。
class LiteralTypes {
  static const String string = 'string';
  static const String number = 'number';
  static const String bool = 'bool';
  static const String date = 'date';
}

/// 骨架里的一个类。
class ClassTemplate {
  final String id;
  final String? label;
  final String? parent;

  const ClassTemplate({required this.id, this.label, this.parent});

  factory ClassTemplate.fromJson(Map<String, dynamic> json) => ClassTemplate(
        id: json['id'] as String? ?? '',
        label: json['label'] as String?,
        parent: json['parent'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        if (label != null && label!.isNotEmpty) 'label': label,
        if (parent != null && parent!.isNotEmpty) 'parent': parent,
      };
}

/// 骨架里的一个关系类型（实体 → 实体）。
class RelationTypeTemplate {
  final String id;
  final String? domain;
  final String? range;

  const RelationTypeTemplate({required this.id, this.domain, this.range});

  factory RelationTypeTemplate.fromJson(Map<String, dynamic> json) =>
      RelationTypeTemplate(
        id: json['id'] as String? ?? '',
        domain: json['domain'] as String?,
        range: json['range'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        if (domain != null && domain!.isNotEmpty) 'domain': domain,
        if (range != null && range!.isNotEmpty) 'range': range,
      };
}

/// 骨架里的一个属性类型（实体 → 字面量，单值）。
class AttributeTypeTemplate {
  final String id;
  final String? datatype;

  const AttributeTypeTemplate({required this.id, this.datatype});

  factory AttributeTypeTemplate.fromJson(Map<String, dynamic> json) =>
      AttributeTypeTemplate(
        id: json['id'] as String? ?? '',
        datatype: json['datatype'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        if (datatype != null && datatype!.isNotEmpty) 'datatype': datatype,
      };
}

/// 骨架声明 —— 用户自己写的本体形状。
class SchemaTemplate {
  final List<ClassTemplate> classes;
  final List<RelationTypeTemplate> relationTypes;
  final List<AttributeTypeTemplate> attributeTypes;

  const SchemaTemplate({
    this.classes = const [],
    this.relationTypes = const [],
    this.attributeTypes = const [],
  });

  factory SchemaTemplate.fromJson(Map<String, dynamic> json) => SchemaTemplate(
        classes: ((json['classes'] as List?) ?? const [])
            .map((e) => ClassTemplate.fromJson(e as Map<String, dynamic>))
            .toList(),
        relationTypes: ((json['relationTypes'] as List?) ?? const [])
            .map((e) => RelationTypeTemplate.fromJson(e as Map<String, dynamic>))
            .toList(),
        attributeTypes: ((json['attributeTypes'] as List?) ?? const [])
            .map((e) => AttributeTypeTemplate.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Map<String, dynamic> toJson() => {
        'classes': classes.map((c) => c.toJson()).toList(),
        'relationTypes': relationTypes.map((r) => r.toJson()).toList(),
        'attributeTypes': attributeTypes.map((a) => a.toJson()).toList(),
      };
}

/// 列 → 属性。
class AttributeMapping {
  final String column;
  final String name;
  final String? datatype;

  const AttributeMapping({required this.column, required this.name, this.datatype});

  factory AttributeMapping.fromJson(Map<String, dynamic> json) => AttributeMapping(
        column: json['column'] as String? ?? '',
        name: json['name'] as String? ?? '',
        datatype: json['datatype'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'column': column,
        'name': name,
        if (datatype != null && datatype!.isNotEmpty) 'datatype': datatype,
      };
}

/// 列 → 关系。
class RelationMapping {
  final String column;
  final String name;
  final String targetClass;

  const RelationMapping({
    required this.column,
    required this.name,
    required this.targetClass,
  });

  factory RelationMapping.fromJson(Map<String, dynamic> json) => RelationMapping(
        column: json['column'] as String? ?? '',
        name: json['name'] as String? ?? '',
        targetClass: json['targetClass'] as String? ?? '',
      );

  Map<String, dynamic> toJson() => {
        'column': column,
        'name': name,
        'targetClass': targetClass,
      };
}

/// 一张表的摄取模板（场景差异就在这里）。
///
/// ⚠️ 线上的字段叫 `class` —— 那是 Dart 的关键字 ⇒ ⇒ 这里叫 `className`，
/// 但**发出去的 JSON 仍然是 `class`**（与海马体逐字一致）。
class ImportTemplate {
  final String className;
  final String keyColumn;
  final List<AttributeMapping> attributes;
  final List<RelationMapping> relations;

  const ImportTemplate({
    required this.className,
    required this.keyColumn,
    this.attributes = const [],
    this.relations = const [],
  });

  factory ImportTemplate.fromJson(Map<String, dynamic> json) => ImportTemplate(
        className: json['class'] as String? ?? '',
        keyColumn: json['keyColumn'] as String? ?? '',
        attributes: ((json['attributes'] as List?) ?? const [])
            .map((e) => AttributeMapping.fromJson(e as Map<String, dynamic>))
            .toList(),
        relations: ((json['relations'] as List?) ?? const [])
            .map((e) => RelationMapping.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Map<String, dynamic> toJson() => {
        'class': className,
        'keyColumn': keyColumn,
        'attributes': attributes.map((a) => a.toJson()).toList(),
        'relations': relations.map((r) => r.toJson()).toList(),
      };
}

/// 一张表的映射。
class TableTemplate {
  final String table;
  final ImportTemplate template;

  const TableTemplate({required this.table, required this.template});

  factory TableTemplate.fromJson(Map<String, dynamic> json) => TableTemplate(
        table: json['table'] as String? ?? '',
        template: ImportTemplate.fromJson(
          (json['template'] as Map<String, dynamic>?) ?? const {},
        ),
      );

  Map<String, dynamic> toJson() => {
        'table': table,
        'template': template.toJson(),
      };
}

/// **模板包** —— 海马体存的那一份。
class TemplatePackage {
  final String id;
  final int version;
  final SchemaTemplate? ontology;
  final List<TableTemplate> tables;
  final Map<String, String> glossary;

  const TemplatePackage({
    required this.id,
    required this.version,
    this.ontology,
    this.tables = const [],
    this.glossary = const {},
  });

  factory TemplatePackage.fromJson(Map<String, dynamic> json) => TemplatePackage(
        id: json['id'] as String? ?? '',
        version: (json['version'] as num?)?.toInt() ?? 1,
        ontology: json['ontology'] == null
            ? null
            : SchemaTemplate.fromJson(json['ontology'] as Map<String, dynamic>),
        tables: ((json['tables'] as List?) ?? const [])
            .map((e) => TableTemplate.fromJson(e as Map<String, dynamic>))
            .toList(),
        glossary: ((json['glossary'] as Map<String, dynamic>?) ?? const {})
            .map((k, v) => MapEntry(k, v.toString())),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'version': version,
        if (ontology != null) 'ontology': ontology!.toJson(),
        'tables': tables.map((t) => t.toJson()).toList(),
        'glossary': glossary,
      };
}

/// 模板摘要（列表用）。
class TemplateSummary {
  final String id;
  final int version;
  final int tables;
  final int classes;
  final int glossary;

  const TemplateSummary({
    required this.id,
    required this.version,
    this.tables = 0,
    this.classes = 0,
    this.glossary = 0,
  });

  factory TemplateSummary.fromJson(Map<String, dynamic> json) => TemplateSummary(
        id: json['id'] as String? ?? '',
        version: (json['version'] as num?)?.toInt() ?? 1,
        tables: (json['tables'] as num?)?.toInt() ?? 0,
        classes: (json['classes'] as num?)?.toInt() ?? 0,
        glossary: (json['glossary'] as num?)?.toInt() ?? 0,
      );
}

/// 存模板的账。
class TemplateSaveOutcome {
  final String entity;
  final bool created;

  const TemplateSaveOutcome({required this.entity, required this.created});

  factory TemplateSaveOutcome.fromJson(Map<String, dynamic> json) =>
      TemplateSaveOutcome(
        entity: json['entity'] as String? ?? '',
        created: json['created'] as bool? ?? false,
      );
}

/// 端脑「数据任务」那条路由的回包 —— 叶区 skill 的回执。
///
/// ⚠️ 只推断时**只有 `package` 有值**（其余字段是空的）⇒ ⇒ 客户端靠它回填。
class DataTaskOutcome {
  final String? templateId;
  final int version;
  final bool wrote;
  final TemplatePackage? package;
  /// **直接摄取**那一路的逐表账 —— 其余模式是 `null`。
  final List<IngestOutcome>? direct;

  const DataTaskOutcome({
    this.templateId,
    this.version = 1,
    this.wrote = false,
    this.package,
    this.direct,
  });

  factory DataTaskOutcome.fromJson(Map<String, dynamic> json) {
    final result = (json['result'] as Map<String, dynamic>?) ?? const {};
    return DataTaskOutcome(
      templateId: result['templateId'] as String?,
      version: (result['version'] as num?)?.toInt() ?? 1,
      wrote: result['wrote'] as bool? ?? false,
      package: result['package'] == null
          ? null
          : TemplatePackage.fromJson(
              result['package'] as Map<String, dynamic>),
      direct: result['direct'] == null
          ? null
          : ((result['direct'] as List?) ?? const [])
              .map((e) => IngestOutcome.fromJson(e as Map<String, dynamic>))
              .toList(),
    );
  }
}

/// **直接摄取**的回执 —— 写了多少 ＋ 服务端推导出来的映射。
class DirectIngestOutcome {
  /// 逐表的账。
  final List<IngestOutcome> tables;
  /// **agent 推断出来的**映射（界面上照抄给人看 ⇒ ⇒ 看得见它推了什么）。
  final TemplatePackage? package;

  const DirectIngestOutcome({
    this.tables = const [],
    this.package,
  });
}

/// 试运行／摄取时带的一张表（表头 ＋ 行）。
class TableData {
  final String name;
  final List<String> headers;
  final List<List<String>> rows;

  const TableData({
    required this.name,
    required this.headers,
    required this.rows,
  });

  Map<String, dynamic> toJson() => {
        'name': name,
        'headers': headers,
        'rows': rows,
      };
}

/// 试运行报告（**不落库**）。
class DryRunReport {
  final String templateId;
  final int version;
  final List<DryRunTable> tables;
  final int totalWouldAdd;
  final int totalWouldSkipDuplicates;
  final int totalWouldSkipOutranked;
  final List<String> unresolvedRelations;

  const DryRunReport({
    required this.templateId,
    required this.version,
    this.tables = const [],
    this.totalWouldAdd = 0,
    this.totalWouldSkipDuplicates = 0,
    this.totalWouldSkipOutranked = 0,
    this.unresolvedRelations = const [],
  });

  factory DryRunReport.fromJson(Map<String, dynamic> json) => DryRunReport(
        templateId: json['templateId'] as String? ?? '',
        version: (json['version'] as num?)?.toInt() ?? 1,
        tables: ((json['tables'] as List?) ?? const [])
            .map((e) => DryRunTable.fromJson(e as Map<String, dynamic>))
            .toList(),
        totalWouldAdd: (json['totalWouldAdd'] as num?)?.toInt() ?? 0,
        totalWouldSkipDuplicates:
            (json['totalWouldSkipDuplicates'] as num?)?.toInt() ?? 0,
        totalWouldSkipOutranked:
            (json['totalWouldSkipOutranked'] as num?)?.toInt() ?? 0,
        unresolvedRelations: ((json['unresolvedRelations'] as List?) ?? const [])
            .map((e) => e.toString())
            .toList(),
      );
}

/// 一张表的试运行账。
class DryRunTable {
  final String table;
  final int entities;
  final int triples;
  final int wouldAdd;

  const DryRunTable({
    required this.table,
    this.entities = 0,
    this.triples = 0,
    this.wouldAdd = 0,
  });

  factory DryRunTable.fromJson(Map<String, dynamic> json) => DryRunTable(
        table: json['table'] as String? ?? '',
        entities: (json['entities'] as num?)?.toInt() ?? 0,
        triples: (json['triples'] as num?)?.toInt() ?? 0,
        wouldAdd: (json['wouldAdd'] as num?)?.toInt() ?? 0,
      );
}

/// 摄取这一批的账（**真写事实**之后才知道有多少）。
class IngestReport {
  final int entities;
  final int triples;
  final int classAssertions;
  final int attributes;
  final int relations;
  final int skippedRows;
  final int skippedEmpty;

  const IngestReport({
    this.entities = 0,
    this.triples = 0,
    this.classAssertions = 0,
    this.attributes = 0,
    this.relations = 0,
    this.skippedRows = 0,
    this.skippedEmpty = 0,
  });

  factory IngestReport.fromJson(Map<String, dynamic> json) => IngestReport(
        entities: (json['entities'] as num?)?.toInt() ?? 0,
        triples: (json['triples'] as num?)?.toInt() ?? 0,
        classAssertions: (json['classAssertions'] as num?)?.toInt() ?? 0,
        attributes: (json['attributes'] as num?)?.toInt() ?? 0,
        relations: (json['relations'] as num?)?.toInt() ?? 0,
        skippedRows: (json['skippedRows'] as num?)?.toInt() ?? 0,
        skippedEmpty: (json['skippedEmpty'] as num?)?.toInt() ?? 0,
      );
}

/// 一张表的摄取账。
class IngestOutcome {
  final IngestReport report;
  final int added;
  final int duplicatesSkipped;
  final int outrankedSkipped;

  const IngestOutcome({
    required this.report,
    this.added = 0,
    this.duplicatesSkipped = 0,
    this.outrankedSkipped = 0,
  });

  factory IngestOutcome.fromJson(Map<String, dynamic> json) => IngestOutcome(
        report: IngestReport.fromJson(
          (json['report'] as Map<String, dynamic>?) ?? const {},
        ),
        added: (json['added'] as num?)?.toInt() ?? 0,
        duplicatesSkipped: (json['duplicatesSkipped'] as num?)?.toInt() ?? 0,
        outrankedSkipped: (json['outrankedSkipped'] as num?)?.toInt() ?? 0,
      );
}

/// 按模板包摄取的账（逐表 ＋ 骨架落了几条）。
class PackageIngestOutcome {
  final String templateId;
  final int version;
  final int schemaEntries;
  final List<IngestOutcome> tables;

  const PackageIngestOutcome({
    required this.templateId,
    this.version = 1,
    this.schemaEntries = 0,
    this.tables = const [],
  });

  factory PackageIngestOutcome.fromJson(Map<String, dynamic> json) =>
      PackageIngestOutcome(
        templateId: json['templateId'] as String? ?? '',
        version: (json['version'] as num?)?.toInt() ?? 1,
        schemaEntries: (json['schemaEntries'] as num?)?.toInt() ?? 0,
        tables: ((json['tables'] as List?) ?? const [])
            .map((e) => IngestOutcome.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

// ============ 本体事实面（2026-11-23）============

/// 本体的 schema —— 类 / 关系类型 / 属性类型。
///
/// ⚠️ **"属性类型"这一格是承重的**（2026-11-23）：`teach` **不会**新增属性
/// 类型 ⇒ ⇒ 用户说出一个还不存在的属性（"我爱好打羽毛球"）时，"属性不存在
/// 就新增"那一步要么走 `ingest`（模板）要么走 `teach_attribute_type`（目前
/// **零调用方**）⇒ ⇒ 界面上要能看见**哪些是内置的、哪些是用户新增的**。
class OntologySchemaView {
  final String tenantId;
  final Map<String, OntologySchemaEntry> classes;
  final Map<String, OntologySchemaEntry> relations;
  final Map<String, OntologySchemaEntry> attributes;

  const OntologySchemaView({
    required this.tenantId,
    this.classes = const {},
    this.relations = const {},
    this.attributes = const {},
  });

  factory OntologySchemaView.fromJson(Map<String, dynamic> json) {
    Map<String, OntologySchemaEntry> parse(String key) {
      final raw = (json[key] as Map?) ?? const {};
      return raw.map(
        (key, value) => MapEntry(
          key.toString(),
          OntologySchemaEntry.fromJson(
            value is Map<String, dynamic> ? value : const <String, dynamic>{},
          ),
        ),
      );
    }

    return OntologySchemaView(
      tenantId: json['tenant_id'] as String? ?? '',
      classes: parse('classes'),
      relations: parse('relations'),
      attributes: parse('attributes'),
    );
  }
}

/// schema 里的一个条目（类 / 关系类型 / 属性类型共用同一形状）。
class OntologySchemaEntry {
  final String id;
  final String label;
  final String description;
  final String parent;
  /// 出处的 kind（`builtin` / `taught` / `imported`）。
  ///
  /// ⚠️ **线上拼法是 `builtin`**（存储面、线面上、客户端**同一个词**）
  /// ⇒ ⇒ 拼成别的 ⇒ ⇒ 界面那一栏**永远不亮**。
  ///
  /// ⚠️ **这一列是本体里最重要的信息之一**：用户传授的（`taught`）优先级
  /// 高于导入的（`imported`），内置的（`builtin`）**最弱**（它是出厂就
  /// 认识的那几格 ⇒ ⇒ 用户教过的那一格**压得住**它）⇒ ⇒ 界面要能
  /// 区分"内置本体模型"与"用户新增的模型"。
  final String sourceKind;

  const OntologySchemaEntry({
    this.id = '',
    this.label = '',
    this.description = '',
    this.parent = '',
    this.sourceKind = '',
  });

  factory OntologySchemaEntry.fromJson(Map<String, dynamic> json) {
    final source = (json['source'] as Map?) ?? const {};
    return OntologySchemaEntry(
      id: json['id'] as String? ?? '',
      label: json['label'] as String? ?? '',
      description: json['description'] as String? ?? '',
      parent: json['parent'] as String? ?? '',
      sourceKind: source['kind'] as String? ?? '',
    );
  }
}

/// 本体三元组 —— **一条事实**。
///
/// ⚠️ 对象端与出处端都是 **tagged enum**（服务端 `serde(tag = "kind")`）⇒ ⇒
/// 客户端**必须按 kind 分派**，不能假设字段都在。
class OntologyTriple {
  final String id;
  final String subject;
  final String predicate;
  /// `entity`（指向另一个实体＝关系） ／ `literal`（一个带类型的值＝属性）。
  final String objectKind;
  /// 实体 id 或字面量值（按 `objectKind` 解释）。
  final String objectId;
  final String objectDatatype;
  /// `extracted`（机器从记忆里总结） ／ `taught`（用户亲口传授） ／
  /// `imported`（外部本体导入）。
  final String sourceKind;
  /// 出处细节（`memory_uri` / `taught_by` / `ontology`）。
  final String sourceDetail;
  final double confidence;

  const OntologyTriple({
    this.id = '',
    this.subject = '',
    this.predicate = '',
    this.objectKind = '',
    this.objectId = '',
    this.objectDatatype = '',
    this.sourceKind = '',
    this.sourceDetail = '',
    this.confidence = 0,
  });

  /// 是不是**属性**（对象端是字面量）。
  bool get isAttribute => objectKind == 'literal';

  /// 是不是**关系**（对象端是另一个实体）。
  bool get isRelation => objectKind == 'entity';

  factory OntologyTriple.fromJson(Map<String, dynamic> json) {
    final obj = (json['object'] as Map?) ?? const {};
    final src = (json['source'] as Map?) ?? const {};
    return OntologyTriple(
      id: json['id'] as String? ?? '',
      subject: json['subject'] as String? ?? '',
      predicate: json['predicate'] as String? ?? '',
      objectKind: obj['kind'] as String? ?? '',
      objectId: (obj['id'] ?? obj['value']) as String? ?? '',
      objectDatatype: obj['datatype'] as String? ?? '',
      sourceKind: src['kind'] as String? ?? '',
      sourceDetail:
          (src['memory_uri'] ?? src['taught_by'] ?? src['ontology'])
              as String? ??
          '',
      confidence: (json['confidence'] as num?)?.toDouble() ?? 0,
    );
  }
}

/// 一个实体的剖面（类 ＋ 属性 ＋ 关系）。
class OntologyEntityView {
  final String entity;
  final List<String> classes;
  final List<OntologyTriple> attributes;
  final List<OntologyTriple> relations;

  const OntologyEntityView({
    this.entity = '',
    this.classes = const [],
    this.attributes = const [],
    this.relations = const [],
  });

  factory OntologyEntityView.fromJson(Map<String, dynamic> json) {
    List<OntologyTriple> parse(String key) =>
        ((json[key] as List?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(OntologyTriple.fromJson)
            .toList();
    return OntologyEntityView(
      entity: json['entity'] as String? ?? '',
      classes: ((json['classes'] as List?) ?? const [])
          .map((e) => e.toString())
          .toList(),
      attributes: parse('attributes'),
      relations: parse('relations'),
    );
  }
}

/// SQL 查询面的回包 —— 列名 ＋ 行（每行是**数组**，按列序对齐）＋ 行数。
///
/// ⚠️ 行是数组不是对象 ⇒ ⇒ 渲染时必须按 `columns` 的下标取格，
/// 不能假设列序。
class OntologyQueryResult {
  final List<String> columns;
  final List<List<String>> rows;
  final int rowCount;

  const OntologyQueryResult({
    this.columns = const [],
    this.rows = const [],
    this.rowCount = 0,
  });

  factory OntologyQueryResult.fromJson(Map<String, dynamic> json) {
    String? cell(Object? raw) {
      if (raw == null) return null;
      return raw.toString();
    }

    return OntologyQueryResult(
      columns: ((json['columns'] as List?) ?? const [])
          .map((e) => e.toString())
          .toList(),
      rows: ((json['rows'] as List?) ?? const [])
          .whereType<List>()
          .map(
            (row) => row
                .map<String?>(cell)
                .map((c) => c ?? '')
                .toList(),
          )
          .toList(),
      rowCount: (json['rowCount'] as num?)?.toInt() ?? 0,
    );
  }
}
