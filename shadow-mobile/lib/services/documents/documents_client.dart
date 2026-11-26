import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../prefrontal_client.dart';

/// 文档面客户端 —— **资料库（生成的产物归档）**那一格的后端。
///
/// ## 它管的是什么
///
/// 生成的产物（`generate_image` 的图、`generate_video` 的视频）归档进
/// 海马体的「文档面」：索引在 `documents.lance`、字节在 blob 面
/// （opendal）。`metadata.kind` 的自由词表里本来就有一档 `artifact`
/// ⇒ ⇒ 资料库 = 「`kind == artifact` 的那些文档」，**不另造一个存储面**。
///
/// ## 走哪条路
///
/// 经**端脑**透传：`{端脑}/hippocampus/api/documents/...`
/// （端脑把海马体嵌在 `/hippocampus` 下 ⇒ 判据源
/// `telencephalon/src/api/mod.rs` 的 `outer.nest("/hippocampus", h)`；
/// 门型 `/hippocampus/*` ＝ `auto` ⇒ 读认影子锁 ∪ admin token、写只认
/// admin token）⇒ ⇒ 与本体面（`ontology_client.dart`）**同一套门闩**。
///
/// ## 契约陷阱（都对着 `hippocampus-server/src/handlers_documents.rs`
/// 与桌面端 `documentsClient.ts` 核过）
///
/// 1. **上传是裸字节，不是 JSON** —— `POST /api/documents/{tenant}/upload`
///    的 body **就是文件内容本身**（`bytes: Bytes` 提取器）⇒ ⇒ 一旦
///    `jsonEncode` ⇒ ⇒ 二进制变成 Base64 文本 ⇒ ⇒ 存回去的是 Base64，
///    下载回来是乱码 ⇒ ⇒ **失败长得像成功**。
/// 2. **下载也是裸字节** —— `GET /api/documents/{tenant}/{id}/content`
///    回的是文件内容（带 `Content-Type`）⇒ ⇒ 必须按 `bodyBytes` 收。
/// 3. **`Document` 是 snake_case** —— `tenant_id` / `created_at` /
///    `updated_at`（那个结构体没写 `rename_all = "camelCase"`）⇒ ⇒ 一半
///    camelCase（PATCH 请求体）一半 snake_case 是**真的**，不是笔误。
/// 4. **删除回包三件事实分开** —— `deleted` / `bytes_deleted` /
///    `bytes_error`：索引行删了没、字节删了没、字节为什么没删
///    （blob 后端没配 ⇒ 行删了字节还在 ⇒ ⇒ 用户以为没了，存储悄悄涨）。
/// 5. **没有字节面的文档取回回 404** —— "indexed by metadata only"；
///    blob 面没配置时上传/取回回 **503** —— 都要**原样说出来**。
///
/// ⚠️ **租户与记忆面同源** —— 都来自 `PrefrontalClient.tenantId`
/// （身份/persona 那条；2026-11-20 修过「读 default 写 persona」的分叉）
/// ⇒ ⇒ **不许另造一个租户源**，否则资料库与记忆各算各的账号。
class DocumentsClient {
  final PrefrontalClient _endpoint;
  final http.Client _client;

  DocumentsClient({required PrefrontalClient endpoint, http.Client? client})
      : _endpoint = endpoint,
        _client = client ?? http.Client();

  /// 当前租户 —— **不编**：拿不到就当场报错。
  String tenantId() => _endpoint.tenantId;

  Map<String, String> _headers({String? contentType}) => <String, String>{
        // ⚠️ 空值**绝不下发**（塞空串 ⇒ 等于把门骗开 ⇒ ⇒ 401 且看不出原因）。
        if (_endpoint.shadowKey != null &&
            _endpoint.shadowKey!.isNotEmpty) 'X-Shadow-Key': _endpoint.shadowKey!,
        if (_endpoint.adminToken != null &&
            _endpoint.adminToken!.isNotEmpty)
          'X-Admin-Token': _endpoint.adminToken!,
        if (contentType != null) 'Content-Type': contentType,
      };

  /// 把服务端的错误**原样说出来**（不换一句 Dart 语法错）。
  Never _fail(http.Response response) {
    final body = response.body;
    final detail = body.isEmpty
        ? '(空)'
        : body.substring(0, body.length > 300 ? 300 : body.length);
    throw StateError('文档面 HTTP ${response.statusCode}: $detail');
  }

