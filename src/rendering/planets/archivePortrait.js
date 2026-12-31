/**
 * 供详情特写和跨页放大使用的天体表面。
 * 地表颜色沿经纬坐标采样，可见面按深度投影，环与球面分别计算遮挡。
 * 缓存对象以材质和分辨率为边界，角度变化只更新当前投影。
 * @module rendering/planets/archivePortrait
 * @see [SaturnView.vue](../../components/astronomy/SaturnView.vue) 调用入口 · paintPortrait、planetShadow、localLighting
 * @see [planetMaterial.js](./planetMaterial.js) 调用入口 · paintPortrait、localLighting、surfaceLight、ringPlane 等
 * @see [createObjectPainter.js](../scene/createObjectPainter.js) 调用入口 · portraitPose
 * @see [materials.test.js](../../../tests/materials.test.js) 回归用例 · localLighting、planetShadow、ringPlane
 * @see [portraits.test.js](../../../tests/portraits.test.js) 回归用例 · portraitPose、ringTilt
 */
import { clamp, mix, ease as smooth } from '../../utils/interpolation.js'
import { rockMesh } from './rockMesh.js'
import { contactFor, influence, paintPulse } from '../particles/contact.js'
import { planetModel, randomFor, surfaceColor, colorFor, rockRadius, ringModel } from './planetSurface.js'

const tau = Math.PI * 2

/**
 * 以同一个坐标系描述封面特写与资料全景。
 * 综合容器宽高、星盘长宽和环带外缘计算半径，窄屏调整中心偏移。
 * @param id 天体标识。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param cover 封面特写权重，全景为零。
 * @param narrow 是否按窄屏构图。
 * @returns 供绘制和路由飞行共同读取的姿态。
 * @example 宽屏把说明文字留在左侧
 *   portraitPose("earth", 1200, 800, 0).cx
 *   // → 872.4
 * @example 窄屏在正文上方居中
 *   portraitPose("earth", 390, 844, 0).cx
 *   // → 195
 * @example 土星初始取景为宽环留出余量
 *   portraitPose("saturn", 1200, 800, 0).radius
 *   // → 133.2
 * @example 星系封面采用横向构图
 *   portraitPose("milky-way", 1200, 800, 1).wide
 *   // → true
 */
export function portraitPose(id, w, h, cover, narrow = w <= 740) {
  const ring = id === 'saturn'
  const wide = id === 'milky-way' || id === 'andromeda'
  const r = narrow
    ? Math.min(w * (wide ? 0.74 : 0.82), h * 0.49)
    : Math.min(w * (wide ? 0.55 : ring ? 0.53 : 0.49), h * (ring ? 1.025 : wide ? 0.84 : 0.91))
  const closeX = narrow ? w * (wide ? 0.58 : 0.86) : Math.min(w * (wide ? 0.765 : 0.915), w * 0.45 + r)
  const closeY = narrow ? h * (wide ? 0.72 : 0.81) : wide ? h * 0.58 : Math.max(h * 0.72, r * (ring ? 0.913 : 1) + h * 0.018)
  // 较宽的环带提前收起，为下方读数让出空间。
  const zoom = ring && !narrow ? cover ** 3.25 : cover
  const small = narrow
    ? Math.min(w * (wide ? 0.405 : ring ? 0.212 : 0.32), h * (wide ? 0.205 : 0.175), 149)
    : Math.min(w * (wide ? 0.245 : ring ? 0.111 : 0.19), h * (wide ? 0.42 : 0.318))
  return {
    /** 画面水平重心，宽屏向右让出文字区域。 */
    cx: mix(w * (narrow ? 0.5 : 0.727), closeX, cover),
    /** 镜头收回后按可见高度重新居中。 */
    cy: mix(narrow ? Math.min(h * 0.229, 185) : h * 0.48, closeY, cover),
    /** 球面半径或星盘主轴的投影半径。 */
    radius: mix(small, r, zoom),
    /** 星盘取景使用更宽的可见区域。 */
    wide,
    /** 返回时恢复同一滚动位置下的构图。 */
    cover,
  }
}

/**
 * 创建可反复写入的离屏像素缓冲。
 * 每帧完成批量改色后再上传，避免逐点调用画布接口。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @returns 离屏画布、像素数组与上传方法。
 */
function makeSurface(w, h) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  const ctx = el.getContext('2d')
  const pixels = ctx.createImageData(w, h)
  return { el, pixels: pixels.data, upload: () => ctx.putImageData(pixels, 0, 0) }
}

