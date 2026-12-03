/**
 * 「本体浏览器」那一段（桌面端 · 2026-12-03）。
 *
 * ## 它是什么
 *
 * 本体网络里**结构与数据**的**通用**查看面（结构 ／ 数据 ／ SQL 三面）。
 * 「记账」那一刀把账目写成了本体三元组 ⇒ ⇒ 数据都在本体里，可看的面却是
 * **按场景一页一页地长**。用户裁定：**专门页面没必要** —— 本体网络就是
 * 原数据 ⇒ ⇒ 一面通用查看器看**任何**写进本体的东西，此后新场景只需要
 * 新谓词，浏览面零新增。它吸收了此前那个只读摘要（OntologyFactsSection
 * ——「我的模型 ＋ 本体模型」），能力是它的严格超集（「我的模型」＝
 * 数据面里那枚 subject 预设）。
 *
 * ## 三态（**读不到 ≠ 没有**）
 *
 * ⚠️ 本仓的纪律：请求失败**不许**画成「还没有」⇒ ⇒ 两边**分开说**。
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ontologyClient,
  type OntologyEntityView,
  type OntologyQueryResult,
  type OntologySchemaEntry,
  type OntologySchemaView,
  type OntologyTriple,
} from '../../lib/ontologyClient';
import { useIdentityStore } from '../../stores/identityStore';

/** 每页拉多少条（请求 `+1` 条用来判「还有下一页」）。 */
const PAGE_SIZE = 50;

type BrowserTab = 'structure' | 'data' | 'query';

/** 三元组对象端的**人话**（tagged union ⇒ 必须**按 kind 分派**再取字段）。 */
function objectText(object: OntologyTriple['object']): string {
  return object.kind === 'literal' ? object.value : object.id;
}

function sourceLabel(
  t: (key: string) => string,
  kind: string,
): string {
  switch (kind) {
    case 'taught':
      return t('ontology.factsSourceTaught');
    case 'imported':
      return t('ontology.factsSourceImported');
    case 'builtin':
      return t('ontology.factsSourceBuiltin');
    default:
      return kind;
  }
}

/** schema 的一格 → 排好序的 `[id, entry]` 列表（三张表同形状）。 */
function sortedEntries(
  entries: Record<string, OntologySchemaEntry> | undefined
): [string, OntologySchemaEntry][] {
  return Object.entries(entries ?? {}).sort(([a], [b]) => a.localeCompare(b));
}

