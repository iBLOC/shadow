import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Trash2,
  Cpu,
  TestTube,
  CheckCircle,
  XCircle,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { Button, Badge, EmptyState, Loading } from '../ui';
import { AddProviderModal } from './AddProviderModal';
import type { ModelProvider } from './AddProviderModal/types';
import type { ProviderTypeOption } from './ProviderForm/types';
// ⚠️ 输入模态（2026-11-16）—— 「这条模型吃什么」＋ 来源。
import { ModelInputModalities } from './ModelInputModalities';
import { encephalonClient } from '../../lib/encephalonClient';
import { adminHeaders } from '../../lib/adminToken';

/**
 * **供应商接入（web 构建那一支）** —— 旧「模型管理」页里那半张云供应商表。
 *
 * ⚠️ **为什么它有第二份实现** —— 桌面（Tauri）那一支走 **Tauri 命令**
 *    （`provider_presets` / `provider_add_preset` / …）⇒ ⇒ web 构建里
 *    没有 sidecar ⇒ ⇒ 只能走大脑面（`/models/providers` ＋ admin 头）。
 * ⇒ ⇒ 两条腿**打的是同一张面**（大脑的供应商注册表）⇒ ⇒ 能力是同一个。
 *
 * ⚠️ **2026-12-18 拆三页那一刀**：这一支从 `src/pages/ModelsPage.tsx`
 *    **归位**到「供应商接入」这一页（`/providers`）⇒ ⇒ 「模型管理」那一页
 *    拆成「本地模型」＋「默认模型」两页之后，**云供应商不再混在模型页里**
 *    ⇒ ⇒ 用户不会在「看已装模型」的屏上误点「删供应商」。
 */

// Complete list of supported cloud providers
const CLOUD_PROVIDER_TYPES: ProviderTypeOption[] = [
  { id: 'xiaomi-mimo', name: 'Xiaomi MiMo', color: '#ff6900' },
  { id: 'openai', name: 'OpenAI', color: '#10a37f' },
  { id: 'anthropic', name: 'Anthropic', color: '#d4a574' },
  { id: 'deepseek', name: 'DeepSeek', color: '#6366f1' },
  { id: 'google', name: 'Google', color: '#4285f4' },
  { id: 'groq', name: 'Groq', color: '#2ecc71' },
  { id: 'minimax', name: 'MiniMax', color: '#00d2d3' },
  { id: 'minimax-cn', name: 'MiniMax 中国', color: '#00d2d3' },
  { id: 'moonshot', name: 'Moonshot AI', color: '#8b5cf6' },
  { id: 'moonshot-cn', name: 'Moonshot AI 中国', color: '#8b5cf6' },
  { id: 'zhipu', name: '智谱 AI', color: '#7c3aed' },
  { id: 'qwen', name: '通义千问', color: '#7c3aed' },
  { id: 'openrouter', name: 'OpenRouter', color: '#7c3aed' },
  { id: 'togetherai', name: 'Together AI', color: '#7c3aed' },
  { id: 'cerebras', name: 'Cerebras', color: '#ff6b6b' },
  { id: 'fireworks-ai', name: 'Fireworks AI', color: '#f97316' },
  { id: 'perplexity', name: 'Perplexity', color: '#1e3a5f' },
  { id: 'mistral', name: 'Mistral', color: '#f97316' },
  { id: 'cohere', name: 'Cohere', color: '#f97316' },
  { id: 'huggingface', name: 'Hugging Face', color: '#ffd21e' },
  { id: 'aws-bedrock', name: 'AWS Bedrock', color: '#ff9900' },
  { id: 'azure', name: 'Azure', color: '#0078d4' },
  { id: 'nvidia', name: 'NVIDIA', color: '#76b900' },
  { id: 'cloudflare', name: 'Cloudflare', color: '#f38020' },
  { id: 'modelscope', name: 'ModelScope', color: '#f97316' },
  { id: 'siliconflow', name: 'SiliconFlow', color: '#10a37f' },
  { id: 'siliconflow-cn', name: 'SiliconFlow 中国', color: '#10a37f' },
  { id: 'novita-ai', name: 'Novita AI', color: '#8b5cf6' },
  { id: 'friendli', name: 'Friendli', color: '#7c3aed' },
  { id: 'upstage', name: 'Upstage', color: '#f97316' },
  { id: 'abacus', name: 'Abacus', color: '#10a37f' },
  { id: 'aihubmix', name: 'AIHubMix', color: '#f97316' },
  { id: 'alibaba', name: 'Alibaba', color: '#ff6a00' },
  { id: 'alibaba-cn', name: 'Alibaba 中国', color: '#ff6a00' },
  { id: 'tencent', name: 'Tencent', color: '#ff6a00' },
  { id: 'stepfun', name: 'StepFun', color: '#7c3aed' },
  { id: 'ollama', name: 'Ollama', color: '#6e5494' },
  { id: 'lmstudio', name: 'LM Studio', color: '#8050d4' },
  { id: 'custom', name: 'Custom', color: '#7f8c8d' },
];

