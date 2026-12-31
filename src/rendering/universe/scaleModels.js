/**
 * 地月、行星系统及超大尺度的几何模型。
 * 近处使用轨道投影，最远处用节点和丝线表示宇宙网。
 * 各段的交接权重由上层尺度绘制器决定。
 * @module rendering/universe/scaleModels
 * @see [createCloudPainter.js](../scene/createCloudPainter.js) 调用入口 · cosmicWeb
 * @see [createScalePainter.js](../scene/createScalePainter.js) 调用入口 · drawLocalSystem
 * @see [archive.test.js](../../../tests/archive.test.js) 回归用例 · cosmicWeb
 * @see [guide.test.js](../../../tests/guide.test.js) 回归用例 · localGeometry
 */
import { drawPlanet } from '../planets/planetMaterial.js'
import { mix, ramp } from '../../transitions/scaleMotion.js'
import { solar } from '../../data/index.js'
import { lunarGuide } from './scaleGuide.js'

const tilt = -0.26
const sizes = [0.093, 0.012, 0.024, 0.026, 0.017, 0.062, 0.046, 0.032, 0.031]
const tau = Math.PI * 2
/**
 * 将圆形轨道压缩并旋转成椭圆。
 * 保留倾斜前的前后关系，供星球遮挡排序使用。
 * @param axis 轨道椭圆的长半轴。
 * @param flatten 短半轴与长半轴的比值。
 * @param phase 沿轨道的相位。
 * @param angle 投影旋转角，单位弧度。
 * @returns 相对中心的投影偏移与深度。
 */
function ellipse(axis, flatten, phase, angle) {
  const x = axis * Math.cos(phase),
    y = axis * Math.sin(phase) * flatten
  return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle), depth: y }
}

/**
 * 地球始终是同一颗粒子球。先让月轨进入画面，再把整组地月系统带到地球的日心轨道上。
 * 保留示意比例，使月球与内行星不会过早缩到像素以下。
 * 解算从地球、地月系统到太阳系的连续布局。
 * 按尺度改变轨道间距与取景中心，绘制和标注共享同一结果。
 * @param level 沿七个尺度参照物的连续坐标。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param rotation 自转或视角绕轴旋转的弧度。
 * @param pitch 相机俯仰角，单位弧度。
 * @returns 中心、行星、月球和轨道的几何数据。
 * @example 地月阶段以地球为观察中心
 *   localGeometry(1, 900, 600, 0, 0).earth.x
 *   // ≈ 450
 * @example 太阳系阶段改以太阳为中心
 *   localGeometry(2, 900, 600, 0, 0).cx
 *   // → 450
 * @example 接近邻近恒星时地球缩为光点
 *   localGeometry(3, 900, 600, 0, 0).earth.radius
 *   // ≈ 0.088452
 * @example 俯仰角控制轨道椭圆的短轴
 *   localGeometry(2, 900, 600, 0, 0.4).flatten
 *   // → 0.548
 */
export function localGeometry(level, w, h, rotation, pitch) {
  // 先给距离示意留出空间，避免月球经过轨道最低点时遮住刻度。
  h -= lunarGuide(level, h).reserve
  const lunar = ramp(level, -0.09, 1.04),
    outward = ramp(level, 1, 2)
  const retreat = ramp(level, 2, 3)
  const orbitScale = Math.min(w * 0.42, h * 0.68)
  const span = orbitScale * mix(2.6, 1, outward) * Math.pow(0.009, retreat)
  const flatten = 0.48 + pitch * 0.17
  const earthOrbit = ellipse(span * 0.48, flatten, rotation * 1.5 + 7.2, tilt)
  const cx = w * mix(0.5, 0.49, retreat) - earthOrbit.x * (1 - outward)
  const cy = h * mix(0.5, 0.53, retreat) - earthOrbit.y * (1 - outward)
  const planets = solar.map(({ id }, i) => {
    const axis = i ? span * (0.18 + i * 0.1) : 0
    const path = ellipse(axis, flatten, rotation * (1 + 0.1 * (8 - i)) + i * 2.4, tilt)
    return { id, axis, x: cx + path.x, y: cy + path.y, depth: path.depth, radius: span * sizes[i] }
  })
  const earth = planets[3]
  const lunarSpan = Math.min(w * 0.38, h * 0.64)
  earth.radius = mix(mix(Math.min(w * 0.34, h * 0.39), lunarSpan * 0.376, lunar), earth.radius, outward)
  const axis = lunarSpan * mix(2.25, 1, lunar) * mix(1, 0.043, outward)
  const moonPath = ellipse(axis, 0.39 + pitch * 0.22, rotation - 0.98, -0.29)
  const moon = {
    id: 'moon',
    x: earth.x + moonPath.x,
    y: earth.y + moonPath.y,
    axis,
    radius: earth.radius * 0.273,
    depth: moonPath.depth,
  }
  return {
    /** 局部场景共同的水平参考点。 */
    cx,
    /** 局部场景共同的垂直参考点。 */
    cy,
    /** 轨道在俯仰投影下的压缩程度。 */
    flatten,
    /** 地球从地月系统进入行星轨道时的投影。 */
    earth,
    /** 月球相对正在移动的地球的投影。 */
    moon,
    /** 已经完成公转相位计算的行星集合。 */
    planets,
    /** 月球被完整太阳系取代前的可见度。 */
    moonAlpha: ramp(level, 0.08, 0.62) * (1 - ramp(level, 1.43, 1.9)),
    /** 主要行星轨道的展开权重。 */
    systemAlpha: ramp(level, 1.14, 1.72) * (1 - ramp(level, 2.47, 2.93)),
    /** 近处地球向轨道缩小时的可见度。 */
    earthAlpha: 1 - ramp(level, 2.47, 2.93),
  }
}

