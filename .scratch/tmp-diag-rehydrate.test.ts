// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';

describe('端脑地址 store 的持久化复原（诊断）', () => {
  it('复原后 connection.baseUrl 是什么', async () => {
    localStorage.setItem('shadow-encephalon-store', JSON.stringify({
      state: { connection: { baseUrl: '', apiKey: 'K', userConfigured: false } },
      version: 3,
    }));
    const out: string[] = [];
    const mod = await import('../src/stores/encephalonStore');
    await new Promise((r) => setTimeout(r, 300));
    const s = mod.useEncephalonStore.getState();
    out.push('connection=' + JSON.stringify(s.connection));
    out.push('status=' + JSON.stringify(s.status) + ' lobes=' + JSON.stringify(s.lobes) + ' supervisor=' + JSON.stringify(s.supervisor));
    out.push('keys=' + JSON.stringify(Object.keys(s)));
    writeFileSync('C:/Projects/iBLOC/shadow/.scratch/diag-rehydrate.txt', out.join('\n'), 'utf8');
    expect(true).toBe(true);
  });
});
