/**
 * 这一轮用户发的图在**资料库**里的 artifactId（发送那一刻归档）。
 *
 * ⚠️ 为什么是模块级一格、而不是塞进工具执行上下文：
 * - 归档发生在 `ConversationPage.handleSendMessage`（拿得到 `stagedImages`）；
 * - 记账工具的执行在 `clientTools.ts`（拿不到页面状态）；
 * - 两边只差**这一轮**的引用 ⇒ ⇒ 一格「最新一轮」就够（聊天是串行的：
 *   新一轮开始前上一轮已经结束）。
 *
 * ⚠️ **只放引用、不放字节** —— 字节在资料库，消息与历史里永不存图片字节。
 */
let currentTurnArtifactIds: string[] = [];

/** 新一轮开始（发送那一刻归档完）⇒ 覆盖上一轮。 */
export function setTurnAttachmentArtifactIds(ids: string[]): void {
  currentTurnArtifactIds = ids.slice();
}

/** 工具执行时读：这一轮的图（记账的**证据图**取第一张）。 */
export function turnAttachmentArtifactIds(): string[] {
  return currentTurnArtifactIds;
}
