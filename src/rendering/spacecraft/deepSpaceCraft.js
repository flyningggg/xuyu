/**
 * 深空探测器模型。按仪器朝向安排通信、电源、采样和返回装置。
 * 轨道相机以航天器中心为锚点，长杆天线和翼尖不参与路径计算。
 * @module rendering/spacecraft/deepSpaceCraft
 */
import { sides, tau, stack, rods, dish, wings, port, badge, bell, drum, face } from './craftParts.js'
import { white, silver, steel, dark, gold, brass, copper, cell, gridMetal, black, chrome, honey } from './materials.js'

/**
 * 沿横轴排列的电源和散热片。外壳上保留两道浅色端箍。
 * @param m 当前飞行器。
 * @param x 柱体靠近母舱的一端。
 * @param y 安装高度。
 * @param length 本段电源长度。
 */
function generator(m, x, y, length) {
  m.tube([x, y, 0], [x + length, y, 0], 1.22, dark)
  for (let i = 0; i <= 7; i++) {
    const a = x + (i * length) / 7
    m.tube([a, y, 0], [a + 0.23, y, 0], 1.7, i === 0 || i === 7 ? silver : black)
  }
  m.tube([x + length, y, 0], [x + length + 0.29, y, 0], 1.28, dark, 0)
}

/**
 * 旅行者一号的高增益天线、十边形仪器舱和非对称伸杆。
 * 长桁架只保留几节可见的斜撑，避免在飞越木星的远景中形成一条粗线。
 * @see https://science.nasa.gov/mission/voyager/instruments/
 * @param m 远景采样器。
 */
export function voyager(m) {
  m.group([null], () => {
    drum(m, 10, -7.5, -2.14, 6, [dark, steel, gold, dark])
    m.tube([0, -4, 0], [0, 0.92, 2.6], 3.83, brass, 2.7)
    dish(m, [0, 1, 2.6], 11.76, 0.31)
    for (const k of sides) {
      rods(
        m,
        [
          [k * 4, -5, -1],
          [k * 8, -9, -3],
          [k * 14, -18, -5],
        ],
        0.18,
        steel,
      )
      m.tube([k * 4, -3, -2], [k * 7, 6, 1], 0.21, chrome)
    }
    m.tube([5, -5, 0], [14, -5, 0], 0.47, silver)
    for (let i = 0; i < 3; i++) generator(m, 11.27 + i * 3.41, -5, 3.17)
    // 摄像机和长杆分属不同方向，保留上下错位的剪影。
    // 桁架上下弦向外收窄。相邻节共用索引，斜撑两端能准确接到主梁。
    const boom = (i, k) => [-4 - i * 2.4, -5.9 - i * 1.19 + k * (0.9 - 0.067 * i), -1]
    for (let i = 0; i < 8; i++) {
      for (const k of sides) m.tube(boom(i, k), boom(i + 1, k), 0.166, steel)
      m.tube(boom(i, 1), boom(i + 1, -1), 0.13, gold)
    }
    m.box([-12, -7.1, 1.5], [4.3, 3.8, 3.5], gold)
    for (const k of sides) port(m, -12 + k, -7.2, 3.5, 0.92)
  })
}

/**
 * 新视野号的母舱是三角棱柱，仪器装在斜面一侧。
 * 电源直接从右端伸出，没有旅行者的长桁架。
 * @param m 冥王星飞掠镜头的独立模型。
 */
export function horizons(m) {
  m.group([null], () => {
    const front = [
      [-12, -6, 3],
      [9, -6, 3],
      [1, 7, 3],
    ]
    // 前后轮廓共用同一投影。侧面法线取边的中点方向，确保两端均可见。
    const back = front.map(([x, y]) => [x, y, -5])
    face(m, ...front, honey)
    face(m, ...back, copper, [0, 0, -1])
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3,
        dir = [front[i][0] + front[j][0], front[i][1] + front[j][1], 0]
      face(m, front[i], front[j], back[j], gold, dir)
      face(m, back[i], back[j], front[i], brass, dir)
      rods(m, [front[i], front[j], back[j], back[i]], 0.25, copper)
    }
    // 将锅面抬高，露出下方的观测窗口和母舱斜边。
    dish(m, [-1, 3.63, 3.2], 8.1, 0.26)
    m.tube([6, -4, 0], [10, -4, 0], 1.4, steel)
    generator(m, 9.6, -4, 9.7)
    m.box([-7, -5.65, 2.67], [5.4, 3.73, 2.5], dark)
    port(m, -7, -5.65, 5.22, 1.61)
    for (const k of sides) m.box([k * 2, -6.21, 0], [2.4, 1.85, 4.6], chrome)
    m.tube([-10, -6, 1], [-16, -9, 2], 0.21, steel)
  })
}

/**
 * 嫦娥一号侧置测绘窗口、顶部桅杆与分段长翼。
 * @param m 保持环月轨迹的星体。
 */
