import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Button } from '../../ui';
import { ProviderForm } from '../ProviderForm';
import { useTelencephalonStore } from '../../../stores/telencephalonStore';
import { adminHeaders } from '../../../lib/adminToken';
import {
  parseTelencephalonErrorCode,
  telencephalonFailureKind,
} from '../../../lib/telencephalonClient';
import type { AddProviderModalProps, ProviderFormData } from './types';

/**
 * 端脑回的错 ⇒ **界面这一句人话**。
 *
 * ⚠️ **为什么要自己判**：大脑给的是**机器码**（4090 = 「重了」）⇒ ⇒ 界面
 * 应当按码归族 ⇒ ⇒ 文案走**词表**（两端同一套）⇒ ⇒ 不把服务端那句原文
 * 直接糊到界面上（服务端那句是中文 ⇒ ⇒ 英文界面里混一句中文）。
 *
 * ⚠️ **4090 单独说**（2026-12-03「连点添加」那一刀）⇒ ⇒ 「这把钥匙已经
 * 加过了」与「已经有一样的东西了」**不是一回事** ⇒ ⇒ 前者要说清**是哪个
 * 动作重复了**。
 */
function providerErrorMessage(
  status: number,
  body: string,
  t: (key: string) => string,
): string {
  const code = parseTelencephalonErrorCode(body);
  if (code === 4090) return t('models.providerAlreadyExists');
  const kind = telencephalonFailureKind(code);
  if (kind) return t(`failure.kind.${kind}`);
  return `Failed to add provider: ${status}`;
}

