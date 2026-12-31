/**
 * 近邻恒星、星盘和星系群的远景。
 * 相同的基础样本可以被档案和尺度页复用，区别由视角与抽样间距决定。
 * 返回的投影坐标供尺度标记使用，避免单独反推恒星位置。
 * @module rendering/universe/scaleVista
 * @see [createCloudPainter.js](../scene/createCloudPainter.js) 调用入口 · paintDisk
 * @see [createScalePainter.js](../scene/createScalePainter.js) 调用入口 · drawScaleVista
 * @see [guide.test.js](../../../tests/guide.test.js) 回归用例 · drawScaleVista
 * @see [materials.test.js](../../../tests/materials.test.js) 回归用例 · paintDisk
 */
import { contactFor, influence, paintPulse } from '../particles/contact.js'
import { mix, ramp } from '../../transitions/scaleMotion.js'

const tau = Math.PI * 2
const ease = ramp

/**
 * 创建远景星点的局部随机序列。
 * 固定种子可在不同入口复现同一组旋臂和近邻星。
 * @param seed 生成固定样本的初始种子。
 * @returns 下次采样使用的随机数函数。
 */
function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const random = seeded(871709)
const neighborhood = Array.from({ length: 330 }, (_, index) => {
  const direction = random() * tau
  const distance = 0.035 + 0.94 * Math.sqrt(random())
  return {
    x: Math.cos(direction) * distance,
    y: Math.sin(direction) * distance,
    intensity: random(),
    bright: index < 11,
    warm: index % 4 === 0,
  }
})

const diskColors = ['#3d508c', '#6a75a4', '#8d9ac9', '#b0a8bd', '#b18c61', '#b88d70', '#d2b79f']
const particleColors = diskColors.map(
  (hex) =>
    'rgb(' +
    hex
      .slice(1)
      .match(/../g)
      .map((s) => parseInt(s, 16))
      .join(' ') +
    ')',
)
/**
 * 在核球、旋臂和稀疏背景上分配星点。
 * 按颜色预先分桶，投影时可以成组绘制，避免频繁切换样式。
 * @param arms 星盘的旋臂数。
 * @param random 提供星点分布的随机数函数。
 * @returns 每个色阶对应的星盘样本集合。
 */
function disk(arms, random) {
  const buckets = diskColors.map(() => [])
  for (let index = 0; index < 26500; index++) {
    const core = index % 6 === 0
    const sparse = !core && index % 6 === 1
    const radius = core ? 0.26 * random() ** 1.65 : 0.1 + 0.9 * random() ** 0.59
    const arm = (Math.floor(random() * arms) * tau) / arms
    const tilt = (random() + random() + random() - 1.5) * (0.29 + radius * 0.45)
    const theta = core || sparse ? random() * tau : arm + (4.35 * Math.log(1 + radius * 4)) / Math.log(5) + tilt
    const height = (random() - 0.5) * (core ? 0.22 * (1 - radius) : 0.069 * (1 - radius * 0.75))
    const swatch = core ? 4 + Math.floor(random() * 3) : Math.floor(random() * 4)
    buckets[swatch].push({
      u: radius * Math.cos(theta),
      v: radius * Math.sin(theta),
      z: height,
      fade: (sparse ? 0.29 : 0.51 + random() * 0.46) * (1 - 0.82 * ease((radius - 0.69) / 0.31)),
      grain: 0.55 + random() ** 1.58 * 1.1,
      extra: index >= 9500,
    })
  }
  return buckets
}
const galaxy = disk(4, random),
  andromeda = disk(2, seeded(50119))

/**
 * 为亮星绘制向外衰减的辉光。
 * 按恒星色调选择冷暖渐变，外缘渐隐到透明。
 * @param ctx 当前图层的二维绘制上下文。
 * @param x 横向坐标。
 * @param y 纵向坐标。
 * @param radius 投影半径，单位像素。
 * @param warm 是否采用暖色光晕。
 */
