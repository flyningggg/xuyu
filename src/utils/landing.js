/**
 * 从页面元素定位档案和时间轴。
 * 矩形读取的是视口位置，返回给路由的数值则采用文档坐标。
 * 吸顶栏与堆叠布局都会影响最终目标。
 * @module utils/landing
 * @see [index.js](../router/index.js) 调用入口 · archiveTop、missionTop
 * @see [useChapterFlights.js](../transitions/useChapterFlights.js) 调用入口 · archiveTop
 * @see [HistoryView.vue](../views/HistoryView.vue) 调用入口 · missionTop、historyMetrics
 */
import { readingOffset } from './historyTrack.js'

/**
 * 直达档案时，固定展区要停在三张卡片都已展开的位置。
 * 常规滚动和“返回原卡片”仍走各自的滚动位置，不强制吸附。
 * 计算直达档案时应滚到的文档位置。
 * 使用真实的粘滞停留距离，布局不再停留时退化为普通对齐。
 * @param section 档案章节的根元素。
 * @param headerHeight 顶部导航占用的像素高度。
 * @returns 展开后的页面纵向滚动值。
 */
export function archiveTop(section, headerHeight) {
  const gallery = section.querySelector('.archive-passage')
  const stage = gallery.querySelector('.archive-stage')
  const dwell = Math.max(0, gallery.offsetHeight - stage.offsetHeight)
  return window.scrollY + gallery.getBoundingClientRect().top - headerHeight - 6 + dwell * 0.96
}

/**
 * 点击、直接打开地址和滚动共用同一条阅读基线。小屏需避开上方的粒子画布。
 * 为时间轴和正文计算共同的阅读基线。
 * 从 CSS 自定义属性读取堆叠状态，避免重复维护响应式断点。
 * @param dock 已经挂载的时间轴工具栏。
 * @returns 吸顶下沿、正文起点、偏移和阅读线。
 */
export function historyMetrics(dock) {
  const stage = dock.nextElementSibling.querySelector('.story-visual')
  const dockEnd = parseFloat(getComputedStyle(dock).top) + dock.offsetHeight
  const stacked = getComputedStyle(stage).getPropertyValue('--stacked').trim() === '1'
  const start = dockEnd + (stacked ? stage.offsetHeight : 0)
  const offset = readingOffset(innerHeight - start)
  return {
    /** 顶部导航和时间轴占用区域的下边界。 */
    dockEnd,
    /** 窄屏下还要留出分镜插图的高度。 */
    start,
    /** 阅读基线距正文上边缘的距离。 */
    offset,
    /** 与事件边界直接比较的视口纵坐标。 */
    line: start + offset,
  }
}

/**
 * 将事件的视口位置换算为文档滚动目标。
 * 减去当前屏幕的阅读基线，使直达和自由滚动选中相同节点。
 * @param entry 任务正文所在的节点。
 * @param dock 已经挂载的时间轴工具栏。
 * @returns 滚动到指定任务时所需的页面位置。
 */
export function missionTop(entry, dock) {
  return window.scrollY + entry.getBoundingClientRect().top - historyMetrics(dock).line
}
