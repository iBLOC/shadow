import { describe, expect, it, afterEach, vi } from 'vitest';

// ⚠️ **单一真源**（2026-12-10）：默认值**不在这里抄一份** ⇒ ⇒ 抄一份 = 第二个真源
//    ⇒ ⇒ 这一条只验「config 的默认 == 真源的默认」（具体值由尺子
//    `tests/lib/endbrainEndpointSource.test.ts` 钉）。
import { ENDBRAIN_SERVER_DEFAULT_URL } from '../support/endbrain-endpoint';

const ORIGINAL = process.env.SHADOW_TELENCEPHALON_URL;

afterEach(() => {
  if (ORIGINAL === undefined) {
    delete process.env.SHADOW_TELENCEPHALON_URL;
  } else {
    process.env.SHADOW_TELENCEPHALON_URL = ORIGINAL;
  }
  vi.resetModules();
});

describe('tests/e2e-ui/config.ts — TELENCEPHALON_URL env override', () => {
  it('defaults to http://127.0.0.1:60080 when SHADOW_TELENCEPHALON_URL is unset', async () => {
    delete process.env.SHADOW_TELENCEPHALON_URL;
    vi.resetModules();
    const mod = await import('../e2e-ui/config');
    expect(mod.TEST_CONFIG.TELENCEPHALON_URL).toBe(ENDBRAIN_SERVER_DEFAULT_URL);
  });

  it('honors SHADOW_TELENCEPHALON_URL when set', async () => {
    process.env.SHADOW_TELENCEPHALON_URL = 'http://10.0.0.42:60080';
    vi.resetModules();
    const mod = await import('../e2e-ui/config');
    expect(mod.TEST_CONFIG.TELENCEPHALON_URL).toBe('http://10.0.0.42:60080');
  });

  it('preserves MIMO_API_KEY / MIMO_API_BASE fields unchanged', async () => {
    delete process.env.SHADOW_TELENCEPHALON_URL;
    vi.resetModules();
    const mod = await import('../e2e-ui/config');
    expect(mod.TEST_CONFIG).toHaveProperty('MIMO_API_KEY');
    expect(mod.TEST_CONFIG).toHaveProperty('MIMO_API_BASE');
    expect(mod.TEST_CONFIG.MIMO_API_BASE).toBe('https://api.xiaomimimo.com/v1');
  });
});