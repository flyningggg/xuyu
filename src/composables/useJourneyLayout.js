/**
 * 主线章节的几何测量。
 * 布局引用全部由对应视图绑定，位置计算采用视口矩形之差。
 * 共享画布绝对定位在开篇容器内，章节内容仍按文档流排列。
 * @module composables/useJourneyLayout
 * @see [experience.js](./experience.js) 调用入口 · useJourneyLayout
 */
import { ref, computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { clamp, mix } from '../transitions/motion.js'

/**
 * 统一管理主线占位区、滚动测量与标题状态。
 * 窗口和内容高度变化会触发重新测量，章节之间共用相同坐标原点。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @param modules.detail 详情相机、入口和文档焦点引用。
 * @returns 各章 DOM 引用、过渡进度和定位方法。
 */
export function useJourneyLayout({ shell, detail }) {
  const { header, activeChapter, reducedMotion } = shell
  const { portraitStage, cover, positionPortrait, bodyMode } = detail
  const route = useRoute()

  const journey = ref(null)
  const opening = ref(null),
    homeArt = ref(null),
    solarArt = ref(null),
    solarChapter = ref(null)
  const openingScene = ref(null),
    homeHeading = ref(null),
    homeReturn = shallowRef(null),
    homeArriving = ref(false)
  const scaleArt = ref(null),
    scaleChapter = ref(null)
  const archivePassage = ref(null),
    archiveArt = ref(null)
  const openingProgress = ref(0),
    pullback = ref(0),
    archiveTravel = ref(0),
    archiveProgress = ref(0),
    openingStyle = ref('')
  let chapterFrame = 0,
    openingObserver
  const homeScale = ref(0)
  const homeZoom = computed(() => 1 + Number(homeScale.value) * 0.06)
  /**
   * 将文档滚动距离映射到展开、拉远和入馆三个区间。
   * 逐项插值左边距、上边距、宽度和高度，避免强制切换画布。
   * 减少动态效果时只在分界处切换到端点布局。
   */
  function positionOpening() {
    if (!opening.value || !homeArt.value || !solarArt.value || !scaleArt.value || !archiveArt.value) return
    const stage = opening.value.getBoundingClientRect()
    const home = homeArt.value.getBoundingClientRect()
    const solarSlot = solarArt.value.getBoundingClientRect()
    const scaleSlot = scaleArt.value.getBoundingClientRect()
    const gallerySlot = archiveArt.value.getBoundingClientRect()
    const passage = archivePassage.value.getBoundingClientRect()
    const span = solarChapter.value.getBoundingClientRect().top - stage.top
    const scaleStart = scaleChapter.value.getBoundingClientRect().top - stage.top
    // 以导航底边为参照读取已通过的距离，所有节点采用相同的视口坐标系。
    const scrolled = header.value.getBoundingClientRect().bottom - stage.top
    const start = Math.min(56, span * 0.08)
    const finish = span - 16
    const progress = clamp((scrolled - start) / Math.max(1, finish - start))
    const blend = reducedMotion.matches ? Number(progress >= 0.56) : progress
    // 小屏中先让用户看到控制坞，随后再触发拉远，避免只露出半个无法操作的画布。
    const departure =
      span + Math.max(Math.min(220, (scaleStart - span) * 0.28), scaleStart - span - innerHeight + header.value.offsetHeight + 48)
    // 标题与画布进入可操作区后即完成交接，不要求滚到精确的章节顶点。
    const arrival = scaleStart - Math.min(108, window.innerHeight * 0.11, (scaleStart - departure) * 0.28)
    const distance = clamp((scrolled - departure) / Math.max(1, arrival - departure))
    const flight = reducedMotion.matches ? Number(distance >= 0.56) : distance
    const exhibitStart = passage.top - stage.top
    const horizon = window.innerHeight
    // 向下读到标尺时，收拢顶部被导航挡住的部分。操作标尺不会把整页滚回去。
    const covered = Math.min(scaleSlot.height * 0.5, Math.max(0, header.value.getBoundingClientRect().bottom + 4 - scaleSlot.top))
    // 进入档案前预留阅读标尺的停留区间。
    // 同时受页面高度和下一章起点约束，适应横屏与长屏。
    const galleryDeparture = Math.max(scaleStart + horizon * 0.22, exhibitStart - horizon * 0.5)
    const drift = clamp((scrolled - galleryDeparture) / Math.max(1, exhibitStart - horizon * 0.07 - galleryDeparture))
    const revealsFrom = exhibitStart - horizon * 0.46
    // 外容器比固定展区多出的高度，就是可用于展开卡片的滚动行程。
    const dwell = passage.height - gallerySlot.height
    const revealsUntil = exhibitStart + (dwell > 135 ? dwell - 15 : Math.min(72, horizon * 0.09))
    const galleryReveal = clamp((scrolled - revealsFrom) / Math.max(1, revealsUntil - revealsFrom))
    const galleryBlend = reducedMotion.matches ? Number(drift >= 0.7) : drift
    /**
     * 依次应用三个阶段的进度到同一项尺寸。
     * 各阶段完成后上一个插值的结果固定在终值。
     * @param first 首页占位区的几何值。
     * @param middle 轨道区的对应几何值。
     * @param last 尺度区的对应几何值。
     * @param exhibit 档案区的对应几何值。
     * @returns 相对开篇容器的像素值。
     */
    const fit = (first, middle, last, exhibit) => mix(mix(mix(first, middle, blend), last, flight), exhibit, galleryBlend)
    openingProgress.value = blend
    pullback.value = flight
    archiveTravel.value = galleryBlend
    archiveProgress.value = reducedMotion.matches ? galleryBlend : galleryReveal
    // 一次写出共享画布的四个几何量，当前帧不再穿插布局读取。
    // 保留亚像素精度，缓慢滚动时减少逐像素跳动。
    openingStyle.value = [
      'left:' +
        fit(
          home.left - stage.left,
          solarSlot.left - stage.left,
          scaleSlot.left - stage.left,
          gallerySlot.left - stage.left,
        ).toFixed(2) +
        'px',
      'top:' +
        fit(
          home.top - stage.top,
          solarSlot.top - stage.top,
          scaleSlot.top - stage.top + covered,
          gallerySlot.top - stage.top,
        ).toFixed(2) +
        'px',
      'width:' + fit(home.width, solarSlot.width, scaleSlot.width, gallerySlot.width).toFixed(2) + 'px',
      'height:' + fit(home.height, solarSlot.height, scaleSlot.height - covered, gallerySlot.height).toFixed(2) + 'px',
    ].join(';')
  }
  /**
   * 在同一帧内确定画布布局和当前章节。
   * 独立详情页只同步封面位置，主线未挂载时跳过章节测量。
   */
  function trackChapter() {
    chapterFrame = 0
    if (portraitStage.value) positionPortrait()
    if (!journey.value) return
    positionOpening()
    // 以进入主要阅读区域为准。触控板一次滚动若停在相邻章节交界，
    // 页面标题与地址仍跟随正在占据视线的章节。
    const readingLine = header.value.getBoundingClientRect().bottom + Math.min(165, window.innerHeight * 0.2)
    let chapter = 'home'
    for (const section of journey.value.querySelectorAll('[data-chapter]')) {
      if (section.getBoundingClientRect().top > readingLine) break
      chapter = section.dataset.chapter
    }
    activeChapter.value = chapter
  }
  /**
   * 将密集的滚动和窗口尺寸事件合并为一帧。
   * 执行回调时才读取布局，让同帧输入采用最后一次滚动位置。
   */
  function scheduleChapter() {
    if (!chapterFrame) chapterFrame = requestAnimationFrame(trackChapter)
  }
  onMounted(() => {
    scheduleChapter()
    window.addEventListener('scroll', scheduleChapter, { passive: true })
    window.addEventListener('resize', scheduleChapter)
    reducedMotion.addEventListener('change', scheduleChapter)
  })
  onUnmounted(() => {
    window.removeEventListener('scroll', scheduleChapter)
    window.removeEventListener('resize', scheduleChapter)
    reducedMotion.removeEventListener('change', scheduleChapter)
    openingObserver?.disconnect()
    cancelAnimationFrame(chapterFrame)
  })
  watch(
    opening,
    (element) => {
      openingObserver?.disconnect()
      if (!element) return
      // 主线从独立页面重新挂载后，原先观察的节点已经失效。
      // 等子视图绑定完引用，再同时观察所有占位区。
      openingObserver = new ResizeObserver(scheduleChapter)
      for (const slot of [element, homeArt.value, solarArt.value, scaleArt.value, archiveArt.value]) openingObserver.observe(slot)
      scheduleChapter()
    },
    { flush: 'post' },
  )
  watch(
    () => route.params.id,
    () => {
      bodyMode.value = '外部形态'
      cover.value = 1
      scheduleChapter()
    },
  )
  return {
    /** 包含六个章节的连续阅读区域。 */
    journey,
    /** 共享画布的绝对定位参照系。 */
    opening,
    /** 开篇粒子球所在的空白区域。 */
    homeArt,
    /** 太阳系轨道可用的矩形范围。 */
    solarArt,
    /** 用来定位标题及控制坞的章节节点。 */
    solarChapter,
    /** 同时服务开篇、轨道和尺度的画布实例。 */
    openingScene,
    /** 键盘返回首页时的标题落点。 */
    homeHeading,
    /** 由回望传来的球面姿态和回程进度。 */
    homeReturn,
    /** 只在粒子球已经就位时允许开篇题句重新显现。 */
    homeArriving,
    /** 尺度绘制区，排除被导航挡住的高度。 */
    scaleArt,
    /** 拉远过渡的目标章节。 */
    scaleChapter,
    /** 包含推荐卡固定停留距离的长容器。 */
    archivePassage,
    /** 推荐卡下方星空的测量位置。 */
    archiveArt,
    /** 日蚀展开并形成轨道的进度。 */
    openingProgress,
    /** 从太阳系拉远至独立尺度场景的进度。 */
    pullback,
    /** 共享星空移向档案展区的进度。 */
    archiveTravel,
    /** 档案卡从起浮到完全展开的进度。 */
    archiveProgress,
    /** 以开篇容器为原点的画布位置与宽高。 */
    openingStyle,
    /** 首页标尺数值对应天文单位的十进制指数。 */
    homeScale,
    /** 标尺读数映射出的视觉缩放系数。 */
    homeZoom,
    /** 一次性测量章节并刷新画布几何。 */
    positionOpening,
  }
}
