/**
 * 行星绘制的统一入口。
 * 同一天体在总览、近景、详情与比较中读取同一份表面样本。
 * 只有目标画布和投影尺寸不同，基础颜色与太阳方向仍来自模型和场景。
 * @module rendering/planets/planetMaterial
 * @see [useFrameLoop.js](../../composables/useFrameLoop.js) 调用入口 · hasPlanetMaterial、loadPlanetMaps
 * @see [MoonLab.vue](../../components/astronomy/MoonLab.vue) 调用入口 · drawPlanet、loadPlanetMaps
 * @see [SaturnView.vue](../../components/astronomy/SaturnView.vue) 调用入口 · loadPlanetMaps
 * @see [materials.test.js](../../../tests/materials.test.js) 回归用例 · drawPlanet
 * @see [portraits.test.js](../../../tests/portraits.test.js) 回归用例 · hasPlanetMaterial
 */
import { clamp, mix } from '../../utils/interpolation.js'
import { planetModel, colorFor, randomFor } from './planetSurface.js'
import { paintPortrait, localLighting, surfaceLight, ringPlane, ringShadow, planetShadow } from './archivePortrait.js'
export * from './planetSurface.js'

/**
 * 把随轨道移动的太阳方向换算到观察者坐标。
 * 先消去轴倾角，应用用户偏航与俯仰，再旋回屏幕方向。
 * @param light 转到局部坐标的光源方向。
 * @param basePitch 进入近景前的俯仰基准。
 * @param sinPitch 附加俯仰角的正弦。
 * @param cosPitch 附加俯仰角的余弦。
 * @param yaw 相机绕竖轴旋转的角度。
 * @param rollSin 轴倾角的正弦。
 * @param rollCos 轴倾角的余弦。
 * @returns 相机坐标中的三维光向量。
 */
function lightInCamera(light, basePitch, sinPitch, cosPitch, yaw, rollSin, rollCos) {
  const x = light.x * rollCos + light.y * rollSin
  const y = light.y * rollCos - light.x * rollSin
  const y1 = y * Math.cos(basePitch) + light.z * Math.sin(basePitch)
  const z1 = light.z * Math.cos(basePitch) - y * Math.sin(basePitch)
  const x2 = x * Math.cos(yaw) + z1 * Math.sin(yaw)
  const z2 = z1 * Math.cos(yaw) - x * Math.sin(yaw)
  const y2 = y1 * cosPitch - z2 * sinPitch
  return { x: x2 * rollCos - y2 * rollSin, y: x2 * rollSin + y2 * rollCos, z: z2 * cosPitch + y1 * sinPitch }
}

// 在缩放视图缓存固定的抽样顺序，防止等步长抽取螺旋排列的球面点时形成条纹。
const zoomSamples = new WeakMap()
/**
 * 为放大视图取得稳定的粒子取样次序。
 * 避免固定步长与球面螺旋排列形成周期性条纹。
 * @param points 保持原始顺序的球面采样数组。
 * @returns 可跨帧复用的样本顺序。
 */
function sampleOrder(points) {
  if (zoomSamples.has(points)) return zoomSamples.get(points)
  const list = points.slice()
  const random = randomFor(4031)
  for (let i = list.length - 1; i > 0; i--) {
    const other = Math.floor(random() * (i + 1))
    const point = list[i]
    list[i] = list[other]
    list[other] = point
  }
  zoomSamples.set(points, list)
  return list
}

/**
 * 把天体姿态、采样密度与光照组合成一幅画面。
 * 根据目标上下文区分实际画布与粒子记录器，二者采用相同的几何方向。
 * 有环天体需要在主体前后各绘制一次环粒子。
 * @param ctx 当前图层的二维绘制上下文。
 * @param id 天体标识。
 * @param frame 这一帧的位置、朝向与绘制参数。
 */
