/**
 * 哈勃和韦布的望远镜特写。展开时，镜片和镜框必须属于同一个铰链。
 * 口径、支杆粗细和隔热膜间距按网页的最小显示尺寸做了示意放大。
 * @module rendering/spacecraft/observatories
 */
import { sides, tau, stack, rods, dish, wings, face } from './craftParts.js'
import { white, silver, steel, dark, gold, brass, copper, black, chrome, film, amber, honey, sun } from './materials.js'

/**
 * 哈勃的两段镜筒直径不同。顶端的亮环只包住内壁，中央留出进光口。
 * 外壳纵缝、检修舱门与侧向通信天线都以光轴为定位基准。
 * @param m 特写级表面采样器。
 */
export function hubble(m) {
  m.group([null], () => {
    // 最上方的截面仅收窄到筒口内径，避免生成一整张不透光的盖板。
    stack(m, [
      [-16, 0, dark],
      [-15.96, 4.1, brass],
      [-15.3, 5.16, steel],
      [-14.98, 5.23, chrome],
      [-9.4, 5.23, gold],
      [-8.82, 5.28, white],
      [-5.6, 5.23, steel],
      [-5, 4.6, chrome],
      [-4.7, 4.37, silver],
      [-1.12, 4.37, brass],
      [-0.65, 4.39, chrome],
      [11.9, 4.39, steel],
      [12.12, 4.46, brass],
      [12.45, 4.46, silver],
      [12.56, 4.08],
    ])
    // 向内的消光筒截住背面扶手。遮光环依次内收，俯视时可看到多层暗边。
    m.tube([0, 8.7, 0], [0, 12.56, 0], 4.07, black, 4.08, true)
    m.tube([0, 8.7, 0], [0, 8.75, 0], 4.07, black, 0)
    for (const y of [9.5, 10.7, 11.9]) m.tube([0, y, 0], [0, y + 0.07, 0], 4.05, dark, 3.86)
    // 设备舱和镜筒分段取不同的环半径，接合处保留一小段斜面。
    for (const y of [-14.7, -11.5, -8.66, -5.95, -0.45, 3.8, 8.1, 11.6]) {
      const r = y < -5 ? 5.32 : 4.47
      m.tube([0, y, 0], [0, y + 0.16, 0], r, steel)
    }
    // 设备舱外部的矩形检修板由分段扶手隔开。
    for (let i = 0; i < 16; i++) {
      const a = (tau * i) / 16,
        x = Math.sin(a),
        z = Math.cos(a)
      m.tube([x * 5.25, -15, z * 5.25], [x * 5.25, -5.85, z * 5.25], 0.134, i % 4 ? steel : brass)
      m.tube([x * 4.39, -0.3, z * 4.39], [x * 4.39, 11.5, z * 4.39], 0.085, i % 4 ? silver : brass)
      if (i % 2)
        rods(
          m,
          [
            [5.17 * x, -13, 5.17 * z],
            [5.67 * x, -13, 5.67 * z],
            [5.67 * x, -10, 5.67 * z],
            [5.17 * x, -10, 5.17 * z],
          ],
          0.13,
          gold,
        )
    }
    // 铰链位于筒口背缘。斜置的防尘盖与镜口之间保留真实空隙。
    const lid = [0, 15.95, -6.94]
    m.tube([0, 15.76, -7.18], lid, 4.47, steel)
    m.tube(lid, [0, 15.99, -6.89], 4.47, brass, 4.12)
    m.tube([0, 15.99, -6.89], [0, 16.28, -6.56], 4.12, chrome, 0)
    m.tube([-1.5, 12.4, -4.24], [1.5, 12.4, -4.24], 0.42, dark)
    for (const s of sides) {
      rods(
        m,
        [
          [s, 11.1, -4.3],
          [s, 12.5, -4.44],
          [s, 14.2, -5.88],
        ],
        0.22,
        steel,
      )
      rods(
        m,
        [
          [s * 3.8, -8, 3.1],
          [s * 6.5, -8, 5.7],
          [s * 8, -6.9, 6.2],
        ],
        0.2,
        silver,
      )
      dish(m, [s * 8, -6.9, 6.2], 1.87, 0.42)
      m.box([s * 2, -10.7, 4.95], [2.15, 2.7, 0.56], white)
      m.box([s * 2, -10.34, 5.32], [1.55, 0.53, 0.14], steel)
    }
  })
  wings(m, 1.13, 4.32, 21.8, 8.1, 2, copper)
}

/**
 * 一片六边形镀金镜。六个三角区共用微凹中心，外缘的斜切面反射更强。
 * 镜框比反射面宽一圈，用真实间隙区分镜片，避免叠加屏幕描边。
 * @param m 望远镜的采样器。
 * @param x 镜片中心横坐标。
 * @param y 镜片中心高度。
 * @param z 由镜面曲率决定的前后位置。
 * @param tint 不同朝向的镜片使用相邻金色色阶。
 */
function mirror(m, x, y, z, tint) {
  /**
   * 共用同一片镜子的切平面，令外框与镀层保持平行。
   * @param i 角点编号，以第六个角点闭合轮廓。
   * @param r 中心到角点的距离。
   * @param depth 相对于镜片中心的轴向偏移。
   */
  function rim(i, r, depth) {
    const u = r * Math.cos((tau * i) / 6),
      v = r * Math.sin((tau * i) / 6)
    return [x + u, y + v, z + depth + (x * u + (y - 8.3) * v) * 0.016]
  }
  for (let i = 0; i < 6; i++) {
    const a = rim(i, 2.2, 0),
      b = rim(i + 1, 2.2, 0)
    const c = rim(i, 2.27, -0.42),
      d = rim(i + 1, 2.27, -0.42)
    const outside = [a[0] + b[0] - 2 * x, a[1] + b[1] - 2 * y, 0]
    face(m, [x, y, z - 0.1], a, b, tint)
    face(m, a, b, c, dark, outside)
    face(m, c, d, b, steel, outside)
    m.tube(a, b, 0.068, black)
    m.tube(c, d, 0.085, dark)
  }
}

