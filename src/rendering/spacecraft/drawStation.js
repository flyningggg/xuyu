/**
 * 航天器的点云投影。舱壁、机械臂与六片太阳翼共用一张深度表，
 * 前后遮挡按粒子的实际距离判断。画布只接收合成后的透明图层。
 * @module rendering/spacecraft/drawStation
 */
import { materials } from './materials.js'
import { stride, stationStep } from './stationSurface.js'

/**
 * @typedef {object} CraftPose
 * @property {number} yaw 绕竖轴的偏航角，单位为弧度。
 * @property {number} pitch 绕横轴的俯仰角，正值能看到模型顶部。
 * @property {number} roll 绕视线的滚转角，与屏幕坐标的转向相反。
 * @property {number} open 经过缓动的展开进度，零为收拢，一为展开。
 * @property {number} [lift] 分离级的局部轴向偏移，单位与模型相同。
 * @property {number} [scatter] 随机位移的幅度，收拢时减至零。
 */

/**
 * 每个铰链只算一次局部坐标到相机坐标的变换。
 * 矩阵列依次为横向、展向和正面法线，最后一列给出转轴原点。
 * @param hinge 固定舱段为 null，短翼的伸展轴指向左右，长翼指向上下。
 * @param pose 分镜的偏航、俯仰、滚转和已有的展开进度。
 */
function basis(hinge, { yaw, pitch, roll, open, lift = 0 }) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw)
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  const cr = Math.cos(roll),
    sr = Math.sin(roll)
  // 先偏航、再俯仰、最后滚转，与其他分镜的投影顺序相同。
  // 原点单独变换，计算光照时只使用基向量，避免平移影响法线。
  function camera(x, y, z) {
    const a = cy * x + sy * z,
      b = cy * z - sy * x
    const v = cp * y - sp * b
    return [cr * a - sr * v, sr * a + cr * v, sp * y + cp * b]
  }
  if (!hinge) return [camera(1, 0, 0), camera(0, 1, 0), camera(0, 0, 1), [0, 0, 0]]
  // 嫦娥上升器只沿舱轴平移。镜头转动时喷口和舱段仍在同一根轴线上。
  if (hinge.kind === 'ascent') return [camera(1, 0, 0), camera(0, 1, 0), camera(0, 0, 1), camera(0, lift, 0)]
  // 飞船太阳翼和主镜侧翼的坐标是展开后的整机坐标。
  // 先平移到转轴，旋转后再平移回来，保证最内侧的轴承始终不动。
  if (hinge.kind === 'wing') {
    const turn = (1 - open) * 1.35 * Math.sign(hinge.x)
    const c = Math.cos(turn),
      s = Math.sin(turn)
    return [camera(c, 0, -s), camera(0, 1, 0), camera(s, 0, c), camera(hinge.x * (1 - c), 0, hinge.x * s)]
  }
  const { x, y, direction, short } = hinge
  // 保留原先的开合角曲线，同时让折叠的电池毯从根部向外伸展。
  const turn = (1 - open) * 1.35 * (short ? direction : Math.sign(x))
  const c = Math.cos(turn),
    s = Math.sin(turn)
  return short
    ? [camera(0, c, -s), camera(direction, 0, 0), camera(0, s, c), camera(x, y, 0)]
    : [camera(c, 0, -s), camera(0, direction, 0), camera(s, 0, c), camera(x, y, 0)]
}

/**
 * @typedef {object} ParticleFrame
 * @property {number} width 正方形缓冲区的像素数边长。
 * @property {number} field 实际覆盖的模型坐标范围。
 * @property {Float32Array} depth 每个像素当前最靠前的粒子深度。
 * @property {Uint8ClampedArray} pixels 按行排列的非预乘 RGBA 数据。
 * @property {number} margin 允许粒子中心靠近边界的最小像素距离。
 * @property {Int32Array[]} dots 按粒径和亚像素位置索引的覆盖率查找表。
 * @property {CanvasRenderingContext2D} [layer] 首次合成时创建的离屏图层。
 * @property {ImageData} [image] 与 pixels 共享底层存储的图像。
 * @property {string} [state] 上一次渲染的姿态键，平移和整体透明度不参与。
 */

/**
 * 画幅由外侧两翼的最大包围范围确定，与分镜中的相机位置无关。
 * 限制高分屏的缓冲区上限，窄屏在降采样前保留纤细的扶手与栅线。
 * @param model 按包围盒和实际采样密度确定粒子占用的像素，默认值对应三舱特写。
 * @param width 正方形缓冲区的边长，单位为像素。
 * @returns {ParticleFrame} 首次投影前的空白缓冲区。
 */
