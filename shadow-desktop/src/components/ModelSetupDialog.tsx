import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Server, Loader2, AlertCircle, CheckCircle2, Download } from 'lucide-react';
import { Button, Input, Label } from './ui';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

interface ModelSetupDialogProps {
  open: boolean;
  onClose: () => void;
  userMessage: string;
  onConfigured: () => void;
}

type Provider = 'openai' | 'anthropic' | 'mimo' | 'deepseek' | 'local_minicpm5' | 'local_qwen3';

const PROVIDERS: Array<{
  id: Provider;
  name: string;
  description: string;
  requiresKey: boolean;
  icon: 'cloud' | 'local';
}> = [
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT-4o / GPT-4o-mini / GPT-3.5-turbo',
    requiresKey: true,
    icon: 'cloud',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    description: 'Claude 3.5 / 3.7 Sonnet / Haiku',
    requiresKey: true,
    icon: 'cloud',
  },
  {
    id: 'mimo',
    name: 'Xiaomi Mimo',
    description: 'mimo-v2.6-pro 等（官方当前目录）',
    requiresKey: true,
    icon: 'cloud',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    description: 'deepseek-chat / deepseek-coder',
    requiresKey: true,
    icon: 'cloud',
  },
  {
    id: 'local_minicpm5',
    name: 'MiniCPM5-1B (本地)',
    description: 'OpenBMB MiniCPM5-1B · 1B · Apache-2.0 · 自动从 ModelScope 下载',
    requiresKey: false,
    icon: 'local',
  },
  {
    id: 'local_qwen3',
    name: 'Qwen3-0.6B (本地)',
    description: '阿里 Qwen3-0.6B · Apache-2.0 · 自动下载',
    requiresKey: false,
    icon: 'local',
  },
];

// ⚠️ **`onConfigured` 仍在 props 里，但这一格解构它**（2026-11-22）：
//   成功那一支被删（不可达）⇒ ⇒ 它**暂时没人叫**⇒ ⇒ 但**契约先留着**
//   （调用方不用改）⇒ ⇒ 等端脑真接上「配置 LLM」那个接口、
//   成功那一支重写时**重新解构它**即可。
export function ModelSetupDialog({ open, onClose, userMessage }: ModelSetupDialogProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'pick' | 'configure' | 'testing' | 'success' | 'error'>('pick');
  const [selected, setSelected] = useState<Provider | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setStep('pick');
    setSelected(null);
    setApiKey('');
    setBaseUrl('');
    setError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSelect = (id: Provider) => {
    setSelected(id);
    setStep('configure');
    setError(null);
  };

  const handleSubmit = async () => {
    if (!selected) return;
    setStep('testing');
    setError(null);
    try {
      // ⚠️ **该能力尚未实现** —— Rust 侧**没有** `cortex_configure_llm`
      // 这个 Tauri 命令（`src-tauri/src/lib.rs` 的 `invoke_handler!` 里
      // 压根没注册）⇒ ⇒ 以前那次 invoke 是**死调用**；端脑也**没有**
      // `/api/telencephalon/admin/llm` 这个接口 ⇒ ⇒ 这里**不假装保存成功**
      // （失败长得像成功 ⇒ 用户白等一轮才发现没配成）⇒ ⇒ 如实说「尚未实现」。
      //
      // ⚠️ 旧的落点 `~/.shadow/cortex/llm-config.json` **已不生效** ——
      // `src-tauri/src/**` 里**没有任何一处**读它 ⇒ ⇒ 「下次启动会自动加载」
      // 曾经是界面在**撒谎**（说了一个不存在的落点）。
      throw new Error('该能力尚未实现：端脑还没有「配置 LLM」的接口。');
      // ⚠️ **成功那一支已被删**（2026-11-22）：它在 `throw` **之后** ⇒ ⇒
      //   **不可达**（eslint 10 的 `no-unreachable` 逮到）⇒ ⇒ 而它写的还是
      //   那个**已不生效**的落点 `~/.shadow/cortex/llm-config.json`
      //   （Rust 侧没有读它的地方）⇒ ⇒ 留着它＝**界面里一份够不着的成功态**
      //   ⇒ ⇒ 等端脑真接上 `/api/telencephalon/admin/llm` 之后，
      //   **重新写这一支**（成功 ⇒ `setStep('success')` ＋ 收口），别把它当遗产继承。
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep('error');
    }
  };

  const provider = PROVIDERS.find((p) => p.id === selected);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles size={18} className="text-primary" />
            {t('modelSetup.title', '配置 LLM 模型')}
          </DialogTitle>
          <DialogDescription>
            {userMessage}
          </DialogDescription>
        </DialogHeader>

        {step === 'pick' && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{t('modelSetup.pickProvider', '选择模型来源：')}</p>
            <div className="grid gap-2">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelect(p.id)}
                  className="flex items-start gap-3 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/30"
                >
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                    {p.icon === 'cloud' ? <Server size={16} /> : <Download size={16} />}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-foreground">{p.name}</span>
                      {p.requiresKey && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          {t('modelSetup.requiresKey', '需 API Key')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">{p.description}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 'configure' && provider && (
          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-sm font-medium">{provider.name}</div>
              <div className="text-xs text-muted-foreground">{provider.description}</div>
            </div>
            {provider.requiresKey && (
              <>
                <div>
                  <Label htmlFor="apiKey">{t('modelSetup.apiKey')}</Label>
                  <Input
                    id="apiKey"
                    type="password"
                    placeholder="sk-..."
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    autoFocus
                  />
                </div>
                {(provider.id === 'mimo' || provider.id === 'deepseek') && (
                  <div>
                    <Label htmlFor="baseUrl">
                      {t('modelSetup.baseUrlOptional')}
                    </Label>
                    <Input
                      id="baseUrl"
                      type="text"
                      placeholder={
                        provider.id === 'mimo'
                          ? 'https://api.xiaomimimo.com/v1'
                          : 'https://api.deepseek.com/v1'
                      }
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                    />
                  </div>
                )}
              </>
            )}
            {provider.icon === 'local' && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                <div className="font-medium text-foreground">{t('modelSetup.localModelTitle', '本地模型')}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {t('modelSetup.localModelDesc', '点击保存后，端脑会自动从 ModelScope 下载模型权重（约 700MB），完成后即可使用。')}
                </div>
              </div>
            )}
          </div>
        )}

        {step === 'testing' && (
          <div className="flex items-center gap-3 py-4 text-sm">
            <Loader2 size={18} className="animate-spin text-primary" />
            <span>{t('modelSetup.testing', '正在配置并测试模型...')}</span>
          </div>
        )}

        {step === 'success' && (
          <div className="flex items-center gap-3 py-4 text-sm text-green-600">
            <CheckCircle2 size={18} />
            <span>{t('modelSetup.success', '模型配置成功！正在重新发送您的请求...')}</span>
          </div>
        )}

        {step === 'error' && (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
              <div>
                <div className="font-medium">{t('modelSetup.errorTitle', '配置失败')}</div>
                <div className="mt-1 text-xs">{error}</div>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="mt-4">
          {step === 'pick' && (
            <Button variant="ghost" onClick={handleClose}>
              {t('common.cancel', '取消')}
            </Button>
          )}
          {step === 'configure' && (
            <>
              <Button variant="ghost" onClick={() => setStep('pick')}>
                {t('common.back', '返回')}
              </Button>
              <Button onClick={handleSubmit}>
                {t('modelSetup.save', '保存')}
              </Button>
            </>
          )}
          {step === 'error' && (
            <Button onClick={() => setStep('configure')}>
              {t('common.retry', '重试')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}