/**
 * 页面操作的反馈仅控制呈现。选择和焦点仍由原来的原生按钮、路由和表单处理。
 * 采用局部指令，避免在整个文档上观察每个元素的变化。
 * @module transitions/feedback
 */
import { timing } from './tuning.js'

const tracks = new WeakMap()

/**
 * 根据实际排版放置分段按钮的共用底色。
 * offsetLeft 和 offsetTop 属于滚动内容的坐标系。手机横向滑动时，
 * 指示器和按钮移动相同的距离，也不会把按下时的缩小计入尺寸。
 */
function align(group) {
  const control = tracks.get(group)
  if (!control) return
  // 尺度镜头可能还在路上，按钮先指向用户刚选的目的地。
  // 没有待抵达目标时才回到当前已确认的选择。
  const button = group.querySelector('button[data-destination]') ?? group.querySelector('button[aria-pressed="true"]')
  // 折叠状态下无法准确测量按钮，撤下高亮标记并等待下一次布局。
  if (!button?.offsetWidth) {
    delete group.dataset.aligned
    if (control.active) control.observer.unobserve(control.active)
    control.active = null
    return
  }
  // 每组仅观察容器和当前按钮，切换前解除旧按钮的观察。
  // 未选中项的文字变化无需为每一项保留单独的观察器。
  if (control.active !== button) {
    if (control.active) control.observer.unobserve(control.active)
    control.active = button
    control.observer.observe(button)
  }
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = button
  group.style.setProperty('--pill-x', offsetLeft + 'px')
  group.style.setProperty('--pill-y', offsetTop + 'px')
  group.style.setProperty('--pill-width', offsetWidth + 'px')
  group.style.setProperty('--pill-height', offsetHeight + 'px')
  // 四个几何量全部写入后才显示底色，避免首帧从坐标原点飞入。
  group.dataset.aligned = ''
}

// 首次挂载直接就位。只有选项改变时才从旧位置滑过去。
// 尺寸观察器处理断点、字体和换行，逐帧更新的画布不会反复强制读布局。
export const vGlide = {
  mounted(group) {
    // 没有尺寸观察能力时保留原有选中样式，不显示位置未经测量的滑块。
    if (typeof ResizeObserver === 'undefined') return
    group.dataset.track = ''
    const observer = new ResizeObserver(() => align(group))
    tracks.set(group, { observer, active: null })
    observer.observe(group)
    align(group)
  },
  updated(group, { value, oldValue }) {
    // 组件重绘可能来自每帧变化的动画状态，只有选择变化才主动测量。
    if (value !== oldValue) align(group)
  },
  unmounted(group) {
    tracks.get(group)?.observer.disconnect()
    tracks.delete(group)
  },
}

// 只对离散数据变化做一次短距离上移。数字在同一帧已经是真实终值，
// 不在两个测量值之间编造读数，也不逐帧触发读屏软件。
const rolls = new WeakMap()
export const vReadout = {
  updated(element, { value, oldValue }) {
    if (value === oldValue || !element.animate) return
    rolls.get(element)?.cancel()
    // 快速切换指标时，先撤销前一次位移，再按此刻的动态效果偏好决定是否重播。
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const effect = element.animate(
      [
        { translate: '0 0.27em', opacity: 0.36 },
        { translate: '0 0', opacity: 1 },
      ],
      { duration: timing.readout, easing: 'cubic-bezier(.2,.68,.24,1)' },
    )
    rolls.set(element, effect)
  },
  unmounted(element) {
    rolls.get(element)?.cancel()
    rolls.delete(element)
  },
}