// 经度查表采用柱面坐标，旋转期间可复用纹理。
const atlases = new WeakMap()
/**
 * 将输入图像重采样到指定经纬网格。
 * 使地表和云层采用相同的纹理查找步长。
 * @param map 颜色贴图及其像素数据。
 * @param columns 横向网格列数。
 * @param rows 纵向网格行数。
 * @returns 缩放后的像素和宽高。
 */
function resample(map, columns, rows) {
  if (!map) return
  const original = document.createElement('canvas')
  original.width = map.width
  original.height = map.height
  original.getContext('2d').putImageData(new ImageData(map.pixels, map.width, map.height), 0, 0)
  const canvas = document.createElement('canvas')
  canvas.width = columns
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(original, 0, 0, columns, rows)
  return { width: columns, height: rows, pixels: ctx.getImageData(0, 0, columns, rows).data }
}
/**
 * 为当前材质缓存柱面纹理表。
 * 不同精度分别存储，拖动时移动取样经度即可跟随自转。
 * @param id 天体标识。
 * @param model 含表面与材质的天体模型。
 * @param columns 横向网格列数。
 * @returns 选定列数下的地表纹理。
 */
function atlasFor(id, model, columns) {
  if (!atlases.has(model)) atlases.set(model, new Map())
  const cache = atlases.get(model)
  if (cache.has(columns)) return cache.get(columns)
  const rows = columns / 2
  const { material } = model
  const map = resample(model.map, columns, rows),
    clouds = resample(model.clouds, columns, rows)
  const atlas = new Uint8ClampedArray(columns * rows * 3)
  const random = randomFor(1928)
  for (let row = 0, i = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const u = col / columns,
        v = row / rows
      const color = surfaceColor(id, material, map, clouds, u, v)
      // 按纬度和地形选取亮点，使高亮特征附着在地面上。
      const fleck = random()
      let grain = (random() - 0.5) * 24 + (fleck > 0.916 ? (fleck - 0.916) * 950 : -2)
      if (id === 'saturn') {
        const lat = v * Math.PI + 0.003 * Math.sin(37 * u + 6 * Math.cos(19 * v)) + 0.002 * Math.sin(97 * u + 36 * v)
        const bands = 15 * Math.cos(43 * lat) + 8 * Math.sin(101 * lat) + 6 * Math.cos(218 * lat) + 5 * Math.sin(552 * lat)
        grain += bands * 1.12 + 10 * Math.sin(12 * lat)
        if (color !== material.base) {
          color[0] += 17
          color[2] -= 13
        }
      }
      atlas[i++] = color[0] + grain
      atlas[i++] = color[1] + grain
      atlas[i++] = color[2] + grain
    }
  }
  cache.set(columns, atlas)
  return atlas
}

/**
 * 每个目标只变换一次光向量，环和球体随后共用同一坐标基准。
 * 将外部光源转到星球和环带使用的局部坐标。
 * 按权重混合默认光和轨道光，消除自转轴倾斜后再归一化。
 * @param id 天体标识。
 * @param roll 天体在画面内的轴向倾角。
 * @param direction 指向太阳的空间方向。
 * @param amount 实际光源相对默认光源的权重。
 * @returns 局部坐标中的单位光向量。
 * @example 太阳位于画面正右方
 *   localLighting("earth", 0, {"x": 1, "y": 0, "z": 0})
 *   // → {"x":1,"y":0,"z":0}
 * @example 镜头旋转后转为天体局部坐标
 *   localLighting("earth", 1.570796, {"x": 1, "y": 0, "z": 0}).y
 *   // ≈ -1
 * @example 插值起点仍为土星封面布光
 *   localLighting("saturn", 0, {"x": 1, "y": 0, "z": 0}, 0).z
 *   // ≈ -0.047582
 */
export function localLighting(id, roll, direction, amount = 1) {
  const studio = { x: -0.82, y: -0.51, z: id === 'saturn' ? -0.046 : 0.32 }
  const target = direction || studio
  const x = mix(studio.x, target.x, amount),
    y = mix(studio.y, target.y, amount)
  const z = mix(studio.z, target.z, amount)
  const c = Math.cos(roll),
    s = Math.sin(roll)
  const length = Math.max(0.36, Math.hypot(x, y, z))
  return { x: (x * c + y * s) / length, y: (y * c - x * s) / length, z: z / length }
}

