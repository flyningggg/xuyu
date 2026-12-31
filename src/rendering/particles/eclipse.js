/**
 * 首尾共用的日蚀和粒子环。
 * 粒子在模型坐标中固定编号，随时间、镜头与滚动进度改变投影位置。
 * 绘制器接受逻辑像素，设备像素倍率由外层统一应用。
 * @module rendering/particles/eclipse
 * @see [createCloudPainter.js](../scene/createCloudPainter.js) 调用入口 · paintEclipse
 * @see [createTransitionPainter.js](../scene/createTransitionPainter.js) 调用入口 · projection、guidePoint
 * @see [eclipse.test.js](../../../tests/eclipse.test.js) 回归用例 · guidePoint、occlusion、projection
 */
import { contactFor, paintPulse } from './contact.js'
import { samples } from '../../transitions/tuning.js'
import { clamp } from '../../utils/interpolation.js'
import { randomFor } from '../planets/planetSurface.js'
import { mix, ramp } from '../../transitions/scaleMotion.js'

const tau = Math.PI * 2
const sunAngle = -2.19
const limb = 0.858

/**
 * 用同一相位生成一个 8.8 秒循环。
 * 内环、外尘和边缘光采用不同延迟，跨视图时可以接续同一时刻。
 * @param seconds 连续时钟的秒数。
 * @returns 三个呼吸权重与当前相位。
 * @example 内圈在周期起点收拢
 *   respiration(0).inner
 *   // → 0
 * @example 半个周期后内圈达到峰值
 *   respiration(4.4).inner
 *   // → 1
 * @example 外圈以相位差跟随内圈
 *   respiration(4.4).outer
 *   // ≈ 0.889625
 * @example 经过完整周期回到原位
 *   respiration(8.8).inner
 *   // → 0
 */
export function respiration(seconds) {
  const phase = (seconds * tau) / 8.8
  /**
   * 沿慢速周期取得指定相差的振幅。
   * 在余弦相位中加入小幅扰动，缓和转折处的节奏。
   * @param offset 相对内环的相位延迟。
   * @returns 当前图层的归一化振幅。
   */
  const draw = (offset) => 0.5 - 0.5 * Math.cos(phase - offset + 0.12 * Math.sin(phase - offset))
  return {
    /** 遮挡轮廓的起伏，以内圈节奏为准。 */
    inner: draw(0),
    /** 外侧尘带稍后跟随主轮廓。 */
    outer: draw(0.76),
    /** 散射光强度的独立相位采样。 */
    glow: draw(1.19),
    /** 跨画面传递的周期角，单位弧度。 */
    phase,
  }
}

// 暗面固定的颗粒层只生成一次。
// 日冕、运动粒子和前景尘埃仍按各自的空间坐标逐帧绘制。
let shadow
/**
 * 缓存中心暗面的固定细颗粒纹理。
 * 只在首次使用时计算整片像素，动态光晕与前景尘埃单独绘制。
 * @returns 可复用的离屏画布。
 */
