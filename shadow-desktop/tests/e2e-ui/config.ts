import { encephalonServerUrl } from '../support/encephalon-endpoint';

export const TEST_CONFIG = {
  // Real credentials come from the environment — specs that need the key
  // self-skip via test.skip(!TEST_CONFIG.MIMO_API_KEY) when it is unset.
  MIMO_API_KEY: process.env.MIMO_API_KEY ?? '',
  MIMO_API_BASE: 'https://api.xiaomimimo.com/v1',
  // ⚠️ **单一真源**（2026-12-10）：端脑地址**不在这里抄一份** ⇒ ⇒ 抄一份 = 第二个
  //    真源 ⇒ ⇒ 改一处、别处烂掉 ⇒ ⇒ 取址逻辑见 `../support/encephalon-endpoint`。
  ENCEPHALON_URL: encephalonServerUrl(),
};
