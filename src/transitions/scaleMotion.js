/**
 * 尺度运动的纯数值部分。
 * 标尺指数、插值后的参照物序号与图层透明度是三种不同的量。
 * 先映射位置再求可见度，事件是否被消费由上层控制器决定。
 * @module transitions/scaleMotion
 * @see [useFrameLoop.js](../composables/useFrameLoop.js) 调用入口 · scalePosition
 * @see [useScale.js](../composables/useScale.js) 调用入口 · minScale、maxScale
 * @see [useScaleCamera.js](../composables/useScaleCamera.js) 调用入口 · clampScale、flightDuration、flightProgress、followScale 等
 * @see [guide.test.js](../../tests/guide.test.js) 回归用例 · scaleLayers
 * @see [scale.test.js](../../tests/scale.test.js) 回归用例 · scalePosition、scaleLayers、minScale
 */
export { mix } from '../utils/interpolation.js'
import { timing } from './tuning.js'
import { scales } from '../data/index.js'

export const minScale = 4,
  maxScale = 24
/**
 * 将指数限制在标尺的可操作区间。
 * 边界按完整刻度定义，首末两个参照物仍留有余量。
 * @param value 参与换算的原始数值。
 * @returns 限定后的千米对数。
 * @example 缩到地球直径附近即停止
 *   clampScale(3)
 *   // → 4
 * @example 两个参照点之间保留小数
 *   clampScale(15.4)
 *   // → 15.4
 * @example 超过最大观察尺度时截断
 *   clampScale(26)
 *   // → 24
 */
export const clampScale = (value) => Math.min(maxScale, Math.max(minScale, value))
/**
 * 把指定子区间映射成平滑的进入或退出权重。
 * 先规范化并截断，再让两端的变化速度回到零。
 * @param value 参与换算的原始数值。
 * @param from 此段过渡的起始值。
 * @param to 此段过渡的终止值。
 * @returns 零到一之间的混合系数。
 * @example 转场时间窗尚未开始
 *   ramp(90, 100, 400)
 *   // → 0
 * @example 时长走过四分之一时缓慢起步
 *   ramp(175, 100, 400)
 *   // → 0.15625
 * @example 超过窗口时保持全亮
 *   ramp(440, 100, 400)
 *   // → 1
 */
export function ramp(value, from = 0, to = 1) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * 把真实的距离指数映射到相邻两个参照物之间。
 * 相邻参照物在对数空间中的间距各不相同，需要逐段求值。
 * @param value 参与换算的原始数值。
 * @returns 整数表示参照物编号的小数坐标。
 * @example 地球是第一个参照点
 *   scalePosition(4.105)
 *   // → 0
 * @example 地球与月球之间的对数中点
 *   scalePosition(4.845)
 *   // ≈ 0.5
 * @example 进入银河系时使用第五星层
 *   scalePosition(17.976)
 *   // → 4
 * @example 最后一个参照点仍可精确定位
 *   scalePosition(23.94)
 *   // → 6
 */
export function scalePosition(value) {
  const x = clampScale(value)
  let right = 1
  while (right < scales.length - 1 && x > scales[right].exponent) right++
  const start = scales[right - 1].exponent
  return right - 1 + (x - start) / (scales[right].exponent - start)
}

/**
 * 上一章的拉远镜头和标尺在邻近恒星处共用同一个取景位置。
 * 将连续尺度拆成相互重叠的星空图层。
 * 银河系、本星系群和宇宙网共享同一个尺度参数，各自决定何时显现。
 * @param level 沿七个尺度参照物的连续坐标。
 * @param pullback 从轨道到尺度章节的拉远程度。
 * @returns 各层的显现进度、透明度与远景倍率。
 * @example 太阳系刚拉远时背景仍在显现
 *   scaleLayers(2, 0.29).sky
 *   // → 0.255
 * @example 恒星背景与银河系交接
 *   scaleLayers(3).sky
 *   // → 0.51
 * @example 本星系群逐步浮现
 *   scaleLayers(4.5).group
 *   // → 0.5
 * @example 宇宙网抵达最终取景时不再额外放大
 *   scaleLayers(6).webZoom
 *   // → 1
 */
export function scaleLayers(level, pullback = 1) {
  /**
   * 把单个尺度区间的贡献限制在一段以内。
   * 经过一个区间后，已完成的权重应保持不变。
   * @param x 此层的局部进度。
   * @returns 该区间已经走过的比例。
   */
  const portion = (x) => Math.max(0, Math.min(1, x))
  return {
    /** 从近处恒星向银河星盘的混合权重。 */
    sky: pullback < 0.58 ? (0.51 * pullback) / 0.58 : 0.51 * portion(level - 2) + 0.49 * portion(level - 3),
    /** 银河系收缩成本星系群成员的进度。 */
    group: ramp(level, 4, 5),
    /** 星系群过渡到大尺度结构的进度。 */
    web: ramp(level, 5, 6),
    /** 宇宙网当前的不透明度。 */
    webOpacity: ramp(level, 5, 5.72),
    /** 宇宙网相对于画布中心的倍率。 */
    webZoom: Math.pow(3.4, 6 - level),
  }
}