/**
 * 在入射余弦穿过零点之前逐渐压低亮度。
 * 避免月面微小转动让一整排粒子突然熄灭。
 * 计算自发光、档案照明与向日面的亮度。
 * 在明暗分界附近留过渡区，让低角度光照连续衰减。
 * @param sun 是否为自发光的太阳。
 * @param z 局部坐标中的深度分量。
 * @param incidence 表面法线与光向量的点积。
 * @param orbital 轨道照明在最终亮度中的占比。
 * @returns 当前像素的亮度系数。
 * @example 太阳中心自发光
 *   surfaceLight(true, 1, 0, 1)
 *   // → 1.07
 * @example 轨道模式下的向阳点
 *   surfaceLight(false, 1, 1, 1)
 *   // → 1.08
 * @example 晨昏线处仍保留过渡亮度
 *   surfaceLight(false, 1, 0, 1)
 *   // ≈ 0.41317
 * @example 背光面保留少量散射光
 *   surfaceLight(false, 1, -1, 1)
 *   // → 0.24
 */
export function surfaceLight(sun, z, incidence, orbital) {
  if (sun) return 0.79 + 0.28 * z
  const studio = 0.13 + smooth((incidence + 0.105) * 0.98) * 1.075
  if (!orbital) return studio
  const edge = 0.17
  const diffuse = incidence > edge ? incidence : Math.max(0, incidence + edge) ** 2 / (4 * edge)
  return mix(studio, 0.24 + 0.84 * Math.sqrt(clamp(diffuse)), orbital)
}

/**
 * 光源方向已归一化，可用点积直接求投影长度。
 * 检查从环上某点射向太阳的光线是否穿过星体。
 * 先判断星体在光线的哪一侧，再按垂直距离平滑阴影边缘。
 * @param x 以行星半径为单位的局部横坐标。
 * @param y 以行星半径为单位的局部纵坐标。
 * @param z 局部坐标中的深度分量。
 * @param light 转到局部坐标的光源方向。
 * @returns 星体对环带造成的遮蔽权重。
 * @example 环面向阳的一侧不被本体遮住
 *   planetShadow(2, 0, 0, {"x": 1, "y": 0, "z": 0})
 *   // → 0
 * @example 背光侧中心落入本影
 *   planetShadow(-2, 0, 0, {"x": 1, "y": 0, "z": 0})
 *   // → 1
 * @example 刚好擦过轮廓时为半影
 *   planetShadow(-2, 1, 0, {"x": 1, "y": 0, "z": 0})
 *   // ≈ 0.5
 * @example 背光侧超出投影的环粒仍可见
 *   planetShadow(-2, 1.5, 0, {"x": 1, "y": 0, "z": 0})
 *   // → 0
 */
export function planetShadow(x, y, z, light) {
  const along = x * light.x + y * light.y + z * light.z
  if (along >= 0) return 0
  return smooth((1.1 - (x * x + y * y + z * z - along * along)) / 0.2)
}

/**
 * 估算球面上一点受到的环带遮光。
 * 仅检查指向太阳的交点，平行于环面的射线直接跳过。
 * 土星环缝和天王星的窄环采用各自的径向范围。
 * @param x 以行星半径为单位的局部横坐标。
 * @param y 以行星半径为单位的局部纵坐标。
 * @param z 局部坐标中的深度分量。
 * @param plane 行星环的平面和投影参数。
 * @param light 转到局部坐标的光源方向。
 * @returns 环带对表面造成的遮蔽权重。
 */
export function ringShadow(x, y, z, plane, light) {
  const { slope, offset, scale, cosine, saturn } = plane
  const incidence = light.y - slope * light.z
  if (Math.abs(incidence) < 0.001) return 0
  const t = (offset + slope * z - y) / incidence
  if (t <= 0 || t > 4) return 0
  const r = Math.sqrt((x + t * light.x) ** 2 + ((z + t * light.z) / cosine) ** 2) / scale
  if (!saturn) return 0.32 * clamp(1 - Math.min(Math.abs(r - 1.54), Math.abs(r - 1.69)) / 0.024)
  if (r <= 1.21 || r >= 2.25) return 0
  const band = 0.3 + 0.7 * smooth((r - 1.34) / 0.12)
  const gap = 1 - 0.87 * smooth((r - 1.9) / 0.024) * smooth((1.982 - r) / 0.024)
  return 0.6 * band * gap * smooth((r - 1.21) / 0.045) * smooth((2.25 - r) / 0.045)
}

// 几何缓存与贴图缓存分开管理。
// 只保留几档分辨率，避免快速拉近时每帧都申请新的缓冲区。
const globes = new Map()
/**
 * 复用相同精度下的球面投影和深度缓冲。
 * 规则球面可直接查表，不规则岩体根据转角更新可见面。
 * @param id 天体标识。
 * @param model 含表面与材质的天体模型。
 * @param n 离屏缓冲的边长。
 * @returns 包含投影表和逐帧更新函数的缓存项。
 */
