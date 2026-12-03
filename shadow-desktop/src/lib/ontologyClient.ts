/**
 * 本体（ontology）客户端 —— 「在界面上新建本体」那一格。
 *
 * ## 它是什么
 *
 * 海马体那一面存的是**模板包**（`TemplatePackage`）：本体骨架 ＋ 每张表的
 * 映射 ＋ 口径。**场景差异全在包里** ⇒ ⇒ 服务端不认识任何场景 ⇒ ⇒ 这一层
 * 只搬 JSON，不解释场景。
 *
 * ## 走哪条路
 *
 * ⚠️ 客户端**不直连海马体**：海马体在零信任网络里（手机上甚至不在本机）⇒ ⇒
 * 这一面经**端脑**透传：`{端脑}/hippocampus/api/ontology/...`
 * （判据源 `telencephalon/src/api/door.rs` ⇒ `/hippocampus/*` 全路径透传；
 * 门型 `/hippocampus/*` ＝ `auto` ⇒ 读认影子锁 ∪ admin token、写只认 admin token）
 * ⇒ ⇒ 与 `lib/hippocampusClient.ts` 用**同一套**门闩（`readDoorHeaders`）
 * ⇒ ⇒ **读面与写面都过**（只带一把 ⇒ 读过了、写不过 ⇒ 失败长得像成功）。
 *
 * ⚠️ 为什么另开一个客户端（而不是往 `hippocampusClient` 里加方法）—— 同一族理由：
 * 那一本是**记忆面**（`/api/memory` ＋ `/api/search`），这一本是**本体面**
 * （`/api/ontology/*`）⇒ ⇒ 面不同、判据不同 ⇒ ⇒ 各管各的
 * （与 `lib/documentsClient.ts` 的理由一样）。
 */
import { useTelencephalonStore } from '../stores/telencephalonStore';
import { readDoorHeaders } from './readDoorHeaders';
import { DEFAULT_TELEENCEPHALON_URL } from './endpointDefaults';

// ── 契约（对齐 hippocampus-core/src/ontology/{template,ingest}.rs 的 serde 形状，
//    全部 camelCase；LiteralType 是 snake_case）───────────────────────────────

/** 属性值的数据类型 —— `types.rs` 的 `LiteralType`（snake_case）。 */
export type LiteralType = 'string' | 'number' | 'bool' | 'date';

/** 骨架里的一个类。 */
export interface ClassTemplate {
  id: string;
  label?: string;
  description?: string;
  parent?: string;
}

/** 骨架里的一个关系类型（实体 → 实体）。 */
export interface RelationTypeTemplate {
  id: string;
  label?: string;
  domain?: string;
  range?: string;
  inverseOf?: string;
  description?: string;
}

/** 骨架里的一个属性类型（实体 → 字面量，单值）。 */
export interface AttributeTypeTemplate {
  id: string;
  label?: string;
  datatype?: LiteralType;
  description?: string;
}

/** 骨架声明 —— 用户自己写的本体形状。 */
export interface SchemaTemplate {
  classes: ClassTemplate[];
  relationTypes: RelationTypeTemplate[];
  attributeTypes: AttributeTypeTemplate[];
}

/** 列 → 属性。 */
export interface AttributeMapping {
  column: string;
  name: string;
  datatype?: LiteralType;
}

/** 列 → 关系。 */
export interface RelationMapping {
  column: string;
  name: string;
  targetClass: string;
}

/** 一张表的摄取模板（场景差异就在这里）。 */
export interface ImportTemplate {
  class: string;
  keyColumn: string;
  attributes: AttributeMapping[];
  relations: RelationMapping[];
  sourceName?: string;
}

/** 一张表的映射。 */
export interface TableTemplate {
  table: string;
  template: ImportTemplate;
}

/** **模板包** —— 海马体存的那一份。 */
export interface TemplatePackage {
  id: string;
  version: number;
  ontology?: SchemaTemplate;
  tables: TableTemplate[];
  glossary: Record<string, string>;
}

/** 模板摘要（列表用）。 */
export interface TemplateSummary {
  id: string;
  version: number;
  tables: number;
  classes: number;
  glossary: number;
}

