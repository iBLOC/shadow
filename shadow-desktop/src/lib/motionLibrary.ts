/**
 * 动作库管理 —— 前端那一侧的接缝。
 *
 * 契约：**mirage 侧「动作库管理接口」那一刀**（Rust API 与字段见交付文档）。
 *
 * ⚠️ **能力在 mirage 侧** —— 库根目录、清单、导入、删除、改名**全在 mirage**
 *    ⇒ ⇒ 前端**不许**自己管目录、自己解 `.mirage-motion`、自己算校验
 *    ⇒ ⇒ 这一层只做三件事：**收命令**、**把字节原样递过去**、**把结果原样带回来**。
 *
 * ⚠️ **失败要分型** —— 「那条没装」／「越界」／「真失败」／「接口不可用」
 *    这四件事**处置完全不同** ⇒ ⇒ 后端给的 `kind` **原样带出来**
 *    ⇒ ⇒ 界面按它分派（安静跳过／当安全事件／显示原因原文）
 *    ⇒ ⇒ **不许合成一句「导入失败」**。
 *
 * ⚠️ **web 构建没有这一层** —— 命令调不到 ⇒ ⇒ 界面说「这个构建没有动作库接口」
 *    （不是一句「加载失败」）。
 */
import { safeInvokeOrThrow } from './tauriSafe';
import { isTauri } from './platform';

/** 来源：`builtin`（内置）／`user`（用户库）—— **由后端说**（客户端不自己分）。 */
export type MotionOrigin = 'builtin' | 'user';

/** 库里的一条动作 —— 与 Rust 侧 `MotionLibraryEntryDto` 逐字段对应。 */
export interface MotionEntry {
  /** 稳定身份（内置与用户动作**同域唯一** ⇒ ⇒ 播放就按它）。 */
  id: string;
  /** 显示名（**原样**，可以是中文；用户条目可改）。 */
  displayName: string;
  /** 来源（后端说的，客户端不猜）。 */
  origin: MotionOrigin;
  /** 库里的文件名（内置那七条没有文件 ⇒ ⇒ 空串）。 */
  fileName: string;
  /** 文件的完整路径（内置条目是空串）。 */
  path: string;
  /** 字节数。 */
  sizeBytes: number;
  /** 时长（毫秒）。 */
  durationMs: number;
  /** 名义帧率。 */
  fps: number;
  /** 动了几根骨。 */
  boneCount: number;
  /** 几个关键帧。 */
  keyCount: number;
  /** 语义标签。 */
  tags: string[];
  /** 文件**此刻**在不在位（有人在库外把它删了 ⇒ ⇒ 这一条是「未安装」）。 */
  installed: boolean;
}

/** 库根目录 —— mirage 说了算（前端不拼路径）。 */
export interface MotionLibraryRoot {
  root: string;
}

/** 清单 —— **外加两处「真话」**（不许静默缺一块）。 */
export interface MotionLibraryList {
  /** 全部条目（内置在前、用户在后 —— 顺序由后端定）。 */
  entries: MotionEntry[];
  /** 内置那七条读不出来时的原因（没有就是没事）。 */
  builtinError: string | null;
  /** 索引读不出来时的原因（没有就是没事）。 */
  loadError: string | null;
  /** 生效的库根目录。 */
  root: string;
}

/** 失败分型 —— 与 Rust 侧 `MotionLibraryErrorKind` 一一对应。 */
export type MotionFailureKind =
  | 'not_installed'
  | 'out_of_scope'
  | 'failed'
  | 'unavailable';

/** 那一族分型（界面按它分派，不自己猜）。 */
export const MOTION_FAILURE_KINDS: readonly MotionFailureKind[] = [
  'not_installed',
  'out_of_scope',
  'failed',
  'unavailable',
];

/**
 * 一次调用的结果 —— **成功与失败都要说得清**。
 *
 * ⚠️ 失败带 `kind`（分型用）＋ `reason`（**后端原话**）。
 */
export type MotionLibraryCall<T> =
  | { ok: true; value: T }
  | { ok: false; kind: MotionFailureKind; reason: string };

