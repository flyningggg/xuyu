/**
 * 顶部导航、搜索直达与结尾回程。
 * 读取章节真实位置和画面快照，用短过渡把视口送至指定章节。
 * 滚动阅读不经过这套调度，因此保持原有逐段展开方式。
 * @module transitions/useChapterFlights
 * @see [experience.js](../composables/experience.js) 调用入口 · useChapterFlights
 */
import { timing } from './tuning.js'
import { onUnmounted, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { clamp, mix, ease, animateFlight, plainClick } from './motion.js'
import { hosts, missions } from '../data/index.js'
import { matchesType } from '../utils/historyTrack.js'
import { archiveTop } from '../utils/landing.js'

/**
 * 管理直接跨章导航及尾页返回开篇时的镜头。
 * 过渡期间共享主图的位置和临时帧，完成后交回滚动控制。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @param modules.detail 详情相机、入口和文档焦点引用。
 * @param modules.layout 章节占位区域与连续滚动进度。
 * @param modules.solarState 选中行星、卫星和聚焦层级。
 * @param modules.scaleState 尺度镜头和路由参数恢复函数。
 * @param modules.historyState 时间轴筛选与任务定位状态。
 * @param modules.bodyFlights 共享天体的转场动作。
 * @returns 导航、搜索定位、回到开篇及取消方法。
 */
export function useChapterFlights({ shell, detail, layout, solarState, scaleState, historyState, bodyFlights }) {
  const { header, menu, continuous, chapterJump, bodyMotion, transferFrame, activeChapter, reducedMotion } = shell
  const { detailHeading } = detail
  const {
    homeArt,
    solarArt,
    openingScene,
    homeHeading,
    homeReturn,
    homeArriving,
    scaleArt,
    archiveArt,
    openingProgress,
    homeZoom,
    positionOpening,
  } = layout
  const { solarFocus, solarSatellite } = solarState
  const { scaleCamera, scaleFromQuery, revealScale } = scaleState
  const { region, category, historyView, revealMission } = historyState
  const { stopBodyFlight, locatePlanet } = bodyFlights

  const route = useRoute()
  const router = useRouter()

  let returnMotion
  /**
   * 根据首页画面的实际矩形还原粒子主球。
   * 扣除固定导航栏高度，使临时图层与原画布使用同一原点。
   * @returns 开篇粒子球的中心和半径。
   */
  function homeParticle() {
    const art = homeArt.value,
      box = art.getBoundingClientRect()
    const width = art.clientWidth,
      height = art.clientHeight
    return {
      x: box.left + width * 0.5,
      y: box.top - header.value.getBoundingClientRect().bottom + height * 0.49,
      radius: Math.min(width * 0.34, height * 0.39) * homeZoom.value,
    }
  }
  /**
   * 测量推荐区每一颗天体的实际落点。
   * 使用当前响应式布局中的矩形，不假定卡片在同一行。
   * @param section 档案章节的根元素。
   * @param headerBottom 顶部导航的下沿坐标。
   * @returns 各张推荐卡片的目标位置。
   */
  function archiveLandings(section, headerBottom) {
    return [...section.querySelectorAll('.archive-feature')]
      .map((card, index) => {
        const box = card.getBoundingClientRect(),
          image = card.querySelector('.archive-feature-image')
        return {
          x: box.left + box.width / 2,
          y: box.top + image.offsetTop + image.offsetHeight * 0.49 - headerBottom,
          color: ['#5478bc', '#af874e', '#696da6'][index],
        }
      })
      .filter((point) => point.y > 0 && point.y < innerHeight - headerBottom)
  }
  /**
   * 终止未完成的跨章节跳转。
   * 撤掉临时帧，并让等待完成的跳转能识别自身已失效。
   */
  function stopChapterJump() {
    const motion = chapterJump.value
    if (!motion) return
    cancelAnimationFrame(motion.frame)
    motion.finish?.()
    chapterJump.value = null
    transferFrame.value = null
  }
  /**
   * 从导航链接启动章节跳转。
   * 保留修饰键点击的原生行为，用事件详情判断是否恢复键盘焦点。
   * @param event 触发本次操作的原生事件。
   * @param chapter 要定位的主线章节名称。
   * @param params 随章节传递的任务或参照物参数。
   * @returns 本次跳转的异步结果。
   */
  function jumpChapter(event, chapter, params = {}) {
    if (!plainClick(event)) return
    event.preventDefault()
    return jumpChapterTo(chapter, event.detail === 0, params)
  }
  /**
   * 根据搜索结果类型选择直达方式。
   * 天体打开独立详情，航天事件和尺度分别带上对应定位参数。
   * @param item 搜索索引中的一项。
   * @returns 需要跨章时返回跳转任务。
   */
  function findResult(item) {
    if (item.route === 'body') {
      stopBodyFlight()
      stopChapterJump()
      stopHomeReturn()
      const target = { name: 'body', params: { id: item.id } }
      if (route.fullPath === router.resolve(target).fullPath) {
        window.scrollTo({ top: 0, behavior: 'instant' })
        detailHeading.value?.focus({ preventScroll: true })
      } else router.push(target).then(() => detailHeading.value?.focus({ preventScroll: true }))
      return
    }
    return jumpChapterTo(item.route, true, item.route === 'history' ? { mission: item.id } : { focus: item.id })
  }
  /**
   * 导航、搜索和事件链接共用短过渡，始终优先响应最近的选择。
   * 在起点和目的地之间建立一次短过渡。
   * 等待路由和目标布局更新后再测量落点，无需经过中间章节。
   * 每次等待后核对任务身份，较早的导航不能覆盖较晚的操作。
   * @param chapter 要定位的主线章节名称。
   * @param keyboard 是否由键盘触发并需要转移焦点。
   * @param params 随章节传递的任务或参照物参数。
   */
  async function jumpChapterTo(chapter, keyboard, params = {}) {
    if (continuous.value && chapter === 'scale' && activeChapter.value === 'scale' && !chapterJump.value) {
      menu.value = false
      revealScale()
      scaleCamera.fly(scaleFromQuery(params))
      return
    }
    scaleCamera.stop()
    const target = { name: chapter, query: params },
      path = router.resolve(target).fullPath
    if (chapterJump.value?.path === path) return
    // 再次点导航时先记下眼前的过渡位置。
    // 接着取消旧的帧回调，新路径便能从这幅画面出发。
    const previous = transferFrame.value
    stopBodyFlight()
    stopChapterJump()
    stopHomeReturn()
    menu.value = false
    const motion = { path }
    chapterJump.value = motion
    const fromHome = activeChapter.value === 'home' && openingProgress.value === 0 && !!openingScene.value
    // 中间位置采用导航栏下方的可见高度。
    // 从非主线页面出发时也能用同一个坐标系建立临时粒子。
    const mid = { x: document.documentElement.clientWidth * 0.52, y: (innerHeight - header.value.offsetHeight) * 0.43 }
    const source =
      previous ??
      (fromHome
        ? { ...homeParticle(), ...openingScene.value.readOpeningPose(), opacity: 1, veil: 0 }
        : { x: mid.x, y: mid.y + 30, radius: 30, rotation: 0.55, cameraPitch: 0, opacity: 0, veil: 0 })
    const rotation = source.rotation + 0.24
    if (!reducedMotion.matches) {
      // 先汇集成小粒子并遮住原场景。
      // 等遮罩完全覆盖后才切换路由，经过的中间章节不会被播放。
      await animateFlight(motion, timing.gather, (progress) => {
        transferFrame.value = {
          coverHome: fromHome,
          x: mix(source.x, mid.x, progress),
          y: mix(source.y, mid.y, progress) - 18 * Math.sin(Math.PI * progress),
          radius: mix(source.radius, 18, progress),
          opacity: mix(source.opacity, 0.92, progress),
          rotation: mix(source.rotation, rotation, progress),
          cameraPitch: source.cameraPitch,
          veil: mix(source.veil, 1, progress),
        }
      })
      if (chapterJump.value !== motion) return
    }

    await router.push(target)
    await nextTick()
    if (chapterJump.value !== motion) return
    if (route.fullPath !== path) {
      stopChapterJump()
      return
    }
    // 路由切换可能刚刚重新挂载主线，必须重新查询目标节点。
    // 旧视图里的元素引用不再代表文档中的有效位置。
    const section = document.getElementById('chapter-' + chapter)
    const mission = missions.find((m) => m.id === params.mission)
    if (chapter === 'history') {
      if (mission) revealMission(mission)
      else if (!missions.some((m) => (region.value === '全球' || region.value === m.region) && matchesType(m, category.value))) {
        category.value = '全部任务'
      }
      await nextTick()
      if (chapterJump.value !== motion) return
    }
    if (chapter === 'solar' && !params.moon) {
      solarFocus.value = null
      solarSatellite.value = null
    }
    if (chapter === 'scale') scaleCamera.reset(scaleFromQuery(params))
    // 时间轴的精确落点依赖当前筛选和吸顶布局。
    // 先准备目标事件，再决定使用具体事件还是时间轴的开头。
    const timeline = chapter === 'history' ? historyView.value?.prepareTimeline(mission?.id) : null
    const landing = timeline?.top ?? section
    const inset = header.value.offsetHeight + (timeline ? 18 : 0)
    const top =
      chapter === 'home' || !landing
        ? 0
        : chapter === 'archive'
          ? archiveTop(landing, inset)
          : (timeline?.position ?? scrollY + landing.getBoundingClientRect().top - inset)
    window.scrollTo({ top, behavior: 'instant' })
    positionOpening()
    activeChapter.value = chapter

    if (transferFrame.value && !reducedMotion.matches) {
      const headerBottom = header.value.getBoundingClientRect().bottom
      const art = { home: homeArt, solar: solarArt, scale: scaleArt, archive: archiveArt }[chapter]?.value
      const marker = timeline?.marker ?? art ?? section?.querySelector('.about-art, .team-art')
      const bounds = marker?.getBoundingClientRect()
      // 太阳系和星空从落点继续展开，首尾两章则还原大粒子球。
      // 档案和时间轴复用推荐卡片与年份节点的实际位置。
      const formsScene = !!art && (chapter === 'solar' || chapter === 'scale')
      const formsSphere = !!bounds && (chapter === 'home' || chapter === 'about')
      const sphere = formsSphere
        ? chapter === 'home'
          ? { ...homeParticle(), ...openingScene.value.readOpeningPose() }
          : {
              x: bounds.left + bounds.width * 0.5,
              y: bounds.top - headerBottom + bounds.height * 0.49,
              radius: Math.min(bounds.width * 0.34, bounds.height * 0.39),
              rotation: 0.55,
              cameraPitch: 0,
            }
        : null
      // 将角差限制在半圈以内，防止刚刚经过零度时反向旋转一周。
      const turn = sphere ? sphere.rotation - rotation : 0.2
      const spin = Math.atan2(Math.sin(turn), Math.cos(turn))
      const targets = chapter === 'archive' && section ? archiveLandings(section, headerBottom) : []
      const end = {
        x: bounds ? bounds.left + bounds.width * (formsScene ? 0.49 : 0.5) : mid.x,
        y: bounds
          ? Math.min(innerHeight - 24, Math.max(inset + 20, bounds.top + bounds.height * (formsScene ? 0.53 : 0.5))) - headerBottom
          : mid.y,
      }
      await animateFlight(motion, timing.reveal, (progress) => {
        // 需要展开的章节提前结束平移，留出时间显示轨道或星空。
        // 其他章节用完整时段抵达最终中心。
        const travel = formsScene ? ease(progress / 0.44) : progress
        const x = mix(mid.x, sphere?.x ?? end.x, travel)
        const y = mix(mid.y, sphere?.y ?? end.y, travel) - 22 * Math.sin(Math.PI * travel)
        const opening = formsScene
          ? {
              kind: chapter,
              progress: clamp((progress - 0.16) / 0.84),
              x: x - bounds.left,
              y: y + headerBottom - bounds.top,
              radius: 18,
              rotation: rotation + progress * 0.2,
              cameraPitch: source.cameraPitch,
              opacity: ease((progress - 0.08) / 0.32),
            }
          : null
        transferFrame.value = {
          x,
          y,
          opening,
          arrival: { kind: chapter, progress, targets },
          coverHome: chapter === 'home',
          radius: mix(18, sphere?.radius ?? (formsScene ? 18 : 3.5), progress),
          rotation: rotation + spin * progress,
          cameraPitch: mix(source.cameraPitch, sphere?.cameraPitch ?? source.cameraPitch, progress),
          opacity: sphere ? mix(0.92, 1, progress) : 0.92 * (formsScene ? 1 - ease((progress - 0.14) / 0.36) : 1 - progress ** 6),
          veil: 1 - (formsScene ? ease(progress / 0.74) : progress),
        }
      })
      if (chapterJump.value !== motion) return
    }
    stopChapterJump()
    if (keyboard) {
      await nextTick()
      if (route.fullPath === path && !chapterJump.value)
        (timeline?.focus ?? section?.querySelector('h1,h2'))?.focus({ preventScroll: true })
    }
  }
  /**
   * 撤销从回望返回首页的临时取景。
   * 同时恢复标题的普通显示状态。
   */
  function stopHomeReturn() {
    if (!returnMotion) return
    cancelAnimationFrame(returnMotion.frame)
    returnMotion.finish?.()
    returnMotion = null
    homeReturn.value = null
    homeArriving.value = false
  }
  /**
   * 将终章残留的粒子球移到首页实测位置。
   * 先收束回望中的足迹，再交接转角和缩放，最后恢复标题与焦点。
   * @param source 飞行开始前的画面快照。
   * @param keyboard 是否由键盘触发并需要转移焦点。
   */
  async function returnHome(source, keyboard) {
    if (returnMotion) return
    stopChapterJump()
    const motion = {}
    returnMotion = motion
    if (source) {
      homeReturn.value = source
      await animateFlight(motion, timing.farewell, (progress) => {
        homeReturn.value = { ...source, progress: mix(source.progress, 1, progress), memories: 1 - progress, returnProgress: 0 }
      })
      if (returnMotion !== motion) return
    }
    await router.push({ name: 'home' })
    if (returnMotion !== motion) return
    if (route.name !== 'home') {
      stopHomeReturn()
      return
    }
    await nextTick()
    if (returnMotion !== motion) return
    window.scrollTo({ top: 0, behavior: 'instant' })
    positionOpening()
    if (source && !reducedMotion.matches) {
      const { rotation, cameraPitch } = openingScene.value.readOpeningPose()
      // 从回望返回首页时临时图层仍使用旧视图的角度。
      // 角差只在开始时求一次，目标的位置则会随窗口大小更新。
      const startRotation = source.rotation ?? 0.55
      const spin = Math.atan2(Math.sin(rotation - startRotation), Math.cos(rotation - startRotation))
      await animateFlight(motion, timing.returnBall, (progress) => {
        const landing = homeParticle()
        homeReturn.value = {
          ...source,
          progress: 1,
          memories: 0,
          returnProgress: progress,
          x: mix(source.x, landing.x, progress),
          y: mix(source.y, landing.y, progress) - 18 * Math.sin(Math.PI * progress),
          radius: mix(source.radius, landing.radius, progress),
          rotation: startRotation + spin * progress,
          cameraPitch: mix(source.cameraPitch ?? 0, cameraPitch, progress),
        }
      })
      if (returnMotion !== motion) return
      homeArriving.value = true
    }
    homeReturn.value = null
    if (keyboard) {
      await nextTick()
      if (returnMotion !== motion) return
      homeHeading.value?.focus({ preventScroll: true })
    }
    if (homeArriving.value) {
      await animateFlight(motion, timing.returnTitle)
      if (returnMotion !== motion) return
    }
    stopHomeReturn()
  }
  /**
   * 从天体详情回到太阳系对应层级。
   * 普通行星回到轨道，卫星同时传递母行星和卫星编号。
   * @param event 触发本次操作的原生事件。
   * @param id 天体标识。
   */
  async function locateBody(event, id) {
    if (!hosts[id]) return locatePlanet(event, id)
    if (!plainClick(event)) return
    event.preventDefault()
    if (bodyMotion.value) return
    // 卫星没有独立的日心轨道，落点是母行星的局部视野。
    await jumpChapterTo('solar', event.detail === 0, { body: hosts[id], moon: id })
  }
  onUnmounted(() => {
    stopChapterJump()
    stopHomeReturn()
  })
  return {
    /** 停止跳章并移除临时遮罩。 */
    stopChapterJump,
    /** 中断回程并恢复首页标题。 */
    stopHomeReturn,
    /** 处理普通点击，保留在新标签页打开的行为。 */
    jumpChapter,
    /** 按命中项类型定位到档案、任务或尺度。 */
    findResult,
    /** 让回望球面回到首页实测位置。 */
    returnHome,
    /** 区分行星轨道和卫星第二层近景。 */
    locateBody,
  }
}
