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
  }) async {
    final tenant = _tenant(tenantId);
    final query = <String, String>{
      'name': name,
      'mime': mime,
      'kind': kind,
      if (text != null && text.isNotEmpty) 'text': text,
      if (source != null && source.isNotEmpty) 'source': source,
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
    );
  }

  bool get isImage => mime.startsWith('image/');
  bool get isVideo => mime.startsWith('video/');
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