function globeFor(id, model, n) {
  const key = id + ':' + n
  if (globes.has(key)) {
    const entry = globes.get(key)
    globes.delete(key)
    globes.set(key, entry)
    return entry
  }
  let pixels = n * n
  for (const item of globes.values()) pixels += item.n * item.n
  while (pixels > 2400000 && globes.size) {
    const [old, item] = globes.entries().next().value
    pixels -= item.n * item.n
    globes.delete(old)
  }
  const surface = makeSurface(n, n)
  const columns = n < 144 ? 128 : n < 380 ? 512 : 1024,
    rows = columns / 2
  const depth = new Float32Array(n * n),
    uv = new Int32Array(n * n)
  const intensity = new Float32Array(n * n),
    scatter = new Float32Array(n * n)
  const random = randomFor(322)
  const sun = id === 'sun',
    saturn = id === 'saturn'
  const rock = model.material.rock ? rockMesh(id) : null
  for (let j = 0, k = 0; j < n; j++) {
    const y = (2 * (j + 0.5)) / n - 1
    for (let i = 0; i < n; i++, k++) {
      const x = (2 * (i + 0.5)) / n - 1,
        d = 1 - x * x - y * y
      if (d <= 0 && !rock) continue
      if (!rock) depth[k] = Math.sqrt(d)
      const speck = random()
      scatter[k] = (random() - 0.5) * 22 + (speck > 0.89 ? (speck - 0.89) * (saturn ? 1460 : 1080) : 0)
      if (!rock) surface.pixels[4 * k + 3] = 255 * clamp(d * n * 0.4)
    }
  }
  let previousPitch, previousSpin, previousLight, previousModel
  /**
   * 在已有投影上更新自转相位、光照和边缘清晰度。
   * 内部逐像素循环只改写当前缓冲，结束后再统一提交。
   * @param model 含表面与材质的天体模型。
   * @param rotation 自转或视角绕轴旋转的弧度。
   * @param pitch 相机俯仰角，单位弧度。
   * @param light 转到局部坐标的光源方向。
   * @param plane 行星环的平面和投影参数。
   * @param orbital 轨道照明在最终亮度中的占比。
   * @param fill 暗面补光系数。
   * @param exposure 月面亮度修正量。
   * @param focus 特写时的边缘虚化程度。
   */
  function turn(model, rotation, pitch, light, plane, orbital, fill, exposure, focus) {
    const spin = Math.round((model.material.center + (0.55 - rotation) / tau) * columns * 4) / 4
    const key = [light.x, light.y, light.z, plane?.slope, plane?.offset, orbital, fill, exposure, focus].join(',')
    const rotating = pitch !== previousPitch,
      relight = key !== previousLight
    if (spin === previousSpin && !rotating && !relight && model === previousModel) return
    const atlas = atlasFor(id, model, columns)
    const c = Math.cos(pitch),
      s = Math.sin(pitch)
    const column = rock ? model.material.center * columns + (0.55 * columns) / tau : spin
    const offset = Math.floor(column),
      blend = column - offset
    const out = surface.pixels
    if (rock) rock(n, rotation, pitch, depth, uv, columns)
    for (let j = 0, k = 0; j < n; j++) {
      const y = (2 * (j + 0.5)) / n - 1
      for (let i = 0; i < n; i++, k++) {
        const z = depth[k]
        if (rock) out[4 * k + 3] = z ? 255 : 0
        if (!z) continue
        const x = (2 * (i + 0.5)) / n - 1
        if (!rock && rotating) {
          const row = Math.min(rows - 1, Math.floor(rows * (0.5 + Math.asin(y * c + z * s) / Math.PI)))
          const col = Math.round((columns * Math.atan2(x, z * c - y * s)) / tau)
          uv[k] = row * columns + (col & (columns - 1))
        }
        if (relight || rock) {
          let incidence = light.x * x + light.y * y + light.z * z
          if (rock) {
            const dx = (depth[k - 1] - depth[k + 1]) * n * 0.2
            const dy = (depth[k - n] - depth[k + n]) * n * 0.2
            incidence = 0.3 * incidence + (0.7 * (dx * light.x + dy * light.y + light.z)) / Math.sqrt(1 + dx * dx + dy * dy)
          }
          let l = surfaceLight(sun, z, incidence, orbital)
          if (plane && incidence > 0) l *= 1 - smooth(incidence / 0.12) * ringShadow(x, y * model.material.squash, z, plane, light)
          if (fill) l = mix(l, 1, 0.43 * fill)
          intensity[k] = l * (1 + 0.38 * exposure)
        }
        const col = (uv[k] + offset) & (columns - 1)
        const at = 3 * ((uv[k] & -columns) + col)
        const next = col === columns - 1 ? at - 3 * (columns - 1) : at + 3
        // 虚化仅影响轮廓附近，中心地貌仍保留高频细节。
        const edge = (1 - z) * (1 - z),
          strength = 1 - edge * (0.43 + 0.45 * focus)
        const l = intensity[k],
          g = 3 + scatter[k] * strength + (31 + 26 * exposure) * edge * edge
        const p = 4 * k
        out[p] = mix(atlas[at], atlas[next], blend) * l + g
        out[p + 1] = mix(atlas[at + 1], atlas[next + 1], blend) * l + g * (saturn ? 0.83 : 0.97)
        out[p + 2] = mix(atlas[at + 2], atlas[next + 2], blend) * l + g * (saturn ? 0.59 : 0.93)
      }
    }
    surface.upload()
    previousSpin = spin
    previousPitch = pitch
    previousLight = key
    previousModel = model
  }
  const entry = { n, turn, el: surface.el }
  globes.set(key, entry)
  return entry
}