export function AddProviderModal({
  isOpen,
  onClose,
  onSuccess,
  onSave,
  providerTypes,
  defaultApiBase = {},
}: AddProviderModalProps) {
  const { t } = useTranslation();
  // ⚠️ **不要写死 `localhost:<某个口>`** —— 端脑地址在设置里可改（`setBaseUrl`），
  // ⇒ ⇒ 而桌面端脑面的端口是**系统当场分配**的 ⇒ ⇒ 这里只能读 store。
  // 写死会让「新增提供商」与其它所有页面**行为分叉**：用户改完地址，
  // 这里还在往老地址发请求 ⇒ 报「连接失败」，而用户明明改对了。
  const baseUrl = useTelencephalonStore((s) => s.connection.baseUrl);
  const [formData, setFormData] = useState<ProviderFormData>({
    name: '',
    provider_type: providerTypes?.[0]?.id || 'openai',
    api_base: defaultApiBase[providerTypes?.[0]?.id || 'openai'] || '',
    api_key: '',
    enabled: true,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  // ⚠️⚠️ **in-flight 闩**（2026-12-03「连点添加」那一刀）——
  //
  // ⚠️ **为什么 `loading` 不够**：`loading` 只是把**按钮**画成转圈 ⇒ ⇒
  // handler 本身**仍能被再触发**（双击 / 回车 / 自动化）⇒ ⇒ 必须有一道
  // **同步**的闩 ⇒ ⇒ 用 ref —— `state` 更新是异步的 ⇒ ⇒ 同一个 tick 里
  // 读到的 `isSubmitting` 还是旧值 ⇒ ⇒ 拿 state 当闩会漏。
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [showAutoMatchDialog, setShowAutoMatchDialog] = useState(false);
  const [fetchedProviderId, setFetchedProviderId] = useState<string | null>(null);

  useEffect(() => {
    if (defaultApiBase[formData.provider_type] && !formData.api_base) {
      setFormData(prev => ({
        ...prev,
        api_base: defaultApiBase[prev.provider_type] || '',
      }));
    }
  }, [formData.provider_type, defaultApiBase]);

  const handleAddProvider = async () => {
    if (!formData.name) return;
    // ⚠️ **同一时刻只许有一个请求在飞** ⇒ ⇒ 连点两下 ⇒ ⇒ 第二个直接
    // ⇒ ⇒ **被挡在门外**（不去发第二个请求）⇒ ⇒ 大脑那边也就只看到一次。

    if (submittingRef.current) return;
    submittingRef.current = true;

    setIsSubmitting(true);
    setError(null);
    try {
      if (onSave) {
        await onSave(formData);
      } else {
        const providerId = `${formData.provider_type}-${Date.now()}`;
        
        const response = await fetch(`${baseUrl}/models/providers`, {
          method: 'POST',
          // ⚠️ **必须带 `X-Admin-Token`** —— 「新增供应商」是**写路由**
          // （端脑的 providers 面：写路由在 admin 门后面，没配 token ⇒
          // fail-closed 401 ⇒ 这个按钮会直接失败，而且报的是「新增失败」，
          // 不会告诉用户「少了一把钥匙」）。
          headers: { 'Content-Type': 'application/json', ...(await adminHeaders()) },
          body: JSON.stringify({
            id: providerId,
            name: formData.name,
            provider_type: formData.provider_type,
            api_base: formData.api_base || null,
            api_key: formData.api_key || null,
            models: [],
          }),
        });

        if (!response.ok) {
          const errorBody = await response.text();
          throw new Error(providerErrorMessage(response.status, errorBody, t));
        }

        try {
          const fetchModelsResponse = await fetch(`${baseUrl}/models/providers/${providerId}/fetch-models`, {
            method: 'POST',
            // ⚠️ 同上：写路由 ⇒ 必须带 admin token。
            headers: await adminHeaders(),
          });
          if (fetchModelsResponse.ok) {
            const modelsData = await fetchModelsResponse.json();
            console.log(`Fetched ${modelsData.count} models from provider`);
            if (modelsData.count > 0) {
              setFetchedProviderId(providerId);
              setShowAutoMatchDialog(true);
              return;
            }
          }
        } catch (e) {
          console.warn('Failed to fetch models from provider:', e);
        }

        onSuccess?.();
      }

      resetForm();
      onClose();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to add provider';
      console.error('Failed to add provider:', error);
      setError(errorMessage);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleAutoMatch = async (autoMatch: boolean) => {
    setShowAutoMatchDialog(false);
    
    if (autoMatch && fetchedProviderId) {
      try {
        const response = await fetch(`${baseUrl}/models/providers/${fetchedProviderId}/auto-match`, {
          method: 'POST',
          // ⚠️ 同上：写路由 ⇒ 必须带 admin token。
          headers: await adminHeaders(),
        });
        if (response.ok) {
          console.log('Auto-matched models to agents');
        }
      } catch (e) {
        console.warn('Failed to auto-match models:', e);
      }
    }
    
    setFetchedProviderId(null);
    onSuccess?.();
    resetForm();
    onClose();
  };

  const resetForm = () => {
    setFormData({
      name: '',
      provider_type: providerTypes?.[0]?.id || 'openai',
      api_base: defaultApiBase[providerTypes?.[0]?.id || 'openai'] || '',
      api_key: '',
      enabled: true,
    });
    setError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  if (showAutoMatchDialog) {
    return (
      <Modal
        isOpen={isOpen}
        onClose={() => handleAutoMatch(false)}
        title={t('models.autoMatchTitle')}
        description={t('models.autoMatchDesc')}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => handleAutoMatch(false)}>
              {t('models.skipAutoMatch')}
            </Button>
            <Button variant="primary" onClick={() => handleAutoMatch(true)}>
              {t('models.confirmAutoMatch')}
            </Button>
          </div>
        }
      >
        <div />
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('models.addProvider')}
      description={t('models.addProviderDesc')}
      size="md"
      footer={
        <div className="flex flex-col gap-2">
          {error && (
            <div className="rounded-md bg-red-50 p-3 text-sm text-red-600">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={handleClose}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={handleAddProvider}
              disabled={!formData.name || !formData.api_base || isSubmitting}
              loading={isSubmitting}
            >
              {t('common.add')}
            </Button>
          </div>
        </div>
      }
    >
      <ProviderForm
        value={formData}
        onChange={setFormData}
        providerTypes={providerTypes}
      />
    </Modal>
  );
}

export { type ModelProvider, type LLMModel, type AddProviderModalProps, type ProviderFormData } from './types';