/**
 * 在局部尺度中绘制行星、轨迹和月球。
 * 先按轨道深度排序，绘制到地球时再判断月球位于前方或后方。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param level 沿七个尺度参照物的连续坐标。
 * @param rotation 自转或视角绕轴旋转的弧度。
 * @param pitch 相机俯仰角，单位弧度。
 * @param opacity 整体透明度，取值范围为零到一。
 * @returns 太阳中心及地球的投影信息。
 */
export function drawLocalSystem(ctx, w, h, level, rotation, pitch, opacity) {
  if (level >= 2.93 || opacity <= 0) return
  const { cx, cy, flatten, earth, moon, planets, moonAlpha, systemAlpha, earthAlpha } = localGeometry(level, w, h, rotation, pitch)
  ctx.save()
  /**
   * 使用与天体定位相同的压缩比和旋转角绘制椭圆。
   * 轨道透明度独立于星球，以便跨尺度交替显现。
   * @param x 横向坐标。
   * @param y 纵向坐标。
   * @param r 局部半径。
   * @param f 轨道在投影中的压缩比。
   * @param angle 投影旋转角，单位弧度。
   * @param alpha 当前图层的不透明度。
   */
  const orbit = (x, y, r, f, angle, alpha) => {
    ctx.globalAlpha = alpha * opacity
    ctx.strokeStyle = '#596f9c69'
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * f, angle, 0, tau)
    ctx.stroke()
  }
  if (systemAlpha > 0)
    for (const body of planets) {
      if (body.axis) orbit(cx, cy, body.axis, flatten, tilt, systemAlpha)
    }
  if (moonAlpha > 0) orbit(earth.x, earth.y, moon.axis, 0.39 + pitch * 0.22, -0.29, moonAlpha)
  ctx.globalAlpha = opacity
  /**
   * 将当前尺度的天体映射到粒子球与光点。
   * 缩小时减弱细节层，避免远景小天体闪烁。
   * @param body 已经投影到画面的行星或卫星。
   * @param alpha 当前图层的不透明度。
   * @param count 本层的目标粒子数。
   */
  function globe(body, alpha, count) {
    if (alpha <= 0 || body.radius < 0.2) return
    const r = body.radius
    // 缩远到单点时渐变为颜色标记，避免大量微粒挤在一处。
    const detail = ramp(r, 2, 7)
    if (detail < 1) {
      ctx.fillStyle = body.id === 'moon' ? '#747f90' : solar.find((b) => b.id === body.id).color
      ctx.globalAlpha = opacity * alpha * (1 - detail) * Math.min(1, r)
      ctx.beginPath()
      ctx.arc(body.x, body.y, Math.max(1, r), 0, tau)
      ctx.fill()
      ctx.globalAlpha = opacity
    }
    const host = body === moon ? earth : body
    const sunDirection = host.axis
      ? {
          x: (cx - host.x) / host.axis,
          y: (cy - host.y) / host.axis,
          z: (-host.depth * Math.sqrt(1 - flatten * flatten)) / (host.axis * flatten),
        }
      : null
    if (detail > 0)
      drawPlanet(ctx, body.id, {
        cx: body.x,
        cy: body.y,
        radius: r,
        rotation,
        pitch,
        sunDirection,
        orbitalBlend: systemAlpha,
        count,
        opacity: alpha * detail,
        particleSize: Math.min(4, (r * 2.65) / Math.sqrt(count)),
      })
  }
  for (const body of planets.sort((a, b) => a.depth - b.depth)) {
    if (body !== earth) {
      globe(body, systemAlpha, body.id === 'sun' ? 2600 : 1200)
      continue
    }
    if (moon.depth < 0) globe(moon, moonAlpha, 2600)
    globe(earth, earthAlpha, 23000)
    if (moon.depth >= 0) globe(moon, moonAlpha, 2600)
  }
  ctx.restore()
  return { cx, cy, earth }
}

/**
 * 在空间节点及其近邻之间生成弯曲的丝状结构。
 * 每个节点连接最近的四个邻居，沿边加入偏移形成稀疏的宇宙网。
 * @param rand 生成节点及丝线扰动的随机数函数。
 * @param count 本层的目标粒子数。
 * @param add 接收三维位置和亮点标记的回调。
 */
export function cosmicWeb(rand, count, add) {
  const nodes = [[0, 0, 0]]
  while (nodes.length < 150) {
    const point = [rand() * 2 - 1, rand() * 1.42 - 0.71, rand() * 0.82 - 0.41]
    if (point[0] ** 2 + (point[1] / 0.71) ** 2 + point[2] ** 2 < 1) nodes.push(point)
  }
  /**
   * 求三维节点之间的欧氏距离。
   * 只在建立近邻关系时使用，不在每一帧重新排序。
   * @param a 第一个星系团中心。
   * @param b 第二个星系团中心。
   * @returns 模型空间中的直线距离。
   */
  const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const edges = nodes.flatMap((a) =>
    nodes
      .filter((b) => a !== b)
      .sort((b, c) => length(a, b) - length(a, c))
      .slice(0, 4)
      .map((b) => ({ a, b, c: [rand() - 0.5, rand() - 0.5, rand() - 0.5] })),
  )
  for (let i = 0; i < count; i++) {
    const { a, b, c } = edges[i % edges.length],
      t = rand() ** 1.48
    const p = a.map((n, k) => n + (b[k] - n) * t + c[k] * t * (1 - t) * 0.45 + (rand() + rand() - 1) * 0.045)
    add(...p, t < 0.045 ? 1 : 0)
  }
}
