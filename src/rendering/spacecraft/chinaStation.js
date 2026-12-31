/**
 * 中国空间站三舱 T 字构型。原点在节点舱，天和沿 -Y，问天与梦天分处 X 轴两端。
 * 依据神舟十六号绕飞影像辨认部件关系，仅表现 2022 年节点的三舱主体。
 * 比例服务于分镜，细部略加粗，不表示实测尺寸或当日停靠状态。
 * @see https://www.cmse.gov.cn/dmt/tj/tkyxz/202311/t20231127_54719.html
 * @module rendering/spacecraft/chinaStation
 */
import { surfaces } from './stationSurface.js'

import { white, silver, steel, dark, gold, red, brass, copper, cell, gridMetal } from './materials.js'

const sides = [-1, 1]
const span = 17.45
const axle = -5.65

/**
 * 沿舱轴逐级收放截面。窄段表示法兰、舱间密封圈或连接锥。
 * @param mesh 负责构造两圈之间的筒壁。
 * @param axis 由轴向距离返回对应的三维中心点。
 * @param profile 每行包含位置、半径和上一截面至此处的材质，首行只定位。
 */
function hull({ tube }, axis, profile) {
  for (let i = 1; i < profile.length; i++) {
    const [a, r] = profile[i - 1],
      [b, end, color] = profile[i]
    tube(axis(a), axis(b), r, color, end)
  }
}

/**
 * 三道同心法兰围出有深度的对接通道。
 * 端口分布在不同方向，最深处为暗色舱盖，连接环向外凸出。
 * @param mesh 按环面写入的采样器。
 * @param center 与舱壁连接处的位置。
 * @param normal 与接口平面垂直的单位向量。
 * @param radius 底座的标称半径，同时控制法兰厚度。
 */
function port(mesh, [x, y, z], normal, radius) {
  const at = (t) => [x + normal[0] * radius * t, y + normal[1] * radius * t, z + normal[2] * radius * t]
  hull(mesh, at, [
    [0, 0.95],
    [0.26, 0.97, white],
    [0.35, 1.03, steel],
    [0.46, 1.03, silver],
    [0.5, 0.85, white],
    [0.48, 0.76, gold],
    [0.23, 0.69, dark],
    [0.25, 0, dark],
  ])
}

/**
 * 设备箱分成边框与盖板，错开高度避免两层点云争用同一深度。
 * 近景可看到盖板之间断开的散热条。
 * @param mesh 舱体共用的表面采样器。
 * @param x 安装中心的横坐标。
 * @param y 安装中心的纵坐标。
 * @param z 设备箱的安装深度。
 * @param w 底座宽度，含边框。
 * @param h 底座高度，用于推算散热条数量。
 */
function radiator({ box }, x, y, z, w, h) {
  box([x, y, z], [w, h, 0.22], steel)
  box([x, y, z + 0.14], [w - 0.12, h - 0.12, 0.1], silver)
  const count = Math.max(2, Math.floor(h / 0.28))
  for (let i = 0; i < count; i++) box([x, y + h * ((i + 0.5) / count - 0.5), z + 0.21], [w - 0.18, 0.12, 0.06], white)
}

/**
 * 机械臂各连杆和腕关节共用一条折线，保持肘部与舱壁之间的留空。
 * @param mesh 舱体局部坐标中的构件采样器。
 * @param path 按基座、关节和末端执行器排列的空间位置。
 * @param r 主连杆半径。大小臂复用同一组接头比例。
 */
function arm({ tube, ball }, path, r) {
  for (let i = 0; i < path.length; i++) {
    const a = path[i],
      b = path[i + 1]
    ball(a, r * 1.6, steel)
    tube(a, [a[0], a[1], a[2] + r * 1.6], r * 1.28, silver)
    tube([a[0], a[1], a[2] + r * 1.6], [a[0], a[1], a[2] + r * 1.8], r * 1.23, white, 0.08)
    if (!b) continue
    const along = (t) => a.map((v, k) => v + t * (b[k] - v))
    tube(a, b, r, white)
    for (const t of [0.1, 0.84]) tube(along(t), along(t + 0.06), r * 1.08, steel)
  }
}

/**
 * 天和的小柱段连接节点舱，大柱段连接后端资源区。
 * 舱外扶手跨过若干道接缝，天线、舷窗与喷口分别保留突出或内凹的轮廓。
 */