  /// 发一个 **JSON** 请求并回 JSON。
  ///
  /// ⚠️ **方法名与路径形状是端点地图闸认得的那一族**（`_request` ＋
  /// 路径字面量以 `/` 开头）—— 与 `ontology_client.dart` 同一形状 ⇒ ⇒
  /// 闸**看得见**这几条调用点（写成 `_client.get(uri)` 那种形态 ⇒ ⇒
  /// 抽取器认不出 ⇒ ⇒ 那几条调用点**永远漏报** ⇒ ⇒ 闸说「客户端的每个
  /// 调用点都在表里」而它压根没看见过它们）。
  Future<T> _request<T>(
    String method,
    String path, {
    Map<String, dynamic>? body,
    T Function(dynamic)? parser,
  }) async {
    final uri = Uri.parse('${_endpoint.baseUrl}$path');
    final response = switch (method.toUpperCase()) {
      'GET' => await _client.get(uri, headers: _headers()),
      'POST' => await _client.post(
          uri,
          headers: _headers(contentType: 'application/json'),
          body: body == null ? null : jsonEncode(body),
        ),
      'PATCH' => await _client.patch(
          uri,
          headers: _headers(contentType: 'application/json'),
          body: body == null ? null : jsonEncode(body),
        ),
      'DELETE' => await _client.delete(uri, headers: _headers()),
      _ => throw ArgumentError('文档面不支持这个方法：$method'),
    };
    if (response.statusCode < 200 || response.statusCode >= 300) {
      _fail(response);
    }
    final decoded = _decodeJson(response);
    return parser == null ? decoded as T : parser(decoded);
  }

  /// 发一个**裸字节**请求（上传的 body 就是文件内容本身／取回回的是字节）。
  ///
  /// ⚠️ `_postBytes` / `_getBytes` 是端点地图闸认得的**回二进制那一族**
  /// （闸里那条 `_postBytes` 就是同一个理由加进去的）。
  Future<http.Response> _postBytes(
    String path, {
    required Uint8List bytes,
    required String contentType,
  }) async {
    final uri = Uri.parse('${_endpoint.baseUrl}$path');
    final response = await _client.post(
      uri,
      headers: _headers(contentType: contentType),
      body: bytes,
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      _fail(response);
    }
    return response;
  }

  Future<http.Response> _getBytes(String path) async {
    final uri = Uri.parse('${_endpoint.baseUrl}$path');
    final response = await _client.get(uri, headers: _headers());
    if (response.statusCode < 200 || response.statusCode >= 300) {
      _fail(response);
    }
    return response;
  }

  String _tenant(String? override) {
    final tenant = (override ?? _endpoint.tenantId).trim();
    if (tenant.isEmpty) {
      throw StateError('文档面要一个租户（tenant）—— 先选一个身份，再用资料库。');
    }
    return tenant;
  }

