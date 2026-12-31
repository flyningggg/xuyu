/**
 * 小组分工的轨道插图。
 * 颜色和角色顺序来自同一份资料，悬停时通过索引关联。
 * 独立画布只在小组页面存在，不依赖主线公转时钟。
 * @module rendering/particles/teamOrbit
 * @see [TeamView.vue](../../views/TeamView.vue) 调用入口 · createTeamOrbit
 */
import { observeCanvas } from '../../utils/canvasSupport.js'
import { drawPlanet, loadPlanetMaps, randomFor } from '../planets/planetMaterial.js'

// 星轨延续站标的倾角。以月心为原点，长短半轴和倾角分别控制大小、透视及朝向。
const tracks = [
  { a: 316, b: 126, tilt: -0.46, start: 5.82, period: 81 },
  { a: 258, b: 138, tilt: -0.21, start: 2.55, period: 67 },
  { a: 278, b: 121, tilt: -0.77, start: 1.15, period: 75 },
]
const tau = Math.PI * 2

/**
 * 每条轨道只采样一次。尘埃集中在轨道附近，少量离散颗粒柔化边缘。
 * 为小组分工创建固定轨道和浮尘。
 * 按索引选择轨道倾角与种子，前景和背景粒子预先分组。
 * @param role 含展示颜色的分工条目。
 * @param index 对应分工的列表下标。
 * @returns 带角色颜色、轨道参数和高亮程度的对象。
 */
function makeTrack(role, index) {
  const track = tracks[index % tracks.length]
  const random = randomFor(737 + index)
  const dust = [[], []]
  for (let i = 0; i < 1550; i++) {
    const t = random() * tau
    const width = 3 + 45 * random() ** 4
    const x = track.a * Math.cos(t) + (random() - 0.5) * width
    const y = track.b * Math.sin(t) + (random() - 0.5) * width
    const grain = 0.45 + random() ** 4 * 1.48
    dust[Number(t < Math.PI)].push({ x, y, grain })
  }
  return { ...track, color: role.color, dust, intensity: 0 }
}

/**
 * 背面尘埃由月球遮挡。轨道短半轴略大于月球半径，三颗星始终可见。
 * 绘制位于主体前方或后方的一段轨道。
 * 节点随周期移动，高亮只影响本轨道的颜色和尺寸。
 * @param ctx 当前图层的二维绘制上下文。
 * @param track 当前角色的轨道参数与高亮状态。
 * @param front 是否绘制靠近观察者的一半。
 * @param seconds 连续时钟的秒数。
 */
function drawArc(ctx, track, front, seconds) {
  const { a, b, tilt, color, dust, start, period, intensity } = track
  const phase = (start + (seconds * tau) / period) % tau
  const begin = front ? 0 : Math.PI
  ctx.save()
  ctx.rotate(tilt)
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = 0.8 + intensity * 0.4
  ctx.globalAlpha = 0.43 + intensity * 0.35
  ctx.beginPath()
  ctx.ellipse(0, 0, a, b, 0, begin, begin + Math.PI)
  ctx.stroke()
  ctx.globalAlpha = 0.34 + intensity * 0.39
  for (const { x, y, grain } of dust[Number(front)]) ctx.fillRect(x, y, grain, grain)

  // 同一颗星只在所属的半条轨道上绘制，避免穿过节点时光晕叠加。
  if (phase < Math.PI === front) {
    const x = a * Math.cos(phase),
      y = b * Math.sin(phase)
    const size = 5.2 + intensity * 2.7
    const halo = ctx.createRadialGradient(x, y, 0, x, y, size * 5)
    halo.addColorStop(0, color + 'aa')
    halo.addColorStop(0.33, color + '3b')
    halo.addColorStop(1, color + '00')
    ctx.globalAlpha = 1
    ctx.fillStyle = halo
    ctx.fillRect(x - size * 5, y - size * 5, size * 10, size * 10)
    ctx.beginPath()
    ctx.arc(x, y, size, 0, tau)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.4
    ctx.stroke()
  }
  ctx.restore()
}

