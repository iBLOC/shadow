import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HardDrive, Cloud, CloudCog, AlertTriangle, Loader2, Save } from 'lucide-react';
import { Button } from '../ui';
import { SettingsCard } from './SettingsCard';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { telencephalonClient } from '../../lib/telencephalonClient';
import type {
  ConfigEntry,
  StorageDefaultsView,
  StorageMigrationStatus,
  StorageMigrationTarget,
} from '../../lib/telencephalonClient';
import { restartApp } from '../../lib/appRestart';
import { StorageMigrationDialog } from './StorageMigrationDialog';

/**
 * **记忆存储**设置 —— 记忆体（海马体 / Lance 数据集）落在哪里。
 *
 * ⚠️ **真相源是端脑的配置中心**（`hippocampus` 段），不是 Tauri 的
 * config.json：端脑的优先级是「控制面 → 宿主目录 → 环境 → 默认」
 * （`telencephalon/src/boot.rs`），所以记忆下落这件事**只有一个主人**。
 *
 * ⚠️ **支持集由 Lance 的 feature 决定**，不是「对象存储有什么」：
 *   * `file://` / 裸路径 —— 本地目录（手机上会被 SELinux 的硬链接限制挡掉）
 *   * `s3://` / `s3a://` —— AWS S3 **及所有 S3 兼容**（MinIO / RustFS / COS S3 模式）
 *   * `oss://` —— 阿里云 OSS（**endpoint 必填**）
 *   GCS / Azure 需要给 lance 加 feature，这里**不宣称**。
 *
 * ⚠️ **两句话必须写在界面上**（否则用户会误以为「保存了就是搬好了」）：
 *   1. 改存储**要重启**才生效（配置在 boot 时读一次）；
 *   2. 换存储**不迁移**已有记忆（Lance 数据集首次创建后就地生根）。
 */

const SECTION = 'hippocampus';
const KEY_URI = 'storage_uri';
const KEY_ACCESS = 'storage_access_key';
const KEY_SECRET = 'storage_secret_key';
const KEY_REGION = 'storage_region';
const KEY_ENDPOINT = 'storage_endpoint';
const KEY_ALLOW_HTTP = 'storage_allow_http';
const KEY_COPY = 'storage_copy_if_not_exists';

/** 读回来的掩码（服务端对 secret 条目这么回）。 */
const MASK = '***';

type Backend = 'local' | 'rustfs' | 's3' | 'oss';

/**
 * **两个根是不是同一个**（比较用）—— 形状不同但同指一个地方 ⇒ 不该触发迁移。
 *
 * ⚠️ 归一规则：**去 `file://` 前缀、去尾部斜杠、Windows 下盘符小写**
 * （`C:/x` 与 `file:///C:/x` 是同一个地方）。⚠️ **不做 `canonicalize`**：
 * 那是服务端 `normalize_base` 的事（要解析符号链接、要处理 `\?\` 前缀），
 * 客户端做一半反而会误判（「一半的归一」＝ 两边都不认的形状）。
 */