export function orbiter(m) {
  m.group([null], () => {
    m.box([0, 0, 0], [10.1, 9.4, 8.5], gold)
    m.box([0, 4.7, 0], [9.95, 0.63, 8.35], dark)
    dish(m, [-1.1, 2.4, 4.31], 3.97, 0.44)
    for (const s of sides) {
      m.box([s * 3.16, -2.8, 4.33], [2.76, 2.46, 1.46], silver)
      port(m, s * 3.16, -2.8, 5.16, 0.96)
      m.tube([s * 4, 5, 0], [s * 5.4, 9.2, 0], 0.16, dark)
    }
    bell(m, 0, -4.65, 0, 1.47)
  })
  wings(m, 0, 5, 23.67, 7.5, 4)
}

/**
 * 鹊桥的网面天线在转发路径缩小后仍比母舱宽，深色馈源指向月地一侧。
 * @see https://www.cnsa.gov.cn/n6758824/n6759009/n6759040/n6759287/c6805141/content.html
 * @param m 中继星始终使用自己的姿态，不继承着陆器展开进度。
 */
export function queqiao(m) {
  m.group([null], () => {
    m.box([0, -3, 0], [8.54, 7.44, 7.6], gold)
    badge(m, 0, -4.8, 3.91, 3)
    m.tube([0, 0, 1], [0, 4, 4], 0.79, silver)
    dish(m, [0, 3.8, 4], 9.67, 0.35, brass, true)
  })
  wings(m, -3.1, 4.18, 22.4, 7.8, 3)
}

/**
 * 嫦娥五号的轨道器和钟形返回器作为一个组合体沿原路径移动。
 * 画面未表现再入分离，避免把月面上升器带到地球一侧。
 * @param m 月地转移分镜。
 */
export function change5(m) {
  m.group([null], () => {
    drum(m, 8, -7, 1.43, 6.25, [gold, brass, copper, brass])
    stack(m, [
      [1.41, 4.9, dark],
      [2.49, 4.64, white],
      [5.95, 3.84, chrome],
      [7.55, 2.63, steel],
      [7.71, 0],
    ])
    for (const s of sides) {
      m.ball([s * 4.68, -2.31, 2.37], 2.55, silver)
      bell(m, s * 2.07, -6.84, 0, 1.4)
    }
    badge(m, 0, -2.24, 5.91, 2.76)
    dish(m, [-5, 2.33, 3.1], 2.54, 0.33)
  })
  wings(m, -2.78, 5.97, 22.92, 6.4, 3)
}

/**
 * 扇形电池翼按半径增大环向采样数，辐条之间留出窄缝。
 * @param m 天问二号的局部采样器。
 * @param side 左右圆盘绕各自根部转动。
 */
function fan(m, side) {
  m.group([{ kind: 'wing', x: side * 5.5 }], () => {
    // 盘心间距决定两盘中央的留白，必须容得下顶端的返回舱。
    const cx = side * 16.11
    m.tube([side * 5.5, 0, 0], [cx, 0, 0], 0.38, chrome)
    for (let i = 0; i < 12; i++) {
      const at = (r, a) => [cx + r * Math.cos(a), r * Math.sin(a), 0.3]
      const a = (i * tau) / 12,
        b = ((i + 1) * tau) / 12
      // 每个扇区再细分五次，让直线段在实际页宽下近似圆弧。
      const edge = Array.from({ length: 6 }, (_, k) => at(7.84, a + ((b - a) * k) / 5))
      rods(m, [[cx, 0, 0.33], ...edge], 0.115, silver)
      for (let k = 0; k < 5; k++) {
        // 重心权重之和近似归一化半径，因而接缝在相邻扇区形成同心环。
        const tiles = (u, v) => (Math.floor((u + v) * 24) % 6 === 0 ? gridMetal : cell + ((i + k) % 4))
        face(m, [cx, 0, 0.3], edge[k], edge[k + 1], tiles)
      }
    }
    m.ball([cx, 0, 0.32], 1.14, brass)
  })
}

/**
 * 发射、抵近和采样共享同一个探测器。将采样头对准旧触地点，
 * 上方的返回舱、电池翼和天线随整机滚转，不额外生成第二条轨迹。
 * @see https://www.cnsa.gov.cn/n6758823/n6758838/c10680040/content.html
 * @param m 三个分镜共用的点云。
 */
export function tianwen(m) {
  m.group([null], () => {
    drum(m, 8, -2.3, 6.1, 6.33, [brass, gold, honey, gold], 5.9)
    stack(
      m,
      [
        [6.06, 3.61, steel],
        [6.61, 3.41, white],
        [8.29, 2.87, chrome],
        [9.67, 0],
      ],
      -1.4,
      0,
    )
    dish(m, [2.44, 5.6, 3.71], 3.23, 0.5)
    badge(m, 0.48, 1, 5.79, 2.04)
    for (const k of sides) {
      rods(
        m,
        [
          [k * 3.7, -2, 1.1],
          [k * 2.94, -3.61, 1],
          [0, -5, 0],
        ],
        0.24,
        steel,
      )
      port(m, k * 3.84, -0.21, 4.52, 0.88)
    }
    // 接触点在舱体正下方约六个模型单位。转向小行星后对应分镜中的 0.36 倍尺寸。
    stack(m, [
      [-6.01, 0, black],
      [-5.96, 1.43, chrome],
      [-5.1, 0.77, gold],
      [-2.1, 0.95],
    ])
  })
  for (const s of sides) fan(m, s)
}
