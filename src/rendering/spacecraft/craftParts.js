/**
 * 航天器通用构件。坐标原点在整机附近，Y 向上，Z 朝观察者。
 * 薄膜、天线和桁架直接在表面布点，镜头推拉时不重新撒点。
 * @module rendering/spacecraft/craftParts
 */
import { white, silver, steel, dark, gold, red, brass, copper, cell, gridMetal, black, chrome } from './materials.js'

export const sides = [-1, 1]
export const tau = 2 * Math.PI

/** 轴向剖面按 [高度、半径、到下一圈的材质] 排列。
 * 最后一圈只表示终点，无需填写材质。相邻圈必须在轴向上相隔一段距离。
 * 首末两圈允许收至半径零，用于封闭顶盖和喷管内壁。
 * @param m 当前任务的采样器。
 * @param rings 由下往上排列的截面，内壁按反方向返回。
 * @param x 轴心的横向偏移。
 * @param z 轴心的前后偏移。
 */
export function stack(m, rings, x = 0, z = 0) {
  for (let i = 1; i < rings.length; i++) {
    const [a, r, color] = rings[i - 1],
      [b, end] = rings[i]
    m.tube([x, a, z], [x, b, z], r, color, end)
  }
}

/**
 * 沿轮廓线依次连接细杆。共用交点让三脚架和转接环在转动时保持闭合。
 * @param m 点云写入接口。
 * @param path 首尾相同表示闭环。
 * @param radius 实体管壁的半径。
 * @param color 材质编号。
 */
export function rods(m, path, radius = 0.12, color = steel) {
  for (let i = 1; i < path.length; i++) m.tube(path[i - 1], path[i], radius, color)
}

/**
 * 在任意三角面上按条带采样。靠近顶点时缩短扫描线，避免角落粒子堆积。
 * @param m 由同一随机种子驱动的采样器。
 * @param a 顶点，扫描线与对边平行。
 * @param b 底边的起点。
 * @param c 底边的终点。
 * @param material 平涂色或按重心坐标变化的膜层颜色。
 * @param out 大致朝外的方向，用来校正镜像零件的法线。
 */
export function face(m, a, b, c, material, out = [0, 0, 1]) {
  const [u, v, w] = b.map((k, i) => k - a[i]),
    [x, y, z] = c.map((k, i) => k - a[i])
  // 叉积同时给出面法向和两倍面积。球形卫星的极点处会出现退化三角形，
  // 舍弃这些面即可，另一个三角形已经覆盖完整的极区。
  const normal = [v * z - w * y, w * x - u * z, u * y - v * x]
  // 叉积的模等于底边乘以对应的高。
  // 三点共线时跳过这个面，避免无效法线进入整片点云。
  const area2 = Math.hypot(...normal)
  if (!area2) return
  // 镜像构造可能反转三角形的绕序。
  // 用指定的外侧方向统一法线，避免对称的舱板在投影时缺失一侧。
  const sign = normal.reduce((sum, k, i) => sum + k * out[i], 0) < 0 ? -1 : 1
  const [nx, ny, nz] = normal.map((n) => (n * sign) / area2)
  const length = Math.hypot(x - u, y - v, z - w)
  // 两倍面积除以底边长就是垂直高度，斜三角形也能得到均匀的点距。
  // 用 BC 作底，垂直距离决定从 A 到 BC 的采样行数。
  // 每行宽度随离开顶点的距离线性增长，逐行增加列数。
  const rows = Math.ceil(area2 / length / m.step)
  for (let j = 0; j < rows; j++) {
    const cols = Math.ceil(((j + 0.5) * length) / rows / m.step)
    for (let i = 0; i < cols; i++) {
      // l 与 r 是底边两端的重心权重。二者之和等于本行到顶点的相对距离。
      // 将同一对权重交给材质函数，可以让纹理跟随有倾斜角的面板。
      // l 和 r 分别是顶点 B、C 的权重，二者之和为 t。
      // 剩余权重留给 A，使扰动后的样本仍落在三角形内。
      const t = (j + m.jitter()) / rows,
        r = (t * (i + m.jitter())) / cols,
        l = t - r
      const color = typeof material === 'function' ? material(l, r) : material
      m.point(a[0] + l * u + r * x, a[1] + l * v + r * y, a[2] + l * w + r * z, nx, ny, nz, color)
    }
  }
}

/**
 * 相邻两个多边形截面可以用不同的半径，形成棱台。
 * 每个面独立受光，保留舱段转角和隔热箔片的明暗跳变。
 * @param m 航天器的表面采样器。
 * @param n 水平截面边数。
 * @param lo 下表面高度。
 * @param hi 上表面高度。
 * @param r 下缘外接半径。
 * @param paint 逐面循环选色。
 * @param top 上缘半径，省略时生成直棱柱。
 */
