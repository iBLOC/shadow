#!/usr/bin/env node
/**
 * 本体网络闸 —— 「**图能进化成本体**」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-11-17 那一刀给海马体加了一层**本体网络**：
 *
 *   · **模式**：类／关系类型／属性类型（不再是「一条没有名字的共现边」）；
 *   · **出处**：每条事实都写着它是**自动总结**的、**用户传授**的，还是
 *     **外部本体导入**的（三个优先级）；
 *   · **总结**：记忆正文 ⇒ 带类型的关系与属性；
 *   · **传授**：用户亲口教的那条 ⇒ 压住自动总结的那条；
 *   · **外部加载**：JSON ／ Turtle 子集 ⇒ 搬进同一张网；
 *   · **查询**：三元组当表 ⇒ DataFusion SQL（关系 JOIN 属性）。
 *
 * ⚠️ 为什么要有闸：这一层是**「多出来的一面」** ⇒ ⇒ 删掉它编译照样过
 * ⇒ ⇒ 唯一的证据是**形状**。
 *
 * ## 十七条
 *
 *   O1 出处列：三档出处 ＋ 优先级（extracted 1 ＜ imported 2 ＜ taught 3）
 *   O2 存储面：本体面住在 **core**（trait ＋ 图背书实现），不另开数据集
 *   O3 总结面：关系/属性抽取器（规则 ＋ LLM ＋ 回退）三件套
 *   O4 传授面：**用户传授**压得住自动总结（属性冲突才取代）
 *   O5 外部加载：JSON ＋ Turtle 两个入口 ＋ 落库那一步
 *   O6 查询面：DataFusion SQL，三元组是一张**表**
 *   O7 服务端：七条路由 ＋ **人格在路径里**（TENANT_PATH_COLLECTIONS）
 *   O8 **负控**：旧的共现通道（CO_OCCURS_WITH）**还在**
 *      ⇒ ⇒ 本体是**加**的一层，不是把旧图通道换掉
 *   O9 摄取面：一张「行 × 列」的表 ⇒ 实体与关系（**模板驱动**）
 *      ⇒ ⇒ **通用性是可判的**：摄取器里**不许**出现具体场景词
 *      ⇒ ⇒ 换场景只换**模板**（数据），不换代码
 *   O10 模板面：**用户自己写**的那一半（骨架 ＋ 多表 ＋ 入库 ＋ 试运行）
 *   O11 表格导入面：**agent 从表头 ＋ 前几行建本体**，再写全量数据
 *      （顶叶解析 ＋ 采样 ＋ 回调前额叶推断 ＋ 先试运行后写入）
 *      ⇒ ⇒ 场景差异仍在**数据**里（推断出来的那份模板包）
 *   O12 线上接线面：端脑的 **JSON-RPC 信封** ⇄ 叶区的 **A2A 入口**
 *      （两种报文形状 ＋ 身份注入 ＋ 附件字节上线 ＋ 数据类 ⇒ 顶叶）
 *   O13 客户端界面面：**两端各有一屏「新建本体」** ＋ 端点契约 ＋ 门闩
 *      （结构化表单 ＋ 保存入库 ＋ 试运行 ＋ 列表）
 *      ⚠️ **文案面故意不判** ⇒ ⇒ 词表里的「客户」是「**客户端**」的子串
 *      ⇒ ⇒ 连文案一起判 ⇒ ⇒ 会把我们自己判红 ⇒ ⇒ 尺子自己骗自己
 *   O14 **无模板包摄取面**（默认映射那一路）：映射随请求走 ⇒ ⇒ **不存模板包**
 *      ⇒ ⇒ 任意格式的表格都能进本体
 *      ⚠️ 这一条钉**顺序**（只看「有没有」会漏掉「做没做对」）：
 *      ❶ **跳过前额叶推断**（那是用户点名要的路 ⇒ ⇒ **不是**推断失败后的回落）；
 *      ❷ **不存模板包**（存包那一步排在内联摄取**之后**）；
 *      ❸ 两端各有一个入口 ＋ **两段式确认**（它**真写事实**）
 *
 * ## 用法
 *
 *   node scripts/check-ontology-network.mjs              # 判
 *   node scripts/check-ontology-network.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 19;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/**
 * 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 「场景词」那条负控只判**代码**。
 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/**
 * 具体场景词（HR ＋ CRM 那一族的词）⇒ ⇒ **摄取器与模板面里不许出现它们**。
 *
 * ⚠️ 这是一张**负控词表**（不是业务词表）⇒ ⇒ 它的作用是让「通用」这件事
 * **可判**：换场景只能换**模板**（数据），不能把场景写进代码。
 *
 * ⚠️⚠️ **词表必须随场景扩** ⇒ ⇒ 不然这道闸会把「HR 通用」当成「通用」
 *    （那是尺子自己骗自己）⇒ ⇒ 每加一族场景 ⇒ ⇒ 这里要加它的词。
 */
export const SCENARIO_WORDS = [
  '员工', '部门', '花名册', '工号', '职级', '入职', '姓名', '直属上级',
  '客户', '联系人', '线索', '阶段', '渠道', '合同', '订单',
];