function tianhe(mesh) {
  const { tube, box, ball } = mesh
  ball([0, 0, 0], 1.95, silver)
  port(mesh, [0, 0, 1.93], [0, 0, 1], 1.21)
  port(mesh, [0, 1.91, 0], [0, 1, 0], 1.11)
  hull(mesh, (d) => [0, -d, 0], [
    [1.35, 1.14],
    [1.83, 1.34, steel],
    [2.05, 1.48, silver],
    [2.16, 1.5, dark],
    [2.4, 1.62, white],
    [5.99, 1.62, white],
    [6.24, 1.68, steel],
    [6.46, 1.68, gold],
    [7.06, 2.13, silver],
    [7.32, 2.13, steel],
    [12.91, 2.13, white],
    [13.12, 2.16, silver],
    [13.38, 2.08, steel],
    [13.55, 1.91, brass],
    [14.39, 1.87, silver],
    [14.74, 1.48, steel],
    [14.78, 0.1, dark],
  ])
  port(mesh, [0, -14.53, 0], [0, -1, 0], 1.22)
  for (const d of [2.9, 5.1, 7.8, 9.58, 11.15, 12.5]) {
    const r = d < 6 ? 1.65 : 2.16
    tube([0, -d, 0], [0, -d - 0.095, 0], r, silver)
  }
  for (const s of sides) {
    tube([s * 1.1, axle, 0], [s * 3.16, axle, 0], 0.23, steel)
    box([s * 1.8, axle, 0], [0.53, 1.14, 1.04], silver)
    tube([s * 1.52, -7.38, 1.58], [s * 1.52, -12.93, 1.58], 0.076, steel)
    for (const y of [-8, -10.1, -12.5]) box([s * 1.51, y, 1.53], [0.36, 0.24, 0.26], gold)
    for (const z of [-0.64, 0.64]) {
      tube([s * 1.17, -14.1, z], [s * 1.44, -14.95, z], 0.15, gold, 0.33)
      tube([s * 1.44, -14.95, z], [s * 1.44, -15, z], 0.33, dark, 0.025)
    }
  }
  // 天和舱壁的姿态标记、舷窗和红色标识也由点组成，随舱体转向。
  port(mesh, [-0.36, -3.53, 1.61], [0, 0, 1], 0.52)
  radiator(mesh, -0.46, -11.68, 2.11, 1.4, 1.77)
  box([0.19, -8.56, 2.15], [1.49, 0.91, 0.1], red)
  box([-0.22, -8.37, 2.23], [0.22, 0.21, 0.06], brass)
  arm(
    mesh,
    [
      [1.25, -11.77, 1.75],
      [2.17, -11.52, 2.61],
      [5.52, -8.46, 3.46],
      [2.24, -5.37, 3.09],
      [1.13, -4.91, 2.23],
    ],
    0.195,
  )
}

/**
 * 问天具有外露的出舱气闸，梦天以方形载荷舱包覆货物气闸。
 * 两舱共享前段密封舱的造型，后段设备、扶手和外部载荷分别布置。
 * @param mesh 与节点舱使用同一坐标系的采样器。
 * @param s 实验舱的延伸方向，负值朝向问天，正值朝向梦天。
 */
function laboratory(mesh, s) {
  const { tube, box, ball } = mesh
  const at = (d) => [d * s, 0, 0]
  hull(mesh, at, [
    [1.39, 1.28],
    [2.02, 1.29, dark],
    [2.13, 1.44, brass],
    [2.36, 1.44, steel],
    [2.89, 2.06, silver],
    [3.2, 2.1, white],
    [3.38, 2.1, steel],
    [9.83, 2.1, white],
    [10.08, 2.14, silver],
    [10.21, 2.01, steel],
    [10.53, 1.59, white],
    [13.38, 1.56, silver],
    [13.59, 1.41, gold],
    [13.79, 1.37, steel],
    [15.55, 1.29, silver],
    [15.92, 1, gold],
    [16.14, 1, steel],
    [16.36, 0.63, white],
    [span, 0.63, silver],
    [span + 0.21, 0.05, steel],
  ])
  for (const d of [4, 5.3, 7.15, 8.58, 9.45, 11.12, 12.88, 14.55, 15.25]) {
    const r = d < 10 ? 2.13 : d < 13 ? 1.61 : 1.37
    tube(at(d), at(d + 0.11), r, d === 11.12 ? steel : silver)
  }
  for (const e of sides) {
    // 舱体纵向导轨有单独的支点，悬空部分不与隔热层混色。
    tube([s * 3.32, e * 1.45, 1.57], [s * 9.88, e * 1.45, 1.57], 0.064, steel)
    for (const d of [3.76, 5.36, 7.26, 9.47]) box([s * d, e * 1.47, 1.58], [0.29, 0.32, 0.19], silver)
    box([s * 14.44, e * 0.88, 1.09], [1.25, 0.46, 0.46], gold)
    tube([s * span, e * 0.28, 0], [s * span, e * 3.88, 0], 0.148, steel)
    tube([s * span, e * 0.97, 0], [s * span, e * 1.38, 0], 0.29, brass)
    tube([s * span, e * 3.4, 0], [s * span, e * 3.83, 0], 0.24, silver)
    tube([s * 15.57, 0.12 * e, 0.95], [s * span, 1.15 * e, 0], 0.098, silver)
  }
  box([s * 5.92, 0.34, 2.12], [0.85, 0.56, 0.12], steel)
  box([s * 5.92, 0.34, 2.21], [0.53, 0.34, 0.09], silver)
  radiator(mesh, s * 8.86, -0.19, 2.08, 1.09, 1.78)
  if (s < 0) {
    port(mesh, [-11.94, 0.17, 1.57], [0, 0, 1], 1.04)
    ball([-9.88, 1.56, 1.54], 0.33, gold)
    arm(
      mesh,
      [
        [-8.36, 1.36, 1.55],
        [-7.4, 1.8, 2.36],
        [-5.5, 2.55, 2.88],
        [-3.54, 1.5, 2.19],
      ],
      0.14,
    )
  } else {
    box([11.9, 0.12, 0], [3.15, 3.73, 3.24], white)
    radiator(mesh, 11.84, 0.15, 1.7, 2.52, 2.65)
    for (const d of [10.87, 11.8, 12.76]) box([d, 2.05, 0.5], [0.55, 0.61, 0.68], steel)
    tube([9.75, -1.44, 0.68], [10.7, -2.35, 0.82], 0.092, silver)
    box([10.68, -2.34, 0.82], [0.75, 0.41, 0.48], gold)
  }
}

