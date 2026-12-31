/**
 * 月面着陆器与巡视器。以足垫、轮轴和舱段接口定位附件。
 * 此处只定义各部件的相对位置，起飞时刻与月面标注由任务时钟决定。
 * @module rendering/spacecraft/surfaceCraft
 */
import { sides, tau, rods, dish, wings, port, badge, bell, drum, face, stack } from './craftParts.js'
import { white, silver, steel, dark, gold, brass, copper, cell, black, chrome, honey } from './materials.js'

/**
 * 从承力环向外伸出四条着陆腿，每条腿有独立的斜撑、缓冲套和足垫。
 * @param m 着陆级的固定分组。
 * @param apollo 登月舱前腿与舱门对齐，其余任务转过四十五度。
 */
function legs(m, apollo) {
  for (let i = 0; i < 4; i++) {
    const a = (i * tau) / 4 + (apollo ? 0 : tau / 8)
    /**
     * 在单条支腿的坐标系内定位零件。每组撑杆绕竖轴重复安装。
     * @param r 从着陆器中心向外的距离。
     * @param y 相对于载荷平台的高度，负值表示平台下方。
     * @param d 与径向垂直的偏置，正负值对应两侧斜撑。
     */
    const at = (r, y, d = 0) => [r * Math.sin(a) + d * Math.cos(a), y, r * Math.cos(a) - d * Math.sin(a)]
    const radius = apollo ? 15.72 : 15.2
    // 膝部由主支柱和两侧斜撑共用。改变足垫半径只需要更新膝部以下的结构。
    const knee = at(11.7, -4.2),
      foot = at(radius, -11.9)
    m.tube(at(7, -0.32), knee, 0.54, brass, 0.39)
    m.tube(knee, foot, 0.39, silver, 0.31)
    m.tube(at(11.7, -4.2), at((11.7 + radius) / 2, -8.05), 0.58, gold)
    m.ball(knee, 0.61, steel)
    for (const s of sides) {
      rods(m, [at(6.8, -5.4, s * 3), knee, at(7, -0.14, s * 2.4)], 0.23, chrome)
      m.tube(at(7, -5.33, s * 2.36), at(radius - 0.75, -10.3), 0.21, copper)
    }
    // 下端向外放宽，底面收口。略仰视时可以看到足垫下表面。
    m.tube(foot, at(radius, -12.66), 1.1, brass, 2.02)
    m.tube(at(radius, -12.66), at(radius, -12.82), 2.02, steel, 0)
    // 梯子只装在朝向舱门的一条腿上，横档跟随倾斜的梯身。
    if (apollo && i === 0) {
      const rung = (j, s) => at(8.53 + j * 0.61, 0.7 - j * 1.11, s * 1.04)
      for (const s of sides) m.tube(rung(0, s), rung(10, s), 0.15, silver)
      for (let j = 0; j <= 10; j++) m.tube(rung(j, 1), rung(j, -1), 0.125, dark)
    }
  }
}

/**
 * 阿波罗登月舱的上升级为不对称组合体。深色面罩包住两扇三角窗，
 * 后部设备舱与两边储箱按不同尺寸放置，避免上下级成为两只同形方箱。
 * @param m 载人着陆分镜。
 */
export function apollo(m) {
  m.group([null], () => {
    // 下级的金属箔按面交替，留出登月梯和前侧支腿共用的中线。
    drum(m, 8, -6.36, 0.31, 8.79, [gold, honey, copper, brass])
    bell(m, 0, -6.29, 0, 2.16)
    legs(m, true)
    drum(m, 8, 0.32, 8.83, 6.52, [silver, dark, chrome, steel], 5.12)
    drum(m, 8, 8.84, 10.16, 5.11, [dark, steel], 3.6)
    m.box([0, 5.02, -5.2], [8.72, 7.77, 4.2], dark)
    m.box([0, 3.11, 6.41], [4.26, 4.68, 1.07], chrome)
    m.box([0, 3.07, 7.07], [3.45, 3.89, 0.41], steel)
    m.box([0, 2.91, 7.41], [2.96, 3.27, 0.22], silver)
    m.box([0, 0.29, 7.76], [4.46, 0.29, 2.19], steel)
    for (const s of sides) {
      m.ball([s * 5.14, 4.33, 0], s < 0 ? 3.44 : 2.81, s < 0 ? dark : chrome)
      // 窗框沿上级斜面贴合。三角窗和边框共享三个角点。
      const a = [s * 0.65, 8.7, 5.22],
        b = [s * 4.81, 8.12, 4.32],
        c = [s * 2.66, 5.01, 6.55]
      face(m, a, b, c, black)
      rods(m, [a, b, c, a], 0.21, chrome)
      m.box([s * 6.31, 7.25, 1.1], [2.13, 1.73, 2.91], steel)
      for (const k of sides) bell(m, s * 6.81, 6.83, 1.1 + k * 0.79, 0.51)
      m.tube([s * 3.78, 8.64, -1.82], [s * 4.74, 13.71, -1.77], 0.18, dark)
      m.ball([s * 4.74, 13.71, -1.77], 0.54, silver)
    }
    m.tube([0.28, 9.33, 0], [1.72, 13.1, 1.22], 0.32, steel)
    dish(m, [1.72, 13.1, 1.22], 2.29, 0.43)
    port(m, -1.11, 10.48, 1.7, 0.94)
  })
}