/** 所有判据都要出现的词元（一条判据 = 一组必须都在的词元）。 */
function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const types = sources.types || '';
  const store = sources.store || '';
  const extraction = sources.extraction || '';
  const teaching = sources.teaching || '';
  const loader = sources.loader || '';
  const linker = sources.linker || '';
  const ingest = sources.ingest || '';
  const template = sources.template || '';
  const storage = sources.storage || '';
  const serverHandlers = sources.serverHandlers || '';
  const serverLib = sources.serverLib || '';
  const serverAuth = sources.serverAuth || '';
  const parietalIngestFiles = [
    sources.parietalIngestMod,
    sources.parietalIngestParse,
    sources.parietalIngestSample,
    sources.parietalIngestInfer,
    sources.parietalIngestSkill,
  ].map((src) => src || '');
  const parietalIngest = parietalIngestFiles.join(NL);
  const parietalClient = sources.parietalClient || '';
  const parietalIngestInfer = sources.parietalIngestInfer || '';
  const prefrontalInfer = sources.prefrontalInfer || '';
  const prefrontalRoutes = sources.prefrontalRoutes || '';
  const prefrontalMain = sources.prefrontalMain || '';
  const prefrontalAgents = sources.prefrontalAgents || '';
  const telencephalonLobes = sources.telencephalonLobes || '';
  const telencephalonDataTask = sources.telencephalonDataTask || '';
  const telencephalonA2AClient = sources.telencephalonA2AClient || '';
  const telencephalonBoot = sources.telencephalonBoot || '';
  const telencephalonApiMod = sources.telencephalonApiMod || '';
  const synapseLeafEntry = sources.synapseLeafEntry || '';
  const parietalIngestSkill = sources.parietalIngestSkill || '';
  const mobileEncoder = sources.mobileEncoder || '';
  const desktopOntologyClient = sources.desktopOntologyClient || '';
  const desktopOntologyPage = sources.desktopOntologyPage || '';
  const desktopAppRoutes = sources.desktopAppRoutes || '';
  const mobileOntologyClient = sources.mobileOntologyClient || '';
  const mobileOntologyScreen = sources.mobileOntologyScreen || '';
  const mobileAppRouter = sources.mobileAppRouter || '';

  // O1 —— 出处列与优先级
  {
    const missing = requireAll(types, [
      'pub enum TripleSource',
      'Extracted { memory_uri: String }',
      'Taught {',
      'Imported {',
      'Self::Extracted { .. } => 1',
      'Self::Imported { .. } => 2',
      'Self::Taught { .. } => 3',
    ]);
    if (missing.length > 0) {
      add('O1', 'hippocampus-core/src/ontology/types.rs',
        '出处列或优先级不在了（缺：' + missing.join('、') + '）⇒ ⇒ 「这条事实是谁说的」这一层没了');
    }
  }

  // O2 —— 存储面（trait 在 core，实装也住在 core：本体是那层图的有类型视图）
  {
    const missing = requireAll(store, [
      'pub trait OntologyStore',
      'pub struct GraphOntologyStore',
      'async fn add_triples',
      'async fn list_triples',
      'async fn entity_profile',
    ]);
    if (missing.length > 0) {
      add('O2', 'hippocampus-core/src/ontology/store.rs',
        '本体存储面不在了（缺：' + missing.join('、') + '）⇒ ⇒ 三元组没有落库的地方');
    }
  }

  // O3 —— 总结面（规则 ＋ LLM ＋ 回退）
  {
    const missing = requireAll(extraction, [
      'pub trait RelationExtractor',
      'pub struct HeuristicRelationExtractor',
      'pub struct LlmRelationExtractor',
      'pub struct FallbackRelationExtractor',
    ]);
    if (missing.length > 0) {
      add('O3', 'hippocampus-core/src/ontology/extraction.rs',
        '关系/属性抽取器不在了（缺：' + missing.join('、') + '）⇒ ⇒ 记忆只能变成没有类型的共现边');
    }
  }

  // O4 —— 传授面（用户传授压得住自动总结）
  {
    const missing = requireAll(teaching, [
      'pub async fn teach(',
      'TripleSource::Taught',
      'is_attribute()',
      'superseded_by',
    ]);
    if (missing.length > 0) {
      add('O4', 'hippocampus-core/src/ontology/teaching.rs',
        '用户传授这一面不在了（缺：' + missing.join('、') + '）⇒ ⇒ 用户的话压不住机器的猜测');
    }
  }

  // O5 —— 外部加载
  {
    const missing = requireAll(loader, [
      'pub fn parse_json_ontology',
      'pub fn parse_turtle_ontology',
      'pub async fn apply_loaded',
      'SchemaSource::Imported',
    ]);
    if (missing.length > 0) {
      add('O5', 'hippocampus-core/src/ontology/loader.rs',
        '外部本体的加载入口不在了（缺：' + missing.join('、') + '）⇒ ⇒ 外面已有的本体搬不进来');
    }
  }

  // O6 —— 查询面（DataFusion SQL，三元组当表）
  {
    const missing = requireAll(storage, [
      'pub const TRIPLES_TABLE: &str = "ontology_triples"',
      'pub async fn ontology_query_json',
      'LanceSqlEngine',
      'datafusion',
    ]);
    if (missing.length > 0) {
      add('O6', 'hippocampus-storage/src/ontology.rs',
        '本体的 SQL 查询面不在了（缺：' + missing.join('、') + '）⇒ ⇒ 三元组只能一条条读，不能当数据分析');
    }
  }

  // O7 —— 服务端：老七条路由 ＋ 人格在路径里（摄取那条归 O9）
  {
    const missing = requireAll(serverHandlers, [
      'pub async fn get_schema',
      'pub async fn teach_fact',
      'pub async fn import_ontology',
      'pub async fn summarize',
      'pub async fn get_entity',
      'pub async fn query_ontology',
      'pub async fn list_triples',
    ]);
    const missingRoutes = requireAll(serverLib, [
      '/api/ontology/{tenant}/schema',
      '/api/ontology/{tenant}/teach',
      '/api/ontology/{tenant}/import',
      '/api/ontology/{tenant}/summarize',
      '/api/ontology/{tenant}/query',
      '/api/ontology/{tenant}/entity/{name}',
      '/api/ontology/{tenant}/triples',
    ]);
    const missingAuth = requireAll(serverAuth, ['"ontology",']);
    if (missing.length > 0 || missingRoutes.length > 0 || missingAuth.length > 0) {
      add('O7', 'hippocampus-server/src/handlers_ontology.rs',
        '本体那一面不是七条路由齐的（处理器缺：' + missing.join('、') +
        '；路由缺：' + missingRoutes.join('、') +
        '；人格路径集合缺：' + missingAuth.join('、') + '）');
    }
  }

  // O8 —— **负控**：旧的共现通道还在
  //    ⚠️ 本体是**加**上去的一层 ⇒ ⇒ 不许把旧图通道悄悄换掉。
  {
    const missing = requireAll(linker, ['CO_OCCURS_WITH', 'pub struct EpisodeLinker']);
    if (missing.length > 0) {
      add('O8', 'hippocampus-core/src/extraction/linker.rs',
        '旧的共现通道不见了（缺：' + missing.join('、') +
        '）⇒ ⇒ 本体变成了「替换」而不是「加一层」⇒ ⇒ 记忆进图那条路被悄悄拆了');
    }
  }

  // O9 —— 摄取面：一张表 ⇒ 实体与关系（**模板驱动** ⇒ 场景差异是数据）
  {
    const missing = requireAll(ingest, [
      'pub struct ImportTemplate',
      'pub struct Table',
      'pub struct IngestReport',
      'pub fn ingest_table(',
      'pub async fn ingest_into(',
    ]);
    const missingHandler = requireAll(serverHandlers, ['pub async fn ingest_table']);
    const missingRoutes = requireAll(serverLib, ['/api/ontology/{tenant}/ingest']);
    // ⚠️ **通用性是可判的**：摄取器**不许**出现具体场景词
    //    ⇒ ⇒ 场景差异只能落在**模板**（数据）里。
    // ⚠️ 只判**实现段**：注释不算（文档里可以说明口径），
    //    `#[cfg(test)]` 之后是测试（测试里当然可以出现场景词）。
    const implementation = stripComments(ingest.split('#[cfg(test)]')[0]);
    const leaked = SCENARIO_WORDS.filter((word) => hits(implementation, word) > 0);
    if (missing.length > 0 || missingHandler.length > 0 || missingRoutes.length > 0 || leaked.length > 0) {
      add('O9', 'hippocampus-core/src/ontology/ingest.rs',
        '表格摄取面不在了，或场景词漏进了摄取器（摄取器缺：' + missing.join('、') +
        '；处理器缺：' + missingHandler.join('、') +
        '；路由缺：' + missingRoutes.join('、') +
        '；场景词：' + leaked.join('、') +
        '）⇒ ⇒ 「换场景只换模板」这条口径破了');
    }
  }

  // O10 —— 模板面：**用户自己写**的那一半（骨架 ＋ 多表 ＋ 入库 ＋ 试运行）
  {
    const missing = requireAll(template, [
      'pub struct TemplatePackage',
      'pub struct SchemaTemplate',
      'pub struct TableTemplate',
      'pub async fn save_template',
      'pub async fn load_template',
      'pub async fn list_templates',
      'pub async fn dry_run_package',
      'pub async fn ingest_package_into',
    ]);
    // ⚠️ 试运行与正式摄取**共用同一处判读** ⇒ ⇒ 两者的数字必须一致
    //    （否则「试运行说写 N 条、真跑写了 M 条」＝ 尺子在骗人）。
    const missingPlan = requireAll(ingest, ['pub fn plan_writes']);
    const missingCall = requireAll(template, ['plan_writes']);
    const missingHandler = requireAll(serverHandlers, [
      'pub async fn save_template',
      'pub async fn list_templates',
      'pub async fn get_template',
      'pub async fn dry_run_template',
      'pub async fn ingest_template_package',
    ]);
    const missingRoutes = requireAll(serverLib, [
      '/api/ontology/{tenant}/templates',
      '/api/ontology/{tenant}/templates/{id}',
      '/api/ontology/{tenant}/templates/{id}/dry-run',
      '/api/ontology/{tenant}/templates/{id}/ingest',
    ]);
    // ⚠️ **通用性是可判的**：模板面（core ＋ 服务端）里**不许**出现具体场景词
    //    ⇒ ⇒ 场景差异只能落在模板**数据**里（用户自己写的 JSON）。
    const implementation = [
      stripComments(template.split('#[cfg(test)]')[0]),
      stripComments(serverHandlers.split('#[cfg(test)]')[0]),
    ].join(NL);
    const leaked = SCENARIO_WORDS.filter((word) => hits(implementation, word) > 0);
    if (
      missing.length > 0 ||
      missingPlan.length > 0 ||
      missingCall.length > 0 ||
      missingHandler.length > 0 ||
      missingRoutes.length > 0 ||
      leaked.length > 0
    ) {
      add('O10', 'hippocampus-core/src/ontology/template.rs',
        '模板面不在了，或场景词漏进了模板面（模板缺：' + missing.join('、') +
        '；共用判读缺：' + missingPlan.join('、') +
        '；判读调用缺：' + missingCall.join('、') +
        '；处理器缺：' + missingHandler.join('、') +
        '；路由缺：' + missingRoutes.join('、') +
        '；场景词：' + leaked.join('、') +
        '）⇒ ⇒ 「用户自己定义本体、场景只换 JSON」这条口径破了');
    }
  }

  // O11 —— 表格导入面：**agent 建本体**的那一刀（顶叶 ＋ 前额叶 ＋ 端脑 ＋ 客户端）
  //
  // ⚠️ 这一条钉的是**形状**，不是「跑通了」⇒ ⇒ 形状钉住 ⇒ ⇒ 「采样建本体
  //    ＋ 再写数据」这条口径就不会悄悄退化成「按固定模板写」。
  {
    const missingIngest = requireAll(parietalIngest, [
      'pub fn parse_tables',
      'pub fn parse_table',
      'pub fn sample_table',
      'pub fn sample_tables',
      'pub struct OntologyInferClient',
      'pub struct IngestSpreadsheetSkill',
      '"ingest_spreadsheet"',
    ]);
    const missingClient = requireAll(parietalClient, [
      'pub async fn save_template',
      'pub async fn dry_run_template',
      'pub async fn ingest_template_package',
    ]);
    const missingInfer = requireAll(prefrontalInfer, [
      'pub async fn infer_ontology',
      'pub fn system_prompt',
      'pub fn parse_package',
    ]);
    const missingRoute = requireAll(prefrontalRoutes, ['/api/ontology/infer']);
    const missingTel = requireAll(telencephalonLobes, [
      'AttachmentKind::Spreadsheet',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ]);
    const missingMobile = requireAll(mobileEncoder, [
      'AttachmentKind.spreadsheet',
      "'xlsx':",
    ]);
    // ⚠️ **顺序**：试运行**在**写入之前 ⇒ ⇒ 数字先出来 ⇒ ⇒ 用户看得见
    //    「会写多少」才决定要不要真写。
    const dryAt = parietalIngest.indexOf('.dry_run_template(');
    const ingestAt = parietalIngest.indexOf('.ingest_template_package(');
    const ordered = dryAt >= 0 && ingestAt >= 0 && dryAt < ingestAt;
    // ⚠️ **采样与写入是两份数据** ⇒ ⇒ 建本体只用表头 ＋ 前几行。
    const sampled = parietalIngest.includes('sample_tables(');
    // ⚠️ **通用性依然可判**：这一刀的实现段里**不许**出现具体场景词
    //    ⇒ ⇒ 场景差异仍然只能落在**模板数据**（推断出来的那份 JSON）里。
    // ⚠️⚠️ **逐文件**切 `#[cfg(test)]` ⇒ ⇒ 每个文件只判它**自己的**
    //    实现段 ⇒ ⇒ 位置因文件而异也不会牵连别的文件。
    //    （真文件上的真变异逮到过：对拼接后的串切 ⇒ ⇒ 只切掉第一个文件
    //    的那一处 ⇒ ⇒ 后面的文件整段都还在 ⇒ ⇒ 尺子钝了。）
    const implementation = [
      ...parietalIngestFiles.map((src) => stripComments(src.split('#[cfg(test)]')[0])),
      stripComments(prefrontalInfer.split('#[cfg(test)]')[0]),
    ].join(NL);
    const leaked = SCENARIO_WORDS.filter((word) => hits(implementation, word) > 0);
    if (
      missingIngest.length > 0 ||
      missingClient.length > 0 ||
      missingInfer.length > 0 ||
      missingRoute.length > 0 ||
      missingTel.length > 0 ||
      missingMobile.length > 0 ||
      !ordered ||
      !sampled ||
      leaked.length > 0
    ) {
      add('O11', 'parietal/src/ingest/ ＋ prefrontal/src/server/ontology_infer.rs',
        '表格导入面不在了（导入面缺：' + missingIngest.join('、') +
        '；海马体接线缺：' + missingClient.join('、') +
        '；推断端点缺：' + missingInfer.join('、') +
        '；路由缺：' + missingRoute.join('、') +
        '；端脑表格档缺：' + missingTel.join('、') +
        '；客户端表格档缺：' + missingMobile.join('、') +
        '；试运行在写入之前：' + (ordered ? '是' : '否') +
        '；建本体只取表头 ＋ 前几行：' + (sampled ? '是' : '否') +
        '；场景词：' + leaked.join('、') +
        '）⇒ ⇒ 「agent 从表头 ＋ 前几行建本体、再写全量数据」这条口径破了');
    }
  }

  // O12 —— 线上接线面：**端脑的 JSON-RPC 信封 ⇄ 叶区的 A2A 入口**
  //
  // ⚠️ 这一条钉的是**接线**（谁发什么、谁收什么、附件字节在不在、数据类
  //    归谁）⇒ ⇒ 形状钉住 ⇒ ⇒ 「一份表格能真的走到顶叶」这条口径就不会
  //    悄悄退化成「注册成功、请求 404」。
  {
    const missingLeaf = requireAll(synapseLeafEntry, [
      'pub fn parse_send_request',
      'pub struct SendRequest',
      '"/api/a2a"',
      '"jsonrpc": "2.0"',
      '"result"',
      '"task"',
      '"status"',
      'user_id',
      '4002',
      '__telencephalon_meta_v1__',
    ]);
    const missingClient = requireAll(telencephalonA2AClient, [
      '"bytes": file.bytes',
      '"file": {',
      'decode_metadata_from_name',
    ]);
    const missingTel = requireAll(telencephalonLobes, [
      'DATA_TASK_SKILL',
      '"ingest_spreadsheet"',
      'dispatch_data_task',
      'AttachmentKind::Spreadsheet',
    ]);
    const missingSkill = requireAll(parietalIngestSkill, [
      'fn resolve_attachment',
      'fn attachment_from_parts',
      '"parts"',
    ]);
    // ⚠️ **负控**：接线面是**通用**的 ⇒ ⇒ 场景词不许进实现段。
    // ⚠️ **逐文件**切 `#[cfg(test)]` ⇒ ⇒ 端脑那个文件里的「客户」在
    //    **测试段** ⇒ ⇒ 不误伤。
    const wiring = [
      stripComments(synapseLeafEntry.split('#[cfg(test)]')[0]),
      stripComments(telencephalonA2AClient.split('#[cfg(test)]')[0]),
    ].join(NL);
    const leaked = SCENARIO_WORDS.filter((word) => hits(wiring, word) > 0);
    if (
      missingLeaf.length > 0 ||
      missingClient.length > 0 ||
      missingTel.length > 0 ||
      missingSkill.length > 0 ||
      leaked.length > 0
    ) {
      add('O12', 'synapse/src/lobe/a2a_server.rs ＋ telencephalon/src/a2a/client.rs',
        '线上接线面不在了（叶区入口缺：' + missingLeaf.join('、') +
        '；端脑客户端缺：' + missingClient.join('、') +
        '；端脑数据类路由缺：' + missingTel.join('、') +
        '；顶叶取附件缺：' + missingSkill.join('、') +
        '；场景词：' + leaked.join('、') +
        '）⇒ ⇒ 「一份表格能真的走到顶叶」这条口径破了');
    }
  }

  // O13 —— 客户端界面面：**两端各有一屏「新建本体」** ＋ 端点契约 ＋ 门闩
  //
  // ⚠️ 这一条钉的是**入口**（用户在界面上真能建出一个本体）⇒ ⇒ 形状钉住
  //    ⇒ ⇒ 「本体包存得进去」这件事不会悄悄退化成「只有接口、没有那一屏」。
  //
  // ⚠️⚠️ **负控只判实现段（剥掉注释）** —— 词表里的「**客户**」是「**客户端**」
  //    的**子串** ⇒ ⇒ 我们自己的注释里到处是「客户端」⇒ ⇒ 连文案一起判 ⇒ ⇒
  //    会把**我们自己**判红 ⇒ ⇒ 尺子自己骗自己 ⇒ ⇒ **文案面故意不判**
  //    （i18n 那两张表里的「客户／姓名／联系人」是**存量文案**，不是这一族）。
  {
    const missingDeskClient = requireAll(desktopOntologyClient, [
      'class OntologyClient',
      '/hippocampus',
      '/api/ontology/',
      'dry-run',
      'readDoorHeaders',
      '{ package: pkg }',
      'listTemplates',
      'saveTemplate',
      'dryRunTemplate',
    ]);
    const missingDeskPage = requireAll(desktopOntologyPage, [
      'export function OntologyPage',
      'ontologyClient.saveTemplate',
      'ontologyClient.dryRunTemplate',
      'parseCsv',
    ]);
    const missingDeskRoute = requireAll(desktopAppRoutes, [
      'path="ontology"',
      'OntologyPage',
    ]);
    const missingMobileClient = requireAll(mobileOntologyClient, [
      'class OntologyClient',
      '/hippocampus/api/ontology/',
      'dry-run',
      'X-Shadow-Key',
      'X-Admin-Token',
      "'package': pkg.toJson()",
      'listTemplates',
      'saveTemplate',
      'dryRunTemplate',
    ]);
    const missingMobileScreen = requireAll(mobileOntologyScreen, [
      'class OntologyScreen',
      'notifier.save()',
      'notifier.dryRun()',
      'notifier.refresh()',
    ]);
    const missingMobileRoute = requireAll(mobileAppRouter, [
      "ontology = '/ontology'",
      'const OntologyScreen()',
    ]);
    // ⚠️ **逐文件**剥注释 ⇒ ⇒ 谁也不会被牵连。
    const clientFace = [
      stripComments(desktopOntologyClient),
      stripComments(desktopOntologyPage),
      stripComments(mobileOntologyClient),
      stripComments(mobileOntologyScreen),
    ].join(NL);
    const leaked = SCENARIO_WORDS.filter((word) => hits(clientFace, word) > 0);
    if (
      missingDeskClient.length > 0 ||
      missingDeskPage.length > 0 ||
      missingDeskRoute.length > 0 ||
      missingMobileClient.length > 0 ||
      missingMobileScreen.length > 0 ||
      missingMobileRoute.length > 0 ||
      leaked.length > 0
    ) {
      add('O13',
        'shadow-desktop/src/lib/ontologyClient.ts ＋ shadow-desktop/src/pages/OntologyPage.tsx' +
        ' ＋ shadow-mobile/lib/services/ontology_client.dart ＋ shadow-mobile/lib/screens/ontology_screen.dart',
        '客户端界面面不在了（桌面客户端缺：' + missingDeskClient.join('、') +
        '；桌面那一屏缺：' + missingDeskPage.join('、') +
        '；桌面路由缺：' + missingDeskRoute.join('、') +
        '；移动客户端缺：' + missingMobileClient.join('、') +
        '；移动那一屏缺：' + missingMobileScreen.join('、') +
        '；移动路由缺：' + missingMobileRoute.join('、') +
        '；场景词：' + leaked.join('、') +
        '）⇒ ⇒ 「用户能在界面上建出一个本体」这条口径破了');
    }
  }

  // O14 —— **无模板包摄取面**（直接摄取那一路）
  //
  // ⚠️ 「模板包不是必要的，没有模板包也应该支持用户任意格式的表格」⇒ ⇒
  //    这一条钉的是**那条路真的在**（映射随请求走 ⇒ ⇒ **不存模板包**）。
  //
  // ⚠️⚠️ **口径在 2026-11-18 被推翻过一次** —— 上一版钉的是「**跳过**
  //    前额叶推断」（默认映射由程序按列名写死）⇒ ⇒ 那**等于**「没有模板
  //    包 ⇒ ⇒ 也不要 agent」⇒ ⇒ **把两件事绑成了一件**。
  //    ⇒ ⇒ 现在钉的是：**映射仍然由 agent 推断**，只是**不存模板包**。
  //
  // ⚠️ 它钉三件**顺序**上的事 —— 只看「有没有」会漏掉「做没做对」：
  //   ❶ **推断在摄取之前** —— 映射**必须**来自 agent ⇒ ⇒ 推断调用**必须**
  //      排在内联摄取**之前**（否则 ⇒ ⇒ 「不存包」就悄悄变成了「不推映射」
  //      ⇒ ⇒ 程序按列名猜出来的主键／类名会**写进本体** ⇒ ⇒ 长得像成功）；
  //   ❷ **不存模板包** —— 存包那一步**必须**排在内联摄取**之后**
  //      （否则 ⇒ ⇒ 又存了一份包 ⇒ ⇒ 「不用模板包」这句话是假的）；
  //   ❸ 两端各有一个入口 ＋ **两段式确认**（它**真写事实**）。
  //
  // ⚠️ **不许有程序硬编码的映射规则** —— 「按第一列当主键」那一族
  //    ⇒ ⇒ 那是**按列名猜** ⇒ ⇒ 与「推断失败不许回落」那条纪律同族。
  {
    const missingSkill = requireAll(parietalIngestSkill, [
      'fn pair_table_with_mapping<',
      'pub default_map: Option<bool>',
      'direct: Option<Vec<IngestTableOutcome>>',
    ]);
    // ⚠️⚠️ **程序硬编码的映射规则不许回来** —— 「按第一列当主键」那一族
    //    ⇒ ⇒ 是**按列名猜** ⇒ ⇒ 猜出来的东西会**写进本体** ⇒ ⇒ 长得像成功。
    const hardcoded = ['fn derive_default_template(', 'fn sanitize_id('].filter(
      (token) => parietalIngestSkill.indexOf(token) >= 0
    );
    const missingClient = requireAll(parietalClient, [
      'pub async fn ingest_table(',
      '/api/ontology/{tenant}/ingest',
    ]);
    const missingTel = requireAll(telencephalonDataTask, [
      'pub default_map: Option<bool>',
      '"defaultMap"',
    ]);
    const missingDeskClient = requireAll(desktopOntologyClient, [
      'ingestSpreadsheetDirect',
      'defaultMap: true',
    ]);
    const missingDeskPage = requireAll(desktopOntologyPage, [
      'ingestSpreadsheetDirect',
      'setDirectArmed(true)',
    ]);
    const missingMobileClient = requireAll(mobileOntologyClient, [
      'ingestSpreadsheetDirect',
      "'defaultMap': true",
    ]);
    const missingMobileScreen = requireAll(mobileOntologyScreen, [
      'armDirect()',
      'ingestDirect()',
    ]);
    // ⚠️ **顺序 ❶**：**推断排在内联摄取之前** ⇒ ⇒ 映射来自 agent。
    //    ⚠️ 判的是**位置关系**（`indexOf`）不是「有没有这个词」——
    //    「跳过某一步」这件事只能用顺序判 ⇒ ⇒ 用存在性判只会证明
    //    「那行代码被敲过」。
    const inferAt = parietalIngestSkill.indexOf('.infer(&InferRequest');
    const inlineAt = parietalIngestSkill.indexOf('.ingest_table(');
    const infersFirst = inferAt >= 0 && inlineAt > inferAt;
    // ⚠️ **顺序 ❷**：内联摄取**在存模板包之前** ⇒ ⇒ 那条路**不存模板包**。
    const saveAt = parietalIngestSkill.indexOf('.save_template(');
    const noPackage = inlineAt >= 0 && saveAt > inlineAt;
    // ⚠️ **顺序 ❸**：映射**从 agent 那份里取**（不是程序推的）。
    const pairAt = parietalIngestSkill.indexOf('pair_table_with_mapping(table, &package)');
    const mapsFromAgent = pairAt >= 0 && pairAt > inferAt && pairAt < inlineAt;
    // ⚠️ **负控**：这一面**不许**出现具体场景词 ⇒ ⇒ 规则是通用的。
    // ⚠️⚠️ **只判 `client.rs`** —— `skill.rs` 的场景词由 **O11** 那一条判
    //    ⇒ ⇒ 同一个词两条都判 ⇒ ⇒ 「恰好被它自己逮到」那道自检就废了
    //    ⇒ ⇒ **一份文件只归一条判据**（真撞出来的）。
    const implementation = stripComments(parietalClient.split('#[cfg(test)]')[0]);
    const leaked = SCENARIO_WORDS.filter((word) => hits(implementation, word) > 0);
    if (
      missingSkill.length > 0 ||
      missingClient.length > 0 ||
      missingTel.length > 0 ||
      missingDeskClient.length > 0 ||
      missingDeskPage.length > 0 ||
      missingMobileClient.length > 0 ||
      missingMobileScreen.length > 0 ||
      hardcoded.length > 0 ||
      !infersFirst ||
      !noPackage ||
      !mapsFromAgent ||
      leaked.length > 0
    ) {
      add('O14',
        'parietal/src/ingest/skill.rs ＋ parietal/src/client.rs ＋ telencephalon/src/api/data_task.rs' +
        ' ＋ shadow-desktop/src/{lib/ontologyClient.ts,pages/OntologyPage.tsx}' +
        ' ＋ shadow-mobile/lib/{services/ontology_client.dart,screens/ontology_screen.dart}',
        '无模板包摄取面不在了（导入面缺：' + missingSkill.join('、') +
        '；海马体内联接线缺：' + missingClient.join('、') +
        '；端脑透传缺：' + missingTel.join('、') +
        '；桌面客户端缺：' + missingDeskClient.join('、') +
        '；桌面那一屏缺：' + missingDeskPage.join('、') +
        '；移动客户端缺：' + missingMobileClient.join('、') +
        '；移动那一屏缺：' + missingMobileScreen.join('、') +
        '；程序硬编码的映射规则：' + (hardcoded.length > 0 ? '有（' + hardcoded.join('、') + '）' : '无') +
        '；推断排在摄取之前：' + (infersFirst ? '是' : '否') +
        '；不存模板包：' + (noPackage ? '是' : '否') +
        '；映射取自 agent 那份：' + (mapsFromAgent ? '是' : '否') +
        '；场景词：' + leaked.join('、') +
        '）⇒ ⇒ 「没有模板包也应该支持用户任意格式的表格」这条口径破了' +
        '（⇒ ⇒ **映射必须由 agent 推断**，不存包 ≠ 不推映射）');
    }
  }

  // ❶ **「表格式的提取由 agent 做」这条链，真的接得上吗** —— 两个接点：
  //
  //    ❶ **地址**：顶叶回调前额叶的**默认地址**必须与前额叶**默认监听的
  //       那个端口**一致 ⇒ ⇒ 以前顶叶默认打 **:8082** ⇒ ⇒ 而 8082 是
  //       **端脑 a2a_server** 的端口（开发机上撞车）⇒ ⇒ 那一跳**打到了
  //       另一个服务** ⇒ ⇒ 报错说的是「前额叶不可达」，真因是「**地址指
  //       错了**」⇒ ⇒ **失败长得像成功**。
  //
  //    ❷ **那张嘴**：前额叶的推断端点**不许**问 **provider 注册表** ——
  //       那张表**开机即空**（只有运行期手工 POST `/providers` 才填）⇒ ⇒
  //       问它 ⇒ ⇒ **永远** 503 ⇒ ⇒ 「前额叶不可用」是**常态**，不是事故
  //       ⇒ ⇒ 必须走 **agent 那张嘴**（agent 自带 LLM，base_url 回落
  //       **大脑那张面** ⇒ ⇒ 凭据仍只在**大脑**一处）。
  {
    const missingConst = requireAll(parietalIngestInfer, [
      'pub const DEFAULT_PREFRONTAL_URL',
    ]);
    // ⚠️ 顶叶那一份的**端口**（那一个常量）。
    const leafUrl = (parietalIngestInfer.match(/DEFAULT_PREFRONTAL_URL: &str = "([^"]+)"/) || [])[1] || '';
    const leafPort = (leafUrl.match(/:(\d+)/) || [])[1] || '';
    // ⚠️ 前额叶那一份的**端口**（它的默认监听地址）⇒ ⇒ 钉住那个**参数**
    //    （前额叶 main.rs 里还有别的 `default_value` ⇒ ⇒ 不钉住参数名
    //    ⇒ ⇒ 匹配到谁全看顺序 ⇒ ⇒ 尺子会钝）。
    const preAddr = (prefrontalMain.match(/default_value = "([^"]+)", env = "PREFRONTAL_LISTEN_ADDR"/) || [])[1] || '';
    const prePort = (preAddr.match(/:(\d+)/) || [])[1] || '';
    const samePort = leafPort !== '' && leafPort === prePort;
    // ⚠️⚠️ **负控**：推断端点**不许**问那张开机即空的注册表。
    const inferImpl = stripComments(prefrontalInfer.split('#[cfg(test)]')[0]);
    const asksRegistry = inferImpl.indexOf('provider_registry') >= 0;
    const usesAgent = inferImpl.indexOf('get_agent()') >= 0;
    if (missingConst.length > 0 || !samePort || asksRegistry || !usesAgent) {
      add('O15',
        'parietal/src/ingest/infer.rs ＋ prefrontal/src/main.rs ＋ prefrontal/src/server/ontology_infer.rs',
        '推断这一跳接不上了（顶叶的默认地址缺：' + missingConst.join('、') +
        '；顶叶默认端口：' + (leafPort || '（没读出来）') +
        '；前额叶默认端口：' + (prePort || '（没读出来）') +
        '；两个端口一致：' + (samePort ? '是' : '否') +
        '；推断端点问那张空注册表：' + (asksRegistry ? '是（⇒ ⇒ 永远 503）' : '否') +
        '；推断端点走 agent 那张嘴：' + (usesAgent ? '是' : '否') +
        '）⇒ ⇒ 「表格式的提取由 agent 做」这条链**接不上**' +
        '（⇒ ⇒ 地址必须指对，推断必须走 agent 那张嘴）');
    }
  }

  // O16 —— **知识库不许说假话**（文档面 ＋ 代码面必须逐字一致）
  //
  //    ⚠️⚠️ **为什么这一条是本刀真正的根因**：
  //    前额叶的 AGENTS.md 在 **2026-07-19** 那版写着「port 8082」
  //    ⇒ ⇒ 而代码在 **2026-10-25**（a8fa54d）早就搬到 **18083** 了
  //    ⇒ ⇒ **知识库没跟** ⇒ ⇒ 顶叶后来照着**知识库**写默认地址
  //    ⇒ ⇒ 照抄了一个**早就搬走的端口** ⇒ ⇒ 那一跳**打到了另一个服务**
  //    ⇒ ⇒ 报错说「前额叶不可达」，真因是「**抄了一份过期文档**」。
  //    ⇒ ⇒ 也就是说：**文档说假话**会**变成代码的病**。
  //    ⇒ ⇒ 所以判据要判**文档**与**代码**的**端口逐字一致** ——
  //    只判代码 ⇒ ⇒ 那份过期文档还在 ⇒ ⇒ 下一个人还会照抄。
  {
    // ⚠️ **代码那一份**：默认监听地址（O15 已经读过一次 ⇒ ⇒ 同一个口径）。
    const preAddr = (prefrontalMain.match(/default_value = "([^"]+)", env = "PREFRONTAL_LISTEN_ADDR"/) || [])[1] || '';
    const codePort = (preAddr.match(/:(\d+)/) || [])[1] || '';
    // ⚠️ **文档那一份**：知识库里写的默认监听端口。
    //    判**两种写法**（知识库同时有两处提端口）⇒ ⇒ 两处都要对。
    //    ⚠️ 用**行**去取（不是全文搜端口）⇒ ⇒ 否则知识库里**别的**端口
    //    （大脑 60080 之类）会把它误判成红的 ⇒ ⇒ 尺子自己骗自己。
    const docLines = prefrontalAgents.split(NL);
    const docPortLines = docLines.filter((line) => {
      const t = line.trim();
      // 「Standalone binary entry (port N)」或「listens on port N」
      return /port\s*\d+/.test(t) && /(standalone|listens on)/i.test(t);
    });
    const docPorts = docPortLines.map((line) => (line.match(/port\s*(\d+)/) || [])[1] || '');
    const docHasPort = docPorts.length > 0;
    const docWrong = docPorts.filter((p) => p !== codePort);
    // ⚠️⚠️ **负控**：知识库**不许**把 8082 说成**自己的**监听端口。
    //    ⚠️ **不能**写成「文档里不许出现 8082」⇒ ⇒ 那会**误伤**：
    //    知识库**要能解释病史**（那个端口属于端脑 a2a_server）⇒ ⇒
    //    真正的判据是「**有没有哪一行把 8082 说成自己的**」⇒ ⇒
    //    判**端口声明行**（上面那两行）里有没有 8082 ⇒ ⇒ 病史照说不误伤。
    const docClaims8082 = docPortLines.some((line) => /port\s*8082/.test(line));
    if (!docHasPort || docWrong.length > 0 || docClaims8082 || codePort === '') {
      add('O16',
        'prefrontal/AGENTS.md ＋ prefrontal/src/main.rs',
        '前额叶的知识库与代码对不上（代码默认端口：' + (codePort || '（没读出来）') +
        '；知识库写的端口：' + (docPorts.join('、') || '（没写）') +
        '；知识库把 8082 说成自己的端口：' + (docClaims8082 ? '是（⇒ ⇒ 那是端脑 a2a_server 的端口，⇒ ⇒ 说假话）' : '否') +
        '）⇒ ⇒ **文档说假话会变成代码的病**' +
        '（顶叶就是照着这份过期文档写错了默认地址）⇒ ⇒ 两边必须逐字一致');
    }
  }

  // O17 —— **模型脏输出不许断链**（间歇性失败这一族）
  //
  //    ⚠️ **为什么这一条是本刀撞出来的**：真跑那一格时，模型**偶尔**会吐
  //    带**重复字段**的 JSON（同一把里 `id` 写两遍）⇒ ⇒ `serde_json`
  //    **直接报**「duplicate field `id`」⇒ ⇒ 整条链断 ⇒ ⇒ 而那**不是
  //    模型的错，是我们的错** —— 服务端不该因为模型输出不干净就整条链断
  //    （真撞：连续 5 次调用里撞上 1 次 ⇒ ⇒ **间歇性失败** ⇒ ⇒ 失败长得
  //    像「前额叶不可用」，真因是「模型这次吐脏了」）。
  //
  //    ⇒ ⇒ 修法：**先解成 `serde_json::Value`**（重复键**后值胜出**、不报错）
  //    ⇒ ⇒ **再**从 Value 转结构体 ⇒ ⇒ 脏 JSON 被**容忍**，但**语义**仍由
  //    `validate()` 把关 ⇒ ⇒ 未知形状照样拒。
  //
  //    ⚠️⚠️ **判的是「解析不许因为重复键炸」这件事本身**（不是判某个词
  //    出现与否）⇒ ⇒ 判据必须能被**真文件真变异**打红：改回
  //    `from_str::<TemplatePackage>()` ⇒ ⇒ 那两条单测立刻红。
  //
  //    ⚠️⚠️ **判据形状不许靠「我记得源码长什么样」** —— 本条第一版写成
  //    「跨行匹配 `from_str(&cleaned)).map_err`」⇒ ⇒ 源码里根本没有那个
  //    形状 ⇒ ⇒ 闸**当场把自己判红** ⇒ ⇒ 修法＝**先解成 Value 那个变量名**
  //    （`let value: serde_json::Value =`）＋ **再 from_value** ⇒ ⇒ 两段都
  //    是**逐字可判**的 ⇒ ⇒ 尺子自己骗自己这一格当场逮到。
  {
    const inferImpl = stripComments(prefrontalInfer.split('#[cfg(test)]')[0]);
    // ❶ 先解 Value 那一层（**逐字**判那个类型标注）
    const valueFirst = inferImpl.indexOf('let value: serde_json::Value =') >= 0;
    // ❷ 再从 Value 转结构体（**逐字**判那一次 from_value）
    const fromValue = inferImpl.indexOf('serde_json::from_value(value)') >= 0;
    // ❸ 负控：直接解结构体那一支**不许**回来（它对重复键是硬拒）。
    const directStructParse = /TemplatePackage\s*=\s*\n\s*serde_json::from_str/.test(inferImpl);
    // ❹ 语义校验**不许**被一起放松（容忍脏 JSON ≠ 放宽形状）。
    const keepsValidate = inferImpl.indexOf('package\n        .validate()') >= 0
      || inferImpl.indexOf('.validate()') >= 0;
    if (!valueFirst || !fromValue || directStructParse || !keepsValidate) {
      add('O17',
        'prefrontal/src/server/ontology_infer.rs',
        '模型吐脏 JSON 时整条链会断（先解 Value 再转结构体这一层不在了 ⇒ ⇒ ' +
        '重复字段直接被 serde_json 拒 ⇒ ⇒ **间歇性失败**，失败长得像「前额叶不可用」' +
        '；先解 Value：' + (valueFirst ? '在' : '不在') +
        '；再 from_value：' + (fromValue ? '在' : '不在') +
        '；直接解结构体那一支：' + (directStructParse ? '还在（⇒ ⇒ 重复键硬拒）' : '不在') +
        '；语义校验：' + (keepsValidate ? '在' : '不在（⇒ ⇒ 容忍脏 JSON 变成了放宽形状）') +
        '）');
    }
  }

  // O18 —— 端脑挂出的那张 `/hippocampus` 面**必须**由 build_router_unit 挂出
  //
  //    ⚠️ **为什么这一条是本刀撞出来的**：端脑自己**不碰** hippocampus_server
  //    ⇒ ⇒ 它是拿 `telencephalon::boot::build_hippocampus_router` 挂那张脸
  //    ⇒ ⇒ 那张脸**含不含本体面**，全看这个函数调的是谁。
  //    ⇒ ⇒ 而这一段**没有任何闸在看** ⇒ ⇒ 端脑改成自己拼一张 router
  //    （少挂本体面）⇒ ⇒ 闸**全绿** ⇒ ⇒ 真机上「新建本体」整块 404。
  //    ⚠️ 负控：**不许**自己 `Router::new()` 拼一张小脸 —— 那正是当年
  //    「三个宿主各挂出形状不同的 /hippocampus 面」的病根。
  {
    const bootImpl = stripComments(telencephalonBoot);
    const anchorFn = 'pub fn build_hippocampus_router';
    const start = bootImpl.indexOf(anchorFn);
    // ⚠️ **按语法锚切段**（下一个**顶层** `pub fn`）⇒ ⇒ 不按「下一个同名
    //    函数」切 ⇒ ⇒ 段内判定才不会被邻近函数误伤。
    const nextTop = start >= 0 ? bootImpl.indexOf('\npub fn ', start + anchorFn.length) : -1;
    const seg = start >= 0 ? bootImpl.slice(start, nextTop >= 0 ? nextTop : bootImpl.length) : '';
    const usesUnit = seg.indexOf('build_router_unit') >= 0;
    const handRolled = seg.indexOf('Router::new()') >= 0;
    if (start < 0 || !usesUnit || handRolled) {
      add('O18',
        'telencephalon/src/boot.rs',
        '端脑挂出的那张 /hippocampus 面**不是**由海马体自己的 router 挂的' +
        '（找到 build_hippocampus_router：' + (start >= 0 ? '是' : '否') +
        '；段内调 build_router_unit：' + (usesUnit ? '是' : '否') +
        '；段内自己 Router::new() 拼脸：' + (handRolled ? '是（⇒ ⇒ 那张脸是自己拼的，形状不由海马体决定）' : '否') +
        '）⇒ ⇒ **本体面在不在那张脸上，全看这一段**' +
        '（端脑自己拼 ⇒ ⇒ 海马体那 12 条本体路由可以整片缺席 ⇒ ⇒ 真机上「新建本体」整块 404 ⇒ ⇒ 失败长得像成功）');
    }
  }

  // O19 —— **三段前缀必须逐字拼得上**（客户端 ＝ 端脑 nest ＋ 海马体路由）
  //
  //    ⚠️ **为什么这一条字节扫描抓不到**：端脑把海马体那张脸 nest 在
  //    `/hippocampus` 下（`telencephalon/src/api/mod.rs`）⇒ ⇒ 那是**运行时**
  //    拼的 ⇒ ⇒ 产物（`.so`）里只有**内层**那截字面量 ⇒ ⇒ **改 nest 前缀
  //    二进制一个字都不变** ⇒ ⇒ 产物级那道闸永远看不出来 ⇒ ⇒ 只能判**源码面**。
  //    ⚠️ 而同一段前缀**在三处各硬编码一份**（端脑 nest ＋ 桌面 client ＋
  //    移动 client）⇒ ⇒ 任一处漂移 ⇒ ⇒ 另两处立刻 404 ⇒ ⇒ 而零道闸在看
  //    它们是否一致 ⇒ ⇒ 这一条就是那张网。
  {
    const nestMatch = (telencephalonApiMod.match(/nest\("(\/[^"]*)"/) || [])[1] || '';
    const nestPrefix = nestMatch;
    // 海马体那侧的**内层**路由前缀（产物里就是它）
    const routeLiterals = [];
    const routeRe = /"(\/api\/ontology\/[^"]*)"/g;
    let rm;
    while ((rm = routeRe.exec(serverLib)) !== null) routeLiterals.push(rm[1]);
    const firstRoute = routeLiterals[0] || '';
    const routePrefix = firstRoute
      ? firstRoute.slice(0, firstRoute.indexOf('/api/ontology/') + '/api/ontology/'.length)
      : '';
    // 移动端：整条路径字面量 ⇒ ⇒ 取它那一截前缀
    const mobText = stripComments(mobileOntologyClient);
    const litRe = /'([^'\n]*)'|"([^"\n]*)"|\`([^\`\n]*)\`/g;
    let lm;
    let mobilePrefix = '';
    while ((lm = litRe.exec(mobText)) !== null) {
      const lit = lm[1] ?? lm[2] ?? lm[3] ?? '';
      if (lit.indexOf('/api/ontology/') >= 0) {
        mobilePrefix = lit.slice(0, lit.indexOf('/api/ontology/') + '/api/ontology/'.length);
        break;
      }
    }
    // 桌面端：它把前缀**拼**在 `${base}/<前缀>${endpoint}` 里 ⇒ ⇒ 取那处拼接
    const deskText = stripComments(desktopOntologyClient);
    const splices = deskText.match(/\$\{[^}]*\}\/[A-Za-z0-9_\-]+\$\{/g) || [];
    const desktopSplices = splices.filter((sp) => sp.endsWith(nestPrefix + '${'));
    // 桌面端那些本体端点字面量**必须**以海马体那侧的内层前缀开头
    const deskEndpointRe = /\`([^\`\n]*)\`|'([^'\n]*)'|"([^"\n]*)"/g;
    let dm;
    const deskEndpoints = [];
    while ((dm = deskEndpointRe.exec(deskText)) !== null) {
      const lit = dm[1] ?? dm[2] ?? dm[3] ?? '';
      if (lit.indexOf('/api/ontology/') >= 0) deskEndpoints.push(lit);
    }
    const deskEndpointOk = deskEndpoints.length > 0
      && deskEndpoints.every((l) => l.indexOf(routePrefix) === 0);
    const expectPrefix = nestPrefix + routePrefix;
    const mobileOk = mobilePrefix !== '' && mobilePrefix === expectPrefix;
    const desktopOk = desktopSplices.length > 0 && deskEndpointOk;
    if (nestPrefix === '' || routePrefix === '' || !mobileOk || !desktopOk) {
      add('O19',
        'telencephalon/src/api/mod.rs ＋ telencephalon/hippocampus-server/src/lib.rs ＋ shadow-desktop/src/lib/ontologyClient.ts ＋ shadow-mobile/lib/services/ontology_client.dart',
        '本体面那三段前缀**拼不上**（客户端会 404，而**字节扫描抓不到**）' +
        '；端脑 nest 前缀：' + (nestPrefix || '（没读出来）') +
        '；海马体内层路由前缀：' + (routePrefix || '（没读出来）') +
        '；拼起来应是：' + (expectPrefix || '（读不出来）') +
        '；移动端前缀：' + (mobilePrefix || '（没读出来）') + '（一致：' + (mobileOk ? '是' : '否') + '）' +
        '；桌面端拼接：' + (desktopSplices.length ? desktopSplices[0] : '（没找到那处拼接）') +
        '（对上：' + (desktopSplices.length ? '是' : '否') + '）' +
        '；桌面端本体端点字面量：' + (deskEndpoints.length ? deskEndpoints.length + ' 条，都以内层前缀开头：' + (deskEndpointOk ? '是' : '否') : '0 条') +
        '）⇒ ⇒ **nest 是运行时拼的** ⇒ ⇒ 改前缀二进制一个字都不变 ⇒ ⇒ 只能判源码面');
    }
  }

  return findings;
}

/** 判据源（相对海马体仓根）。 */
const SOURCE_FILES = {
  types: 'hippocampus-core/src/ontology/types.rs',
  store: 'hippocampus-core/src/ontology/store.rs',
  extraction: 'hippocampus-core/src/ontology/extraction.rs',
  teaching: 'hippocampus-core/src/ontology/teaching.rs',
  loader: 'hippocampus-core/src/ontology/loader.rs',
  linker: 'hippocampus-core/src/extraction/linker.rs',
  ingest: 'hippocampus-core/src/ontology/ingest.rs',
  template: 'hippocampus-core/src/ontology/template.rs',
  storage: 'hippocampus-storage/src/ontology.rs',
  serverHandlers: 'hippocampus-server/src/handlers_ontology.rs',
  serverLib: 'hippocampus-server/src/lib.rs',
  serverAuth: 'hippocampus-server/src/auth.rs',
};

/**
 * **跨仓**的判据源（O11 那一刀跨了四个仓）。
 *
 * ⚠️ **为什么单独列**：海马体那一仓的源是**相对它自己的根** ⇒ ⇒ 别的仓
 *    不在这个坐标系里 ⇒ ⇒ 只能按「哪个仓 ＋ 哪个文件」来写。
 *
 * ⚠️ **父仓内**的源（移动端）用 repo: null ⇒ ⇒ 不用去外面找。
 */
const CROSS_SOURCE_FILES = {
  // ⚠️⚠️ **每个文件一个 key** —— 不是「一个仓一个 key」。
  //
  // ⚠️ 为什么（真撞出来的）：负控要判**每个文件各自的实现段** ⇒ ⇒ 而
  //    `#[cfg(test)]` 的位置**因文件而异**（端脑那个文件里它在**中部**
  //    ⇒ ⇒ 后面大半都是测试）⇒ ⇒ 拼成一个串再切 ⇒ ⇒ 只会切掉**第一个**
  //    文件的那一处 ⇒ ⇒ 后面的文件**整段**都还在 ⇒ ⇒ 尺子钝了。
  //    ⇒ ⇒ 一个文件一个 key ⇒ ⇒ 逐个文件切 ⇒ ⇒ 谁也不会被牵连。
  parietalIngestMod: { repo: 'parietal', files: ['src/ingest/mod.rs'] },
  parietalIngestParse: { repo: 'parietal', files: ['src/ingest/parse.rs'] },
  parietalIngestSample: { repo: 'parietal', files: ['src/ingest/sample.rs'] },
  parietalIngestInfer: { repo: 'parietal', files: ['src/ingest/infer.rs'] },
  parietalIngestSkill: { repo: 'parietal', files: ['src/ingest/skill.rs'] },
  parietalClient: { repo: 'parietal', files: ['src/client.rs'] },
  prefrontalInfer: { repo: 'prefrontal', files: ['src/server/ontology_infer.rs'] },
  prefrontalMain: { repo: 'prefrontal', files: ['src/main.rs'] },
  prefrontalRoutes: { repo: 'prefrontal', files: ['src/server/routes.rs'] },
  prefrontalAgents: { repo: 'prefrontal', files: ['AGENTS.md'] },
  telencephalonLobes: { repo: 'telencephalon', files: ['src/lobes/mod.rs'] },
  telencephalonDataTask: { repo: 'telencephalon', files: ['src/api/data_task.rs'] },
  telencephalonA2AClient: { repo: 'telencephalon', files: ['src/a2a/client.rs'] },
  telencephalonBoot: { repo: 'telencephalon', files: ['src/boot.rs'] },
  telencephalonApiMod: { repo: 'telencephalon', files: ['src/api/mod.rs'] },
  synapseLeafEntry: { repo: 'synapse', files: ['src/lobe/a2a_server.rs'] },
  mobileEncoder: { repo: null, files: ['shadow-mobile/lib/multimodal/attachment_encoder.dart'] },
  desktopOntologyClient: { repo: null, files: ['shadow-desktop/src/lib/ontologyClient.ts'] },
  desktopOntologyPage: { repo: null, files: ['shadow-desktop/src/pages/OntologyPage.tsx'] },
  desktopAppRoutes: { repo: null, files: ['shadow-desktop/src/App.tsx'] },
  mobileOntologyClient: { repo: null, files: ['shadow-mobile/lib/services/ontology_client.dart'] },
  mobileOntologyScreen: { repo: null, files: ['shadow-mobile/lib/screens/ontology_screen.dart'] },
  mobileAppRouter: { repo: null, files: ['shadow-mobile/lib/router/app_router.dart'] },
};

