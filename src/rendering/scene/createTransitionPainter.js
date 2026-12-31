/**
 * 主线之外的临时过渡画面。
 * 直接跳转和返回开篇使用独立画布，普通纵向阅读仍由主画布完成。
 * 两者通过取景快照和同源时间戳实现连续交接。
 * @module rendering/scene/createTransitionPainter
 * @see [useParticleScene.js](../../composables/useParticleScene.js) 调用入口 · createTransitionPainter
 */
import { drawPlanet, hasPlanetMaterial } from '../planets/planetMaterial.js'
import { projection, guidePoint } from '../particles/eclipse.js'
import { ramp } from '../../transitions/scaleMotion.js'
import { clamp, lerp, smooth, tau, bodyMap } from './math.js'

/**
 * 负责主线章节的临时画面和终章回收。
 * 与常规场景共享星点序列和时钟，不额外启动循环。
 * @param scene 当前画布独享的场景状态。
 * @param {object} cloud 星点和背景绘制接口。
 * @param cloud.starField 提供稳定的背景星点。
 * @param cloud.drawCloud 根据模型点集绘制天体或宇宙网。
 * @param cloud.renderSky 合成日蚀和周围粒子带。
 * @param cloud.skySeconds 读取不同画布共用的天幕时钟。
 * @returns 转场绘制、终章绘制和开篇姿态读取接口。
 */
