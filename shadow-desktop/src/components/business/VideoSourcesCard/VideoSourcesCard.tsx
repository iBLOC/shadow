import { useTranslation } from 'react-i18next';
import { Camera, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button, Badge, EmptyState } from '../../ui';
// ⚠️ **卡皮只有一处定义** —— 视频源卡原来用的是 `components/ui` 的 `Card` 族
//   （第三套皮：头栏标题的字号档与设置页其余卡差一档）⇒ 现在与设置页
//   其余卡同用共享皮（`data-settings-card` 是它的机器可判锚点）。
import { SettingsCard } from '../../settings/SettingsCard';
import { useVideoSourceStore } from '../../../stores/videoSourceStore';
import { SourceRow } from './SourceRow';
import { AvailableDeviceRow } from './AvailableDeviceRow';

export function VideoSourcesCard() {
  const { t } = useTranslation();
  const state = useVideoSourceStore();

  const sources = Array.from(state.catalog.values());
  const available = Array.from(state.available.values());
  const activeId = state.activeId;
  const activeCount = sources.filter((s) => s.active).length;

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
            onClick={() => state.refreshFromTelencephalon()}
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
