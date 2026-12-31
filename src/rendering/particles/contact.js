/**
 * 指针反馈与镜头操作共用画布，互相不接管输入。
 * 只登记可见画布本身。纹理缓存、过渡快照与两侧比较对象不会共用指针。
 * @module rendering/particles/contact
 */
import { clamp } from '../../utils/interpolation.js'
import { timing } from '../../transitions/tuning.js'

// 只把输入状态挂在实际接收绘制的画布上，避免逐层传递 DOM 引用。
// 离屏材质图与用于比较的粒子快照没有注册记录，因此不会带上鼠标效果。
const contacts = new WeakMap()

/**
 * 局部反馈在两套坐标之间换算。输入端记录缓冲区像素，
 * 计算距离和亮度之前再还原为每个对象当前的绘制坐标。
 * @typedef {object} Spot
 * @property {number} x 粒子在当前局部坐标系中靠拢的横向位置。
 * @property {number} y 已去除天体轴倾角影响的纵向位置。
 * @property {number} amount 悬停强度，与按下产生的光圈分别衰减。
 * @property {number} range 当前影响半径，远处的小球也保留可辨认的范围。
 * @property {number} pull 允许移动的比例，减少动态效果时为零。
 * @property {object|null} pulse 点击落点与从零到一的进度。
 */

/**
 * 反解画布当前变换。此时可能已经进入局部坐标系，包含自转轴倾角、
 * 设备像素比、星盘缩放，甚至近景环带上下两层的镜像。
 * @param matrix 由 getTransform 取得的二维变换。
 * @param point 画布像素坐标。
 * @returns 局部绘图坐标。变换退化时跳过反馈。
 * @example 二倍像素比下先扣除球心偏移，再还原绘制距离
 *   localPoint({"a":2,"b":0,"c":0,"d":2,"e":200,"f":80}, {"x":240,"y":60})
 *   // → {"x":20,"y":-10}
 * @example 镜头旋转九十度，屏幕右侧对应局部上方
 *   localPoint({"a":0,"b":1,"c":-1,"d":0,"e":0,"f":0}, {"x":12,"y":0})
 *   // → {"x":0,"y":-12}
 * @example 某一维被压缩为零时没有唯一逆变换
 *   localPoint({"a":0,"b":0,"c":0,"d":1,"e":0,"f":0}, {"x":8,"y":3})
 *   // → null
 */
export function localPoint({ a, b, c, d, e, f }, point) {
  // 先检查仿射矩阵的面积缩放倍数。
  // 过渡中接近零尺寸的图层无法稳定求逆，此时跳过交互反馈。
  const det = a * d - b * c
  if (Math.abs(det) < 1e-8) return null
  const x = point.x - e,
    y = point.y - f
  return { x: (x * d - y * c) / det, y: (y * a - x * b) / det }
}

/**
 * 用真实时间平滑靠近指针，接近边缘时连续减弱吸力。
 * 只更新本画布的临时状态。松手脉冲不会随之后的鼠标一起移动。
 */
