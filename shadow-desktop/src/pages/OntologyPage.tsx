/**
 * 「新建本体」那一屏（桌面端）。
 *
 * ## 它是什么
 *
 * 本体 = **模板包**：骨架（类／关系类型／属性类型）＋ 每张表的映射 ＋ 口径。
 * **场景差异全在包里** ⇒ ⇒ 客户端不预置任何场景模板 ⇒ ⇒ 这里给的是
 * **空白骨架 ＋ 结构化表单**（不是裸 JSON 编辑器）。
 *
 * ## 走哪条路
 *
 * ⇒ ⇒ 大脑 `/hippocampus/api/ontology/*`（透传到海马体）⇒ ⇒ 见
 * `lib/ontologyClient.ts`（门闩 ＋ 端点契约都在那儿）。
 *
 * ⚠️ **顺序**：服务端「先 load_template 再 dry-run」⇒ ⇒ 「试运行」必须
 * **先保存**⇒ ⇒ 界面把「保存」放在前面，并按状态说清楚。
 */
import { useEffect, useMemo, useState } from 'react';
import { NativeSelect } from '../components/ui/native-select';
import { useTranslation } from 'react-i18next';
import {
  Layers,
  Plus,
  Save,
  Trash2,
  FlaskConical,
  RefreshCw,
  Database,
  Sparkles,
  Upload,
} from 'lucide-react';
import { OntologyBrowserSection } from '../components/business/OntologyBrowserSection';
import { useIdentityStore } from '../stores/identityStore';
import { Button } from '../components/ui/button';
import { bytesToBase64 } from '../lib/audio';
import {
  ontologyClient,
  type AttributeTypeTemplate,
  type ClassTemplate,
  type DirectIngestOutcome,
  type DryRunReport,
  type LiteralType,
  type RelationTypeTemplate,
  type TableData,
  type TableTemplate,
  type PackageIngestOutcome,
  type TemplatePackage,
  type TemplateSummary,
} from '../lib/ontologyClient';

/** 编辑态的一行表映射（比线上的多两块：属性列／关系列是文本）。 */
interface TableDraft {
  table: string;
  className: string;
  keyColumn: string;
  /** 每行 `列名=属性名`（可选 `=类型`）。 */
  attributesText: string;
  /** 每行 `列名=关系名=目标类`。 */
  relationsText: string;
  /** 样本（首行表头，其余数据行）—— 试运行要用。 */
  sampleText: string;
}

const emptyTable = (): TableDraft => ({
  table: '',
  className: '',
  keyColumn: '',
  attributesText: '',
  relationsText: '',
  sampleText: '',
});

const inputClass =
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm ' +
  'text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * 极简 CSV 解析 —— **逗号分隔 ＋ 双引号包裹**。
 *
 * ⚠️ 只为「用户粘一份样本」这一格服务 ⇒ ⇒ 不追求完整 RFC 4180。
 * ⚠️ **行长度不齐不补齐**（海马体那一侧会报错 —— 不静默补）。
 */
export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const split = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            current += '"';
            i += 1;
          } else {
            quoted = false;
          }
        } else {
          current += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ',') {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };
  const headers = split(lines[0]);
  const rows = lines.slice(1).map(split);
  return { headers, rows };
}

function parseAttributes(text: string): { column: string; name: string; datatype?: LiteralType }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [column, name, datatype] = line.split('=').map((s) => s.trim());
      return {
        column: column ?? '',
        name: name ?? '',
        ...(datatype ? { datatype: datatype as LiteralType } : {}),
      };
    })
    .filter((m) => m.column && m.name);
}

function parseRelations(text: string): { column: string; name: string; targetClass: string }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [column, name, targetClass] = line.split('=').map((s) => s.trim());
      return { column: column ?? '', name: name ?? '', targetClass: targetClass ?? '' };
    })
    .filter((m) => m.column && m.name && m.targetClass);
}