/**
 * 共用着陆平台，留空顶面给中继天线或独立上升器。
 * 推力喷管、支腿与下部仪器始终留在地面，重播时不会跟随上升器移动。
 * @param m 固定级采样器。
 */
function platform(m) {
  legs(m, false)
  drum(m, 8, -6.35, 0.47, 8.02, [gold, honey, brass, copper])
  bell(m, 0, -6.31, 0, 2.49)
  for (const s of sides) {
    m.box([s * 4.54, -2.6, 6.16], [2.1, 3.93, 1.44], silver)
    port(m, s * 4.54, -2.91, 7.03, 0.83)
    m.box([s * 4.36, 0.84, 2.6], [3.29, 1.03, 3.57], dark)
  }
  badge(m, 0, -2.52, 7.55, 2.63)
}

/**
 * 嫦娥四号顶部保留中继天线和仪器桅杆，释放轨道沿前侧下倾。
 * 两块翼与月背着陆的粒子汇聚共用同一组局部坐标。
 * @see https://www.cnsa.gov.cn/n6759533/c6805052/content.html
 * @param m 鹊桥另行成组，不参与这里的散开。
 */
export function change4(m) {
  m.group([null], () => {
    platform(m)
    m.box([0, 2.24, -2.6], [9.74, 3.57, 6.14], brass)
    for (const s of sides) {
      rods(
        m,
        [
          [s * 2.08, 1.27, 2],
          [s * 2.08, 1.33, 8],
          [s * 2.08, -10.46, 14.66],
        ],
        0.24,
        steel,
      )
      m.tube([s * 6.26, 0.38, -0.95], [s * 6.26, s < 0 ? 9 : 5, -0.95], 0.18, chrome)
    }
    // 两道导轨间的横梁按高度和纵深同步递增，末端略高于足垫。
    for (let i = 0; i < 9; i++) m.tube([-2, 1.33 - 1.47 * i, 8 + 0.83 * i], [2, 1.33 - 1.47 * i, 8 + 0.83 * i], 0.15, silver)
    m.tube([0, 3.72, -3], [0.92, 7.33, -0.32], 0.44, steel)
    dish(m, [0.92, 7.33, -0.32], 4.18, 0.66)
    m.box([-6.25, 9.01, -0.96], [2.21, 1.54, 1.45], white)
    port(m, -6.25, 9, 0.02, 0.59)
  })
  wings(m, -0.16, 7.26, 21.41, 6.75, 2)
}

/**
 * 嫦娥六号采样机械臂沿舱侧折回，钻具与样品上升器分别安装。
 * 上升器的推力室从着陆级上方露出，只有该组响应 lift。
 * @param m 以对接面为高度基准。
 */
export function change6(m) {
  m.group([null], () => {
    platform(m)
    // 肘关节高于甲板，末端收回右侧。避开中间向上分离的圆柱形空间。
    const joints = [
      [5.83, 0.83, 4.36],
      [9.12, 4.1, 4.65],
      [13.34, -3.16, 3.53],
      [12.4, -7.81, 4.8],
    ]
    rods(m, joints, 0.41, chrome)
    for (const p of joints) m.ball(p, 0.74, dark)
    m.tube([-6.11, 3, 4.14], [-6.11, -11.84, 4.14], 0.31, steel)
    m.box([-6.11, 2.31, 4.14], [2.17, 2.68, 2.1], brass)
    dish(m, [-6.31, 1.7, -2.11], 2.81, 0.29)
  })
  wings(m, -1.45, 7.58, 20.22, 6.93, 2)
  // 从此处开始的所有几何共同上升，升空后留下的着陆级仍有完整上表面。
  // 上升量在绘制时施加，倒放和反复选择任务不会累积位移。
  m.group([{ kind: 'ascent' }], () => {
    drum(m, 8, 2.15, 7.41, 4.62, [brass, silver, gold], 4.24)
    bell(m, 0, 2.11, 0, 1.34)
    stack(m, [
      [7.41, 3.61, steel],
      [7.94, 3.61, silver],
      [9.27, 2.55, brass],
      [9.33, 0],
    ])
    badge(m, 0, 5.12, 4.27, 2.19)
    for (const s of sides) {
      m.ball([s * 3.86, 4.82, 0.27], 1.84, white)
      m.tube([s * 2.78, 7.3, 0], [s * 3.19, 11.47, 0], 0.16, steel)
      bell(m, s * 3, 2.4, 0.4, 0.64)
    }
  })
}

