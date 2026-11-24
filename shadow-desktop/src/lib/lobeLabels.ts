/**
 * 叶区 / agent 的**显示名**（用户语言）。
 *
 * ## 为什么需要这一份
 *
 * ⚠️ 端脑那边只有**英文原名**（`prefrontal` / `temporal` / …）⇒ ⇒ 界面
 * 上每个 agent 都顶着英文名 ⇒ ⇒ 用户原话：「各个agent都是英语名称
 * 这个需要i18n支持」。
 *
 * ⚠️ **这一份是「翻译表」，不是「叶区名单」** —— 叶区**有哪些**由端脑
 * 下发（槽位表 / agent 清单，单一真源）⇒ ⇒ 客户端**不许**自己造那份
 * 名单；这里只负责**把端脑给的那个名字翻成用户语言** ⇒ ⇒ 认不出的名字
 * **原样显示**（不吞、不编）。
 *
 * ⚠️ **键名是字面量**（`t('lobes.prefrontal')`）⇒ ⇒ `check-i18n-key
 * -completeness.mjs` 能钉住「两份词表都得有这一格」⇒ ⇒ 动态键那一族
 * 「判不了」在这一段上**不成立**。
 *
 * ⚠️ **兜底值是英文原名**（不是中文）—— 词表万一缺了键 ⇒ ⇒ 英文界面
 * 显示英文（对）、中文界面显示英文（可接受）⇒ ⇒ **不许**拿中文当兜底
 * （那会让英文界面显示中文＝另一种破相）。
 */
import type { TFunction } from 'i18next';

export function lobeDisplayName(t: TFunction, name: string): string {
  switch (name) {
    case 'prefrontal':
      return t('lobes.prefrontal', 'prefrontal');
    case 'temporal':
      return t('lobes.temporal', 'temporal');
    case 'parietal':
      return t('lobes.parietal', 'parietal');
    case 'occipital':
      return t('lobes.occipital', 'occipital');
    // ⚠️ **海马体**（2026-11-22）—— 端脑槽位表里的真名是 `hippocampus`
    // （以前词表里那个 `memory` 是**过时键名** ⇒ ⇒ 真名来了就把它换掉
    // ⇒ ⇒ 两份词表里不再留一个指不到任何叶区的键）。
    case 'hippocampus':
      return t('lobes.hippocampus', 'hippocampus');
    // ⚠️ **杏仁核**（2026-11-22）—— 用户原话：「杏仁核也需要支持模型
    // 配置」⇒ ⇒ 它进了端脑的槽位表 ⇒ ⇒ 界面也该有它的名字。
    case 'amygdala':
      return t('lobes.amygdala', 'amygdala');
    default:
      // ⚠️ **认不出的名字原样显示** —— 端脑注册了别的东西（WASM agent /
      // 外部 agent）⇒ ⇒ 那是**它自己的名字**，不许吞、不许编。
      return name;
  }
}

/**
 * **原名副行** —— 显示名与端脑给的机器名**不一样**时，才把机器名原样摆
 * 出来（显示名 ＝ 原名时返回 null ⇒ ⇒ 界面**不重复**摆两遍）。
 *
 * ⚠️ **为什么译名之外还要留着机器原名** —— ① 用户要能**抄那个键**进
 * API / 命令行 ⇒ ⇒ 只给「颞叶」他没法抄；② 排查时得对得上**机器上真正
 * 的名字** ⇒ ⇒ 界面上的中文名与端脑登记表里的 `temporal` 必须是**同一个
 * 东西的两种说法** ⇒ ⇒ 这也是本仓最重的那条反面模式（界面说的与机器做
 * 的对不上 ⇒ ⇒ 失败长得像成功）的兜底。
 *
 * ⚠️ **与移动端 `lobeRawNameLine` 必须同源** —— 两端同一条规则、逐字对齐
 * （改一边就改另一边）⇒ ⇒ 两边的说法永远一致。
 */
export function lobeRawName(t: TFunction, name: string): string | null {
  const display = lobeDisplayName(t, name);
  return display === name ? null : name;
}
