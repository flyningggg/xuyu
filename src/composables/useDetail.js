/**
 * 单天体档案的路由状态。
 * 地址携带的来源必须同时匹配任务和天体，才可作为返回线索。
 * 封面、物理资料和附加实验使用相同的当前记录。
 * @module composables/useDetail
 * @see [experience.js](./experience.js) 调用入口 · useDetail
 */
import { ref, computed, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ease } from '../transitions/motion.js'
import { hosts, missions, find } from '../data/index.js'
import { disks } from '../data/observations.js'

/**
 * 根据当前天体派生详情页可选内容。
 * 所有天体都有外观，仅地球显示剖面，有日心距离才提供轨道读数。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @returns 天体、来源、封面进度和实验开关。
 */
export function useDetail({ shell }) {
  const { reducedMotion } = shell
  const route = useRoute()

  const detailEntry = shallowRef(null),
    compareButton = ref(null)
  const detailScene = ref(null),
    detailHeading = ref(null)
  const portraitStage = ref(null),
    detailSheet = ref(null),
    cover = ref(1)
  /**
   * 用已滚过的封面高度控制特写与完整天体之间的变换。
   * 向上回到大图时恢复外观模式，避免剖面占据封面。
   */
  function positionPortrait() {
    if (!portraitStage.value) return
    const fraction = window.scrollY / Math.max(1, portraitStage.value.clientHeight)
    cover.value = reducedMotion.matches ? Number(fraction < 0.5) : 1 - ease(fraction)
    if (fraction < 0.42 && bodyMode.value !== '外部形态') bodyMode.value = '外部形态'
  }
  /**
   * 将资料区移到视口起点并转移焦点。
   * 焦点移动不再引起一次额外的页面滚动。
   */
  function showFacts() {
    detailSheet.value?.scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'instant' : 'smooth' })
    detailSheet.value?.focus({ preventScroll: true })
  }
  const cassini = ref(false),
    moonLab = ref(false)
  watch(
    () => route.fullPath,
    () => {
      cassini.value = false
      moonLab.value = false
    },
  )
  const earthLayer = ref(1)
  const bodyMode = ref('外部形态')
  const currentBody = computed(() => find(route.params.id))
  const sourceMission = computed(() =>
    route.query.from === 'history'
      ? missions.find((m) => String(m.id) === route.query.mission && m.body === route.params.id)
      : null,
  )
  const disk = computed(() => disks[route.params.id])
  const focusedHost = computed(() => hosts[currentBody.value?.id])
  const bodyModes = computed(() =>
    currentBody.value?.id === 'earth'
      ? ['外部形态', '内部结构', '轨道特征']
      : currentBody.value?.au
        ? ['外部形态', '轨道特征']
        : ['外部形态'],
  )
  return {
    /** 进入本页的卡片位置与历史地址。 */
    detailEntry,
    /** 从比较页返回时接收键盘焦点的按钮。 */
    compareButton,
    /** 当前详情的轨道或单体画布，供转场取景。 */
    detailScene,
    /** 通过搜索直达时聚焦的天体标题。 */
    detailHeading,
    /** 决定封面收缩距离的布局区域。 */
    portraitStage,
    /** 数据区节点，用于跳过大图。 */
    detailSheet,
    /** 封面所占权重，零表示完整天体已就位。 */
    cover,
    /** 根据实际滚动距离在特写与全景之间插值。 */
    positionPortrait,
    /** 将数据区对齐到可读位置并交出焦点。 */
    showFacts,
    /** 土星回望实验的显示开关。 */
    cassini,
    /** 月球自转实验的显示开关。 */
    moonLab,
    /** 地球剖面被点亮的层号。 */
    earthLayer,
    /** 当前显示外观、地层还是轨道。 */
    bodyMode,
    /** 按照路径参数解析的天体，未收录时为空。 */
    currentBody,
    /** 任务编号和目标天体都匹配时生效的返回线索。 */
    sourceMission,
    /** 仅星系有星盘直径与本地位置说明。 */
    disk,
    /** 从卫星资料返回近景所需的母行星编号。 */
    focusedHost,
    /** 按数据完整度生成的视图按钮。 */
    bodyModes,
  }
}