export function stationFrame(width, { field = 62, step = stationStep } = {}) {
  const depth = new Float32Array(width * width)
  const pixels = new Uint8ClampedArray(width * width * 4)
  // 量化点径之前预留最大足迹宽度，防止缓冲区左缘的点写到上一行。
  // 这里的系数与下方半径公式一致，最大粒子取 grain = 1。
  // 密度因子把模型点距换成当前缓冲区的像素间距。
  // 点距较大的远景模型会使用略大的粒子，以免薄板出现断带。
  const density = (width / field) * (step / stationStep)
  return { width, field, depth, pixels, margin: Math.ceil(0.087 * density + 0.42), dots: dotKernels(width, density) }
}

// 最大翼尖投影包含滚转后的横向偏移，缓冲区的坐标原点始终在中心。
// precision 同时限制位置与点径的量化误差，二者共用一个查找表。
const precision = 8
const samples = precision * precision

/**
 * 将每个点的亚像素位置分成 8 × 8 档，点径也分成八档。
 * 尺寸改变时计算一次抗锯齿权重，旋转中直接复用，减少逐点开方和分支。
 * @param density 投影后的相对采样密度，以三舱特写的点距为基准。
 * @param width 本次颜色缓冲区的行宽，也用于把相对位移转为数组下标。
 * @returns 每种足迹内像素的相对下标及覆盖度。
 */
function dotKernels(width, density) {
  return Array.from({ length: samples * precision }, (_, index) => {
    // 每页对应一个粒径区间，取区间中点代表整页。
    // 页内横纵各分八档，粒子中心移动不到一个像素时也能改变覆盖率。
    const grain = (Math.floor(index / samples) + 0.5) / precision
    const r = density * (0.057 + 0.03 * grain) + 0.42
    const x = ((index % precision) + 0.5) / precision,
      y = ((Math.floor(index / precision) % precision) + 0.5) / precision
    // 以粒子中心所在的整数像素为基准，成对保存相对偏移和不透明度。
    // 相对偏移已经包含行跨度，改变缓冲区宽度后必须重新生成整张表。
    const offsets = []
    for (let j = Math.ceil(y - r); j <= y + r; j++)
      for (let i = Math.ceil(x - r); i <= x + r; i++) {
        const d = Math.hypot(i - x, j - y)
        if (d < r) offsets.push(i + j * width, Math.round(Math.min(1, (r - d) * 1.36) * (212 + 43 * grain)))
      }
    return new Int32Array(offsets)
  })
}

/**
 * 粒子半径随投影变化。距离中心越近，粒子对这个像素的贡献越大。
 * 同一薄层中的点保留较实的中心，明显在前方的点则优先覆盖旧深度。
 * @param {ParticleFrame} frame 航天器颜色与深度缓冲。
 * @param {import("./stationSurface.js").CraftCloud} model 固定种子生成的分组点云。
 * @param {CraftPose} pose 当前镜头，重播时只改变这一组参数。
 * @returns {Uint8ClampedArray} 与当前帧共用内存，跨帧对照时需要先复制。
 */
