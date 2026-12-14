/**
 * 「局域网大脑共享」卡片 —— 第 0 刀地基的设置面。
 *
 * ## 它回答用户什么问题
 *
 * 「这台机器现在**在不在**局域网里共享？共享给谁？」
 *
 * ## ⚠️ 三条纪律
 *
 * ❶ **默认关** —— 共享不开 ⇒ 不自报、局域网里看不见本机。
 * ❷ **用户不许手输网段** —— SSID 与网段由系统自动识别，白名单由系统**自动建议**；
 *    用户要做的只是点一下「加入白名单」。
 * ❸ **降级要说白** —— 读不到 Wi-Fi 名称时，界面必须说「只能按网段判定」，
 *    不许让用户以为 SSID 那一维还在生效。
 *
 * ⚠️ **本刀不承载任何能力**：共享推理／记忆／文件是第 1–3 刀。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, ShieldCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui';
import { SettingsCard, SettingRow } from './SettingsCard';
import {
  lanSharedAddCurrentPeer,
  lanSharedAuditList,
  lanSharedBrowse,
  lanSharedCapabilities,
  lanSharedList,
  lanSharedPairBegin,
  lanSharedPairClaim,
  lanSharedPairClaims,
  lanSharedPairDecide,
  lanSharedPairList,
  lanSharedPairRevoke,
  lanSharedPeerInfer,
  lanSharedRemove,
  lanSharedSetEnabled,
  lanSharedStatus,
  type LanAuditRow,
  type LanCapabilityCatalog,
  type LanInferResult,
  type LanPairClaim,
  type LanPairClaimResult,
  type LanPairGrant,
  type LanSharedEntry,
  type LanSharedGrants,
  type LanSharedPeer,
  type LanSharedStatus,
} from '../../lib/lanSharedClient';

export function LanSharedCard() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<LanSharedStatus | null>(null);
  const [entries, setEntries] = useState<LanSharedEntry[]>([]);
  const [peers, setPeers] = useState<LanSharedPeer[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* 第 1 刀：提供方（host）面 —— 配对码 · 待确认的认领 · 已建立的配对 */
  const [pairCode, setPairCode] = useState<{
    code: string;
    expiresAt: string;
    ttlSeconds: number;
    startedAt: number;
  } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [claims, setClaims] = useState<LanPairClaim[]>([]);
  const [grants, setGrants] = useState<LanPairGrant[]>([]);
  const [catalog, setCatalog] = useState<LanCapabilityCatalog | null>(null);
  /** 逐条认领的勾选结果 —— 没动过的条目按「对方要的 ∩ 本机可服务」算。 */
  const [picked, setPicked] = useState<Record<string, string[]>>({});

  /* 第 1 刀：使用方（consumer）面 —— 认领 · 用对端算力问一句 */
  const [peerId, setPeerId] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [claimResult, setClaimResult] = useState<LanPairClaimResult | null>(null);
  const [inferCapability, setInferCapability] = useState('');
  const [question, setQuestion] = useState('');
  const [inferResult, setInferResult] = useState<LanInferResult | null>(null);

  /* 第 1 刀：审计流水 */
  const [audit, setAudit] = useState<LanAuditRow[]>([]);
  const [auditLoaded, setAuditLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [st, list] = await Promise.all([lanSharedStatus(), lanSharedList()]);
      setStatus(st);
      setEntries(list);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  /**
   * 配对面的一次全量读 —— 认领 / 已建立的配对 / 本机能服务的能力（**逐档**）。
   *
   * 能力清单只从后端取：`served === false` 的那一档**没有路由**
   * ⇒ ⇒ 不许列进可勾选清单。
   */
  const refreshPairing = useCallback(async (): Promise<boolean> => {
    try {
      const [claimList, grantList, cap] = await Promise.all([
        lanSharedPairClaims(),
        lanSharedPairList(),
        lanSharedCapabilities(),
      ]);
      setClaims(claimList);
      setGrants(grantList);
      setCatalog(cap);
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }, []);

  useEffect(() => {
    void refresh();
    void refreshPairing();
  }, [refresh, refreshPairing]);

  /** 配对面手动刷新（用户点的）—— 成功才把错误条收掉。 */
  const reloadPairing = useCallback(async () => {
    setBusy(true);
    try {
      if (await refreshPairing()) setError(null);
    } finally {
      setBusy(false);
    }
  }, [refreshPairing]);

  const toggle = useCallback(
    async (enabled: boolean) => {
      setBusy(true);
      try {
        await lanSharedSetEnabled(enabled);
        await refresh();
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  const scan = useCallback(async () => {
    setBusy(true);
    try {
      setPeers(await lanSharedBrowse(3000));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const addPeer = useCallback(
    async (peer: LanSharedPeer) => {
      setBusy(true);
      try {
        await lanSharedAddCurrentPeer(peer.device_id, peer.name);
        await refresh();
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  const removeEntry = useCallback(
    async (id: string) => {
      setBusy(true);
      try {
        await lanSharedRemove(id);
        await refresh();
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  /* ── 派生量（能力清单只从后端取） ── */

  /** 本机能服务的能力词 —— 只取 `served === true` 的那些（没有路由的不许列）。 */
  const servedWords = useMemo(
    () => (catalog?.capabilities ?? []).filter((c) => c.served).map((c) => c.word),
    [catalog],
  );

  /** 默认勾选＝对方要的 ∩ 本机可服务的。 */
  const defaultSelection = useCallback(
    (claim: LanPairClaim): string[] => {
      const served = new Set(servedWords);
      return claim.requested.filter((w) => served.has(w));
    },
    [servedWords],
  );

  const selectionFor = useCallback(
    (claim: LanPairClaim): string[] => picked[claim.claim_id] ?? defaultSelection(claim),
    [picked, defaultSelection],
  );

  const toggleCapability = useCallback(
    (claimId: string, word: string, on: boolean) => {
      setPicked((prev) => {
        const claim = claims.find((c) => c.claim_id === claimId);
        const base = prev[claimId] ?? (claim ? defaultSelection(claim) : []);
        const next = on
          ? Array.from(new Set([...base, word]))
          : base.filter((w) => w !== word);
        return { ...prev, [claimId]: next };
      });
    },
    [claims, defaultSelection],
  );

  /** 推理能力 —— 默认 llm；本机没这一档就退到第一个可服务的。 */
  const effectiveCapability = useMemo(() => {
    if (inferCapability && servedWords.includes(inferCapability)) return inferCapability;
    if (servedWords.includes('llm')) return 'llm';
    return servedWords[0] ?? 'llm';
  }, [inferCapability, servedWords]);

  /** 消费面可选的对端（按 device_id 去重 —— 认领要的是 device_id）。 */
  const consumerPeers = useMemo(() => {
    const seen = new Set<string>();
    const out: LanSharedPeer[] = [];
    for (const p of peers) {
      if (seen.has(p.device_id)) continue;
      seen.add(p.device_id);
      out.push(p);
    }
    return out;
  }, [peers]);

  /** 配对码倒计时 —— 取「expires_at」与「ttl_seconds」两个上界里更早的那个。 */
  const remaining = useMemo(() => {
    if (!pairCode) return 0;
    const bounds: number[] = [];
    const expiresMs = Date.parse(pairCode.expiresAt);
    if (Number.isFinite(expiresMs)) bounds.push(expiresMs);
    if (pairCode.ttlSeconds > 0) {
      bounds.push(pairCode.startedAt + pairCode.ttlSeconds * 1000);
    }
    if (bounds.length === 0) return 0;
    return Math.max(0, Math.floor((Math.min(...bounds) - now) / 1000));
  }, [pairCode, now]);

  useEffect(() => {
    if (!pairCode) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [pairCode]);

  /* ── 动作 ── */

  const beginPair = useCallback(async () => {
    setBusy(true);
    try {
      const r = await lanSharedPairBegin();
      setPairCode({
        code: r.code,
        expiresAt: r.expires_at,
        ttlSeconds: r.ttl_seconds,
        startedAt: Date.now(),
      });
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const decide = useCallback(
    async (claim: LanPairClaim, decision: 'approve' | 'deny') => {
      setBusy(true);
      try {
        if (decision === 'approve') {
          // memory.modes 只放 read —— v1 只有这一档；其余三面一律空数组（不授就是不给）。
          const memoryModes = (catalog?.memory_modes ?? []).filter((m) => m === 'read');
          const grant: LanSharedGrants = {
            inference: { capabilities: selectionFor(claim) },
            files: { model_ids: [] },
            memory: { zones: [], modes: memoryModes },
            agents: { names: [] },
          };
          await lanSharedPairDecide(claim.claim_id, 'approve', grant);
        } else {
          // 拒绝 ⇒ **不传** grants（那表示「什么都不给」）。
          await lanSharedPairDecide(claim.claim_id, 'deny');
        }
        setPicked((prev) => {
          const next = { ...prev };
          delete next[claim.claim_id];
          return next;
        });
        await refreshPairing();
        setError(null);
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [catalog, selectionFor, refreshPairing],
  );

  const revokePair = useCallback(
    async (pairId: string) => {
      setBusy(true);
      try {
        await lanSharedPairRevoke(pairId);
        await refreshPairing();
        setError(null);
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [refreshPairing],
  );

  const claim = useCallback(async () => {
    if (!peerId) {
      setError(t('settings.lanShared.consumer.peerMissing'));
      return;
    }
    setBusy(true);
    try {
      const r = await lanSharedPairClaim(peerId, claimCode.trim());
      setClaimResult(r);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, [peerId, claimCode, t]);

  const ask = useCallback(async () => {
    if (!peerId) {
      setError(t('settings.lanShared.consumer.peerMissing'));
      return;
    }
    const text = question.trim();
    if (!text) {
      setError(t('settings.lanShared.consumer.questionMissing'));
      return;
    }
    setBusy(true);
    try {
      const r = await lanSharedPeerInfer(peerId, effectiveCapability, {
        input: { messages: [{ role: 'user', content: text }] },
      });
      setInferResult(r);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, [peerId, question, effectiveCapability, t]);

  const loadAudit = useCallback(async () => {
    setBusy(true);
    try {
      const rows = await lanSharedAuditList(50);
      setAudit(rows);
      setAuditLoaded(true);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const lang = i18n.language;

  /** 时间戳 —— 按当前界面语言格式化；解析不了就原样给出。 */
  const fmtTime = useCallback(
    (value: string | null | undefined): string => {
      if (!value) return t('settings.lanShared.pair.emptyCell');
      const ms = Date.parse(value);
      if (!Number.isFinite(ms)) return value;
      return new Date(ms).toLocaleString(lang);
    },
    [t, lang],
  );

  const grantStateLabel = useCallback(
    (state: string): string => {
      if (state === 'active') return t('settings.lanShared.pair.stateActive');
      if (state === 'revoked') return t('settings.lanShared.pair.stateRevoked');
      return state;
    },
    [t],
  );

  const claimStateLabel = useCallback(
    (state: string): string => {
      if (state === 'granted') return t('settings.lanShared.consumer.stateGranted');
      if (state === 'denied') return t('settings.lanShared.consumer.stateDenied');
      if (state === 'expired') return t('settings.lanShared.consumer.stateExpired');
      if (state === 'pending') return t('settings.lanShared.consumer.statePending');
      return state;
    },
    [t],
  );

  const capSeparator = t('settings.lanShared.pair.capSeparator');

  const identity = status?.identity;
  const ssidMissing = identity != null && identity.ssid == null;

  return (
    <SettingsCard
      icon={<Globe size={16} />}
      title={t('settings.lanShared.title')}
      description={t('settings.lanShared.desc')}
      badge={
        status?.sharing_enabled ? (
          <Badge>{t('settings.lanShared.badgeOn')}</Badge>
        ) : (
          <Badge variant="outline">{t('settings.lanShared.badgeOff')}</Badge>
        )
      }
      testId="lan-shared-card"
    >
      <SettingRow
        label={t('settings.lanShared.enable')}
        description={t('settings.lanShared.offHint')}
      >
        <input
          type="checkbox"
          aria-label={t('settings.lanShared.enable')}
          checked={status?.sharing_enabled ?? false}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
      </SettingRow>

      {/* 当前网络身份 —— **只读**，用户不需要（也不该）手输网段 */}
      <div className="mt-2 rounded-md border border-border p-3 text-xs text-muted-foreground">
        <div className="font-medium text-foreground">{t('settings.lanShared.currentNetwork')}</div>
        <div className="mt-1">
          {t('settings.lanShared.deviceId')}：{identity?.device_id || '—'}
        </div>
        <div>
          {t('settings.lanShared.ssid')}：{identity?.ssid ?? t('settings.lanShared.ssidUnavailable')}
        </div>
        <div>
          {t('settings.lanShared.cidr')}：{identity?.cidr ?? t('settings.lanShared.cidrUnavailable')}
        </div>
        {status?.addr ? <div>addr：{status.addr}</div> : null}
      </div>

      {/* ⚠️ 降级要**白说**：读不到 SSID ⇒ 那一维不生效 */}
      {ssidMissing ? (
        <div className="mt-2 text-xs text-muted-foreground">
          {t('settings.lanShared.ssidUnavailable')}
        </div>
      ) : null}

      {/* 白名单条目 */}
      <div className="mt-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-foreground">
            {t('settings.lanShared.peers')}
          </span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void scan()}>
            {t('settings.lanShared.scan')}
          </Button>
        </div>
        {entries.length === 0 ? (
          <div className="mt-1 text-xs text-muted-foreground">
            {t('settings.lanShared.noPeers')}
          </div>
        ) : (
          <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {e.peer_device_id}
                  {e.ssid ? ' · ' + e.ssid : ''}
                  {e.cidr ? ' · ' + e.cidr : ''}
                </span>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void removeEntry(e.id)}>
                  {t('settings.lanShared.remove')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 发现到的对端 —— **一键**加入（用户不手输网段） */}
      {peers.length > 0 ? (
        <div className="mt-2">
          <div className="text-sm font-medium text-foreground">
            {t('settings.lanShared.discovered')}
          </div>
          <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
            {peers.map((p) => (
              <li key={p.device_id + ':' + p.port} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  <ShieldCheck size={12} className="mr-1 inline" />
                  {p.name} · {p.host}:{p.port}
                </span>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void addPeer(p)}>
                  {t('settings.lanShared.addPeer')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* ── A. 提供方（host）面：配对码 · 待确认的认领 · 已建立的配对 ── */}
      <div className="mt-4 border-t border-border pt-4">
        <div className="text-sm font-semibold text-foreground">
          {t('settings.lanShared.pair.sectionTitle')}
        </div>

        {/* 配对码 —— **带外**分发（屏幕／二维码），绝不广播 */}
        <div className="mt-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void beginPair()}>
            {t('settings.lanShared.pair.begin')}
          </Button>
          {pairCode ? (
            <div className="mt-2 rounded-md border border-border p-3">
              <div className="text-xs text-muted-foreground">
                {t('settings.lanShared.pair.codeLabel')}
              </div>
              <div className="font-mono text-3xl tracking-widest text-foreground">
                {pairCode.code}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {remaining > 0
                  ? t('settings.lanShared.pair.expiresIn', { seconds: remaining })
                  : t('settings.lanShared.pair.expired')}
              </div>
              <div className="text-xs text-muted-foreground">
                {t('settings.lanShared.pair.expiresAt', { time: fmtTime(pairCode.expiresAt) })}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {t('settings.lanShared.pair.codeHint')}
              </div>
            </div>
          ) : (
            <div className="mt-1 text-xs text-muted-foreground">
              {t('settings.lanShared.pair.codeMissing')}
            </div>
          )}
        </div>

        {/* 待确认的认领 —— 逐项能力勾选（**只有 served 的才出现**） */}
        <div className="mt-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-foreground">
              {t('settings.lanShared.pair.claimsTitle')}
            </span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void reloadPairing()}>
              {t('settings.lanShared.pair.refresh')}
            </Button>
          </div>
          {claims.length === 0 ? (
            <div className="mt-1 text-xs text-muted-foreground">
              {t('settings.lanShared.pair.noClaims')}
            </div>
          ) : (
            <ul className="mt-1 space-y-2">
              {claims.map((claim) => {
                const chosen = selectionFor(claim);
                return (
                  <li key={claim.claim_id} className="rounded-md border border-border p-2 text-xs">
                    <div className="font-medium text-foreground">
                      {claim.peer_name
                        ? t('settings.lanShared.pair.claimPeer', {
                            name: claim.peer_name,
                            device: claim.peer_device_id,
                          })
                        : claim.peer_device_id}
                    </div>
                    <div className="text-muted-foreground">
                      {t('settings.lanShared.pair.codeMasked', { code: claim.code_masked })}
                    </div>
                    <div className="text-muted-foreground">
                      {t('settings.lanShared.pair.requested', {
                        caps: claim.requested.length
                          ? claim.requested.join(capSeparator)
                          : t('settings.lanShared.pair.none'),
                      })}
                    </div>
                    <div className="mt-1 font-medium text-foreground">
                      {t('settings.lanShared.pair.capabilities')}
                    </div>
                    {servedWords.length === 0 ? (
                      <div className="text-muted-foreground">
                        {t('settings.lanShared.pair.noServableCapability')}
                      </div>
                    ) : (
                      <ul className="mt-1 flex flex-wrap gap-3">
                        {servedWords.map((word) => (
                          <li key={word} className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              aria-label={word}
                              checked={chosen.includes(word)}
                              disabled={busy}
                              onChange={(e) =>
                                toggleCapability(claim.claim_id, word, e.target.checked)
                              }
                            />
                            <span>{word}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" disabled={busy} onClick={() => void decide(claim, 'approve')}>
                        {t('settings.lanShared.pair.approve')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void decide(claim, 'deny')}
                      >
                        {t('settings.lanShared.pair.deny')}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 已建立的配对 */}
        <div className="mt-3">
          <div className="text-sm font-medium text-foreground">
            {t('settings.lanShared.pair.grantsTitle')}
          </div>
          {grants.length === 0 ? (
            <div className="mt-1 text-xs text-muted-foreground">
              {t('settings.lanShared.pair.noGrants')}
            </div>
          ) : (
            <ul className="mt-1 space-y-2">
              {grants.map((g) => (
                <li key={g.pair_id} className="rounded-md border border-border p-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-foreground">{g.pair_id}</span>
                    <Badge variant={g.state === 'revoked' ? 'outline' : 'success'}>
                      {grantStateLabel(g.state)}
                    </Badge>
                  </div>
                  <div className="mt-1 text-muted-foreground">
                    {g.peer_instance_name
                      ? t('settings.lanShared.pair.grantPeer', {
                          name: g.peer_instance_name,
                          device: g.peer_device_id,
                        })
                      : g.peer_device_id}
                  </div>
                  <div className="text-muted-foreground">
                    {t('settings.lanShared.pair.grantCapabilities', {
                      caps:
                        g.grants?.inference?.capabilities?.join(capSeparator) ||
                        t('settings.lanShared.pair.none'),
                    })}
                  </div>
                  <div className="text-muted-foreground">
                    {t('settings.lanShared.pair.grantExpires', { time: fmtTime(g.expires_at) })}
                  </div>
                  {g.state !== 'revoked' ? (
                    <div className="mt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void revokePair(g.pair_id)}
                      >
                        {t('settings.lanShared.pair.revoke')}
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* ── B. 使用方（consumer）面：认领 · 用对端算力问一句 ── */}
      <div className="mt-4 border-t border-border pt-4">
        <div className="text-sm font-semibold text-foreground">
          {t('settings.lanShared.consumer.sectionTitle')}
        </div>

        {consumerPeers.length === 0 ? (
          <div className="mt-1 text-xs text-muted-foreground">
            {t('settings.lanShared.consumer.noPeer')}
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div className="min-w-[220px] flex-1">
              <div className="mb-1 text-xs font-medium text-foreground">
                {t('settings.lanShared.consumer.pickPeer')}
              </div>
              <Select value={peerId} onValueChange={setPeerId} disabled={busy}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t('settings.lanShared.consumer.pickPeerPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {consumerPeers.map((p) => (
                    <SelectItem key={p.device_id} value={p.device_id}>
                      {`${p.name} · ${p.host}:${p.port}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-40">
              <Input
                label={t('settings.lanShared.consumer.codeLabel')}
                value={claimCode}
                maxLength={6}
                inputMode="numeric"
                placeholder={t('settings.lanShared.consumer.codePlaceholder')}
                disabled={busy}
                onChange={(e) => setClaimCode(e.target.value.replace(/[^0-9]/g, ''))}
              />
            </div>
            <Button
              size="sm"
              disabled={busy || !peerId || claimCode.length !== 6}
              onClick={() => void claim()}
            >
              {t('settings.lanShared.consumer.claim')}
            </Button>
          </div>
        )}

        {claimResult ? (
          <div className="mt-2 rounded-md border border-border p-2 text-xs">
            <div className="font-medium text-foreground">
              {t('settings.lanShared.consumer.claimResult', {
                state: claimStateLabel(claimResult.state),
              })}
            </div>
            {claimResult.reason ? (
              <div className="text-muted-foreground">
                {t('settings.lanShared.consumer.reason', { reason: claimResult.reason })}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* 用对端算力问一句 */}
        <div className="mt-3">
          <div className="text-sm font-medium text-foreground">
            {t('settings.lanShared.consumer.inferTitle')}
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div className="w-40">
              <div className="mb-1 text-xs font-medium text-foreground">
                {t('settings.lanShared.consumer.capability')}
              </div>
              {servedWords.length === 0 ? (
                <div className="text-xs text-muted-foreground">
                  {t('settings.lanShared.pair.noServableCapability')}
                </div>
              ) : (
                <Select
                  value={effectiveCapability}
                  onValueChange={setInferCapability}
                  disabled={busy}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {servedWords.map((w) => (
                      <SelectItem key={w} value={w}>
                        {w}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="min-w-[240px] flex-1">
              <Input
                label={t('settings.lanShared.consumer.question')}
                value={question}
                placeholder={t('settings.lanShared.consumer.questionPlaceholder')}
                disabled={busy}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </div>
            <Button
              size="sm"
              disabled={busy || !peerId || !question.trim()}
              onClick={() => void ask()}
            >
              {t('settings.lanShared.consumer.ask')}
            </Button>
          </div>
          {inferResult ? (
            <div className="mt-2 rounded-md border border-border p-2 text-xs">
              <div className="whitespace-pre-wrap text-foreground">{inferResult.output?.text}</div>
              <div className="mt-1 text-muted-foreground">
                {t('settings.lanShared.consumer.model', { model: inferResult.model })}
              </div>
              <div className="text-muted-foreground">
                {t('settings.lanShared.consumer.latency', { ms: inferResult.latency_ms })}
              </div>
              <div className="font-mono text-muted-foreground">
                {t('settings.lanShared.consumer.requestId', { id: inferResult.request_id })}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* ── C. 审计 ── */}
      <div className="mt-4 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-foreground">
            {t('settings.lanShared.audit.title')}
          </span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void loadAudit()}>
            {t('settings.lanShared.audit.show')}
          </Button>
        </div>
        {auditLoaded ? (
          audit.length === 0 ? (
            <div className="mt-1 text-xs text-muted-foreground">
              {t('settings.lanShared.audit.empty')}
            </div>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="py-1 pr-2 font-medium">{t('settings.lanShared.audit.colAt')}</th>
                    <th className="py-1 pr-2 font-medium">{t('settings.lanShared.audit.colActor')}</th>
                    <th className="py-1 pr-2 font-medium">
                      {t('settings.lanShared.audit.colAction')}
                    </th>
                    <th className="py-1 pr-2 font-medium">
                      {t('settings.lanShared.audit.colCapability')}
                    </th>
                    <th className="py-1 pr-2 font-medium">
                      {t('settings.lanShared.audit.colResult')}
                    </th>
                    <th className="py-1 pr-2 font-medium">
                      {t('settings.lanShared.audit.colReason')}
                    </th>
                    <th className="py-1 pr-2 font-medium">{t('settings.lanShared.audit.colPair')}</th>
                    <th className="py-1 font-medium">{t('settings.lanShared.audit.colRequest')}</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((row, i) => (
                    <tr key={row.at + '-' + i} className="border-t border-border align-top">
                      <td className="py-1 pr-2">{fmtTime(row.at)}</td>
                      <td className="py-1 pr-2">{row.actor}</td>
                      <td className="py-1 pr-2">{row.action}</td>
                      <td className="py-1 pr-2">
                        {row.capability ?? t('settings.lanShared.audit.emptyCell')}
                      </td>
                      <td className="py-1 pr-2">{row.result}</td>
                      <td className="py-1 pr-2">
                        {row.reason ?? t('settings.lanShared.audit.emptyCell')}
                      </td>
                      <td className="py-1 pr-2 font-mono">
                        {row.pair_id ?? t('settings.lanShared.audit.emptyCell')}
                      </td>
                      <td className="py-1 font-mono">
                        {row.request_id ?? t('settings.lanShared.audit.emptyCell')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>

      {error ? <div className="mt-2 text-xs text-destructive">{error}</div> : null}
    </SettingsCard>
  );
}
