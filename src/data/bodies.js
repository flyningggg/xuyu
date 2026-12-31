/**
 * 物理参数和轨道展示配置。
 * 前九项固定为太阳和八颗行星，与控制坞的次序一致。
 * 日心半长轴缺失的对象不能直接套用行星轨道的距离公式。
 * @module data/bodies
 * @see [SolarView.vue](../views/SolarView.vue) 调用入口 · solar
 */
/**
 * 数值依次为平均半径 (km)、质量 (kg)、重力 (m/s²)、恒星公转周期 (天)、日心轨道半长轴 (AU)。
 * 卫星参数源自 JPL 的物理参数和轨道根数表。用 GM/G 估质量，用 GM/R² 估平均重力。
 * 非球形天体各处的引力不同，展示值仅用于数量级比较。
 * 档案和路由共享的原始天体记录，数值为空表示不适用或没有可比资料。
 * @typedef {object} Body
 * @property {string} id 用于路由、模型和观测说明的稳定标识。
 * @property {string} name 界面和辅助阅读使用的中文名称。
 * @property {string} en 搜索索引包含的英文名称。
 * @property {string} type 档案筛选类别。
 * @property {string} color 图例与小型标记的基础颜色。
 * @property {number|null} radius 以千米表示的平均半径，星盘另见 disks。
 * @property {number|null} mass 质量，单位千克。
 * @property {number|null} gravity 近表面重力加速度，单位米每二次方秒。
 * @property {number|null} period 围绕中心天体的公转周期，单位天。
 * @property {number|null} au 以天文单位表示的日心轨道半长轴。
 * @property {string} description 档案的简短观察说明。
 */
/** @type {Body[]} */
export const bodies = [
  [
    'sun',
    '太阳',
    'SUN',
    '恒星',
    '#b17b38',
    695700,
    1.989e30,
    274,
    null,
    null,
    '照亮地球的阳光，也照亮了海王星。它们都绕着这颗恒星运行。',
  ],
  [
    'mercury',
    '水星',
    'MERCURY',
    '行星',
    '#777e88',
    2439.7,
    3.3e23,
    3.7,
    87.97,
    0.387,
    '离太阳最近的水星，绕太阳一圈只用约 88 个地球日。',
  ],
  [
    'venus',
    '金星',
    'VENUS',
    '行星',
    '#ac835b',
    6051.8,
    4.87e24,
    8.87,
    224.7,
    0.723,
    '它和地球几乎一样大，厚厚的云层却把地表藏了起来。',
  ],
  [
    'earth',
    '地球',
    'EARTH',
    '行星',
    '#2357b5',
    6371,
    5.97e24,
    9.81,
    365.26,
    1,
    '从太阳向外数，第三颗就是地球。我们随它绕太阳一圈，便过了一年。',
  ],
  [
    'mars',
    '火星',
    'MARS',
    '行星',
    '#a46146',
    3389.5,
    6.42e23,
    3.71,
    686.98,
    1.524,
    '从这里望去，红色的尘土之间，南北两极各有一抹白。',
  ],
  [
    'jupiter',
    '木星',
    'JUPITER',
    '行星',
    '#ae825d',
    69911,
    1.9e27,
    24.79,
    4332.59,
    5.203,
    '沿着云带找一找。那块红斑，是木星上一场巨大的风暴。',
  ],
  [
    'saturn',
    '土星',
    'SATURN',
    '行星',
    '#a88c58',
    58232,
    5.68e26,
    10.44,
    10759.22,
    9.537,
    '远看连成一片的光环，其实由无数冰粒和岩屑组成。',
  ],
  [
    'uranus',
    '天王星',
    'URANUS',
    '行星',
    '#528f9d',
    25362,
    8.68e25,
    8.69,
    30688.5,
    19.19,
    '细环几乎竖了起来。这颗行星侧躺着绕太阳运行。',
  ],
  [
    'neptune',
    '海王星',
    'NEPTUNE',
    '行星',
    '#465bab',
    24622,
    1.02e26,
    11.15,
    60182,
    30.07,
    '在最外侧的行星轨道上，海王星的一年相当于地球的约 165 年。',
  ],
  [
    'moon',
    '月球',
    'MOON',
    '卫星',
    '#717f90',
    1737.4,
    7.34e22,
    1.62,
    27.32,
    null,
    '从地球仰望，我们总能看见月球相近的一面。转过去看看背面吧。',
  ],
  [
    'phobos',
    '火卫一',
    'PHOBOS',
    '卫星',
    '#7d7167',
    11.08,
    1.062e16,
    0.00577,
    0.3187,
    null,
    '火星还没转完一圈，火卫一已经绕它跑了好几圈。',
  ],
  [
    'europa',
    '木卫二',
    'EUROPA',
    '卫星',
    '#bbab90',
    1560.8,
    4.8e22,
    1.315,
    3.551,
    null,
    '冰面布满交错的裂纹。冰壳下面，可能藏着一片海洋。',
  ],
  [
    'titan',
    '土卫六',
    'TITAN',
    '卫星',
    '#be8c41',
    2574.76,
    1.345e23,
    1.354,
    15.945,
    null,
    '穿过橙色的雾，地面上也有河流和湖泊，里面流淌着液态烃。',
  ],
  [
    'miranda',
    '天卫五',
    'MIRANDA',
    '卫星',
    '#9c9ca7',
    235.8,
    6.44e19,
    0.0773,
    1.4135,
    null,
    '峡谷、山脊和平原紧挨在一起，拼出了这颗小卫星的表面。',
  ],
  [
    'triton',
    '海卫一',
    'TRITON',
    '卫星',
    '#b4a69d',
    1352.6,
    2.14e22,
    0.781,
    5.8792,
    null,
    '沿海王星自转的方向看去，海卫一正向相反的方向绕行。',
  ],
  [
    'milky-way',
    '银河系',
    'MILKY WAY',
    '星系',
    '#3867bb',
    null,
    null,
    null,
    null,
    null,
    '从地球看，它是一条横贯夜空的光带。拉远后，才能看清我们所在的星盘。',
  ],
  [
    'andromeda',
    '仙女座星系',
    'ANDROMEDA',
    '星系',
    '#626ac2',
    null,
    null,
    null,
    null,
    null,
    '我们今天看见的，是这座星系约 250 万年前的模样。',
  ],
].map(([id, name, en, type, color, radius, mass, gravity, period, au, description]) => ({
  id,
  name,
  en,
  type,
  color,
  radius,
  mass,
  gravity,
  period,
  au,
  description,
}))
export const solar = bodies.slice(0, 9)

