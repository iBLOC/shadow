/**
 * 「我的本体」那一段（桌面端 · 2026-11-24）。
 *
 * ## 它是什么
 *
 * ⚠️ 服务端那一半已经落地：用户说出的明确事实 ⇒ ⇒ 落成**一条本体三元组**
 * （主体＝`user:{租户}`）⇒ ⇒ 且**属性不存在就新增**（schema 里多出一条）。
 * ⇒ ⇒ 但**本体那张脸此前只有编辑器**（模板包）⇒ ⇒ 事实落了**没人看见**⇒ ⇒
 * ⇒ 「用户的模型已经变成内置本体模型」这句话**只对盘上成立**。
 *
 * ⇒ ⇒ 这一段摆两样东西：
 *
 * ❶ **我的模型** —— 用户实体（`user:{租户}`）**身上的属性**（姓名／生日／
 * 爱好…）⇒ ⇒ 那是「用户自己那些模型」。
 *
 * ❷ **本体模型** —— schema 里的**类／关系类型／属性类型** **＋ 它们的出处**
 * （`builtin` 内置 ／ `taught` 用户新增 ／ `imported` 外部导入）⇒ ⇒ ⇒
 * 那一栏**就是**用户说的「内置本体模型 ＋ 用户新增的模型」。
 *
 * ## ⚠️ 出厂那一层是**通用骨架**，不是一份具体属性清单（2026-11-24）
 *
 * ⚠️ 「记忆应该是通用的，『爱好』我只是举个例子」⇒ ⇒ 出厂给的是**容器**
 * （类：人／组织／地点／事件／设备；关系类型：位于／属于／参与／关联）
 * ⇒ ⇒ 用户教的具体属性（姓名／爱好／职业…）**一律**是「用户新增」
 * ⇒ ⇒ **那一栏接纳任何词**。
 *
 * ## 三态（**读不到 ≠ 没有**）
 *
 * ⚠️ 本仓的纪律：请求失败**不许**画成「还没有」⇒ ⇒ 两边**分开说**。
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ontologyClient,
  type OntologySchemaEntry,
  type OntologySchemaView,
  type OntologyTriple,
} from '../../lib/ontologyClient';
import { useIdentityStore } from '../../stores/identityStore';

/**
 * 三元组对象端的**人话**（tagged union ⇒ ⇒ 必须**按 kind 分派**再取字段
 * ⇒ ⇒ 直接取 `id`／`value` 会被 TS 判成"属性不存在"）。
 */
function objectText(object: OntologyTriple['object']): string {
  return object.kind === 'literal' ? object.value : object.id;
}

interface Facts {
  schema: OntologySchemaView;
  triples: OntologyTriple[];
}

/** schema 的一格 → 排好序的 `[id, entry]` 列表（三张表同形状）。 */
function sortedEntries(
  entries: Record<string, OntologySchemaEntry> | undefined,
): [string, OntologySchemaEntry][] {
  return Object.entries(entries ?? {}).sort(([a], [b]) => a.localeCompare(b));
}