function starGlow(ctx, x, y, radius, warm) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
  gradient.addColorStop(0, warm ? 'rgba(251,184,91,.42)' : 'rgba(142,160,232,.32)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

/**
 * 从太阳附近逐渐展开周围恒星。
 * 当银河系变得可见时向太阳标记收拢，避免近邻星覆盖星盘。
 * @param ctx 当前图层的二维绘制上下文。
 * @param width 当前画面的有效宽度。
 * @param height 当前画面的有效高度。
 * @param progress 此阶段从零到一的进度。
 * @param milkyWay 从近邻星空到银河系的过渡进度。
 * @param rotation 自转或视角绕轴旋转的弧度。
 * @param opacity 整体透明度，取值范围为零到一。
 * @param expansion 从导航落点向外散开的状态。
 * @param sunX 太阳在当前画幅的横坐标。
 * @param sunY 太阳在当前画幅的纵坐标。
 */
function paintNeighborhood(ctx, width, height, progress, milkyWay, rotation, opacity, expansion, sunX, sunY) {
  const reveal = ramp(progress, 0.08, 0.45)
  if (reveal === 0) return
  const outward = mix(2.6, 1, ramp(progress, 0.05, 0.55)) * mix(1, 0.08, milkyWay)
  const halo = Math.min(width, height)
  const backdropOpacity = opacity * reveal * (1 - ramp(milkyWay, 0.06, 0.97))
  if (!backdropOpacity) return
  const sin = Math.sin(rotation * 0.22),
    cos = Math.cos(rotation * 0.22)
  for (const star of neighborhood) {
    let x = sunX + (star.x * cos - star.y * sin) * width * 0.67 * outward
    let y = sunY + (star.x * sin + star.y * cos) * height * 0.65 * outward
    if (expansion) {
      const spread = expansion.progress ** (1.02 + star.intensity * 0.23)
      x = mix(expansion.x, x, spread)
      y = mix(expansion.y, y, spread)
    }
    if (x < 0 || x > width || y < 0 || y > height) continue
    const dot = (star.bright ? 2.85 : Math.max(0.8, star.intensity * 1.85)) * (expansion ? mix(0.65, 1, expansion.progress) : 1)
    ctx.globalAlpha = backdropOpacity * (star.bright ? 0.82 : 0.34 + 0.6 * star.intensity)
    if (star.bright) starGlow(ctx, x, y, Math.max(5, halo * 0.021), star.warm)
    ctx.fillStyle = star.warm ? '#a4714d' : '#546892'
    ctx.fillRect(x - dot * 0.5, y - dot * 0.5, dot, dot)
  }
}

/**
 * 将星盘样本按倾角和旋转投影到画布。
 * 远景按稳定次序减少采样，较小的伴星系仍保留各自的中心。
 * @param ctx 当前图层的二维绘制上下文。
 * @param cx 画布中主体中心的横坐标。
 * @param cy 画布中主体中心的纵坐标。
 * @param radius 投影半径，单位像素。
 * @param flatten 短半轴与长半轴的比值。
 * @param angle 投影旋转角，单位弧度。
 * @param opacity 整体透明度，取值范围为零到一。
 * @param expansion 从导航落点向外散开的状态。
 * @param roll 天体在画面内的轴向倾角。
 * @param stride 远景粒子抽样步长。
 * @param companion 是否使用伴星系的绘制参数。
 */
export function paintDisk(ctx, cx, cy, radius, flatten, angle, opacity, expansion, roll = -0.24, stride = 1, companion = false) {
  if (opacity <= 0 || radius <= 0) return
  const buckets = companion ? andromeda : galaxy
  // 星盘由同一组旋臂样本构成，只移动当前投影，不修改缓存的轨道参数。
  const spot = expansion ? null : contactFor(ctx, radius, { cx, cy, roll, flatten })
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const cosRoll = Math.cos(roll),
    sinRoll = Math.sin(roll)
  const heightFactor = Math.sqrt(Math.max(0, 1 - flatten * flatten))
  const before = ctx.globalAlpha
  if (ctx.createRadialGradient) {
    const haze = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.61)
    haze.addColorStop(0, 'rgba(216,177,127,.30)')
    haze.addColorStop(0.38, 'rgba(211,186,173,.15)')
    haze.addColorStop(1, 'rgba(193,194,228,0)')
    ctx.globalAlpha = opacity * (expansion ? ease((expansion.progress - 0.18) / 0.82) : 1)
    ctx.fillStyle = haze
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
  }
  const pixel = Math.max(0.66, Math.min(2.45, radius * 0.0052))
  const detail = ramp(radius, 295, 660)
  for (let band = 0; band < buckets.length; band++) {
    ctx.fillStyle = particleColors[band]
    for (let i = 0; i < buckets[band].length; i += stride) {
      const point = buckets[band][i]
      if (point.extra && !detail) break
      const x = point.u * c + point.v * s
      const y = (point.v * c - point.u * s) * flatten + point.z * heightFactor
      let screenX = cx + (x * cosRoll - y * sinRoll) * radius
      let screenY = cy + (x * sinRoll + y * cosRoll) * radius
      if (expansion) {
        const spread = expansion.progress ** (1.13 + point.grain * 0.19)
        screenX = mix(expansion.x, screenX, spread)
        screenY = mix(expansion.y, screenY, spread)
      }
      const depth = (point.v * c - point.u * s) * heightFactor - point.z * flatten
      const weight = spot ? influence(spot, screenX, screenY) : 0
      if (weight) {
        // 保留朝向银河系和仙女座各自盘面的切向位移。
        const dx = spot.x - screenX,
          dy = spot.y - screenY
        const bend = (companion ? -0.24 : 0.33) * flatten
        const pull = spot.pull * weight
        screenX += pull * (dx - dy * bend)
        screenY += pull * (dy + dx * bend)
      }
      const dot = pixel * point.grain * (1 + depth * 0.2) * (point.extra ? 0.78 : 1) * (1 + weight * 0.28)
      ctx.globalAlpha = Math.min(1, opacity * point.fade * (0.88 + depth * 0.11) * (point.extra ? detail : 1) * (1 + weight * 0.66))
      ctx.fillRect(screenX - dot * 0.5, screenY - dot * 0.5, dot, dot)
    }
  }
  if (spot) {
    ctx.globalAlpha = opacity
    paintPulse(ctx, spot, radius, companion ? '173,125,82' : '80,116,191', cx, cy)
  }
  ctx.globalAlpha = before
}