export function OntologyPage() {
  const { t } = useTranslation();

  // ⚠️ **租户默认取「身份那个」**（用户自己的桶）—— 用户改了就用改的。
  //
  // ⚠️ 原来这一格是 `useState('')` ⇒ ⇒ 身份（`GET /shadow/v1/identity`）还没
  // 解析完，**第一屏**就去要模板 ⇒ ⇒ 要不到 ⇒ ⇒ 屏上摆一条「本体面要一个租户」
  // 的**红错** ⇒ ⇒ 那不是用户的错（2026-11-24 真浏览器级那一刀当场看见的）。
  const [tenantOverride, setTenantOverride] = useState<string | null>(null);
  const identityTenant = useIdentityStore((s) => s.tenantId);
  const identityResolved = useIdentityStore((s) => s.resolved);
  const tenant = (tenantOverride ?? identityTenant).trim();
  const [templateId, setTemplateId] = useState('');
  const [version, setVersion] = useState(1);
  const [classes, setClasses] = useState<ClassTemplate[]>([]);
  const [relationTypes, setRelationTypes] = useState<RelationTypeTemplate[]>([]);
  const [attributeTypes, setAttributeTypes] = useState<AttributeTypeTemplate[]>([]);
  const [tables, setTables] = useState<TableDraft[]>([]);
  const [glossary, setGlossary] = useState<{ key: string; value: string }[]>([]);

  const [summaries, setSummaries] = useState<TemplateSummary[]>([]);
  const [report, setReport] = useState<DryRunReport | null>(null);
  const [busy, setBusy] = useState(false);
  // ⚠️ 摄取**会写事实** ⇒ ⇒ 两段式确认（先点一次，再点「确认」）
  const [ingestArmed, setIngestArmed] = useState(false);
  const [ingestResult, setIngestResult] = useState<PackageIngestOutcome | null>(null);
  // ⚠️ **选文件 ≠ 立刻动作** —— 选完只**存着** ⇒ ⇒ 旁边两个动作自己挑
  //    （「推断」不写事实；「直接摄取」真写事实 ⇒ ⇒ 两段式确认）。
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  // ⚠️ 「直接摄取」也**真写事实** ⇒ ⇒ 两段式确认（先武装，再点）。
  const [directArmed, setDirectArmed] = useState(false);
  const [directResult, setDirectResult] = useState<DirectIngestOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = async () => {
    if (!tenant.trim()) {
      setError(t('ontology.needTenant'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const list = await ontologyClient.listTemplates(tenant.trim());
      setSummaries(list);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    // ⚠️ 身份还没定 ⇒ ⇒ **先不发请求**（发了也是错的桶 ⇒ ⇒ 还会摆一条假红错）。
    if (!identityResolved) return;
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant, identityResolved]);

  /** 把编辑态组装成线上的模板包（**空的块就不发** ⇒ ⇒ 服务端不会收到空数组噪音）。 */
  const buildPackage = useMemo((): TemplatePackage => {
    const schemaClasses = classes.filter((c) => c.id.trim());
    const schemaRelations = relationTypes.filter((r) => r.id.trim());
    const schemaAttributes = attributeTypes.filter((a) => a.id.trim());
    const packageTables: TableTemplate[] = tables
      .filter((row) => row.table.trim() && row.className.trim())
      .map((row) => ({
        table: row.table.trim(),
        template: {
          class: row.className.trim(),
          keyColumn: row.keyColumn.trim(),
          attributes: parseAttributes(row.attributesText),
          relations: parseRelations(row.relationsText),
        },
      }));
    const entries = glossary.filter((g) => g.key.trim());
    return {
      id: templateId.trim(),
      version,
      ...(schemaClasses.length || schemaRelations.length || schemaAttributes.length
        ? {
            ontology: {
              classes: schemaClasses,
              relationTypes: schemaRelations,
              attributeTypes: schemaAttributes,
            },
          }
        : {}),
      tables: packageTables,
      glossary: Object.fromEntries(
        entries.map((g) => [g.key.trim(), g.value])
      ),
    };
  }, [classes, relationTypes, attributeTypes, tables, glossary, templateId, version]);

  /** 试运行要带的表（样本 CSV ⇒ 表头 ＋ 行）。 */
  const sampleTables = useMemo(
    (): TableData[] =>
      tables
        .filter((row) => row.table.trim() && row.sampleText.trim())
        .map((row) => {
          const parsed = parseCsv(row.sampleText);
          return { name: row.table.trim(), headers: parsed.headers, rows: parsed.rows };
        }),
    [tables]
  );

  const save = async () => {
    if (!templateId.trim()) {
      setError(t('ontology.needId'));
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const outcome = await ontologyClient.saveTemplate(buildPackage, tenant.trim());
      setNotice(
        outcome.created
          ? `${t('ontology.saved')} · ${outcome.entity}`
          : `${t('ontology.saved')} · ${outcome.entity} · ${t('ontology.idempotent')}`
      );
      await refresh();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  const dryRun = async () => {
    if (!templateId.trim()) {
      setError(t('ontology.needId'));
      return;
    }
    if (sampleTables.length === 0) {
      setError(t('ontology.needSample'));
      return;
    }
    setBusy(true);
    setError(null);
    setReport(null);
    try {
      const result = await ontologyClient.dryRunTemplate(
        templateId.trim(),
        sampleTables,
        { tenantId: tenant.trim() }
      );
      setReport(result);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  /** 摄取 —— **真写事实**（所以按钮是两段式确认）。 */
  const ingest = async () => {
    if (!templateId.trim()) {
      setError(t('ontology.needId'));
      return;
    }
    if (sampleTables.length === 0) {
      setError(t('ontology.needSample'));
      return;
    }
    setBusy(true);
    setError(null);
    setIngestResult(null);
    try {
      const outcome = await ontologyClient.ingestTemplatePackage(
        templateId.trim(),
        sampleTables,
        { tenantId: tenant.trim() },
      );
      setIngestResult(outcome);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  /** 载入一个已建的模板（点列表那一行）—— 改了另存版本。 */
  const load = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const pkg = await ontologyClient.getTemplate(id, { tenantId: tenant.trim() });
      setTemplateId(pkg.id);
      setVersion(pkg.version);
      setClasses(pkg.ontology?.classes ?? []);
      setRelationTypes(pkg.ontology?.relationTypes ?? []);
      setAttributeTypes(pkg.ontology?.attributeTypes ?? []);
      setTables(
        (pkg.tables ?? []).map((row) => ({
          table: row.table,
          className: row.template.class,
          keyColumn: row.template.keyColumn,
          attributesText: row.template.attributes
            .map((a) => `${a.column}=${a.name}${a.datatype ? `=${a.datatype}` : ''}`)
            .join('\n'),
          relationsText: row.template.relations
            .map((r) => `${r.column}=${r.name}=${r.targetClass}`)
            .join('\n'),
          sampleText: '',
        }))
      );
      setGlossary(Object.entries(pkg.glossary ?? {}).map(([key, value]) => ({ key, value })));
      setNotice(`${t('ontology.loaded')} · ${pkg.id}`);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  /**
   * **从一份表格推断本体**（**不落库**）⇒ ⇒ 回填表单。
   *
   * ⚠️ 推断那一发**不写任何事实**（服务端 `inferOnly`）⇒ ⇒ 表单里出现的
   * 是**建议**，人工看过、想改就改 ⇒ ⇒ 再自己点「保存」。
   */
  const infer = async (file: File) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const base64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      const pkg = await ontologyClient.inferTemplatePackage(
        {
          name: file.name,
          mediaType: file.type || 'application/octet-stream',
          base64,
        },
        tenant.trim(),
      );
      // 回填：骨架 ＋ 每张表的映射 ＋ 口径（**空的那几块不动** ⇒ ⇒ 服务端
      // 没给 id 时不覆盖用户已经起好的 id）。
      if (pkg.id) setTemplateId(pkg.id);
      if (pkg.version) setVersion(pkg.version);
      setClasses(pkg.ontology?.classes ?? []);
      setRelationTypes(pkg.ontology?.relationTypes ?? []);
      setAttributeTypes(pkg.ontology?.attributeTypes ?? []);
      setTables(
        (pkg.tables ?? []).map((row) => ({
          table: row.table,
          className: row.template.class,
          keyColumn: row.template.keyColumn,
          attributesText: row.template.attributes
            .map((a) => `${a.column}=${a.name}${a.datatype ? `=${a.datatype}` : ''}`)
            .join('\n'),
          relationsText: row.template.relations
            .map((r) => `${r.column}=${r.name}=${r.targetClass}`)
            .join('\n'),
          sampleText: '',
        }))
      );
      setGlossary(
        Object.entries(pkg.glossary ?? {}).map(([key, value]) => ({ key, value }))
      );
      setNotice(t('ontology.inferred'));
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  /**
   * **直接摄取一份表格** —— **不建模板包**，映射**仍由 agent 推断**（不按列名猜）。
   *
   * ⚠️ 「模板包不是必要的，没有模板包也应该支持用户任意格式的表格」⇒ ⇒
   * 这一格**不要求**用户先有模板包：服务端按默认规则（**类＝表名、键＝第一列、
   * 键列／属性／关系**）推断映射 ⇒ ⇒ **直接**把事实写进海马体。
   *
   * ⚠️ 这一发**真写事实** ⇒ ⇒ 界面上是**两段式确认**（按钮先武装）。
   */
  const ingestDirect = async (file: File) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setDirectResult(null);
    try {
      const base64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      const outcome = await ontologyClient.ingestSpreadsheetDirect(
        {
          name: file.name,
          mediaType: file.type || 'application/octet-stream',
          base64,
        },
        tenant.trim(),
      );
      setDirectResult(outcome);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Layers className="h-5 w-5" />
          {t('ontology.title')}
        </h1>
        <p className="text-sm text-muted-foreground">{t('ontology.subtitle')}</p>
      </header>

      {/* ⚠️ **「本体浏览器」在模板编辑器上面**（2026-12-03 吸收：此前的
          「我的本体」只读摘要是浏览器的子集 ⇒ ⇒ 不留第二张查看皮）：
          事实先看、定义后看 ⇒ ⇒ 在一屏里 ⇒ ⇒ 不用在两个地方找。 */}
      <OntologyBrowserSection />

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-md border border-border bg-muted p-3 text-sm">{notice}</div>
      ) : null}

      <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            {t('ontology.tenant')}
            <input
              className={inputClass}
              value={tenant}
              onChange={(e) => setTenantOverride(e.target.value)}
              placeholder="default"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('ontology.templateId')}
            <input
              className={inputClass}
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              placeholder="my_ontology"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('ontology.version')}
            <input
              className={inputClass}
              type="number"
              min={1}
              value={version}
              onChange={(e) => setVersion(Math.max(1, Number(e.target.value) || 1))}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void save()} disabled={busy}>
            <Save className="mr-2 h-4 w-4" />
            {t('ontology.save')}
          </Button>
          <Button onClick={() => void dryRun()} disabled={busy}>
            <FlaskConical className="mr-2 h-4 w-4" />
            {t('ontology.dryRun')}
          </Button>
          <Button onClick={() => void refresh()} disabled={busy}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {t('ontology.refresh')}
          </Button>
          {/*
            ⚠️ 摄取**真写事实**（不是试运行）⇒ ⇒ **两段式确认**：
            第一次点只武装（按钮变「确认摄取？」），第二次点才真发。
            ⇒ ⇒ 误触一次不会把事实写进海马体。
          */}
          <Button
            variant={ingestArmed ? 'destructive' : 'outline'}
            onClick={() => {
              if (!ingestArmed) {
                setIngestArmed(true);
                return;
              }
              setIngestArmed(false);
              void ingest();
            }}
            disabled={busy}
          >
            <Database className="mr-2 h-4 w-4" />
            {ingestArmed ? t('ontology.ingestConfirm') : t('ontology.ingest')}
          </Button>
        </div>
        {/*
          ⚠️ **选文件 ≠ 立刻动作** —— 选完只**存着** ⇒ ⇒ 旁边两个动作自己挑。
          ⚠️ 以前是「选中就推断」⇒ ⇒ 一不留神就把一份文件送去要 LLM ⇒ ⇒
          ⇒ 现在**两个动作分开**：
            · 「从表格推断」⇒ ⇒ **不写任何事实**（只拿建议回填表单）；
            · 「直接摄取」⇒ ⇒ **真写事实** ⇒ ⇒ **两段式确认**。
          ⚠️ 换文件 ⇒ ⇒ **武装失效**（免得对着 A 的确认去摄 B）。
        */}
        <div className="flex flex-col gap-2">
          <span className="text-sm">{t('ontology.tableFile')}</span>
          <input
            className="text-sm"
            type="file"
            accept=".xlsx,.xlsm,.xls,.csv"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              setPickedFile(file);
              setDirectArmed(false);
            }}
          />
          {pickedFile ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">{pickedFile.name}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void infer(pickedFile)}
                disabled={busy}
              >
                <Sparkles className="mr-2 h-4 w-4" />
                {t('ontology.inferFromTable')}
              </Button>
              <Button
                variant={directArmed ? 'destructive' : 'outline'}
                size="sm"
                onClick={() => {
                  if (!directArmed) {
                    setDirectArmed(true);
                    return;
                  }
                  setDirectArmed(false);
                  void ingestDirect(pickedFile);
                }}
                disabled={busy}
              >
                <Upload className="mr-2 h-4 w-4" />
                {directArmed ? t('ontology.directConfirm') : t('ontology.directIngest')}
              </Button>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">{t('ontology.directHint')}</p>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">{t('ontology.classes')}</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setClasses((xs) => [...xs, { id: '' }])}
          >
            <Plus className="mr-1 h-3 w-3" />
            {t('ontology.add')}
          </Button>
        </div>
        {classes.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input
              className={inputClass}
              style={{ maxWidth: 220 }}
              value={row.id}
              placeholder="id"
              onChange={(e) =>
                setClasses((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, id: e.target.value } : x))
                )
              }
            />
            <input
              className={inputClass}
              style={{ maxWidth: 220 }}
              value={row.label ?? ''}
              placeholder="label"
              onChange={(e) =>
                setClasses((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, label: e.target.value } : x))
                )
              }
            />
            <input
              className={inputClass}
              style={{ maxWidth: 220 }}
              value={row.parent ?? ''}
              placeholder="parent"
              onChange={(e) =>
                setClasses((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, parent: e.target.value } : x))
                )
              }
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setClasses((xs) => xs.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">{t('ontology.relationTypes')}</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRelationTypes((xs) => [...xs, { id: '' }])}
          >
            <Plus className="mr-1 h-3 w-3" />
            {t('ontology.add')}
          </Button>
        </div>
        {relationTypes.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input
              className={inputClass}
              style={{ maxWidth: 200 }}
              value={row.id}
              placeholder="id"
              onChange={(e) =>
                setRelationTypes((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, id: e.target.value } : x))
                )
              }
            />
            <input
              className={inputClass}
              style={{ maxWidth: 160 }}
              value={row.domain ?? ''}
              placeholder="domain"
              onChange={(e) =>
                setRelationTypes((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, domain: e.target.value } : x))
                )
              }
            />
            <input
              className={inputClass}
              style={{ maxWidth: 160 }}
              value={row.range ?? ''}
              placeholder="range"
              onChange={(e) =>
                setRelationTypes((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, range: e.target.value } : x))
                )
              }
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setRelationTypes((xs) => xs.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">{t('ontology.attributeTypes')}</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAttributeTypes((xs) => [...xs, { id: '' }])}
          >
            <Plus className="mr-1 h-3 w-3" />
            {t('ontology.add')}
          </Button>
        </div>
        {attributeTypes.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input
              className={inputClass}
              style={{ maxWidth: 220 }}
              value={row.id}
              placeholder="id"
              onChange={(e) =>
                setAttributeTypes((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, id: e.target.value } : x))
                )
              }
            />
            <NativeSelect
              className={inputClass}
              style={{ maxWidth: 160 }}
              value={row.datatype ?? ''}
              onChange={(e) =>
                setAttributeTypes((xs) =>
                  xs.map((x, i) =>
                    i === index
                      ? {
                          ...x,
                          datatype: e.target.value
                            ? (e.target.value as LiteralType)
                            : undefined,
                        }
                      : x
                  )
                )
              }
            >
              <option value="">{t('ontology.datatypeAuto')}</option>
              <option value="string">{t('ontology.typeString')}</option>
              <option value="number">{t('ontology.typeNumber')}</option>
              <option value="bool">{t('ontology.typeBool')}</option>
              <option value="date">{t('ontology.typeDate')}</option>
            </NativeSelect>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAttributeTypes((xs) => xs.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">{t('ontology.tables')}</h2>
          <Button variant="outline" size="sm" onClick={() => setTables((xs) => [...xs, emptyTable()])}>
            <Plus className="mr-1 h-3 w-3" />
            {t('ontology.add')}
          </Button>
        </div>
        {tables.map((row, index) => (
          <div key={index} className="flex flex-col gap-2 rounded-md border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={inputClass}
                style={{ maxWidth: 200 }}
                value={row.table}
                placeholder={t('ontology.tableName')}
                onChange={(e) =>
                  setTables((xs) =>
                    xs.map((x, i) => (i === index ? { ...x, table: e.target.value } : x))
                  )
                }
              />
              <input
                className={inputClass}
                style={{ maxWidth: 200 }}
                value={row.className}
                placeholder={t('ontology.className')}
                onChange={(e) =>
                  setTables((xs) =>
                    xs.map((x, i) => (i === index ? { ...x, className: e.target.value } : x))
                  )
                }
              />
              <input
                className={inputClass}
                style={{ maxWidth: 200 }}
                value={row.keyColumn}
                placeholder={t('ontology.keyColumn')}
                onChange={(e) =>
                  setTables((xs) =>
                    xs.map((x, i) => (i === index ? { ...x, keyColumn: e.target.value } : x))
                  )
                }
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setTables((xs) => xs.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <textarea
              className={inputClass}
              rows={2}
              value={row.attributesText}
              placeholder={t('ontology.attributesHint')}
              onChange={(e) =>
                setTables((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, attributesText: e.target.value } : x))
                )
              }
            />
            <textarea
              className={inputClass}
              rows={2}
              value={row.relationsText}
              placeholder={t('ontology.relationsHint')}
              onChange={(e) =>
                setTables((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, relationsText: e.target.value } : x))
                )
              }
            />
            <textarea
              className={inputClass}
              rows={3}
              value={row.sampleText}
              placeholder={t('ontology.sampleHint')}
              onChange={(e) =>
                setTables((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, sampleText: e.target.value } : x))
                )
              }
            />
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">{t('ontology.glossary')}</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setGlossary((xs) => [...xs, { key: '', value: '' }])}
          >
            <Plus className="mr-1 h-3 w-3" />
            {t('ontology.add')}
          </Button>
        </div>
        {glossary.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input
              className={inputClass}
              style={{ maxWidth: 220 }}
              value={row.key}
              placeholder={t('ontology.glossaryKey')}
              onChange={(e) =>
                setGlossary((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, key: e.target.value } : x))
                )
              }
            />
            <input
              className={inputClass}
              style={{ maxWidth: 320 }}
              value={row.value}
              placeholder={t('ontology.glossaryValue')}
              onChange={(e) =>
                setGlossary((xs) =>
                  xs.map((x, i) => (i === index ? { ...x, value: e.target.value } : x))
                )
              }
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setGlossary((xs) => xs.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <h2 className="text-sm font-medium">{t('ontology.list')}</h2>
        {summaries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('ontology.empty')}</p>
        ) : (
          summaries.map((s) => (
            <button
              key={s.id}
              type="button"
              className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-muted"
              onClick={() => void load(s.id)}
            >
              <span>{s.id}</span>
              <span className="text-xs text-muted-foreground">
                {`v${s.version} · ${t('ontology.classesCount')} ${s.classes} · ${t('ontology.tablesCount')} ${s.tables}`}
              </span>
            </button>
          ))
        )}
      </section>

      {directResult ? (
        <section className="flex flex-col gap-2 rounded-lg border border-border p-4">
          <h2 className="text-sm font-medium">{t('ontology.directReport')}</h2>
          <p className="text-sm">
            {t('ontology.added')}{' '}
            {directResult.tables.reduce((sum, r) => sum + r.added, 0)}
            {' · '}
            {t('ontology.duplicates')}{' '}
            {directResult.tables.reduce((sum, r) => sum + r.duplicatesSkipped, 0)}
            {' · '}
            {t('ontology.outranked')}{' '}
            {directResult.tables.reduce((sum, r) => sum + r.outrankedSkipped, 0)}
          </p>
          {directResult.tables.map((r, i) => (
            <p key={i} className="text-xs text-muted-foreground">
              {r.report.entities} {t('ontology.entities')} · {r.report.triples}{' '}
              {t('ontology.triples')}
            </p>
          ))}
          {directResult.package?.tables?.length ? (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium">{t('ontology.directMapping')}</span>
              {directResult.package.tables.map((row) => (
                <p key={row.table} className="text-xs text-muted-foreground">
                  {t('ontology.directMappingLine', {
                    table: row.table,
                    cls: row.template.class,
                    keyColumn: t('ontology.keyColumn'),
                    key: row.template.keyColumn,
                  })}
                </p>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {ingestResult ? (
        <section className="flex flex-col gap-2 rounded-lg border border-border p-4">
          <h2 className="text-sm font-medium">{t('ontology.ingestReport')}</h2>
          <p className="text-sm">
            {t('ontology.added')} {ingestResult.tables.reduce((sum, r) => sum + r.added, 0)}
            {' · '}
            {t('ontology.duplicates')} {ingestResult.tables.reduce((sum, r) => sum + r.duplicatesSkipped, 0)}
            {' · '}
            {t('ontology.outranked')} {ingestResult.tables.reduce((sum, r) => sum + r.outrankedSkipped, 0)}
          </p>
          {ingestResult.tables.map((r, i) => (
            <p key={i} className="text-xs text-muted-foreground">
              {r.report.entities} {t('ontology.entities')} · {r.report.triples} {t('ontology.triples')}
            </p>
          ))}
        </section>
      ) : null}

      {report ? (
        <section className="flex flex-col gap-2 rounded-lg border border-border p-4">
          <h2 className="text-sm font-medium">{t('ontology.dryRunReport')}</h2>
          <p className="text-sm">
            {t('ontology.wouldAdd')} {report.totalWouldAdd} · {t('ontology.wouldSkip')}{' '}
            {report.totalWouldSkipDuplicates} · {t('ontology.wouldOutrank')}{' '}
            {report.totalWouldSkipOutranked}
          </p>
          {report.unresolvedRelations.length > 0 ? (
            <p className="text-sm text-destructive">
              {t('ontology.unresolved')}: {report.unresolvedRelations.join(', ')}
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
