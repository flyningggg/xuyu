/**
 * 从无线电卫星到载人飞船。轨道上主体较小，优先保留外轮廓和明暗分区。
 * 尖细的天线使用带直径的实体，避免缩小到几十像素后完全消失。
 * @module rendering/spacecraft/orbitalCraft
 */
import { sides, tau, stack, rods, dish, wings, port, badge, bell, face } from './craftParts.js'
import { white, silver, steel, dark, gold, red, brass, copper, cell, black, chrome } from './materials.js'

/**
 * 两对长短不同的鞭状天线根部各有一段较粗的套管。
 * 俯仰和偏航取自轨道分镜，四根天线在三维空间内错开。
 * @param m 固定的卫星主体。
 * @param r 星体半径。
 */
function whips(m, r) {
  // s 决定左右方向，k 选择长短天线。不同的深度能在偏航时分开尾端。
  for (const s of sides)
    for (const k of sides) {
      const x = s * (k < 0 ? 0.33 : 0.82),
        z = k * (k < 0 ? 0.86 : 0.32)
      const a = [r * x, -r * 0.38, r * z],
        b = [x * 16, k < 0 ? -22 : -19, z * 15]
      m.tube(a, b, 0.23, dark, 0.14)
      m.ball(a, 0.71, steel)
      m.tube(
        a,
        a.map((v, i) => v * 0.83 + b[i] * 0.17),
        0.47,
        chrome,
        0.28,
      )
    }
}

/**
 * 两半球壳沿赤道法兰连接，螺栓沿同一圆周排列。
 * 金属反光随姿态转动，序幕缩小后保留暗色赤道线和四根天线。
 * @param m 序幕和轨道镜头可共用的卫星点云。
 */
export function sputnik(m) {
  m.group([null], () => {
    m.ball([0, 0, 0], 7.7, chrome)
    m.tube([0, -0.29, 0], [0, 0.29, 0], 7.82, steel)
    for (let i = 0; i < 24; i++) m.ball([7.85 * Math.cos((i * tau) / 24), 0, 7.85 * Math.sin((i * tau) / 24)], 0.235, silver)
    whips(m, 7.7)
  })
}

/**
 * 东方红一号外壳分六圈，每圈十二块。端面收拢，腰部保留钝棱。
 * 分面法线使这颗卫星在同一轨道上仍然能与光滑的金属球区分开。
 * @param m 共用轨道相机的卫星采样器。
 */
export function dongfang(m) {
  m.group([null], () => {
    /**
     * 由纬圈和经线的编号计算外壳顶点，分数索引可求面片中心方向。
     * @param j 零到六分别从南极走到北极。
     * @param i 经线按十二等分排列，首尾两条重合。
     */
    const ring = (j, i) => {
      const a = ((i + 0.5) * tau) / 12,
        t = ((j - 3) * Math.PI) / 6,
        r = 8.55 * Math.cos(t)
      return [r * Math.sin(a), 8.22 * Math.sin(t), r * Math.cos(a)]
    }
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 12; i++) {
        const a = ring(j, i),
          b = ring(j, i + 1),
          c = ring(j + 1, i),
          d = ring(j + 1, i + 1)
        // 上下两半用相同的朝外参考方向，避免赤道另一侧的面被剔除。
        const normal = ring(j + 0.5, i + 0.5)
        const tint = [white, chrome, silver, chrome][(i + j) % 4]
        face(m, a, b, c, tint, normal)
        face(m, b, c, d, tint, normal)
        m.tube(a, c, 0.11, steel)
        if (j > 0) m.tube(a, b, j === 3 ? 0.29 : 0.11, j === 3 ? dark : steel)
      }
    m.tube([0, 7.81, 0], [0, 8.44, 0], 1.54, brass, 0.8)
    whips(m, 8.32)
  })
}

/**
 * 东方一号的球形返回舱下接锥台，束带经过中部连接环。
 * 球心偏向前端，直径较大的舷窗位于镜头一侧。
 * @param m 载人绕地任务的采样器。
 */
export function vostok(m) {
  m.group([null], () => {
    m.ball([0, 6, 0], 7, chrome)
    port(m, 1, 6, 6.64, 3.5)
    stack(m, [
      [-13, 0, dark],
      [-12.95, 4.1, copper],
      [-11.9, 6.6, white],
      [-8, 7.4, steel],
      [-7.48, 7.42, silver],
      [-1.5, 4.9, brass],
      [0.2, 4.86],
    ])
    // 依照同一组方位角布置气瓶和束带，倾斜时各连接点仍落在法兰上。
    for (let i = 0; i < 10; i++) {
      const x = Math.sin((tau * i) / 10),
        z = Math.cos((tau * i) / 10)
      rods(
        m,
        [
          [x * 7.29, -8, z * 7.29],
          [x * 5, -0.3, z * 5],
          [x * 6.6, 3.68, z * 6.6],
        ],
        0.2,
        steel,
      )
      m.ball([x * 5.1, -1.1, z * 5.1], 1.08, brass)
    }
    for (const s of sides) m.tube([s * 6.8, -9, 0], [s * 11.5, 10, -3], 0.16, dark)
    bell(m, 0, -12.8, 0, 1.55)
  })
}