  /// 列出本租户的文档 —— `GET /api/documents?tenantId=…`（最新的在前）。
  Future<List<LibraryDocument>> list({int? limit, String? tenantId}) async {
    final tenant = _tenant(tenantId);
    final query = <String, String>{
      'tenantId': tenant,
      if (limit != null) 'limit': '$limit',
    };
    final suffix = Uri(queryParameters: query).query;
    final decoded = await _request<Map<String, dynamic>>(
      'GET',
      '/hippocampus/api/documents?$suffix',
    );
    final docs = (decoded['documents'] as List?) ?? const [];
    return docs
        .map((e) => LibraryDocument.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  /// 上传一份产物 —— `POST /api/documents/{tenant}/upload`（**裸字节**）。
  ///
  /// `text` 进关键词通道（资料库里**按 prompt 能搜到这张图**）；
  /// `kind` 落 `metadata.kind`（产物一律 `artifact`）。
  Future<LibraryDocument> upload({
    required String name,
    required Uint8List bytes,
    required String mime,
    String kind = 'artifact',
    String? text,
    String? source,
    String? tenantId,
    String? textSource,
  }) async {
    final tenant = _tenant(tenantId);
    final query = <String, String>{
      'name': name,
      'mime': mime,
      'kind': kind,
      if (text != null && text.isNotEmpty) 'text': text,
      if (source != null && source.isNotEmpty) 'source': source,
      // ⚠️ **「这段正文从哪来」** —— 调用方抽的（OCR／图像理解）要带着
      // 它的出处一起进来 ⇒ ⇒ 索引行记的是「从哪来」，不是「这是文本」。
      if (textSource != null && textSource.isNotEmpty) 'textSource': textSource,
    };
    final suffix = Uri(queryParameters: query).query;
    // ⚠️ **body 是裸字节** —— 见类头那条契约陷阱。
    final response = await _postBytes(
      '/hippocampus/api/documents/${Uri.encodeComponent(tenant)}/upload?$suffix',
      bytes: bytes,
      contentType: mime,
    );
    final decoded = _decodeJson(response);
    return LibraryDocument.fromJson(decoded);
  }

  /// **三通道搜索** —— `POST /api/documents/search`。
  ///
  /// ⚠️ **三段各回各的**（与桌面端 `documentsClient.ts` 同构）：
  /// **按文件找**（名字列 BM25）／**按内容找**（正文列 BM25）／**按意思找**
  /// （向量）⇒ ⇒ **互不可比** ⇒ ⇒ 界面分三段渲染，不合成一个分数。
  ///
  /// ⚠️ 老服务端没有 `content` 这一段 ⇒ ⇒ **那一段读到 null 就当空**
  /// （降级不崩）⇒ ⇒ 「没这一段」与「这一段空」在屏上长得一样，
  /// 但都不是「搜索失败」。
  Future<LibrarySearchResults> search(
    String query, {
    int limit = 20,
    String? tenantId,
  }) async {
    final tenant = _tenant(tenantId);
    final decoded = await _request<Map<String, dynamic>>(
      'POST',
      '/hippocampus/api/documents/search',
      body: <String, dynamic>{
        'query': query,
        'tenantId': tenant,
        'limit': limit,
      },
    );
    return LibrarySearchResults.fromJson(decoded);
  }

  /// **改一行** —— `PATCH /api/documents/{tenant}/{id}`。
  ///
  /// ⚠️ **改向量**是这一条存在的理由之一（2026-11-25）：图片与文档要做
  /// 向量化索引 ⇒ ⇒ 若这台大脑有一枚**能吃图片的**向量模型 ⇒ ⇒ 调用方
  /// 把它算好的向量递上来 ⇒ ⇒ 索引行就用**它**。
  Future<LibraryDocument> update(
    String id, {
    String? name,
    String? kind,
    List<double>? embedding,
    String? vectorSource,
    String? tenantId,
  }) async {
    final tenant = _tenant(tenantId);
    final decoded = await _request<Map<String, dynamic>>(
      'PATCH',
      '/hippocampus/api/documents/'
          '${Uri.encodeComponent(tenant)}/${Uri.encodeComponent(id)}',
      body: <String, dynamic>{
        if (name != null) 'name': name,
        if (kind != null) 'kind': kind,
        if (embedding != null) 'embedding': embedding,
        if (vectorSource != null) 'vectorSource': vectorSource,
      },
    );
    return LibraryDocument.fromJson(decoded);
  }

  /// 取回字节 —— `GET /api/documents/{tenant}/{id}/content`（**裸字节**）。
  Future<LibraryContent> download(String id, {String? tenantId}) async {
    final tenant = _tenant(tenantId);
    final response = await _getBytes(
      '/hippocampus/api/documents/${Uri.encodeComponent(tenant)}/${Uri.encodeComponent(id)}/content',
    );
    final mime = response.headers['content-type']?.split(';').first.trim();
    return LibraryContent(
      bytes: response.bodyBytes,
      mime: (mime == null || mime.isEmpty) ? 'application/octet-stream' : mime,
    );
  }

  /// 删除 —— `DELETE /api/documents/{tenant}/{id}`。
  ///
  /// ⚠️ 回包**三件事实分开**（snake_case）：索引行删了没、字节删了没、
  /// 字节为什么没删 ⇒ ⇒ 界面原样转述，不合成一句「删掉了」。
  Future<LibraryDeleteResult> remove(String id, {String? tenantId}) async {
    final tenant = _tenant(tenantId);
    final decoded = await _request<Map<String, dynamic>>(
      'DELETE',
      '/hippocampus/api/documents/${Uri.encodeComponent(tenant)}/${Uri.encodeComponent(id)}',
    );
    return LibraryDeleteResult(
      deleted: decoded['deleted'] == true,
      bytesDeleted: decoded['bytes_deleted'] == true,
      bytesError: decoded['bytes_error'] as String?,
    );
  }

  dynamic _decodeJson(http.Response response) {
    // ⚠️ **失败长得像成功**那一族：服务端在存储出错时回的是 200 ＋ 纯文本
    // ⇒ ⇒ 直接 jsonDecode 抛的是一句 Dart 语法错 ⇒ ⇒ 真正的理由被换掉。
    final text = response.body;
    if (text.trim().isEmpty) {
      throw StateError('服务端回的是空 body（HTTP ${response.statusCode}）');
    }
    try {
      return jsonDecode(text);
    } on FormatException {
      throw StateError(
        '服务端回的不是 JSON（HTTP ${response.statusCode}）：'
        '${text.substring(0, text.length > 300 ? 300 : text.length)}',
      );
    }
  }
}

/// 资料库（文档面）客户端的 provider —— **现读端点**。
///
/// ⚠️ `watch` 而不是 `read`：地址／钥匙变了 ⇒ 客户端跟着换（渲染层的取数
/// 不持对话状态，重建无副作用 —— 与 chatProvider 那条 `read` 的讲究相反，
/// 因为那边冲掉的是**对话**，这边冲掉的只是一次取数）。
final documentsClientProvider = Provider<DocumentsClient>((ref) {
  return DocumentsClient(endpoint: ref.watch(prefrontalClientProvider));
});

/// 海马体 `Document` 的线上形状（snake_case）→ 资料库里的一条。
class LibraryDocument {
  final String id;
  final String tenantId;
  final String name;
  final String mime;
  final int size;
  final String text;
  final String? source;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  /// `metadata.kind` —— 产物是 `artifact`（自由词表）。
  final String kind;

  /// **正文从哪来**（`metadata.textSource`）：
  /// `caller`／`bytes`／`ocr`／`vision`／`none`。
  ///
  /// ⚠️ **null ＝ 这一行没记来源**（不是「没有正文」）⇒ ⇒ 界面能说
  /// 「没写来源」而不是「没有正文」。
  final String? textSource;

  /// **向量从哪来**（`metadata.vectorSource`）：
  /// `multimodalEmbeddingModel`／`embeddingModel`／`hashBagFallback`。
  ///
  /// ⚠️ `hashBagFallback` ＝ **这个向量不是语义向量**（是确定性哈希
  /// 兜底）⇒ ⇒ 「按意思找」那一段在这台机器上**没有语义**。
  final String? vectorSource;

  const LibraryDocument({
    required this.id,
    required this.tenantId,
    required this.name,
    required this.mime,
    required this.size,
    required this.text,
    required this.source,
    required this.createdAt,
    required this.updatedAt,
    required this.kind,
    this.textSource,
    this.vectorSource,
  });

  factory LibraryDocument.fromJson(Map<String, dynamic> json) {
    // ⚠️ metadata 是自由 JSON ⇒ 防御式解析（别的写入方可能带来别的形状）。
    final meta =
        (json['metadata'] is Map<String, dynamic>)
            ? json['metadata'] as Map<String, dynamic>
            : const <String, dynamic>{};
    final kind = meta['kind'];
    DateTime? parseDate(Object? raw) {
      final s = raw is String ? raw : null;
      if (s == null || s.isEmpty) return null;
      return DateTime.tryParse(s)?.toLocal();
    }

    return LibraryDocument(
      id: json['id'] as String? ?? '',
      tenantId: json['tenant_id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      mime: json['mime'] as String? ?? '',
      size: (json['size'] as num?)?.toInt() ?? 0,
      text: json['text'] as String? ?? '',
      source: json['source'] as String?,
      createdAt: parseDate(json['created_at']),
      updatedAt: parseDate(json['updated_at']),
      kind: (kind is String && kind.isNotEmpty) ? kind : 'file',
      textSource: meta['textSource'] is String
          ? meta['textSource'] as String
          : null,
      vectorSource: meta['vectorSource'] is String
          ? meta['vectorSource'] as String
          : null,
    );
  }

  bool get isImage => mime.startsWith('image/');
  bool get isVideo => mime.startsWith('video/');

  /// **【HTML 报告】** —— `text/html`（含 `application/xhtml+xml`）。
  ///
  /// ⚠️ **判据是 mime，不是名字** —— 一个叫 `report.html` 的 markdown
  /// 文件仍然是 markdown ⇒ ⇒ 报告那一格说的是**它是什么格式**。
  bool get isReport {
    final m = mime.toLowerCase();
    return m == 'text/html' || m == 'application/xhtml+xml';
  }

  /// **【文档】** —— 不是图、不是视频、也不是报告的那一档。
  ///
  /// ⚠️ **四档互斥且穷尽** —— 文档 / 图片 / 视频 / 报告 ⇒ ⇒
  /// 一行**只**落一档 ⇒ ⇒ 屏上四个条数加起来**等于**总数
  /// （不许同一行在「报告」与「文档」里各算一次）。
  bool get isDocument => !isImage && !isVideo && !isReport;

  /// **【能在 App 里直接看】** 那一档 —— 纯文本族（HTML → Markdown →
  /// 纯文本 → JSON → CSV）。
  ///
  /// ⚠️ **PDF 那些看不了** ⇒ ⇒ 它们不在这一档里 ⇒ ⇒ 界面上只能给「下载到本机」。
  bool get isTextual =>
      isReport ||
      mime.startsWith('text/') ||
      mime == 'application/json' ||
      mime == 'application/xml';

  /// **【产物】** —— 聊天里生成后归档的那一档。
  ///
  /// ⚠️ 用户自己传的文件不是产物 ⇒ ⇒ 两者在屏上要长得不一样。
  bool get isArtifact => kind == 'artifact';
}

/// 取回的一份字节（`Content-Type` 由服务端按存的 mime 给）。
class LibraryContent {
  final Uint8List bytes;
  final String mime;

  const LibraryContent({required this.bytes, required this.mime});
}

/// 删除的**三件事实** —— 分开说，不合成一句「删掉了」。
class LibraryDeleteResult {
  final bool deleted;
  final bool bytesDeleted;
  final String? bytesError;

  const LibraryDeleteResult({
    required this.deleted,
    required this.bytesDeleted,
    required this.bytesError,
  });
}

/// **一条命中** —— 文档 ＋ 那一通道的分数 ＋ 通道名。
///
/// ⚠️ **分数不可比** —— BM25（名字列／正文列）与余弦（向量列）是三种
/// 量纲 ⇒ ⇒ 界面分三段渲染，不把它们排成一张表。
class LibraryDocumentHit {
  final LibraryDocument document;
  final double score;

  /// `keyword`（按文件找）／`content`（按内容找）／`vector`（按意思找）。
  final String channel;

  const LibraryDocumentHit({
    required this.document,
    required this.score,
    required this.channel,
  });

  factory LibraryDocumentHit.fromJson(Map<String, dynamic> json) {
    final doc = (json['document'] is Map<String, dynamic>)
        ? json['document'] as Map<String, dynamic>
        : const <String, dynamic>{};
    return LibraryDocumentHit(
      document: LibraryDocument.fromJson(doc),
      score: (json['score'] as num?)?.toDouble() ?? 0,
      channel: json['channel'] as String? ?? 'keyword',
    );
  }
}

/// **三通道的结果** —— 各自一段，互不融合。
///
/// ⚠️ **老服务端没有 `content` 那一段** ⇒ ⇒ 读到 null 就当空列表
/// （降级不崩）⇒ ⇒ 「没有这一段」与「这一段空」不是同一件事，但都
/// **不是**「搜索失败」。
class LibrarySearchResults {
  /// 按**文件名**找（名字列 BM25）。
  final List<LibraryDocumentHit> keyword;

  /// 按**正文**找（正文列 BM25）。
  final List<LibraryDocumentHit> content;

  /// 按**意思**找（向量）。
  final List<LibraryDocumentHit> vector;

  const LibrarySearchResults({
    this.keyword = const <LibraryDocumentHit>[],
    this.content = const <LibraryDocumentHit>[],
    this.vector = const <LibraryDocumentHit>[],
  });

  factory LibrarySearchResults.fromJson(Map<String, dynamic> json) {
    List<LibraryDocumentHit> read(String key) {
      final raw = (json[key] as List?) ?? const [];
      return raw
          .whereType<Map<String, dynamic>>()
          .map(LibraryDocumentHit.fromJson)
          .toList();
    }

    return LibrarySearchResults(
      keyword: read('keyword'),
      content: read('content'),
      vector: read('vector'),
    );
  }

  /// 三段合起来的条数（**只是条数**，不是分数之和）。
  int get total =>
      keyword.length + content.length + vector.length;

  /// 三个通道**都**空的 ⇒ ⇒ 这一次搜索**没命中**。
  bool get isEmpty => total == 0;
}
