/**
 * 航天器使用有序的表面粒子。法线只影响受光，粒子本身固定在构件上。
 * 以均匀网格分区、区内随机落点，避免纯随机采样在细杆上留下整段空白。
 * @module rendering/spacecraft/stationSurface
 */

// 每条记录连续存放 xyz、单位法向量、材质索引与颗粒扰动量。
// 粒子分组共用铰链，按区间遍历可避免为每个点再分配一个对象。
/**
 * 传给绘制器的组可以是整机骨架、折翼、太阳毯或分离级。
 * 相同的一段样本可用多个变换实例化，区间下标以浮点数为单位。
 * @typedef {object} PartRange
 * @property {number} start 首个粒子的 X 分量下标。
 * @property {number} end 最后一条记录之后的位置，循环不包含该下标。
 * @property {object|null} hinge 刚体变换参数。固定结构使用 null。
 */
/**
 * @typedef {object} CraftCloud
 * @property {Float32Array} points 紧密排列的八分量粒子。
 * @property {PartRange[]} groups 按零件建立的索引，不要求深度有序。
 * @property {number} step 模型空间的采样间距，决定放大后的粒径。
 * @property {number} [field] 离屏投影所覆盖的模型宽度。
 */
export const stride = 8
const tau = 2 * Math.PI
export const stationStep = 0.109

/** 归一化后得到与轴向正交的两个单位向量。 */
function perpendicular([x, y, z]) {
  // 给定单位轴向，先把它投影到 XY 平面，再取与投影垂直的方向。
  // 接近 Z 轴时投影过短，归一化会放大误差，直接沿 X 轴取基向量。
  const n = Math.hypot(x, y)
  if (n < 1e-8)
    return [
      [1, 0, 0],
      [0, z, 0],
    ]
  return [
    [-y / n, x / n, 0],
    [(-z * x) / n, (-z * y) / n, n],
  ]
}

/**
 * 一次建模只使用一个连续缓冲区。释放构造器后仅缓存实际用到的记录。
 * @param step 表面采样间距。轨道上的远景缩小后仍保留天线，特写沿用空间站密度。
 * @returns 点、球体、设备箱、回转面与各太阳翼局部坐标的写入接口。
 */