/**
 * 五层遮阳膜由边沿张紧点拉开。上下表面使用不同的起伏高度，
 * 两端轻微上翘，侧视能分出各层的轮廓。金属拉索沿边缘连续铺设。
 * @param m 同一帧中的镜组和薄膜共享深度表。
 */
function shield(m) {
  // 膜层统一沿 Y 轴分开，长、短对角线分别控制纵深和投影宽度。
  for (let i = 0; i < 5; i++) {
    const y = -6.6 - i * 1.04
    const rim = [
      [-21, y + 1.8, 1],
      [-8.1, y + 0.65, 11.5],
      [0, y + 0.48, 13.1],
      [8.1, y + 0.65, 11.5],
      [21, y + 1.8, 1],
      [0, y - 1.37, -18],
    ]
    const center = [0, y - 0.4, 0]
    for (let j = 0; j < rim.length; j++) {
      const a = rim[j],
        b = rim[(j + 1) % rim.length]
      // 膜的皱褶随扇形方向延伸。色带取决于表面坐标，镜头移动时不会游走。
      const foil = (u, v) => (Math.sin(83 * u + 61 * v + 0.8 * Math.sin(28 * v)) > 0.82 ? chrome : (i + j) % 2 ? silver : film)
      // 从下方观察时，紧邻的下层会完全遮住上层中央。中间四层仅采样外带，
      // 各边仍有独立的张紧高度，斜看时能看到完整的五层薄膜。
      const down = [0, -1, 0]
      if (i === 4) face(m, center, a, b, foil, down)
      else {
        const inset = (p) => p.map((k, axis) => k * 0.69 + center[axis] * 0.31)
        const c = inset(a),
          d = inset(b)
        face(m, a, b, c, foil, down)
        face(m, c, d, b, foil, down)
      }
      m.tube(a, b, 0.125, i % 2 ? chrome : steel)
      if (i === 4) m.tube(center, a, 0.096, white)
    }
  }
}

/**
 * 以轴坐标排列主镜，中间留空。三个分组分别对应固定背板及左右折翼。
 * @see https://science.nasa.gov/mission/webb/webbs-mirrors/
 * @see https://science.nasa.gov/asset/webb/webbs-unfolding-sequence/
 * 左右各三块镜片，副镜由固定框上的三根长杆悬在主镜前方。
 * @param m 特写保持原有偏航、滚转和开合进度。
 */
export function webb(m) {
  for (let col = -2; col <= 2; col++) {
    const hinge = Math.abs(col) === 2 ? { kind: 'wing', x: Math.sign(col) * 5.3 } : null
    for (let row = -2; row <= 2; row++) {
      // 第三条轴为行列坐标之和。三条轴同时限制在两圈以内，去掉中央位置。
      // 角点朝左右，因此相邻列垂直错开半个中心距。
      if (Math.abs(row + col) > 2 || (!row && !col)) continue
      const x = 3.52 * col,
        y = 8.3 + 4.06 * (row + col * 0.5)
      // 轴向高度随到光轴距离的平方增加。rim 中的斜率取该函数的一阶导数。
      const z = (x * x + (y - 8.3) ** 2) * 0.008
      const tint = [sun, honey, amber, honey, brass][(col + 2 * row + 10) % 5]
      m.group([hinge], () => mirror(m, x, y, z, tint))
    }
  }
  m.group([null], () => {
    m.box([0, 6, -1.66], [8.8, 12.5, 2.1], dark)
    m.box([0, 8.24, 1.1], [2.88, 2.96, 2.84], black)
    m.box([0, 8.35, 2.55], [1.84, 2, 0.21], steel)
    m.box([0, 8.46, 2.71], [1.23, 1.4, 0.15], black)
    // 支杆根部固定在不参与折叠的中央部分。副镜沿正 Z 方向伸至最前。
    // 与镜面共用深度缓冲，可自然形成杆件横跨镜片的遮挡关系。
    const secondary = [0, 8.3, 12.7]
    for (const p of [
      [0, 18.36, 0.77],
      [-4.61, 0.44, 0.5],
      [4.61, 0.44, 0.5],
    ]) {
      m.tube(p, secondary, 0.125, black)
      m.ball(p, 0.31, steel)
    }
    m.tube(secondary, [0, 8.3, 13.66], 1.1, dark, 0.93)
    m.tube([0, 8.3, 13.66], [0, 8.3, 13.72], 0.93, copper, 0)
    for (const s of sides) {
      rods(
        m,
        [
          [s * 4, 1, -1],
          [s * 2.7, -5.7, -0.5],
          [s * 20.8, -5, 1],
        ],
        0.27,
        steel,
      )
      m.tube([s * 4, 0, -1], [s * 15, -5.6, 2], 0.082, chrome)
    }
    shield(m)
    m.box([0, -11.8, -0.9], [6.7, 3.4, 5.1], gold)
    m.box([0, -13.4, 1.7], [5.5, 0.92, 0.61], steel)
    dish(m, [-3.62, -13, 1], 1.75, -0.83)
  })
}
