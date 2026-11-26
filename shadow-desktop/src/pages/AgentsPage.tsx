import { SettingsPage } from '../pages/SettingsPage';

/**
 * **智能体**（2026-11-27）—— 规范路径 `/agents`（与移动端逐字同路径）。
 *
 * ⚠️ **为什么是「设置页落到服务节」而不是一个新写的页**：
 * 智能体的全部零件（`InternalAgentCard` / `CustomAgentCard` / MCP 绑定 /
 * `AgentCapabilityPicker`）现在住在 `SettingsPage` 的 `ServiceAndAgentsSection`
 * 里（那个函数 600+ 行，含服务状态与四族 agent 卡片）。
 *
 * 从这个文件里**切代码**的代价：
 *   · 那一节与服务状态交织（`isRunning` 分支贯穿全函数）⇒ ⇒ 切出来的
 *     副本会**立刻漂**（两份实现 ⇒ ⇒ 早晚各说各话，本仓已经吃过几次）；
 *   · 它有既有判据钉着（`SettingsPage` 那一族）。
 *
 * 所以这一格的选择是：**先把「有没有一个能直达的 URL」这一格做实**
 * （契约里 `agents.form.desktop = "page"` 说的就是这件事），
 * 共用**同一份**实现（`SettingsPage`），只是初始落在 `service` 节。
 *
 * ⚠️ 这不等于「智能体已经是独立页」——它是**独立路由 + 共用实现**。
 * 真拆成独立页（含服务状态与 agent 卡片解耦）是后续一刀，那时这个文件
 * 才换成 `<AgentsSection />`。**不许把它说成「已经拆完了」。**
 */
export function AgentsPage() {
  return <SettingsPage initialSection="service" />;
}