/**
 * 双幅柔性电池毯共用中间的伸展桁架。这里的横向为毯宽，纵向为翼展。
 * 外框、栅线和电池片使用同一套采样坐标，转动时没有贴图滑移。
 * @param mesh 该组太阳翼的局部粒子容器。
 * @param short 核心舱采用较短的翼，实验舱使用长翼。
 */
function blanket(mesh, short) {
  const { point, jitter, box, tube } = mesh
  const length = short ? 10.35 : 21.8,
    width = short ? 1.97 : 2.61,
    gap = short ? 0.25 : 0.33
  const columns = short ? 3 : 4,
    rows = short ? 15 : 30
  // 每组电池边缘都有一行连续的栅线，观察角度改变时不会随机缺一整格。
  const across = columns * 7,
    along = rows * 8
  tube([0, 0, 0], [0, length, 0], 0.085, silver)
  for (const sign of sides) {
    for (let j = 0; j < along; j++)
      for (let i = 0; i < across; i++) {
        const u = (i + (i % 7 === 0 ? 0.5 : jitter())) / across,
          v = (j + (j % 8 === 0 ? 0.5 : jitter())) / along
        const column = Math.floor(u * columns),
          row = Math.floor(v * rows)
        const grid = i % 7 === 0 || j % 8 === 0
        // 镀膜各组之间仅有小幅色差，铜色收边不覆盖深蓝色电池面。
        const shade = grid ? gridMetal : cell + ((row * 7 + column * 5 + Math.floor(row / 5)) % 4)
        point(sign * (gap + u * width), v * length, 0, 0, 0, 1, shade)
      }
    for (const x of [gap, gap + width]) tube([sign * x, 0, 0], [sign * x, length, 0], 0.058, copper)
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      box(
        [sign * (gap + width / 2), v * length, 0],
        [width + 0.12, v === 0 || v === 1 ? 0.18 : 0.092, 0.11],
        v === 0 || v === 1 ? brass : silver,
      )
    }
  }
  box([0, 0, 0], [2 * (width + gap), 0.24, 0.28], steel)
}

/**
 * 从固定结构到每一片可动翼分别登记，避免重播时重新离散化。
 * 固定结构和两种翼毯只各生成一次。各实例共用粒子，变换保持独立。
 * @returns 连续粒子记录以及七个可投影的分组。
 */
export function buildStation() {
  const mesh = surfaces()
  mesh.group([null], () => {
    tianhe(mesh)
    for (const s of sides) laboratory(mesh, s)
  })
  const outer = sides.flatMap((side) =>
    sides.map((direction) => ({
      x: span * side,
      y: 3.79 * direction,
      direction,
      short: false,
    })),
  )
  const inner = sides.map((direction) => ({ x: 3.04 * direction, y: axle, direction, short: true }))
  mesh.group(outer, () => blanket(mesh, false))
  mesh.group(inner, () => blanket(mesh, true))
  return mesh.finish()
}
