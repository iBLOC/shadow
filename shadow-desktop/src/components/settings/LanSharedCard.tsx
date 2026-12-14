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

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, ShieldCheck } from 'lucide-react';
import { Badge, Button } from '../ui';
import { SettingsCard, SettingRow } from './SettingsCard';
import {
  lanSharedAddCurrentPeer,
  lanSharedBrowse,
  lanSharedList,
  lanSharedRemove,
  lanSharedSetEnabled,
  lanSharedStatus,
  type LanSharedEntry,
  type LanSharedPeer,
  type LanSharedStatus,
} from '../../lib/lanSharedClient';

export function LanSharedCard() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<LanSharedStatus | null>(null);
  const [entries, setEntries] = useState<LanSharedEntry[]>([]);
  const [peers, setPeers] = useState<LanSharedPeer[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

      {error ? <div className="mt-2 text-xs text-destructive">{error}</div> : null}
    </SettingsCard>
  );
}
