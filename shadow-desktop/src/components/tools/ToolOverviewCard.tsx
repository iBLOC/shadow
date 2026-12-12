import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, RefreshCw, Wrench } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from '../ui';
import {
  telencephalonClient,
  type McpServerRecord,
  type MergedTool,
  type ToolCatalog,
} from '../../lib/telencephalonClient';
import { cn } from '../../lib/utils';

/**
 * 「工具总览」卡 —— **桌面端能力页（/mcp）顶部**那一格。
 *
 * ## 它答什么
 *
 * - **共有多少工具**（注册表那一份 —— 端脑给的，**不是**客户端数的）
 * - **合并后**多少行（同名工具折叠成一行，来源列出全部）
 * - 其中几个**模型看得见**
 * - 用户**关掉**了几个
 *
 * ## 为什么「总数」与「合并后」是两个数
 *
 * ⚠️ ADK 2.0 的 B4：工具清单的**单一真相源 = 端脑注册表** ⇒ ⇒ 客户端
 *    **不许**自己数一遍 ⇒ ⇒ 界面上的每一个数字都来自端脑那张面
 *    ⇒ ⇒ 数出来的那份与盘上那份不会漂 ⇒ ⇒ **失败长得像成功**。
 * ⇒ ⇒ 但「注册表条目数」与「去重后的行数」**本来就是两个数**
 *    ⇒ ⇒ 两个都摆出来 ⇒ ⇒ 界面不会把两者混成一句。
 *
 * ## 开关是真开关
 *
 * - **按工具**：调端脑 `POST /api/telencephalon/admin/tools/toggle`
 *   ⇒ ⇒ 端脑把那个工具从 `exposed_tools()` 里剔掉 ⇒ ⇒ **模型真的看不见它**
 *   ⇒ ⇒ 不是客户端本地的一个布尔。
 * - **按 MCP**：调既有的 `startMcpServer` / `stopMcpServer`
 *   ⇒ ⇒ 那台服务器的工具从注册表里消失 ⇒ ⇒ **工具数真的少**。
 *
 * ⚠️ 这两处**都**改的是**端脑**那份状态 ⇒ ⇒ 下面那份服务器列表
 *    （同一页里的管理区）看到的是**同一份** ⇒ ⇒ 不会两处说法不一样。
 *
 * ## 「读不到」≠「0」
 *
 * ⚠️ 清单读不到 ⇒ ⇒ 这一格**说读不到**（红条）⇒ ⇒ **绝不**画成
 *    「0 个工具」⇒ ⇒ 那会把「没读到」说成「没有」。
 * ⚠️ 启停名单**没读到**（`toggles_loaded === false`）⇒ ⇒ 单独一行提醒
 *    ⇒ ⇒ 开关那一格的当前状态**不可信** ⇒ ⇒ 要说。
 */
