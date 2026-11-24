/**
 * 「局域网大脑发现」卡片 —— 把脑面放到局域网上的**显式**开关。
 *
 * ## 它回答用户什么问题
 *
 * 「手机想连这台桌面的大脑 —— 怎么让它被发现？」—— 开着（重启后）⇒
 * 脑面宽绑 ＋ mDNS 自报 `_ibloc-brain._tcp`；关着（默认）⇒ 只听回环，
 * 行为与今天一致。
 *
 * ## ⚠️ 保存 ≠ 生效（必须在界面上说清）
 *
 * 绑哪儿是**启动时**定死的 ⇒⇒ 保存只落盘，**重启后生效**。
 * 不写这条 ⇒ 「开了开关却没反应」会被当成坏了。
 *
 * ## ⚠️ 凭据不在这里填
 *
 * 手机连上来后走的是**门**（读门 shadow∪admin、写门 admin）——
 * 那把 admin token 在桌面「管理员令牌」处复制给手机。这张卡只有一个
 * 布尔开关，不含任何秘密。
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Radio } from 'lucide-react';
import { Badge, Button, Label } from '../ui';
import {
  getLanDiscoveryConfig,
  setLanDiscoveryEnabled,
  type LanDiscoveryConfig,
} from '../../lib/lanDiscoveryConfig';

export function LanDiscoveryCard() {
  const { t } = useTranslation();
  const [config, setConfig] = useState<LanDiscoveryConfig>({ enabled: false });
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  // ⚠️ 加载错与保存错**分开**：加载失败 ⇒ 卡没法渲染；保存失败 ⇒ 卡必须
  // **留着**让用户改了重试（共用一个状态时，报错会把整张卡藏掉）。
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getLanDiscoveryConfig()
      .then((cfg) => {
        if (!cancelled) {
          setConfig(cfg);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      const next = await setLanDiscoveryEnabled(config.enabled);
      setConfig(next);
      setSaved(true);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }, [config]);

  return (
    <div className="rounded-lg border border-border bg-card p-4" data-testid="lan-discovery-card">
      <div className="mb-2 flex items-center gap-2">
        <Radio size={16} className="text-muted-foreground" />
        <h3 className="text-sm font-semibold text-foreground">{t('settings.lanDiscovery.title')}</h3>
        <Badge variant={config.enabled ? 'success' : 'secondary'} size="sm" data-testid="lan-discovery-badge">
          {config.enabled ? t('settings.lanDiscovery.badgeOn') : t('settings.lanDiscovery.badgeOff')}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground">{t('settings.lanDiscovery.desc')}</p>

      {loadError ? (
        <p className="mt-2 text-xs text-destructive" data-testid="lan-discovery-load-error">
          {loadError}
        </p>
      ) : (
        loaded && (
          <div className="mt-3 space-y-3">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                data-testid="lan-discovery-enabled"
                checked={config.enabled}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, enabled: e.target.checked }))
                }
              />
              {t('settings.lanDiscovery.enable')}
            </label>
            <p className="text-xs text-muted-foreground">{t('settings.lanDiscovery.securityHint')}</p>
            <div className="flex items-center gap-3">
              <Button size="sm" onClick={handleSave} disabled={saving} data-testid="lan-discovery-save">
                {t('settings.saveChanges')}
              </Button>
              {saved && (
                <span className="text-xs text-muted-foreground" data-testid="lan-discovery-saved">
                  {t('settings.lanDiscovery.savedHint')}
                </span>
              )}
            </div>
            {saveError && (
              <p className="text-xs text-destructive" data-testid="lan-discovery-error">
                {saveError}
              </p>
            )}
            <Label className="text-xs text-muted-foreground">{t('settings.lanDiscovery.credentialHint')}</Label>
          </div>
        )
      )}
    </div>
  );
}
