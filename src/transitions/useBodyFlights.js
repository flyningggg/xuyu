/**
 * 处理同一个天体在不同路由间的交接。
 * 出发画面在路由切换前读取，目标视图在挂载并定位后给出终点。
 * 覆盖层记录当前任务的完整路径，浏览器返回可沿相反方向复用。
 * @module transitions/useBodyFlights
 * @see [experience.js](../composables/experience.js) 调用入口 · useBodyFlights
 */
import { timing } from './tuning.js'
import { interpolateBody } from './bodyFrame.js'
import { computed, onUnmounted, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { mix, ease, animateFlight, plainClick } from './motion.js'
import { solar, hosts } from '../data/index.js'
import { disks } from '../data/observations.js'

/**
 * 协调目录、详情、轨道和比较之间的天体位移。
 * 旧视图离开前采集出发帧，新视图完成布局后再读终点。
 * 导航被取消时解除遮罩并终止帧回调，避免阻塞下一次操作。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @param modules.detail 详情相机、入口和文档焦点引用。
 * @param modules.layout 章节占位区域与连续滚动进度。
 * @param modules.solarState 选中行星、卫星和聚焦层级。
 * @param modules.compareState 配对天体、比较指标和画面引用。
 * @returns 天体跳转动作、过渡状态和场景登记接口。
 */
export function useBodyFlights({ shell, detail, layout, solarState, compareState }) {
  const { header, chapterJump, bodyMotion, bodyFrame, reducedMotion } = shell
  const { detailEntry, compareButton, detailScene, detailHeading, positionPortrait, bodyMode, currentBody } = detail
  const { journey, solarChapter, openingScene, positionOpening } = layout
  const { selected, solarLightView, solarFocus, solarSatellite, solarDetailTarget } = solarState
  const { compareEntry, compareHeading, compareScenes, chosen, leaveComparison } = compareState
  const route = useRoute()
  const router = useRouter()

  // 保存实例而非屏幕矩形，浏览器返回时布局和视口可能都已改变。
  // 实际旋转角和位置等到使用前再读取。
  const archiveScenes = new Map()
  const orbitArrival = computed(() =>
    bodyMotion.value?.direction === 'locate' && bodyFrame.value
      ? { id: bodyMotion.value.entry.id, progress: bodyFrame.value.progress ?? 0 }
      : null,
  )
  const orbitDeparture = computed(() =>
    bodyMotion.value?.direction === 'orbit-detail' && route.name !== 'body' && bodyFrame.value
      ? { id: bodyMotion.value.entry.id, cx: bodyFrame.value.cx, cy: bodyFrame.value.cy, zoom: bodyFrame.value.orbitZoom }
      : null,
  )
  /**
   * 让详情中的天体成为比较页的第一项。
   * 按母星、相邻星系或常规行星选取搭档，并保存原页的滚动位置。
   * @param event 触发本次操作的原生事件。
   * @param id 天体标识。
   */
  async function setCompare(event, id) {
    if (bodyMotion.value) return
    const entry = { id, path: route.fullPath, top: window.scrollY }
    // 卫星默认与母行星比较，两座星系默认互相比较。
    // 比较入口首先选取有直接关系的对象。
    // 卫星与母星配对，两个星系互相配对，火星自身以地球作参照。
    const partner = hosts[id] ?? (disks[id] ? (id === 'andromeda' ? 'milky-way' : 'andromeda') : id === 'mars' ? 'earth' : 'mars')
    const target = { name: 'compare', query: { left: id, right: partner }, state: { compareEntry: entry } }
    const motion = {
      entry,
      path: router.resolve(target).fullPath,
      direction: 'compare-open',
      slot: 0,
      keyboard: event.detail === 0,
    }
    bodyMotion.value = motion
    if (!reducedMotion.matches) {
      if (bodyMode.value === '内部结构') {
        bodyMode.value = '外部形态'
        await nextTick()
        if (bodyMotion.value !== motion) return
      }
      const scene = detailScene.value
      const source =
        bodyMode.value === '轨道特征' && solar.includes(currentBody.value)
          ? scene?.readVisibleSolarObjectFrame(id)
          : scene?.readObjectFrame()
      if (source) await coverBodyFlight(motion, source)
      if (bodyMotion.value !== motion) return
    }
    await router.push(target)
  }
  /**
   * 登记或注销一张档案卡片的画布实例。
   * 同一天体可能同时出现在推荐区与目录中，按卡片位置分别索引。
   * @param key 包含来源区域与天体编号的卡片键。
   * @param scene 卡片公开的画布接口，卸载时为空。
   */
  function trackArchiveScene(key, scene) {
    if (scene) archiveScenes.set(key, scene)
    else archiveScenes.delete(key)
  }
  /**
   * 查找最初被点击的卡片元素。
   * 用转义后的键限定在主线范围内，返回时可重新计算几何位置。
   * @param key 包含来源区域与天体编号的卡片键。
   * @returns 匹配的卡片节点或空值。
   */
  function archiveCard(key) {
    return journey.value?.querySelector(`[data-archive-card="${CSS.escape(key)}"]`)
  }
  /**
   * 导航中断时同时释放动画帧和等待中的 Promise。
   * 释放当前飞行的帧请求与覆盖层。
   * 同时唤醒等待中的导航代码，让它检查这次操作是否仍然有效。
   */
  function stopBodyFlight() {
    const motion = bodyMotion.value
    if (!motion) return
    cancelAnimationFrame(motion.frame)
    motion.finish?.()
    bodyMotion.value = null
    bodyFrame.value = null
  }
  /**
   * 在原画面卸载前将主天体交给公共覆盖层。
   * 从比较返回时还需要让另一颗天体先退出。
   * @param motion 保存帧编号与结束回调的过渡对象。
   * @param source 飞行开始前的画面快照。
   */
  async function coverBodyFlight(motion, source) {
    const compareBack = motion.direction === 'compare-back'
    /**
     * 按覆盖进度更新临时天体帧。
     * 保留起点的位置和转角，只改变背景与另一侧的可见度。
     * @param progress 此阶段从零到一的进度。
     */
    const draw = (progress) => {
      bodyFrame.value = { ...source, veil: 0.96 * progress, partnerOpacity: compareBack ? 1 - progress : 0 }
    }
    draw(0)
    await animateFlight(motion, compareBack ? timing.coverCompare : timing.cover, draw)
  }
  /**
   * 从可见卡片读取天体画面并进入详情。
   * 将卡片键和页面高度存入这条历史记录，返回时能找到同一入口。
   * @param event 触发本次操作的原生事件。
   * @param id 天体标识。
   * @param key 包含来源区域与天体编号的卡片键。
   */
  async function openArchiveBody(event, id, key) {
    if (!plainClick(event)) return
    event.preventDefault()
    if (bodyMotion.value) return
    const entry = { id, key, path: route.fullPath, top: window.scrollY }
    const target = { name: 'body', params: { id }, state: { archiveEntry: entry } }
    const source = archiveScenes.get(key)?.readObjectFrame()
    if (source && !reducedMotion.matches) {
      const motion = { entry, path: router.resolve(target).fullPath, direction: 'open', keyboard: event.detail === 0 }
      bodyMotion.value = motion
      await coverBodyFlight(motion, source)
      if (bodyMotion.value !== motion) return
    }
    await router.push(target)
  }
  /**
   * 接续轨道上正在运动的行星或卫星。
   * 优先读取最后实际显示的帧，无法取得时才使用总览投影。
   * @param event 触发本次操作的原生事件。
   */
  async function openSolarBody(event) {
    if (!plainClick(event)) return
    event.preventDefault()
    if (bodyMotion.value) return
    const target = solarDetailTarget.value,
      id = target.params.id
    if (!reducedMotion.matches) {
      const scene = openingScene.value
      const source = scene?.readVisibleSolarObjectFrame(id) ?? scene?.readSolarObjectFrame(id)
      if (source?.radius > 0) {
        const motion = {
          entry: { id },
          path: router.resolve(target).fullPath,
          direction: 'orbit-detail',
          keyboard: event.detail === 0,
        }
        bodyMotion.value = motion
        const zoomAmount = 0.55 * (1 - ease((source.radius - 35) / 100)) + 0.12
        bodyFrame.value = { ...source, veil: 0, orbitZoom: 1 }
        await animateFlight(motion, timing.orbitLift, (progress) => {
          const orbitZoom = 1 + zoomAmount * progress
          bodyFrame.value = {
            ...source,
            orbitZoom,
            radius: source.radius * orbitZoom,
            veil: 0.96 * ease((progress - 0.22) / 0.78),
            opacity: mix(source.opacity ?? 1, 1, progress),
          }
        })
        if (bodyMotion.value !== motion) return
      }
    }
    await router.push(target)
  }
  /**
   * 将档案天体送回所属行星轨道。
   * 导航前固定出发姿态，等目标画布就绪后再交还选中状态。
   * @param event 触发本次操作的原生事件。
   * @param id 天体标识。
   */
  async function locatePlanet(event, id) {
    if (!plainClick(event)) return
    event.preventDefault()
    if (bodyMotion.value) return
    const target = { name: 'solar', query: { body: id } }
    const motion = { entry: { id }, path: router.resolve(target).fullPath, direction: 'locate', keyboard: event.detail === 0 }
    bodyMotion.value = motion
    if (!reducedMotion.matches) {
      if (bodyMode.value === '内部结构') {
        bodyMode.value = '外部形态'
        await nextTick()
        if (bodyMotion.value !== motion) return
      }
      const source =
        bodyMode.value === '轨道特征' ? detailScene.value?.readSolarObjectFrame(id) : detailScene.value?.readObjectFrame()
      if (source) await coverBodyFlight(motion, source)
      if (bodyMotion.value !== motion) return
    }
    solarFocus.value = null
    solarSatellite.value = null
    solarLightView.value = null
    await router.push(target)
  }
  /**
   * 根据入口历史选择返回方式。
   * 存在可用的上一条记录时优先复用，避免无限追加同一组页面。
   * @param event 触发本次操作的原生事件。
   * @param entry 由原始入口保存的路由与滚动位置。
   */
  function backToEntry(event, entry) {
    if (!entry || !plainClick(event) || router.options.history.state.back !== entry.path) return
    event.preventDefault()
    router.back()
  }
  // 前置守卫执行时原来的 DOM 仍在，可以收集退出画面的几何信息。
  // 只有真正回到先前入口时才使用返回动画。
  const removeBodyGuard = router.beforeEach(async (to, from) => {
    if (from.name === 'compare') {
      leaveComparison(to.fullPath)
    }
    const active = bodyMotion.value
    if (active) {
      if (active.path !== to.fullPath) stopBodyFlight()
      return
    }
    const compareBack = from.name === 'compare'
    const entry = compareBack ? compareEntry.value : detailEntry.value
    if (!entry || chapterJump.value || to.fullPath !== entry.path) return
    if (compareBack ? to.name !== 'body' || to.params.id !== entry.id : from.name !== 'body' || from.params.id !== entry.id) return
    // 交换后原天体可能位于另一栏，重新按编号寻找它。
    // 若两侧均被替换，找不到原画布时正常回到详情。
    const slot = compareBack ? chosen.value.findIndex((body) => body?.id === entry.id) : -1
    const motion = { entry, path: to.fullPath, direction: compareBack ? 'compare-back' : 'back', slot }
    bodyMotion.value = motion
    if (reducedMotion.matches) return
    if (compareBack) {
      const source = compareScenes[slot]?.readObjectFrame()
      if (source) await coverBodyFlight(motion, source)
      return
    }
    if (bodyMode.value !== '外部形态') {
      bodyMode.value = '外部形态'
      await nextTick()
      if (bodyMotion.value !== motion) return
    }
    const source = detailScene.value?.readObjectFrame()
    if (source) await coverBodyFlight(motion, source)
  })
  // 后置钩子只接管与本次飞行完全一致的路由。
  // 等待新视图挂载后再访问画布，导航失败时立即撤下覆盖层。
  const removeBodyAfter = router.afterEach(async (to, from, failure) => {
    const motion = bodyMotion.value
    if (motion?.path !== to.fullPath) return
    if (failure) {
      stopBodyFlight()
      return
    }
    await nextTick()
    if (bodyMotion.value !== motion) return
    const { entry, direction, keyboard } = motion,
      returning = direction === 'back'
    const locating = direction === 'locate'
    const comparing = direction === 'compare-open',
      compareBack = direction === 'compare-back'
    // 定位到轨道时避开固定导航，返回时恢复先前的文档滚动量。
    // 进入新详情或比较页时从页面开头开始。
    const top = locating
      ? window.scrollY + solarChapter.value.getBoundingClientRect().top - header.value.offsetHeight
      : returning || compareBack
        ? entry.top
        : 0
    window.scrollTo({ top, behavior: 'instant' })
    if (returning || locating) positionOpening()
    else positionPortrait()
    await nextTick()
    if (bodyMotion.value !== motion) return
    const card = returning ? archiveCard(entry.key) : null
    // 窗口变化可能让原卡片落到屏幕外。
    // 只有完全不可见时才居中卡片，尽量保留之前的阅读位置。
    const bounds = card?.getBoundingClientRect()
    if (bounds && (bounds.bottom <= header.value.offsetHeight || bounds.top >= innerHeight)) {
      card.scrollIntoView({ block: 'center', behavior: 'instant' })
      positionOpening()
      await nextTick()
      if (bodyMotion.value !== motion) return
    }
    // 同一天体可能同时出现在多个画布中。
    // 按飞行方向选取唯一负责接续的目标实例。
    const destination = locating
      ? openingScene.value
      : returning
        ? archiveScenes.get(entry.key)
        : comparing
          ? compareScenes[motion.slot]
          : detailScene.value
    const source = bodyFrame.value
    if (source && destination && !reducedMotion.matches) {
      const duration = locating ? timing.locate : comparing ? timing.compareIn : compareBack ? timing.compareBack : timing.detail
      await animateFlight(motion, duration, (eased, elapsed) => {
        // 行星轨道和可滚动封面的位置都可能继续变化。
        // 每次绘制前查当前投影，避免最后一帧突然校正。
        const end = locating ? destination.readSolarObjectFrame(entry.id) : destination.readObjectFrame()
        if (end) bodyFrame.value = interpolateBody(source, end, direction, eased, elapsed)
      })
      if (bodyMotion.value !== motion) return
    }
    // 到达后才打开选中高亮，避免同一颗行星提前出现在两个位置。
    if (locating) selected.value = entry.id
    stopBodyFlight()
    if (returning || compareBack || keyboard) {
      await nextTick()
      const focus = locating
        ? solarChapter.value?.querySelector('h2')
        : returning
          ? card
          : comparing
            ? compareHeading.value
            : compareBack
              ? compareButton.value
              : detailHeading.value
      if (route.fullPath === motion.path && !bodyMotion.value) focus?.focus({ preventScroll: true })
    }
  })
  onUnmounted(() => {
    removeBodyGuard()
    removeBodyAfter()
    stopBodyFlight()
  })
  return {
    /** 从详情反向落在太阳系轨道的进度。 */
    orbitArrival,
    /** 临时覆盖层接管天体前的局部推近。 */
    orbitDeparture,
    /** 记录原天体和返回位置并进入比较。 */
    setCompare,
    /** 登记同一天体在不同卡片中的实例。 */
    trackArchiveScene,
    /** 清除未完成的跨页飞行。 */
    stopBodyFlight,
    /** 从推荐区或完整目录读取起点。 */
    openArchiveBody,
    /** 从当前轨道或卫星近景进入详情。 */
    openSolarBody,
    /** 镜头落稳后选中目标行星。 */
    locatePlanet,
    /** 浏览器后退可以复用原来卡片的滚动位置。 */
    backToEntry,
  }
}