export function OntologyBrowserSection() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<BrowserTab>('structure');
  // ⚠️ **租户是异步到的** —— 身份解析完才知道落在哪个桶（与 facts 段同一格）。
  const identityResolved = useIdentityStore((s) => s.resolved);
  const identityTenant = useIdentityStore((s) => s.tenantId);

  if (!identityResolved || !identityTenant.trim()) {
    return (
      <section className="flex flex-col gap-2 rounded-lg border border-border p-4">
        <h2 className="text-sm font-semibold">{t('ontology.browser.title')}</h2>
        <p className="text-sm text-muted-foreground">…</p>
      </section>
    );
  }

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-border p-4"
      data-testid="ontology-browser"
    >
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold">{t('ontology.browser.title')}</h2>
        <div className="ml-auto flex gap-1">
          {(
            [
              ['structure', t('ontology.browser.tabStructure')],
              ['data', t('ontology.browser.tabData')],
              ['query', t('ontology.browser.tabQuery')],
            ] as [BrowserTab, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              data-testid={`ontology-browser-tab-${value}`}
              onClick={() => setTab(value)}
              className={
                tab === value
                  ? 'rounded-md border border-primary bg-primary/10 px-3 py-1 text-xs font-medium'
                  : 'rounded-md border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted'
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'structure' ? <StructureView /> : null}
      {tab === 'data' ? <DataView /> : null}
      {tab === 'query' ? <QueryView /> : null}
    </section>
  );
}

// ── 结构 ─────────────────────────────────────────────────────────────

function StructureView() {
  const { t } = useTranslation();
  const [schema, setSchema] = useState<OntologySchemaView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const view = await ontologyClient.getSchema();
        if (!alive) return;
        setError(null);
        setSchema(view);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (error) {
    return <Notice title={t('ontology.factsUnreadable')} detail={error} />;
  }
  if (!schema) {
    return <p className="text-sm text-muted-foreground">…</p>;
  }
  const classes = sortedEntries(schema.classes);
  const relations = sortedEntries(schema.relations);
  const attributes = sortedEntries(schema.attributes);
  if (classes.length + relations.length + attributes.length === 0) {
    return <Notice title={t('ontology.factsEmpty')} detail="" />;
  }
  return (
    <div className="flex flex-col gap-3" data-testid="ontology-browser-structure">
      <SchemaGroup title={t('ontology.factsKindClass')} rows={classes} />
      <SchemaGroup title={t('ontology.factsKindRelation')} rows={relations} />
      <SchemaGroup title={t('ontology.factsKindAttribute')} rows={attributes} />
    </div>
  );
}

function SchemaGroup({
  title,
  rows,
}: {
  title: string;
  rows: [string, OntologySchemaEntry][];
}) {
  const { t } = useTranslation();
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-xs text-muted-foreground">{title}</h3>
      {rows.map(([id, entry]) => {
        const source = entry.source?.kind ?? '';
        return (
          <div key={id} className="flex gap-2 text-sm">
            <span className="min-w-24 text-muted-foreground">
              {entry.label || id}
            </span>
            <span className="text-xs text-muted-foreground">
              {id} · {sourceLabel(t, source)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── 数据 ─────────────────────────────────────────────────────────────

function DataView() {
  const { t } = useTranslation();
  const [subject, setSubject] = useState('');
  const [prefix, setPrefix] = useState('');
  const [rows, setRows] = useState<OntologyTriple[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(
    async (nextOffset: number, append: boolean) => {
      setLoading(true);
      setError(null);
      try {
        // ⚠️ **多拉一条用来判「还有没有下一页」**（回包没有总数）。
        const fetched = await ontologyClient.listTriples({
          subject: subject.trim() || undefined,
          predicatePrefix: prefix.trim() || undefined,
          offset: nextOffset,
          limit: PAGE_SIZE + 1,
        });
        setHasMore(fetched.length > PAGE_SIZE);
        const page = fetched.slice(0, PAGE_SIZE);
        setRows((prev) =>
          append && prev ? [...prev, ...page] : page
        );
        setOffset(nextOffset);
        setLoading(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setLoading(false);
        if (!append) setRows(null);
      }
    },
    [subject, prefix]
  );

  const tenant = ontologyClient.currentTenant();

  // ⚠️ **进面即拉第一页** —— 数据面不许让用户面对一块空白（那长得像
  // 「没有数据」）；过滤条件变了之后仍由「查询」按钮显式触发。
  useEffect(() => {
    void load(0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col gap-3" data-testid="ontology-browser-data">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={t('ontology.browser.subjectHint')}
          data-testid="ontology-browser-subject"
          className="h-8 w-56 rounded-md border border-border bg-transparent px-2 text-sm"
        />
        <input
          value={prefix}
          onChange={(e) => setPrefix(e.target.value)}
          placeholder={t('ontology.browser.prefixHint')}
          data-testid="ontology-browser-prefix"
          className="h-8 w-56 rounded-md border border-border bg-transparent px-2 text-sm"
        />
        <button
          type="button"
          data-testid="ontology-browser-apply"
          onClick={() => load(0, false)}
          disabled={loading}
          className="rounded-md border border-primary px-3 py-1 text-xs font-medium hover:bg-primary/10"
        >
          {t('ontology.browser.apply')}
        </button>
        <button
          type="button"
          data-testid="ontology-browser-my-model"
          onClick={() => {
            setSubject(`user:${tenant}`);
            setPrefix('');
          }}
          className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted"
        >
          {t('ontology.factsMine')}
        </button>
      </div>
      {error ? <Notice title={t('ontology.factsUnreadable')} detail={error} /> : null}
      {!error && rows === null ? (
        <p className="text-sm text-muted-foreground">…</p>
      ) : null}
      {!error && rows !== null && rows.length === 0 ? (
        <Notice title={t('ontology.browser.empty')} detail="" />
      ) : null}
      {!error && rows !== null && rows.length > 0 ? (
        <div className="flex flex-col gap-1">
          {rows.map((triple) => (
            <button
              key={triple.id}
              type="button"
              onClick={() => setSelected(triple.subject)}
              data-testid="ontology-browser-row"
              className="flex items-baseline gap-2 rounded-md border border-border px-2 py-1 text-left text-sm hover:bg-muted"
            >
              <span className="min-w-48 text-muted-foreground">
                {triple.subject} · {triple.predicate}
              </span>
              <span className="flex-1 truncate">{objectText(triple.object)}</span>
              <span className="text-xs text-muted-foreground">
                {sourceLabel(t, triple.source?.kind ?? '')}
              </span>
            </button>
          ))}
          {hasMore ? (
            <button
              type="button"
              data-testid="ontology-browser-more"
              onClick={() => load(offset + PAGE_SIZE, true)}
              disabled={loading}
              className="self-start rounded-md border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted"
            >
              {t('ontology.browser.loadMore')}
            </button>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t('ontology.browser.truncated')}
            </p>
          )}
        </div>
      ) : null}
      {selected ? (
        <EntityDetail name={selected} onClose={() => setSelected(null)} />
      ) : null}
    </div>
  );
}

/** 实体剖面（类 ＋ 属性 ＋ 关系；点关系往下钻）。 */
function EntityDetail({
  name,
  onClose,
}: {
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState(name);
  const [view, setView] = useState<OntologyEntityView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const fetched = await ontologyClient.getEntity(current);
        if (!alive) return;
        setError(null);
        setView(fetched);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [current]);

  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-border p-3"
      data-testid="ontology-browser-entity"
    >
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">{t('ontology.browser.entityTitle')}</h3>
        <span className="text-xs text-muted-foreground">{current}</span>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto text-xs text-muted-foreground hover:text-foreground"
        >
          ✕
        </button>
      </div>
      {error ? <Notice title={t('ontology.factsUnreadable')} detail={error} /> : null}
      {!error && !view ? <p className="text-sm text-muted-foreground">…</p> : null}
      {!error && view ? (
        <div className="flex flex-col gap-2 text-sm">
          {view.classes.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {view.classes.map((c) => (
                <span
                  key={c}
                  className="rounded-full border border-border px-2 py-0.5 text-xs"
                >
                  {c}
                </span>
              ))}
            </div>
          ) : null}
          {view.attributes.length > 0 ? (
            <div className="flex flex-col gap-1">
              <h4 className="text-xs text-muted-foreground">
                {t('ontology.browser.entityAttributes')}
              </h4>
              {view.attributes.map((a) => (
                <div key={a.id} className="flex gap-2">
                  <span className="min-w-32 text-muted-foreground">{a.predicate}</span>
                  <span>{objectText(a.object)}</span>
                </div>
              ))}
            </div>
          ) : null}
          {view.relations.length > 0 ? (
            <div className="flex flex-col gap-1">
              <h4 className="text-xs text-muted-foreground">
                {t('ontology.browser.entityRelations')}
              </h4>
              {view.relations.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setCurrent(objectText(r.object))}
                  className="flex gap-2 rounded-md px-1 py-0.5 text-left hover:bg-muted"
                >
                  <span className="min-w-32 text-muted-foreground">{r.predicate}</span>
                  <span className="underline">{objectText(r.object)}</span>
                </button>
              ))}
            </div>
          ) : null}
          {view.classes.length === 0 &&
          view.attributes.length === 0 &&
          view.relations.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('ontology.browser.empty')}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ── 查询（SQL）───────────────────────────────────────────────────────

function QueryView() {
  const { t } = useTranslation();
  const [sql, setSql] = useState('');
  const [result, setResult] = useState<OntologyQueryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const out = await ontologyClient.queryOntology(sql);
      setResult(out);
      setLoading(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setResult(null);
      setLoading(false);
    }
  }, [sql]);

  return (
    <div className="flex flex-col gap-2" data-testid="ontology-browser-query">
      <textarea
        value={sql}
        onChange={(e) => setSql(e.target.value)}
        rows={3}
        data-testid="ontology-browser-sql"
        className="rounded-md border border-border bg-transparent p-2 font-mono text-xs"
        placeholder={t('ontology.browser.sqlHint')}
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="ontology-browser-run"
          onClick={run}
          disabled={loading || !sql.trim()}
          className="rounded-md border border-primary px-3 py-1 text-xs font-medium hover:bg-primary/10"
        >
          {t('ontology.browser.sqlRun')}
        </button>
        {result ? (
          <span className="text-xs text-muted-foreground">
            {t('ontology.browser.sqlRows', { count: result.rowCount })}
          </span>
        ) : null}
      </div>
      {error ? <Notice title={t('ontology.factsUnreadable')} detail={error} /> : null}
      {result ? (
        <div className="overflow-auto rounded-md border border-border">
          <table className="w-full text-left text-xs" data-testid="ontology-browser-table">
            <thead className="bg-muted">
              <tr>
                {result.columns.map((c) => (
                  <th key={c} className="px-2 py-1 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i} className="border-t border-border">
                  {row.map((cell, j) => (
                    <td key={j} className="max-w-48 truncate px-2 py-1">
                      {cell ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

/** 三态通知（**读不到 ≠ 没有**：一句话＋原因）。 */
function Notice({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border p-3">
      <p className="text-sm">{title}</p>
      {detail ? (
        <p className="text-xs text-muted-foreground">{detail}</p>
      ) : null}
    </div>
  );
}