export function createContact() {
  let target = null,
    last = null
  const state = { point: null, pulse: null, amount: 0, reduced: false }

  // 离开视口和更换对象都会中断反馈。重入后的首次采样不能补算离屏时间。
  function clear() {
    last = target = state.point = state.pulse = null
    state.amount = 0
  }
  /**
   * 更新吸引中心。初次进入直接从指针位置起步，避免从画布左上角飞入。
   * @param point 像素坐标，传入 null 让原地亮度逐步降低。
   */
  function track(point) {
    target = point
    // 首次进入直接以指针位置为起点，避免从画布原点划过整颗天体。
    if (!state.point && point) state.point = { ...point }
  }
  /**
   * 新的点击取代上一圈余光，连续点击不叠成强闪光。
   * @param point 松手时相对于画布的坐标。
   * @param time 和动画回调同源的毫秒时间戳。
   */
  function tap(point, time) {
    state.pulse = { ...point, start: time, phase: 0 }
  }

  /**
   * 反馈时钟不受暂停公转和倍速的影响。返回 false 后静态缩略图停止调度。
   * 启用低动效时只保留局部明暗，取消吸附位移和扩散光圈。
   * @param time 当前渲染帧的时间戳。
   * @param reduced 操作系统当前是否要求降低动画强度。
   * @returns 是否还有未完成的位移、明暗渐变或点按光圈。
   */
  function step(time, reduced) {
    // 时间步设上限，防止后台页恢复时沿用很久之前的帧间隔。
    // 首次绘制按约一帧估算，悬停高亮可以立即出现。
    const dt = last === null ? 16 : clamp(time - last, 1, 52)
    last = time
    state.reduced = reduced
    // 指数逼近以毫秒为尺度，刷新率变化时仍有相近的跟随速度。
    // 减少动态效果时一步抵达目标，保留对当前指向位置的提示。
    const gain = reduced ? 1 : 1 - Math.exp(-dt / 39)
    if (state.pulse) {
      state.pulse.phase = clamp((time - state.pulse.start) / timing.glint)
      if (reduced || state.pulse.phase >= 1) state.pulse = null
    }
    if (target) {
      const p = state.point
      p.x += (target.x - p.x) * gain
      p.y += (target.y - p.y) * gain
      // 亚像素差异直接对齐。引用相同时无需再为静态图申请下一帧。
      if (Math.abs(target.x - p.x) + Math.abs(target.y - p.y) < 0.25) state.point = target
    }
    const end = target ? 1 : 0
    state.amount += (end - state.amount) * (reduced ? 1 : 1 - Math.exp(-dt / (target ? 43 : 59)))
    if (Math.abs(end - state.amount) < 0.012) {
      state.amount = end
      if (!target) state.point = null
    }
    const moving = !!state.pulse || state.point !== target || state.amount !== end
    if (!moving) last = null
    return moving
  }
  return {
    /** 由绘制器读取的稳定对象，无需每帧重建绑定。 */
    state,
    /** 指向新的位置，或通知光标移出。 */
    track,
    /** 锁定一次有效轻触的中心。 */
    tap,
    /** 仅推进反馈时间，不修改相机。 */
    step,
    /** 取消尚未完成的反馈。 */
    clear,
  }
}

/**
 * 控件仍负责单击、双击和拖拽。旁听事件只唤醒需要刷新的帧，
 * 不调用 preventDefault、不设置指针捕获，也不订阅滚轮。
 * @param el 原始画布，包含可能被卡片 CSS 缩放后的显示尺寸。
 * @param repaint 通知绘制层失效，播放中的场景沿用原有帧循环。
 * @param enabled 可见性与过渡状态判断。
 * @param target 接收指针的区域。尾页的透明画布覆盖正文，使用下层占位区接收事件。
 * @returns reset 用于停用，dispose 在组件卸载时一并移除监听。
 */