export function createTransitionPainter(scene, { starField, drawCloud, renderSky, skySeconds }) {
  /**
   * 将时间轴可见节点散为星点并重新组成开篇图形。
   * 以当前收尾帧为准，返回首页时可以直接接管最后一帧。
   */
  function renderClosing() {
    const { progress, x, y, radius, nodes, left, right, rotation = scene.angle, cameraPitch = 0 } = scene.props.closingFrame
    const origins = nodes.length
      ? nodes
      : Array.from({ length: 5 }, (_, i) => ({
          x: scene.width * (0.22 + i * 0.14),
          y: 76,
          active: i === 3,
        }))
    const scatter = ramp(progress, 0.06, 0.4)
    const gather = ramp(progress, 0.27, 0.59)
    const earthWeight = ramp(progress, 0.4, 0.58)
    const nodeOpacity = smooth(clamp(progress / 0.075)) * (1 - smooth(clamp((progress - 0.12) / 0.3)))
    if (nodeOpacity > 0) {
      scene.context.save()
      scene.context.globalAlpha = nodeOpacity * (1 - scatter)
      scene.context.strokeStyle = '#aebbd6'
      const railY = origins[0].y
      scene.context.beginPath()
      scene.context.moveTo(left, railY)
      scene.context.lineTo(right, railY)
      scene.context.stroke()
      scene.context.globalAlpha = nodeOpacity
      for (const [index, node] of origins.entries()) {
        scene.context.beginPath()
        scene.context.arc(
          node.x + (node.x - scene.width * 0.5) * scatter * 0.22,
          node.y + scatter * (24 + index * 10),
          lerp(6.5, 2.2, scatter),
          0,
          tau,
        )
        scene.context.fillStyle = node.active ? '#3458df' : '#faf9f8'
        scene.context.strokeStyle = node.active ? '#3458df' : '#7a89a6'
        scene.context.fill()
        scene.context.stroke()
      }
      scene.context.restore()
    }
    if (progress <= 0.085) return
    if (progress < 0.61) {
      const transition = { closing: { nodes: origins, scatter, gather, earthWeight, density: ramp(progress, 0.09, 0.59) } }
      const spin = rotation + earthWeight * (0.44 * Math.sin(skySeconds() * 0.081) + 0.15)
      drawCloud('abstract', x, y, radius, spin, 9400, lerp(0.61, 1, gather), transition, cameraPitch + 0.04 * earthWeight)
      return
    }
    const { returnProgress = 0, memories = 1 } = scene.props.closingFrame
    const spread = ramp(progress, 0.61, 0.961)
    const ending = 1 - ramp(returnProgress, 0.05, 0.95)
    renderSky(x, y, radius, rotation, cameraPitch, 1, { ending, spread })
    if (progress > 0.88 && memories && scene.props.souvenirs.length) drawMemories(x, y, radius, ramp(progress, 0.88, 1) * memories)
  }
  /**
   * 在收尾图形周围呈现当前会话留下的天体。
   * 局部透明度由收尾进度控制，返回首页时单独淡出。
   * @param x 横向坐标。
   * @param y 纵向坐标。
   * @param r 局部半径。
   * @param alpha 当前图层的不透明度。
   */
  function drawMemories(x, y, r, alpha) {
    const ctx = scene.context
    ctx.save()
    ctx.globalAlpha = alpha
    const pose = projection(r, 0, skySeconds(), 1)
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    for (const [i, id] of scene.props.souvenirs.filter((id) => id !== 'earth').entries()) {
      const phase = [-1.0, 2.48, 0.16][i]
      const point = guidePoint(pose, phase)
      const cx = clamp(x + point.x, 40, scene.width - 40)
      const cy = y + point.y
      const size = clamp(r * 0.124, 11, 24)
      ctx.fillStyle = '#faf9f8e0'
      ctx.beginPath()
      ctx.arc(cx, cy, size * 1.22, 0, tau)
      ctx.fill()
      if (hasPlanetMaterial(id)) {
        drawPlanet(ctx, id, { cx, cy, radius: id === 'saturn' ? size * 0.79 : size, rotation: 0.55, pitch: 0.18, count: 2150 })
      } else drawCloud(id, cx, cy, size * 1.45, 0.55, 820, 0.82, null, 0, ctx)
      ctx.fillStyle = '#36517c'
      const labelY = cy + (cy > y ? size + 16 : -size - 9)
      ctx.strokeStyle = '#faf9f8'
      ctx.lineWidth = 4
      ctx.strokeText(bodyMap[id].name, cx, labelY)
      ctx.fillText(bodyMap[id].name, cx, labelY)
    }
    ctx.restore()
  }
  /**
   * 读取首页此刻的自转与俯仰角。
   * 使用与首屏完全相同的时间系数，避免交接瞬间发生跳转。
   * @returns 下一张画布要继承的两个角度。
   */
  function readOpeningPose() {
    return { rotation: scene.angle + scene.clock * 0.000045, cameraPitch: scene.pitch }
  }
  /**
   * 依据章节类型绘制导航的短过渡。
   * 临时构图采用各页测得的落点，切换结束后由常规画布接手。
   */
  function renderTransfer() {
    const { x, y, radius, rotation, cameraPitch, opacity, arrival } = scene.props.transferFrame
    if (arrival?.kind === 'archive' && arrival.targets.length) {
      const { targets, progress } = arrival
      const fanning = smooth(clamp(progress / 0.83))
      const halo = 1 - smooth(clamp((progress - 0.45) / 0.55))
      const points = starField(240)
      for (let index = 0; index < points.length; index++) {
        const [u, v, light] = points[index]
        const target = targets[index % targets.length]
        const drift = smooth(clamp(progress * (1.35 + light * 0.4)))
        const px = lerp(x, target.x, drift) + (u - 0.5) * lerp(35, 119, fanning)
        const py = lerp(y, target.y, drift) + (v - 0.44) * lerp(35, 99, fanning) - Math.sin(Math.PI * drift) * 25
        const size = 0.7 + light * 1.1
        scene.context.globalAlpha = halo * (0.26 + light * 0.51) * fanning
        scene.context.fillStyle = target.color
        scene.context.fillRect(px, py, size, size)
      }
      scene.context.globalAlpha = 1
      renderSky(x, y, 18, rotation, cameraPitch, opacity * (1 - fanning))
      return
    }
    if (opacity <= 0.01) return
    const ending = arrival?.kind === 'about' ? ramp(arrival.progress, 0.27, 0.96) : 0
    renderSky(x, y, radius, rotation, cameraPitch, opacity, { ending })
  }
  return {
    /** 让最后一批时间节点进入日蚀环带。 */
    renderClosing,
    /** 绘制短跳中间帧，跳过沿途各节内容。 */
    renderTransfer,
    /** 返回首页时对齐相机方向，避免交接闪跳。 */
    readOpeningPose,
  }
}
