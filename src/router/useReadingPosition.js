/**
 * 页面滚动只改变当前历史项，用户点击导航才新增一条记录。
 * 短暂经过的中间章节不写入地址。旋转、缩放和时间轴仍使用各自的帧时钟。
 * @module router/useReadingPosition
 * @see [experience.js](../composables/experience.js) 调用入口 · useReadingPosition
 */
import { onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { scaleQuery, solarQuery } from './reading.js'
import { timing } from '../transitions/tuning.js'
import { lunarSeries } from '../utils/historyTrack.js'

/**
 * 跟踪连续阅读的落点，浏览器前进和后退由路由同步模块负责。
 * @param {object} modules 主线共享的控制器。
 * @param modules.shell 活动章节、转场状态以及被动替换地址的入口。
 * @param modules.layout 回到开篇期间暂时关闭滚动记录。
 * @param modules.solarState 选择、行星近景和卫星近景三个层次。
 * @param modules.scaleState 由镜头判断视野是否已经稳定。
 * @param modules.historyState 记录任务在原数组中的位置以及生效的筛选条件。
 */
export function useReadingPosition({ shell, layout, solarState, scaleState, historyState }) {
  const router = useRouter()
  const { activeChapter, continuous, chapterJump, bodyMotion, replaceReading } = shell
  const { selected, solarFocus, solarSatellite } = solarState
  const { historyView, category, region } = historyState
  let timer
  // 跨章动画中画布会短暂经过其它章节，浏览地址仍应指向用户选定的终点。
  // 需要在排队和执行时分别检查，防止等待期间有人打开详情。
  const blocked = () => !continuous.value || chapterJump.value || bodyMotion.value || layout.homeReturn.value

  // 时间轴上同一年可能有多个节点，第一次任务的编号 0 也要保留。
  // 筛选后的结果仍然使用原始任务编号，以便在新标签页准确还原。
  function record() {
    if (blocked()) return
    const name = activeChapter.value
    let query = {}
    if (name === 'solar') query = solarQuery(selected.value, solarFocus.value, solarSatellite.value)
    if (name === 'scale') {
      // 尺度镜头在停下时自行提交最终指数。这里仅补记滚动进入的静止场景。
      if (scaleState.scaleCamera.isMoving()) return
      query = scaleQuery(scaleState.exponent.value)
    }
    if (name === 'history') {
      const id = historyView.value?.reading
      if (category.value === lunarSeries) query.series = 'change'
      else if (category.value !== '全部任务') query.type = category.value
      if (region.value === '中国') query.region = 'cn'
      if (id != null) query.mission = String(id)
    }
    return replaceReading({ name, query })
  }

  // 浏览器后退可能在防抖计时期间发生。取消旧页面的待写任务，
  // 防止它在新视图挂载后把刚恢复的地址替换掉。
  const cancel = () => clearTimeout(timer)
  const schedule = () => {
    cancel()
    if (!blocked()) timer = setTimeout(record, timing.readPosition)
  }
  const remove = router.beforeEach(() => {
    cancel()
  })
  // 键盘选中任务或重新筛选也可能改变读数，但未必伴随页面滚动。
  // 等子组件更新完可见条目再读取对外暴露的任务编号。
  watch([activeChapter, () => historyView.value?.reading, category, region], schedule, { flush: 'post' })
  onMounted(() => window.addEventListener('scroll', schedule, { passive: true }))
  onUnmounted(() => {
    cancel()
    remove()
    window.removeEventListener('scroll', schedule)
  })
}
