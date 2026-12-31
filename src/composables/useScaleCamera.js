/**
 * 宇宙尺度的独立镜头。
 * 屏幕正在显示的位置和用户意图到达的位置可能暂时不同。
 * 通过最后一次提交回调同步地址，避免拖动产生大量历史记录。
 * @module composables/useScaleCamera
 * @see [useScale.js](./useScale.js) 调用入口 · useScaleCamera
 * @see [scale.test.js](../../tests/scale.test.js) 回归用例 · useScaleCamera
 */
import { onScopeDispose, ref } from 'vue'
import { clampScale, flightDuration, flightProgress, followScale, mix, wheelStep } from '../transitions/scaleMotion.js'

/**
 * 画布、视野读数与文字取同一镜头值。只在直接操作滑杆时让手柄紧跟指针。
 * 管理显示指数、滑块位置和目标值。
 * 按钮按指定时长飞行，拖动与滚轮允许中途改变目标。
 * @param initial 初次显示的距离指数。
 * @param reduced 跟踪系统动效偏好的媒体查询。
 * @param commit 抵达目标后接收最终指数的回调。
 * @returns 手柄与镜头读数、定位和增量移动接口。
 */
export function useScaleCamera(initial, reduced, commit) {
  const value = ref(initial)
  const handle = ref(initial)
  const destination = ref(null)
  let target = initial,
    frame = 0,
    animation = null

  /**
   * 停止插值并把手柄收回当前视野。
   * 离开章节时清掉目标，防止返回时补播。
   */
  function stop() {
    cancelAnimationFrame(frame)
    frame = 0
    animation = null
    destination.value = null
    target = handle.value = value.value
  }
  /**
   * 取消在途动画并同步三个位置。
   * 适用于首次加载、外部链接和低动效模式。
   * @param x 镜头期望到达的尺度指数。
   */
  function reset(x) {
    stop()
    value.value = handle.value = target = clampScale(x)
  }
  /**
   * 按当前输入类型推进镜头。
   * 限制长帧的时间步长，精确到达目标后仅提交一次。
   * @param time 与帧循环同源的毫秒时间戳。
   */
  function tick(time) {
    const motion = animation
    if (!motion) return
    const dt = Math.min(86, Math.max(1, time - motion.last))
    motion.last = time
    if (reduced.matches) value.value = target
    else if (motion.kind === 'flight') {
      const t = (time - motion.start) / motion.duration
      value.value = t >= 1 ? target : mix(motion.from, target, flightProgress(t))
    } else value.value = followScale(value.value, target, dt, motion.kind === 'drag')
    if (motion.kind !== 'drag') handle.value = value.value
    if (value.value === target) {
      stop()
      commit(target)
    } else frame = requestAnimationFrame(tick)
  }
  /**
   * 设定新的观测指数与移动方式。
   * 连续拖动或滚轮手势复用帧循环，按钮飞行则从眼前位置重新计时。
   * @param x 镜头期望到达的尺度指数。
   * @param kind 飞行、拖动或滚轮输入模式。
   */
  function move(x, kind) {
    const next = clampScale(x)
    if (kind === 'drag') handle.value = next
    if (reduced.matches || Math.abs(next - value.value) < 0.0001) {
      reset(next)
      commit(next)
      return
    }
    destination.value = kind === 'flight' ? next : null
    target = next
    if (animation?.kind === kind && kind !== 'flight') return
    cancelAnimationFrame(frame)
    const time = performance.now()
    animation = { kind, start: time, last: time, from: value.value, duration: flightDuration(target - value.value) }
    frame = requestAnimationFrame(tick)
  }
  /**
   * 根据增量方向决定是否沿用惯性。
   * 越过边界后保持端点，反向操作立即从实际读数起步。
   * @param delta 带符号的尺度增量。
   * @returns 本次请求是否产生有效位移。
   */
  function nudge(delta) {
    if (!delta) return false
    // 同向滚动累积距离。反向或接管按钮动画时，从眼前的视野出发，消除旧惯性。
    const continuing = animation?.kind === 'wheel' && (target - value.value) * delta > 0
    const origin = continuing ? target : value.value
    const next = clampScale(origin + delta)
    if (origin === next) {
      if (!continuing && animation) stop()
      return false
    }
    move(next, 'wheel')
    return true
  }
  /**
   * 仅在明确使用 Alt 缩放时接管滚轮。
   * 页面普通滚动、浏览器快捷键和已消费的事件交给原处理者。
   * @param event 触发本次操作的原生事件。
   */
  function wheel(event) {
    if (!event.altKey || event.defaultPrevented || !event.cancelable) return
    const step = wheelStep(event)
    if (!step) return
    // 按住 Alt 表示明确缩放，抵达两端后也不把同一次滚动转交给页面。
    event.preventDefault()
    nudge(step)
  }
  onScopeDispose(stop)
  return {
    /** 当前展示的指数，更新时驱动图层混合。 */
    value,
    /** 输入控件显示的位置，拖动时直接跟手。 */
    handle,
    /** 跳转时立即标出停靠点，拖动和滚轮接管时清空。 */
    destination,
    /** 立即放置镜头并清掉旧目标。 */
    reset,
    /** 在当前画面中止运动，清除惯性。 */
    stop,
    /** 从已请求的目标继续增减视野。 */
    nudge,
    /** 判断滚轮应交给页面还是镜头。 */
    wheel,
    /** 运动未结束时禁止把中间读数写入地址。 */
    isMoving: () => !!animation,
    /** 定时到达选定锚点。 */
    fly: (x) => move(x, 'flight'),
    /** 以短时间常数追随连续输入。 */
    scrub: (x) => move(x, 'drag'),
  }
}
