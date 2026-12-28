/**
 * 时间线 ⇄ 脑面 —— **网络那一跳的胶水**（读口 ＋ 问句检索口）。
 *
 * ## 分层（不许越界）
 *
 * · `lib/chatTimeline.ts` —— **纯逻辑**（模型 ＋ 严格解析），无网络；
 * · `lib/encephalonClient.ts` —— **取回原样**（不解析、不改形状）；
 * · **本文件** —— 把两者接起来，并把「读不到」分族。
 *
 * ## 契约
 *
 * · 读口：热记忆规格 §13.3（唯一读口 ＋ 游标信封）；
 * · 问句检索口：§14.2；
 * · 形状不认识 ⇒ **报错**，不是空列表（§13.6）—— 那是「取不到」与「没有」的分别。
 */

import { EncephalonError, encephalonClient } from './encephalonClient';
import {
  RecallUnavailableError,
  parseHistoryPage,
  parseRecallResponse,
  type HistoryPage,
  type RecallResponse,
} from './chatTimeline';

/** 读口查询（游标**不透明** ⇒ 前端只原样传，不构造、不解析）。 */
export interface HistoryQuery {
  limit?: number;
  /** 更早一页（§13.3）。 */
  before?: string;
  /** 更新一页（§13.3）。 */
  after?: string;
  /** 定位到某一条（§13.3）。 */
  at?: string;
}

/**
 * 取一页正本历史 —— **严格解析**（§13.3）。
 *
 * ⚠️ **形状不认识 ⇒ 抛 HistoryShapeError**（不是空列表）
 * ⇒ ⇒ 界面据此给「加载失败 ＋ 重试」，**不假装这一段没有历史**。
 */
export async function loadHistoryPage(
  sessionId: string,
  query: HistoryQuery = {},
): Promise<HistoryPage> {
  const raw = await encephalonClient.fetchSessionHistory(sessionId, query);
  return parseHistoryPage(raw);
}

/**
 * 问一句 —— **严格解析**（§14.2／§14.4）。
 *
 * ⚠️ **「未就绪」与「没找到」是两件事**：
 * · 端点 404／未实现 ⇒ RecallUnavailableError('not_implemented')；
 * · 回包形状不认识 ⇒ RecallUnavailableError('bad_shape')；
 * · 其它失败 ⇒ RecallUnavailableError('failed')；
 * ⇒ ⇒ 三族都**不是**「没找到相关内容」⇒ ⇒ 界面给**有设计的降级状态**（§5.5）。
 */
export async function askRecall(
  sessionId: string,
  question: string,
): Promise<RecallResponse> {
  try {
    const raw = await encephalonClient.recallSession(sessionId, { question });
    return parseRecallResponse(raw);
  } catch (err) {
    throw toRecallUnavailable(err);
  }
}

/** 把「读不到」分族 —— **未就绪 ≠ 没找到**（§14.4）。 */
export function toRecallUnavailable(err: unknown): RecallUnavailableError {
  if (err instanceof RecallUnavailableError) return err;
  if (err instanceof EncephalonError) {
    if (err.status === 404 || err.status === 405 || err.status === 501) {
      return new RecallUnavailableError(
        'not_implemented',
        'recall endpoint not available yet: HTTP ' + err.status,
      );
    }
    return new RecallUnavailableError('failed', err.message);
  }
  return new RecallUnavailableError(
    'failed',
    err instanceof Error ? err.message : String(err),
  );
}