export function drum(m, n, lo, hi, r, paint, top = r) {
  // 旋转半个扇区，使正面朝向 Z 轴。舱体上的窗口按平面中心定位。
  // 半个扇区的偏移使第一块面板正对基准方向。
  // 上下截面可取不同半径，用同一组角度对齐各条棱。
  const vertex = (i, y, rad) => [Math.sin(((i + 0.5) * tau) / n) * rad, y, Math.cos(((i + 0.5) * tau) / n) * rad]
  for (let i = 0; i < n; i++) {
    const a = vertex(i, lo, r),
      b = vertex(i + 1, lo, r),
      c = vertex(i, hi, top),
      d = vertex(i + 1, hi, top)
    const color = paint[i % paint.length],
      out = [a[0] + b[0], 0, a[2] + b[2]]
    // 相邻两圈之间的四边形拆成两个同色三角形。
    // 端盖单独指定轴向，避免沿用侧面的法线造成错误的背面剔除。
    face(m, a, b, c, color, out)
    face(m, c, b, d, color, out)
    face(m, [0, lo, 0], a, b, dark, [0, -1, 0])
    face(m, [0, hi, 0], c, d, paint[0], [0, 1, 0])
    m.tube(a, c, 0.095, steel)
  }
}

/**
 * 双边电池翼。最内侧转轴与总线固定，边框、纵梁和电池片一起折转。
 * @param m 在固定舱段的分组之外调用，防止一片翼被绘制两次。
 * @param y 横梁中心高度。
 * @param start 轴承到主轴的距离。
 * @param end 翼尖到主轴的距离。
 * @param height 电池板在 Y 方向的宽度。
 * @param count 每侧并排的面板数。
 * @param border 金属收边材质。
 */
export function wings(m, y, start, end, height, count, border = brass) {
  // 铰链到第一块电池板之间留出轴套的位置，其余长度等分给各折板。
  // 根部为传动轴和斜撑留出空间，余下的长度均分给电池板。
  const root = start + 1.7,
    span = (end - root) / count
  // 左右两翼分别登记铰链，展开时以各自的根部为轴。
  // 边框、桁架和电池片都写进同一组，旋转时接缝不会分离。
  for (const s of sides)
    m.group([{ kind: 'wing', x: start * s }], () => {
      m.tube([s * start, y, 0], [s * end, y, 0], 0.21, steel)
      m.tube([s * start, y, 0], [s * (start + 0.82), y, 0], 0.46, chrome)
      for (const k of sides) {
        const edge = y + (k * height) / 2
        rods(
          m,
          [
            [s * (start + 0.6), y, 0],
            [s * root, edge, 0],
            [s * end, edge, 0],
          ],
          0.115,
          border,
        )
      }
      // 面板之间保留真实窄缝，掠视时仍能看到背后的横梁。
      for (let i = 0; i < count; i++) {
        const a = root + i * span,
          b = a + span
        const rows = Math.ceil(height / m.step),
          cols = Math.ceil((span - 0.23) / m.step)
        for (const x of [a, b]) m.tube([s * x, y - height / 2, 0], [s * x, y + height / 2, 0], 0.089, silver)
        for (let j = 0; j < rows; j++)
          for (let k = 0; k < cols; k++) {
            const u = (k + m.jitter()) / cols,
              v = (j + m.jitter()) / rows
            // 用采样行列生成细金属栅线，色块则按板内的相对位置分区。
            // 缩小点距时，单块电池板的总体明暗分布仍由分区决定。
            const stripe = k % 7 === 0 || j % 6 === 0
            const tint = cell + ((i + Math.floor(v * 6) + Math.floor(u * 4) * 3) % 4)
            m.point(s * (a + 0.115 + u * (span - 0.23)), y + (v - 0.5) * height, 0.19, 0, 0, 1, stripe ? gridMetal : tint)
          }
      }
    })
}

/**
 * 按抛物面解析法线放置反射器粒子。半径越大，外侧每圈点数越多。
 * 将馈源、边缘、背部加强筋同时变换，侧视时三脚架不能离开锅面。
 * @param m 点云写入接口。
 * @param center 反射面的顶点。
 * @param radius 口面半径。
 * @param tilt 绕横轴向上仰起的角度。
 * @param color 反射面材质。
 * @param net 中继星用网状反射器，露出背面的辐条。
 */
