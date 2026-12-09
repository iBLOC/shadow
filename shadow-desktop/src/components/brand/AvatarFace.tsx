/**
 * 「影」的那张脸 —— 对话页右上角那一枚小的。
 *
 * ## 形态分两档（方案见 `docs/superpowers/specs/2026-12-09-avatar-system-design.md`）
 *
 * · **这一档** ＝ 一枚**小的**（28 px）⇒ ⇒ 用 2D 静态图（512×512 方图裁成圆）。
 * · **另一档** ＝ 数字人屏幕（全屏、嘴型跟 TTS 同步）⇒ ⇒ 那一档才用 VRM。
 *
 * ⚠️ 40 px 的 3D 模型在对话页右上角是个糊团 ⇒ ⇒ VRM **不进**这一格。
 * 但这一格**没有写死成「一张图片」**：形态由 renderer 决定 ⇒ ⇒ 将来加 renderer
 * （vrm／动画）时，调用方（对话页）**一个字都不用改**。
 *
 * ## 资产纪律
 *
 * 这张图是**投影产物**：`brand/gen-avatar.mjs` 从 `brand/avatar/` 的原画投出来的
 * ⇒ ⇒ 改了原画忘了重投影 ⇒ ⇒ `node brand/gen-avatar.mjs --check` 当场红。
 */

/** 默认那张脸的路径 —— 与 `brand/gen-avatar.mjs` 的桌面端投影一一对应。 */
export const AVATAR_DEFAULT_SRC = '/shadow-avatar.png';

export interface AvatarFaceProps {
  /** 直径（px）。 */
  size?: number;
  /**
   * **用户自定义形象**的 URL（null / 空串 ＝ 用投影进来的默认那张脸）。
   *
   * ⚠️ 这一格是「允许用户自定义形象」的**接缝**，不是功能：
   * ⇒ 挑图入口（选文件 → 落盘 → 记配置）还没建 ⇒ ⇒ 现在产品里恒为空。
   * ⇒ 接缝先钉住 ⇒ ⇒ 将来加 picker 时**只改调用方**，这个组件不用动。
   */
  src?: string | null;
  /** 读屏念出来的那句话（也是图片的 alt）。 */
  label?: string;
  className?: string;
}

export function AvatarFace({
  size = 28,
  src = null,
  label = 'Shadow',
  className = '',
}: AvatarFaceProps) {
  const resolved = src && src.trim() !== '' ? src : AVATAR_DEFAULT_SRC;
  return (
    <img
      src={resolved}
      width={size}
      height={size}
      alt={label}
      data-testid="avatar-face"
      className={`shrink-0 rounded-full object-cover ${className}`.trim()}
    />
  );
}