function sameRoot(a: string, b: string): boolean {
  const norm = (v: string) => {
    let t = v.trim();
    if (/^file:\/\//i.test(t)) t = t.slice(7);
    t = t.replace(/\/+$/, '');
    return /^[A-Za-z]:/.test(t) ? t.toLowerCase() : t;
  };
  return norm(a) === norm(b);
}


/**
 * **RustFS 预设**（2026-11-13）—— 它是 S3 兼容服务，协议上仍是 `s3://`，
 * 但有三样东西与「公有云 S3」不同，而这三样正是用户最容易填错的地方：
 *
 * 1. **endpoint 必填**（自建服务，没有默认 AWS 端点）；
 * 2. 局域网/本机通常是 **http**（`allow_http` 必须开，否则 object_store 只
 *    肯走 HTTPS，报错还只说 "only HTTPS is allowed"）；
 * 3. 它实现 `If-None-Match: *` ⇒ **copy_if_not_exists 能开**（AWS S3 不支持，
 *    开了反而报错）—— 迁移的「独占创建」语义在它上面是真的。
 */
const RUSTFS_DEFAULT_ENDPOINT = 'http://127.0.0.1:9000';
const RUSTFS_COPY_HEADER = 'header: if-none-match: *';

/**
 * 已有配置属于哪一档。
 *
 * ⚠️ RustFS 与 S3 在磁盘上**同一个 scheme**（`s3://`）⇒ ⇒ 只能从「那三样
 * 特征」反推：copy 头是我们写的那个、且 endpoint 不是云厂商域名 ⇒ 认成
 * RustFS。认不准时落到 `s3`（更常见的那个），不影响保存结果（写下去的是
 * 同一组键）。
 */
function backendOf(uri: string, copyHeader = ''): Backend {
  if (uri.startsWith('oss://')) return 'oss';
  if (uri.startsWith('s3://') || uri.startsWith('s3a://')) {
    return copyHeader.trim() === RUSTFS_COPY_HEADER ? 'rustfs' : 's3';
  }
  return 'local';
}

function valueOf(entries: ConfigEntry[], key: string): string {
  const hit = entries.find((e) => e.key === key);
  if (!hit) return '';
  const v = hit.value;
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v == null) return '';
  return String(v);
}

function secretOf(entries: ConfigEntry[], key: string): string {
  const hit = entries.find((e) => e.key === key);
  if (!hit) return '';
  // 服务端对 secret 条目回掩码 —— 原样显示成「已配置」。
  return typeof hit.value === 'string' && hit.value !== '' ? MASK : '';
}

