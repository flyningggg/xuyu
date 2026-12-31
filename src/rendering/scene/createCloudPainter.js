/**
 * 星点、星盘和普通点云。
 * 基础点集记录三维位置，屏幕缩放、旋转与颜色只在绘制时计算。
 * 粒子记录器可以替代二维上下文，从同一个函数取得转场样本。
 * @module rendering/scene/createCloudPainter
 * @see [useParticleScene.js](../../composables/useParticleScene.js) 调用入口 · createCloudPainter
 */
import { contactFor, influence, paintPulse } from '../particles/contact.js'
import { samples } from '../../transitions/tuning.js'
import { drawPlanet, planetModel, colorFor, randomFor } from '../planets/planetMaterial.js'
import { paintEclipse } from '../particles/eclipse.js'
import { cosmicWeb } from '../universe/scaleModels.js'
import { ramp } from '../../transitions/scaleMotion.js'
import { paintDisk } from '../universe/scaleVista.js'
import { clamp, lerp, smooth, tau, bodyMap } from './math.js'

/**
 * 为同一场景准备可复用的星空和粒子集合。
 * 不同实例有独立缓存，切换比较对象时不会清空邻侧画布。
 * @param scene 当前画布独享的场景状态。
 * @returns 星空绘制、星点采样和公共时钟接口。
 */
