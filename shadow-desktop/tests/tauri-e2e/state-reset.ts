export interface ResetFlags {
  agents?: boolean;
  conversations?: boolean;
  mcp?: boolean;
  lance?: boolean;
  re_seed_default_lobes?: boolean;
}

export async function stateReset(flags: ResetFlags = {}): Promise<void> {
  const body = {
    agents: true,
    conversations: true,
    mcp: true,
    lance: true,
    re_seed_default_lobes: true,
    ...flags,
  };
  // ⚠️ **脑面端口是随机的**（2026-12-10 随机端口那一刀）⇒ ⇒ 这里**不许**写死
  //    60080 ⇒ ⇒ 那个口上坐着的可能是**别人的大脑**⇒ ⇒ 复位会把**别人的状态**
  //    清掉 ⇒ ⇒ 而且本机 60080 上就坐着一台**真的端脑面**。
  // ⇒ ⇒ 口由夹具的 `global-setup` **显式**给出（它挑了一个空闲口）。
  const baseUrl = process.env.SHADOW_TELENCEPHALON_URL;
  if (!baseUrl) {
    throw new Error(
      'SHADOW_TELENCEPHALON_URL 没设 ⇒ ⇒ 不知道脑面在哪个口（桌面端的脑面端口是随机的）'
    );
  }
  const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/api/telencephalon/admin/test/reset`, {
    method: 'POST',
    headers: {
      'X-Admin-Token': process.env.SHADOW_TEST_ADMIN_TOKEN ?? '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    throw new Error(`stateReset failed: ${resp.status} ${await resp.text()}`);
  }
}