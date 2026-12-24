/**
 * 桌宠设置卡 —— 「**开关／大小／帧率**」三项 ＋ 「**游戏模式**」那一格。
 *
 * ⚠️ **真相源在 Rust 那一侧**（`config.json` 的 `pet` 那一格）
 *    ⇒ ⇒ 这里只调接口，不在 localStorage 里存第二份（两把尺会漂）。
 *
 * ⚠️ **控件用仓内 astryx 现成原语**（`@astryxdesign/core` 的 Switch／Slider）
 *    ⇒ ⇒ 不手搓、不加依赖、不破坏防漂移闸。
 *
 * ⚠️ **拖动中不落盘** —— 滑杆松手（`onChangeEnd`）才写 ⇒ ⇒ 拖一下
 *    不会落几十次盘（离屏重建很贵）。
 */
import { useEffect, useState } from 'react';
import { AudioWaveform } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { SettingsCard, SettingRow } from './SettingsCard';
import { Slider } from '../ui/slider';
import { Switch } from '../ui/switch';
import { usePetSettingsStore } from '../../stores/petSettingsStore';

export function PetSettingsCard() {
  const { t } = useTranslation();
  const settings = usePetSettingsStore((s) => s.settings);
  const load = usePetSettingsStore((s) => s.load);
  const setEnabled = usePetSettingsStore((s) => s.setEnabled);
  const setSize = usePetSettingsStore((s) => s.setSize);
  const setFps = usePetSettingsStore((s) => s.setFps);
  const setGameMode = usePetSettingsStore((s) => s.setGameMode);

  // ⚠️ **拖动中的临时值** —— 松手才落盘。
  const [sizeDraft, setSizeDraft] = useState<number | null>(null);
  const [fpsDraft, setFpsDraft] = useState<number | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const sizeValue = sizeDraft ?? settings?.sizePercent ?? 100;
  const fpsValue = fpsDraft ?? settings?.fps ?? 60;

  return (
    <SettingsCard
      title={t('settings.pet.title')}
      description={t('settings.pet.description')}
      icon={<AudioWaveform className="h-5 w-5" />}
      testId="settings-card-pet"
    >
      <SettingRow
        label={t('settings.pet.enable')}
        description={t('settings.pet.enableDescription')}
      >
        <Switch
          data-testid="pet-switch-enabled"
          label={t('settings.pet.enable')}
          isLabelHidden
          value={settings?.enabled ?? false}
          onChange={(checked) => {
            void setEnabled(checked);
          }}
        />
      </SettingRow>

      <SettingRow
        label={t('settings.pet.size')}
        description={t('settings.pet.sizeDescription')}
      >
        <Slider
          data-testid="pet-slider-size"
          label={t('settings.pet.size')}
          isLabelHidden
          value={sizeValue}
          min={50}
          max={150}
          step={5}
          width={200}
          valueDisplay="text"
          formatValue={(v) => t('settings.pet.sizeValue', { value: v })}
          onChange={(v) => setSizeDraft(v)}
          onChangeEnd={(v) => {
            setSizeDraft(null);
            void setSize(v);
          }}
        />
      </SettingRow>

      <SettingRow
        label={t('settings.pet.fps')}
        description={t('settings.pet.fpsDescription')}
      >
        <Slider
          data-testid="pet-slider-fps"
          label={t('settings.pet.fps')}
          isLabelHidden
          value={fpsValue}
          min={15}
          max={60}
          step={5}
          width={200}
          valueDisplay="text"
          formatValue={(v) => t('settings.pet.fpsValue', { value: v })}
          onChange={(v) => setFpsDraft(v)}
          onChangeEnd={(v) => {
            setFpsDraft(null);
            void setFps(v);
          }}
        />
      </SettingRow>

      <SettingRow
        label={t('settings.pet.gameMode')}
        description={t('settings.pet.gameModeDescription')}
      >
        <Switch
          data-testid="pet-switch-game-mode"
          label={t('settings.pet.gameMode')}
          isLabelHidden
          value={settings?.gameMode ?? false}
          onChange={(checked) => {
            void setGameMode(checked);
          }}
        />
      </SettingRow>
    </SettingsCard>
  );
}