export function createCloudPainter(scene) {
  let closingStars
  const cache = new Map()
  /**
   * 拆出六位十六进制颜色的三个通道。
   * 输出形式便于每一帧再拼入不同透明度。
   * @param hex 带井号的六位颜色值。
   * @returns 以逗号分隔的 RGB 通道。
   */
  const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)].join(',')
  const palette = { abstract: '#20324b', universe: '#345890', layers: '#9c4929' }
  /**
   * 创建用于收尾的固定星点分布。
   * 半径按随机数平方根采样，减少圆心拥挤，数量不变则复用。
   * @param count 本层的目标粒子数。
   * @returns 归一化位置和亮度随机量。
   */
  function starField(count) {
    if (closingStars?.length === count) return closingStars
    const random = randomFor(75619)
    closingStars = Array.from({ length: count }, () => {
      const angle = random() * tau
      const distance = Math.sqrt(random())
      return [0.5 + 0.49 * distance * Math.cos(angle), 0.44 + 0.38 * distance * Math.sin(angle), random()]
    })
    return closingStars
  }
  /**
   * 按对象类别和粒子数取得基础点集。
   * 分别处理规则球面、装饰图形和宇宙网，旋转时只做投影。
   * @param id 天体标识。
   * @param count 本层的目标粒子数。
   * @returns 以模型坐标保存的采样点。
   */
  function points(id, count) {
    const key = id + count
    if (cache.has(key)) return cache.get(key)
    const rand = randomFor(1249 + id.length * 73)
    const list = []
    /**
     * 将一个三维点及其外观参数追加到本次采样。
     * 生成端只描述位置，屏幕缩放与朝向留给绘制时处理。
     * @param x 横向坐标。
     * @param y 纵向坐标。
     * @param z 局部坐标中的深度分量。
     * @param t 标记需要额外强调的采样点。
     */
    const add = (x, y, z, t = 0) => list.push([x, y, z, t])
    if (id === 'universe') {
      cosmicWeb(rand, count, add)
    } else {
      for (let j = 0; j < count; j++) {
        const y = 1 - (2 * (j + 0.5)) / count,
          a = j * 2.3999632297,
          r = Math.sqrt(1 - y * y)
        const x = r * Math.cos(a),
          z = r * Math.sin(a)
        let t = 0
        if (id === 'abstract') t = j % 13 === 0 ? 1 : 0
        add(x, y, z, t)
      }
    }
    cache.set(key, list)
    return list
  }
  /**
   * 将模型点投影到当前画布或粒子记录器。
   * 星盘使用旋臂模型，其余点云根据相机角度计算深度和亮度。
   * @param id 天体标识。
   * @param cx 画布中主体中心的横坐标。
   * @param cy 画布中主体中心的纵坐标。
   * @param radius 投影半径，单位像素。
   * @param rotation 自转或视角绕轴旋转的弧度。
   * @param count 本层的目标粒子数。
   * @param fac 点云的整体显现系数。
   * @param formation 由粒子带展开为轨道的参数。
   * @param cameraPitch 用户拖动产生的俯仰角。
   * @param ctx 当前图层的二维绘制上下文。
   */
  function drawCloud(
    id,
    cx,
    cy,
    radius,
    rotation,
    count,
    fac = 1,
    formation = null,
    cameraPitch = scene.pitch,
    ctx = scene.context,
  ) {
    if (id === 'milky-way' || id === 'andromeda') {
      const flat = id === 'andromeda'
      const flatten = clamp((flat ? 0.31 : 0.57) + cameraPitch * 0.52, 0.07, 0.97)
      return paintDisk(
        ctx,
        cx,
        cy,
        radius,
        flatten,
        (flat ? 1.1 : 0.47) + rotation - 0.55,
        fac * ctx.globalAlpha,
        null,
        flat ? -0.52 : -0.24,
        radius < 42 ? 5 : 1,
        flat,
      )
    }
    const spot = id === 'universe' ? contactFor(ctx, radius, { cx, cy }) : null
    const bins = [[], [], [], [], [], [], []]
    const spin = id === 'universe' ? rotation - 0.55 : rotation
    const s = Math.sin(spin),
      c = Math.cos(spin)
    const p = Math.sin(cameraPitch),
      q = Math.cos(cameraPitch)
    const base = bodyMap[id]?.color || palette[id] || '#3765a5'
    const accent = id === 'universe' ? '#ae8050' : id === 'abstract' ? '#b4874f' : id === 'layers' ? '#ca8b31' : base
    const size = Math.max(0.64, Math.min(1.65, radius / 155))
    const source = points(id, count)
    const closing = formation?.closing
    const targets = closing ? starField(count) : null
    const earthWeight = closing?.earthWeight ?? 0
    const earth = earthWeight > 0 ? planetModel('earth', count).points : null
    const alpha = ctx.globalAlpha
    const resolved = closing ? ramp(earthWeight, 0.69, 1) * ramp(closing.gather, 0.7, 1) : 0
    if (resolved > 0) drawPlanet(ctx, 'earth', { cx, cy, radius, rotation, pitch: cameraPitch, count, opacity: fac * resolved })
    if (resolved === 1) return
    if (earth) ctx.globalAlpha = alpha * fac * earthWeight * (1 - resolved)
    for (let i = 0; i < source.length; i++) {
      let [x, y, z, t] = source[i]
      if (earth) {
        const point = earth[i]
        x = lerp(x, point.x, earthWeight)
        y = lerp(y, point.y, earthWeight)
        z = lerp(z, point.z, earthWeight)
      }
      const xr = x * c + z * s,
        zr = z * c - x * s
      const yr = y * q - zr * p,
        depth = zr * q + y * p,
        magnification = 1 / (1 - depth * 0.14)
      let sx = cx + xr * radius * magnification,
        sy = cy + yr * radius * magnification
      const bucket = t * 3 + (depth < -0.2 ? 0 : depth < 0.32 ? 1 : 2)
      if (closing) {
        const { nodes, scatter, gather, density } = closing
        const target = targets[i]
        if (target[2] > density) continue
        const origin = nodes[i % nodes.length]
        const openX = scene.width * target[0]
        const openY = scene.height * target[1]
        const arc = ((i % 5) - 2) * scene.height * 0.019 * Math.sin(Math.PI * scatter)
        sx = lerp(lerp(origin.x, openX, scatter), sx, gather)
        sy = lerp(lerp(origin.y, openY, scatter) + arc, sy, gather)
        // 时间轴星点和地球共用采样次序，聚拢时逐渐带出地表颜色。
        if (earth && depth >= 0) {
          const dot = radius * 0.025 * (0.88 + 0.2 * depth)
          const lit = clamp(-xr * 0.82 - yr * 0.51 + depth * 0.32 + 0.105)
          ctx.fillStyle = colorFor(earth[i].rgb, 0.13 + 1.075 * smooth(lit))
          ctx.beginPath()
          ctx.arc(sx, sy, dot * 0.56, 0, tau)
          ctx.fill()
        }
        if (earthWeight === 1) continue
      }
      if (spot) {
        const amount = spot.pull * influence(spot, sx, sy)
        sx += (spot.x - sx) * amount
        sy += (spot.y - sy) * amount
      }
      bins[bucket].push(sx, sy)
    }
    if (earth) ctx.globalAlpha = alpha * (1 - earthWeight)
    for (let k = 0; k < bins.length; k++) {
      ctx.fillStyle = 'rgba(' + rgb(k < 3 ? base : k === 6 ? '#d98c42' : accent) + ',' + [0.23, 0.52, 0.83][k % 3] * fac + ')'
      const bucket = bins[k],
        dot = size * (k % 3 === 2 ? 1.38 : 1)
      for (let j = 0; j < bucket.length; j += 2) ctx.fillRect(bucket[j], bucket[j + 1], dot, dot)
    }
    if (earth) ctx.globalAlpha = alpha
    if (spot) paintPulse(ctx, spot, radius, '80,112,161', cx, cy)
  }
  /**
   * 首屏、跨章覆盖层和返回开篇的临时画面采用相同时间基准。
   * 即使下方章节暂时停播，呼吸相位也能保持连续。
   * 读取可跨视图同步的天幕时间。
   * 采用真实帧时间而非受暂停和倍速影响的公转时钟。
   * @returns 以秒计的时间，静态模式返回零。
   */
  function skySeconds() {
    return scene.reduceMotion.matches ? 0 : scene.last * 0.001
  }
  /**
   * 将当前相机与指针状态传给日蚀绘制函数。
   * 开场、回望和导航图层只需提供各自的布局差异。
   * @param cx 画布中主体中心的横坐标。
   * @param cy 画布中主体中心的纵坐标。
   * @param radius 投影半径，单位像素。
   * @param rotation 自转或视角绕轴旋转的弧度。
   * @param cameraPitch 用户拖动产生的俯仰角。
   * @param opacity 整体透明度，取值范围为零到一。
   * @param options 当前阶段额外提供的构图参数。
   */
  function renderSky(cx, cy, radius, rotation, cameraPitch, opacity = 1, options = {}) {
    const seconds = skySeconds()
    const available =
      scene.props.mode === 'solar'
        ? lerp(scene.width * 0.5, radius * 1.47, ramp(options.formation?.progress ?? 0, 0, 0.27))
        : Infinity
    paintEclipse(scene.context, {
      cx,
      cy,
      radius,
      rotation,
      pitch: cameraPitch,
      seconds,
      opacity,
      available,
      density: scene.density,
      ...options,
      earth: (visible) =>
        drawPlanet(scene.context, 'earth', {
          cx: 0,
          cy: 0,
          radius: radius * lerp(1, 0.38, options.spread ?? 1),
          rotation: rotation + 0.44 * Math.sin(seconds * 0.081) + 0.15,
          pitch: 0.04,
          count: samples.closingEarth,
          opacity: visible,
        }),
    })
  }
  return {
    /** 按数量复用随机星点，避免每帧重新分布。 */
    starField,
    /** 根据天体编号选择普通点云或星盘。 */
    drawCloud,
    /** 在相同构图下绘制日蚀与收尾画面。 */
    renderSky,
    /** 使用不受公转速度影响的秒数。 */
    skySeconds,
  }
}