function readSources(hippoRoot) {
  const sources = {};
  const missing = [];
  for (const [key, rel] of Object.entries(SOURCE_FILES)) {
    const path = join(hippoRoot, rel);
    if (!existsSync(path)) {
      missing.push(rel);
      continue;
    }
    sources[key] = readFileSync(path, 'utf8');
  }
  for (const [key, spec] of Object.entries(CROSS_SOURCE_FILES)) {
    const root = spec.repo === null ? REPO_ROOT : sibling(REPO_ROOT, spec.repo);
    const parts = [];
    for (const rel of spec.files) {
      const path = join(root, rel);
      if (!existsSync(path)) {
        missing.push(spec.repo === null ? rel : spec.repo + '/' + rel);
        continue;
      }
      // ⚠️ **原样读**（不切）⇒ ⇒ 切的动作放在 evaluate 里**逐文件**做
      //    ⇒ ⇒ 因为 `#[cfg(test)]` 的位置因文件而异。
      parts.push(readFileSync(path, 'utf8'));
    }
    sources[key] = parts.join(NL);
  }
  return { sources, missing };
}

/** 自检：合成夹具 ⇒ ⇒ 每一格都有自己的形状 ⇒ ⇒ 自检不会恒绿。 */
function selfTest() {
  const good = {
    types: [
      'pub enum TripleSource {',
      '    Extracted { memory_uri: String },',
      '    Taught { taught_by: String, note: Option<String> },',
      '    Imported { ontology: String, iri: Option<String> },',
      '}',
      'match self {',
      '    Self::Extracted { .. } => 1,',
      '    Self::Imported { .. } => 2,',
      '    Self::Taught { .. } => 3,',
      '}',
    ].join(NL),
    store: [
      'pub trait OntologyStore: Send + Sync {',
      '    async fn add_triples(&self, triples: &[Triple]) -> Result<usize>;',
      '    async fn list_triples(&self, tenant_id: &str, filter: &TripleFilter) -> Result<Vec<Triple>>;',
      '    async fn entity_profile(&self, tenant_id: &str, entity: &str) -> Result<EntityProfile>;',
      '}',
      'pub struct GraphOntologyStore { backend: Arc<dyn GraphBackend> }',
    ].join(NL),
    extraction: [
      'pub trait RelationExtractor: Send + Sync {}',
      'pub struct HeuristicRelationExtractor {}',
      'pub struct LlmRelationExtractor {}',
      'pub struct FallbackRelationExtractor {}',
    ].join(NL),
    teaching: [
      'pub async fn teach(store: &dyn OntologyStore, tenant_id: &str, request: TeachingRequest) -> Result<TeachingOutcome> {',
      '    let source = TripleSource::Taught { taught_by: request.taught_by, note: request.note };',
      '    if old.is_attribute() { old.superseded_by = Some(triple.id); }',
      '}',
    ].join(NL),
    loader: [
      'pub fn parse_json_ontology(content: &str) -> Result<LoadedOntology> {}',
      'pub fn parse_turtle_ontology(content: &str) -> Result<LoadedOntology> {}',
      'pub async fn apply_loaded(store: &dyn OntologyStore, tenant_id: &str, loaded: &LoadedOntology) -> Result<LoadOutcome> {}',
      'let source = SchemaSource::Imported { ontology: loaded.name.clone() };',
    ].join(NL),
    linker: [
      'pub struct EpisodeLinker { graph_backend: Arc<dyn GraphBackend> }',
      '"CO_OCCURS_WITH".to_string(),',
    ].join(NL),
    storage: [
      'pub const TRIPLES_TABLE: &str = "ontology_triples";',
      'pub async fn ontology_query_json(store: &dyn OntologyStore, tenant_id: &str, sql: &str) -> Result<Value> {}',
      'use datafusion::prelude::SessionContext;',
      'LanceSqlEngine::from_batches(&[(TRIPLES_TABLE, batch)]).await?',
    ].join(NL),
    serverHandlers: [
      'pub async fn get_schema() {}',
      'pub async fn teach_fact() {}',
      'pub async fn import_ontology() {}',
      'pub async fn summarize() {}',
      'pub async fn get_entity() {}',
      'pub async fn query_ontology() {}',
      'pub async fn list_triples() {}',
      'pub async fn ingest_table() {}',
      'pub async fn save_template() {}',
      'pub async fn list_templates() {}',
      'pub async fn get_template() {}',
      'pub async fn dry_run_template() {}',
      'pub async fn ingest_template_package() {}',
    ].join(NL),
    serverLib: [
      '"/api/ontology/{tenant}/schema"',
      '"/api/ontology/{tenant}/teach"',
      '"/api/ontology/{tenant}/import"',
      '"/api/ontology/{tenant}/summarize"',
      '"/api/ontology/{tenant}/query"',
      '"/api/ontology/{tenant}/entity/{name}"',
      '"/api/ontology/{tenant}/triples"',
      '"/api/ontology/{tenant}/ingest"',
      '"/api/ontology/{tenant}/templates"',
      '"/api/ontology/{tenant}/templates/{id}"',
      '"/api/ontology/{tenant}/templates/{id}/dry-run"',
      '"/api/ontology/{tenant}/templates/{id}/ingest"',
    ].join(NL),
    ingest: [
      'pub struct Table { pub name: String, pub headers: Vec<String>, pub rows: Vec<Vec<String>> }',
      'pub struct ImportTemplate { pub class: String, pub key_column: String }',
      'pub struct IngestReport { pub entities: usize }',
      'pub fn ingest_table(template: &ImportTemplate, table: &Table, tenant_id: &str) -> Result<(Vec<Triple>, IngestReport)> {}',
      'pub async fn ingest_into(store: &dyn OntologyStore, tenant_id: &str, template: &ImportTemplate, table: &Table) -> Result<IngestOutcome> {}',
      'pub fn plan_writes(existing: &[Triple], incoming: Vec<Triple>) -> WritePlan {}',
    ].join(NL),
    template: [
      'pub struct TemplatePackage { pub id: String, pub version: u32 }',
      'pub struct SchemaTemplate { pub classes: Vec<ClassTemplate> }',
      'pub struct TableTemplate { pub table: String, pub template: ImportTemplate }',
      'pub async fn save_template(store: &dyn OntologyStore, tenant_id: &str, package: &TemplatePackage) -> Result<TemplateSaveOutcome> {}',
      'pub async fn load_template(store: &dyn OntologyStore, tenant_id: &str, id: &str, version: Option<u32>) -> Result<Option<TemplatePackage>> {}',
      'pub async fn list_templates(store: &dyn OntologyStore, tenant_id: &str) -> Result<Vec<TemplateSummary>> {}',
      'pub async fn dry_run_package(store: &dyn OntologyStore, tenant_id: &str, package: &TemplatePackage, tables: &[Table]) -> Result<DryRunReport> {}',
      'pub async fn ingest_package_into(store: &dyn OntologyStore, tenant_id: &str, package: &TemplatePackage, tables: &[Table]) -> Result<PackageIngestOutcome> {}',
      'let plan = plan_writes(&existing, triples);',
    ].join(NL),
    serverAuth: ['const TENANT_PATH_COLLECTIONS: &[&str] = &[', '    "documents",', '    "ontology",', '];'].join(NL),
    parietalIngestMod: ['pub mod skill;'].join(NL),
    parietalIngestParse: ['pub fn parse_tables(', 'pub fn parse_table('].join(NL),
    parietalIngestSample: ['pub fn sample_table(', 'pub fn sample_tables('].join(NL),
    parietalIngestInfer: [
      'pub struct OntologyInferClient',
      'pub const DEFAULT_PREFRONTAL_URL: &str = "http://127.0.0.1:18083";',
    ].join(NL),
    // ⚠️ **这一个夹具带 `#[cfg(test)]`** ⇒ ⇒ 与真文件**同形状**
    //    ⇒ ⇒ 负控「只判实现段」这件事在夹具里也成立。
    parietalIngestSkill: [
      'pub struct IngestSpreadsheetSkill',
      'fn resolve_attachment(',
      'fn attachment_from_parts(',
      'extra.get("parts")',
      '"ingest_spreadsheet"',
      'let samples = sample_tables(&tables, 5);',
      'let dry = self.hippocampus.dry_run_template(',
      'let ing = self.hippocampus.ingest_template_package(',
      // ⚠️ **O14 的顺序**：**推断 ⇒ ⇒ 取 agent 那份映射 ⇒ ⇒ 内联摄取 ⇒ ⇒
      //    return** ⇒ ⇒ 存包排在最后（那一路不存模板包）。
      //    ⚠️ 夹具**不许**出现程序硬编码的映射规则（那是「按列名猜」）。
      'fn pair_table_with_mapping<',
      'pub default_map: Option<bool>,',
      'direct: Option<Vec<IngestTableOutcome>>,',
      'let mut package = self.infer.infer(&InferRequest {',
      'if req.default_map {',
      'let template = pair_table_with_mapping(table, &package)?;',
      'let inline = self.hippocampus.ingest_table(',
      'return Ok(SkillOutput {',
      'self.hippocampus.save_template(',
      '#[cfg(test)]',
      'const 测试里可以有场景词: u8 = 0;',
    ].join(NL),
    parietalClient: [
      'pub async fn save_template(',
      'pub async fn dry_run_template(',
      'pub async fn ingest_template_package(',
      'pub async fn ingest_table(',
      '"/api/ontology/{tenant}/ingest"',
    ].join(NL),
    telencephalonDataTask: [
      'pub default_map: Option<bool>,',
      'meta.insert("defaultMap".to_string(), json!(v));',
    ].join(NL),
    telencephalonBoot: [
      'pub fn build_hippocampus_router(',
      '    state: Option<crate::state::HippocampusState>,',
      ') -> Option<axum::Router> {',
      '    #[cfg(feature = "hippocampus")]',
      '    {',
      '        state.map(hippocampus_server::build_router_unit)',
      '    }',
      '}',
    ].join(NL),
    telencephalonApiMod: [
      'if let Some(h) = hippocampus_router {',
      '    outer = outer.nest("/hippocampus", h);',
      '}',
    ].join(NL),
    prefrontalInfer: [
      'pub async fn infer_ontology(',
      'pub fn system_prompt()',
      'pub fn parse_package(',
      'let agent = state.get_agent().ok_or(InferError::NoAgent)?;',
      'let value: serde_json::Value =',
      '    serde_json::from_str(&cleaned).map_err(|e| InferError::NotJson(e.to_string()))?;',
      'let package: TemplatePackage =',
      '    serde_json::from_value(value).map_err(|e| InferError::NotJson(e.to_string()))?;',
      'package',
      '    .validate()',
    ].join(NL),
    prefrontalMain: [
      '#[arg(long, default_value = "127.0.0.1:18083", env = "PREFRONTAL_LISTEN_ADDR")]',
    ].join(NL),
    prefrontalRoutes: ['"/api/ontology/infer"'].join(NL),
    prefrontalAgents: [
      '├── main.rs               # Standalone binary entry (port 18083, env PREFRONTAL_LISTEN_ADDR)',
      '| **Standalone Server** | Default, listens on port 18083 (env PREFRONTAL_LISTEN_ADDR) |',
    ].join(NL),
    telencephalonLobes: [
      'AttachmentKind::Spreadsheet',
      '"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"',
      'pub const DATA_TASK_SKILL: &str = "ingest_spreadsheet";',
      'async fn dispatch_data_task(',
    ].join(NL),
    telencephalonA2AClient: [
      '"bytes": file.bytes,',
      '"file": {',
      'decode_metadata_from_name(Some(name))',
    ].join(NL),
    synapseLeafEntry: [
      'pub fn parse_send_request(body: &Value) -> Result<SendRequest, SendError> {}',
      'pub struct SendRequest { pub skill: String }',
      'pub fn build_a2a_router(card: AgentCard, skills: Arc<StatelessSkillRouter>) -> Router {}',
      '.route("/api/a2a", send.clone())',
      '"jsonrpc": "2.0",',
      '"result": {',
      '"task": {',
      '"status": {',
      'ctx.get("user_id")',
      'code: 4002,',
      'const TELENCEPHALON_META_PREFIX: &str = "__telencephalon_meta_v1__";',
    ].join(NL),
    mobileEncoder: [
      'AttachmentKind.spreadsheet',
      "'xlsx':",
    ].join(NL),
    desktopOntologyClient: [
      'export class OntologyClient {',
      "const url = `${base}/hippocampus${endpoint}`;",
      '`/api/ontology/${tenant}/templates`',
      '`/api/ontology/${tenant}/templates/${id}/dry-run`',
      'await readDoorHeaders(',
      'body: { package: pkg }',
      'async listTemplates(',
      'async saveTemplate(',
      'async dryRunTemplate(',
      'async ingestSpreadsheetDirect(',
      'defaultMap: true',
    ].join(NL),
    desktopOntologyPage: [
      'export function OntologyPage() {',
      'await ontologyClient.saveTemplate(buildPackage, tenant.trim());',
      'await ontologyClient.dryRunTemplate(',
      'await ontologyClient.ingestSpreadsheetDirect(',
      'setDirectArmed(true);',
      'export function parseCsv(text: string)',
    ].join(NL),
    desktopAppRoutes: [
      '          <Route path="ontology" element={<OntologyPage />} />',
    ].join(NL),
    mobileOntologyClient: [
      'class OntologyClient {',
      "'/hippocampus/api/ontology/\${Uri.encodeComponent(tenant)}/templates',",
      "'/hippocampus/api/ontology/\${Uri.encodeComponent(tenant)}/templates/\${Uri.encodeComponent(id)}/dry-run',",
      "'X-Shadow-Key': shadowKey,",
      "'X-Admin-Token': adminToken,",
      "body: {'package': pkg.toJson()},",
      'Future<List<TemplateSummary>> listTemplates(',
      'Future<TemplateSaveOutcome> saveTemplate(',
      'Future<DryRunReport> dryRunTemplate(',
      'Future<DirectIngestOutcome> ingestSpreadsheetDirect({',
      "'defaultMap': true,",
    ].join(NL),
    mobileOntologyScreen: [
      'class OntologyScreen extends ConsumerWidget {',
      'onPressed: () => notifier.save(),',
      'onPressed: () => notifier.dryRun(),',
      'onPressed: () => notifier.refresh(),',
      'void armDirect() =>',
      'Future<void> ingestDirect() async {',
    ].join(NL),
    mobileAppRouter: [
      "static const String ontology = '/ontology';",
      'const OntologyScreen()',
    ].join(NL),
  };

  // ⚠️ 每条变异**显式写它要撞哪条判据**（`rule`）⇒ ⇒ 判据名与变异名**解耦**
  //    ⇒ ⇒ 一条判据可以有两道不同的变异（O9：摄取面缺了 ／ 场景词漏进来了）。
  const mutations = [
    { rule: 'O1', label: 'O1', mutate: (s) => { s.types = s.types.replace('Self::Taught { .. } => 3', 'Self::Taught { .. } => 1'); } },
    { rule: 'O2', label: 'O2', mutate: (s) => { s.store = s.store.replace('pub struct GraphOntologyStore', 'pub struct SomethingElse'); } },
    { rule: 'O3', label: 'O3', mutate: (s) => { s.extraction = s.extraction.replace('pub struct LlmRelationExtractor', 'pub struct Other'); } },
    { rule: 'O4', label: 'O4', mutate: (s) => { s.teaching = s.teaching.replace('pub async fn teach(', 'pub async fn record('); } },
    { rule: 'O5', label: 'O5', mutate: (s) => { s.loader = s.loader.replace('pub fn parse_turtle_ontology', 'pub fn parse_ttl'); } },
    { rule: 'O6', label: 'O6', mutate: (s) => { s.storage = s.storage.replace('ontology_triples', 'triples'); } },
    { rule: 'O7', label: 'O7', mutate: (s) => { s.serverAuth = s.serverAuth.replace('    "ontology",' + NL, ''); } },
    { rule: 'O8', label: 'O8', mutate: (s) => { s.linker = s.linker.replace('"CO_OCCURS_WITH".to_string(),', ''); } },
    { rule: 'O9', label: 'O9（摄取面缺了）', mutate: (s) => { s.ingest = s.ingest.replace('pub fn ingest_table(', 'pub fn ingest_rows('); } },
    { rule: 'O9', label: 'O9（场景词漏进了摄取器）', mutate: (s) => { s.ingest = s.ingest.replace('pub struct IngestReport {', 'pub struct IngestReport { const 员工: u8 = 0;'); } },
    { rule: 'O10', label: 'O10（模板面缺了）', mutate: (s) => { s.template = s.template.replace('pub struct TemplatePackage', 'pub struct SomethingElse'); } },
    { rule: 'O10', label: 'O10（场景词漏进了模板面）', mutate: (s) => { s.template = s.template.replace('pub struct TemplatePackage', 'pub struct TemplatePackage { const 客户: u8 = 0;'); } },
    { rule: 'O11', label: 'O11（导入面缺了）', mutate: (s) => { s.parietalIngestSample = s.parietalIngestSample.replace('pub fn sample_tables(', 'pub fn take_rows('); } },
    { rule: 'O11', label: 'O11（写入排在试运行之前）', mutate: (s) => {
      s.parietalIngestSkill = s.parietalIngestSkill.replace(
        'let dry = self.hippocampus.dry_run_template(' + NL + 'let ing = self.hippocampus.ingest_template_package(',
        'let ing = self.hippocampus.ingest_template_package(' + NL + 'let dry = self.hippocampus.dry_run_template('
      );
    } },
    { rule: 'O11', label: 'O11（场景词漏进了导入面）', mutate: (s) => { s.parietalIngestSkill = s.parietalIngestSkill.replace('pub struct IngestSpreadsheetSkill', 'pub struct IngestSpreadsheetSkill { const 订单: u8 = 0;'); } },
    { rule: 'O12', label: 'O12（线上接线面缺了）', mutate: (s) => { s.synapseLeafEntry = s.synapseLeafEntry.replace('pub fn parse_send_request', 'pub fn take_request'); } },
    { rule: 'O12', label: 'O12（场景词漏进了接线面）', mutate: (s) => { s.telencephalonA2AClient = s.telencephalonA2AClient.replace('"bytes": file.bytes,', '"bytes": file.bytes, const 客户: u8 = 0,'); } },
    { rule: 'O13', label: 'O13（客户端界面面缺了）', mutate: (s) => { s.desktopOntologyClient = s.desktopOntologyClient.replace('class OntologyClient', 'class SomethingElse'); } },
    { rule: 'O13', label: 'O13（场景词漏进了客户端面）', mutate: (s) => { s.mobileOntologyScreen = s.mobileOntologyScreen.replace('class OntologyScreen', 'class OntologyScreen { const 订单: u8 = 0;'); } },
    { rule: 'O14', label: 'O14（直接摄取那一段不见了）', mutate: (s) => {
      // ⚠️ 删**判据真正看的那一行**（`pair_table_with_mapping`）⇒ ⇒ 红。
      //    ⚠️ 删 `if req.default_map {` **不红** —— 判据 requireAll 看的不是
      //    那一行 ⇒ ⇒ 变异要打在**判据的输入**上。
      s.parietalIngestSkill = s.parietalIngestSkill.replace('fn pair_table_with_mapping<', 'fn gone<');
    } },
    { rule: 'O14', label: 'O14（摄取排到了推断前面）', mutate: (s) => {
      // ⚠️ 把**摄取提到推断前面** ⇒ ⇒ 映射不再是 agent 推的了（那一刻还没推）
      // ⇒ ⇒ 顺序判据（推断在前）必须红。
      //    ⚠️ 形状要**与夹具同形**（夹具按数组拼 ⇒ ⇒ 行首无缩进）——
      //    否则 ⇒ ⇒ 变异**根本没生效** ⇒ ⇒ 判据当然不红 ⇒ ⇒ 自检报 FAIL。
      s.parietalIngestSkill = s.parietalIngestSkill.replace(
        'let mut package = self.infer.infer(&InferRequest {' + NL + 'if req.default_map {',
        'if req.default_map {' + NL + 'let mut package = self.infer.infer(&InferRequest {',
      );
      //    ⚠️ **光把推断挪到 default_map 后面不够** —— 那样推断**仍在**摄取
      //    前面（摄取也在 default_map 段里）⇒ ⇒ 顺序判据**不破** ⇒ ⇒ 不红。
      //    ⇒ ⇒ 必须把**摄取整行提到推断之前** ⇒ ⇒ 那才是「映射还没推就摄取」。
      s.parietalIngestSkill = s.parietalIngestSkill.replace(
        'let mut package = self.infer.infer(&InferRequest {' + NL + 'if req.default_map {',
        'let inline = self.hippocampus.ingest_table(' + NL + 'let mut package = self.infer.infer(&InferRequest {' + NL + 'if req.default_map {',
      );
      s.parietalIngestSkill = s.parietalIngestSkill.replace(
        'let template = pair_table_with_mapping(table, &package)?;' + NL + 'let inline = self.hippocampus.ingest_table(',
        'let template = pair_table_with_mapping(table, &package)?;',
      );
    } },
    { rule: 'O14', label: 'O14（存模板包排到了内联摄取前面）', mutate: (s) => {
      s.parietalIngestSkill = s.parietalIngestSkill.replace(
        'let template = pair_table_with_mapping(table, &package)?;' + NL + 'let inline = self.hippocampus.ingest_table(',
        'self.hippocampus.save_template(' + NL + 'let template = pair_table_with_mapping(table, &package)?;' + NL + 'let inline = self.hippocampus.ingest_table(',
      );
    } },
    { rule: 'O14', label: 'O14（程序硬编码的映射规则回来了）', mutate: (s) => {
      // ⚠️ 把「按第一列当主键」那一族**放回来** ⇒ ⇒ 判据必须红
      // ⇒ ⇒ 「没有模板包」**不等于**「不推映射」。
      s.parietalIngestSkill = s.parietalIngestSkill.replace(
        'fn pair_table_with_mapping<',
        'fn derive_default_template(' + NL + 'fn sanitize_id(' + NL + 'fn pair_table_with_mapping<',
      );
    } },
    { rule: 'O14', label: 'O14（映射不再取自 agent 那份）', mutate: (s) => {
      s.parietalIngestSkill = s.parietalIngestSkill.replace(
        'pair_table_with_mapping(table, &package)',
        'pair_table_with_mapping(table, &other_package)',
      );
    } },
    { rule: 'O14', label: 'O14（端脑那一路不认 defaultMap 了）', mutate: (s) => { s.telencephalonDataTask = s.telencephalonDataTask.replace('meta.insert("defaultMap".to_string(), json!(v));', ''); } },
    { rule: 'O14', label: 'O14（场景词漏进了内联接线面）', mutate: (s) => { s.parietalClient = s.parietalClient.replace('pub async fn ingest_table(', 'pub async fn ingest_table() { const 订单: u8 = 0;'); } },
    { rule: 'O14', label: 'O14（两段式确认不见了）', mutate: (s) => { s.desktopOntologyPage = s.desktopOntologyPage.replace('setDirectArmed(true);' + NL, ''); } },
    { rule: 'O15', label: 'O15（顶叶默认端口又指回 8082）', mutate: (s) => {
      // ⚠️ 打**判据真正看的那个常量** ⇒ ⇒ 端口对不上 ⇒ ⇒ 红。
      //    ⚠️ 形状要与夹具**同形**（夹具那一行**逐字**是这个）——
      //    否则 ⇒ ⇒ 变异**根本没生效** ⇒ ⇒ 判据当然不红。
      s.parietalIngestInfer = s.parietalIngestInfer.replace('127.0.0.1:18083', '127.0.0.1:8082');
    } },
    { rule: 'O15', label: 'O15（推断端点又去问那张空注册表）', mutate: (s) => {
      // ⚠️ 改回问 provider 注册表 ⇒ ⇒ 那张表开机即空 ⇒ ⇒ 永远 503
      //    ⇒ ⇒ 负控必须红。
      s.prefrontalInfer = s.prefrontalInfer.replace(
        'state.get_agent()',
        'state.provider_registry.get_default().await'
      );
    } },
    { rule: 'O17', label: 'O17（解析又直接解结构体了 ⇒ ⇒ 重复键硬拒）', mutate: (s) => {
      // ⚠️ 形状要与夹具**同形**（夹具那一段**逐字**是这个）——
      //    否则 ⇒ ⇒ 变异**根本没生效** ⇒ ⇒ 判据当然不红。
      s.prefrontalInfer = s.prefrontalInfer.replace(
        'let value: serde_json::Value =' + NL + '    serde_json::from_str(&cleaned).map_err(|e| InferError::NotJson(e.to_string()))?;' + NL + 'let package: TemplatePackage =' + NL + '    serde_json::from_value(value).map_err(|e| InferError::NotJson(e.to_string()))?;',
        'let package: TemplatePackage =' + NL + '    serde_json::from_str(&cleaned).map_err(|e| InferError::NotJson(e.to_string()))?;'
      );
    } },
    { rule: 'O16', label: 'O16（知识库又写回那个过期端口 8082）', mutate: (s) => {
      // ⚠️ 打**知识库真正写端口的那一行** ⇒ ⇒ 文档与代码对不上 ⇒ ⇒ 红。
      //    ⚠️ 形状要与夹具**同形**（夹具那一行**逐字**是这个）——
      //    否则 ⇒ ⇒ 变异**根本没生效** ⇒ ⇒ 判据当然不红。
      s.prefrontalAgents = s.prefrontalAgents.replace('(port 18083', '(port 8082');
    } },
    { rule: 'O18', label: 'O18（端脑自己拼了一张缺本体面的脸）', mutate: (s) => {
      // ⚠️ 改成**自己拼**一张 router ⇒ ⇒ 那张脸含不含本体面就不由海马体决定了
      //    ⇒ ⇒ 形状要与夹具**同形**（夹具那一行**逐字**是这个）。
      s.telencephalonBoot = s.telencephalonBoot.replace(
        'state.map(hippocampus_server::build_router_unit)',
        'state.map(hippocampus_server::build_router_mini)'
      );
    } },
    { rule: 'O19', label: 'O19（端脑把 nest 前缀改了 ⇒ ⇒ 客户端那几段拼不上）', mutate: (s) => {
      // ⚠️ **nest 是运行时拼的** ⇒ ⇒ 二进制一个字都不变 ⇒ ⇒ 字节扫描抓不到
      //    ⇒ ⇒ 只能判源码面 ⇒ ⇒ 这一刀就是那张网。
      s.telencephalonApiMod = s.telencephalonApiMod.replace(
        'nest("/hippocampus", h)',
        'nest("/hippo", h)'
      );
    } },
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具零告警', evaluate(good).length === 0);

  for (const { rule, label, mutate } of mutations) {
    const broken = JSON.parse(JSON.stringify(good));
    mutate(broken);
    const findings = evaluate(broken);
    const rules = Array.from(new Set(findings.map((f) => f.rule)));
    check(
      '变异 ' + label + ' 恰好被它自己逮到（且不牵连别条）',
      rules.length === 1 && rules[0] === rule
    );
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }
  const hippoRoot = sibling(REPO_ROOT, 'hippocampus');
  const { sources, missing } = readSources(hippoRoot);
  if (missing.length > 0) {
    console.error('❌ 判不了：海马体仓的判据源没读全 ⇒ ⇒ 缺失：');
    for (const m of missing) console.error('   - ' + join(hippoRoot, m));
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('❌ 本体网络闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 本体网络闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
