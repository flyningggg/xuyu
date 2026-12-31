/**
 * 跨页移动的纯几何计算。
 * 起点和终点必须已经换成相同的屏幕坐标，半径为正值。
 * 外层负责调度时间与挂载画布，此处只返回当前帧。
 * @module transitions/bodyFrame
 * @see [useBodyFlights.js](./useBodyFlights.js) 调用入口 · interpolateBody
 * @see [navigation.test.js](../../tests/navigation.test.js) 回归用例 · interpolateBody
 */
import { mix, ease } from './motion.js'

/**
 * 从视图移交给覆盖层的屏幕姿态，起点与终点使用相同的视口坐标系。
 * @typedef {object} BodyFrame
 * @property {number} cx 中心距视口左边缘的像素数。
 * @property {number} cy 中心距视口上边缘的像素数。
 * @property {number} radius 正的投影半径，包含当前局部缩放。
 * @property {number} rotation 纹理横向转角。
 * @property {number} pitch 实际绘制时的俯仰角。
 * @property {number} [cover] 从完整图像到封面特写的比例。
 * @property {number} [portrait] 高精度表面绘制的权重。
 * @property {number} [orbitalBlend] 对轨道光照和粒子表示的混合比。
 * @property {number} [orbitalCount] 总览分辨率使用的点数。
 * @property {number} [orbitalDetailCount] 近景分辨率使用的点数。
 * @property {number} [orbitalDetail] 低密度与高密度粒子的混合权重。
 * @property {object|null} [sunDirection] 从天体指向太阳的三维单位向量。
 * @property {number} [viewYaw] 近景用户调整的水平转角。
 * @property {number} [viewPitch] 近景用户调整的垂直转角。
 * @property {number} [focusDepth] 当前镜头进入近景的程度。
 * @property {number} [lunarExposure] 单独用于月面的亮度修正。
 * @property {boolean|number} [lunarDetails] 月面细节开关或飞行中的过渡权重。
 * @property {number} [progress] 返回轨道时已经走过的比例。
 * @property {number} [veil] 隔开临时画面和实际页面的背景透明度。
 * @property {number} [partnerOpacity] 进入比较时，另一侧天体显示的权重。
 */
/**
 * 求同一天体跨两个视图移动时的瞬时姿态。
 * 角度跨越正负圆周边界时取短弧，近景缩回轨道时按半径的比值变化。
 * 进入对比页先放好主天体，再用剩余时间淡入另一侧。
 * @param {BodyFrame} source 飞行开始前的画面快照。
 * @param {BodyFrame} end 接手画面的目标姿态。
 * @param direction 轨道定位、进入详情或打开比较等转场类别。
 * @param eased 已经缓动的归一化进度。
 * @param elapsed 未经缓动的时间比例。
 * @returns {BodyFrame} 包含光照、遮罩和粒子混合权重的一帧。
 * @example 回到轨道时半程半径为几何平均数
 *   interpolateBody({"radius": 100}, {"radius": 4}, "locate", 0.5, 0.5).radius
 *   // → 20
 * @example 进入详情时沿同一尺度反向拉近
 *   interpolateBody({"radius": 4}, {"radius": 100}, "orbit-detail", 0.5, 0.5).radius
 *   // → 20
 * @example 对比页先保留原天体
 *   interpolateBody({"radius": 80}, {"radius": 100}, "compare-open", 0.5, 0.5).partnerOpacity
 *   // → 0
 * @example 收尾时另一侧完全显现
 *   interpolateBody({"radius": 80}, {"radius": 100}, "compare-open", 1, 1).partnerOpacity
 *   // → 1
 */
export function interpolateBody(source, end, direction, eased, elapsed) {
  const locating = direction === 'locate',
    approaching = direction === 'orbit-detail',
    comparing = direction === 'compare-open'
  const progress = comparing ? ease(elapsed / 0.71) : eased
  const turn = end.rotation - source.rotation
  const spin = Math.atan2(Math.sin(turn), Math.cos(turn))
  const frame = {
    ...source,
    cx: mix(source.cx, end.cx, progress),
    cy: mix(source.cy, end.cy, progress) - 17 * Math.sin(Math.PI * progress),
    radius: mix(source.radius, end.radius, progress),
    rotation: source.rotation + spin * progress,
    cover: mix(source.cover ?? 0, end.cover ?? 0, progress),
    portrait: mix(source.portrait ?? 0, end.portrait ?? 0, progress),
    pitch: mix(source.pitch, end.pitch, progress),
    veil: 0.96 * (1 - ease(progress / 0.78)),
  }
  if (locating) {
    frame.progress = progress
    frame.radius = source.radius * (end.radius / source.radius) ** progress
    frame.orbitalBlend = mix(source.orbitalBlend ?? 0, 1, ease((progress - 0.4) / 0.6))
    frame.orbitalCount = end.orbitalCount
    frame.sunDirection = end.sunDirection
    if (source.sunDirection && end.sunDirection) {
      frame.sunDirection = {
        x: mix(source.sunDirection.x, end.sunDirection.x, progress),
        y: mix(source.sunDirection.y, end.sunDirection.y, progress),
        z: mix(source.sunDirection.z, end.sunDirection.z, progress),
      }
    }
  }
  if (approaching || comparing) {
    frame.radius = source.radius * (end.radius / source.radius) ** progress
    frame.orbitalBlend = (source.orbitalBlend ?? 0) * (1 - ease((progress - 0.25) / 0.75))
    frame.viewYaw = mix(source.viewYaw ?? 0, 0, progress)
    frame.viewPitch = mix(source.viewPitch ?? 0, 0, progress)
    frame.focusDepth = mix(source.focusDepth ?? 0, 0, progress)
    frame.lunarExposure = mix(source.lunarExposure ?? 0, 0, progress)
    frame.lunarDetails = mix(Number(source.lunarDetails || 0), 0, progress)
  }
  if (comparing) frame.partnerOpacity = ease((elapsed - 0.71) / 0.29)
  return frame
}
