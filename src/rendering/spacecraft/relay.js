/**
 * 嫦娥四号月背通信示意。
 * 直达路径先受月球遮挡，随后展示经中继卫星分段到达地球的过程。
 * 屏幕中的相对大小和位置服务于可读性，未按实际距离绘制。
 * @module rendering/spacecraft/relay
 * @see [historyScenes.js](../../transitions/historyScenes.js) 调用入口 · relayGeometry
 * @see [paintHistory.js](./paintHistory.js) 调用入口 · relayGeometry、relaySignals
 * @see [experiments.test.js](../../../tests/experiments.test.js) 回归用例 · relayGeometry
 * @see [history.test.js](../../../tests/history.test.js) 回归用例 · relayGeometry
 */
import { mix, ramp } from '../../transitions/scaleMotion.js'
import { drawCraft } from './drawCraft.js'

const tau = Math.PI * 2
/**
 * 在相同坐标系中安放地球、月球、着陆器和中继星。
 * 相机和信号动画共同调用，进入通信示意时保持月面位置连续。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @returns 可供各个阶段复用的几何位置。
 * @example 横屏时月球半径受高度约束
 *   relayGeometry(1200, 500).radius
 *   // → 99
 * @example 竖屏时受宽度约束
 *   relayGeometry(390, 800).radius
 *   // ≈ 52.26
 * @example 月背着陆点在月心右侧
 *   relayGeometry(800, 600).lander
 *   // → {"x":535.2,"y":344.4}
 * @example 鹊桥位于直达路径上方
 *   relayGeometry(800, 600).relay
 *   // → {"x":637.6,"y":105}
 */
export function relayGeometry(w, h) {
  const radius = Math.min(w * 0.134, h * 0.198)
  const moon = { x: w * 0.535, y: h * 0.574 }
  return {
    /** 月心位于画布的偏右下方。 */
    moon,
    /** 按较紧的方向限定月球显示尺寸。 */
    radius,
    /** 与月心同高的地面接收方向。 */
    earth: { x: w * 0.181, y: moon.y },
    /** 绕开月球遮挡的中继路径转折点。 */
    relay: { x: w * 0.797, y: h * 0.175 },
    /** 位于背向地球一侧的着陆位置。 */
    lander: { x: moon.x + radius, y: moon.y },
  }
}

/**
 * 双翼太阳能电池板、天线反射面与馈源，按天线指向地球的角度投影。
 * 在转发路径的交点绘制中继卫星。
 * 按局部尺寸投影太阳翼和主体，避免随窗口缩放错位。
 * @param ctx 当前图层的二维绘制上下文。
 * @param x 横向坐标。
 * @param y 纵向坐标。
 * @param size 相对于局部坐标系的大小。
 * @param alpha 当前图层的不透明度。
 */
function spacecraft(ctx, x, y, size, alpha) {
  // 反射面略朝画面左下方，卫星锚点与两段信号的端点保持重合。
  drawCraft(ctx, 'queqiao', x, y, size * 1.32, { yaw: -0.63, pitch: 0.71, roll: 0.32, opacity: alpha })
}
/**
 * 从发射端向接收端逐步延伸信号线。
 * 受遮挡路径单独标识，让直达与转发的区别可见。
 * @param ctx 当前图层的二维绘制上下文。
 * @param from 信号起点。
 * @param to 信号终点。
 * @param amount 信号已经走过的路径比例。
 * @param alpha 当前图层的不透明度。
 * @param blocked 路径是否被月球遮挡。
 */
function line(ctx, from, to, amount, alpha, blocked = false) {
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.strokeStyle = ctx.fillStyle = blocked ? '#aa5929' : '#295ed3'
  ctx.lineWidth = 1.4
  if (blocked) ctx.setLineDash([3, 4])
  const x = mix(from.x, to.x, amount),
    y = mix(from.y, to.y, amount)
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(x, y)
  ctx.stroke()
  if (amount > 0) {
    ctx.beginPath()
    ctx.arc(x, y, 3, 0, tau)
    ctx.fill()
    if (!blocked) {
      ctx.globalAlpha *= 0.16
      ctx.beginPath()
      ctx.arc(x, y, 8, 0, tau)
      ctx.fill()
    }
  }
  ctx.restore()
}
/**
 * 按片段时间顺序演示信号受阻和中继转发。
 * 先呈现月球遮挡，再从着陆器送到鹊桥，最后抵达地球。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param ms 自中继分镜开始的毫秒数。
 */
export function relaySignals(ctx, w, h, ms) {
  const { moon, radius, earth, lander, relay } = relayGeometry(w, h)
  const direct = ramp(ms, 3600, 4210) * (1 - ramp(ms, 4540, 5040))
  const rise = ramp(ms, 4440, 5040)
  const arriving = ramp(ms, 5430, 6380)
  const receive = { x: earth.x + radius * 0.98, y: earth.y - radius * 0.65 }
  // 遮挡阶段只显示从月背尝试直连的虚线，真正的信号从中继星绕行。
  line(ctx, lander, earth, ramp(ms, 3600, 4100), direct, true)
  line(ctx, lander, relay, ramp(ms, 4940, 5430), rise)
  line(ctx, relay, receive, arriving, rise)
  spacecraft(ctx, relay.x, relay.y, Math.min(17, w * 0.054, h * 0.098), rise)
  ctx.save()
  const opacity = ctx.globalAlpha
  ctx.textAlign = 'center'
  ctx.font = '13px "Noto Sans SC",sans-serif'
  ctx.fillStyle = '#455772'
  ctx.globalAlpha = opacity * ramp(ms, 3460, 3980)
  const baseline = Math.min(h - 5, moon.y + radius * 1.18 + Math.min(39, h * 0.13))
  ctx.fillText('地球', earth.x, baseline)
  ctx.fillText('月球', moon.x, baseline)
  ctx.fillText('嫦娥四号', Math.min(w - 30, moon.x + radius * 1.42), baseline)
  ctx.globalAlpha = opacity * direct
  ctx.fillStyle = '#8f4c22'
  ctx.fillText('月球遮挡', moon.x, moon.y - radius - 14)
  ctx.globalAlpha = opacity * rise
  ctx.fillStyle = '#234e9d'
  ctx.fillText('鹊桥', relay.x - Math.min(51, w * 0.17), relay.y - 1)
  ctx.restore()
}
