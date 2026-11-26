import { SettingsPage } from '../pages/SettingsPage';

/**
 * **身份**（2026-11-27）—— 规范路径 `/identity`（与移动端逐字同路径）。
 *
 * ⚠️ 与 `AgentsPage` 同一套口径：桌面端的身份面（`IdentityPanel`：账号级
 * 身份 + 跨设备导出/导入）住在 `SettingsPage` 的 `DataSection` 里。
 * 这一格先把**独立 URL**做实（契约 `identity.form.desktop = "page"`），
 * 共用同一份实现 ⇒ ⇒ 不产生第二份 `IdentityPanel` 的消费方式。
 *
 * ⚠️ 真拆成独立页（把 `IdentityPanel` 从 `DataSection` 里挪出来、设置那边
 * 只留一个指向 `/identity` 的入口）是后续一刀。
 */
export function IdentityPage() {
  return <SettingsPage initialSection="data" />;
}
