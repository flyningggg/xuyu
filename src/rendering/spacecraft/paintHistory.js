/**
 * 时间轴单幅画面的合成。
 * 画面由背景天体和事件动作两部分组成，切换时分别决定能否沿用前一帧。
 * 任务动作采用片段内毫秒数，相邻镜头混合采用归一化进度。
 * @module rendering/spacecraft/paintHistory
 * @see [MissionScene.vue](../../components/history/MissionScene.vue) 调用入口 · paintHistory
 * @see [history.test.js](../../../tests/history.test.js) 回归用例 · paintHistory
 */
import { drawPlanet } from '../planets/planetMaterial.js'
import { drawCraft } from './drawCraft.js'
import { mix, ramp } from '../../transitions/scaleMotion.js'
import { relayGeometry, relaySignals } from './relay.js'
import { missionCamera, blendCamera } from '../../transitions/historyScenes.js'

const tau = Math.PI * 2
const navy = '#2e59cc'

/**
 * 在事件示意图中绘制圆形标记。
 * 半径与填充色由不同任务的标记样式决定。
 * @param ctx 当前图层的二维绘制上下文。
 * @param x 横向坐标。
 * @param y 纵向坐标。
 * @param r 局部半径。
 * @param fill 标记的填充色。
 */
function dot(ctx, x, y, r, fill) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, tau)
  ctx.fillStyle = fill
  ctx.fill()
}

/**
 * 强调任务在星球上的具体位置。
 * 多层同心标记共享圆心，跟随当前镜头移动。
 * @param ctx 当前图层的二维绘制上下文。
 * @param x 横向坐标。
 * @param y 纵向坐标。
 */
function beacon(ctx, x, y) {
  dot(ctx, x, y, 10, '#2758dc28')
  dot(ctx, x, y, 6, '#fcfbf9')
  dot(ctx, x, y, 3.8, navy)
}

/**
 * 按指定函数采样航迹的一段。
 * 将轨迹形状与展示进度分开，绕行和返回可用同一绘制过程。
 * @param ctx 当前图层的二维绘制上下文。
 * @param at 根据路径参数求屏幕位置的函数。
 * @param from 当前轨迹段的起始参数。
 * @param to 轨迹的已到达位置参数。
 * @param color 当前部件的颜色。
 * @param weight 航迹的描边宽度。
 */