export function projectStation(frame, model, pose) {
  const { width, field, depth, pixels, dots, margin } = frame
  const scatter = pose.scatter ?? 0
  const scale = width / field
  // 深度越大越靠近观察者，负无穷保证第一颗粒子总能写入。
  // 模型转动会露出背景，颜色和透明度也要一并清空。
  depth.fill(-Infinity)
  pixels.fill(0)
  const { points: p, groups } = model
  for (const { start, end, hinge } of groups) {
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz], [ox, oy, oz]] = basis(hinge, pose)
    // 空间站的柔性翼毯会改变长度，其他飞船的刚性翼只绕根部旋转。
    // 除翼面外的开放表面需在建模时给出可见方向，内外壁由不同点集表示。
    const blanket = hinge && !hinge.kind
    const doubleSided = blanket || hinge?.kind === 'wing'
    const reach = blanket ? 0.12 + 0.88 * pose.open : 1
    // 翼毯折叠时缩短点距。跳过重叠最密的样本，边框与铰链仍连续。
    for (let i = start; i < end; i += stride) {
      const grain = p[i + 7]
      if (reach < 0.75 && (grain * 11) % 1 > reach + 0.25) continue
      const nx = p[i + 3],
        ny = p[i + 4],
        nz = p[i + 5]
      const front = az * nx + bz * ny + cz * nz
      // 太阳毯的两面都可见，舱壁只投影朝向相机的半面。
      if (front < -0.035 && !doubleSided) continue
      let u = p[i],
        v = p[i + 1] * reach,
        w = p[i + 2]
      // 扰动取自固定粒子的随机数。重放时按原路径聚拢，不用每帧生成随机偏移。
      // 三个分量在局部空间内与着陆器一起旋转，保持原有横向 1.8 倍的散开幅度。
      if (scatter) {
        u += (((grain * 89) % 1) - 0.5) * scatter * 1.8
        v += (((grain * 197) % 1) - 0.25) * scatter
        w += (((grain * 37) % 1) - 0.5) * scatter
      }
      // 模型以画面中央为原点，屏幕的纵轴与模型相反。
      // 减去半个像素使坐标落在像素中心，深度保留原单位供遮挡判定。
      const x = (field * 0.5 + ox + ax * u + bx * v + cx * w) * scale - 0.5
      const y = (field * 0.5 - oy - ay * u - by * v - cy * w) * scale - 0.5
      const z = oz + az * u + bz * v + cz * w
      // 末端阵列内缩至少一个点径；视野外不允许写到相邻行。
      const ix = Math.floor(x),
        iy = Math.floor(y)
      if (ix < margin || iy < margin || ix >= width - margin - 1 || iy >= width - margin - 1) continue
      const origin = iy * width + ix
      // 粒径档决定使用哪一页，行列则取点中心的亚像素位置。
      // Float32 可能把接近一的随机数舍入为一，因此页码需要限制在末页。
      const kernel =
        dots[
          Math.min(precision - 1, Math.floor(grain * precision)) * samples +
            Math.floor((y - iy) * precision) * precision +
            Math.floor((x - ix) * precision)
        ]
      // 前向分量已在背面剔除阶段求得，只需补算法线在画面内的两个分量。
      // 同一材质的基色和高光强度共用一个表项。
      const paint = materials[p[i + 6]]
      const lx = ax * nx + bx * ny + cx * nz,
        ly = ay * nx + by * ny + cy * nz
      // 观察背向的薄板时翻转光照方向，避免折翼转到背面后突然变黑。
      const facing = front < 0 ? -1 : 1
      // 左上方主光，右侧保留冷色反射。金属窄高光独立于粒子的固定明度扰动。
      const diffuse = Math.max(0, facing * (-0.47 * lx + 0.68 * ly + 0.565 * front))
      const half = Math.max(0, facing * (-0.266 * lx + 0.385 * ly + 0.883 * front))
      // 重复平方得到半角余弦的二十四次方，限制金属高光的面积。
      const h2 = half * half,
        h4 = h2 * h2,
        h8 = h4 * h4
      const reflection = paint[3] * h8 * h8 * h8
      const shimmer = (grain - 0.5) * (doubleSided ? 0.62 : 0.33)
      const light = 0.26 + 0.72 * diffuse + shimmer
      // 让背光侧偏冷，补色随入射强度增大而减弱。
      // 通道上限由 Uint8ClampedArray 处理，避免过亮区域发生整数回绕。
      const blue = (1 - diffuse) * 16
      const r = paint[0] * light + reflection
      const g = paint[1] * light + reflection + blue * 0.46
      const b = paint[2] * light + reflection + blue
      // 表面上相距不足一个采样间隔的点优先保留覆盖率较高的一颗，
      // 以免后绘制的半透明边缘把实心点擦掉。更近的独立舱段仍按深度覆盖。
      for (let m = 0; m < kernel.length; m += 2) {
        const k = origin + kernel[m],
          j = k * 4
        const alpha = kernel[m + 1]
        // 明显落后的样本直接舍弃，深度相近则让粒子中心优先于透明边缘。
        // 容差使用模型单位，远近景切换分辨率时仍保留相同的遮挡层次。
        if (z < depth[k] - 0.13 || (z < depth[k] + 0.13 && alpha <= pixels[j + 3])) continue
        depth[k] = z
        pixels[j] = r
        pixels[j + 1] = g
        pixels[j + 2] = b
        pixels[j + 3] = alpha
      }
    }
  }
  shadeSeams(frame, scale)
  return pixels
}

/**
 * 在投影完成后统一处理舱壁凹槽，否则遮蔽强度会受部件提交顺序影响。
 * @param frame 投影已完成的航天器缓冲区。
 * @param scale 单位模型长度对应的缓冲区像素数。
 */