// 本星系群的其他成员从视场外进入。距离和盘面大小随银河系的缩小一起变化。
const neighbors = [
  [0.724, 0.355, 0.193, 0.31, -0.52, 2],
  [0.55, 0.758, 0.057, 0.64, 0.36, 7],
  [0.181, 0.314, 0.031, 0.57, -0.18, 12],
  [0.805, 0.64, 0.036, 0.47, -0.34, 12],
  [0.371, 0.805, 0.02, 0.39, 0.47, 16],
]

/**
 * 组合邻近恒星、银河系、本星系群与档案入口的背景。
 * 同一帧返回太阳和星盘中心的实际位置，供标注层跟随。
 * @param ctx 当前图层的二维绘制上下文。
 * @param width 当前画面的有效宽度。
 * @param height 当前画面的有效高度。
 * @param progress 此阶段从零到一的进度。
 * @param {object} options 远景相机和图层权重。
 * @param options.rotation 镜头的水平转角。
 * @param options.pitch 画面俯仰角。
 * @param options.group 本星系群图层的展开程度。
 * @param options.web 从星系群转入宇宙网的进度。
 * @param options.archive 星空让位给档案的进度。
 * @param options.skyOnly 是否只保留星空背景。
 * @param options.opacity 所有图层的整体可见度。
 * @param options.expansion 章节跳转时星点的出发位置和进度。
 * @returns 星盘和太阳的坐标与收缩程度，画面隐藏时为空。
 */
