import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../platform';
import {
  BUILTIN_MOTION_IDS,
  deleteMotion,
  fetchMotionLibrary,
  fetchMotionLibraryRoot,
  registerMotion,
  renameMotion,
  toMotionLibraryFailure,
} from '../motionLibrary';

/**
 * 动作库那一层（前端接缝）—— 判据钉的是**契约与失败分型**。
 *
 * ⚠️ **失败不许被合成一句废话** —— 后端给了「分型 ＋ 原话」，
 *    这一层要**原样**带出来（界面照它显示）。
 *
 * ⚠️ **三族不许合并** —— 「本来就没有」「越界」「真失败」处置完全不同
 *    ⇒ ⇒ 这一层不许把它们揉成一句「操作失败」。
 *
 * ⚠️ **命令名要钉住** —— 命令名是桌面端与 Rust 那一层的契约
 *    ⇒ ⇒ 改名 ⇒ ⇒ 这一族判据当场红（不是「忘了改也能过」）。
 */

// ⚠️ **平台判据** —— 这一层只在 Tauri 里跑（web 构建没有这些命令）。
vi.mock('../platform', () => ({ isTauri: vi.fn(() => true) }));

beforeEach(() => {
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(invoke).mockReset();
});

const BUILTIN = {
  id: 'greet_wave',
  displayName: '挥手',
  origin: 'builtin',
  fileName: '',
  path: '',
  sizeBytes: 0,
  durationMs: 1200,
  fps: 30,
  boneCount: 3,
  keyCount: 9,
  tags: ['greet'],
  installed: true,
};

describe('动作库那一层 —— 命令名与失败分型', () => {
  it('❶ 清单走 motion_library_list，返回原样', async () => {
    const list = {
      entries: [BUILTIN],
      builtinError: null,
      loadError: null,
      root: 'C:\\Users\\me\\AppData\\Local\\mirage\\motions',
    };
    vi.mocked(invoke).mockResolvedValueOnce(list);

    const r = await fetchMotionLibrary();
    expect(r.ok).toBe(true);
    expect(invoke).toHaveBeenCalledWith('motion_library_list', undefined);
    if (r.ok) expect(r.value).toEqual(list);
  });

  it('❷ 失败 ⇒ ⇒ **后端的原话 ＋ 分型**原样透出', async () => {
    vi.mocked(invoke).mockRejectedValueOnce({
      kind: 'failed',
      message: 'x.mirage-motion 不是合法的 .mirage-motion：魔数是 "not "，要的是 "MGMO"',
    });

    const r = await registerMotion('bad.mirage-motion', new Uint8Array([1, 2, 3]));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toContain('MGMO');
      expect(r.kind).toBe('failed');
      // ⚠️ **不许合成一句「导入失败」**。
      expect(r.reason).not.toBe('导入失败');
    }
  });

  it('❸ 三族不许合成一句（**处置完全不同**）', async () => {
    vi.mocked(invoke).mockRejectedValueOnce({
      kind: 'not_installed',
      message: '动作库里没有 u_x',
    });
    const gone = await deleteMotion('u_x');
    expect(gone.ok).toBe(false);
    if (!gone.ok) expect(gone.kind).toBe('not_installed');

    vi.mocked(invoke).mockRejectedValueOnce({
      kind: 'out_of_scope',
      message: 'x.mirage-motion 不在动作库目录里面',
    });
    const scope = await deleteMotion('u_x');
    expect(scope.ok).toBe(false);
    if (!scope.ok) expect(scope.kind).toBe('out_of_scope');

    vi.mocked(invoke).mockRejectedValueOnce({
      kind: 'failed',
      message: '磁盘写不下去了',
    });
    const failed = await deleteMotion('u_x');
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.kind).toBe('failed');
  });

  it('❹ 导入：命令名对 ＋ 字节原样递过去（不解、不算校验）', async () => {
    vi.mocked(invoke).mockResolvedValueOnce({
      id: 'u_x',
      displayName: 'x',
      origin: 'user',
      fileName: 'x.mirage-motion',
      path: 'C:\\motions\\x.mirage-motion',
      sizeBytes: 3,
      durationMs: 10,
      fps: 30,
      boneCount: 2,
      keyCount: 4,
      tags: [],
      installed: true,
    });

    await registerMotion('x.mirage-motion', new Uint8Array([7, 8, 9]));
    expect(invoke).toHaveBeenCalledWith('motion_library_register', {
      fileName: 'x.mirage-motion',
      bytes: [7, 8, 9],
    });
  });

  it('❺ 删除与改名：命令名 ＋ 参数对（改名改的是**显示名**）', async () => {
    vi.mocked(invoke).mockResolvedValueOnce(true);
    await deleteMotion('u_x');
    expect(invoke).toHaveBeenCalledWith('motion_library_delete', { id: 'u_x' });

    vi.mocked(invoke).mockResolvedValueOnce(true);
    await renameMotion('u_x', '新名字');
    expect(invoke).toHaveBeenCalledWith('motion_library_rename', {
      id: 'u_x',
      displayName: '新名字',
    });
  });

  it('❻ 库根目录走 motion_library_root（**客户端不拼路径**）', async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ root: 'C:\\mirage\\motions' });
    const r = await fetchMotionLibraryRoot();
    expect(invoke).toHaveBeenCalledWith('motion_library_root', undefined);
    if (r.ok) expect(r.value.root).toContain('mirage');
  });

  it('❼ web 构建 ⇒ ⇒ **说真话**（不是一句「加载失败」）', async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const r = await fetchMotionLibrary();
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toContain('web build');
      // ⚠️ **web 构建不是「操作失败」** —— 是「接口不可用」。
      expect(r.kind).toBe('unavailable');
    }
  });

  it('❽ 失败拆分：后端给的是对象就取原话与分型，给的是字符串就取字符串', () => {
    expect(toMotionLibraryFailure({ kind: 'out_of_scope', message: '原话' })).toEqual({
      kind: 'out_of_scope',
      reason: '原话',
    });
    expect(toMotionLibraryFailure({ message: '没有分型' }).kind).toBe('failed');
    expect(toMotionLibraryFailure(new Error('boom')).reason).toBe('boom');
    expect(toMotionLibraryFailure('就是一句话').reason).toBe('就是一句话');
  });

  it('❾ 内置那七条的 id 与顺序**不许改**（判据钉住的那一份）', () => {
    expect([...BUILTIN_MOTION_IDS]).toEqual([
      'gaze_sway',
      'weight_shift',
      'nod',
      'talk_emphasis',
      'greet_wave',
      'look_around',
      'turn_around',
    ]);
  });
});
