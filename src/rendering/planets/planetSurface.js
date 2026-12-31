/**
 * 天体的固有颜色和基础几何。
 * 贴图读取、解码结果与生成后的点云分开缓存，不把相机参数写入模型。
 * 有些任务只使用示意岩体，因此材质表可以包含档案目录之外的标识。
 * @module rendering/planets/planetSurface
 * @see [eclipse.js](../particles/eclipse.js) 调用入口 · randomFor
 * @see [archivePortrait.js](./archivePortrait.js) 调用入口 · planetModel、randomFor、surfaceColor、colorFor 等
 * @see [planetMaterial.js](./planetMaterial.js) 调用入口 · planetModel、colorFor、randomFor
 */
import { clamp, mix } from '../../utils/interpolation.js'

const tau = Math.PI * 2
const goldenAngle = Math.PI * (3 - Math.sqrt(5))
const maps = new Map()
const downloads = new Map()
const models = new Map()

/**
 * 独立于观察方向的材质参数，档案图和轨道图据此取得同一外观。
 * @typedef {object} SurfaceMaterial
 * @property {string} [file] 本地等距经纬贴图文件名。
 * @property {string} [clouds] 与地表独立的云量贴图。
 * @property {number} center 默认朝向对应的纹理经度偏移。
 * @property {number[]} base 图像未就绪时使用的基础颜色。
 * @property {number} roll 旋转轴在画面上的倾斜方向。
 * @property {number} squash 沿极轴的相对压缩系数。
 * @property {boolean} [rings] 是否生成环带与球面间的相互遮挡。
 * @property {boolean} [rock] 是否使用具有凹凸轮廓的网格。
 */
/** @type {Record<string,SurfaceMaterial>} */
const materials = {
  sun: { file: 'sun.jpg', center: 0.54, base: [222, 130, 51], roll: 0, squash: 1 },
  mercury: { file: 'mercury.jpg', center: 0.57, base: [134, 131, 127], roll: 0.01, squash: 1 },
  venus: { file: 'venusAtmosphere.jpg', center: 0.51, base: [204, 183, 133], roll: 0, squash: 1 },
  earth: { file: 'earthDaymap.jpg', center: 0.38, base: [54, 101, 163], roll: 0.14, squash: 1, clouds: 'earthClouds.jpg' },
  mars: { file: 'mars.jpg', center: 0.37, base: [172, 103, 77], roll: 0.16, squash: 0.996 },
  jupiter: { file: 'jupiter.jpg', center: 0.38, base: [181, 154, 125], roll: 0.04, squash: 0.94 },
  saturn: { file: 'saturn.jpg', center: 0.54, base: [191, 167, 126], roll: -0.25, squash: 0.9, rings: true },
  uranus: { file: 'uranus.png', center: 0.5, base: [143, 189, 189], roll: -1.1, squash: 0.98, rings: true },
  neptune: { file: 'neptune.jpg', center: 0.54, base: [111, 155, 187], roll: 0.2, squash: 0.98 },
  moon: { file: 'moon.jpg', center: 0.5, base: [126, 124, 121], roll: 0.02, squash: 1 },
  pluto: { center: 0.5, base: [182, 152, 133], roll: 0.1, squash: 0.997 },
  ho3: { rock: true, center: 0.5, base: [134, 130, 128], roll: -0.24, squash: 0.83 },
  phobos: { rock: true, center: 0.5, base: [121, 108, 97], roll: 0.15, squash: 0.8 },
  europa: { center: 0.5, base: [195, 179, 150], roll: 0.08, squash: 1 },
  titan: { center: 0.5, base: [201, 153, 83], roll: 0.05, squash: 1 },
  miranda: { center: 0.5, base: [157, 157, 170], roll: -0.09, squash: 0.98 },
  triton: { center: 0.5, base: [175, 163, 155], roll: 0.04, squash: 1 },
}

/**
 * 判断对象是否拥有独立的球面或岩体材质。
 * 星系等没有条目的对象由通用点云路径处理。
 * @param id 天体标识。
 * @returns 能否使用行星绘制流程。
 * @example 地球需要加载地表材质
 *   hasPlanetMaterial("earth")
 *   // → true
 * @example 卫星与主星可以使用相同管线
 *   hasPlanetMaterial("titan")
 *   // → true
 * @example 星系另由星盘绘制函数处理
 *   hasPlanetMaterial("andromeda")
 *   // → false
 */
export const hasPlanetMaterial = (id) => Object.prototype.hasOwnProperty.call(materials, id)