export function drawScaleVista(
  ctx,
  width,
  height,
  progress,
  { rotation = 0, pitch = 0, group = 0, web = 0, archive = 0, skyOnly = false, opacity = 1, expansion = null } = {},
) {
  if (opacity <= 0 || progress <= 0.08 || (expansion && expansion.progress <= 0.09)) return
  const milkyWay = ramp(progress, 0.51, 1)
  const disperse = ramp(archive, 0.06, 0.83)
  const focusX = width * 0.49,
    focusY = height * 0.53
  const scatter = expansion ? ramp(expansion.progress, 0.09, 0.65) : 1
  const alpha = opacity * scatter
  const span = Math.min(width, height * 1.495)
  const flatten = Math.min(0.85, Math.max(0.12, mix(0.24, 0.57, milkyWay) + pitch * 0.25 * milkyWay))
  const radius = span * 0.475 * mix(2.95, 1, milkyWay) * Math.pow(0.322, group) * (1 + disperse * 0.17)
  // 太阳是相邻两幅视野的同一个锚点。拉远时星盘从太阳所在的旋臂向视野中展开。
  const azimuth = 0.53 - rotation * 0.34
  const u = Math.cos(azimuth) * 0.51,
    v = Math.sin(azimuth) * 0.51 * flatten
  const dx = u * Math.cos(-0.24) - v * Math.sin(-0.24),
    dy = u * Math.sin(-0.24) + v * Math.cos(-0.24)
  const centerX = mix(focusX - dx * radius, width * mix(0.445, 0.295, group), milkyWay)
  const centerY = mix(focusY - dy * radius, height * mix(0.542, 0.594, group), milkyWay)
  const sunX = centerX + dx * radius,
    sunY = centerY + dy * radius
  ctx.save()
  if (skyOnly || disperse > 0) {
    paintNeighborhood(
      ctx,
      width,
      height,
      0.51,
      0,
      rotation,
      alpha * (skyOnly ? 1 : disperse) * (1 - ramp(archive, 0.68, 1) * 0.48),
      expansion,
      focusX,
      focusY,
    )
  }
  if (skyOnly) {
    ctx.restore()
    return
  }
  paintNeighborhood(ctx, width, height, progress, milkyWay, rotation, alpha * (1 - disperse), expansion, sunX, sunY)
  const shrink = Math.pow(0.015, web)
  ctx.translate(width * 0.5, height * 0.5)
  ctx.scale(shrink, shrink)
  ctx.translate(-width * 0.5, -height * 0.5)
  const visibility = alpha * (1 - disperse) * (1 - ramp(web, 0.27, 0.86))
  paintDisk(ctx, centerX, centerY, radius, flatten, 0.47 + rotation * 0.34, visibility * milkyWay, expansion)
  if (group > 0 && visibility > 0) {
    const distance = Math.pow(0.322, group - 1)
    const reveal = ramp(group, 0, 0.77)
    for (const [x, y, ratio, flat, roll, stride] of neighbors) {
      const px = centerX + (x - 0.295) * width * distance,
        py = centerY + (y - 0.594) * height * distance
      const size = ratio * span * distance
      if (!expansion && (px - size > width || py - size > height || px + size < 0 || py + size < 0)) continue
      paintDisk(
        ctx,
        px,
        py,
        size,
        flat + pitch * 0.21,
        1.1 + rotation * 0.37,
        visibility * reveal,
        expansion,
        roll,
        stride,
        stride === 2,
      )
    }
    const labels =
      visibility * ramp(group, 0.58, 0.99) * (1 - ramp(web, 0, 0.16)) * (expansion ? ramp(expansion.progress, 0.7, 1) : 1)
    if (labels > 0) {
      ctx.globalAlpha = labels
      ctx.fillStyle = '#54678a'
      ctx.textAlign = 'center'
      ctx.font = '12px sans-serif'
      ctx.fillText(
        '仙女座星系',
        centerX + (0.724 - 0.295) * width * distance,
        centerY + (0.355 - 0.594) * height * distance + 0.193 * span * distance * 0.58 + 17,
      )
      ctx.textAlign = 'start'
    }
  }
  ctx.restore()
  return {
    /** 供标注和放大过渡共同使用的太阳横坐标。 */
    sunX,
    /** 屏幕纵轴中的太阳中心。 */
    sunY,
    /** 银河盘投影的水平中心。 */
    centerX,
    /** 银河盘投影的垂直中心。 */
    centerY,
    /** 从银河系退向本星系群的收缩比例。 */
    shrink,
  }
}