/**
 * 把一次失败**拆成**「分型 ＋ 原话」。
 *
 * ⚠️ **不许合成一句「导入失败」** —— 后端说了什么就带什么
 *    ⇒ ⇒ 界面那一行是**后端的原话**（诊断文本，不塞进 i18n 模板）。
 */
export function toMotionLibraryFailure(e: unknown): {
  kind: MotionFailureKind;
  reason: string;
} {
  if (e && typeof e === 'object') {
    const obj = e as { kind?: unknown; message?: unknown };
    const message =
      typeof obj.message === 'string' && obj.message.trim() !== '' ? obj.message : null;
    const kind =
      typeof obj.kind === 'string' &&
      (MOTION_FAILURE_KINDS as readonly string[]).includes(obj.kind)
        ? (obj.kind as MotionFailureKind)
        : 'failed';
    if (message) return { kind, reason: message };
  }
  if (e instanceof Error) return { kind: 'failed', reason: e.message };
  if (typeof e === 'string' && e.trim() !== '') return { kind: 'failed', reason: e };
  return { kind: 'failed', reason: '后端没说出原因' };
}

async function callLibrary<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<MotionLibraryCall<T>> {
  try {
    const value = await safeInvokeOrThrow<T>(cmd, args);
    return { ok: true, value };
  } catch (e) {
    const { kind, reason } = toMotionLibraryFailure(e);
    // ⚠️ **web 构建 ⇒ 「接口不可用」** —— 不是「操作失败」。
    return { ok: false, kind: isTauri() ? kind : 'unavailable', reason };
  }
}

/** 库根目录 —— mirage 说了算。 */
export function fetchMotionLibraryRoot(): Promise<MotionLibraryCall<MotionLibraryRoot>> {
  return callLibrary<MotionLibraryRoot>('motion_library_root');
}

/**
 * 清单 —— 内置 ＋ 用户库。
 *
 * ⚠️ **没有「换一个库」这一格** —— 库根由 mirage 决定（客户端不许拼路径）。
 */
export function fetchMotionLibrary(): Promise<MotionLibraryCall<MotionLibraryList>> {
  return callLibrary<MotionLibraryList>('motion_library_list');
}

/**
 * 导入一个动作文件。
 *
 * ⚠️ **字节原样递过去** —— 前端不解魔数、不解轨、不算摘要
 *    ⇒ ⇒ 「这是不是合法的动作文件」**由 mirage 判**。
 */
export function registerMotion(
  fileName: string,
  bytes: Uint8Array,
): Promise<MotionLibraryCall<MotionEntry>> {
  return callLibrary<MotionEntry>('motion_library_register', {
    fileName,
    bytes: Array.from(bytes),
  });
}

/** 删除一条（内置那七条由 mirage 拒）。 */
export function deleteMotion(id: string): Promise<MotionLibraryCall<boolean>> {
  return callLibrary<boolean>('motion_library_delete', { id });
}

/** 改显示名（改的是名字，不是 id）。 */
export function renameMotion(
  id: string,
  displayName: string,
): Promise<MotionLibraryCall<boolean>> {
  return callLibrary<boolean>('motion_library_rename', { id, displayName });
}

/**
 * 读一个本地文件的字节。
 *
 * ⚠️ **为什么用 FileReader 而不是 `file.arrayBuffer()`** —— 老 webview
 *    与 jsdom 那一族没有 `Blob.arrayBuffer` ⇒ ⇒ 失败会长得像「文件读不出来」。
 */
export function readFileBytes(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const buf = reader.result;
      if (!(buf instanceof ArrayBuffer)) {
        reject(new Error(`读这个文件读不出字节（${file.name}）`));
        return;
      }
      resolve(new Uint8Array(buf));
    };
    reader.onerror = () => reject(new Error(`读不了这个文件：${file.name}`));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * 内置动作那七条 —— **id 与顺序不许改**（这一份是判据钉住的那一份）。
 *
 * ⚠️ **顺序也有意义** —— 它与 mirage 侧内置动作库的顺序**逐条一致**
 *    ⇒ ⇒ 界面按 index 取也对得上。
 */
export const BUILTIN_MOTION_IDS = [
  'gaze_sway',
  'weight_shift',
  'nod',
  'talk_emphasis',
  'greet_wave',
  'look_around',
  'turn_around',
] as const;
