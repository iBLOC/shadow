/**
 * 「应用信息」卡 —— 设置 → 系统（2026-12-21）。
 *
 * ## 它回答用户什么问题
 *
 * 「我现在跑的是哪一版？什么时候、从哪个提交编出来的？」——
 * 报问题／对版本时，这四格是第一手事实：
 * 应用版本 ｜ 构建时间 ｜ 构建提交 ｜ 运行平台。
 *
 * ## ⚠️ 真相源各归各家（界面不许复制一份）
 *
 * 版本从 Rust 侧 `package_info()`（= `tauri.conf.json` 的 `version`）来，
 * 构建时间／提交是编译期事实（`build.rs` 打进二进制）——
 * **前端不从 `package.json` 另读一份**：两份来源迟早各说各话。
 *
 * ## ⚠️ 读不到 ≠ 没有
 *
 * 命令失败 ⇒ 明说「读不到」⇒ **不许**显示成空，更不许编一个
 * `0.0.0` 出来（那是把失败伪装成数据）。
 */

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import { SettingsCard, SettingRow } from './SettingsCard';
import { safeInvoke } from '../../lib/tauriSafe';
import { isTauri } from '../../lib/platform';

interface AppBuildInfo {
  version: string;
  buildTime: string;
  buildCommit: string;
  platform: string;
}

export function AboutCard() {
  const { t } = useTranslation();
  // undefined = 还在取 ｜ null = 读不到（命令失败）—— 两个空态是两件事。
  const [info, setInfo] = useState<AppBuildInfo | null | undefined>(undefined);

  useEffect(() => {
    if (!isTauri()) {
      setInfo(null);
      return;
    }
    let cancelled = false;
    void safeInvoke<AppBuildInfo>('app_build_info').then((v) => {
      if (!cancelled) setInfo(v);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SettingsCard
      title={t('settings.about.title')}
      description={t('settings.about.description')}
      icon={<Info size={20} />}
      testId="settings-about-card"
    >
      {info === undefined ? null : info === null ? (
        // 读不到要说出来 —— 不许静默吞掉让用户以为这一格坏了就该坏。
        <p
          className="text-xs text-destructive"
          data-testid="settings-about-unreadable"
        >
          {t('settings.about.unreadable')}
        </p>
      ) : (
        <>
          <SettingRow label={t('settings.about.versionLabel')}>
            <span
              className="font-mono text-sm text-foreground"
              data-testid="settings-about-version"
            >
              {info.version}
            </span>
          </SettingRow>
          <SettingRow label={t('settings.about.buildTimeLabel')}>
            <span
              className="font-mono text-sm text-muted-foreground"
              data-testid="settings-about-build-time"
            >
              {info.buildTime}
            </span>
          </SettingRow>
          <SettingRow label={t('settings.about.commitLabel')}>
            <span
              className="font-mono text-sm text-muted-foreground"
              data-testid="settings-about-commit"
            >
              {info.buildCommit}
            </span>
          </SettingRow>
          <SettingRow label={t('settings.about.platformLabel')}>
            <span
              className="font-mono text-sm text-muted-foreground"
              data-testid="settings-about-platform"
            >
              {info.platform}
            </span>
          </SettingRow>
        </>
      )}
    </SettingsCard>
  );
}