export function MemoryStorageCard() {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<ConfigEntry[] | null>(null);
  const [appliesWhen, setAppliesWhen] = useState<string>('');
  const [unreadable, setUnreadable] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const [backend, setBackend] = useState<Backend>('local');
  /** 大脑给的**本地默认根**（留空时落这儿）。 */
  const [defaultRoot, setDefaultRoot] = useState('');
  const [location, setLocation] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [region, setRegion] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [allowHttp, setAllowHttp] = useState(false);
  const [copyIfNotExists, setCopyIfNotExists] = useState('');
  // **换根迁移**（2026-11-13）：非 null ⇒ 弹阻塞弹窗并轮询。
  const [migration, setMigration] = useState<StorageMigrationStatus | null>(null);
  const [restarting, setRestarting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setUnreadable('');
    try {
      const [view, defaults] = await Promise.all([
        telencephalonClient.neuron.configSection(SECTION),
        // ⚠️ 默认地址由**大脑**回答（宿主目录 ＋ 平台默认）—— 读不到不该
        // 挡住卡片（它只是提示），所以单独 catch。
        telencephalonClient.hippocampus
          .storageDefaults()
          .catch(() => null as StorageDefaultsView | null),
      ]);
      setEntries(view.entries);
      setAppliesWhen(view.applies_when ?? '');
      setDefaultRoot(defaults?.local_default_root ?? '');
      const uri = valueOf(view.entries, KEY_URI);
      setBackend(backendOf(uri, valueOf(view.entries, KEY_COPY)));
      setLocation(uri);
      setEndpoint(valueOf(view.entries, KEY_ENDPOINT));
      setRegion(valueOf(view.entries, KEY_REGION));
      setAccessKey(secretOf(view.entries, KEY_ACCESS));
      setSecretKey(secretOf(view.entries, KEY_SECRET));
      setAllowHttp(valueOf(view.entries, KEY_ALLOW_HTTP) === 'true');
      setCopyIfNotExists(valueOf(view.entries, KEY_COPY));
    } catch (e) {
      // ⚠️ **读不到 ≠ 没配过** —— 503 是「控制面未连接」，不是「空」。
      setEntries(null);
      setUnreadable(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // **迁移进度轮询**：迁移进行中每秒读一次；到 `done` 就重启应用
  // （存储根只在 boot 时读一次 ⇒ 新根要下一次启动才生效）。
  useEffect(() => {
    if (!migration) return;
    const state = migration.state;
    if (state === 'done') {
      if (!restarting) {
        setRestarting(true);
        void restartApp();
      }
      return;
    }
    if (state === 'failed' || state === 'aborted') return;
    const timer = globalThis.setInterval(() => {
      void telencephalonClient.neuron
        .storageMigration()
        .then((next) => {
          if (next.state !== 'idle') setMigration(next);
        })
        .catch((e) => {
          // ⚠️ 读不到就**停下来并说真话**（不静默重试到天荒地老）：
          // 迁移期 `/hippocampus` 都被挡，这条状态面不受影响；它要是也
          // 读不到，那是大脑真的没了。
          setMigration((prev) =>
            prev
              ? {
                  ...prev,
                  state: 'failed',
                  error: e instanceof Error ? e.message : String(e),
                }
              : prev,
          );
        });
    }, 1000);
    return () => globalThis.clearInterval(timer);
  }, [migration, restarting]);

  const configured = useMemo(
    () => (entries ?? []).some((e) => e.key === KEY_URI),
    [entries],
  );

  /**
   * **迁移的目标**（本地档留空时 ＝「跟随默认」）。
   *
   * ⚠️ **空串不是「没有目标」**（2026-11-15 真机那一格）：端脑把**空 uri**
   * 解释成「搬到宿主默认根去搬、但配置写回空串」⇒ ⇒ 「跟随默认」是一个
   * **持久状态**（宿主默认变了它跟着变）⇒ ⇒ 而不是「把当时那次的默认路径
   * 写死」—— 那样「默认位置」就变成只能看、不能选回去的东西。
   *
   * ⚠️ 远端档留空是**错误**，不是默认（`validate` 会当场拒）。
   */
  const effectiveUri = useCallback((): string => {
    const loc = location.trim();
    if (loc) return loc;
    // 本地档留空 ⇒ 「跟随默认」（端脑知道自己的默认根是哪个：桌面端是
    // 「可执行二进制同目录」，手机上在 App 私有目录里）。
    return backend === 'local' ? '' : '';
  }, [location, backend]);

  /**
   * **默认根的具体 URI**（大脑给的 `local_default_root`）——
   * 比较「当前在哪个根」与「目标在哪个根」时要用**具体**值。
   */
  const defaultUri = useCallback((): string => {
    const root = (defaultRoot ?? '').trim();
    if (!root) return '';
    const normalized = root.split('\\').join('/');
    return normalized.startsWith('file://') ? normalized : `file://${normalized}`;
  }, [defaultRoot]);

  const validate = (): string => {
    // ⚠️ 本地目录**允许留空**（2026-11-13）：空 = 用大脑的默认位置
    // （桌面端是「可执行二进制同目录」，手机上在 App 私有目录里）。
    if (backend === 'local') return '';
    if (!location.trim()) return t('settings.memoryStorage.invalidLocation');
    {
      const prefix = backend === 'oss' ? 'oss://' : 's3://';
      const ok = location.startsWith(prefix) || (backend === 's3' && location.startsWith('s3a://'));
      if (!ok) return t('settings.memoryStorage.invalidScheme', { scheme: prefix });
      const bucket = location.slice(location.indexOf('://') + 3).split('/')[0];
      if (!bucket) return t('settings.memoryStorage.invalidLocation');
    }
    if (backend === 'oss' && !endpoint.trim()) {
      return t('settings.memoryStorage.invalidOssEndpoint');
    }
    if (backend === 'rustfs' && !endpoint.trim()) {
      return t('settings.memoryStorage.invalidRustfsEndpoint');
    }
    return '';
  };

  const putOrDelete = async (key: string, value: string, secret = false) => {
    if (value.trim() === '') {
      // ⚠️ **键本来不存在就不发 DELETE**（真机 2026-11-13 红 toast 那一格
      // 的修法）：切后端时卡片会顺手清 `storage_endpoint`/`storage_region`，
      // 而从没配过远端的用户这两键**不存在** ⇒ 404 ⇒ 全局拦截器弹红 ⇒ ⇒
      // 「保存成功」与红报错同屏（成功长得像失败）。entries 是 load() 刚读
      // 回来的真值，用它决定发不发。
      const exists = (entries ?? []).some((e) => e.key === key);
      if (!exists) return;
      try {
        await telencephalonClient.neuron.deleteConfig(SECTION, key);
      } catch (e) {
        // 竞态兜底：读回来之后被别人删了 ⇒ 404 就是想要的状态；
        // 其余错误（500/503/网络）**必须照抛** —— 吞掉它们＝「控制面
        // 坏了也说保存成功」＝失败长得像成功。
        if (!/404|not_found/i.test(String(e))) throw e;
      }
      return;
    }
    await telencephalonClient.neuron.putConfig(SECTION, key, value.trim(), { secret });
  };

  const save = async () => {
    const problem = validate();
    if (problem) {
      setError(problem);
      setSaved(false);
      return;
    }
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      // ⚠️ **换根要搬数据**（2026-11-13 用户拍板）：目标与当前不同 ⇒ 不要
      // 只改一行 `storage_uri`（那样新根是空库、旧数据留在原处）⇒ 交给
      // 大脑的迁移面：它搬完 → 校验 → 切配置 → 删旧 → 等重启。
      const current = (entries ?? []).find((e) => e.key === KEY_URI)?.value;
      const storedUri = typeof current === 'string' ? current : '';
      // ⚠️ **比较要拿「具体根」比**（不是拿语义比）：
      //   · 当前生效的根 ＝ 配了绝对路径就用它；没配 ⇒ **它就在默认根**；
      //   · 目标根 ＝ 用户填的路径；留空 ⇒ 「跟随默认」⇒ 具体就是默认根。
      const currentUri = storedUri.trim() ? storedUri.trim() : defaultUri();
      const targetUri = effectiveUri();
      const targetConcrete = targetUri || defaultUri();
      const needsMigration = !!currentUri && !sameRoot(currentUri, targetConcrete);
      if (needsMigration) {
        const target: StorageMigrationTarget = {
          // ⚠️ 空串 ＝「跟随默认」（端脑搬去默认根、配置写回空 ⇒ 持久跟随）
          uri: targetUri,
          ...(backend === 'local' ? {} : { endpoint: endpoint.trim() }),
          ...(backend === 's3' ? { region: region.trim() } : {}),
          ...(backend !== 'local' ? { allow_http: allowHttp } : {}),
          ...(backend !== 'local' && copyIfNotExists.trim()
            ? { copy_if_not_exists: copyIfNotExists.trim() }
            : {}),
          ...(accessKey && accessKey !== MASK ? { access_key: accessKey } : {}),
          ...(secretKey && secretKey !== MASK ? { secret_key: secretKey } : {}),
        };
        const started = await telencephalonClient.neuron.startStorageMigration(target);
        setMigration({
          state: started.needs_migration ? 'copying' : 'done',
          restart_required: started.restart_required,
          src: started.src,
          dst: started.dst,
        });
        return;
      }
      await putOrDelete(KEY_URI, location);
      await putOrDelete(KEY_ENDPOINT, backend === 'local' ? '' : endpoint);
      await putOrDelete(KEY_REGION, backend === 's3' ? region : '');
      if (backend !== 'local') {
        await putOrDelete(KEY_ALLOW_HTTP, allowHttp ? 'true' : '');
        await putOrDelete(KEY_COPY, copyIfNotExists);
      }
      // ⚠️ 秘密只在**用户真的输入了新值**时才写（掩码/空 ⇒ 保留原值）。
      if (accessKey && accessKey !== MASK) await putOrDelete(KEY_ACCESS, accessKey, true);
      if (secretKey && secretKey !== MASK) await putOrDelete(KEY_SECRET, secretKey, true);
      setSaved(true);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SettingsCard>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('settings.memoryStorage.loading')}
        </div>
      </SettingsCard>
    );
  }

  if (unreadable) {
    return (
      <SettingsCard
        testId="memory-storage-unreadable"
        icon={<AlertTriangle className="h-4 w-4 text-destructive" />}
        title={t('settings.memoryStorage.unreadableTitle')}
        description={t('settings.memoryStorage.unreadableHint', { reason: unreadable })}
      >
        {/* 原始错误照实显示（支持人员据此区分「没配」与「控制面没连上」）。 */}
        <div
          className="text-xs text-muted-foreground break-all"
          data-testid="memory-storage-unreadable-reason"
        >
          {unreadable}
        </div>
      </SettingsCard>
    );
  }

  const Icon = backend === 'local' ? HardDrive : backend === 's3' ? CloudCog : Cloud;

  return (
    <>
      <SettingsCard
        testId="memory-storage-card"
        icon={<Icon className="h-4 w-4" />}
        title={t('settings.memoryStorage.title')}
        badge={
          configured ? (
            <Badge variant="success">{t('settings.memoryStorage.configured')}</Badge>
          ) : (
            <Badge variant="secondary">{t('settings.memoryStorage.notConfigured')}</Badge>
          )
        }
        description={t('settings.memoryStorage.description')}
      >
      <div className="space-y-4">
        {/* 后端三选一 —— 受 Lance feature 限制（见文件头） */}
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('settings.memoryStorage.backend')}>
          {(['local', 'rustfs', 's3', 'oss'] as Backend[]).map((b) => (
            <Button
              key={b}
              type="button"
              size="sm"
              variant={backend === b ? 'default' : 'outline'}
              data-testid={`memory-storage-backend-${b}`}
              onClick={() => {
                setBackend(b);
                setSaved(false);
                // ⚠️ **RustFS 是「预设」不是新协议**：它写下去的仍是 `s3://`
                // ＋ endpoint，但把三样最容易填错的默认值填好（endpoint 本机、
                // 允许 http、copy 头能开）。用户仍然可以改。
                if (b === 'rustfs') {
                  setEndpoint((prev) => prev.trim() || RUSTFS_DEFAULT_ENDPOINT);
                  setAllowHttp(true);
                  setCopyIfNotExists(RUSTFS_COPY_HEADER);
                }
                // 换后端时把位置换成对应前缀的形状提示（不擅自填内容）。
                setLocation((prev) => {
                  if (b === 'local')
                    return prev.startsWith('s3') || prev.startsWith('oss') ? '' : prev;
                  const prefix = b === 'oss' ? 'oss://' : 's3://';
                  return prev.startsWith(prefix) ? prev : prefix;
                });
              }}
            >
              {t(`settings.memoryStorage.backend_${b}`)}
            </Button>
          ))}
        </div>

        <Input
          label={t('settings.memoryStorage.location')}
          value={location}
          data-testid="memory-storage-location"
          onChange={(e) => setLocation(e.target.value)}
          hint={
            backend === 'local' && defaultRoot
              ? t('settings.memoryStorage.defaultRootHint', { path: defaultRoot })
              : backend === 'local'
              ? t('settings.memoryStorage.locationLocalHint')
              : t('settings.memoryStorage.locationRemoteHint')
          }
          fullWidth
        />

        {backend !== 'local' && (
          <>
            <Input
              label={t('settings.memoryStorage.endpoint')}
              value={endpoint}
              data-testid="memory-storage-endpoint"
              onChange={(e) => setEndpoint(e.target.value)}
              hint={t('settings.memoryStorage.endpointHint')}
              fullWidth
            />
            {backend === 's3' && (
              <Input
                label={t('settings.memoryStorage.region')}
                value={region}
                data-testid="memory-storage-region"
                onChange={(e) => setRegion(e.target.value)}
                fullWidth
              />
            )}
            <Input
              label={t('settings.memoryStorage.accessKey')}
              value={accessKey}
              data-testid="memory-storage-access-key"
              type="password"
              onChange={(e) => setAccessKey(e.target.value)}
              hint={t('settings.memoryStorage.secretHint')}
              fullWidth
            />
            <Input
              label={t('settings.memoryStorage.secretKey')}
              value={secretKey}
              data-testid="memory-storage-secret-key"
              type="password"
              onChange={(e) => setSecretKey(e.target.value)}
              hint={t('settings.memoryStorage.secretHint')}
              fullWidth
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                data-testid="memory-storage-allow-http"
                checked={allowHttp}
                onChange={(e) => setAllowHttp(e.target.checked)}
              />
              {t('settings.memoryStorage.allowHttp')}
            </label>
            <Input
              label={t('settings.memoryStorage.copyIfNotExists')}
              value={copyIfNotExists}
              data-testid="memory-storage-copy-if-not-exists"
              onChange={(e) => setCopyIfNotExists(e.target.value)}
              hint={t('settings.memoryStorage.copyIfNotExistsHint')}
              fullWidth
            />
          </>
        )}

        <div className="flex items-center gap-2">
          <Button
            onClick={() => void save()}
            disabled={saving}
            icon={saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          >
            {saving ? t('settings.memoryStorage.saving') : t('settings.memoryStorage.save')}
          </Button>
          {saved && (
            <span className="text-sm text-muted-foreground" data-testid="memory-storage-saved">
              {appliesWhen === 'restart'
                ? t('settings.memoryStorage.savedPendingRestart')
                : t('settings.memoryStorage.saved')}
            </span>
          )}
        </div>

        {error && (
          <div className="text-sm text-destructive" data-testid="memory-storage-error">
            {error}
          </div>
        )}

        {/* ⚠️ 两件必须说的事：要重启、（现在**会**迁移了）；外加优先级。 */}
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>{t('settings.memoryStorage.pendingRestartHint')}</p>
          <p>{t('settings.memoryStorage.migrationHint')}</p>
          <p>{t('settings.memoryStorage.priorityHint')}</p>
        </div>
      </div>
      </SettingsCard>

      {migration && (
        <StorageMigrationDialog
          status={migration}
          restarting={restarting}
          onRetry={() => {
            // 重试 = 关掉旧记录再发一次：先让大脑把失败记录清掉（放弃），
            // 再用卡片上**当前**的输入重发。
            void telencephalonClient.neuron
              .cancelStorageMigration()
              .catch((e) => {
                // ⚠️ **取消失败不许静悄悄** —— 取消失败后紧接着的那次重发多半
                // 也会失败 ⇒ ⇒ 原话进控制台（不许「取消不了」被当成「已取消」）。
                console.warn('[MemoryStorageCard] 取消存储迁移失败（继续走重试）：', e);
              })
              .then(() => {
                setMigration(null);
                setRestarting(false);
                void save();
              });
          }}
          onAbort={() => {
            void telencephalonClient.neuron
              .cancelStorageMigration()
              .catch((e) => {
                // ⚠️ **取消失败不许静悄悄** —— 取消失败后紧接着的那次重发多半
                // 也会失败 ⇒ ⇒ 原话进控制台（不许「取消不了」被当成「已取消」）。
                console.warn('[MemoryStorageCard] 取消存储迁移失败（继续走重试）：', e);
              })
              .then(() => {
                setMigration(null);
                setRestarting(false);
              });
          }}
        />
      )}
    </>
  );
}