/**
 * 按资源文件名合并重复的贴图读取请求。
 * 多个画布同时需要同一地表时只解码一次，失败时保留生成纹理。
 * @param file 本地纹理文件名。
 * @returns 该文件共享的异步读取任务。
 */
function loadMap(file) {
  if (!downloads.has(file)) {
    downloads.set(
      file,
      (async () => {
        try {
          const image = new Image()
          image.src = new URL(`../../assets/images/${file}`, import.meta.url).href
          await image.decode()
          const canvas = document.createElement('canvas')
          canvas.width = Math.min(768, image.naturalWidth)
          canvas.height = Math.round((canvas.width * image.naturalHeight) / image.naturalWidth)
          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
          maps.set(file, {
            pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
            width: canvas.width,
            height: canvas.height,
          })
        } catch {
          // 贴图无法解码时继续显示程序生成的表面。
        }
      })(),
    )
  }
  return downloads.get(file)
}

/**
 * 加载所选天体的地表和可选云层。
 * 无需贴图的天体也返回已完成的异步任务，调用方可统一刷新。
 * @param id 天体标识。
 * @returns 全部所需贴图处理完毕的 Promise。
 */
export function loadPlanetMaps(id) {
  const material = materials[id]
  if (!material) return Promise.resolve()
  return Promise.all([material.file, material.clouds].filter(Boolean).map(loadMap))
}

/**
 * 从经纬纹理中读取一个采样点。
 * 用行宽和四通道步长计算偏移，颜色处理留给材质函数。
 * @param map 颜色贴图及其像素数据。
 * @param u 经度对应的横向纹理坐标。
 * @param v 纬度对应的纵向纹理坐标。
 * @returns 红绿蓝三个通道的值。
 */
function sample(map, u, v) {
  const row = Math.min(map.height - 1, Math.floor(v * map.height))
  const col = Math.floor((((u % 1) + 1) % 1) * map.width)
  const i = 4 * (row * map.width + col)
  return [map.pixels[i], map.pixels[i + 1], map.pixels[i + 2]]
}

/**
 * 为无贴图的天体生成与地形特征对应的表面色。
 * 空间变化绑定在经纬度上，因此裂纹、冰层和岩面随天体旋转。
 * @param id 天体标识。
 * @param u 经度对应的横向纹理坐标。
 * @param v 纬度对应的纵向纹理坐标。
 * @param base 材质的基础颜色。
 * @returns 叠加示意地形后的颜色。
 */
function illustrativeSurface(id, u, v, base) {
  const x = u * tau,
    y = v * Math.PI
  const terrain =
    Math.sin(x * 9 + y * 15 + Math.cos(x * 3 - y * 6) * 1.9) * Math.sin(y * 21 - x * 2) * 0.55 +
    Math.cos(x * 31 + y * 5) * Math.sin(y * 36 - x * 49) * 0.36
  /**
   * 在同一基色上改变所有通道的明暗。
   * 以局部地形扰动参数控制每个样本的亮度。
   * @param color 当前部件的颜色。
   * @param amount 各颜色通道共享的亮度增量。
   * @returns 调整后的色彩分量。
   */
  const brighten = (color, amount) => color.map((channel) => channel + amount)
  if (id === 'europa') {
    const bend = Math.sin(x * 4 + y * 5) * 0.7
    const fracture = Math.min(Math.abs(Math.sin(y * 15 + x * 2 + bend)), Math.abs(Math.sin(y * 17 - x * 4 + bend)))
    return brighten(fracture < 0.18 ? [151, 101, 73] : base, terrain * 24)
  }
  if (id === 'titan') {
    const haze = Math.sin(y * 7 + Math.sin(x * 2) * 0.17) * 9
    return brighten(base, haze + terrain * 7)
  }
  if (id === 'triton') {
    const polar = clamp((v - 0.53) * 3.2)
    return brighten(
      base.map((c, i) => mix(c, [205, 168, 151][i], polar)),
      terrain * 24,
    )
  }
  if (id === 'miranda') return brighten(base, terrain * 37 + Math.sin(x * 7 + y * 17) * 12)
  if (id === 'ho3') return brighten(base, terrain * 68 + Math.sin(x * 3 + y * 7) * 22)
  if (id === 'pluto') {
    const patch = Math.exp(-((u - 0.46) ** 2 + (v - 0.53) ** 2) * 74) + Math.exp(-((u - 0.54) ** 2 + (v - 0.5) ** 2) * 91)
    return brighten(base, terrain * 38 + clamp(patch) * 64 - 35 * Math.sin(8 * y + Math.cos(x * 3)))
  }
  if (id === 'phobos') return brighten(base, terrain * 51 + Math.sin(x * 4 - y * 5) * 18)
  return base
}

