/**
 * 独立实验的播放控制器。
 * 短演示采用自身的时间轴，可独立于主线的公转倍速暂停或重放。
 * 画布不可见和标签页隐藏是两种不同的暂停条件。
 * @module composables/useExhibit
 * @see [GravityLab.vue](../components/astronomy/GravityLab.vue) 调用入口 · useExhibit
 * @see [MoonLab.vue](../components/astronomy/MoonLab.vue) 调用入口 · useExhibit
 * @see [SaturnView.vue](../components/astronomy/SaturnView.vue) 调用入口 · useExhibit
 */
import { observeCanvas } from '../utils/canvasSupport.js'
import { bindContact } from '../rendering/particles/contact.js'
import { onMounted, onUnmounted, ref } from 'vue'

/**
 * 为独立演示维护播放进度和画布尺寸。
 * 所有绘制函数接收归一化进度，可由拖动或时钟驱动。
 * @param paint 接收绘制上下文的回调。
 * @param {object} options 演示的计时选项。
 * @param options.duration 完整播放一个周期的毫秒数。
 * @param options.loop 到达终点后是否继续循环。
 * @param options.still 减少动态效果时采用的代表帧进度。
 * @returns 画布引用、播放状态和时间控制接口。
 */
export function useExhibit(paint, { duration, loop = false, still = 1 }) {
  const canvas = ref(null),
    progress = ref(0),
    playing = ref(true)
  // 静态代表帧由具体实验决定，组件首次挂载就遵守系统的动态效果偏好。
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const reduced = ref(media.matches)
  let contact
  let frame,
    resize,
    intersection,
    previous = 0,
    visible = false,
    ctx,
    width,
    height
  if (reduced.value) {
    progress.value = still
    playing.value = false
  }
  /**
   * 绘制当前进度所对应的一帧。
   * 初始布局还没有可用面积时，留给尺寸观察器触发首绘。
   */
  function render() {
    if (ctx && width && height) paint(ctx, width, height, progress.value)
  }
  /**
   * 取消短场景的下一帧并清除旧时间基准。
   * 恢复时从当前进度开始，隐藏期间的时间不会补算。
   */
  function stop() {
    cancelAnimationFrame(frame)
    frame = previous = 0
  }
  /**
   * 把帧间隔换算成一次演示中的相对进度。
   * 循环演示在周期末重入，单次演示停在终点。
   * @param now 当前动画帧的毫秒时间戳。
   */
  function tick(now) {
    frame = 0
    if (!previous || now - previous >= 30) {
      // 每一步用真实经过的毫秒数除以实验总时长。
      // 两台刷新率不同的设备在同一时刻应显示相同的实验阶段。
      const step = previous ? (now - previous) / duration : 0
      previous = now
      const t = progress.value + step
      // 循环实验保留越过终点的余量，连续多圈播放时不会累积整帧误差。
      // 一次性实验停在终点，最后一帧还能由用户拖动重看。
      progress.value = loop ? t % 1 : Math.min(1, t)
      if (!loop && t >= 1) playing.value = false
      render()
    }
    start()
  }
  /**
   * 在画布可见且处于播放状态时请求新帧。
   * 同一时钟至多保留一个等待执行的回调。
   */
  function start() {
    // 用户暂停、滚出视口和标签页隐藏是独立条件。
    // 重新进入视口只检查许可，不主动改变用户选择的播放状态。
    if (!frame && visible && playing.value && !document.hidden) frame = requestAnimationFrame(tick)
  }
  /**
   * 将读数和图形同步定位到给定进度。
   * 定位本身触发一次绘制，暂停时也能预览新位置。
   * @param t 归一化时间。
   * @param resume 定位后是否继续播放。
   */
  function seek(t, resume = false) {
    stop()
    progress.value = t
    playing.value = resume
    render()
    start()
  }
  /**
   * 响应播放与暂停按钮。
   * 已播完的单次演示要从头开始计时。
   */
  function toggle() {
    // 播放到终点后重新从头开始，普通暂停则沿用当前读数。
    seek(progress.value >= 1 ? 0 : progress.value, !playing.value)
  }
  /**
   * 按显示面积和设备像素比重建画布缓冲区。
   * 绘图仍使用逻辑像素，尺寸变化只需要重画当前帧。
   */
  function measure() {
    const el = canvas.value
    if (!el) return
    width = el.clientWidth
    height = el.clientHeight
    // 渲染函数只接收 CSS 逻辑尺寸，后备位图放大后用矩阵统一转换。
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    el.width = Math.max(1, Math.round(width * dpr))
    el.height = Math.max(1, Math.round(height * dpr))
    ctx = el.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    render()
  }
  /**
   * 根据标签页可见状态暂停或唤醒时钟。
   * 保留用户自己选择的播放状态。
   */
  function visibility() {
    document.hidden ? stop() : start()
  }
  /**
   * 响应系统减少动态效果偏好的变化。
   * 静态展示采用调用方指定的代表帧。
   */
  function onMotion() {
    reduced.value = media.matches
    // 系统切换到减少动态效果时定位到静帧。
    // 恢复偏好后保留暂停状态，避免未经输入突然开始运动。
    if (reduced.value) seek(still)
  }
  onMounted(() => {
    // 实验暂停时只重画同一时刻，不能因指针经过自行恢复播放。
    contact = bindContact(
      canvas.value,
      () => {
        if (!frame) render()
      },
      () => visible,
    )
    resize = new ResizeObserver(measure)
    resize.observe(canvas.value)
    // 画布露出四成后才启动实验，快速滚过相邻卡片时减少无效绘制。
    intersection = observeCanvas(
      canvas.value,
      (inView) => {
        visible = inView
        if (visible) {
          render()
          start()
        } else {
          contact?.reset()
          stop()
        }
      },
      0.4,
    )
    document.addEventListener('visibilitychange', visibility)
    media.addEventListener('change', onMotion)
    measure()
  })
  onUnmounted(() => {
    contact?.dispose()
    stop()
    resize.disconnect()
    intersection.disconnect()
    document.removeEventListener('visibilitychange', visibility)
    media.removeEventListener('change', onMotion)
    // 切断后续渲染入口，卸载后到达的重绘请求不会再访问旧画布。
    ctx = null
  })
  return {
    /** 由实验组件绑定的独立画布。 */
    canvas,
    /** 保留用户的播放意愿，离屏暂停不修改该值。 */
    playing,
    /** 从零到一的演示时间。 */
    progress,
    /** 静态模式下选择代表画面的依据。 */
    reduced,
    /** 切换播放状态并重新建立计时起点。 */
    toggle,
    /** 直接定位到指定进度并重绘。 */
    seek,
    /** 用当前尺寸和进度绘制一次。 */
    render,
  }
}