export function OntologyFactsSection() {
  const { t } = useTranslation();
  const [facts, setFacts] = useState<Facts | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ⚠️ **租户是异步到的** —— 身份（`GET /shadow/v1/identity`）解析完才知道
  // 落在哪个桶 ⇒ ⇒ 面板必须**等它**，而且**它到了要重取**（原来不等 ⇒ ⇒ 一次
  // 假失败就永久停在「读不到」⇒ ⇒ 桌面端的「内置」那一栏从来没有成立过）。
  const identityResolved = useIdentityStore((s) => s.resolved);
  const identityTenant = useIdentityStore((s) => s.tenantId);

  useEffect(() => {
    // ⚠️ **租户还没定 ⇒ ⇒ 先不发请求** —— 发了也是「本体面要一个租户」那种
    // **假失败** ⇒ ⇒ 等身份解析完再取。
    if (!identityResolved || !identityTenant.trim()) return;
    let alive = true;
    (async () => {
      try {
        // ⚠️ **两条都要**：schema（哪些类型存在）＋ triples（用户的事实）。
        // 一条失败就整体失败 ⇒ ⇒ 「读不到」那句话是**真的**读不到。
        const [schema, triples] = await Promise.all([
          ontologyClient.getSchema(),
          ontologyClient.listTriples(),
        ]);
        if (!alive) return;
        // ⚠️ 成功时**顺手把旧的错误抹掉** —— 否则上一轮的错误一直挂在最前
        // 面 ⇒ ⇒ 新的读数明明到了，屏上还是「读不到」。
        setError(null);
        setFacts({ schema, triples });
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [identityResolved, identityTenant]);

  if (error) {
    return (
      <section className="flex flex-col gap-2 rounded-lg border border-border p-4">
        <h2 className="text-sm font-semibold">{t('ontology.factsTitle')}</h2>
        <p className="text-sm text-destructive">
          {t('ontology.factsUnreadable')}: {error}
        </p>
      </section>
    );
  }

  if (!facts) {
    return (
      <section className="flex flex-col gap-2 rounded-lg border border-border p-4">
        <h2 className="text-sm font-semibold">{t('ontology.factsTitle')}</h2>
        <p className="text-sm text-muted-foreground">…</p>
      </section>
    );
  }

  const tenant = ontologyClient.currentTenant();
  const mine = facts.triples.filter((x) => x.subject === `user:${tenant}`);
  // ⚠️ **本体模型那一栏是三类**：类／关系类型／属性类型 ⇒ ⇒ 出厂骨架那几格
  // （类＋关系）与用户教的那几格（属性）**在界面上分得开**。
  const classes = sortedEntries(facts.schema.classes);
  const relations = sortedEntries(facts.schema.relations);
  const attributes = sortedEntries(facts.schema.attributes);
  const schemaCount = classes.length + relations.length + attributes.length;

  if (mine.length === 0 && schemaCount === 0) {
    return (
      <section className="flex flex-col gap-2 rounded-lg border border-border p-4">
        <h2 className="text-sm font-semibold">{t('ontology.factsTitle')}</h2>
        <p className="text-sm text-muted-foreground">{t('ontology.factsEmpty')}</p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <h2 className="text-sm font-semibold">{t('ontology.factsTitle')}</h2>

      {mine.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-medium text-muted-foreground">
            {t('ontology.factsMine')}
          </h3>
          {mine.map((x) => (
            <div key={`${x.predicate}-${objectText(x.object)}`} className="flex gap-2 text-sm">
              <span className="min-w-24 text-muted-foreground">{x.predicate}</span>
              <span>{objectText(x.object)}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('ontology.factsSchema')}
        </h3>
        {schemaCount === 0 ? (
          <p className="text-sm text-muted-foreground">{t('ontology.factsSchemaEmpty')}</p>
        ) : (
          <>
            <SchemaGroup title={t('ontology.factsKindClass')} rows={classes} />
            <SchemaGroup title={t('ontology.factsKindRelation')} rows={relations} />
            <SchemaGroup title={t('ontology.factsKindAttribute')} rows={attributes} />
          </>
        )}
      </div>
    </section>
  );
}

/** 一组 schema 条目（类／关系类型／属性类型）—— **出处要看得见**。 */
function SchemaGroup({
  title,
  rows,
}: {
  title: string;
  rows: [string, OntologySchemaEntry][];
}) {
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-xs text-muted-foreground">{title}</h4>
      {rows.map(([id, entry]) => (
        <AttributeRow key={id} id={id} entry={entry} />
      ))}
    </div>
  );
}

/** schema 里的一行 —— **出处要看得见**（内置 vs 用户新增）。 */
function AttributeRow({ id, entry }: { id: string; entry: OntologySchemaEntry }) {
  const { t } = useTranslation();
  const source = entry.source?.kind ?? '';
  return (
    <div className="flex gap-2 text-sm">
      <span className="min-w-24 text-muted-foreground">{entry.label || id}</span>
      <span className="text-xs text-muted-foreground">
        {id} · {sourceLabel(t, source)}
      </span>
    </div>
  );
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
