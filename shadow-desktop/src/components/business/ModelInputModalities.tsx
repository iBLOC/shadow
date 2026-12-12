import { useTranslation } from 'react-i18next';
import { Badge } from '../ui';

/**
 * ⚠️ **输入模态**（2026-11-16）—— 「这条模型吃什么」。
 *
 * ⚠️ **为什么单独一个组件**：模型管理页那一行要显示「吃什么」＋ 来源 ⇒ ⇒
 * 收成一个组件 ⇒ ⇒ 将来第二处要用，直接复用（不许再抄一份渲染逻辑）。
 *
 * ⚠️ **只给最终模态、不说来源 ⇒ 「上游真给的」与「我们按官方文档预设的」
 * 在界面上长得一样 ⇒ ⇒ 猜错了没人发现** ⇒ ⇒ 所以来源进 `title`（悬停可见）。
 *
 * ⚠️⚠️ **两条轴，不许混**（2026-12-12）：`modalities` 是**部署真相**（这条
 * **实现**真能吃什么）；`documented` 是**模型卡真相**（官方文档说这条**模型**
 * 能吃什么）⇒ ⇒ 本地那条 `embeddinggemma-2` 官方卡逐字吃**四模态**，而**本机
 * 这一条只吃文本** ⇒ ⇒ **两列都在**才说得清 ⇒ ⇒ 官方那一列**只在与部署真相
 * 不同**时画出来（一样 ⇒ ⇒ 画两遍只是噪音）。
 */
export function ModelInputModalities({
  modalities,
  source,
  documented,
  documentedDoc,
}: {
  modalities?: string[];
  source?: string;
  documented?: string[];
  documentedDoc?: string;
}) {
  const { t } = useTranslation();
  const mods = modalities ?? [];
  const docs = documented ?? [];
  const hasMod = mods.length > 0;
  const hasDoc = docs.length > 0;
  // ⚠️ 老数据没这个字段 ⇒ ⇒ 什么都不画（不许拿空数组画一个空徽章）。
  if (!hasMod && !hasDoc) return null;
  const sourceKey =
    source === 'upstream'
      ? 'models.inputModalitiesSourceUpstream'
      : source === 'catalog'
        ? 'models.inputModalitiesSourceCatalog'
        : 'models.inputModalitiesSourceDefault';
  // ⚠️ **官方那一列只在与部署真相不同**时画（一样 ⇒ ⇒ 画两遍只是噪音）。
  const differs = !hasMod || !sameModalities(mods, docs);
  return (
    <span className="inline-flex items-center gap-1">
      {hasMod && (
        <Badge
          variant="outline"
          size="sm"
          title={t('models.inputModalitiesSource') + ': ' + t(sourceKey)}
        >
          {mods.join(' / ')}
        </Badge>
      )}
      {hasDoc && differs && (
        <Badge
          variant="outline"
          size="sm"
          title={
            t('models.inputModalitiesSource') +
            ': ' +
            t('models.inputModalitiesSourceCatalog') +
            (documentedDoc ? ' — ' + documentedDoc : '')
          }
        >
          {docs.join(' / ')}
        </Badge>
      )}
    </span>
  );
}

/** 两份模态**是不是同一份**（顺序不算 ⇒ ⇒ 集合比较）。 */
function sameModalities(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((x, i) => x === sb[i]);
}
