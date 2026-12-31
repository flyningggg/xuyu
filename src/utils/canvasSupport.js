/**
 * 统一处理交互画布用到的可选浏览器接口。
 * 正常路径仍交给浏览器绘制圆角、判断可见性。
 * 降级只负责恢复相同的标签轮廓和启停条件，不引入全局补丁。
 * @module utils/canvasSupport
 */

/**
 * 绘制真实比例模式中的行星名称底板。
 * 这里的坐标是投影后的 CSS 像素，像素密度已经由画布变换处理。
 * 外轮廓宽 50、高 26，垂直半径 13 与原有命中区一致。
 * 调用方负责 beginPath 和填色，以便继续使用选中态的透明度。
 * @param {CanvasRenderingContext2D} ctx 当前轨道画布。
 * @param {number} x 文字中心横坐标。
 * @param {number} y 文字中心纵坐标。
 */
export function traceOrbitLabel(ctx, x, y) {
  const halfWidth = 25
  const radius = 13
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x - halfWidth, y - radius, halfWidth * 2, radius * 2, radius)
    return
  }

  // 由右端半圆沿顺时针方向绕回左端。
  // arc 自动连接两段弧之间的底边，闭合路径补齐顶边。
  const offset = halfWidth - radius
  ctx.arc(x + offset, y, radius, -Math.PI / 2, Math.PI / 2)
  ctx.arc(x - offset, y, radius, Math.PI / 2, (3 * Math.PI) / 2)
  ctx.closePath()
}

/**
 * 计算一个未旋转的画布边框与视口的交集。
 * 两个轴都采用视口坐标，所以无需叠加页面的滚动量。
 * 画布在首次布局前可能只有零宽或零高，这时不启动动画。
 * @param {DOMRectReadOnly} rect 目标元素的边界矩形。
 * @param {number} width 视口宽度，单位为 CSS 像素。
 * @param {number} height 视口高度，单位为 CSS 像素。
 * @returns {number} 画布露出的面积占自身总面积的比例。
 * @example 实验刚露出四成，达到播放阈值
 *   visibleFraction({"left":0,"top":60,"right":100,"bottom":160,"width":100,"height":100}, 100, 100)
 *   // → 0.4
 * @example 横纵各露出一半，可见面积只剩四分之一
 *   visibleFraction({"left":-50,"top":-50,"right":50,"bottom":50,"width":100,"height":100}, 100, 100)
 *   // → 0.25
 * @example 元素刚好贴住视口右侧，尚未进入画面
 *   visibleFraction({"left":100,"top":0,"right":160,"bottom":30,"width":60,"height":30}, 100, 100)
 *   // → 0
 * @example 布局尚未得到有效高度时不启动实验
 *   visibleFraction({"left":20,"top":20,"right":80,"bottom":20,"width":60,"height":0}, 100, 100)
 *   // → 0
 */
export function visibleFraction(rect, width, height) {
  if (rect.width <= 0 || rect.height <= 0) return 0
  const dx = Math.min(width, rect.right) - Math.max(0, rect.left)
  const dy = Math.min(height, rect.bottom) - Math.max(0, rect.top)
  if (dx <= 0 || dy <= 0) return 0
  return (dx * dy) / (rect.width * rect.height)
}

/**
 * 让任务分镜、轨道和实验在离开视口后暂停。
 * 实验需要露出四成才播放，另外两类画布露出一部分即可。
 * 两条路径都提供 disconnect，组件卸载时可以用相同顺序释放资源。
 * @param {Element} element 实际参与布局的画布。
 * @param {(visible: boolean) => void} onChange 收到可见性后由调用者决定是否播放。
 * @param {number} minimum 可见面积下限，取值在 0 到 1 之间。
 * @returns {{disconnect: () => void}} 与本次挂载对应的观察句柄。
 */
export function observeCanvas(element, onChange, minimum = 0) {
  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(
      ([entry]) => onChange(entry.isIntersecting && (!minimum || entry.intersectionRatio >= minimum)),
      minimum ? { threshold: [0, minimum] } : undefined,
    )
    observer.observe(element)
    return observer
  }

  // 仅在缺少原生观察器时读取布局。快速滚动时多个事件合并为一次测量。
  // 初始状态保留为 undefined，保证首次测量即使离屏也通知调用者。
  let pending = null
  let previous
  function measure() {
    pending = null
    const ratio = visibleFraction(element.getBoundingClientRect(), window.innerWidth, window.innerHeight)
    const visible = ratio > 0 && ratio >= minimum
    if (previous === visible) return
    previous = visible
    onChange(visible)
  }
  function schedule() {
    if (pending === null) pending = requestAnimationFrame(measure)
  }

  // 捕获嵌套滚动容器的事件，不拦截滚轮或触摸操作。
  // 图片加载和布局换行也会改变画布尺寸，单靠窗口事件可能漏掉这些变化。
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
  resize?.observe(element)
  window.addEventListener('scroll', schedule, { capture: true })
  window.addEventListener('resize', schedule)
  schedule()
  return {
    disconnect() {
      // 先撤销测量来源，再清除上一帧已经排队的任务。
      resize?.disconnect()
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
      if (pending !== null) cancelAnimationFrame(pending)
      pending = null
    },
  }
}