/**
 * 组合贴图、云量与各天体的颜色修正。
 * 地球云层覆盖地表，气态行星沿用各自的云带与风暴细节。
 * @param id 天体标识。
 * @param material 所属天体的材质配置。
 * @param map 颜色贴图及其像素数据。
 * @param cloudMap 可选的云层纹理。
 * @param u 经度对应的横向纹理坐标。
 * @param v 纬度对应的纵向纹理坐标。
 * @returns 尚未乘入当前光照的表面基色。
 */
export function surfaceColor(id, material, map, cloudMap, u, v) {
  if (!map) return illustrativeSurface(id, u, v, material.base)
  let [r, g, b] = sample(map, u, v)
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b
  if (id === 'moon') {
    const around =
      (sample(map, u - 0.005, v)[0] +
        sample(map, u + 0.005, v)[0] +
        sample(map, u, Math.max(0, v - 0.008))[0] +
        sample(map, u, Math.min(1, v + 0.008))[0]) /
      4
    const contrast = 125 + (light - 125) * 1.24 + clamp(light - around, -36, 36) * 0.68
    return [contrast + 3, contrast + 1, contrast - 2]
  }
  if (id === 'mercury') return [mix(light, r, 0.29), mix(light, g, 0.29), mix(light, b, 0.29)]
  if (id === 'venus') {
    // 金星可见光云层偏象牙色，压低雷达假彩色图像的饱和度。
    const cloud = (light - 132) * 0.4
    return [218 + cloud, 201 + cloud * 0.96, 164 + cloud * 0.84]
  }
  if (id === 'earth') {
    const cloud = cloudMap ? sample(cloudMap, u, v)[0] / 255 : 0
    const cover = clamp((cloud - 0.24) * 1.22)
    return [mix(r, 232, cover), mix(g, 239, cover), mix(b, 247, cover)]
  }
  if (id === 'mars') {
    const cap = clamp((Math.abs(v - 0.5) - 0.45) / 0.046)
    return [
      mix(mix(light, r, 0.86), 229, cap * 0.52),
      mix(mix(light, g, 0.86), 218, cap * 0.52),
      mix(mix(light, b, 0.86), 207, cap * 0.52),
    ]
  }
  if (id === 'jupiter') {
    const spot = Math.exp(-(((u - 0.366) / 0.055) ** 2 + ((v - 0.605) / 0.021) ** 2)) * 0.73
    return [mix(r, 187, spot), mix(g, 102, spot), mix(b, 72, spot)]
  }
  if (id === 'uranus') {
    const streak = (light - 125) * 0.36
    const polar = clamp((v - 0.67) * 2.1) * 11
    return [134 + streak + polar, 185 + streak + polar, 186 + streak + polar]
  }
  if (id === 'neptune') {
    // 保留旅行者号合成图的纹理，将偏蓝的色调映射到蓝绿色。
    const structure = (light - 62) * 0.78
    return [100 + structure, 146 + structure, 174 + structure * 0.94]
  }
  if (id === 'saturn') return [mix(r, 205, 0.15), mix(g, 180, 0.15), mix(b, 137, 0.15)]
  return [r, g, b]
}

/**
 * 为单个采样过程建立独立的确定性数列。
 * 相同初始种子会复现粒子位置，页面切换不影响其它数列。
 * @param seed 生成固定样本的初始种子。
 * @returns 每次产生一个单位区间数值的函数。
 */
