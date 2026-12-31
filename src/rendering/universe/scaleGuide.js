/**
 * 连续缩放中的参照标签。
 * 近处由局部轨道提供地球位置，远处由星盘投影提供太阳位置。
 * 辅助标注不持有相机状态，也不会响应鼠标滚轮。
 * @module rendering/universe/scaleGuide
 * @see [createScalePainter.js](../scene/createScalePainter.js) 调用入口 · drawScaleGuide
 * @see [scaleModels.js](./scaleModels.js) 调用入口 · lunarGuide
 * @see [guide.test.js](../../../tests/guide.test.js) 回归用例 · guidePosition、drawScaleGuide、lunarGuide
 */
import { mix, ramp } from '../../transitions/scaleMotion.js'

/**
 * 直接复用这一帧的投影。标记跟随地球公转和星盘的旋转，不参与镜头控制。
 * 根据当前尺度计算参照点及其名称。
 * 近处跟随地球，拉远后依次转为太阳、银河系和本星系群。
 * @param level 沿七个尺度参照物的连续坐标。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param local 近景天体的投影结果。
 * @param view 星盘和太阳的远景投影。
 * @returns 当前参照物的屏幕位置及显示名称。
 */
export function guidePosition(level, w, h, local, view) {
  if (local) {
    const { earth, cx, cy } = local
    const t = ramp(level, 2.08, 2.56)
    const rim = earth.radius * 0.71 * (1 - ramp(level, 1.14, 1.86))
    const align = ramp(level, 2.56, 2.92)
    return {
      x: mix(mix(earth.x + rim, cx, t), view?.sunX ?? cx, align),
      y: mix(mix(earth.y - rim, cy, t), view?.sunY ?? cy, align),
      name: t < 0.5 ? '地球' : '太阳',
    }
  }
  if (!view) return { x: w * 0.49, y: h * 0.53, name: '太阳' }
  const { sunX, sunY, centerX, centerY, shrink } = view
  const galaxy = ramp(level, 4.18, 4.82)
  const scale = shrink * (1 - ramp(level, 5.35, 5.92))
  return {
    x: mix(w * 0.5, mix(sunX, centerX, galaxy), scale),
    y: mix(h * 0.5, mix(sunY, centerY, galaxy), scale),
    name: galaxy < 0.5 ? '太阳' : level < 5.48 ? '银河系' : '本星系群',
  }
}

const earthCount = 30
/**
 * 估算地月标尺需要的垂直空间。
 * 先预留空间再显示标尺，退出后才逐步收回。
 * @param level 沿七个尺度参照物的连续坐标。
 * @param h 画布逻辑高度，单位像素。
 * @returns 标尺高度、透明度和避让距离。
 * @example 抵达地月系统前隐藏距离文字
 *   lunarGuide(0.6, 600).opacity
 *   // → 0
 * @example 经过地月系统时完全显示
 *   lunarGuide(1, 600).opacity
 *   // → 1
 * @example 拉向行星轨道时释放底部留白
 *   lunarGuide(1.4, 600).reserve
 *   // ≈ 48.35909
 * @example 小高度窗口的标签纵坐标
 *   lunarGuide(1, 180).y
 *   // → 118.8
 */
export function lunarGuide(level, h) {
  const gap = Math.min(h * 0.34, Math.max(70, h * 0.16))
  return {
    /** 留出底部文字所需空间后的标尺高度。 */
    y: h - gap,
    /** 在地月系统附近淡入，再随视野增大淡出。 */
    opacity: ramp(level, 0.66, 0.94) * (1 - ramp(level, 1.06, 1.3)),
    /** 为避免遮住天体需要预留的像素高度。 */
    reserve: (gap + 9) * ramp(level, 0.4, 0.78) * (1 - ramp(level, 1.2, 1.58)),
  }
}
/**
 * 用三十个小地球表示地月距离的数量级。
 * 每五个增加间距，窄屏随可用宽度一起缩小。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param y 纵向坐标。
 * @param opacity 整体透明度，取值范围为零到一。
 */
function drawRuler(ctx, w, y, opacity) {
  const step = Math.min(13, (w * 0.79) / (earthCount + 2))
  const start = (w - step * (earthCount + 1)) / 2
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.textAlign = 'center'
  ctx.font = '11px ui-monospace, monospace'
  for (let i = 0; i < earthCount; i++) {
    const x = start + step * (i + Math.floor(i / 5) * 0.4)
    const r = step * 0.43
    ctx.fillStyle = '#5582be'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#c0dddf'
    ctx.beginPath()
    ctx.arc(x - r * 0.24, y - r * 0.24, r * 0.5, 0, Math.PI * 2)
    ctx.fill()
    if (!i || (i + 1) % 10 === 0) {
      ctx.fillStyle = '#566886'
      ctx.fillRect(x - 0.5, y + r + 2, 1, 3)
      ctx.fillText(String(i + 1), x, y + r + 17)
    }
  }
  ctx.restore()
}

/**
 * 将参照标记绘制在已经完成投影的画面上。
 * 标记只跟随当前图层，避免独立重算轨道导致位置偏差。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param level 沿七个尺度参照物的连续坐标。
 * @param local 近景天体的投影结果。
 * @param view 星盘和太阳的远景投影。
 * @param opacity 整体透明度，取值范围为零到一。
 */
export function drawScaleGuide(ctx, w, h, level, local, view, opacity) {
  if (opacity <= 0) return
  const ruler = local ? lunarGuide(level, h) : null
  if (ruler?.opacity > 0) drawRuler(ctx, w, ruler.y, opacity * ruler.opacity)
  const { x, y, name } = guidePosition(level, w, h, local, view)
  const direction = x > w - 98 ? -1 : 1
  // 地月同框时把文字引到月轨之外，月球经过近地点一侧也不会扫过地球标签。
  const normalOffset = y < 42 ? 22 : -22
  const offset = ruler?.opacity ? mix(normalOffset, Math.max(12, local.cy * 0.08) - y, ruler.opacity) : normalOffset
  ctx.save()
  ctx.globalAlpha = opacity
  const halo = ctx.createRadialGradient(x, y, 0, x, y, 18)
  halo.addColorStop(0, '#fff6d4')
  halo.addColorStop(0.46, '#e9b55f75')
  halo.addColorStop(1, '#efbb5700')
  ctx.fillStyle = halo
  ctx.fillRect(x - 18, y - 18, 36, 36)
  ctx.strokeStyle = '#a26623c9'
  ctx.lineWidth = 0.85
  ctx.beginPath()
  ctx.arc(x, y, 7.5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = '#b06b16'
  ctx.beginPath()
  ctx.arc(x, y, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  const leadLength = Math.hypot(22, offset)
  ctx.moveTo(x + (direction * 22 * 7.5) / leadLength, y + (offset * 7.5) / leadLength)
  ctx.lineTo(x + direction * 22, y + offset)
  ctx.lineTo(x + direction * 35, y + offset)
  ctx.stroke()
  ctx.font = '500 12px "Noto Sans SC", sans-serif'
  ctx.textAlign = direction === 1 ? 'left' : 'right'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 4
  ctx.strokeStyle = '#faf9f8ed'
  ctx.strokeText(name, x + direction * 40, y + offset)
  ctx.fillStyle = '#754710'
  ctx.fillText(name, x + direction * 40, y + offset)
  ctx.restore()
}
