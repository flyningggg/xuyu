/**
 * 跨页短动画的时钟与点击判定。
 * 所有时长以毫秒传入，调用者可通过运动对象结束等待。
 * 常用缓动统一从数值工具转导，避免导航与画布各自维护曲线。
 * @module transitions/motion
 * @see [useArchive.js](../composables/useArchive.js) 调用入口 · ease
 * @see [useComparison.js](../composables/useComparison.js) 调用入口 · ease、animateFlight、plainClick
 * @see [useDetail.js](../composables/useDetail.js) 调用入口 · ease
 * @see [navigation.test.js](../../tests/navigation.test.js) 回归用例 · plainClick、ease
 */
import { clamp, mix, ease } from '../utils/interpolation.js'
export { clamp, mix, ease }
/**
 * 用单个可取消的帧循环驱动短转场。
 * 在过渡对象上保存完成回调，外部中断仍能释放等待的导航流程。
 * @param motion 保存帧编号与结束回调的过渡对象。
 * @param duration 动画持续的毫秒数。
 * @param draw 同时接收缓动进度和原始进度的绘制函数。
 * @returns 在最后一帧或主动结束时兑现的 Promise。
 */
export function animateFlight(motion, duration, draw) {
  return new Promise((resolve) => {
    let start
    motion.finish = resolve
    /**
     * 从首次实际绘制开始计时。
     * 同时传递缓动值和原始进度，让不同图层按各自时序交接。
     * @param time 与帧循环同源的毫秒时间戳。
     */
    function tick(time) {
      start ??= time
      const progress = clamp((time - start) / duration)
      draw?.(ease(progress), progress)
      if (progress < 1) motion.frame = requestAnimationFrame(tick)
      else resolve()
    }
    motion.frame = requestAnimationFrame(tick)
  })
}
/**
 * 判断链接是否可以交给站内过渡处理。
 * 保留组合键、新标签页和已被组件拦截的操作。
 * @param event 触发本次操作的原生事件。
 * @returns 是否为未处理的普通主键点击。
 * @example 普通点击可使用站内动画
 *   plainClick({"button": 0})
 *   // → true
 * @example 保留鼠标中键打开新标签的行为
 *   plainClick({"button": 1})
 *   // → false
 * @example 组合键由浏览器处理
 *   plainClick({"button": 0, "ctrlKey": true})
 *   // → false
 * @example 已由子组件处理的点击不再转场
 *   plainClick({"button": 0, "defaultPrevented": true})
 *   // → false
 */
export function plainClick(event) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}
