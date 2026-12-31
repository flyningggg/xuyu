/**
 * 航天历史与回望之间的共享状态。
 * 地区和类别需要跨视图保存，正在阅读的事件由时间轴按页面位置推断。
 * 场景切换采用短延迟，快速经过时不触发整页变色。
 * @module composables/useHistory
 * @see [experience.js](./experience.js) 调用入口 · useHistory
 */
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { missions } from '../data/index.js'
import { nightScene } from '../utils/night.js'
import { lunarSeries, matchesType } from '../utils/historyTrack.js'

/**
 * 维护地区、任务类型和暗场切换。
 * 导航覆盖层在场时保持普通底色，避免飞行途中闪入夜景。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @param modules.layout 章节占位区域与连续滚动进度。
 * @param modules.solarState 选中行星、卫星和聚焦层级。
 * @returns 供时间轴和收尾章节共同使用的状态。
 */
export function useHistory({ shell, layout, solarState }) {
  const { continuous, chapterJump, bodyMotion, activeChapter } = shell
  const { openingProgress, pullback } = layout
  const { solarSatellite } = solarState
  const route = useRoute()

  const region = ref('全球'),
    category = ref('全部任务')
  const historyView = ref(null),
    closingFade = ref(0)
  /**
   * 从已挂载的时间轴读取可见节点。
   * 主线视图卸载后返回空值，收尾画面无需持有节点引用。
   * @returns 可供粒子接续的轨道位置快照。
   */
  const readClosingRail = () => historyView.value?.captureClosingRail()
  const voyage = ref(false),
    night = ref('')
  const destination = computed(() =>
    continuous.value && !chapterJump.value && !bodyMotion.value
      ? nightScene(activeChapter.value, solarSatellite.value, openingProgress.value, pullback.value, voyage.value)
      : '',
  )
  watch(destination, (scene, _, cleanup) => {
    // 一次扫过多个年份时，跳过短暂经过的暗场。
    if (!scene) {
      night.value = ''
      return
    }
    const timer = setTimeout(
      () => {
        night.value = scene
      },
      scene === 'voyage' ? 290 : 60,
    )
    cleanup(() => clearTimeout(timer))
  })
  /**
   * 确保指定事件不会被当前筛选隐藏。
   * 只放宽冲突的条件，保留与任务相容的选择。
   * @param mission 需要从搜索或深链接定位的任务。
   */
  function revealMission(mission) {
    if (region.value !== '全球' && region.value !== mission.region) region.value = '全球'
    if (!matchesType(mission, category.value)) category.value = '全部任务'
  }
  /**
   * 恢复探月系列或直达单个任务。
   * 先确定系列，再检查任务是否仍在筛选结果内。
   */
  function syncHistoryRoute() {
    if (route.name === 'history') {
      if (route.query.series === 'change') category.value = lunarSeries
      else if (missions.some((m) => m.type === route.query.type)) category.value = route.query.type
      if (route.query.region === 'cn') region.value = '中国'
      const mission = missions.find((m) => String(m.id) === route.query.mission)
      if (mission) revealMission(mission)
    }
  }
  return {
    /** 地区选择在进入天体详情后继续保存。 */
    region,
    /** 可选普通类别或跨类别的中国探月系列。 */
    category,
    /** 供导航定位、读取时间轴节点的位置引用。 */
    historyView,
    /** 时间轴末尾向回望交接的透明度权重。 */
    closingFade,
    /** 返回屏幕内可参与终章汇聚的节点。 */
    readClosingRail,
    /** 旅行者一号进入阅读区时触发暗场。 */
    voyage,
    /** 应用短延迟后实际展示的背景主题。 */
    night,
    /** 放宽会隐藏目标任务的筛选条件。 */
    revealMission,
    /** 从任务直达链接恢复筛选与选中线索。 */
    syncHistoryRoute,
  }
}