function track(ctx, at, from, to, color = '#6e89cdba', weight = 1.05) {
  ctx.strokeStyle = color
  ctx.lineWidth = weight
  ctx.beginPath()
  for (let i = 0; i <= 84; i++) {
    const [x, y] = at(mix(from, to, i / 84))
    if (!i) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
}

/**
 * 将说明引线和图注锚定到任务发生点。
 * 根据画布宽度安排文字朝向，标注进度独立于天体自转。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param x 横向坐标。
 * @param y 纵向坐标。
 * @param caption 着陆点旁的短标签。
 * @param u 当前轨迹或注记的局部参数。
 */
function annotation(ctx, w, x, y, caption, u) {
  if (u <= 0) return
  const compact = w < 460
  const dx = Math.min(w * 0.12, 60)
  const ty = Math.max(17, y - Math.min(58, w * 0.123))
  // 标注线的终点要为后面的文字预留宽度。
  // 窄屏压缩的是引线，不改变航天器相对于轨迹的坐标。
  const end = Math.min(x + dx * 2.15, w - (compact ? 58 : 70))
  ctx.save()
  ctx.globalAlpha *= u
  ctx.lineWidth = 1.1
  ctx.strokeStyle = navy
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(mix(x, end, 0.51), ty)
  ctx.lineTo(end, ty)
  ctx.stroke()
  beacon(ctx, x, y)
  ctx.font = (compact ? '13' : '16') + 'px sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#263e76'
  ctx.strokeStyle = '#faf9f8'
  ctx.lineWidth = 4
  ctx.strokeText(caption, end + 6, ty)
  ctx.fillText(caption, end + 6, ty)
  ctx.restore()
}

/**
 * 每个场景的元素按背景、主体和前景绘制，环绕轨迹的远端被球体遮住。
 * 让航天器沿当前天体周围的投影轨道运动。
 * 飞行位置和已经经过的轨迹使用同一个相位函数。
 * @param ctx 当前图层的二维绘制上下文。
 * @param shot 任务动作、主体与片段时长配置。
 * @param camera 本帧天体的中心、半径和朝向。
 * @param phase 当前绕行进度。
 */
function orbit(ctx, shot, camera, phase) {
  const { cx, cy, radius: r } = camera
  const angle = -0.36,
    a = r * 1.545
  /**
   * 按轨道相位求倾斜椭圆上的点。
   * 平移到当前相机中的天体中心。
   * @param u 当前轨迹或注记的局部参数。
   * @returns 航天器所在的屏幕坐标。
   */
  const at = (u) => {
    const x = a * Math.cos(u),
      y = a * 0.355 * Math.sin(u)
    return [cx + x * Math.cos(angle) - y * Math.sin(angle), cy + x * Math.sin(angle) + y * Math.cos(angle)]
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.moveTo(cx + r, cy)
  ctx.arc(cx, cy, r, 0, tau)
  ctx.clip('evenodd')
  track(ctx, at, 0, Math.PI, '#7990c473')
  ctx.restore()
  track(ctx, at, Math.PI, tau)
  const u = Math.PI + phase * Math.PI * 0.97
  const [x, y] = at(u)
  track(ctx, at, Math.max(Math.PI, u - 0.59), u, navy, 1.45)
  // 绕月飞船与原定位光点共用轨道相位，让光晕在船体背后保留。
  if (shot.action === 'around') beacon(ctx, x, y)
  // 早期卫星需要让天线落在轨迹后方，其余任务让飞船跟随轨道倾角。
  const first = shot.model === 'sputnik' || shot.model === 'dongfang'
  // 保留轨道半径和相位，按两端的可用画幅限制翼展。
  // 鞭状天线向后延伸，最容易在入场时超出左边缘。宽屏仍可用原始尺寸。
  const station = shot.model === 'iss' || shot.model === 'tiangong'
  const extent = first ? 1.53 : station ? 1.51 : 1.35
  // 旋转后的椭圆横坐标为两个正交分量之和，其最大幅值等于二者的向量长度。
  // 用整段轨道的最小余量限幅，使航天器绕行时保持同一尺寸。
  // 旋转后椭圆的最左点由长短轴在水平方向的投影共同决定。
  // 先扣除这段距离，再用模型的翼尖范围限制尺寸，避免飞出画幅。
  const space = cx - a * Math.hypot(Math.cos(angle), 0.355 * Math.sin(angle))
  const natural = r * (first ? 0.282 : shot.model === 'orbiter' ? 0.15 : 0.21)
  const size = Math.min(natural, (space * 0.91) / extent)
  drawCraft(ctx, shot.model, x, y, size, {
    yaw: -0.5 + 0.44 * phase,
    pitch: -0.27,
    roll: first ? -0.88 : angle,
    open: shot.model === 'shenzhou1' ? ramp(phase, 0, 0.25) : 1,
  })
}

/**
 * 组合月面着陆与上升动作。
 * 依据分镜区分降落和离开地面，保持着陆点与球面位置相符。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param shot 任务动作、主体与片段时长配置。
 * @param camera 本帧天体的中心、半径和朝向。
 * @param t 自本任务开始的毫秒数。
 */
function onSurface(ctx, w, h, shot, camera, t) {
  const { cx, cy, radius: r } = camera
  const up = shot.action === 'ascent'
  const land = ramp(t, 60, 1240)
  const x = w * 0.781,
    y = h * (0.558 - (1 - land) * 0.16)
  const size = Math.min(w * 0.126, h * 0.232)
  const sx = cx + r * (up ? 0.12 : 0.389),
    sy = cy + r * (up ? 0.646 : -0.01)
  ctx.save()
  ctx.globalAlpha *= land
  ctx.strokeStyle = '#637cc3'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.lineTo(cx + r * 1.09, sy)
  ctx.lineTo(x - size * 0.77, y + size * 0.19)
  ctx.stroke()
  beacon(ctx, sx, sy)
  ctx.restore()
  drawCraft(ctx, shot.model, x, y, size, {
    yaw: -0.39 - (1 - land) * 0.42,
    pitch: -0.29,
    roll: -0.04,
    open: land,
    lift: up ? ramp(t, 1640, 3650) * 1.16 : 0,
  })
}

/**
 * 协调嫦娥四号的着陆器与鹊桥中继示意。
 * 先让月球转向背面，后续信号路径复用同一投影。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param camera 本帧天体的中心、半径和朝向。
 * @param t 自本任务开始的毫秒数。
 */
function lunarRelay(ctx, w, h, camera, t) {
  const { cx, cy, radius: r } = camera
  // 月球转向背面后再开始着陆，随后才把画面让给地月通信示意。
  // 两个进度独立，切换视角不会让着陆器重新散开。
  const land = ramp(t, 1670, 2810),
    side = ramp(t, 3100, 4140)
  if (side > 0) {
    // 地球的落点与后面绘制的通信路径共用同一次几何约定。
    // 入场从左侧画外开始，半径始终与侧视图保持相同量级。
    const g = relayGeometry(w, h)
    drawPlanet(ctx, 'earth', {
      cx: mix(-g.radius, g.earth.x, side),
      cy: g.earth.y,
      radius: g.radius * 1.18,
      rotation: 1.11,
      pitch: 0,
      count: 6200,
      opacity: side,
    })
  }
  // 由着陆特写过渡到侧视图时，尺寸基准从画框切换到月球半径。
  // 位置也使用同一个 side 进度，避免缩放结束时突然对齐。
  const size = mix(Math.min(w * 0.116, h * 0.185), r * 0.38, side)
  const x = mix(w * 0.813, cx + r + size * 0.72, side)
  const y = mix(h * (0.68 - (1 - land) * 0.26), cy, side)
  // 近景连线只解释着陆点与放大模型的对应关系。
  // 转入侧视图后逐渐隐去，让读者单独辨认鹊桥的中继路径。
  if (land > 0 && side < 1) {
    const sx = cx + r * (0.04 + 0.96 * side),
      sy = cy + r * 0.705 * (1 - side)
    ctx.save()
    ctx.globalAlpha *= land * (1 - side)
    ctx.strokeStyle = navy
    ctx.lineWidth = 1.1
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(cx + r, sy)
    ctx.lineTo(x - size * 0.28, y)
    ctx.stroke()
    beacon(ctx, sx, sy)
    ctx.restore()
  }
  // 着陆器先从散点收拢，太阳翼在机身尚未完全落定时开始展开。
  // 收拢幅度由着陆进度计算，重播时自然回到初始点云。
  drawCraft(ctx, 'change4', x, y, size, {
    yaw: -0.39 - (1 - land) * 0.38,
    pitch: -0.28,
    roll: -0.08,
    scatter: (1 - land) * 1.34,
    open: ramp(t, 2200, 2900),
    opacity: ramp(t, 1640, 1930),
  })
  if (side > 0) relaySignals(ctx, w, h, t)
}

/**
 * 处理飞掠、月壤返回和小行星采样等独立动作。
 * 不同任务以自己的时长和目标半径计算局部航迹。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param shot 任务动作、主体与片段时长配置。
 * @param camera 本帧天体的中心、半径和朝向。
 * @param t 自本任务开始的毫秒数。
 */
function expedition(ctx, w, h, shot, camera, t) {
  const { cx, cy, radius: r } = camera
  const { action, model, length } = shot
  const s = ramp(t, 0, length)
  if (action === 'return') {
    // 返回任务先给月球留出独立画面，再从右侧引入地球。
    // 轨迹端点跟随两颗天体当前的边缘，移动过程中不会与地球脱开。
    const pull = ramp(t, 700, 2050)
    const er = Math.min(w * 0.177, h * 0.308)
    const ex = mix(w + er, w * 0.77, pull)
    drawPlanet(ctx, 'earth', { cx: ex, cy, radius: er, rotation: 1 + s * 0.32, pitch: 0, count: 10500, opacity: pull })
    /**
     * 计算样品从月球返回地球的弧形轨迹。
     * 用正弦偏移抬高路径中段，两端仍落在指定位置。
     * @param u 当前轨迹或注记的局部参数。
     * @returns 返回轨迹上的横纵坐标。
     */
    const at = (u) => [mix(cx + r * 0.64, ex - er * 0.7, u), cy - mix(0.77 * r, 0.72 * er, u) - Math.sin(u * Math.PI) * h * 0.15]
    // 轨迹绘制到飞行器所在的同一参数，未走完的航段暂不显现。
    const path = ramp(t, 900, 3910)
    track(ctx, at, 0, path, navy, 1.5)
    const [x, y] = at(path)
    beacon(ctx, x, y)
    // 组合体和返回位置共用同一条弧线，沿用取样位置切换到地球的时间窗。
    drawCraft(ctx, model, x, y, Math.min(w * 0.066, h * 0.103), {
      yaw: -0.5,
      pitch: -0.22,
      roll: -0.28,
      opacity: ramp(t, 700, 1100),
    })
    return
  }
  if (action === 'sample' || action === 'approach') {
    // 采样镜头分为接近、停留和离开三段，中间留出接触时间。
    // 单纯接近的分镜使用单调进度，避免出现未发生的起飞动作。
    const q = action === 'sample' ? 0.66 * (1 - ramp(t, 250, 1880)) + ramp(t, 2380, 4290) : 1 - 0.34 * s
    const size = Math.min(w * 0.098, h * 0.174)
    const x = mix(cx + r + size * 0.36, w * 0.795, q)
    const y = cy - h * 0.21 * q
    // 两个相反方向的渐变相乘，形成短暂的采样标记。
    // 标记固定在天体边缘，离开时不跟随飞行器。
    const contact = ramp(t, 1650, 1980) * (1 - ramp(t, 2610, 3500))
    if (action === 'sample' && contact > 0) {
      ctx.save()
      ctx.globalAlpha *= contact
      beacon(ctx, cx + r, cy)
      ctx.restore()
    }
    drawCraft(ctx, model, x, y, size, { yaw: -0.55, pitch: -0.18, roll: -1.46 + 0.66 * q })
    return
  }
  let at
  if (action === 'flyby') {
    at = (u) => [mix(0.13, 0.86, u) * w, h * (0.65 - 0.49 * Math.sin(u * 2.82))]
  } else if (action === 'voyage') {
    drawPlanet(ctx, 'saturn', {
      cx: w * 0.63,
      cy: h * 0.46,
      radius: Math.min(w * 0.107, h * 0.195),
      rotation: 0.55,
      pitch: 0.12,
      count: 6900,
    })
    // 横向画布较宽时提早掠过木星，给土星环与飞行器之间留出空隙。
    // 横向画幅额外抬高航迹前段，为途经的行星留出空间。
    // 修正项在轨迹两端为零，起点和终点不随曲率调整而偏移。
    const rise = Math.min(1, Math.max(0, w / h - 1))
    at = (u) => [
      mix(0.043, 0.864, u) * w,
      h * (0.53 - 0.37 * u - 0.14 * Math.sin(u * Math.PI) - rise * 0.14 * Math.sin(u * Math.PI) * (1 - u)),
    ]
  } else {
    at = (u) => [mix(cx + r * 0.73, w * 0.807, u), mix(cy - 0.72 * r, h * 0.3, u) - h * 0.13 * Math.sin(u * Math.PI)]
  }
  const distant = action === 'voyage'
  track(ctx, at, 0, 1, '#91a6d29c')
  track(ctx, at, 0, s, distant ? '#bdcfe8b3' : navy, distant ? 1 : 1.4)
  const [x, y] = at(s)
  drawCraft(ctx, model, x, y, Math.min(w * 0.076, h * 0.114), { yaw: -0.45, pitch: -0.24, roll: -0.31 + s * 0.4 })
}

/**
 * 特写镜头不沿轨道平移，偏航和太阳翼开合分别使用自己的时间窗。
 * 空间站的视野覆盖完整翼展，在横屏上还要为滚转后的翼尖留出纵向余量。
 * @param shot 分镜配置，包含模型标识和原有的片长。
 * @param t 播放时钟的当前毫秒数。
 * @param w 不含时间轴文字的画布宽度。
 * @param h 去除图注后的实际可用高度。
 * @returns 模型到 CSS 像素的缩放系数、三个姿态角及展开进度。
 */
export function detailCamera(shot, t, w, h) {
  const station = shot.model === 'station'
  const webb = shot.model === 'webb'
  const size = station ? Math.min(w / 62, h / 54) : Math.min(w * 0.29, h * 0.347)
  const pose = {
    yaw: mix(-0.91, -0.23, ramp(t, 0, shot.length)),
    // 哈勃略微俯视，以便透过翻开的防尘盖看到镜口。
    pitch: station ? -0.64 : webb ? -0.36 : shot.model === 'hubble' ? 0.39 : -0.197,
    roll: station ? -0.43 : webb ? -0.065 : -0.58,
    open: ramp(t, 180, shot.length * 0.77),
  }
  return { size, pose }
}

/**
 * 文字先进入阅读位置，粒子随后响应。回放只重置当前任务的局部时间。
 * 根据分镜动作绘制航天器及附加标记。
 * 底层天体独立绘制，同一主体的任务之间可以复用画面。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param shot 任务动作、主体与片段时长配置。
 * @param camera 本帧天体的中心、半径和朝向。
 * @param t 自本任务开始的毫秒数。
 */
function overlays(ctx, w, h, shot, camera, t) {
  const { cx, cy, radius: r } = camera
  const s = ramp(t, 0, shot.length)
  switch (shot.action) {
    case 'orbit':
    case 'around':
      return orbit(ctx, shot, camera, s)
    case 'landing':
    case 'ascent':
      return onSurface(ctx, w, h, shot, camera, t)
    case 'relay':
      return lunarRelay(ctx, w, h, camera, t)
    case 'yutu':
    case 'mars': {
      const mars = shot.action === 'mars'
      const appear = mars ? ramp(t, 570, 1500) : ramp(t, 210, 980)
      // 车辆借用球面右下方的留白，原标注仍准确落在着陆点上。
      // 用同一段淡入控制车身和引线，避免增加额外的停顿。
      // 斜视时前后翼尖向两侧伸出。按实际车宽留出右侧安全距离。
      // 共用月球镜头过渡时，球心和半径随进度插值，间距也要随之重算。
      const gap = Math.max(0, w - cx - r)
      const size = Math.min(gap * 0.45, h * 0.146)
      drawCraft(ctx, shot.model, w - gap * 0.71, h * 0.796, size, {
        yaw: -0.59,
        pitch: 0.47,
        roll: -0.06,
        opacity: appear,
      })
      return mars
        ? annotation(ctx, w, cx + 0.22 * r, cy - 0.398 * r, '祝融号', appear)
        : annotation(ctx, w, cx - 0.215 * r, cy - 0.7 * r, '玉兔号', appear)
    }
    case 'detail': {
      const { size, pose } = detailCamera(shot, t, w, h)
      return drawCraft(ctx, shot.model, w * 0.5, h * 0.5, size, pose)
    }
    default:
      return expedition(ctx, w, h, shot, camera, t)
  }
}

/**
 * 按当前任务镜头绘制背景天体。
 * 纯航天器特写跳过球面，窄屏采用较小的采样量。
 * @param ctx 当前图层的二维绘制上下文。
 * @param shot 任务动作、主体与片段时长配置。
 * @param camera 本帧天体的中心、半径和朝向。
 * @param w 画布逻辑宽度，单位像素。
 */
function globe(ctx, shot, camera, w) {
  if (!shot.body) return
  const count = w < 470 ? 11800 : 32500
  const particleSize = Math.max(0.68, camera.radius * (w < 470 ? 0.022 : 0.0136))
  drawPlanet(ctx, shot.body, { ...camera, count, particleSize, lunarDetails: shot.body === 'moon' })
}

/**
 * 在隔离的画布状态下应用透明度。
 * 完全不可见时跳过渲染，下一层不会继承当前样式。
 * @param ctx 当前图层的二维绘制上下文。
 * @param alpha 当前图层的不透明度。
 * @param render 在独立画布状态下执行的绘制回调。
 */
function layer(ctx, alpha, render) {
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = alpha
  render()
  ctx.restore()
}

/**
 * 合成相邻任务的底图和动作。
 * 主体相同时只绘制一次球面并内插镜头，否则交叉淡化两幅画面。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param shot 任务动作、主体与片段时长配置。
 * @param t 自本任务开始的毫秒数。
 * @param previous 上一事件留下的镜头和时间。
 * @param progress 此阶段从零到一的进度。
 * @returns 本次实际使用的姿态，作为下一次切换的来源。
 */
export function paintHistory(ctx, w, h, shot, t, previous, progress) {
  ctx.clearRect(0, 0, w, h)
  const target = missionCamera(shot, t, w, h)
  const shared = previous && shot.body && previous.shot.body === shot.body
  const pose = shared ? blendCamera(previous.pose, target, progress) : target
  if (shared) globe(ctx, shot, pose, w)
  if (previous && progress < 1) {
    layer(ctx, 1 - progress, () => {
      if (!shared) globe(ctx, previous.shot, previous.pose, w)
      overlays(ctx, w, h, previous.shot, shared ? pose : previous.pose, previous.time)
    })
  }
  if (!shared) layer(ctx, progress, () => globe(ctx, shot, pose, w))
  layer(ctx, progress, () => overlays(ctx, w, h, shot, pose, t))
  return pose
}