/**
 * 径向纹理保留卡西尼环缝，远近两侧分别计算遮蔽。
 * 为一段环面准备包含亮带与暗缝的纹理。
 * 将环纹的固定结构与随视角变化的投影分开。
 * @param id 天体标识。
 * @param half 环带纹理宽度的一半。
 * @param height 当前画面的有效高度。
 * @returns 可重复采样的环带图像。
 */
function ringTexture(id, half, height) {
  const saturn = id === 'saturn'
  const surface = makeSurface(half * 2, height)
  const random = randomFor(8874)
  const noise = Array.from({ length: 2400 }, () => random() - 0.5)
  const buf = surface.pixels
  for (let y = 0, k = 0; y < height; y++) {
    const dy = y / height
    for (let x = -half; x < half; x++, k += 4) {
      const r = Math.sqrt((x / half) ** 2 + dy * dy) * 2.3
      if (saturn ? r < 1.21 || r > 2.25 : !((r > 1.53 && r < 1.55) || (r > 1.68 && r < 1.7))) continue
      const stripe = noise[Math.floor(r * 850)]
      const brightness =
        130 +
        41 * Math.sin(r * 32) +
        20 * Math.cos(r * 97) +
        16 * Math.sin(288 * r) +
        142 * stripe +
        120 * (random() - 0.5) +
        (random() > 0.89 ? 125 : 0)
      const tint = saturn ? 1 + Math.sin(53 * r) * 0.72 : -0.42
      buf[k] = brightness + 15 * tint
      buf[k + 1] = brightness + 3 * tint
      buf[k + 2] = brightness - 15 * tint
      const gap = (r > 1.91 && r < 1.973) || (r > 1.457 && r < 1.484) || (r > 2.134 && r < 2.15)
      buf[k + 3] = (gap ? 45 : r < 1.38 ? 130 : 247) * (0.87 + random() * 0.25)
    }
  }
  surface.upload()
  return surface.el
}

/**
 * 根据封面展开量和相机俯仰决定环带压缩程度。
 * 保留最小厚度，避免几乎侧视时整道环线消失。
 * @param id 天体标识。
 * @param cover 封面特写权重，全景为零。
 * @param pitch 相机俯仰角，单位弧度。
 * @param front 是否绘制靠近观察者的一半。
 * @returns 椭圆短轴相对长轴的倍率。
 * @example 土星总览采用统一开角
 *   ringTilt("saturn", 0, 0, true)
 *   // ≈ 0.333487
 * @example 封面前缘保留额外高度
 *   ringTilt("saturn", 1, 0, true)
 *   // ≈ 0.164862
 * @example 封面后缘从本体后方经过
 *   ringTilt("saturn", 1, 0, false)
 *   // ≈ 0.093862
 * @example 侧看时保留最小可见厚度
 *   ringTilt("uranus", 0, -0.7, true)
 *   // → 0.04
 */
export function ringTilt(id, cover, pitch, front) {
  const saturn = id === 'saturn'
  // 近景仍允许拖动相机，但需要限制环带的投影高度。
  // 否则远侧环会遮住标题和卡西尼视角入口。
  const view = saturn ? 0.34 - 0.246 * cover + pitch * (0.55 - 0.46 * cover) : 0.26 + pitch * 0.55
  return Math.max(0.04, Math.sin(view) + (saturn && front ? 0.071 * cover : 0))
}

const ringLayers = new Map()
/**
 * 为近侧或远侧环带准备可复用的着色函数。
 * 按天体、前后半环和分辨率固定缓存，两个半环分别接受遮挡。
 * @param id 天体标识。
 * @param front 是否绘制靠近观察者的一半。
 * @param large 是否使用高分辨率环带。
 * @returns 按本帧光照更新环带的方法。
 */