export function surfaces(step = stationStep) {
  // 单个点写入固定数量的浮点数，cursor 以数组槽位为单位。
  // 点距越小，同一块舱壁就需要越多样本，提前给精细模型留出容量。
  let buffer = new Float32Array((step > 0.18 ? 32768 : 131072) * stride)
  let cursor = 0,
    seed = 20221103
  const groups = []
  // 重播、窗口尺寸变化和减少动态效果共用同一份样本。
  function random() {
    // 在 32 位整数范围内推进序列，保证重建同一型号时点位可复现。
    // 无符号右移后再除以 2 的 32 次方，结果落在左闭右开的单位区间。
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  // 给采样格两边各留 12% 的空隙，避免相邻格子的点都挤在边界。
  const jitter = () => 0.12 + random() * 0.76

  /**
   * 保留原始坐标，不把上一次旋转后的结果写回模型。
   * 法线在采样时归一化，后面的铰链只做刚体变换。
   * @param x 横向位置，正值朝右。
   * @param y 纵向位置，投影到屏幕时才反向。
   * @param z 正面朝向观察者，数值越大离观察者越近。
   * @param nx 单位法线的横向分量。
   * @param ny 单位法线的纵向分量。
   * @param nz 单位法线的深度分量。
   * @param material 指向共享材质表的整数索引。
   */
  function point(x, y, z, nx, ny, nz, material) {
    // 初始容量按远景、特写区分。整条记录的宽度整除容量，无需逐分量检查。
    // 预分配长度和每次写入量均为 stride 的整数倍。
    // 只在点的边界扩容，已有分组记录的起止偏移保持有效。
    if (cursor === buffer.length) {
      const larger = new Float32Array(cursor * 2)
      larger.set(buffer)
      buffer = larger
    }
    // 位置和法线各占三项，最后两项分别存材质索引和持久的颗粒随机值。
    // 投影器直接按偏移读取，调整此处布局时需要同步修改 projectStation。
    buffer[cursor++] = x
    buffer[cursor++] = y
    buffer[cursor++] = z
    buffer[cursor++] = nx
    buffer[cursor++] = ny
    buffer[cursor++] = nz
    buffer[cursor++] = material
    buffer[cursor++] = random()
  }

  /**
   * 以两个端面中心和半径描述筒、锥台及带孔的环。
   * 半径变化决定法线倾角，窄收口在转动时有独立的金属亮边。
   * @param a 起始中心。
   * @param b 末端中心。
   * @param r 起始半径。
   * @param color 颜色编号。
   * @param end 末端半径，默认为直筒。
   * @param inward 内壁面向轴心，供镜筒和喷管内部使用。
   */
  function tube(a, b, r, color, end = r, inward = false) {
    // 端点差保留实际长度，既用于插值定位，也用于构造垂直截面。
    // 建模时两端必须分开，零长度轴无法定义截面的朝向。
    const axis = b.map((v, i) => v - a[i])
    const length = Math.hypot(...axis)
    // 由轴向和两个垂向构成正交局部坐标系。任意斜撑都能共用这段代码。
    const [dx, dy, dz] = axis.map((v) => v / length)
    const [[ux, uy, uz], [vx, vy, vz]] = perpendicular([dx, dy, dz])
    // 只调换端点并不会翻转锥面的径向法线。内壁必须同时反转两个分量。
    // 斜边长度包含首尾半径差，这样锥形喷口的采样间距沿表面保持均匀。
    // 内壁使用负斜长，同时反转法线的轴向和径向分量。
    const slope = (inward ? -1 : 1) * Math.hypot(length, r - end)
    const radial = length / slope,
      axial = (r - end) / slope
    // 细杆至少保留三列，保证不同角度下都能看到朝前的表面。
    // 内壁与外壁在几何上等长，决定采样密度的只有斜长的绝对值。
    const rows = Math.max(1, Math.ceil(Math.abs(slope) / step))
    for (let j = 0; j < rows; j++) {
      // 按这一圈中点处的周长决定点数，让锥体尖端不会堆积过多粒子。
      const count = Math.max(3, Math.ceil((tau * (r + ((end - r) * (j + 0.5)) / rows)) / step))
      // 错开相邻两圈的起点，减轻锥面上沿经线方向的条纹。
      // 每圈从不同角度起步，防止相邻圆环的接缝连成一条线。
      const shift = random()
      for (let i = 0; i < count; i++) {
        const t = (j + jitter()) / rows,
          theta = (tau * (i + jitter() + shift)) / count
        const c = Math.cos(theta),
          s = Math.sin(theta),
          radius = r + (end - r) * t
        // 将截面的径向单位向量变换回模型坐标。
        // 位置按当前截面半径缩放，法线只取方向和斜率。
        const x = c * ux + s * vx,
          y = c * uy + s * vy,
          z = c * uz + s * vz
        point(
          a[0] + axis[0] * t + radius * x,
          a[1] + axis[1] * t + radius * y,
          a[2] + axis[2] * t + radius * z,
          x * radial + dx * axial,
          y * radial + dy * axial,
          z * radial + dz * axial,
          color,
        )
      }
    }
  }

  /**
   * 球面每圈的采样数量与该处纬线周长成正比。
   * 节点舱和机械臂关节使用相同的球面采样方式。
   * @param center 球心位置，由所属分组决定局部坐标系。
   * @param radius 球体半径。
   * @param color 球面材质编号。
   */
  function ball([x, y, z], radius, color) {
    // 球面先按半条经线分带，各带再按纬圈长度分配点数。
    // 靠近两极时经线汇聚，按固定列数采样会使极点明显变亮。
    const rows = Math.ceil((Math.PI * radius) / step)
    for (let j = 0; j < rows; j++) {
      const count = Math.ceil((tau * radius * Math.sin((Math.PI * (j + 0.5)) / rows)) / step)
      for (let i = 0; i < count; i++) {
        const lat = (Math.PI * (j + jitter())) / rows,
          angle = (tau * (i + jitter())) / count
        const nx = Math.sin(lat) * Math.cos(angle),
          ny = Math.cos(lat),
          nz = Math.sin(lat) * Math.sin(angle)
        point(x + nx * radius, y + ny * radius, z + nz * radius, nx, ny, nz, color)
      }
    }
  }

  /**
   * 按六个面分别铺设设备箱粒子，法线沿各自的轴。
   * 面与面不共享样本，以便保留棱角。
   * @param center 箱体中心的三个坐标。
   * @param dims 对应三个轴的长度。
   * @param color 六个面共用的材质编号。
   */
  function box(center, dims, color) {
    for (let axis = 0; axis < 3; axis++) {
      // 固定一个轴作为面法线，另两轴组成采样网格。
      // 正反面共享相同的行列数，符号只影响面的位置和朝向。
      const a = (axis + 1) % 3,
        b = (axis + 2) % 3
      const cols = Math.ceil(dims[a] / step),
        rows = Math.ceil(dims[b] / step)
      for (const sign of [-1, 1]) {
        const p = center.slice(),
          normal = [0, 0, 0]
        p[axis] += (sign * dims[axis]) / 2
        normal[axis] = sign
        for (let j = 0; j < rows; j++)
          for (let i = 0; i < cols; i++) {
            p[a] = center[a] + dims[a] * ((i + jitter()) / cols - 0.5)
            p[b] = center[b] + dims[b] * ((j + jitter()) / rows - 0.5)
            point(p[0], p[1], p[2], normal[0], normal[1], normal[2], color)
          }
      }
    }
  }

  /**
   * 同尺寸的太阳翼共用局部坐标，投影时再应用各自的转轴与方向。
   * 记录里只保存起止下标；原数组扩容时不需要修补旧的内存引用。
   * @param hinges 同一原型的安装位置，固定舱段用 null。
   * @param build 将该原型的粒子连续写入缓冲区。
   */
  function group(hinges, build) {
    // 先记录写入起点，再让构造函数连续写完整个部件。
    // 同一组的点共享铰链矩阵，后续动画无需重新采样表面。
    const start = cursor
    build()
    for (const hinge of hinges) groups.push({ start, end: cursor, hinge })
  }
  return { step, point, tube, box, ball, group, jitter, finish: () => ({ points: buffer.slice(0, cursor), groups, step }) }
}