/** 存模板的账。 */
export interface TemplateSaveOutcome {
  entity: string;
  created: boolean;
}

/** 一张表的试运行账。 */
export interface DryRunTable {
  table: string;
  entities: number;
  triples: number;
  attributes: number;
  relations: number;
  skippedRows: number;
  skippedEmpty: number;
  wouldAdd: number;
  wouldSkipDuplicates: number;
  wouldSkipOutranked: number;
}

/** 试运行报告（**不落库**）。 */
export interface DryRunReport {
  templateId: string;
  version: number;
  tables: DryRunTable[];
  totalWouldAdd: number;
  totalWouldSkipDuplicates: number;
  totalWouldSkipOutranked: number;
  unresolvedRelations: string[];
}

/** 摄取进存储之后的账（逐表）。 */
export interface IngestOutcome {
  report: {
    entities: number;
    triples: number;
    classAssertions: number;
    attributes: number;
    relations: number;
    skippedRows: number;
    skippedEmpty: number;
  };
  added: number;
  duplicatesSkipped: number;
  outrankedSkipped: number;
}

/** 按模板包摄取（多张表，按给的顺序）的账。 */
export interface PackageIngestOutcome {
  templateId: string;
  version: number;
  schemaEntries: number;
  tables: IngestOutcome[];
}

/**
 * 端脑「数据任务」那条路由的回包 —— 叶区 skill 的回执（结构化）。
 *
 * ⚠️ 只推断时**只有 `package` 有值**（其余字段是空的）⇒ ⇒ 客户端靠它回填。
 */
export interface DataTaskOutcome {
  result: {
    templateId?: string;
    version?: number;
    wrote?: boolean;
    package?: TemplatePackage;
    /** 直接摄取那一路的逐表账。 */
    direct?: DirectIngestTable[];
  };
}

// ─────────────────────────────────────────────────────────────
//  **直接摄取**那一路
// ─────────────────────────────────────────────────────────────

/** 直接摄取那一路的逐表账。 */
export interface DirectIngestTable {
  report: {
    entities: number;
    triples: number;
    classAssertions: number;
    attributes: number;
    relations: number;
    skippedRows: number;
    skippedEmpty: number;
  };
  added: number;
  duplicatesSkipped: number;
  outrankedSkipped: number;
}

/**
 * **直接摄取**的回执 —— 写了多少 ＋ **agent 推断出来的**映射。
 */
export interface DirectIngestOutcome {
  /** 逐表的账。 */
  tables: DirectIngestTable[];
  /** **agent 推断出来的**映射（界面上照抄给人看 ⇒ ⇒ 看得见它推了什么）。 */
  package?: TemplatePackage;
}

/** 试运行／摄取时带的一张表（表头 ＋ 行）。 */
export interface TableData {
  name: string;
  headers: string[];
  rows: string[][];
}

export class OntologyClient {
  private tenantId: string | null = null;

  /** 换租户（缺省用身份里那一个）。 */
  setTenantId(tenantId: string | null): void {
    this.tenantId = tenantId;
  }

  /**
   * 当前租户（**只读**）—— 界面要画「我的模型」时要知道用户实体是哪一个
   * （主体＝`user:{租户}`）。
   *
   * ⚠️ 为什么公开：主体 id 是**按租户派生**的（不是用户的真名 ⇒ ⇒ 改名不
   * 换实体）⇒ ⇒ 界面要拿租户才能算出「哪一个实体是我」⇒ ⇒ ⇒ 之前
   * `tenantId` 是私有的 ⇒ ⇒ 界面**算不出来** ⇒ ⇒ 「我的模型」那一栏画不了。
   */
  currentTenant(): string {
    return (this.tenantId ?? '').trim();
  }

  /** 端脑地址 —— 优先用运行时配置的，兜底用默认的端脑端口。 */
  private getBaseUrl(): string {
    return (
      useTelencephalonStore.getState().connection.baseUrl ||
      DEFAULT_TELEENCEPHALON_URL
    );
  }