const DEFAULT_API_BASE: Record<string, string> = {
  'xiaomi-mimo': 'https://api.xiaomimimo.com/v1',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  deepseek: 'https://api.deepseek.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta',
  groq: 'https://api.groq.com/openai/v1',
  minimax: 'https://api.minimax.io/v1',
  'minimax-cn': 'https://api.minimax.cn/v1',
  moonshot: 'https://api.moonshot.cn/v1',
  'moonshot-cn': 'https://api.moonshot.cn/v1',
  zhipu: 'https://open.bigmodel.cn/api/paas/v4',
  qwen: 'https://dashscope.aliyuncs.com/api/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  togetherai: 'https://api.together.xyz/v1',
  cerebras: 'https://api.cerebras.ai/v1',
  'fireworks-ai': 'https://api.fireworks.ai/v1',
  perplexity: 'https://api.perplexity.ai',
  mistral: 'https://api.mistral.ai/v1',
  cohere: 'https://api.cohere.ai/v2',
  huggingface: 'https://api-inference.huggingface.co/v1',
  'aws-bedrock': 'https://bedrock-runtime.amazonaws.com',
  azure: 'https://{your-resource}.openai.azure.com',
  nvidia: 'https://integrate.api.nvidia.com/v1',
  cloudflare: 'https://api.cloudflare.com/v1',
  modelscope: 'https://api.modelscope.cn/v1',
  siliconflow: 'https://api.siliconflow.cn/v1',
  'siliconflow-cn': 'https://api.siliconflow.cn/v1',
  'novita-ai': 'https://api.novita.ai/v1',
  friendli: 'https://api.friendli.ai/v1',
  upstage: 'https://api.upstage.ai/v1',
  abacus: 'https://api.madebyabacus.com/v1',
  aihubmix: 'https://aihubmix.com/v1',
  alibaba: 'https://dashscope.aliyuncs.com/api/v1',
  'alibaba-cn': 'https://dashscope.aliyuncs.com/api/v1',
  tencent: 'https://api.hunyuan.cloud.tencent.com/v1',
  stepfun: 'https://api.stepfun.com/v1',
  ollama: 'http://localhost:11434/v1',
  lmstudio: 'http://localhost:1234/v1',
};

