/**
 * 太阳系控制坞与地址的同步。
 * 选中行星不等于已经拉近，母星近景和卫星近景也需要分别记录。
 * 从卫星返回时先退出第二层，保留原来的行星选择。
 * @module composables/useSolarSystem
 * @see [experience.js](./experience.js) 调用入口 · useSolarSystem
 */
import { ref, computed, shallowRef, watch } from 'vue'
import { solarQuery, readSolarQuery } from '../router/reading.js'
import { useRoute } from 'vue-router'
import { satelliteScenes, find } from '../data/index.js'

/**
 * 维护轨道选中项、两层焦点和时间控制。
 * 资料随卫星视角更新，底部行星按钮始终对应母行星。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @param modules.layout 章节占位区域与连续滚动进度。
 * @returns 太阳系控制坞与场景共享的数据和动作。
 */
export function useSolarSystem({ shell, layout }) {
  const { header, chapterJump, bodyMotion, reducedMotion, logEvent } = shell
  const { solarArt, solarChapter } = layout
  const route = useRoute()
  // 直接点控制坞也要生成可分享的地址，即便最初是从首页滚下来的。
  function recordSolar() {
    if (chapterJump.value || bodyMotion.value) return
    return shell.replaceReading({ name: 'solar', query: solarQuery(selected.value, solarFocus.value, solarSatellite.value) })
  }

  const planetList = ref(null),
    actualScale = ref(false)
  const selected = ref('earth'),
    reset = ref(0),
    paused = ref(false),
    speed = ref(1)
  // 深链接或点击轨道时，把选中的行星标签移到窄屏选择器的可见区。
  watch(
    [selected, planetList],
    () => {
      const list = planetList.value,
        button = list?.querySelector('[aria-pressed="true"]')
      if (!button || list.scrollWidth <= list.clientWidth) return
      const center = button.getBoundingClientRect().left + button.offsetWidth / 2
      list.scrollLeft += center - list.getBoundingClientRect().left - list.clientWidth / 2
    },
    { flush: 'post' },
  )
  const speedChoices = [1, 10, 100, 1000]
  const solarLightView = shallowRef(null),
    solarFocus = ref(null),
    solarSatellite = ref(null),
    lunarDetails = ref(false)
  // 资料卡在没有有效选择时使用地球兜底，焦点独立于这项回退。
  const solarBody = computed(() => find(selected.value) || find('earth'))
  const localSatellite = computed(() => find(satelliteScenes[solarFocus.value]?.id))
  // 卫星近景只接管资料内容，下方控制坞仍高亮母行星。
  const displaySolar = computed(() => find(solarSatellite.value) || solarBody.value)
  // 将母星编号带到卫星档案，回到太阳系时可以还原两级近景。
  const solarDetailTarget = computed(() => ({
    name: 'body',
    params: { id: displaySolar.value.id },
    query: {
      from: 'solar',
      focus: solarFocus.value && !solarSatellite.value ? '1' : undefined,
      host: solarSatellite.value ? solarBody.value.id : undefined,
    },
  }))
  /**
   * 在窄屏操作控制坞后找回被遮住的画布。
   * 章节切换或天体飞行时由动画管理视口。
   */
  function alignSolar() {
    if (!solarArt.value || bodyMotion.value || chapterJump.value) return
    // 移动端的选择器可能低于画布，操作后把离开视口的星球带回来。
    if (solarArt.value.getBoundingClientRect().top < header.value.offsetHeight - 26) {
      const top = scrollY + solarChapter.value.getBoundingClientRect().top - header.value.offsetHeight
      window.scrollTo({ top, behavior: reducedMotion.matches ? 'instant' : 'smooth' })
    }
  }
  /**
   * 根据行星选择更新卡片、近景与浏览记录。
   * 切换母星时移除旧卫星，保留当前是否已拉近的状态。
   * @param id 行星或卫星编号，清空焦点时可为空。
   */
  function setSolar(id) {
    logEvent('body', id)
    selected.value = id
    alignSolar()
    if (solarSatellite.value && solarFocus.value === id) solarSatellite.value = null
    if (solarFocus.value && solarFocus.value !== id) {
      solarFocus.value = id
      solarSatellite.value = null
    }
    recordSolar()
  }
  /**
   * 在总览、母行星和卫星之间切换。
   * 只有当前母星的卫星能进入第二层，退出时清理旧的 moon 参数。
   * @param id 行星或卫星编号，清空焦点时可为空。
   */
  function focusSolar(id) {
    if (id) logEvent('body', id)
    alignSolar()
    if (id && id === localSatellite.value?.id) {
      solarSatellite.value = id
    } else {
      solarSatellite.value = null
      if (id) selected.value = id
      solarFocus.value = id
    }
    recordSolar()
  }
  // 外部导航要同时恢复两层焦点，避免从带卫星的历史项返回时残留月球。
  // 轨道定位由独立镜头控制，等它落定后才切换选中高亮。
  function syncSolarRoute() {
    if (route.name !== 'solar' || bodyMotion.value?.direction === 'locate') return
    const next = readSolarQuery(route.query, selected.value)
    selected.value = next.body
    solarFocus.value = next.focus
    solarSatellite.value = next.moon
  }
  return {
    /** 行星胶囊列表，用于自动显露被裁掉的按钮。 */
    planetList,
    /** 控制轨道与半径是否使用同一物理换算。 */
    actualScale,
    /** 底部高亮的母星编号，进入卫星后保持不变。 */
    selected,
    /** 每次递增通知绘制端复位当前镜头。 */
    reset,
    /** 只暂停公转时钟，不禁止转动视角。 */
    paused,
    /** 公转的时间倍率。 */
    speed,
    /** 滑动条的离散挡位。 */
    speedChoices,
    /** 主画布反馈给资料卡的当帧光照。 */
    solarLightView,
    /** 母行星近景的编号，空值表示总览。 */
    solarFocus,
    /** 第二层近景编号，退出后仍可保留母星。 */
    solarSatellite,
    /** 只对月球表面启用的细节增强。 */
    lunarDetails,
    /** 当前母星的物理资料。 */
    solarBody,
    /** 当前近景中允许进入的卫星记录。 */
    localSatellite,
    /** 右侧资料卡采用的天体，卫星优先。 */
    displaySolar,
    /** 保留来源和近景层级的详情路由。 */
    solarDetailTarget,
    /** 在原有观察层级上切换母星。 */
    setSolar,
    /** 在总览、行星和卫星之间移动。 */
    focusSolar,
    /** 检查地址中的母星和卫星是否相容。 */
    syncSolarRoute,
  }
}