export function randomFor(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

/**
 * 为土星或天王星生成环粒子。
 * 按天体选择环的半径范围和密度，其余天体直接使用空数组。
 * @param id 天体标识。
 * @param count 本层的目标粒子数。
 * @returns 环面上的局部采样点。
 */
export function ringModel(id, count) {
  if (id !== 'saturn' && id !== 'uranus') return []
  const rand = randomFor(id === 'saturn' ? 2603 : 5159)
  const narrow = id === 'uranus'
  const bands = narrow
    ? [
        [1.53, 1.55],
        [1.68, 1.7],
      ]
    : [
        [1.26, 1.47],
        [1.51, 1.85],
        [1.91, 2.25],
      ]
  const colors = narrow
    ? [
        [139, 158, 158],
        [125, 146, 151],
      ]
    : [
        [172, 144, 117],
        [196, 172, 136],
        [172, 152, 132],
        [224, 201, 163],
      ]
  const rings = []
  const total = Math.round(count * (narrow ? 0.045 : 0.53))
  for (let i = 0; i < total; i++) {
    const [inner, outer] = bands[i % bands.length]
    const radius = mix(inner, outer, rand())
    const theta = i * goldenAngle + rand() * 0.022
    const x = radius * Math.cos(theta),
      z = radius * Math.sin(theta)
    const color = colors[Math.floor((radius * 115 + rand()) % colors.length)]
    rings.push({ x, z, color })
  }
  return rings
}

/**
 * 根据球面方向求不规则岩体的轮廓倍率。
 * 火卫一与小行星使用不同的扰动频率，规则天体保持单位半径。
 * @param id 天体标识。
 * @param x 球面采样方向的横向分量。
 * @param y 球面采样方向的纵向分量。
 * @param z 球面采样方向的深度分量。
 * @returns 当前方向的局部半径。
 * @example 球形天体不扰动单位半径
 *   rockRadius("earth", 1, 0, 0)
 *   // → 1
 * @example 火卫一保留不规则轮廓
 *   rockRadius("phobos", 1, 0, 0)
 *   // ≈ 1.108829
 * @example 小行星在同一方向有另一套轮廓
 *   rockRadius("ho3", 1, 0, 0)
 *   // ≈ 0.827104
 */
export function rockRadius(id, x, y, z) {
  if (id === 'ho3') return 1 + 0.17 * Math.sin(5 * x + 2 * z) * Math.cos(4 * y) + 0.07 * Math.sin(7 * z - 3 * x)
  if (id === 'phobos') return 1 + 0.11 * Math.sin(8 * x + 3 * y) * Math.cos(6 * z - 2 * y)
  return 1
}

/**
 * 依据黄金角在球面分布颗粒并附着材质颜色。
 * 缓存同时检查贴图引用，真实地表到达后自动替换初始模型。
 * @param id 天体标识。
 * @param count 本层的目标粒子数。
 * @returns 球面与环带共用的模型数据。
 */
export function planetModel(id, count) {
  const material = materials[id]
  const map = maps.get(material.file)
  const clouds = maps.get(material.clouds)
  const key = id + ':' + count
  const cached = models.get(key)
  if (cached && cached.map === map && cached.clouds === clouds) return cached
  const points = []
  const rand = randomFor(2401)
  const spacing = Math.sqrt((4 * Math.PI) / count)
  for (let i = 0; i < count; i++) {
    const y = clamp(1 - (2 * (i + 0.5)) / count + (rand() - 0.5) * spacing * 0.49, -1, 1)
    const circle = Math.sqrt(1 - y * y)
    const angle = i * goldenAngle + ((rand() - 0.5) * spacing * 0.47) / Math.max(0.19, circle)
    const x = circle * Math.cos(angle),
      z = circle * Math.sin(angle)
    const u = (material.center + 0.25 + 0.55 / tau - Math.atan2(z, x) / tau + 2) % 1
    const v = 0.5 + Math.asin(y) / Math.PI
    const rgb = surfaceColor(id, material, map, clouds, u, v)
    const irregular = rockRadius(id, x, y, z)
    points.push({ x: x * irregular, y: y * irregular, z: z * irregular, rgb })
  }
  const model = { material, map, clouds, points, rings: material.rings ? ringModel(id, count) : [] }
  models.set(key, model)
  return model
}

const paintCache = new Map()
/**
 * 将粒子基色与亮度合成为画布颜色。
 * 复用相同颜色组合，减少逐点构造样式字符串的开销。
 * @param rgb 三通道表面基色。
 * @param lighting 投影后的亮度乘数。
 * @returns 可用于填充的颜色值。
 * @example 低照度保留原色的相对比例
 *   colorFor([100, 80, 60], 0.4)
 *   // → "rgb(40 32 24)"
 * @example 相近的色值共用一个色阶
 *   colorFor([101, 81, 61], 1)
 *   // → "rgb(100 80 60)"
 * @example 无光照时三个通道归零
 *   colorFor([120, 105, 96], 0)
 *   // → "rgb(0 0 0)"
 */
export function colorFor(rgb, lighting) {
  const r = Math.round(clamp(rgb[0] * lighting, 0, 255) / 4) * 4
  const g = Math.round(clamp(rgb[1] * lighting, 0, 255) / 4) * 4
  const b = Math.round(clamp(rgb[2] * lighting, 0, 255) / 4) * 4
  const key = (r << 18) | (g << 9) | b
  if (!paintCache.has(key)) paintCache.set(key, 'rgb(' + r + ' ' + g + ' ' + b + ')')
  return paintCache.get(key)
}