// ============================================
// Cloud Providers Tab (original functionality)
// ============================================
export function LegacyCloudProvidersPanel({
  /** 本 tab 改了共享数据源（加供应商／拉模型清单）⇒ 告诉父级 bump
   *  刷新键 ⇒ 同页的分档默认卡与叶区矩阵卡跟着重拉。 */
  onDataChanged,
}: {
  onDataChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  const [showAddProvider, setShowAddProvider] = useState(false);
  const [expandedProvider, setExpandedProvider] = useState<string | null>(null);
  const [testingConnection, setTestingConnection] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<Record<string, 'success' | 'error' | null>>({});
  const [isLoading, setIsLoading] = useState(true);

  const loadProviders = useCallback(async () => {
    try {
      // ⚠️ **必须带 `X-Admin-Token`** —— `/models/providers` 这张面管着用户的
      // 云端 LLM 密钥、而且能**改这台大脑的上游指向** ⇒ 大脑正在把它放到
      // admin 门后面（**没配 token ⇒ fail-closed**）。
      // ⇒ 拿不到钥匙时**就不带那个头**（大脑回 401，说人话）——
      // 绝不塞一个空值头（空串与空串 `ct_eq` 相等 ⇒ 等于带对了）。
      const BRAIN_BASE = encephalonClient.getBaseUrl();
      const response = await fetch(`${BRAIN_BASE}/models/providers`, {
        headers: await adminHeaders(),
      });
      if (!response.ok) throw new Error('Failed to load');
      const result = await response.json();
      setProviders(result);
    } catch (e) {
      console.error('Failed to load providers:', e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { loadProviders(); }, [loadProviders]);

  const handleDeleteProvider = async (id: string) => {
    try {
      const BRAIN_BASE = encephalonClient.getBaseUrl();
      await fetch(`${BRAIN_BASE}/models/providers/${id}`, {
        method: 'DELETE',
        headers: await adminHeaders(),
      });
      await loadProviders();
    } catch (e) {
      console.error('Failed to delete provider:', e);
    }
  };

  const handleDeleteModel = async (providerId: string, modelId: string) => {
    try {
      const BRAIN_BASE = encephalonClient.getBaseUrl();
      await fetch(`${BRAIN_BASE}/models/${providerId}/${modelId}`, {
        method: 'DELETE',
        headers: await adminHeaders(),
      });
      await loadProviders();
    } catch (e) {
      console.error('Failed to delete model:', e);
    }
  };

  const testConnection = async (provider: ModelProvider) => {
    setTestingConnection(provider.id);
    setConnectionStatus(prev => ({ ...prev, [provider.id]: null }));
    try {
      const BRAIN_BASE = encephalonClient.getBaseUrl();
      const response = await fetch(`${BRAIN_BASE}/models/providers/${provider.id}/test`, {
        method: 'POST',
        headers: await adminHeaders(),
      });
      setConnectionStatus(prev => ({ ...prev, [provider.id]: response.ok ? 'success' : 'error' }));
    } catch {
      setConnectionStatus(prev => ({ ...prev, [provider.id]: 'error' }));
    } finally {
      setTestingConnection(null);
    }
  };

  if (isLoading) return <Loading fullScreen text={t('common.loading')} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button variant="primary" icon={<Plus size={18} />} onClick={() => setShowAddProvider(true)}>
          {t('models.addProvider')}
        </Button>
      </div>

      {providers.length === 0 ? (
        <EmptyState
          icon={<Cpu size={48} />}
          title={t('models.noProviders')}
          description={t('models.noProvidersDesc')}
          action={{ label: t('models.addFirstProvider'), onClick: () => setShowAddProvider(true) }}
        />
      ) : (
        providers.map((provider) => (
          <LegacyProviderCard
            key={provider.id}
            provider={provider}
            isExpanded={expandedProvider === provider.id}
            onToggle={() => setExpandedProvider(expandedProvider === provider.id ? null : provider.id)}
            onDelete={() => handleDeleteProvider(provider.id)}
            onDeleteModel={(modelId) => handleDeleteModel(provider.id, modelId)}
            onTest={() => testConnection(provider)}
            isTesting={testingConnection === provider.id}
            connectionStatus={connectionStatus[provider.id]}
          />
        ))
      )}

      <AddProviderModal 
        isOpen={showAddProvider} 
        onClose={() => setShowAddProvider(false)} 
        onSuccess={() => {
          loadProviders();
          // ⚠️ 同页陈旧那一刀（2026-12-03）：别的卡也要看得见新供应商。
          onDataChanged?.();
        }}
        providerTypes={CLOUD_PROVIDER_TYPES}
        defaultApiBase={DEFAULT_API_BASE}
      />
    </div>
  );
}

function LegacyProviderCard({ provider, isExpanded, onToggle, onDelete, onDeleteModel, onTest, isTesting, connectionStatus }: {
  provider: ModelProvider;
  isExpanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
  onDeleteModel: (modelId: string) => void;
  onTest: () => void;
  isTesting: boolean;
  connectionStatus: 'success' | 'error' | null | undefined;
}) {
  const { t } = useTranslation();

  const LOGOS: Record<string, { bg: string; text: string }> = {
    'xiaomi-mimo': { bg: '#ff6900', text: 'MiMo' },
    openai: { bg: '#10a37f', text: 'AI' },
    anthropic: { bg: '#d4a574', text: 'AN' },
    google: { bg: '#4285f4', text: 'GO' },
    deepseek: { bg: '#6366f1', text: 'DS' },
    minimax: { bg: '#00d2d3', text: 'MM' },
    moonshot: { bg: '#8b5cf6', text: 'MS' },
    zhipu: { bg: '#7c3aed', text: 'ZP' },
    qwen: { bg: '#7c3aed', text: 'QW' },
    custom: { bg: '#7f8c8d', text: 'CST' },
  };

  const logo = LOGOS[provider.provider_type] || LOGOS.custom;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex cursor-pointer items-center gap-4 p-4 transition-colors hover:bg-muted/50" onClick={onToggle}>
        <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-md text-sm font-bold" style={{ background: logo.bg, color: '#fff' }}>
          {logo.text}
        </div>
        <div className="flex-1">
          <h3 className="text-base font-semibold text-foreground">{provider.name}</h3>
          <span className="text-xs capitalize text-muted-foreground">{provider.provider_type}</span>
        </div>
        <div className="flex items-center gap-3 text-muted-foreground">
          <Badge variant="default">{t('models.modelsCount', { count: provider.models.length })}</Badge>
          {connectionStatus === 'success' && <CheckCircle size={16} className="text-green-500" />}
          {connectionStatus === 'error' && <XCircle size={16} className="text-red-500" />}
          {isExpanded ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
        </div>
      </div>

      {isExpanded && (
        <div className="flex flex-col gap-4 border-t border-border bg-muted/30 p-4">
          {provider.api_base && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">{t('models.apiBase')}:</span>
              <code className="rounded border border-border bg-card px-2 py-0.5 font-mono text-xs text-foreground">{provider.api_base}</code>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {provider.models.map((model) => (
              <div key={model.id} className="flex items-center gap-3 rounded-md border border-border bg-card p-3">
                <div className="flex-1">
                  <span className="text-sm font-medium text-foreground">{model.name}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{model.model_id}</span>
                </div>
                <div className="flex gap-2">
                  {model.is_default && <Badge variant="success" size="sm">{t('models.default')}</Badge>}
                  {model.supports_vision && <Badge variant="info" size="sm">{t('models.vision')}</Badge>}
                  {/* ⚠️ 输入模态（2026-11-16）—— 说清「吃什么」＋ 来源。 */}
                  <ModelInputModalities
                    modalities={model.input_modalities}
                    source={model.input_modalities_source}
                  />
                </div>
                <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); onDeleteModel(model.id); }}>
                  <Trash2 size={14} />
                </Button>
              </div>
            ))}
          </div>

          <div className="flex gap-2 border-t border-border pt-3">
            <Button variant="secondary" size="sm" icon={<TestTube size={14} />} loading={isTesting} onClick={(e) => { e.stopPropagation(); onTest(); }}>
              {t('models.testConnection')}
            </Button>
            <Button variant="danger" size="sm" icon={<Trash2 size={14} />} onClick={(e) => { e.stopPropagation(); onDelete(); }}>
              {t('common.delete')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

