/**
 * **下载百分比** —— 全端**一把尺**（2026-12-05「下载要百分比」那一刀）。
 *
 * ⚠️ **服务端算好的优先**（它的分母＝「这份计划要下多少字节」⇒ ⇒ 与
 * 续传后的盘上字节同一口径）⇒ ⇒ 服务端没给（老服务端）⇒ ⇒ 按字节自己算。
 *
 * ⚠️ **算不出就是 `undefined`** —— 不许拿「已收字节」冒充百分比（假百分比
 * 比没有更坏：它说「快好了」，其实才下了一个头）。
 *
 * ⚠️ **越界夹在 0..100** —— 脏数据（分子比分母大）不许把进度条画爆。
 *
 * ⚠️ 为什么放在 `lib/` 而不是某个卡片里：桌面端**三处**渲染任务行
 * （模型页表格／模型卡／本机引擎面板）⇒ ⇒ 三份实现＝三份口径＝迟早
 * 漂 ⇒ ⇒ 口径只有**一处**。
 */
export interface PullPercentInput {
  bytes_downloaded: number;
  total_bytes?: number | null;
  percent?: number | null;
}

export function pullPercent(job: PullPercentInput): number | undefined {
  const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));
  if (job.percent != null) return clamp(job.percent);
  if (job.total_bytes && job.total_bytes > 0)
    return clamp((job.bytes_downloaded / job.total_bytes) * 100);
  return undefined;
}