export function drawPlanet(ctx, id, frame) {
  const {
    cx,
    cy,
    radius,
    rotation,
    pitch,
    count,
    particleSize,
    orbital = false,
    orbitalBlend = orbital ? 1 : 0,
    sunDirection = null,
    viewYaw = 0,
    viewPitch = 0,
    opacity = 1,
    lunarDetails = false,
    lunarExposure = 0,
    cover = 0,
  } = frame
  if (radius < 1 || opacity <= 0) return
  const { material } = planetModel(id, 0)
  const sin = Math.sin(rotation + viewYaw),
    cos = Math.cos(rotation + viewYaw)
  const basePitch = pitch - 0.1
  const phi = basePitch + viewPitch
  const sinP = Math.sin(phi),
    cosP = Math.cos(phi)
  const tilt = material.roll + (id === 'saturn' ? 0.097 * cover : 0)
  const rollSin = Math.sin(tilt),
    rollCos = Math.cos(tilt)
  const light =
    sunDirection && (viewYaw || viewPitch)
      ? lightInCamera(sunDirection, basePitch, sinP, cosP, viewYaw, rollSin, rollCos)
      : sunDirection
  const local = localLighting(id, tilt, light, orbitalBlend)
  // 用于更换天体的记录器只收集单独的粒子，不能走整幅位图的快捷绘制路径。
  if (ctx.drawImage && typeof document !== 'undefined') {
    return paintPortrait(ctx, id, frame, local, orbitalBlend)
  }
  const previousAlpha = ctx.globalAlpha
  const baseAlpha = previousAlpha * opacity
  ctx.globalAlpha = baseAlpha
  const { points: source, rings } = planetModel(id, count)
  const points = particleSize === undefined ? source : sampleOrder(source)
  // 缩放页中小于一个像素的粒子按固定索引逐层淡出，留下的粒子不会换位。
  // 过渡时用点面积补偿密度，避免在粒子数量减半的边界突然变亮。
  const grain = particleSize
  const spacing = grain === undefined ? 1 : Math.max(1, (0.9 / grain) ** 2)
  const stride = 2 ** Math.floor(Math.log2(spacing))
  const alternate = Math.sqrt((2 * stride) / spacing - 1)
  const dot =
    grain !== undefined
      ? Math.max(0.9, grain)
      : clamp(radius * (radius < 38 ? 0.043 : radius < 115 ? 0.025 : count > 30000 ? 0.0125 : 0.016), 1.05, 4)
  const plane = material.rings ? ringPlane(id, cover, pitch + viewPitch) : null
  const ringTilt = plane?.tilt,
    ringDepth = plane?.cosine
  const ringIllumination =
    plane && light ? 0.66 + 0.34 * Math.abs(ringDepth * (rollSin * light.x - rollCos * light.y) + ringTilt * light.z) : 1
  /**
   * 按当前半环筛选投影粒子并计算星体投影。
   * 近侧粒子在球面之后提交，从而自然遮住部分表面。
   * @param front 是否绘制靠近观察者的一半。
   */
  function renderRing(front) {
    ctx.globalAlpha = baseAlpha * (id === 'uranus' ? 0.42 : front ? 0.91 : 0.72)
    const dotSize = clamp(dot * 0.74, 0.74, 2.7)
    for (const point of rings) {
      if (point.z > 0 !== front) continue
      const y = point.z * ringTilt
      if (!front && point.x ** 2 + (y / material.squash) ** 2 < 1) continue
      const xRing = point.x * rollCos - y * rollSin,
        yRing = point.x * rollSin + y * rollCos
      const brightness = ringIllumination * (1 - 0.72 * planetShadow(point.x, y, point.z * ringDepth, local))
      ctx.fillStyle = colorFor(point.color, brightness)
      ctx.fillRect(cx + xRing * radius - dotSize / 2, cy + yRing * radius - dotSize / 2, dotSize, dotSize)
    }
    ctx.globalAlpha = baseAlpha
  }
  if (rings.length) renderRing(false)
  for (let index = 0; index < points.length; index += stride) {
    const { x, y, z, rgb } = points[index]
    const x1 = x * cos + z * sin,
      z1 = z * cos - x * sin
    const y1 = y * cosP - z1 * sinP,
      depth = z1 * cosP + y * sinP
    if (depth < 0) continue
    const y2 = y1 * material.squash
    const sx = x1 * rollCos - y2 * rollSin,
      sy = x1 * rollSin + y2 * rollCos
    const incidence = x1 * local.x + y1 * local.y + depth * local.z
    let lighting = surfaceLight(id === 'sun', depth, incidence, orbitalBlend)
    if (plane && incidence > 0) lighting *= 1 - ringShadow(x1, y2, depth, plane, local)
    const fill = lunarDetails && id === 'moon' ? mix(lighting, 1, 0.43) : lighting
    const reflected = lunarExposure > 0 ? fill * (1 + 0.38 * lunarExposure) + 0.12 * lunarExposure * (1 - depth) ** 4 : fill
    const seed = ((index + 1) * 0.618033989) % 1
    const variation = 0.71 + 0.56 * seed
    ctx.fillStyle = colorFor(rgb, reflected * (0.78 + seed * 0.38) + (seed > 0.946 ? 0.44 : 0))
    const size = dot * variation * (0.85 + 0.27 * depth) * (spacing > 1 && index & stride ? alternate : 1)
    ctx.fillRect(cx + sx * radius - size / 2, cy + sy * radius - size / 2, size, size)
  }
  if (rings.length) renderRing(true)
  ctx.globalAlpha = previousAlpha
}