/**
 * 复用天体档案的粒子月球和受光模型，不额外下载美术素材。
 * 为小组介绍页建立独立的小型轨道演示。
 * 尺寸、可见性与动效偏好都归此实例管理，离开页面时一并释放。
 * @param canvas 用于分工演示的画布节点。
 * @param roles 按页面顺序排列的分工条目。
 * @returns 高亮指定角色和销毁实例的接口。
 */
export function createTeamOrbit(canvas, roles) {
  const ctx = canvas.getContext('2d')
  const paths = roles.map(makeTrack)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0,
    seconds = 0,
    last = 0,
    active = -1
  let disposed = false,
    visible = false

  /**
   * 将分工轨道按深度合成到月球两侧。
   * 重绘时复用预先生成的粒子，避免悬停时随机改变图形。
   */
  function paint() {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.save()
    ctx.translate(canvas.width / 2, canvas.height / 2)
    // 保留光晕和最外层散粒的空间，窄屏按比例缩放整幅构图。
    const scale = Math.min(canvas.width / 676, canvas.height / 510)
    ctx.scale(scale, scale)
    for (const path of paths) drawArc(ctx, path, false, seconds)
    drawPlanet(ctx, 'moon', {
      cx: 0,
      cy: 0,
      radius: 112,
      rotation: 0.55,
      pitch: 0.18,
      count: 18000,
      orbital: true,
      sunDirection: { x: -0.87, y: -0.36, z: -0.34 },
      lunarExposure: 0.18,
    })
    for (const path of paths) drawArc(ctx, path, true, seconds)
    ctx.restore()
  }

  /**
   * 缓慢公转只需低帧率。离开视区、隐藏标签页或开启减少动态效果时停帧。
   * 推进轨道时间并平滑追随当前高亮项。
   * 使用相邻帧时间差，重新可见后不会跳过整段轨迹。
   * @param now 当前动画帧的毫秒时间戳。
   */
  function tick(now) {
    if (now - last >= 1000 / 30) {
      // 按实际经过的时间更新相位，丢帧时限制最大步长，避免星点跳跃。
      const delta = Math.min(72, now - last)
      last = now
      seconds += delta / 1000
      paths.forEach((path, i) => {
        path.intensity += (Number(i === active) - path.intensity) * (1 - Math.exp(-delta / 100))
      })
      paint()
    }
    frame = requestAnimationFrame(tick)
  }

  /**
   * 多个观察器同时回调时仅保留一条动画循环。月面纹理也可能在卸载后才就绪。
   * 根据视口、标签页和动效设置更新绘制计划。
   * 静态模式仍绘制选中状态，隐藏或销毁时不再续帧。
   */
  function sync() {
    cancelAnimationFrame(frame)
    if (disposed || !visible || document.hidden) return
    last = performance.now()
    if (reduced.matches)
      paths.forEach((path, i) => {
        path.intensity = Number(i === active)
      })
    paint()
    if (!reduced.matches) frame = requestAnimationFrame(tick)
  }

  // 显示尺寸交给 CSS，绘图分辨率最多取两倍，避免高密屏过度采样。
  const size = new ResizeObserver(() => {
    const density = Math.min(2, devicePixelRatio || 1)
    canvas.width = Math.round(canvas.clientWidth * density)
    canvas.height = Math.round(canvas.clientHeight * density)
    sync()
  })
  const view = observeCanvas(canvas, (inView) => {
    visible = inView
    sync()
  })
  size.observe(canvas)
  reduced.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  loadPlanetMaps('moon').then(sync)

  return {
    /**
     * 将鼠标或键盘的当前项映射到对应轨道。
     * 减少动态效果时立即重绘，不等待下一次动画循环。
     * @param index 对应分工的列表下标。
     */
    focus(index) {
      active = index
      if (reduced.matches) sync()
    },
    /**
     * 在离开小组页时撤销所有外部监听。
     * 标记已销毁，避免较迟返回的月面纹理重启绘制。
     */
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      size.disconnect()
      view.disconnect()
      reduced.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
    },
  }
}