export function dish(m, [x, y, z], radius, tilt = 0, color = white, net = false) {
  const c = Math.cos(tilt),
    s = Math.sin(tilt)
  // 天线以顶点为原点。u、v 沿口面方向，w 表示沿天线轴伸出的距离。
  // 在天线局部坐标中构造反射面、支架和馈源。
  // 三者通过相同的旋转和平移进入整机坐标，倾斜时保持共轴。
  const at = (u, v, w) => [x + u, y + v * c + w * s, z - v * s + w * c]
  // 截面深度与归一化半径的平方成正比，边缘深度为口径半径的三成。
  const point = (t, a) => at(radius * t * Math.cos(a), radius * t * Math.sin(a), radius * 0.3 * t * t)
  const rows = Math.ceil(radius / m.step)
  for (let j = 0; j < rows; j++) {
    const n = Math.ceil(tau * (j + 0.5))
    for (let k = 0; k < n; k++) {
      if (net && (k + j) % 3 === 0) continue
      const a = (tau * (k + m.jitter())) / n,
        t = (j + m.jitter()) / rows
      // 抛物面的径向斜率为 0.6t。先归一化，再与面上的点做相同角度的旋转。
      // 截面的径向斜率为 0.6t，取其负值和轴向分量组成朝外法线。
      // 再按与盘面相同的倾角旋转，光斑会随天线姿态移动。
      const depth = 1 / Math.hypot(1, 0.6 * t),
        v = -0.6 * t * Math.sin(a) * depth
      m.point(...point(t, a), -0.6 * t * Math.cos(a) * depth, v * c + depth * s, depth * c - v * s, color)
    }
  }
  // 边沿比网面更密。第 49 个点与起点重合，消除转动时的开口。
  // 圆环首尾多取一个重合点，让按顺序连接的管段闭合。
  const rim = Array.from({ length: 49 }, (_, i) => point(1, (i * tau) / 48))
  rods(m, rim, Math.max(0.09, 0.021 * radius), net ? gold : silver)
  // 馈源实际占据一段长度，取前端作为三根支杆的共同落点。
  // 支架、馈源杆和末端球头共享一个定位点。
  // 十二条加强筋中每隔四条接出一根支架，三根支架等角分布。
  const focus = at(0, 0, radius * 0.93)
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12
    rods(m, [point(0.12, a), point(0.59, a), point(1, a)], 0.07, net ? copper : silver)
    if (i % 4 === 0) m.tube(point(0.93, a), focus, Math.max(0.085, radius * 0.017), dark)
  }
  m.tube(at(0, 0, 0.73 * radius), focus, radius * 0.094, steel, radius * 0.07)
  m.ball(focus, radius * 0.098, brass)
}

/**
 * 固定在外壁的圆舷窗，三道收口由金属压环过渡到深色玻璃。
 * 对于小型相机，最后一圈深色面同时用作镜头。
 * @param m 所属舱段或仪器的采样器。
 * @param x 窗口中心相对于舱轴的偏移。
 * @param y 窗口在当前舱段的安装高度。
 * @param z 压环与前侧舱壁的交界面。
 * @param r 外框半径，镜面半径随之等比变化。
 */
export function port(m, x, y, z, r) {
  m.tube([x, y, z - 0.42], [x, y, z + 0.11], r, steel, r * 0.96)
  m.tube([x, y, z + 0.11], [x, y, z + 0.24], r * 0.96, chrome, r * 0.73)
  m.tube([x, y, z + 0.24], [x, y, z + 0.25], r * 0.73, black, 0)
}

/**
 * 小比例下仅用红底与左上金色点保留舱壁标识的色块关系。
 * 标识和舱体同属一个分组，背向镜头时会被舱壁遮挡。
 * @param m 接收标识的舱段。
 * @param x 标识中心相对舱体中线的横移。
 * @param y 标识安装高度。
 * @param z 略高于舱壁的深度，避免重叠采样时被壳体盖住。
 * @param w 色块宽度，决定整体缩放。
 */
export function badge(m, x, y, z, w) {
  m.box([x, y, z], [w, w * 0.64, 0.14], red)
  m.ball([x - w * 0.27, y + w * 0.12, z + 0.12], w * 0.104, brass)
}

/**
 * 喷管向下扩口，末端沿反方向收至喉部，保留暗色内壁。
 * 从尾部观察时，扩张段的黑色内壁与金属边缘同时可见。
 * @param m 推进段所属分组，上升器发动机跟随分离级运动。
 * @param x 喷口轴线的横向位置。
 * @param y 发动机与舱底连接处的高度。
 * @param z 多台发动机沿深度排列时的轴心位置。
 * @param r 喷口末端半径，喉部按其比例收窄。
 */
export function bell(m, x, y, z, r) {
  stack(
    m,
    [
      [y - 1.75 * r, r, steel],
      [y - 0.46 * r, r * 0.47, copper],
      [y, r * 0.63],
    ],
    x,
    z,
  )
  m.tube([x, y - 0.48 * r, z], [x, y - 1.74 * r, z], 0, black, r * 0.94, true)
}
