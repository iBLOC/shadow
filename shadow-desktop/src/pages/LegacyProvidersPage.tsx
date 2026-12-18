import { useTranslation } from 'react-i18next';
import { LegacyCloudProvidersPanel } from '../components/business/LegacyCloudProvidersPanel';

/**
 * **供应商接入页（web 构建那一腿）** —— 旧「模型管理」页里那半张云供应商表，
 * 2026-12-18 拆三页那一刀**归位**到「供应商接入」这一页（`/providers`）。
 *
 * ⚠️ **为什么要有第二份实现** —— 桌面（Tauri）那一腿走 **Tauri 命令**
 *    （`provider_presets` / `provider_list` / …）⇒ ⇒ web 构建里没有 sidecar
 *    ⇒ ⇒ 只能走**大脑面**（`/models/providers` ＋ admin 头）
 *    ⇒ ⇒ 两条腿**打的是同一张面**（大脑的供应商注册表）⇒ ⇒ 能力是同一个。
 *
 * ⚠️ **分派在路由层**（`pages/ProvidersRoute.tsx`）⇒ ⇒ 这一页**只管 web 那一腿**
 *    ⇒ ⇒ 判据测桌面那一腿时**不用**声明环境 ⇒ ⇒ 两腿各测各的，不互相顶掉。
 */
export function LegacyProvidersPage() {
  const { t } = useTranslation();
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{t('providers.title')}</h1>
          <p className="subtitle">{t('providers.subtitle')}</p>
        </div>
      </header>
      <LegacyCloudProvidersPanel />
    </div>
  );
}
