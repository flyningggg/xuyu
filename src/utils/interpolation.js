/**
 * 跨模块共享的标量运算。
 * 平滑曲线分为已归一化与需要截断的两种入口。
 * 不在基础函数里做像素取整，避免小位移连续丢失。
 * @module utils/interpolation
 * @see [motion.js](../transitions/motion.js) 调用入口 · clamp、mix、ease
 * @see [ClosingView.vue](../views/ClosingView.vue) 调用入口 · clamp、mix、ease
 * @see [HistoryOpening.vue](../components/history/HistoryOpening.vue) 调用入口 · clamp、mix、ease
 */
/**
 * 将数值限制在闭区间内。
 * 默认区间适用于归一化进度，角度和倍率可直接传入实际边界。
 * @param value 参与换算的原始数值。
 * @param min 允许的最小值。
 * @param max 允许的最大值。
 * @returns 截断后的数值。
 * @example 截断负的入场进度
 *   clamp(-0.1)
 *   // → 0
 * @example 限制滚轮引起的过度放大
 *   clamp(3.5, 0.5, 3)
 *   // → 3
 * @example 角度范围允许负数
 *   clamp(-0.2, -0.5, 0.5)
 *   // → -0.2
 */
export const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value))
/**
 * 在两个标量之间做线性插值。
 * 不主动限制权重，允许调用方在端点之外延伸轨迹。
 * @param first 插值的起始值。
 * @param last 插值的目标值。
 * @param amount 从起点到终点的权重。
 * @returns 与两个端点同单位的值。
 * @example 向右移动四分之一段
 *   mix(20, 100, 0.25)
 *   // → 40
 * @example 反向飞行沿同一轴返回
 *   mix(100, 20, 0.25)
 *   // → 80
 * @example 超出终点时继续外推
 *   mix(20, 100, 1.1)
 *   // → 108
 */
export const mix = (first, last, amount) => first + (last - first) * amount
/**
 * 计算三次平滑曲线。
 * 输入已经归一化时可直接使用，曲线两端速度为零。
 * @param t 归一化时间。
 * @returns 对应的缓动权重。
 * @example 前四分之一程的位置
 *   smooth(0.25)
 *   // → 0.15625
 * @example 中心位置保持对称
 *   smooth(0.5)
 *   // → 0.5
 * @example 最后四分之一程开始减速
 *   smooth(0.75)
 *   // → 0.84375
 */
export const smooth = (t) => t * t * (3 - 2 * t)
/**
 * 将可能越界的进度转换为安全的缓动值。
 * 滚动早于开场或晚于结束时稳定停在端点。
 * @param value 参与换算的原始数值。
 * @returns 零到一之间的帧权重。
 * @example 镜头尚未进入指定时间窗
 *   ease(-0.2)
 *   // → 0
 * @example 窗口内沿平滑曲线插值
 *   ease(0.25)
 *   // → 0.15625
 * @example 滚动越过窗口后停在终点
 *   ease(1.2)
 *   // → 1
 */
export const ease = (value) => smooth(clamp(value))
