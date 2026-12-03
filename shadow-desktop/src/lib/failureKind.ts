/**
 * **失败的那一族** —— 跨面共用（记忆／任务／人格／会话都走它）。
 *
 * ⚠️ **为什么是「一族」而不是「每面一族」** —— 「没配」「没有」「不成立」
 *    「重了」「坏了」是**大脑层**的失败 ⇒ ⇒ 与是哪一面无关 ⇒ ⇒
 *    **一份类型** ⇒ ⇒ 几个面**不会各说各的**。
 *
 * ⚠️⚠️ **两套码空间 ⇒ ⇒ 同一个族** —— 海马体面给的是**字符串族码**
 *    （`not_found` 那种）⇒ ⇒ 端脑面给的是**数字码**（4040 那种）
 *    ⇒ ⇒ 两套码**各有一张「码 ⇒ 族」映射表**（跨语言没法共享一份源码）
 *    ⇒ ⇒ 但**归到的族是同一族** ⇒ ⇒ 界面文案**只有一套**
 *    ⇒ ⇒ 通形:**码空间可以多，族不该多**。
 */
export type FailureKind =
  | 'notConfigured'
  | 'notFound'
  | 'invalidInput'
  | 'conflict'
  | 'serverError'
  | 'unknown';

/**
 * 族 ⇒ 界面那一格的话（**一份**）—— 记忆／任务／会话都走它。
 *
 * ⚠️ **没有族 ⇒ ⇒ 没有话**（`null`）⇒ ⇒ 调用方保留**老句子**
 *    ⇒ ⇒ 零破坏面（一个字都不改）⇒ ⇒ 「没有机器码」与「不认识那一族」
 *    是**两件事**。
 *
 * ⚠️ **与移动端逐字同款**（`lib/utils/failure_kind.dart` 的
 *    `failureKindLabel`）⇒ ⇒ 同一族在两端说**同一句话**
 *    ⇒ ⇒ 跨端一致性由父仓 ⟪check-error-code-parity.mjs⟫ 钉住族**映射**，
 *    而**措辞**由这份词表管（两端各一份词表 ⇒ ⇒ 键名一致）。
 *
 * ⚠️ 每个 `t('…')` 都是**字面量** ⇒ ⇒ i18n 闸扫得到 ⇒ ⇒ 两份词表必须齐。
 */
export function failureKindLabel(
  t: (key: string) => string,
  kind: FailureKind | null,
): string | null {
  if (!kind) return null;
  switch (kind) {
    case 'notConfigured':
      return t('failure.kind.notConfigured');
    case 'notFound':
      return t('failure.kind.notFound');
    case 'invalidInput':
      return t('failure.kind.invalidInput');
    case 'conflict':
      return t('failure.kind.conflict');
    case 'serverError':
      return t('failure.kind.serverError');
    default:
      return t('failure.kind.unknown');
  }
}
