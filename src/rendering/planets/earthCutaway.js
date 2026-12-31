/**
 * 地球结构的局部剖面。
 * 层序按外到内排列，界面选项与采样桶沿用同一索引。
 * 剖面仅解释内部结构，图中为可读性放大的薄层不参与物理计算。
 * @module rendering/planets/earthCutaway
 * @see [useFrameLoop.js](../../composables/useFrameLoop.js) 调用入口 · paintCutaway
 * @see [DetailView.vue](../../views/DetailView.vue) 调用入口 · layers
 * @see [archive.test.js](../../../tests/archive.test.js) 回归用例 · layers
 */
import { drawPlanet } from './planetMaterial.js'

// 为了让地壳在手机上也能看清，将外侧薄层适当加厚。
// 外核边界和内核边界分别取地球半径的约 55% 和 19%。
export const layers = [
  { name: '地壳', color: '#396ca9', radius: 1, note: '岩石薄壳，厚度从几千米到数十千米。图中加厚显示。' },
  { name: '地幔', color: '#c16742', radius: 0.953, note: '约厚 2,900 千米，主要由可缓慢流动的固态岩石组成。' },
  { name: '外核', color: '#dc9134', radius: 0.546, note: '液态铁镍的流动维持着地球磁场。' },
  { name: '内核', color: '#a74a24', radius: 0.192, note: '半径约 1,220 千米。高压使内核保持固态。' },
]
const begin = -1.24,
  end = 0.97
// 在等面积圆盘上采样，按物质层分桶。重新选择地层时只改变亮度。
const samples = layers.map(() => [])
for (let i = 0; i < 9800; i++) {
  const rho = Math.sqrt((i + 0.5) / 9800)
  const theta = begin + (end - begin) * ((i * 0.61803398875) % 1)
  const layer = rho <= layers[3].radius ? 3 : rho <= layers[2].radius ? 2 : rho <= layers[1].radius ? 1 : 0
  samples[layer].push([rho * Math.cos(theta), rho * Math.sin(theta), 0.78 + 0.22 * Math.sin(i * 2.28)])
}

/**
 * 在地球外观上打开显示内部结构的扇区。
 * 各层粒子位置预先固定，用户切换时只改变对应层的强调程度。
 * @param ctx 当前图层的二维绘制上下文。
 * @param width 当前画面的有效宽度。
 * @param height 当前画面的有效高度。
 * @param rotation 自转或视角绕轴旋转的弧度。
 * @param pitch 相机俯仰角，单位弧度。
 * @param selection 当前强调的地层下标。
 */
export function paintCutaway(ctx, width, height, rotation, pitch, selection) {
  const cx = width * 0.5,
    cy = height * 0.49,
    radius = Math.min(width * 0.37, height * 0.415)
  // 背面是同一个地球渲染器。剖切面朝向镜头，拖动时仍可换到不同经度。
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(cx, cy)
  ctx.arc(cx, cy, radius * 1.1, end, begin + Math.PI * 2)
  ctx.closePath()
  ctx.clip()
  drawPlanet(ctx, 'earth', { cx, cy, radius, rotation, pitch, count: 23000 })
  ctx.restore()
  ctx.save()
  ctx.translate(cx, cy)
  for (const [i, layer] of layers.entries()) {
    const focus = i === selection
    const dot = Math.max(0.87, radius * (focus ? 0.011 : 0.009))
    ctx.fillStyle = layer.color
    for (const [x, y, grain] of samples[i]) {
      ctx.globalAlpha = (focus ? 1 : 0.6) * grain
      ctx.fillRect(radius * x - dot / 2, radius * y - dot / 2, dot, dot)
    }
    ctx.globalAlpha = focus ? 0.98 : 0.4
    ctx.strokeStyle = layer.color
    ctx.lineWidth = focus ? 1.6 : 0.7
    ctx.beginPath()
    ctx.arc(0, 0, radius * layer.radius, begin, end)
    ctx.stroke()
  }
  ctx.restore()
}