function shadowPlate() {
  if (shadow) return shadow
  const n = 832,
    half = n / 2
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d')
  const pixels = ctx.createImageData(n, n),
    buf = pixels.data
  const random = randomFor(18722)
  const lightX = Math.cos(sunAngle),
    lightY = Math.sin(sunAngle)
  for (let j = 0, k = 0; j < n; j++) {
    const y = (j + 0.5 - half) / half
    for (let i = 0; i < n; i++, k += 4) {
      const x = (i + 0.5 - half) / half
      const r = Math.sqrt(x * x + y * y)
      if (r >= 1) continue
      const side = (x * lightX + y * lightY) / Math.max(0.001, r)
      const light = clamp((side + 0.1) / 1.1)
      const edge = 1 - r
      const height = (x * lightX + y * lightY) * 0.5 + 0.5
      const spark = random(),
        grain = random() + random() - 1
      const scatter = light * light * Math.exp(-edge * 9)
      const point = spark > 0.982 ? (spark - 0.982) * 2200 : 0
      const surface = 7 + 9 * height + 13 * height ** 4 + scatter * 74 + 10 * r ** 6
      const grit = (8 + surface * 0.64) * grain + point * (0.4 + height)
      const silver = Math.exp(-edge * 80) * (32 + 35 * light)
      const rim = light ** 3 * Math.exp(-edge * 217) * 225
      const value = surface + grit + silver
      buf[k] = value + rim + scatter * 23
      buf[k + 1] = value + 3 + rim * 0.83 + scatter * 6
      buf[k + 2] = value + 9 + rim * 0.57 - scatter * 13
      buf[k + 3] = 255 * clamp(edge * half)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  shadow = canvas
  return canvas
}

/**
 * 绘制一层多色径向辉光。
 * 颜色节点由调用处提供，既可用于日冕也可用于局部亮点。
 * @param ctx 当前图层的二维绘制上下文。
 * @param x 横向坐标。
 * @param y 纵向坐标。
 * @param r 局部半径。
 * @param colors 按半径从内到外排列的渐变颜色。
 */
function bloom(ctx, x, y, r, colors) {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r)
  for (const [offset, color] of colors) halo.addColorStop(offset, color)
  ctx.fillStyle = halo
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

/**
 * 将暗面与边缘照明合成在当前坐标原点。
 * 整体转向和呼吸量由外层提供，让遮挡与亮缘保持一致。
 * @param ctx 当前图层的二维绘制上下文。
 * @param r 局部半径。
 * @param turn 日蚀边缘光的偏转角。
 * @param breath 当前时刻的呼吸强度和相位。
 * @param alpha 当前图层的不透明度。
 */
function eclipse(ctx, r, turn, breath, alpha) {
  if (alpha <= 0) return
  ctx.save()
  ctx.rotate(turn)
  const lx = Math.cos(sunAngle) * r,
    ly = Math.sin(sunAngle) * r
  ctx.globalAlpha = alpha
  const halo = ctx.createRadialGradient(0, 0, r * 0.97, 0, 0, r * (1.18 + 0.085 * breath.outer))
  halo.addColorStop(0, '#30313c32')
  halo.addColorStop(0.45, '#6154510b')
  halo.addColorStop(1, '#71666400')
  ctx.fillStyle = halo
  ctx.fillRect(-r * 1.3, -r * 1.3, r * 2.6, r * 2.6)
  bloom(ctx, lx, ly, r * (0.53 + 0.15 * breath.glow), [
    [0, '#ffc579'],
    [0.27, '#ffcc8499'],
    [0.55, '#ffdba44a'],
    [1, '#ffebca00'],
  ])
  ctx.drawImage(shadowPlate(), -r, -r, r * 2, r * 2)
  ctx.lineWidth = Math.max(0.56, r * 0.006)
  ctx.strokeStyle = '#fff8e2'
  ctx.beginPath()
  ctx.arc(0, 0, r, sunAngle - 0.47, sunAngle + 0.58)
  ctx.stroke()
  ctx.globalAlpha = alpha * (0.84 + 0.16 * breath.glow)
  bloom(ctx, lx, ly, r * (0.225 + 0.124 * breath.glow), [
    [0, '#ffffff'],
    [0.092, '#fffdf1'],
    [0.19, '#ffe1a2c2'],
    [0.37, '#ffbf6881'],
    [0.7, '#ffb45b28'],
    [1, '#ffae5500'],
  ])
  ctx.translate(lx, ly)
  ctx.rotate(sunAngle)
  ctx.scale(0.16, 1)
  bloom(ctx, 0, 0, r * 0.238, [
    [0, '#fff'],
    [0.28, '#fffdf1f4'],
    [0.62, '#fff4bf70'],
    [1, '#ffefcb00'],
  ])
  ctx.restore()
}

// 每颗尘埃保存自己的轨道半径与倾角。
// 松散的粒子云重新聚成环时仍能沿用同一采样顺序。
const random = randomFor(470193)
/**
 * 生成集中在中心附近的随机偏移。
 * 让粒子带具有密集核心和稀疏外缘。
 * @returns 一次有正负方向的扰动。
 */
const normal = () => random() + random() + random() - 1.5
const grains = Array.from({ length: samples.eclipse }, (_, i) => {
  const shell = i % 5 === 0
  const lane = i % 11
  const wide = lane > 6
  const axis = 1.18 + normal() * (wide ? 0.3 : 0.078) + (lane === 0 ? 0.166 : lane === 1 ? -0.15 : 0)
  const angle = random() * tau
  const h = normal()
  const loose = random()
  return {
    shell,
    angle,
    lane,
    axis,
    speed: (shell ? 0.46 : 1) / Math.max(0.72, axis) ** 1.5,
    spread: h * (wide ? 0.128 : 0.031),
    lift: random() ** 3,
    height: random() * 2 - 1,
    light: loose,
    grain: 0.54 + random() ** 2 * 1.18,
    drift: normal(),
    swatch: random(),
  }
})

const colors = [
  '#51556939',
  '#3638477c',
  '#232938c4',
  '#151c2d',
  '#b5875496',
  '#b07f43ec',
  '#f9e3c835',
  '#fff2db80',
  '#fffae5ce',
  '#fffef2',
  '#ffc68094',
  '#ffe2a5ef',
]

/**
 * 计算尘埃环倾斜后的投影参数。
 * 终章和开场共享投影规则，时间只改变呼吸状态与角度。
 * @param radius 投影半径，单位像素。
 * @param pitch 相机俯仰角，单位弧度。
 * @param seconds 连续时钟的秒数。
 * @param ending 从开场构图到收尾构图的混合量。
 * @returns 供引导线和粒子共同使用的投影。
 * @example 开篇初始视角下的椭圆压缩量
 *   projection(200, 0, 0).flatten
 *   // → 0.285
 * @example 吸气时轨道略微展开
 *   projection(200, 0, 4.4).flatten
 *   // ≈ 0.328
 * @example 尾页改变倾角以配合题句
 *   projection(200, 0, 0, 1).flatten
 *   // → 0.42
 */
export function projection(radius, pitch, seconds, ending = 0) {
  const breath = respiration(seconds)
  const tilt = -0.36 + pitch * 0.205 - 0.074 * ending + 0.025 * Math.sin(breath.phase - 0.52)
  const flatten = 0.285 + pitch * 0.31 + 0.135 * ending + 0.043 * breath.inner
  return {
    /** 保存当帧不同部位的呼吸量。 */
    breath,
    /** 投影长轴绕视点转过的角度。 */
    tilt,
    /** 短轴相对于长轴的比例。 */
    flatten,
    /** 投影到横轴时复用的余弦项。 */
    cos: Math.cos(tilt),
    /** 投影到纵轴时复用的正弦项。 */
    sin: Math.sin(tilt),
    /** 叠加呼吸振幅后的画面半径。 */
    size: radius * (1 + 0.064 * (breath.inner - 0.5)),
    /** 控制环带外侧粒子离散程度。 */
    flare: 0.72 + breath.outer * 0.8,
  }
}

/**
 * 沿投影椭圆取一个位置。
 * 先计算扁平轨道，再旋转到相机方向。
 * @param pose 尘埃环的轴长与倾斜投影。
 * @param phase 沿轨道的相位。
 * @returns 相对球心的平面坐标。
 */
export function guidePoint(pose, phase) {
  const reach = pose.size * (1.359 + 0.019 * pose.breath.outer)
  const x = reach * Math.cos(phase),
    y = reach * Math.sin(phase) * pose.flatten
  return { x: x * pose.cos - y * pose.sin, y: y * pose.cos + x * pose.sin }
}

/**
 * 绘制主球附近的轨道引导线。
 * 引导线沿用粒子的几何参数，随视角同步转动。
 * @param ctx 当前图层的二维绘制上下文。
 * @param pose 尘埃环的轴长与倾斜投影。
 * @param opacity 整体透明度，取值范围为零到一。
 * @param rotation 当前视角的绕轴转角。
 * @param ending 从开场构图到收尾构图的混合量。
 */
function guide(ctx, pose, opacity, rotation, ending) {
  if (opacity <= 0) return
  const { size: r, flatten } = pose
  ctx.save()
  ctx.rotate(pose.tilt)
  const reach = r * (1.359 + 0.019 * pose.breath.outer)
  ctx.lineWidth = 0.75
  ctx.globalAlpha = opacity
  ctx.strokeStyle = 'rgba(70,77,90,.32)'
  ctx.beginPath()
  ctx.ellipse(0, 0, reach, reach * flatten, 0, 0, tau)
  ctx.stroke()
  ctx.restore()
  const phase = 0.31 + (rotation - 0.55)
  const { x, y } = guidePoint(pose, phase)
  ctx.save()
  ctx.globalAlpha = opacity * (1 - ending)
  ctx.fillStyle = '#222a39'
  ctx.beginPath()
  ctx.arc(x, y, Math.min(3.1, r * 0.014), 0, tau)
  ctx.fill()
  ctx.restore()
}

/**
 * 展开时光源紧贴遮挡物边缘移动。
 * 轨道完全显现之前，光源需要抵达太阳中心。
 * 计算暗面轮廓、光源位置和太阳露出程度。
 * 太阳沿缩小的遮挡边缘移动，交接到轨道时正好落在中心。
 * @param radius 投影半径，单位像素。
 * @param rotation 当前视角的绕轴转角。
 * @param pitch 相机俯仰角，单位弧度。
 * @param breath 当前时刻的呼吸强度和相位。
 * @param progress 此阶段从零到一的进度。
 * @param ending 从开场构图到收尾构图的混合量。
 * @returns 球面尺度、光源偏移与揭开进度。
 * @example 初始暗面遮住大部分光源
 *   occlusion(100, 0.55, 0, {"phase": 0}, 0, 0).face
 *   // → 85.8
 * @example 向太阳系展开时逐步缩小暗面
 *   occlusion(100, 0.55, 0, {"phase": 0}, 0.3, 0).face
 *   // ≈ 46.881184
 * @example 完成交接后清空遮挡
 *   occlusion(100, 0.55, 0, {"phase": 0}, 1, 0).face
 *   // → 0
 */
export function occlusion(radius, rotation, pitch, breath, progress, ending) {
  const uncover = ramp(progress, 0.035, 0.6)
  const face = radius * limb * (1 - 0.54 * ending) * (1 - uncover)
  const turn = 0.2 * Math.sin(rotation - 0.55) + pitch * 0.24 + 0.043 * Math.sin(breath.phase - 0.8)
  const distance = face * (1 + 0.17 * Math.sin(Math.PI * uncover))
  return {
    /** 遮挡星体在局部坐标中的半径。 */
    face,
    /** 随视角变化的光照方位。 */
    turn,
    /** 被遮光源相对中心的水平偏移。 */
    lightX: Math.cos(turn + sunAngle) * distance,
    /** 被遮光源相对中心的垂直偏移。 */
    lightY: Math.sin(turn + sunAngle) * distance,
    /** 从局部日蚀向太阳系切换的揭示量。 */
    uncover,
  }
}

// 远侧尘埃先画，近侧尘埃在暗面之后画。
// 页面滚动时同一批粒子逐渐接到太阳系的运动轨迹上。
const bins = colors.map(() => [])
/**
 * 把首页、展开过程与回望共用的日蚀画面画到目标上下文。
 * 前后两遍分别绘制尘埃，远侧受暗面遮挡，近侧保留亮点。
 * 使用固定采样顺序，使逆向滚动仍能追踪到原来的颗粒。
 * @param ctx 当前图层的二维绘制上下文。
 * @param {object} options 当前日蚀构图和动画参数。
 * @param options.cx 粒子球中心的横向坐标。
 * @param options.cy 粒子球中心的纵向坐标。
 * @param options.radius 包含轨道粒子的构图半径。
 * @param options.rotation 镜头的水平转角。
 * @param options.pitch 画面俯仰角。
 * @param options.seconds 共享天幕时钟的秒数。
 * @param options.opacity 所有图层的整体可见度。
 * @param options.formation 从暗面展开到太阳系的投影信息。
 * @param options.mouse 当前指针反馈位置。
 * @param options.ending 终章构图的参与程度。
 * @param options.earth 终章绘制地球时使用的回调。
 * @param options.spread 粒子带的铺开幅度。
 * @param options.available 可供环带使用的画面范围。
 */
export function paintEclipse(
  ctx,
  {
    cx,
    cy,
    radius,
    rotation = 0.55,
    pitch = 0,
    seconds = 0,
    opacity = 1,
    formation = null,
    mouse = null,
    ending = 0,
    earth = null,
    spread = 1,
    density = 1,
    available = Infinity,
  },
) {
  if (radius <= 0 || opacity <= 0) return
  const progress = formation?.progress || 0
  const pose = projection(Math.min(radius, available / 1.415), pitch, seconds, ending)
  const { cos, sin, flatten, size, flare, breath } = pose
  const { face, turn, lightX, lightY, uncover } = occlusion(radius, rotation, pitch, breath, progress, ending)
  const alpha = ctx.globalAlpha * opacity
  const pixel = Math.min(1.48, Math.max(0.46, radius / 205))
  const yaw = rotation - 0.55
  const viewCos = Math.cos(pitch),
    viewSin = Math.sin(pitch)
  const approach = ramp(progress, 0, 0.94)
  // 低档位轻微加粗保留下来的点，保持环带的平均亮度。
  const limit = radius < 62 && progress === 0 ? samples.miniature : Math.round(grains.length * density)
  const margin = Math.min(1.47 * radius, available)
  ctx.save()
  ctx.translate(cx, cy)
  // 回望画布位于顶层，指针从下方的插图区域传入。首页继续使用原有相机输入。
  const spot = formation ? null : contactFor(ctx, radius * 1.25)
  if (ending && spot?.pull && spot.amount) mouse = { x: cx + spot.x, y: cy + spot.y, amount: spot.amount }
  const originX = mouse ? mouse.x - cx : 0,
    originY = mouse ? mouse.y - cy : 0
  const distanceLimit = Math.min(104, radius * 0.46)
  const shade = 1 - ramp(ending, 0.13, 0.87)
  const pass = alpha * (1 - ramp(progress, 0, 0.42)) * spread
  guide(ctx, pose, pass * ramp(radius, 16, 57), rotation, ending)
  for (const front of [false, true]) {
    if (front) {
      if (formation?.sunrise && uncover > 0) {
        ctx.globalAlpha = alpha
        formation.sunrise(lightX, lightY, uncover)
      }
      if (face > 0.5) eclipse(ctx, face, turn, breath, alpha * shade * (1 - ramp(uncover, 0.94, 1)))
      if (earth && ending > 0) {
        ctx.globalAlpha = alpha
        earth(ramp(ending, 0, 0.81))
      }
    }
    for (let i = 0; i < limit; i++) {
      const grain = grains[i]
      const { shell, axis, angle, speed, swatch } = grain
      const arc = angle + yaw + seconds * (shell ? 0.022 : 0.05) * speed
      const u = Math.cos(arc),
        v = Math.sin(arc)
      let x, y, z, level
      if (shell) {
        const h = grain.height,
          circle = Math.sqrt(1 - h * h)
        const lat = h * viewCos - circle * v * viewSin
        z = circle * v * viewCos + h * viewSin
        if (z >= 0 !== front) continue
        const shellRadius = face * (1 + grain.lift * 0.3 * flare + 0.009 * breath.inner)
        x = shellRadius * circle * u
        y = lat * shellRadius
        level = grain.light * 0.67
      } else {
        z = v
        if (v >= 0 !== front) continue
        const ripple = Math.sin(arc * 3 + grain.lane * 0.35 + breath.phase) * 0.016
        const radial = size * (axis + grain.drift * 0.054 * breath.outer + ripple) * (0.71 + 0.29 * spread)
        const along = u * radial
        const across = v * radial * flatten + grain.spread * size * flare
        x = along * cos - across * sin
        y = across * cos + along * sin
        level = grain.light * (0.86 + 0.11 * v + 0.14 * u)
      }
      if (mouse) {
        const dx = x - originX,
          dy = y - originY,
          dist = dx * dx + dy * dy
        if (dist < distanceLimit * distanceLimit && dist > 0.01) {
          const force = (distanceLimit * 0.22 * (1 - dist / (distanceLimit * distanceLimit)) ** 2) / Math.sqrt(dist)
          const response = mouse.amount ?? 1
          x += dx * force * response
          y += dy * force * response
          level += 0.35 * response
        }
      }
      const feather = 1 - ramp(Math.abs(x), margin * 0.884, margin)
      let dot = ((grain.grain * pixel) / Math.sqrt(density)) * (shell ? 0.88 : 0.95 + 0.1 * z) * feather
      const onDark = front && x * x + y * y < face * face && swatch < shade
      let bucket =
        (onDark ? 6 : 0) + (swatch > 0.83 ? (level > 0.6 ? 5 : 4) : level > 0.84 ? 3 : level > 0.57 ? 2 : level > 0.3 ? 1 : 0)
      if (formation) {
        const { planets, cosTilt, sinTilt } = formation
        const lane = 1 + (i % 8)
        const unfold = ramp(progress, lane * 0.012, 0.88)
        const swirl = approach * 1.38 + arc
        const ox = Math.cos(swirl),
          oy = Math.sin(swirl) * formation.flatten
        const target = planets[lane]
        const reach = target.ring + grain.drift * mix(20, 1.4, unfold)
        const swell = grain.drift * radius * 0.36 * Math.sin(Math.PI * unfold)
        x = mix(x, formation.cx - cx + (ox * cosTilt - oy * sinTilt) * reach, unfold) + u * swell
        y = mix(y, formation.cy - cy + (oy * cosTilt + ox * sinTilt) * reach, unfold) + v * swell
        if (progress > 0.4 && lane === 1 && swatch > 0.72) bucket = 4
        dot = mix(dot, 0.62 + grain.grain * 0.47, unfold)
      }
      if (dot > 0.08) bins[bucket].push(x - dot / 2, y - dot / 2, dot)
    }
    ctx.globalAlpha = alpha * spread
    for (let i = 0; i < colors.length; i++) {
      ctx.fillStyle = colors[i]
      const bucket = bins[i]
      for (let k = 0; k < bucket.length; k += 3) ctx.fillRect(bucket[k], bucket[k + 1], bucket[k + 2], bucket[k + 2])
      bucket.length = 0
    }
  }
  // 开篇保留原有的斥力，轻触确认使用与内页相同的衰减曲线。
  paintPulse(ctx, spot, radius, '128,150,192')
  ctx.restore()
}