  /**
   * 租户 —— **不编**。
   *
   * ⚠️ 海马体把事实按租户分区 ⇒ ⇒ 写错租户 ⇒ ⇒ 事实落到别人的桶里
   * ⇒ ⇒ 拿不到租户就**当场报错**，不悄悄用 `default`。
   */
  private tenant(override?: string | null): string {
    const tenant = (override ?? this.tenantId ?? '').trim();
    if (!tenant) {
      throw new Error(
        '本体面要一个租户（tenant）—— 先登录或选一个身份，再新建本体。'
      );
    }
    return tenant;
  }

  /**
   * 一次请求 —— **两条路共用**（本体面走 `/hippocampus` 透传；端脑自己的面
   * 不带那个前缀 ⇒ ⇒ 别拿 `/hippocampus` 去打 `/api/telencephalon/*` ⇒ ⇒ 404）。
   */
  private async send<T>(
    url: string,
    init: { method?: string; body?: unknown } = {}
  ): Promise<T> {
    const response = await fetch(url, {
      method: init.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(await readDoorHeaders(
          useTelencephalonStore.getState().connection.apiKey
        )),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

    if (!response.ok) {
      let body = '';
      try {
        const text = await response.text();
        body = text ? `: ${text.slice(0, 300)}` : '';
      } catch {
        // body 读不出来不是致命错误
      }
      throw new Error(`HTTP ${response.status}: ${response.statusText}${body}`);
    }

    // ⚠️ **失败长得像成功**那一族：海马体在存储出错时回的是 **HTTP 200 ＋ 纯文本**
    // ⇒ ⇒ 直接 `response.json()` 抛的是一句 JS 语法错 ⇒ ⇒ 真正的理由被换掉。
    // ⇒ ⇒ 先读文本 ⇒ 是 JSON 就解析 ⇒ 不是 ⇒ **把服务端那句话原样说出来**。
    const text = await response.text();
    try {
      return JSON.parse(text) as T;
    } catch (parseError) {
      const detail = text.trim() ? text.slice(0, 300) : String(parseError);
      // ⚠️ **原错挂 cause**（eslint 10 的 `preserve-caught-error`）：文本说给
      //   用户听，原**对象**留着（栈与原字段）——排查时还能拿到。
      throw new Error(`服务端回的不是 JSON（HTTP ${response.status}）：${detail}`, {
        cause: parseError,
      });
    }
  }

  /** 本体面（海马体透传）—— **带 `/hippocampus` 前缀**。 */
  private async request<T>(
    endpoint: string,
    init: { method?: string; body?: unknown } = {}
  ): Promise<T> {
    return this.send<T>(`${this.getBaseUrl()}/hippocampus${endpoint}`, init);
  }

  /** 端脑自己的面 —— **不带** `/hippocampus` 前缀。 */
  private async requestTelencephalon<T>(
    endpoint: string,
    init: { method?: string; body?: unknown } = {}
  ): Promise<T> {
    return this.send<T>(`${this.getBaseUrl()}${endpoint}`, init);
  }

  /**
   * **直接摄取一份表格** —— **不建模板包**，映射**仍由 agent 推断**（不按列名猜）。
   *
   * ⚠️ 「模板包不是必要的，没有模板包也应该支持用户任意格式的表格」⇒ ⇒
   * 这一格**不要求**用户先有模板包：服务端按默认规则（**类＝表名、键＝第一列、
   * 键列／属性／关系**）推断映射 ⇒ ⇒ **直接**把事实写进海马体 ⇒ ⇒ 回执带
   * **写了多少** ＋ 推断出来的映射（界面照抄给人看）。
   *
   * ⚠️ 这一发**真写事实** ⇒ ⇒ 界面上必须是**两段式确认**。
   */
  async ingestSpreadsheetDirect(
    file: { name: string; mediaType: string; base64: string },
    tenantId?: string | null
  ): Promise<DirectIngestOutcome> {
    const tenant = this.tenant(tenantId);
    const outcome = await this.requestTelencephalon<DataTaskOutcome>(
      '/api/telencephalon/data/task',
      {
        method: 'POST',
        body: {
          userId: tenant,
          fileName: file.name,
          mediaType: file.mediaType,
          dataBase64: file.base64,
          tenant,
          defaultMap: true,
        },
      }
    );
    const tables = outcome?.result?.direct;
    if (!tables) {
      throw new Error('服务端没有回直接摄取的账（这一路的回执里 direct 是空的）。');
    }
    return { tables, package: outcome.result.package };
  }
  /**
   * **从一份表格推断本体** —— 拿回**可回填的模板包**（**不落库**）。
   *
   * ⇒ 走端脑的**专用入口** `{端脑}/api/telencephalon/data/task` ⇒ ⇒ 端脑把
   * 附件**原样**交给顶叶的 `ingest_spreadsheet` ⇒ ⇒ 顶叶解包、采样、**调
   * 前额叶推断** ⇒ ⇒ 回一份模板包（骨架 ＋ 每张表的映射 ＋ 口径）。
   *
   * ⚠️ `inferOnly` ⇒ ⇒ **只推断**：不保存、不试运行、不摄取 ⇒ ⇒ 这一发
   * **不写任何事实** ⇒ ⇒ 回填表单、人工看过、再自己点「保存」。
   *
   * ⚠️ 那一格是**写门**（admin token）—— 那条路由**能**写事实（不传
   * `inferOnly` 就是真摄取）⇒ ⇒ 门型是 admin。
   */
  async inferTemplatePackage(
    file: { name: string; mediaType: string; base64: string },
    tenantId?: string | null
  ): Promise<TemplatePackage> {
    const tenant = this.tenant(tenantId);
    const outcome = await this.requestTelencephalon<DataTaskOutcome>(
      '/api/telencephalon/data/task',
      {
        method: 'POST',
        body: {
          userId: tenant,
          fileName: file.name,
          mediaType: file.mediaType,
          dataBase64: file.base64,
          tenant,
          inferOnly: true,
        },
      }
    );
    // ⚠️ 「回执里没有包」⇒ ⇒ **当场报错**（不悄悄给一份空模板 ⇒ ⇒ 表单被
    // 清空 ⇒ ⇒ 看着像「推断没结果」，其实是服务端没给包）。
    const pkg = outcome?.result?.package;
    if (!pkg) {
      throw new Error('服务端没有回推断出来的模板包（只推断的回执里 package 是空的）。');
    }
    return pkg;
  }
  /** 列出本租户的模板（每个 id 的最新版本）。 */
  async listTemplates(tenantId?: string | null): Promise<TemplateSummary[]> {
    const tenant = encodeURIComponent(this.tenant(tenantId));
    return this.request<TemplateSummary[]>(`/api/ontology/${tenant}/templates`);
  }

  // ============ 本体**事实**面（2026-11-23）============

  /**
   * ⚠️ **模板包那一族是「用户自己定义本体骨架」；这一族是「本体的事实」**
   * （三元组 ＋ schema ＋ 实体剖面）⇒ ⇒ 面不同、判据不同 ⇒ ⇒ 分开的方法名。
   *
   * ⚠️ **与移动端孪生**（`shadow-mobile/lib/services/ontology_client.dart`）：
   * 同一张透传路、同一批字段形状 ⇒ ⇒ 两端不该各写一份。
   *
   * ⚠️ 这一族此前**零调用方** ⇒ ⇒ 本体数据面**没有界面**（那两页是模板包
   * 编辑器）⇒ ⇒ 「本体网络里没有任何记忆」＝**没人读它**，不是「没有它」。
   */
  async getSchema(tenantId?: string | null): Promise<OntologySchemaView> {
    const tenant = encodeURIComponent(this.tenant(tenantId));
    return this.request<OntologySchemaView>(`/api/ontology/${tenant}/schema`);
  }

  /**
   * 本体的三元组（**现状**：被更高优先级的事实取代的那一条**不返回**）。
   *
   * `predicatePrefix` ＋ `offset`（2026-12-03）—— 本体浏览器那一面的两格：
   * 同一族谓词（`bookkeeping_` 这类）不用逐个精确点名；分页不用把全部
   * 拉回客户端自己切。⚠️ 「还有下一页」由调用方判：请求 `limit+1` 条、
   * 回来超过 `limit` 条 ⇒ 有下一页。
   */
  async listTriples(
    opts: {
      tenantId?: string | null;
      subject?: string;
      predicate?: string;
      predicatePrefix?: string;
      offset?: number;
      limit?: number;
    } = {}
  ): Promise<OntologyTriple[]> {
    const tenant = encodeURIComponent(this.tenant(opts.tenantId));
    const query = new URLSearchParams();
    query.set('limit', String(opts.limit ?? 200));
    if (opts.offset !== undefined && opts.offset > 0) {
      query.set('offset', String(opts.offset));
    }
    if (opts.subject) query.set('subject', opts.subject);
    if (opts.predicate) query.set('predicate', opts.predicate);
    if (opts.predicatePrefix) query.set('predicate_prefix', opts.predicatePrefix);
    return this.request<OntologyTriple[]>(
      `/api/ontology/${tenant}/triples?${query.toString()}`
    );
  }

  /**
   * **SQL 查询面**（`POST /api/ontology/{tenant}/query`，经端脑透传）——
   * 对**本租户**的三元组表跑任意 SQL（隔离是结构性的：只有这一张表）。
   *
   * 表的列（与海马体 `triples_to_batch` 逐字一致）：`subject` ／
   * `predicate` ／ `object_kind` ／ `object_value` ／ `object_datatype` ／
   * `source_kind` ／ `source_ref` ／ `confidence` ／ `tenant_id` ／
   * `created_at`。
   */
  async queryOntology(
    sql: string,
    opts: { tenantId?: string | null } = {}
  ): Promise<OntologyQueryResult> {
    const tenant = encodeURIComponent(this.tenant(opts.tenantId));
    return this.request<OntologyQueryResult>(
      `/api/ontology/${tenant}/query`,
      { method: 'POST', body: { sql } }
    );
  }

  /** 一个实体的剖面（类 ＋ 属性 ＋ 关系）。 */
  async getEntity(
    name: string,
    opts: { tenantId?: string | null } = {}
  ): Promise<OntologyEntityView> {
    const tenant = encodeURIComponent(this.tenant(opts.tenantId));
    return this.request<OntologyEntityView>(
      `/api/ontology/${tenant}/entity/${encodeURIComponent(name)}`
    );
  }

  /** 取一个模板（缺省＝最新版本；`version` 取指定版本）。 */
  async getTemplate(
    id: string,
    opts: { tenantId?: string | null; version?: number } = {}
  ): Promise<TemplatePackage> {
    const tenant = encodeURIComponent(this.tenant(opts.tenantId));
    const suffix =
      opts.version === undefined ? '' : `?version=${opts.version}`;
    return this.request<TemplatePackage>(
      `/api/ontology/${tenant}/templates/${encodeURIComponent(id)}${suffix}`
    );
  }

  /**
   * 存一个模板包 —— **这就是「新建本体」的那一格**。
   *
   * ⚠️ 同 id 同版本、内容**逐字相同** ⇒ ⇒ 幂等（`created: false`）；
   * 同 id 同版本、内容**不同** ⇒ ⇒ 服务端**报错**（不是静默覆盖）。
   */
  async saveTemplate(
    pkg: TemplatePackage,
    tenantId?: string | null
  ): Promise<TemplateSaveOutcome> {
    const tenant = encodeURIComponent(this.tenant(tenantId));
    return this.request<TemplateSaveOutcome>(
      `/api/ontology/${tenant}/templates`,
      { method: 'POST', body: { package: pkg } }
    );
  }

  /**
   * 试运行 —— **什么都不写**，只报「会」发生什么。
   *
   * ⚠️ 服务端是「**先 load_template 再跑**」⇒ ⇒ **没保存过的模板跑不了**
   * ⇒ ⇒ 界面上的顺序必须是「先保存，再试运行」。
   */
  async dryRunTemplate(
    id: string,
    tables: TableData[],
    opts: { tenantId?: string | null } = {}
  ): Promise<DryRunReport> {
    const tenant = encodeURIComponent(this.tenant(opts.tenantId));
    return this.request<DryRunReport>(
      `/api/ontology/${tenant}/templates/${encodeURIComponent(id)}/dry-run`,
      { method: 'POST', body: { tables } }
    );
  }

  /**
   * 按模板包摄取（多张表，按给的顺序）—— **这一发会真的写事实**。
   *
   * ⚠️ 与试运行的差别：**试运行什么都不写**；这一发**写**。
   * ⇒ ⇒ 界面上的按钮必须**两段式确认**（先点一次，再点「确认」）
   * ⇒ ⇒ 否则误触就写进去了。
   */
  async ingestTemplatePackage(
    id: string,
    tables: TableData[],
    opts: { tenantId?: string | null } = {}
  ): Promise<PackageIngestOutcome> {
    const tenant = encodeURIComponent(this.tenant(opts.tenantId));
    return this.request<PackageIngestOutcome>(
      `/api/ontology/${tenant}/templates/${encodeURIComponent(id)}/ingest`,
      { method: 'POST', body: { tables } }
    );
  }
}

export const ontologyClient = new OntologyClient();

// ============ 本体事实面（2026-11-23）============

/**
 * ⚠️ **与移动端孪生**（`shadow-mobile/lib/services/ontology_client.dart`）
 * —— 同一批字段形状 ⇒ ⇒ 两端不该各写一份。
 *
 * ⚠️ **"属性类型"这一格是承重的**：`teach` **不会**新增属性类型 ⇒ ⇒ 用户说
 * 出一个还不存在的属性时，"属性不存在就新增"那一步要么走 `ingest`（模板）
 * 要么走 `teach_attribute_type`（目前**零调用方**）⇒ ⇒ 界面要能看见**哪些
 * 是内置的、哪些是用户新增的**。
 */
export interface OntologySchemaView {
  tenant_id: string;
  classes: Record<string, OntologySchemaEntry>;
  relations: Record<string, OntologySchemaEntry>;
  attributes: Record<string, OntologySchemaEntry>;
}

/** schema 里的一个条目（类／关系类型／属性类型共用同一形状）。 */
export interface OntologySchemaEntry {
  id: string;
  label: string;
  description: string;
  parent: string;
  /**
   * 出处的 kind（`builtin` / `taught` / `imported`）。
   *
   * ⚠️ **线上拼法是 `builtin`**（存储面、线面上、客户端**同一个词**）
   * ⇒ ⇒ 拼成别的 ⇒ ⇒ 「内置」那一栏**永远不亮**。
   */
  source?: { kind?: string; taught_by?: string; ontology?: string };
}

/**
 * 本体三元组 —— **一条事实**。
 *
 * ⚠️ 对象端与出处端都是 **tagged enum**（服务端 `serde(tag = "kind")`）⇒ ⇒
 * 客户端**必须按 kind 分派**，不能假设字段都在。
 */
export interface OntologyTriple {
  id: string;
  tenant_id: string;
  subject: string;
  predicate: string;
  object:
    | { kind: 'entity'; id: string }
    | { kind: 'literal'; value: string; datatype: string };
  source:
    | { kind: 'extracted'; memory_uri: string }
    | { kind: 'taught'; taught_by: string; note?: string }
    | { kind: 'imported'; ontology: string; iri?: string };
  confidence: number;
  created_at: string;
  superseded_by?: string;
}

/** 一个实体的剖面（类 ＋ 属性 ＋ 关系）。 */
export interface OntologyEntityView {
  entity: string;
  classes: string[];
  attributes: OntologyTriple[];
  relations: OntologyTriple[];
}

/**
 * SQL 查询面的回包 —— 列名 ＋ 行（每行是**数组**，按列序对齐）＋ 行数。
 *
 * ⚠️ 与移动端孪生（`ontology_client.dart` 的 `OntologyQueryResult`）。
 * ⚠️ 行是数组不是对象 ⇒ ⇒ 渲染时必须按 `columns` 的下标取格，
 * 不能假设列序。
 */
export interface OntologyQueryResult {
  columns: string[];
  rows: (string | null)[][];
  rowCount: number;
}