function ringLayer(id, front, large) {
  const key = [id, front, large].join(':')
  if (ringLayers.has(key)) return ringLayers.get(key)
  const saturn = id === 'saturn'
  const width = large && saturn ? 2560 : large ? 1280 : 512
  const height = Math.round(width * 0.145)
  const source = ringTexture(id, width / 2, height)
  const mask = makeSurface(256, 64)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  let soft
  if (large && front) {
    // 侧边到前弧之间用已经过滤好的纹理平滑过渡。
    // 不对整张画布或实时背景施加模糊。
    soft = document.createElement('canvas')
    soft.width = width
    soft.height = height
    const blur = soft.getContext('2d')
    if ('filter' in blur) {
      blur.filter = 'blur(' + width * 0.00155 + 'px)'
      blur.drawImage(source, 0, 0)
      blur.filter = 'none'
    } else {
      const small = document.createElement('canvas')
      small.width = width / 6
      small.height = height / 6
      small.getContext('2d').drawImage(source, 0, 0, small.width, small.height)
      blur.drawImage(small, 0, 0, width, height)
    }
    blur.globalCompositeOperation = 'destination-in'
    const gradient = blur.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, 'transparent')
    gradient.addColorStop(0.35, 'transparent')
    gradient.addColorStop(0.79, 'black')
    blur.fillStyle = gradient
    blur.fillRect(0, 0, width, height)
  }
  let previous
  /**
   * 按环面几何和光源更新颜色及局部虚化。
   * 仅在参数组合改变时重建，静止画面直接复用上次结果。
   * @param plane 行星环的平面和投影参数。
   * @param light 转到局部坐标的光源方向。
   * @param focus 特写时的边缘虚化程度。
   * @returns 着色后的环带画布。
   */
  function shade(plane, light, focus) {
    const signature = [plane.tilt, plane.offset, light.x, light.y, light.z, focus].join(',')
    if (previous === signature) return canvas
    const reach = 2.3 * plane.scale
    for (let i = 0, k = 3; i < 64; i++) {
      const u = ((i + 0.5) / 64) * reach * (front ? 1 : -1)
      const y = plane.offset + u * plane.tilt,
        z = u * plane.cosine
      for (let j = 0; j < 256; j++, k += 4) {
        const x = ((j + 0.5) / 128 - 1) * reach
        mask.pixels[k] = 184 * planetShadow(x, y, z, light)
      }
    }
    mask.upload()
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(source, 0, 0)
    ctx.globalCompositeOperation = 'source-atop'
    if (soft && focus > 0) {
      ctx.globalAlpha = 0.92 * focus
      ctx.drawImage(soft, 0, 0)
      ctx.globalAlpha = 1
    }
    ctx.drawImage(mask.el, 0, 0, width, height)
    previous = signature
    return canvas
  }
  ringLayers.set(key, shade)
  return shade
}

const rand = randomFor(32188)
const flecks = Array.from({ length: 5400 }, (_, i) => {
  const y = rand() * 2 - 1,
    a = rand() * tau,
    r = Math.sqrt(1 - y * y)
  const loose = i % 4 === 0
  return {
    x: r * Math.cos(a),
    y,
    z: r * Math.sin(a),
    size: 0.48 + 1.36 * rand() ** 2,
    strength: 0.22 + 0.77 * rand(),
    loose,
    lift: loose ? 0.008 + 0.108 * rand() ** 2 : 0,
  }
})

/**
 * 把预先采样的微粒投影到表面附近。
 * 粒子亮度沿用局部光源，让表面细节和阴影同步运动。
 * @param ctx 当前图层的二维绘制上下文。
 * @param id 天体标识。
 * @param model 含表面与材质的天体模型。
 * @param r 局部半径。
 * @param spin 沿自转轴的相位。
 * @param pitch 相机俯仰角，单位弧度。
 * @param light 转到局部坐标的光源方向。
 * @param focus 特写时的边缘虚化程度。
 * @param spot 本帧局部指针。移动浮尘，不改纹理中的地形、云层或昼夜边界。
 */
