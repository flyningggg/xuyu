/**
 * 时间轴的分类与阅读位置计算。
 * 列表下标只在当前筛选结果内有效，选择状态则使用任务原始编号。
 * 点击节点和正文滚动都通过相同的基线决定当前任务。
 * @module utils/historyTrack
 * @see [useHistory.js](../composables/useHistory.js) 调用入口 · lunarSeries、matchesType
 * @see [useReadingPosition.js](../router/useReadingPosition.js) 调用入口 · lunarSeries
 * @see [useChapterFlights.js](../transitions/useChapterFlights.js) 调用入口 · matchesType
 * @see [history.test.js](../../tests/history.test.js) 回归用例 · lunarSeries、matchesType、nearestEntry
 */
export const lunarSeries = '中国探月'

/**
 * 检查一条航天记录是否属于所选分类。
 * 中国探月跨越多种任务类型，按任务名称的系列前缀判定。
 * @param mission 航天任务表中的记录。
 * @param category 当前选择的任务类型。
 * @returns 事件是否通过类型筛选。
 * @example 按系列找到一项月背任务
 *   matchesType({"name": "嫦娥四号"}, "中国探月")
 *   // → true
 * @example 名称相近的其它任务不会混入
 *   matchesType({"name": "阿尔忒弥斯一号"}, "中国探月")
 *   // → false
 * @example 普通分类按任务类型匹配
 *   matchesType({"type": "载人航天"}, "载人航天")
 *   // → true
 */
export function matchesType(mission, category) {
  if (category === lunarSeries) return mission.name.startsWith('嫦娥')
  return category === '全部任务' || mission.type === category
}

/**
 * 年份只用来显示。同年有多次任务，滚动与跳转始终使用独立的任务 ID。
 * 在按文档顺序排列的事件中寻找阅读位置。
 * 阅读线越过两篇顶部的中点时交给下一篇，避免按相同年份合并。
 * @param tops 按阅读顺序排列的事件顶部位置。
 * @param line 当前屏幕的阅读基线。
 * @returns 当前筛选结果中的位置。
 * @example 阅读线在第一项之前
 *   nearestEntry([80, 320, 500], 0)
 *   // → 0
 * @example 尚未跨过两项的中点
 *   nearestEntry([80, 320, 500], 199)
 *   // → 0
 * @example 到达中点时切到后一项
 *   nearestEntry([80, 320, 500], 200)
 *   // → 1
 * @example 滚到列表末端后保持最后一项
 *   nearestEntry([80, 320, 500], 720)
 *   // → 2
 */
export function nearestEntry(tops, line) {
  let best = 0
  for (let i = 1; i < tops.length; i++) {
    if (line < (tops[i - 1] + tops[i]) / 2) break
    best = i
  }
  return best
}

/**
 * 根据可读区域的剩余高度选择阅读线。
 * 上下限让短视口保留边距，同时避免长屏需要滚过过多内容。
 * @param available 排除固定区域后剩余的高度。
 * @returns 相对可读区域顶部的像素偏移。
 * @example 横屏手机保留最小边距
 *   readingOffset(180)
 *   // → 16
 * @example 按扣除固定内容后的高度定位
 *   readingOffset(426)
 *   // → 78
 * @example 高屏不把重点事件压到下方
 *   readingOffset(900)
 *   // → 176
 */
export function readingOffset(available) {
  return Math.max(16, Math.min(176, (available - 226) * 0.39))
}