export function bindContact(el, repaint, enabled, target = el) {
  const contact = createContact()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0,
    press = null
  contacts.set(el, contact.state)
  function reset() {
    cancelAnimationFrame(frame)
    frame = 0
    press = null
    contact.clear()
  }
  // 最后一帧也要提交，使离开后仍可见的静态卡片恢复原貌。
  function advance(time) {
    frame = 0
    if (document.hidden || !enabled()) return reset()
    const moving = contact.step(time, reduced.matches)
    repaint()
    if (moving) wake()
  }
  // 高频触控笔和鼠标可能在同一帧内报告多个坐标，只消费最后一个。
  function wake() {
    if (!frame) frame = requestAnimationFrame(advance)
  }
  // 将经过 CSS 缩放的点击位置换算为缓冲区像素。
  function locate(event) {
    // 事件先落到元素的 CSS 边框内，再按实际画布宽高换算成像素。
    // 这里不直接乘设备像素比，低清预览和高分屏画布可能各有自己的采样率。
    const box = el.getBoundingClientRect()
    return {
      x: ((event.clientX - box.left) * el.width) / Math.max(1, box.width),
      y: ((event.clientY - box.top) * el.height) / Math.max(1, box.height),
    }
  }
  // 与相机共用五像素阈值，CSS 像素不随设备清晰度变化。
  function moved(event) {
    // 拖动阈值按 CSS 像素判定，与当前天体的放大倍数无关。
    // 移动距离沿两轴累加，斜向拖动也能及时退出点击状态。
    return Math.abs(event.clientX - press.x) + Math.abs(event.clientY - press.y) > 5
  }
  function handle(event) {
    // 只接受主指针，第二根手指不能覆盖首个触点的按下位置。
    // 离屏绘制暂停时同样忽略输入，避免恢复画面后出现旧波纹。
    if (!event.isPrimary || !enabled()) return
    if (event.type === 'pointerdown') {
      if (event.button !== 0) return
      press = { x: event.clientX, y: event.clientY, drag: false }
      contact.track(locate(event))
    } else if (event.type === 'pointerup') {
      if (!press) return
      // 在抬起时复核位移，兼顾未收到中间移动事件的快速划动。
      if (!press.drag && !moved(event) && !reduced.matches) contact.tap(locate(event), performance.now())
      press = null
      contact.track(event.pointerType === 'touch' ? null : locate(event))
    } else if (event.type === 'pointermove' || event.type === 'pointerenter') {
      // 拖出阈值后即使返回按下位置也属于旋转，抬手时不能再触发点击光圈。
      // drag 在这次按下期间只能从假变真，拖回起点也不会误判为轻点。
      if (press && moved(event)) press.drag = true
      if (event.pointerType === 'touch' && !press) return
      contact.track(press?.drag ? null : locate(event))
    } else {
      press = null
      contact.track(null)
    }
    wake()
  }
  // 反馈层与旋转、缩放和页面滚动共享指针事件。
  // 使用被动监听，手势归属仍交给各场景已有的控制器。
  const events = ['pointerenter', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerleave']
  for (const type of events) target.addEventListener(type, handle, { passive: true })
  function discard() {
    reset()
    repaint()
  }
  reduced.addEventListener('change', discard)
  return {
    reset,
    dispose() {
      reset()
      contacts.delete(el)
      reduced.removeEventListener('change', discard)
      for (const type of events) target.removeEventListener(type, handle)
    },
  }
}

/**
 * 只给实际投影附近的天体分配局部采样点。
 * 行星使用球面坐标，星系使用倾斜椭圆，环面传入额外的轮廓判断。
 * @param ctx 当前画布上下文，已经包含绘制此物体所需的仿射变换。
 * @param radius 投影半径，单位为逻辑像素。
 * @param options 轮廓附加条件，省略时以局部原点为球心。
 * @param options.cx 星盘中心的横向位置。
 * @param options.cy 星盘中心的纵向位置。
 * @param options.roll 星盘长轴与屏幕水平轴的夹角，单位弧度。
 * @param options.flatten 投影椭圆的短长轴之比。
 * @param options.ring 球面以外的环带命中函数。
 * @returns {Spot|null} 当前渲染所需的吸附点和光圈，未命中时为空。
 */
export function contactFor(ctx, radius, { cx = 0, cy = 0, roll = 0, flatten = 1, ring = null } = {}) {
  const state = contacts.get(ctx.canvas)
  if (!state || (!state.point && !state.pulse) || radius < 1) return null
  // 在具体天体完成画布变换后读取矩阵，同一画布的每个目标单独反算。
  // 因此一颗近景卫星可以独立命中，不必复制主场景的相机参数。
  const matrix = ctx.getTransform()
  const c = Math.cos(roll),
    s = Math.sin(roll)
  const range = clamp(radius * 0.39, 18, 86)
  // 逆旋转只用于椭圆判定。粒子已经投影到绘图平面，
  // 返回未再旋转的坐标，避免对画面重复应用倾角。
  function project(point) {
    if (!point) return null
    const local = localPoint(matrix, point)
    if (!local) return null
    const x = local.x - cx,
      y = local.y - cy
    // 将指针逆向旋转到天体赤道坐标，统一处理扁球和倾斜的环。
    // 命中后仍交还原绘图坐标，以免绘制高亮时重复应用旋转。
    const px = c * x + s * y,
      py = c * y - s * x
    // 给小天体保留可操作的边缘，放大后限制容差，避免误触相邻轨道。
    const pad = clamp(radius * 0.13, 7, 18)
    const inside = (px / (radius + pad)) ** 2 + (py / (radius * flatten + pad)) ** 2 <= 1
    if (!inside && !ring?.(px, py, pad)) return null
    return { x: local.x, y: local.y }
  }
  const point = project(state.point),
    pulse = project(state.pulse)
  if (!point && !pulse) return null
  // 悬停点离开后，尚未结束的点击脉冲仍可在原地绘制。
  // 此时吸引强度归零，粒子不再向旧的触点靠拢。
  const hot = point ?? pulse
  const amount = point ? state.amount : 0
  return {
    x: hot.x,
    y: hot.y,
    amount,
    range,
    pull: state.reduced ? 0 : 0.29,
    pulse: pulse && { ...pulse, phase: state.pulse.phase },
  }
}

/**
 * 二次衰减保证范围边缘的位置和速度连续，内层循环不分配对象。
 * @param {Spot} spot 此帧的吸引中心与半径。
 * @param x 采样点横坐标。
 * @param y 采样点纵坐标。
 * @returns 亮度与位移共用的权重。
 * @example 中心保留全部强度
 *   influence({"x":20,"y":5,"range":10,"amount":0.8},20,5)
 *   // → 0.8
 * @example 距离为半径的一半时以平方距离平滑衰减
 *   influence({"x":0,"y":0,"range":10,"amount":1},3,4)
 *   // → 0.5625
 * @example 位于影响边界的星点不动
 *   influence({"x":0,"y":0,"range":10,"amount":1},6,8)
 *   // → 0
 */
export function influence(spot, x, y) {
  const dx = x - spot.x,
    dy = y - spot.y
  // 平方距离可直接与作用半径的平方比较，省去逐粒子开方。
  // 权重在边缘以二次曲线衰减到零，使位移在作用范围外平滑消失。
  const t = 1 - (dx * dx + dy * dy) / (spot.range * spot.range)
  return t > 0 ? spot.amount * t * t : 0
}

/**
 * 小图围绕天体轮廓确认点击，大特写围绕实际落点展开。
 * 色调由当前天体传入。半径只增不减，透明度单调下降。
 * @param ctx 保留外层裁剪、光照和透明度的绘图上下文。
 * @param {Spot|null} spot 命中点，纯悬停时跳过绘制。
 * @param radius 投影半径，决定光圈起始尺寸与传播距离。
 * @param color 逗号分隔的三个颜色通道。
 * @param cx 小星球的中心横坐标。
 * @param cy 小星球的中心纵坐标。
 */
export function paintPulse(ctx, spot, radius, color, cx = 0, cy = 0) {
  if (!spot?.pulse) return
  const { x, y, phase } = spot.pulse
  // 总览的小天体从轮廓外扩散，保留整颗行星的可读性。
  // 较大的近景从实际点击处扩散，以便辨认用户触碰的纹理位置。
  const small = radius < 45
  const start = small ? radius + 2 : 5
  const travel = clamp(radius * 0.36, 14, 52)
  const r = start + travel * (1 - (1 - phase) ** 2)
  const ox = small ? cx : x,
    oy = small ? cy : y
  ctx.save()
  ctx.globalAlpha *= 0.52 * (1 - phase) ** 2
  const haze = ctx.createRadialGradient(ox, oy, 0, ox, oy, r)
  haze.addColorStop(0, 'rgba(' + color + ',.05)')
  haze.addColorStop(0.84, 'rgba(' + color + ',.25)')
  haze.addColorStop(1, 'rgba(' + color + ',0)')
  ctx.fillStyle = haze
  ctx.beginPath()
  ctx.arc(ox, oy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgb(' + color + ')'
  ctx.lineWidth = 1.15
  ctx.stroke()
  ctx.restore()
}