export function ToolOverviewCard({
  revision,
  onServersChanged,
}: {
  /**
   * 父页面的「**MCP 世界变了**」计数 —— 变了 ⇒ ⇒ 本卡**重读清单**。
   *
   * ⚠️ **为什么需要它**（2026-12-08 真机实测撞出来的）：
   *    这一页上有**两个**改 MCP 服务器的地方（卡里的「按来源开关」＋
   *    下面那份服务器管理区）⇒ ⇒ 以前**各自**重读自己那份 ⇒ ⇒
   *    「从下面把一台启回来」⇒ ⇒ 下面刷新了、**卡没刷** ⇒ ⇒
   *    卡上仍写着「注册表共 3」⇒ ⇒ 而端脑那张面**已经**是 6 ⇒ ⇒
   *    **两处说法不一样** ⇒ ⇒ **失败长得像成功**（界面说 3 个工具，
   *    模型其实看得见 6 个）⇒ ⇒ 这一格本刀自己写下的「不会两处说法
   *    不一样」当时是**假的**。
   *
   * ⇒ ⇒ 现在：**父页面**是唯一的「变了」信号源 ⇒ ⇒ 它一改 ⇒ ⇒
   *    **两处一起重读** ⇒ ⇒ 说不了两样。
   */
  revision?: number;
  /**
   * 本卡改了一台服务器 ⇒ ⇒ 父页面用它来重读**它自己**那份服务器列表
   * ⇒ ⇒ 反向的那一跳（卡改了 ⇒ ⇒ 下面那份也得跟上）。
   */
  onServersChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [catalog, setCatalog] = useState<ToolCatalog | null>(null);
  const [servers, setServers] = useState<McpServerRecord[] | null>(null);
  /**
   * **服务器清单**读不到吗（与工具清单那一半**分开记**）。
   *
   * ⚠️ 2026-12-08 真机实测撞出来的：服务器清单在**admin 门**后面，而工具
   *    清单是**读门** ⇒ ⇒ 只拿得到读门钥匙时 ⇒ ⇒ 清单那一半**照旧**画着
   *    数字 ⇒ ⇒ 而服务器清单那一半 **401** ⇒ ⇒ 以前 `setServers([])`
   *    ⇒ ⇒ 「按 MCP 开关」那一格**整个没了、而卡面不出一声** ⇒ ⇒
   *    「读不到」被画成「没有」⇒ ⇒ **失败长得像成功**。
   * ⇒ ⇒ 现在**分开记**：读不到 ⇒ ⇒ **出声**（端脑原话带出去）。
   */
  const [serversError, setServersError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /**
   * **读清单失败** —— 与「动作失败」**分开记**（两件事、两句话）。
   *
   * ⚠️ 2026-12-08 真浏览器实测撞出来的：以前这两件事**共用一把** `error`
   *    ⇒ ⇒ 开关失败时界面说的是「**工具清单读不到**」⇒ ⇒ 而真相是
   *    「**这次改动没生效**」⇒ ⇒ 清单那四个数**明明照旧**（读得到）⇒ ⇒
   *    ⇒ ⇒ **失败长得像另一个失败** ⇒ ⇒ 用户会去查「为什么清单读不到」，
   *    而病根是「写门要 admin，你手里只有读门钥匙」⇒ ⇒ ⇒
   *    ⇒ ⇒ 纪律：**失败要说得是**那一件事**。
   */
  const [loadError, setLoadError] = useState<string | null>(null);
  /**
   * **动作失败**（开关／启停）—— 说的是「这次改动没生效」，
   * **不是**「清单读不到」。
   */
  const [actionError, setActionError] = useState<string | null>(null);
  /** 正在改的那个（裸名或服务器名）—— 防连点。 */
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setActionError(null);
    try {
      // ⚠️ 清单是**必须**的；服务器清单是**可选**的（读不到 ⇒ ⇒ 只是
      //    没有「按 MCP 开关」那一格，工具清单照样说话）。
      const tools = await telencephalonClient.listTools();
      setCatalog(tools);
      try {
        const list = await telencephalonClient.listMcpServers();
        setServers(list.servers ?? []);
        setServersError(null);
      } catch (e) {
        // ⚠️ **读不到 ≠ 没有** ⇒ ⇒ 出声（端脑原话带出去）⇒ ⇒
        //    不许静悄悄地 `setServers([])` ⇒ ⇒ 那一格「消失」会被读成
        //    「这台大脑一台 MCP 服务器都没有」⇒ ⇒ 那是**另一件事**。
        setServers([]);
        setServersError(e instanceof Error ? e.message : String(e));
      }
    } catch (e) {
      // ⚠️ 读不到 ⇒ ⇒ **不说**「0 个工具」⇒ ⇒ 把读数置空 ＋ 出错。
      setCatalog(null);
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // ⚠️ `revision` 变了 ⇒ ⇒ 父页面那边动过 MCP 世界 ⇒ ⇒ 本卡重读
    //    （⇒ ⇒ 卡与下面那份列表**不可能**说两样）。
  }, [load, revision]);

  /** 服务器名 → 记录（按 MCP 服务器**名**认，不是 id —— 清单里给的是名）。 */
  const serverByName = useMemo(() => {
    const map = new Map<string, McpServerRecord>();
    for (const s of servers ?? []) map.set(s.name, s);
    return map;
  }, [servers]);

  /** 这一行里的**来源**（哪些是 MCP 服务器 ⇒ ⇒ 可以整台开关）。 */
  const sourcesOf = useCallback(
    (row: MergedTool): Array<{ name: string; server: McpServerRecord | null }> =>
      row.names.map((full) => {
        const parts = full.split(':');
        // ⚠️ `mcp:<server>:<tool>` 是**三段**形状 ⇒ ⇒ 第二段是服务器名；
        //    两段（`web:<tool>`）是**内置那一族** ⇒ ⇒ 没有服务器可开关。
        if (parts.length < 3) return { name: full.split(':')[0], server: null };
        const name = parts[1];
        return { name, server: serverByName.get(name) ?? null };
      }),
    [serverByName],
  );

  const toggleTool = async (row: MergedTool) => {
    setBusy(row.bare_name);
    setActionError(null);
    try {
      await telencephalonClient.setToolToggle(row.bare_name, !row.enabled);
      // ⚠️ **重读** ⇒ ⇒ 那一格显示的是**端脑现在说的**，不是本地推的。
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const toggleServer = async (name: string, server: McpServerRecord) => {
    setBusy(name);
    setActionError(null);
    try {
      if (server.state === 'running') await telencephalonClient.stopMcpServer(server.id);
      else await telencephalonClient.startMcpServer(server.id);
      // ⚠️ 停/启一台 ⇒ ⇒ **两处**都得重读：
      //    ① 清单（那台的工具进／出了注册表）—— 这一格；
      //    ② 下面那份服务器列表（那台的状态变了）—— 父页面。
      //    ⇒ ⇒ 父页面在 ⇒ ⇒ **由它统一重读**（一次变更 ⇒ ⇒ 两处一起刷新
      //    ⇒ ⇒ 不会一边新一边旧）；父页面不在（这张卡单独用）⇒ ⇒ 本卡自己重读。
      if (onServersChanged) onServersChanged();
      else await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card variant="solid">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Wrench size={18} />
              {t('tools.title')}
            </CardTitle>
            <CardDescription>{t('tools.subtitle')}</CardDescription>
          </div>
          <Button variant="ghost" size="sm" icon={<RefreshCw size={16} />} loading={loading} onClick={() => void load()}>
            {t('common.refresh')}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {loadError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-500"
          >
            <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
            <span>
              {t('tools.loadFailed')}
              <span className="ml-1 font-mono text-xs">{loadError}</span>
            </span>
          </div>
        )}

        {/* ⚠️ **动作失败** ⇒ ⇒ **单独一行、单独一句** ⇒ ⇒ 不许拿「清单读不到」
            顶替（2026-12-08 真浏览器实测撞出来的）⇒ ⇒ 清单那四个数**照旧**
            ⇒ ⇒ 而失败的是**这一次改动** ⇒ ⇒ 两件事**分开说**。 */}
        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-500"
          >
            <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
            <span>
              {t('tools.actionFailed')}
              <span className="ml-1 font-mono text-xs">{actionError}</span>
            </span>
          </div>
        )}

        {catalog === null ? (
          <p className="text-sm text-muted-foreground">{loading ? `${t('common.loading')}...` : t('tools.loadFailed')}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label={t('tools.total')} value={catalog.count} testId="tools.total" />
              <Stat label={t('tools.merged')} value={catalog.merged_count} testId="tools.merged" />
              <Stat label={t('tools.exposed')} value={catalog.exposed_count} testId="tools.exposed" />
              <Stat label={t('tools.disabled')} value={catalog.disabled_count} testId="tools.disabled" />
            </div>

            {!catalog.toggles_loaded && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-sm text-amber-600"
              >
                <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                <span>{t('tools.togglesUnread')}</span>
              </div>
            )}

            {/* ⚠️ **服务器清单读不到** ⇒ ⇒ 「按 MCP 开关」那一格**不可用**
                ⇒ ⇒ 必须**说出来**（端脑原话带出去）⇒ ⇒ 不许让那一格
                **静悄悄地消失** ⇒ ⇒ 消失会被读成「这台大脑没有 MCP 服务器」。 */}
            {serversError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-sm text-amber-600"
              >
                <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                <span>
                  {t('tools.serversUnread')}
                  <span className="ml-1 font-mono text-xs">{serversError}</span>
                </span>
              </div>
            )}

            {catalog.merged.length === 0 ? (
              <EmptyState icon={<Wrench size={40} />} title={t('tools.noTools')} size="sm" className="py-8" />
            ) : (
              <div className="overflow-hidden rounded-md border border-border">
                <div className="flex items-center gap-2 border-b border-border bg-muted px-3 py-2 text-xs font-medium text-muted-foreground">
                  <span>{t('tools.mergedHint')}</span>
                </div>
                <ul className="divide-y divide-border text-sm">
                  {catalog.merged.map((row) => (
                    <li key={row.bare_name} className="flex flex-wrap items-center gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <code className="font-mono text-foreground">{row.bare_name}</code>
                        {row.description && (
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">{row.description}</p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {sourcesOf(row).map((src) =>
                            src.server ? (
                              <button
                                key={`${row.bare_name}:${src.name}`}
                                type="button"
                                onClick={() => void toggleServer(src.name, src.server!)}
                                disabled={busy !== null}
                                aria-label={`${t('tools.switchServer')}:${src.name}`}
                                className={cn(
                                  'rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors',
                                  src.server.state === 'running'
                                    ? 'border-green-500/30 bg-green-500/10 text-green-600'
                                    : 'border-border text-muted-foreground',
                                )}
                              >
                                {src.name}
                              </button>
                            ) : (
                              <span
                                key={`${row.bare_name}:${src.name}`}
                                className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                              >
                                {src.name}
                              </span>
                            ),
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {row.exposed && <Badge variant="outline">{t('tools.exposedBadge')}</Badge>}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={row.enabled}
                          aria-label={`${t('tools.switchTool')}:${row.bare_name}`}
                          disabled={busy !== null}
                          onClick={() => void toggleTool(row)}
                          className={cn(
                            'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                            row.enabled
                              ? 'border-green-500/30 bg-green-500/10 text-green-600'
                              : 'border-border bg-muted text-muted-foreground',
                          )}
                        >
                          {row.enabled ? t('tools.toolEnabled') : t('tools.toolDisabled')}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, testId }: { label: string; value: number; testId: string }) {
  return (
    <div className="rounded-md border border-border bg-muted/40 px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold" data-testid={testId}>
        {value}
      </div>
    </div>
  );
}