function dust(ctx, id, model, r, spin, pitch, light, focus, spot) {
  if (r < 11 && !spot) return
  const c = Math.cos(spin),
    s = Math.sin(spin),
    p = Math.sin(pitch),
    q = Math.cos(pitch)
  const count = Math.min(flecks.length, Math.floor(r * 14))
  const scale = Math.min(2.1, 0.61 + r * 0.0024),
    alpha = ctx.globalAlpha
  const { base, squash } = model.material
  const highlight = colorFor(
    base.map((v) => v * 0.32 + 186),
    1,
  )
  const rim = colorFor(base, 0.85),
    dark = colorFor(base, 0.38)
  for (let i = 0; i < count; i++) {
    const point = flecks[i]
    const x = point.x * c + point.z * s,
      z = point.z * c - point.x * s
    const y = point.y * q - z * p,
      depth = z * q + point.y * p
    if (depth < 0 && !point.loose) continue
    const shape = model.material.rock ? rockRadius(id, point.x, point.y, point.z) : 1
    const expand = shape * (1 + point.lift)
    const outside = (x * x + y * y) * (1 + point.lift) ** 2 > 1
    if (point.loose && !outside) continue
    const diffuse = clamp(0.5 + 0.5 * (light.x * x + light.y * y + light.z * depth))
    const soft = depth < 0 ? 0.48 : 1
    const dot = point.size * scale * (outside ? 1.09 + 0.48 * focus : 0.76 + depth * 0.43)
    const sx = r * x * expand,
      sy = r * y * squash * expand
    const weight = spot ? influence(spot, sx, sy) : 0
    const amount = weight * (spot?.pull ?? 0)
    // 增亮仍按受光面的强弱分配，黑夜一侧不会被指针照成白昼。
    const size = dot * (1 + weight * 0.75)
    ctx.globalAlpha =
      alpha * Math.min(1, point.strength * soft * (outside ? 0.46 : 1) * (0.27 + 0.65 * diffuse) * (1 + weight * 1.65))
    ctx.fillStyle = outside ? rim : i % 5 ? highlight : dark
    ctx.fillRect(
      sx + (amount ? (spot.x - sx) * amount : 0) - size / 2,
      sy + (amount ? (spot.y - sy) * amount : 0) - size / 2,
      size,
      size,
    )
  }
  ctx.globalAlpha = alpha
}

/**
 * 将页面构图转换成可用于投影与求交的环面参数。
 * 近景会移动环的中心，绘图和投影阴影必须一起应用偏移。
 * @param id 天体标识。
 * @param cover 封面特写权重，全景为零。
 * @param angle 投影旋转角，单位弧度。
 * @param front 是否绘制靠近观察者的一半。
 * @returns 环面倾斜、斜率、偏移和比例。
 * @example 轨道总览中环面穿过行星中心
 *   ringPlane("saturn", 0, 0).offset
 *   // → 0
 * @example 土星特写下移环面
 *   ringPlane("saturn", 1, 0).offset
 *   // → -0.285
 * @example 天王星环不采用土星的特写裁切
 *   ringPlane("uranus", 1, 0).scale
 *   // → 1
 */
export function ringPlane(id, cover, angle, front = true) {
  const saturn = id === 'saturn',
    tilt = ringTilt(id, cover, angle, front)
  const cosine = Math.sqrt(1 - tilt * tilt)
  return {
    /** 土星使用宽环，天王星使用窄环。 */
    saturn,
    /** 行星环短轴投影保留的比例。 */
    tilt,
    /** 计算环面交点时还原纵深。 */
    cosine,
    /** 遮挡射线与环面求交时的斜率。 */
    slope: tilt / cosine,
    /** 封面特写时环面中心的局部位移。 */
    offset: saturn ? -0.285 * cover : 0,
    /** 环带在大特写中的取景修正。 */
    scale: saturn ? 1 - 0.155 * cover : 1,
  }
}

/**
 * 按远侧环、主体和近侧环的顺序合成详情图像。
 * 大幅特写保留细颗粒与投影，转场仍复用相同的姿态参数。
 * @param ctx 当前图层的二维绘制上下文。
 * @param id 天体标识。
 * @param pose 当前图形的投影参数。
 * @param light 转到局部坐标的光源方向。
 * @param orbital 轨道照明在最终亮度中的占比。
 */
