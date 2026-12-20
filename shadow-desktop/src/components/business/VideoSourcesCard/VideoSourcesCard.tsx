import { useTranslation } from 'react-i18next';
import { Camera, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button, Badge, EmptyState } from '../../ui';
// ⚠️ **卡皮只有一处定义** —— 视频源卡原来用的是 `components/ui` 的 `Card` 族
//   （第三套皮：头栏标题的字号档与设置页其余卡差一档）⇒ 现在与设置页
//   其余卡同用共享皮（`data-settings-card` 是它的机器可判锚点）。
import { SettingsCard } from '../../settings/SettingsCard';
import { useVideoSourceStore, type VideoSource, type RawDevice } from '../../../stores/videoSourceStore';
// ⚠️ 不许裸调 .values() —— 旧载荷（Map 被 JSON 化成 {}）会让
//   state.available 变成普通对象 ⇒ ⇒ 裸调就是 TypeError（真机 2026-12-20）
//   ⇒ ⇒ 走容错读法：形状不对就出声，不静默当成「没有设备」。
import { readMap } from '../../../stores/persistMap';
import { SourceRow } from './SourceRow';
import { AvailableDeviceRow } from './AvailableDeviceRow';

export function VideoSourcesCard() {
  const { t } = useTranslation();
  const state = useVideoSourceStore();

  // ⚠️ 容错读 —— 形状不对（普通对象／缺字段）时读成数组，**不许抛**
  //   ⇒ ⇒ 这条交互路径（设置页 → 视频）不会再被 TypeError 掀翻。
  const catalogRead = readMap<VideoSource>(state.catalog);
  const availableRead = readMap<RawDevice>(state.available);
  const sources = catalogRead.values;
  const available = availableRead.values;
  const activeId = state.activeId;
  const activeCount = sources.filter((s) => s.active).length;
  // ⚠️ 形状不对要说真话 —— 静默显示成「没有设备」＝界面说谎。
  const shapeWarning =
    catalogRead.ok && availableRead.ok
      ? undefined
      : t('videoSources.shapeAnomaly', {
          shape: [
            catalogRead.ok ? null : 'catalog=' + catalogRead.shape,
            availableRead.ok ? null : 'available=' + availableRead.shape,
          ]
            .filter(Boolean)
            .join('、'),
        });

  return (
    <SettingsCard
      icon={<Camera size={16} />}
      title={t('videoSources.title')}
      badge={
        <Badge variant={state.sync === 'idle' ? 'default' : 'destructive'}>
          {state.sync === 'idle'
            ? t('videoSources.statusSynced')
            : t('videoSources.statusStale')}
        </Badge>
      }
      footer={
        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              // ⚠️ **重新扫描＝两条都要**：本机真枚举（Rust 原生）＋大脑寄存器
              // 回读 —— 只读寄存器的话，寄存器永远空（桌面端没人写真设备进去）。
              void state.enumerateLocal();
              void state.refreshFromEncephalon();
            }}
            disabled={state.sync === 'pushing'}
          >
            <RefreshCw className="h-4 w-4 mr-1" />
            {t('videoSources.rescan')}
          </Button>
        </div>
      }
    >
      {/* Sync status */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
        {state.sync === 'idle' ? (
          <CheckCircle2 className="h-4 w-4 text-green-500" />
        ) : (
          <AlertCircle className="h-4 w-4 text-yellow-500" />
        )}
        <span>
          {sources.length} {t('videoSources.sourcesHeader')},{' '}
          {activeCount} {t('videoSources.activeBadge')}
        </span>
      </div>

      {/* ⚠️ 形状异常要说真话（不许静默显示成「没有设备」）。 */}
      {shapeWarning && (
        <div
          data-testid="video-sources-shape-warning"
          className="flex items-center gap-2 text-sm text-destructive mb-4"
        >
          <AlertCircle className="h-4 w-4" />
          <span>{shapeWarning}</span>
        </div>
      )}

      {/* ⚠️ 本机枚举失败要说真话（「识别不了」的原文，不许吞成「没有设备」）。 */}
      {state.localError && (
        <div className="flex items-center gap-2 text-sm text-destructive mb-4">
          <AlertCircle className="h-4 w-4" />
          <span data-testid="video-sources-local-error">{state.localError}</span>
        </div>
      )}

      {/* Sources list */}
      {sources.length === 0 ? (
        <EmptyState
          icon={<Camera />}
          title={t('videoSources.emptyNoDevices')}
          description={t('videoSources.emptyHint')}
        />
      ) : (
        <div className="space-y-2">
          {sources.map((s) => (
            <SourceRow
              key={s.id}
              source={s}
              isActive={s.id === activeId}
              onMakeActive={() => state.setActive(s.id)}
              onRemove={() => state.remove(s.id)}
            />
          ))}
        </div>
      )}

      {/* Available devices */}
      {available.length > 0 && (
        <div className="mt-4">
          <h4 className="text-sm font-medium mb-2">{t('videoSources.availableHeader')}</h4>
          <div className="space-y-1">
            {available.map((d) => (
              <AvailableDeviceRow
                key={d.deviceId}
                device={d}
                onAdd={() => state.addFromAvailable(d.deviceId)}
              />
            ))}
          </div>
        </div>
      )}
    </SettingsCard>
  );
}
