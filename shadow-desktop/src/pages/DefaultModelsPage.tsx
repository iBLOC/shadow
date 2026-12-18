import { useTranslation } from 'react-i18next';
import { CapabilityDefaultsCard } from '../components/business/CapabilityDefaultsCard';
import { LobeModelMatrixCard } from '../components/business/LobeModelMatrixCard';

/**
 * **默认模型页** —— **行为配置**（每种能力默认用哪个、绑给哪个 agent）。
 *
 * ⚠️ **这一页与「本地模型」页分开**（2026-12-18 拆三页那一刀）——
 * 「装了什么、能下什么」是**资产管理**，「默认用哪个」是**行为配置**
 * ⇒ ⇒ 两类操作的心智模型不同 ⇒ ⇒ 混在一屏容易误点。
 *
 * ⚠️ **两张卡都从大脑面读**（能力档默认 ＋ 叶区×档矩阵）⇒ ⇒ 与「本地
 * 模型」那一页**读的不是同一张面** ⇒ ⇒ 换页即换数据源。
 *
 * ⚠️ **进页即重拉** —— 原来这两张卡与「云供应商」那一块**同页**，加完
 * 供应商要靠父级 bump 刷新键才能看到新候选 ⇒ ⇒ 拆页之后它们各自成页 ⇒ ⇒
 * 进页就重拉 ⇒ ⇒ 那把刷新键**不再需要**（同一屏里没有第二个数据源了）。
 */
export function DefaultModelsPage() {
  const { t } = useTranslation();

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{t('defaultModels.title')}</h1>
          <p className="subtitle">{t('defaultModels.subtitle')}</p>
        </div>
      </header>

      {/* ⚠️ 「按能力分档的默认模型」—— 能力段落地即可设（原来只有一个
      「默认模型」槽 ⇒ ⇒ 文本 / 语音识别 / 语音合成 **只能用同一个模型**
      ⇒ ⇒ 语音那一档根本没人管）。 */}
      <CapabilityDefaultsCard />

      {/* ⚠️ **叶区 × 类型的矩阵** —— 全局那一张说的是「没单独指定的叶区
      用哪个」，这一张说的是「哪些叶区单独指定了」（模型使用的最小单位
      是叶区 ⇒ ⇒ 两件事挨着放）。 */}
      <LobeModelMatrixCard />
    </div>
  );
}