/**
 * 车轮绕 X 轴安装，轮毂和胎面凸棱使用不同材质。
 * @param m 巡视器车架分组。
 * @param side 轮轴的左右方向。
 * @param z 轮心在车长方向的位置。
 */
function wheel(m, side, z) {
  // 轮心与悬架的轴头共线，轮毂沿车体外侧正向收口。
  const x = side * 7.12
  m.tube([x - side * 1.2, -5, z], [x + side * 1.2, -5, z], 2.44, steel)
  m.tube([x + side * 1.2, -5, z], [x + side * 1.35, -5, z], 2.41, silver, 0)
  m.ball([x + side * 1.31, -5, z], 0.91, gold)
  // 横向凸棱只沿胎面宽度延伸，外侧面仍能看清金色轮毂。
  for (let i = 0; i < 14; i++) {
    const a = (i * tau) / 14,
      y = -5 + Math.sin(a) * 2.43,
      b = z + Math.cos(a) * 2.43
    m.tube([x - 1.12, y, b], [x + 1.12, y, b], 0.136, dark)
  }
}

/**
 * 祝融的四片翼沿车身前后展开。玉兔的两翼围绕车身中线对称排列。
 * @param m 翼面沿车顶布置，侧边留出相机的视线。
 * @param mars 为真时生成前后分开的蝶形轮廓。
 * @param s 车身左右方向。
 * @param k 前后方向，玉兔仅生成一整片。
 */
function roof(m, mars, s, k) {
  /**
   * 将单位正方形映射到车顶太阳翼。祝融号按前后两侧镜像，保留中心缺口。
   * @param u 由固定根部到翼尖的距离比例。
   * @param v 沿翼面宽度的相对位置。
   * @returns 在车架坐标系中的三维位置。
   */
  const at = (u, v) => [
    s * (5.4 + u * (mars ? 12.4 : 11)),
    3.03 + u * (mars ? 2.6 : 1.12),
    mars ? k * (0.6 + v * 7.24 + u * 3.25) : (v - 0.5) * 12.8,
  ]
  // 面板只显示上表面，从俯视镜头可见。相邻两个三角形共用边框。
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      const a = at(i / 4, j / 3),
        b = at((i + 1) / 4, j / 3),
        c = at((i + 1) / 4, (j + 1) / 3),
        d = at(i / 4, (j + 1) / 3)
      face(m, a, b, c, cell + ((i + j) % 4), [0, 1, 0])
      face(m, a, c, d, cell + ((i + j) % 4), [0, 1, 0])
      rods(m, [a, b, c, d, a], 0.105, silver)
    }
  m.tube([s * 4.4, 1, 0], at(0.56, 0.5), 0.19, steel)
}

/**
 * 两款巡视器均保留六轮摇臂、双目相机和桅杆。玉兔另装独立高增益天线。
 * @param m 车身前方是 Z 正方向，桅杆偏置以避免遮住翼面。
 * @param mars 选择祝融或玉兔的舱体及天线布置。
 */
export function rover(m, mars) {
  m.group([null], () => {
    m.box([0, 0, 0], [11.16, 5.61, 14.54], mars ? brass : gold)
    m.box([0, 2.88, 0], [11.43, 0.59, 14.75], mars ? steel : dark)
    badge(m, 0, 0.11, 7.41, 2.8)
    for (const s of sides) {
      // 前、中、后三个轮心分别对准摇臂的三个低点。
      for (const z of [-6.04, 0, 6.04]) wheel(m, s, z)
      rods(
        m,
        [
          [s * 7, -5, -6.04],
          [s * 6, -2, -2],
          [s * 7, -5, 0],
          [s * 6, -2, 3],
          [s * 7, -5, 6.04],
        ],
        0.39,
        silver,
      )
      m.tube([s * 4.1, -1, 0], [s * 7, -5, 0], 0.46, steel)
      for (const k of mars ? sides : [1]) roof(m, mars, s, k)
      port(m, s * 4, 0.1, 7.54, 0.79)
    }
    // 桅杆靠近车头，双目镜头与通信设备沿纵深分开，留出天线视线。
    m.tube([0, 3, 4.7], [0, 12.71, 4.7], 0.65, silver)
    m.box([0, 12.55, 4.72], [6.12, 2.45, 2.43], mars ? gold : white)
    for (const s of sides) port(m, s * 1.85, 12.57, 6.17, 0.93)
    m.tube([3.44, 2.9, -4.6], [3.44, 8.42, -4.6], 0.33, steel)
    if (mars) m.box([3.44, 8.51, -4.61], [3.44, 2.11, 1.4], white)
    else dish(m, [3.44, 8.62, -4.63], 3.36, 0.51)
  })
}
