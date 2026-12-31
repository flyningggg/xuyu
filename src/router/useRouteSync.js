/**
 * 路由提交后的状态恢复。
 * 接收完整路径变化，再按筛选、焦点和镜头各自的规则恢复显示。
 * 浏览记录与标题是派生结果，在当前页面确定后更新。
 * @module router/useRouteSync
 * @see [experience.js](../composables/experience.js) 调用入口 · useRouteSync
 */
import { isReadingUpdate } from './reading.js'
import { watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'

/**
 * 将地址变化分发给相应的页面状态。
 * 先关闭失效的过渡，再恢复参数，防止旧镜头覆盖新地址。
 * 标题以视口中的章节为准，读者自由滚动也能更新标签页。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @param modules.detail 详情相机、入口和文档焦点引用。
 * @param modules.layout 章节占位区域与连续滚动进度。
 * @param modules.solarState 选中行星、卫星和聚焦层级。
 * @param modules.scaleState 尺度镜头和路由参数恢复函数。
 * @param modules.historyState 时间轴筛选与任务定位状态。
 * @param modules.compareState 配对天体、比较指标和画面引用。
 * @param modules.chapterFlights 章节飞行的取消与返回方法。
 */
export function useRouteSync({ shell, detail, layout, solarState, scaleState, historyState, compareState, chapterFlights }) {
  const { menu, continuous, chapterJump, activeChapter, logEvent } = shell
  const { detailEntry, currentBody } = detail
  const { pullback, archiveTravel } = layout
  const { syncSolarRoute } = solarState
  const { activeScale, syncScaleRoute } = scaleState
  const { syncHistoryRoute } = historyState
  const { left, right, metric, chosen, syncComparisonRoute } = compareState
  const { stopChapterJump, stopHomeReturn } = chapterFlights
  const route = useRoute()
  const router = useRouter()

  watch(
    () => route.fullPath,
    () => {
      if (isReadingUpdate(router.currentRoute.value)) return
      detailEntry.value = route.name === 'body' ? (router.options.history.state.archiveEntry ?? null) : null
      if (chapterJump.value && route.fullPath !== chapterJump.value.path) stopChapterJump()
      if (route.name !== 'home') stopHomeReturn()
      menu.value = false
      syncSolarRoute()
      syncHistoryRoute()
      syncScaleRoute()
      syncComparisonRoute()
    },
    { immediate: true },
  )
  // 仅记录明确打开的档案、比较结果和已落定的尺度。快速翻页不计入。
  watch(
    [() => route.fullPath, activeChapter, activeScale, pullback, archiveTravel, chapterJump],
    (_, __, cleanup) => {
      if (route.name === 'body') logEvent('body', route.params.id)
      else if (route.name === 'compare') logEvent('pair', left.value, right.value, metric.value)
      else if (activeChapter.value === 'scale' && pullback.value === 1 && !archiveTravel.value && !chapterJump.value) {
        const timer = setTimeout(() => {
          if (!document.hidden) logEvent('scale', activeScale.value.body)
        }, 1150)
        cleanup(() => clearTimeout(timer))
      }
    },
    { immediate: true, flush: 'post' },
  )
  // 分享链接、标签页与浏览器历史都显示有意义的标题。
  watch(
    [activeChapter, () => route.fullPath],
    () => {
      const labels = {
        solar: '太阳系',
        scale: '宇宙尺度',
        archive: '天体档案',
        history: '航天历史',
        about: '回望',
        team: '小组介绍',
        light: '光的旅程',
        body: currentBody.value?.name ?? '天体档案',
        compare: chosen.value.map((b) => b.name).join('与') + '对比',
      }
      const name = labels[continuous.value ? activeChapter.value : route.name]
      document.title = name ? name + ' · 须臾' : '须臾'
    },
    { immediate: true },
  )
}
