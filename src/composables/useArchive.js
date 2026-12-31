/**
 * 档案的筛选与选择规则。
 * 推荐区和完整目录可以引用同一天体，但回到页面时要区分原卡片。
 * 飞行路径使用带区域的键，数据查询使用天体编号。
 * @module composables/useArchive
 * @see [experience.js](./experience.js) 调用入口 · useArchive
 */
import { ref, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ease } from '../transitions/motion.js'
import { filterBodies } from '../utils/search.js'
import { bodies, find } from '../data/index.js'

/**
 * 管理类别、关键词和双选模式。
 * 三张代表性档案使用独立的起浮和展开进度，查询只影响完整目录。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @param modules.layout 章节占位区域与连续滚动进度。
 * @param modules.bodyFlights 共享天体的转场动作。
 * @returns 目录引用、筛选结果与选取动作。
 */
export function useArchive({ shell, layout, bodyFlights }) {
  const { transferFrame, reducedMotion } = shell
  const { archiveProgress } = layout

  const { openArchiveBody } = bodyFlights
  const route = useRoute()
  const router = useRouter()

  const catalogue = ref(null)
  const filter = ref('全部'),
    query = ref(''),
    selecting = ref(false),
    picks = ref([])
  const categories = ['全部', '行星', '恒星', '卫星', '星系']
  // 每颗天体分别设置开始浮现和展开卡片的阈值。
  // 位移量以各自卡片为基准，列宽变化时仍保留相对关系。
  const featured = [
    { body: find('earth'), emerge: 0.1, expand: 0.34, x: '35%', y: '-32px', zoom: 1.05 },
    { body: find('saturn'), emerge: 0.2, expand: 0.47, x: '-10%', y: '24px', zoom: 0.98 },
    { body: find('andromeda'), emerge: 0.29, expand: 0.6, x: '-34%', y: '-38px', zoom: 1.08 },
  ]
  // 自由滚动直接使用序幕进度，导航直达时再乘以落点展开权重。
  const featuredFrames = computed(() =>
    featured.map((item) => {
      const arrival = transferFrame.value?.arrival
      const progress = archiveProgress.value * (arrival?.kind === 'archive' ? ease(arrival.progress / 0.92) : 1)
      return { ...item, rise: ease((progress - item.emerge) / 0.26), unfold: ease((progress - item.expand) / 0.26) }
    }),
  )
  // 筛选只生成新的结果数组，原始记录及其顺序保持不变。
  const archiveBodies = computed(() => filterBodies(bodies, filter.value, query.value))
  /**
   * 根据选择模式决定打开详情或修改比较对象。
   * 再次点击取消选择，选第三项时保留首项并替换第二项。
   * @param event 触发本次操作的原生事件。
   * @param id 所点击卡片的天体编号。
   */
  function pickObject(event, id) {
    if (!selecting.value) {
      openArchiveBody(event, id, 'catalogue-' + id)
      return
    }
    if (picks.value.includes(id)) picks.value = picks.value.filter((value) => value !== id)
    else picks.value = [...picks.value.slice(0, 1), id]
  }
  /**
   * 把两次选择按先后放在比较页左右两侧。
   * 来源路径和滚动高度只写入历史状态，复制链接不会携带本机位置。
   */
  function goCompare() {
    if (picks.value.length === 2)
      router.push({
        name: 'compare',
        query: { left: picks.value[0], right: picks.value[1] },
        state: { catalogueEntry: { path: route.fullPath, top: window.scrollY } },
      })
  }
  /**
   * 在浏览与双选之间切换。
   * 两种方向都清空已有配对，避免上一次的选择被误用。
   */
  function toggleCompare() {
    selecting.value = !selecting.value
    picks.value = []
  }
  /**
   * 让键盘焦点和视口同时到达完整目录。
   * 先禁止聚焦引起的隐式滚动，再按动效偏好滚动一次。
   */
  function showCatalogue() {
    catalogue.value?.focus({ preventScroll: true })
    catalogue.value?.scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth' })
  }
  return {
    /** 完整目录的定位节点，推荐区不参与这次滚动。 */
    catalogue,
    /** 目录类别，切换时继续使用当前关键词。 */
    filter,
    /** 未规范化的输入值，保留用户原来的大小写。 */
    query,
    /** 为真时卡片作为可按下的按钮。 */
    selecting,
    /** 按选择顺序保存的编号，至多两个。 */
    picks,
    /** 用于生成类别按钮，第一项可解除类别限制。 */
    categories,
    /** 分别计算三张推荐卡的位置与展开权重。 */
    featuredFrames,
    /** 目录筛选结果，始终按原始资料顺序排列。 */
    archiveBodies,
    /** 普通模式打开详情，双选模式切换勾选。 */
    pickObject,
    /** 把两个编号带到对比页，同时记下目录的滚动位置。 */
    goCompare,
    /** 进入或离开双选时清空上次的配对。 */
    toggleCompare,
    /** 将键盘焦点交给完整目录。 */
    showCatalogue,
  }
}