/**
 * 神舟一号和五号共用三舱骨架。仪器端依任务选用不同的附件组合。
 * 将返回舱的底部防热层与推进舱贴合，侧面留出一条可见的深色密封带。
 * @param m 表面采样器。
 * @see https://www.cmse.gov.cn/fxrw/szwh/jchg_193/200809/t20080917_23557.html
 * @param prototype 是否采用试验飞船的前端外形。
 */
export function shenzhou(m, prototype = false) {
  m.group([null], () => {
    // 推进舱底环、四台发动机、管路和周向加强框。
    stack(m, [
      [-13.5, 0, dark],
      [-13.47, 4.75, steel],
      [-13.04, 4.83, white],
      [-12.1, 4.85, silver],
      [-11.8, 4.77, white],
      [-7, 4.77, brass],
      [-6.63, 4.8, chrome],
      [-5.54, 4.33, dark],
      [-5.1, 4.35],
    ])
    // 四个喷管分布在横截面四角，底座半径需小于最外一圈的半径。
    for (const s of sides) for (const k of sides) bell(m, s * 1.62, -13.42, k * 1.62, 1.12)
    for (let i = 0; i < 24; i++) {
      const x = 4.78 * Math.cos((i * tau) / 24),
        z = 4.78 * Math.sin((i * tau) / 24)
      m.tube([x, -12, z], [x, -7, z], 0.091, i % 6 === 0 ? gold : silver)
      if (i % 6 === 0) m.box([x, -11.63, z], [0.87, 0.76, 0.85], steel)
    }
    // 返回舱从宽底向舱顶分段收窄，保留浅金色包覆层和外凸舷窗。
    stack(m, [
      [-5.13, 4.38, black],
      [-4.65, 4.4, copper],
      [-4.33, 4.15, gold],
      [-2.24, 3.96, brass],
      [-0.36, 3.44, gold],
      [0.65, 2.77, chrome],
      [1.06, 2.19, dark],
      [1.44, 2.21],
    ])
    port(m, 0.16, -1.53, 3.85, 0.91)
    for (const s of sides) {
      m.box([s * 2.68, -2.74, 2.99], [0.61, 1.08, 0.47], steel)
      rods(
        m,
        [
          [s * 3.33, -4.91, 2.11],
          [s * 3.59, -2.4, 1.89],
          [s * 2.1, 0.5, 1.85],
        ],
        0.13,
        copper,
      )
    }
    // 轨道舱上、下缘均有独立的环箍，顶部天线避开太阳翼转轴。
    stack(m, [
      [1.42, 2.17, steel],
      [1.64, 3.36, chrome],
      [2.46, 3.79, white],
      [3.07, 3.8, steel],
      [3.38, 3.82, white],
      [9.45, 3.82, silver],
      [9.8, 3.91, white],
      [10.62, 3.83, silver],
      [11.49, 3.38, steel],
      [11.77, 2.41, white],
      [11.93, 0],
    ])
    port(m, 0, 4.89, 3.8, 1.06)
    badge(m, 0.1, 7.9, 3.91, 2.37)
    for (const s of sides) {
      m.tube([s * 2.54, 3.33, 2.85], [s * 2.54, 10.5, 2.85], 0.093, silver)
      m.box([s * 3.67, 10.06, 0], [1.16, 1.17, 1.54], steel)
      m.tube([s * 2.61, 11, 0], [s * 3.95, 14.15, 0], 0.099, dark)
    }
    // 试验型保留平滑的前端整流外形。特写型能看到过渡环和天线的分层。
    if (prototype)
      stack(m, [
        [11.7, 2.19, chrome],
        [12.45, 2.21, white],
        [13.4, 0.04],
      ])
    else {
      stack(m, [
        [11.8, 2, brass],
        [12.24, 2.04, steel],
        [12.38, 1.72, chrome],
        [12.96, 1.67, dark],
        [12.99, 0],
      ])
      m.box([0, 13.38, 0], [2.1, 0.84, 1.37], silver)
      m.tube([0, 13.64, 0], [0, 16, 0], 0.128, steel)
      m.ball([0, 16, 0], 0.33, white)
    }
  })
  // 前后两组共用时钟但根部直径不同，必须分别传入各自舱段的半径。
  // 翼根与舱壁交叠少许，收拢状态下不会出现透光缝隙。
  wings(m, 6.03, 3.77, prototype ? 17 : 18.5, 4.89, 3)
  wings(m, -8.82, 4.71, 21.44, 5.79, 3)
}

