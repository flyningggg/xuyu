/**
 * 同一比较槽位中的粒子替换。
 * 先记录两端各自会绘制的点，再对齐数量和路径，最后按进度着色。
 * 采样与逐帧绘制分离，切换期间无需反复遍历地表模型。
 * @module rendering/particles/particleMorph
 * @see [createObjectPainter.js](../scene/createObjectPainter.js) 调用入口 · buildParticleMorph、captureParticles、paintParticleMorph
 * @see [materials.test.js](../../../tests/materials.test.js) 回归用例 · captureParticles
 */
import { mix, ease } from '../../utils/interpolation.js'
/**
 * 绘制记录器保留每个点的中心而非矩形起点，插值尺寸时不会产生额外偏移。
 * @typedef {object} CapturedPoint
 * @property {number} x 采样点的水平中心。
 * @property {number} y 采样点的垂直中心。
 * @property {number} size 代表该粒子的正方形边长。
 * @property {number[]} color 从填充样式解析出的颜色分量。
 * @property {number} opacity 颜色透明度和图层透明度的乘积。
 */
const tau = 2 * Math.PI

/**
 * 将既有点绘制过程记录为一组可配对的样本。
 * 模拟所需的画布方法，省去读取整张位图和逐像素筛选。
 * @param paint 接收绘制上下文的回调。
 * @returns {CapturedPoint[]} 带颜色、尺寸、位置和透明度的粒子。
 */
export function captureParticles(paint) {
  const particles = []
  const colors = new Map()
  const recorder = {
    fillStyle: '',
    globalAlpha: 1,
    /**
     * 把绘制方点的左上角转换成粒子中心。
     * 相同颜色只解析一次，颜色自身的透明度乘以当前图层透明度。
     * @param x 横向坐标。
     * @param y 纵向坐标。
     * @param size 相对于局部坐标系的大小。
     */
    fillRect(x, y, size) {
      let color = colors.get(this.fillStyle)
      if (!color) {
        color = this.fillStyle.match(/\d*\.?\d+/g).map(Number)
        colors.set(this.fillStyle, color)
      }
      particles.push({ x: x + size / 2, y: y + size / 2, size, color, opacity: this.globalAlpha * (color[3] ?? 1) })
    },
  }
  paint(recorder)
  return particles
}

/**
 * 建立出发点、中途散开位置与目标点的对应关系。
 * 按相对序号重采样两组点，最多保留 2900 条路径。
 * 固定每颗粒子的相位和延迟，播放时无需重新抽样。
 * @param {CapturedPoint[]} from 替换之前捕获的粒子数组。
 * @param {CapturedPoint[]} to 新天体对应的粒子数组。
 * @param width 当前画面的有效宽度。
 * @param height 当前画面的有效高度。
 * @returns 用于整段替换动画的粒子轨迹。
 */
export function buildParticleMorph(from, to, width, height) {
  if (!from.length || !to.length) return []
  const count = Math.min(2900, Math.max(from.length, to.length))
  return Array.from({ length: count }, (_, i) => {
    const a = from[Math.floor((i * from.length) / count)]
    const b = to[Math.floor((i * to.length) / count)]
    const reach = Math.sqrt((i * 0.618033989) % 1)
    const lag = ((i * 0.414213562) % 1) * 0.085
    const phase = (i * 2.39996323) % tau
    return {
      a,
      b,
      lag,
      phase,
      x: width * (0.5 + 0.44 * reach * Math.cos(phase)),
      y: height * (0.5 + 0.41 * reach * Math.sin(phase)),
    }
  })
}

/**
 * 根据局部进度让旧天体消散并聚成新天体。
 * 每个样本带有独立延迟，整组透明度由外层画面交接控制。
 * @param ctx 当前图层的二维绘制上下文。
 * @param particles 已配对的粒子轨迹。
 * @param progress 此阶段从零到一的进度。
 * @param opacity 整体透明度，取值范围为零到一。
 */
export function paintParticleMorph(ctx, particles, progress, opacity) {
  if (opacity <= 0) return
  const hue = ease((progress - 0.34) / 0.34)
  for (const { a, b, lag, x, y, phase } of particles) {
    const midway = 0.48 + lag
    const gather = progress >= midway
    const travel = ease(gather ? (progress - midway) / (1 - midway) : progress / midway)
    const curve = Math.sin(Math.PI * travel) * 17 * (gather ? -1 : 1)
    const px = (gather ? mix(x, b.x, travel) : mix(a.x, x, travel)) + curve * Math.cos(phase)
    const py = (gather ? mix(y, b.y, travel) : mix(a.y, y, travel)) + curve * Math.sin(phase)
    const size = mix(a.size, b.size, hue) * (1 - 0.18 * Math.sin(Math.PI * progress))
    ctx.globalAlpha = opacity * mix(a.opacity, b.opacity, hue)
    ctx.fillStyle = `rgb(${Math.round(mix(a.color[0], b.color[0], hue))} ${Math.round(mix(a.color[1], b.color[1], hue))} ${Math.round(mix(a.color[2], b.color[2], hue))})`
    ctx.fillRect(px - size / 2, py - size / 2, size, size)
  }
  ctx.globalAlpha = 1
}
