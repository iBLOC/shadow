/**
 * **跨端文案模板**的占位符替换。
 *
 * ## 为什么单括号
 *
 * 跨端契约要求桌面 i18n 与移动 ARB 的**值逐字相同**（§2.1 硬规矩 2）⇒ ⇒
 * 占位符写法只能取**一种** ⇒ ⇒ 取 Flutter ARB 那一族（单括号 {count}）。
 *
 * ⚠️ **i18next 认的是双括号**（{{count}}）⇒ ⇒ 桌面端**不许**去改 i18next 的
 * 全局插值约定（那会把仓里已有的几百个键全带偏）⇒ ⇒ **在调用点替换**
 * （本模块就是那一个替换点 ⇒ 一处实现、两端同值、零漂移）。
 */

/** 把模板里的 {name} 换成给定的值（**全部**出现处都换）。 */
export function fillCrossEndTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return Object.entries(vars).reduce(
    (acc, [key, value]) =>
      acc.replace(new RegExp('\\{' + key + '\\}', 'g'), String(value)),
    template,
  );
}