/**
 * 卫星间距与尺寸按画面可读性放大，档案和比较仍使用上面的物理数据。
 * 母行星坐标中的示意轨道，所有长度均以屏幕上的母星半径为单位。
 * @typedef {object} SatelliteOrbit
 * @property {string} id 卫星在档案中的编号。
 * @property {number} distance 母星中心到卫星中心的相对距离。
 * @property {number} radius 卫星相对显示半径。
 * @property {number} rate 相对于场景时钟的速度，负数表示逆行。
 * @property {number} phase 初始位置对应的弧度。
 */
/** @type {Record<string,SatelliteOrbit>} */
export const satelliteScenes = {
  earth: { id: 'moon', distance: 2.04, radius: 0.19, rate: 1, phase: -0.28 },
  mars: { id: 'phobos', distance: 1.85, radius: 0.12, rate: 1.5, phase: -0.45 },
  jupiter: { id: 'europa', distance: 2.3, radius: 0.16, rate: 1.17, phase: -0.22 },
  saturn: { id: 'titan', distance: 3.04, radius: 0.22, rate: 0.82, phase: -0.4 },
  uranus: { id: 'miranda', distance: 2.13, radius: 0.13, rate: 1.12, phase: -0.24 },
  neptune: { id: 'triton', distance: 2.08, radius: 0.18, rate: -0.91, phase: -0.21 },
}

// 反向索引让卫星可以从任一入口返回正确的行星近景。
export const hosts = Object.fromEntries(Object.entries(satelliteScenes).map(([host, moon]) => [moon.id, host]))

/**
 * 按稳定的英文标识查找天体。
 * 查不到时保留空值，由入口决定展示缺失提示还是恢复默认天体。
 * @param id 天体标识。
 * @returns {Body|undefined} 目录中的原始天体记录。
 */
export const find = (id) => bodies.find((b) => b.id === id)