/**
 * 国际空间站节点只展示最初的曙光号。天宫一号保留独立的实验舱和资源舱。
 * 两者的太阳翼安装高度、对接口和外壁纵横比例不同。
 * @param m 低轨分镜使用的粒子采样器。
 * @param zarya 为真时使用曙光号舱段。
 */
export function laboratory(m, zarya) {
  m.group([null], () => {
    // 两种构型共用 Y 轴正向的对接方向，前端高度由各自剖面决定。
    const profile = zarya
      ? [
          [-15, 0, dark],
          [-14.94, 3.8, steel],
          [-13.6, 4.2, silver],
          [-10, 4.4, brass],
          [-9.5, 4.43, white],
          [-1, 4.4, steel],
          [0.3, 3.22, chrome],
          [7.7, 3.25, steel],
          [8.84, 2.1],
        ]
      : [
          [-13, 0, black],
          [-12.9, 3.65, gold],
          [-11.7, 4.09, chrome],
          [-6.1, 4.05, brass],
          [-4.95, 4.95, white],
          [7.9, 4.94, silver],
          [9.7, 3.65, brass],
          [10.47, 2.1],
        ]
    stack(m, profile)
    if (zarya) {
      m.ball([0, 10.2, 0], 2.89, chrome)
      port(m, 0, 10.2, 2.76, 1.69)
      for (const s of sides) {
        m.tube([s * 4, -12, 0], [s * 4, -2, 0], 0.98, brass)
        dish(m, [s * 3.35, 6, 1.2], 1.76, 0.38)
      }
    } else {
      badge(m, 0, 4.6, 5, 2.88)
      port(m, 0, 0.73, 4.94, 1.3)
      for (const s of sides) bell(m, s * 2, -12.9, 0, 1)
    }
    // 顶部端环要略嵌入球形节点或前端锥体，防止端面在侧视时分离。
    const h = zarya ? 12.2 : 10.41
    stack(m, [
      [h, 2.12, silver],
      [h + 1, 2.12, dark],
      [h + 1.41, 2.25, chrome],
      [h + 1.5, 0],
    ])
    for (const s of sides) m.tube([s * 2.13, h - 2, 0], [s * 4, h + 2.44, 0], 0.15, steel)
  })
  wings(m, zarya ? 3.44 : -8.8, zarya ? 3.1 : 4, 22, zarya ? 6.1 : 7, zarya ? 4 : 3)
}

/**
 * 绕月任务中的猎户座。四片掠向尾部的太阳翼在横截面上形成 X。
 * 主轴朝向观察者，锥形乘员舱位于前方，保留深色隔热底环。
 * @param m 两次绕月使用同一份固定翼点云。
 */
export function orion(m) {
  m.group([null], () => {
    for (const s of sides)
      for (const k of sides) {
        const a = [s * 3, k * 3, 0],
          b = [s * 14.4, k * 14.4, -4.6]
        m.tube(a, b, 0.28, steel)
        for (let i = 0; i < 3; i++) {
          // p 沿展向，d 沿与展向正交的翼宽方向。
          // 加深外缘的负 Z 偏移，使四片翼在侧视时呈现向后掠的轮廓。
          const edge = (p, d) => [s * (5.1 + 3.1 * p + d), k * (5.1 + 3.1 * p - d), -0.8 - 1.24 * p]
          const corners = [edge(i, -1.62), edge(i, 1.62), edge(i + 1, 1.62), edge(i + 1, -1.62)]
          face(m, corners[0], corners[1], corners[2], cell + i)
          face(m, corners[2], corners[3], corners[0], cell + i + 1)
          rods(m, [...corners, corners[0]], 0.14, brass)
        }
      }
    // 纵轴沿 Z 安装，在轨道上的小俯角下仍能看见完整的十字翼。
    m.tube([0, 0, -7], [0, 0, 1], 4.9, white)
    m.tube([0, 0, -7], [0, 0, -10.4], 1.38, steel, 2.75)
    m.tube([0, 0, 1], [0, 0, 2.22], 5.45, black)
    m.tube([0, 0, 2.22], [0, 0, 7.3], 5.45, chrome, 2.14)
    port(m, 0, 0, 7.41, 2.23)
    for (const s of sides) m.box([s * 1.44, 2.92, 5.8], [1.59, 0.95, 0.33], dark)
    m.box([0, -4.78, -2.3], [2, 0.3, 2.5], red)
  })
}