export function paintPortrait(ctx, id, pose, light, orbital) {
  const {
    cx,
    cy,
    radius: r,
    rotation,
    pitch,
    cover = 0,
    viewYaw = 0,
    viewPitch = 0,
    opacity = 1,
    lunarDetails = 0,
    lunarExposure = 0,
    focusDepth = 0,
    defocus = 0,
    flybyPlane,
  } = pose
  const model = planetModel(id, 0)
  const { roll, squash, rings, rock } = model.material
  const size = r * (1 - 0.5 * defocus)
  const requested = size < 26 ? 48 : size < 62 ? 112 : size < 126 ? 224 : size < 229 ? 368 : size < 375 ? 576 : rock ? 704 : 960
  // 缓冲只在几种可复用的尺寸之间变化，画面上的半径与投影保持连续。
  const n = Math.min(requested, pose.maxSurface ?? 960)
  const focus = clamp(Math.max(cover, focusDepth, smooth((r - 145) / 360)))
  const globe = globeFor(id, model, n)
  const plane = flybyPlane ?? (rings ? ringPlane(id, cover, pitch + viewPitch) : null)
  const spin = rotation + viewYaw
  const phi = Math.round((pitch + viewPitch - 0.1) * 300) / 300
  globe.turn(model, spin, phi, light, plane, orbital, id === 'moon' ? Number(lunarDetails) : 0, lunarExposure, focus)
  ctx.save()
  ctx.globalAlpha *= opacity
  ctx.translate(cx, cy)
  if (!flybyPlane) ctx.rotate(roll + (id === 'saturn' ? 0.097 * cover : 0))
  // 在轴倾角旋转后取样。特写时环心和球心不同，必须扣除环的平移。
  const spot = contactFor(ctx, r, {
    flatten: squash,
    ring:
      plane && !flybyPlane
        ? (x, y, pad) => {
            const reach = r * plane.scale * (id === 'saturn' ? 2.25 : 1.7)
            return (x / (reach + pad)) ** 2 + ((y - r * plane.offset) / (reach * plane.tilt + pad)) ** 2 <= 1
          }
        : null,
  })
  /**
   * 绘制一次负责遮挡关系的半环。
   * 透视与明暗取自相同的局部光向量。
   * @param front 是否绘制靠近观察者的一半。
   */
  function ring(front) {
    if (!rings || flybyPlane) return
    const half = front ? plane : ringPlane(id, cover, pitch + viewPitch, false)
    const reach = 2.3 * r * half.scale
    const layer = ringLayer(id, front, r > 83)(half, light, front ? focus : 0)
    ctx.save()
    ctx.translate(0, r * half.offset)
    if (!front) {
      ctx.scale(1, -1)
      ctx.globalAlpha *= 0.78
    }
    ctx.drawImage(layer, -reach, -0.35, 2 * reach, reach * half.tilt + 0.36)
    ctx.restore()
    if (spot?.amount) ringGlints(ctx, spot, id, r, half, front, light)
  }
  ring(false)
  const span = rock ? r * 1.25 : r
  ctx.drawImage(globe.el, -span, -span * squash, 2 * span, 2 * span * squash)
  dust(ctx, id, model, r, spin, phi, light, focus, spot)
  ring(true)
  if (spot) paintPulse(ctx, spot, r, model.material.base.join(','))
  ctx.restore()
}

// 环粒来自原始分带模型，按固定种子采样，避免指针移动时重新随机生成。
// 前半环在球面之后画，背半环在球面之前画，环缝和行星投影仍保持可见。
const glints = new Map()
/**
 * 根据实际环面计算局部亮点，始终保留前后半环的绘制顺序。
 * @param ctx 已完成轴倾角变换的画布上下文。
 * @param spot 与环粒处在同一投影平面的接触点。
 * @param id 土星和天王星使用不同的环带分布。
 * @param r 行星本体的半径，不含环宽。
 * @param plane 当前半环的倾角、位置和取景比例。
 * @param front 控制靠近观察者的一侧是否参与此次绘制。
 * @param light 局部光向量，用来减弱行星阴影中的反光。
 */
function ringGlints(ctx, spot, id, r, plane, front, light) {
  if (!glints.has(id)) glints.set(id, ringModel(id, id === 'saturn' ? 5600 : 21000))
  const base = ctx.globalAlpha
  const reach = r * plane.scale
  const size = clamp(r * 0.012, 0.82, 2.05)
  ctx.fillStyle = plane.saturn ? '#fff1c8' : '#ceffff'
  for (const grain of glints.get(id)) {
    if (grain.z >= 0 !== front) continue
    const x = reach * grain.x,
      y = reach * grain.z * plane.tilt + r * plane.offset
    const weight = influence(spot, x, y)
    if (!weight) continue
    const shadow = planetShadow(grain.x, grain.z * plane.tilt, grain.z * plane.cosine, light)
    ctx.globalAlpha = base * weight * (front ? 0.86 : 0.58) * (1 - shadow * 0.78)
    // 只沿环的切线轻轻聚拢。径向保留间隙，不让亮点填平环缝。
    const tx = -grain.z,
      ty = grain.x * plane.tilt
    const slip = (((spot.x - x) * tx + (spot.y - y) * ty) / (tx * tx + ty * ty + 0.01)) * weight * spot.pull
    ctx.fillRect(x + tx * slip - size / 2, y + ty * slip - size / 2, size, size)
  }
  ctx.globalAlpha = base
}