/**
 * 鼠标、触控板与按行滚动设备统一到像素。由外层决定边界事件是否交还网页。
 * 统一不同设备报告的滚轮距离。
 * 排除浏览器缩放、横向滚动和组合键手势，并限制单次跨度。
 * @param event 触发本次操作的原生事件。
 * @returns 带方向的指数增量，不处理时为零。
 * @example 像素模式的向上滚动
 *   wheelStep({"deltaY": -100, "deltaX": 0, "deltaMode": 0})
 *   // → -0.48
 * @example 按行驱动的鼠标滚轮
 *   wheelStep({"deltaY": 3, "deltaX": 0, "deltaMode": 1})
 *   // ≈ 0.3168
 * @example 按页滚动也要限制步长
 *   wheelStep({"deltaY": 2, "deltaX": 0, "deltaMode": 2})
 *   // → 1.18
 * @example 横向手势保留给列表
 *   wheelStep({"deltaY": 1, "deltaX": 60})
 *   // → 0
 * @example 触控板捏合交由浏览器处理
 *   wheelStep({"deltaY": 30, "ctrlKey": true})
 *   // → 0
 */
export function wheelStep(event) {
  const { deltaMode, deltaY, deltaX } = event
  if (event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(deltaX) > Math.abs(deltaY)) return 0
  const pixels = deltaY * (deltaMode === 1 ? 22 : deltaMode === 2 ? 200 : 1)
  return Math.sign(pixels) * Math.min(1.18, Math.abs(pixels) * 0.0048)
}

/**
 * 离散点击有明确的终点，长途飞行保留匀速段，经过中间尺度时不逐段启停。
 * 按目标与当前位置的距离估计飞行时长。
 * 保留最短起步时间，同时限制跨越全部尺度时的等待。
 * @param distance 两个目标之间的指数差。
 * @returns 动画持续的毫秒数。
 * @example 相邻尺度移动一个数量级
 *   flightDuration(1)
 *   // → 548
 * @example 反向跨越相同距离
 *   flightDuration(-1)
 *   // → 548
 * @example 远距离切换受最大时长限制
 *   flightDuration(20)
 *   // → 2240
 */
export function flightDuration(distance) {
  return Math.min(timing.scaleMax, timing.scaleBase + Math.abs(distance) * timing.scaleStep)
}
/**
 * 计算两端加减速、中部匀速的飞行曲线。
 * 减速段镜像复用起步段，保证交界处的速度连续。
 * @param t 归一化时间。
 * @returns 从起点已走过的距离比例。
 * @example 略早于首帧时保持原位
 *   flightProgress(-0.01)
 *   // → 0
 * @example 加速段内的位移小于匀速位移
 *   flightProgress(0.1)
 *   // ≈ 0.032489
 * @example 中间段沿时间轴对称
 *   flightProgress(0.5)
 *   // → 0.5
 * @example 减速段与起步段镜像
 *   flightProgress(0.9)
 *   // ≈ 0.967511
 */
export function flightProgress(t) {
  const edge = 0.19
  if (t <= 0) return 0
  if (t >= 1) return 1
  if (t < edge) return (t * t) / (2 * edge * (1 - edge))
  if (t > 1 - edge) return 1 - flightProgress(1 - t)
  return (t - edge / 2) / (1 - edge)
}

/**
 * 对实时目标应用按经过时间计算的指数追随。
 * 拖动比滚轮跟得更紧，接近到阈值后精确吸附以结束动画。
 * @param current 此刻可见的尺度指数。
 * @param target 最终希望抵达的指数。
 * @param dt 距上一帧的毫秒数。
 * @param dragging 是否正在直接拖动标尺。
 * @returns 下一帧的镜头指数。
 * @example 一帧内按普通跟随速度接近目标
 *   followScale(5, 6, 16, false)
 *   // ≈ 5.185457
 * @example 手动拖动采用更快响应
 *   followScale(5, 6, 16, true)
 *   // ≈ 5.31679
 * @example 足够接近后直接吸附
 *   followScale(5.9995, 6, 16, false)
 *   // → 6
 * @example 反方向也受最大步长限制
 *   followScale(15, 4, 16, true)
 *   // → 14.584
 */
export function followScale(current, target, dt, dragging) {
  const diff = target - current
  if (Math.abs(diff) < 0.001) return target
  const tau = dragging ? 42 : 78
  const movement = Math.min(1 - Math.exp(-dt / tau), (dt * (dragging ? 0.026 : 0.017)) / Math.abs(diff))
  return current + diff * movement
}