function shadeSeams({ depth, width, pixels }, scale) {
  // 用相邻几何深度模拟接缝的环境遮蔽，只改变亮度，透明处仍可见纸色。
  // 两道翼缘之间不投整片暗影，远离舱壁的空隙也不会生成假轮廓。
  const delta = Math.max(2, Math.round(0.29 * scale))
  const row = delta * width
  for (let k = row; k < depth.length - row; k++) {
    const z = depth[k]
    if (!Number.isFinite(z)) continue
    // 只统计明显凸出的邻居，抑制细碎采样误差在平面上形成的阴影。
    // 三个通道采用不同衰减，缝隙变暗时保留少量冷色。
    const threshold = z + 0.38
    const n =
      Number(depth[k - delta] > threshold) +
      Number(depth[k + delta] > threshold) +
      Number(depth[k - row] > threshold) +
      Number(depth[k + row] > threshold)
    if (!n) continue
    const j = k * 4
    pixels[j] *= 1 - 0.13 * n
    pixels[j + 1] *= 1 - 0.12 * n
    pixels[j + 2] *= 1 - 0.1 * n
  }
}

// 交叉淡化时可同时看到前一艘飞船、月面着陆器与中继星。
// 给每个主体单独保存最近一次成像，避免同尺寸飞船错用另一艘的末帧。
const layers = new Map()
/**
 * 仅为正在使用的几张画布分配像素数组。层与几何缓存分开管理，
 * 以便切换到小屏幕时释放大画布，同时复用几何样本。
 * @param model 对象身份包含了采样密度与投影范围。
 * @param width 本次选择的清晰度档位。
 * @returns 颜色、深度、抗锯齿查找表以及可能存在的上次成像。
 */
function layerFor(model, width) {
  let frame = layers.get(model)
  layers.delete(model)
  if (frame?.width !== width) frame = stationFrame(width, model)
  layers.set(model, frame)
  if (layers.size > 3) layers.delete(layers.keys().next().value)
  return frame
}

/**
 * 将投影后的粒子作为一个图层合成，跨任务淡入只应用一次透明度。
 * @param ctx 任务画布。
 * @param model 已离散化的航天器模型。
 * @param x 画面中心横坐标。
 * @param y 画面中心纵坐标。
 * @param scale 每个模型单位占用的 CSS 像素。
 * @param pose 相机姿态和展开比例。
 */
export function drawStation(ctx, model, x, y, scale, pose) {
  const size = scale * (model.field ?? 62)
  const dpr = ctx.getTransform?.().a ?? 1
  // 普通屏幕做少量超采样，高分屏依照外层画布实际变换取值。
  // 只在尺寸有变化时重新分配深度表，避免展开动画中途触发垃圾回收。
  const requested = size * Math.max(1.2, dpr)
  // 远景飞行时尺寸连续变化，分档缓存避免每帧新建离屏画布。
  const width = model.field
    ? Math.min(1000, Math.max(288, Math.ceil(requested / 144) * 144))
    : Math.round(Math.max(428, Math.min(1000, requested)))
  const frame = layerFor(model, width)
  // 仅位置与透明度变化时可直接复用上一帧。离散和分离也属于姿态的一部分。
  const state = [pose.yaw, pose.pitch, pose.roll, pose.open, pose.lift, pose.scatter].join('/')
  if (frame.layer && frame.state === state) {
    ctx.drawImage(frame.layer.canvas, x - size / 2, y - size / 2, size, size)
    return
  }
  const pixels = projectStation(frame, model, pose)
  // 无文档环境仍输出同一批经过遮挡测试的点，供逐帧画布测试核对边界。
  if (typeof document === 'undefined') {
    const unit = size / width
    for (let i = 3; i < pixels.length; i += 4)
      if (pixels[i] > 40) {
        const k = (i - 3) / 4
        ctx.fillRect(x - size / 2 + (k % width) * unit, y - size / 2 + Math.floor(k / width) * unit, unit, unit)
      }
    return
  }
  if (!frame.layer) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = width
    frame.layer = canvas.getContext('2d')
    // ImageData 持有这一帧的像素数组。后续投影在同一数组内写入，
    // 若改为替换整个数组，这里也必须重新绑定图像数据。
    frame.image = new ImageData(pixels, width, width)
  }
  frame.layer.putImageData(frame.image, 0, 0)
  frame.state = state
  ctx.drawImage(frame.layer.canvas, x - size / 2, y - size / 2, size, size)
}
