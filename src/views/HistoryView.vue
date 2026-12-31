<script setup>
/**
 * 可通过年份、事件详情和滚动阅读的航天时间轴。
 * 筛选后使用任务编号关联正文和节点，同一年可以对应多项任务。
 * 纵向阅读、横向拖动与显式跳转同一时间只由一个操作决定选择。
 * @module views/HistoryView
 * @see [JourneyView.vue](./JourneyView.vue) 调用入口
 */
import { vGlide } from '../transitions/feedback.js'
import { motionKey } from '../router/keys.js'
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { timing } from '../transitions/tuning.js'
import SignalPlayer from '../components/history/SignalPlayer.vue'
import { missionTop, historyMetrics } from '../utils/landing.js'
import { lunarSeries, matchesType, nearestEntry } from '../utils/historyTrack.js'
import HistoryOpening from '../components/history/HistoryOpening.vue'
import MissionScene from '../components/history/MissionScene.vue'
import { bodies, eras, missions } from '../data/index.js'

const emit = defineEmits(['observed', 'voyage'])
const props = defineProps({ closingFade: { type: Number, default: 0 } })

const chapterTitles = ['第一次离开地球', '在轨道上驻留', '走向月球背面', '探测、采样与归来']
// 保留过滤条件，使用户从任务档案返回时依然能看到同一段历史。
const region = defineModel('region', { default: '全球' })
const category = defineModel('category', { default: '全部任务' })
// 选择状态只保存任务编号，同一年可以有多次探测事件。
const selected = ref(missions[0].id)
const filters = ref(null)
const dock = ref(null)
const rail = ref(null)
const story = ref(null)
const dragging = ref(false)
const previewNode = ref(null)
// 当前读到的正文与时间轴的选中项可能短暂不同。
// 只有正文确实进入视口时才触发观察记录和旅行者暗场。
const reading = ref(null)
const { chapterJump: jumping } = inject(motionKey)
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
const openingProgress = ref(0)
// 让年份在卫星越过地球后接管剩余的开场进度。
const timelineReveal = computed(() => Math.max(0, Math.min(1, (openingProgress.value - 0.73) / 0.27)))

/**
 * 采集视口内真正可见的年份节点。
 * 扣除吸顶栏偏移，将节点中心换算为终章粒子的出发位置。
 * @returns 节点位置与可见范围，无有效点时为空。
 */
function captureClosingRail() {
  const viewport = rail.value?.getBoundingClientRect()
  if (!viewport || !dock.value) return null
  const dockTop = dock.value.getBoundingClientRect().top
  const stickyTop = parseFloat(getComputedStyle(dock.value).top)
  const verticalOffset = Math.max(0, stickyTop - dockTop)
  const nodes = [...rail.value.querySelectorAll('.event:not(:disabled) .node')].flatMap((node) => {
    const rect = node.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    return x >= viewport.left + 8 && x <= viewport.right - 8
      ? [{ x, y: rect.top + rect.height / 2 + verticalOffset, active: node.parentElement.classList.contains('on') }]
      : []
  })
  return nodes.length ? { nodes, left: viewport.left, right: viewport.right } : null
}
defineExpose({ captureClosingRail, prepareTimeline, reading })

const visible = computed(() =>
  missions.filter(
    (mission) => (region.value === '全球' || mission.region === region.value) && matchesType(mission, category.value),
  ),
)
// 筛选变化可能移走先前的活动节点，暂时使用可见列表中的第一项。
// selected 存储完整任务表的编号，筛选结果的下标不能直接用来查询原表。
// 若筛选排除了旧选择，先用第一条可见任务提供有效的分镜和日期。
const active = computed(() => visible.value.find((mission) => mission.id === selected.value) ?? visible.value[0])
const chapters = computed(() =>
  eras.map(([from, to], index) => ({
    from,
    to,
    title: chapterTitles[index],
    events: visible.value.filter((mission) => mission.year >= from && mission.year <= to),
  })),
)
// 年代按钮跟随实际显示的任务，即使多个任务同年发生也只高亮对应区间。
const era = computed(() => chapters.value.find((c) => c.events.includes(active.value)))
const orbitNames = Object.fromEntries(bodies.map((body) => [body.id, body.name]))
const series = computed(() => category.value === lunarSeries)
const types = ['全部任务', '载人航天', '深空探测', '空间望远镜', '卫星与运载', lunarSeries]
let storyFrame, storyTimer, storyJump
let railTimer,
  railFrame,
  railTarget,
  origin,
  ignoreClickUntil = 0
let observer

// 只把停留在阅读区域的任务计入最后的回顾，避免记录掠过的年份。
const onVoyage = computed(() => active.value?.name === '旅行者一号' && reading.value === active.value.id && props.closingFade === 0)
watch(onVoyage, (value) => emit('voyage', value), { immediate: true })
// 在同一事件停留后才记录为已阅读。
// 用户快速扫过时由观察器清理函数取消尚未触发的计时器。
watch(reading, (id, _, cleanup) => {
  if (id == null) return
  const timer = setTimeout(() => {
    if (!document.hidden && id === active.value?.id) emit('observed', id)
  }, timing.readMission)
  cleanup(() => clearTimeout(timer))
})

/**
 * 根据时间轴实际高度调整正文阅读区。
 * 窄屏还要给上方的任务画面留出空间。
 */
function resizeStory() {
  if (!dock.value || !story.value) return
  // 时间轴实际占用的高度受筛选器换行和导航断点影响。
  // 按吸顶时的上边距与盒高求下沿，供画布定位和正文阅读线共同使用。
  const top = parseFloat(getComputedStyle(dock.value).top) + dock.value.offsetHeight
  // 分开保存停靠区下沿和正文起点，窄屏堆叠时两者之间还有一块画布。
  story.value.style.setProperty('--dock-end', top + 'px')
  const { start, offset } = historyMetrics(dock.value)
  story.value.style.setProperty('--text-top', start + 'px')
  story.value.style.setProperty('--inset', offset + 'px')
  onPageScroll()
}

/**
 * 重新观察会改变阅读位置的布局区域。
 * 筛选和屏幕宽度变化都可能改变事件的垂直位置。
 */
function watchLayout() {
  observer?.disconnect()
  if (dock.value) {
    observer?.observe(dock.value)
    observer?.observe(story.value)
    resizeStory()
  }
}

/**
 * 修改任务类别并决定保留或重选当前事件。
 * 进入或退出中国探月系列时同步更新可操作的节点。
 * @param value 新选择的任务类别。
 */
function selectCategory(value) {
  // 可见任务变化后由下方的观察器一次性处理居中和回读。
  // 地址的记录交给阅读位置模块，避免两次滚动之间的旧任务覆盖新选择。
  category.value = value
}

/**
 * 停止时间轴自动居中和延迟吸附。
 * 用户重新拖动时必须立即移交控制。
 */
function stopRail() {
  cancelAnimationFrame(railFrame)
  railFrame = 0
  clearTimeout(railTimer)
  railTarget = undefined
}

/**
 * 按节点中心而非年份宽度计算横向目标。
 * 从正文同步时立即定位，手工点击时允许短距离过渡。
 * @param id 时间轴中的原始任务编号。
 * @param immediate 是否跳过水平过渡直接居中。
 */
function centerRail(id, immediate = false) {
  const viewport = rail.value
  const node = viewport?.querySelector(`[data-event="${id}"]`)
  if (!node) return

  stopRail()
  // 以当前滚动位置为起点，连续点按年份时可以在上一次移动中途改变目标。
  const start = viewport.scrollLeft
  const nodeBox = node.getBoundingClientRect()
  const center = viewport.getBoundingClientRect().left + viewport.clientWidth / 2
  const delta = nodeBox.left + nodeBox.width / 2 - center
  const target = Math.max(0, Math.min(viewport.scrollWidth - viewport.clientWidth, start + delta))
  railTarget = target
  if (immediate || reduced.matches || Math.abs(target - start) < 2) {
    viewport.scrollLeft = target
    return
  }

  const started = performance.now()
  /**
   * 使用三次减速曲线在 320 毫秒内移动年份轨道。
   * 终帧清除任务编号，后续滚动才会触发吸附。
   * @param now 当前动画帧的毫秒时间戳。
   */
  function animate(now) {
    // 将真实经过的毫秒数映射到统一的滑轨时长。
    // 时间超过终点后固定到目标坐标，不让末帧越过下一个节点。
    const progress = Math.min(1, (now - started) / timing.rail)
    viewport.scrollLeft = start + (target - start) * (1 - (1 - progress) ** 3)
    railFrame = progress < 1 ? requestAnimationFrame(animate) : 0
  }
  railFrame = requestAnimationFrame(animate)
}

/**
 * 解除点击节点发起的纵向滚动锁定。
 * 定时器和跳转标志同时清理，防止影响下一次操作。
 */
function stopStoryJump() {
  clearTimeout(storyTimer)
  storyJump = undefined
}

/**
 * 为顶部导航或搜索直达准备历史落点。
 * 先确认可见事件并对齐年份，再量取焦点及节点位置。
 * @param id 时间轴中的原始任务编号。
 * @returns 滚动目标、焦点元素与动画标记，未就绪时为空。
 */
function prepareTimeline(id) {
  const first = visible.value.find((m) => m.id === id) ?? visible.value[0]
  if (!first || !dock.value) return null
  stopStoryJump()
  resizeStory()
  selected.value = first.id
  centerRail(first.id, true)
  const entry = id === first.id ? story.value.querySelector(`[data-story-entry="${id}"]`) : null
  return {
    position: entry ? missionTop(entry, dock.value) : null,
    top: filters.value,
    focus: entry ?? dock.value,
    marker: rail.value.querySelector(`[data-event="${first.id}"] .node`),
  }
}

/**
 * 让时间轴节点和对应事件共同成为当前项。
 * 远距离跳转直接定位，近距离平滑滚动期间暂停反向同步。
 * @param id 时间轴中的原始任务编号。
 */
function pick(id) {
  const entry = story.value?.querySelector(`[data-story-entry="${id}"]`)
  if (!entry) return
  selected.value = id
  centerRail(id)

  const top = missionTop(entry, dock.value)
  // 超过一屏的直达不需要依次展示中间事件。
  // 短距离选择则让视口平滑移动并暂时锁住已选节点。
  const instant = reduced.matches || Math.abs(top - window.scrollY) > window.innerHeight
  stopStoryJump()
  storyJump = id
  window.scrollTo({ top, behavior: instant ? 'instant' : 'smooth' })
  storyTimer = setTimeout(
    () => {
      stopStoryJump()
      onPageScroll()
    },
    instant ? timing.railInstant : timing.railSmooth,
  )
}

/**
 * 从序幕进入首颗人造卫星事件。
 * 先清空筛选并等视图更新，再定位最早的任务。
 */
async function pickFirstOrbit() {
  region.value = '全球'
  category.value = '全部任务'
  await nextTick()
  pick(missions[0].id)
}

/**
 * 根据阅读基线与事件顶部位置推断当前任务。
 * 明确跳转或拖动期间只更新阅读状态，避免与手势争抢。
 */
function syncStory() {
  storyFrame = 0
  if (!story.value || !dock.value || !visible.value.length) {
    reading.value = null
    return
  }
  const box = story.value.getBoundingClientRect()
  if (box.top > innerHeight || box.bottom <= 0) {
    reading.value = null
    return
  }
  const { line, start } = historyMetrics(dock.value)
  // 只从当前正文容器取阅读节点，筛选前已经卸载的事件不再参与测量。
  const entries = [...story.value.querySelectorAll('[data-story-entry]')]
  // 展开资料会改变后续节点的实际间距，依次读取屏幕坐标可兼容不同正文高度。
  const tops = entries.map((entry) => entry.getBoundingClientRect().top)
  const index = nearestEntry(tops, line)
  const id = visible.value[index].id
  const bottom = entries[index].getBoundingClientRect().bottom
  reading.value = tops[index] < innerHeight - 64 && bottom > start + 24 ? id : null
  if (storyJump !== undefined || dragging.value || id === selected.value) return
  selected.value = id
  centerRail(id, true)
}

/**
 * 将纵向滚动合并到下一帧。
 * 多个滚动事件复用同一次布局读取。
 */
function onPageScroll() {
  if (!storyFrame) storyFrame = requestAnimationFrame(syncStory)
}

/**
 * 寻找离轨道中心最近的可见节点。
 * 如果任务未变只校正横向位置，避免重复滚动正文。
 */
function settleRail() {
  const viewport = rail.value
  if (!viewport) return
  const center = viewport.getBoundingClientRect().left + viewport.clientWidth / 2
  let nearest,
    closest = Infinity
  for (const node of viewport.querySelectorAll('[data-event]')) {
    const rect = node.getBoundingClientRect()
    const distance = Math.abs(rect.left + rect.width / 2 - center)
    if (distance < closest) {
      closest = distance
      nearest = Number(node.dataset.event)
    }
  }
  if (nearest !== selected.value) pick(nearest)
  else centerRail(nearest)
}

/**
 * 在水平滚动停稳后启动吸附。
 * 忽略程序居中产生的滚动事件，短轨道采用单独的预选逻辑。
 */
function onRailScroll() {
  clearTimeout(railTimer)
  if (series.value) return
  // 程序定位和拖动都会触发滚动事件，不能在同一次移动中反向改写选择。
  // 目标附近保留一像素容差，兼容设备缩放产生的子像素舍入。
  if (dragging.value || railFrame || Math.abs(rail.value.scrollLeft - railTarget) <= 1) return
  railTimer = setTimeout(settleRail, timing.railSnap)
}

/**
 * 记录拖动起点和当前水平偏移。
 * 普通轨道在触屏上优先使用浏览器原生滚动。
 * @param event 触发本次操作的原生事件。
 */
function down(event) {
  if (event.pointerType !== 'mouse' || event.button === 0) stopRail()
  if ((!series.value && event.pointerType !== 'mouse') || event.button !== 0) return
  // 保留按下时的起点和滚动值，全程用累计位移计算目标，避免逐帧舍入漂移。
  origin = { x: event.clientX, y: event.clientY, scroll: rail.value.scrollLeft }
}

/**
 * 根据相对位移拖动轨道或预选探月节点。
 * 越过阈值再捕获指针，纵向触摸不会被横向选择抢占。
 * @param event 触发本次操作的原生事件。
 */
function move(event) {
  if (!origin || !event.buttons) return
  // 短系列能一次显示全部节点，纵向手势仍留给正文滚动。
  if (series.value && event.pointerType !== 'mouse' && Math.abs(event.clientY - origin.y) > Math.abs(event.clientX - origin.x))
    return
  const distance = event.clientX - origin.x
  if (!dragging.value && Math.abs(distance) < 5) return
  if (!dragging.value) {
    dragging.value = true
    rail.value.setPointerCapture(event.pointerId)
  }
  if (series.value) {
    // 探月的五个节点全部可见，手指拖到哪个节点就预选哪个。
    const box = rail.value.getBoundingClientRect()
    const i = Math.floor(((event.clientX - box.left) / box.width) * visible.value.length)
    previewNode.value = visible.value[Math.min(visible.value.length - 1, Math.max(0, i))].id
  } else rail.value.scrollLeft = origin.scroll - distance
}

/**
 * 结束拖动并提交最近的节点。
 * 避免移动结束后生成的点击再次触发另一项跳转。
 * @param event 触发本次操作的原生事件。
 */
function up(event) {
  origin = undefined
  if (!dragging.value) return
  dragging.value = false
  ignoreClickUntil = performance.now() + timing.afterDrag
  if (series.value) {
    if (event.type !== 'pointercancel' && previewNode.value != null) pick(previewNode.value)
    previewNode.value = null
  } else settleRail()
}

/**
 * 处理时间轴上的滚轮输入。
 * 区分可用于轨道滚动的方向和应留给页面的方向。
 * @param event 触发本次操作的原生事件。
 */
function onRailWheel(event) {
  if (event.ctrlKey || series.value) return
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
    stopRail()
    return
  }
  // 垂直滚轮只有按下 Shift 才转成横向位移。
  if (!event.shiftKey) return
  stopRail()
  event.preventDefault()
  rail.value.scrollLeft += event.deltaY
}

/**
 * 处理单个年份节点的点击。
 * 刚刚通过拖动完成选择时忽略随后的合成点击。
 * @param id 时间轴中的原始任务编号。
 */
function pickFromRail(id) {
  if (performance.now() >= ignoreClickUntil) pick(id)
}

/**
 * 按可见事件顺序响应键盘切换。
 * 筛选后的序号与原始任务编号分开使用。
 * @param event 触发本次操作的原生事件。
 */
function onRailKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const index = visible.value.findIndex((mission) => mission.id === selected.value)
  const next =
    event.key === 'Home' ? 0 : event.key === 'End' ? visible.value.length - 1 : index + (event.key === 'ArrowLeft' ? -1 : 1)
  if (!visible.value[next]) return
  event.preventDefault()
  pick(visible.value[next].id)
  if (event.target !== rail.value) {
    rail.value.querySelector(`[data-event="${visible.value[next].id}"]`)?.focus({ preventScroll: true })
  }
}

watch(visible, async () => {
  const pinned = dock.value && dock.value.getBoundingClientRect().top <= parseFloat(getComputedStyle(dock.value).top) + 2
  stopStoryJump()
  stopRail()
  selected.value = active.value?.id
  await nextTick()
  watchLayout()
  centerRail(selected.value, true)
  // 在年表中途缩短列表时，保留当前事件，避免落到下一章。
  if (pinned && dock.value && story.value && storyJump === undefined && !jumping.value) {
    const node = story.value.querySelector('[data-story-entry="' + selected.value + '"]')
    if (node) window.scrollTo({ top: missionTop(node, dock.value), behavior: 'instant' })
  }
})
onMounted(() => {
  observer = new ResizeObserver(resizeStory)
  watchLayout()
  centerRail(selected.value, true)
  window.addEventListener('resize', resizeStory)
  window.addEventListener('scroll', onPageScroll, { passive: true })
  window.addEventListener('wheel', stopStoryJump, { passive: true })
  window.addEventListener('touchstart', stopStoryJump, { passive: true })
})
onUnmounted(() => {
  emit('voyage', false)
  observer?.disconnect()
  cancelAnimationFrame(storyFrame)
  stopStoryJump()
  stopRail()
  window.removeEventListener('resize', resizeStory)
  window.removeEventListener('scroll', onPageScroll)
  window.removeEventListener('wheel', stopStoryJump)
  window.removeEventListener('touchstart', stopStoryJump)
})

/**
 * 将地区和任务类别恢复到完整列表。
 * 清除导致无匹配事件的条件。
 */
function showAllMissions() {
  region.value = '全球'
  category.value = '全部任务'
}
</script>

<template>
  <section class="page history-page">
    <HistoryOpening :mission="missions[0]" @progress="openingProgress = $event" @first="pickFirstOrbit">
      <div class="intro-copy">
        <h2 class="chapter-title" tabindex="-1">航天历史</h2>
        <div v-if="active" class="intro-actions">
          <button class="dark-button" @click="pick(visible[0].id)">首个任务</button>
          <button v-if="visible.length > 1" class="plain-link" @click="pick(visible[visible.length - 1].id)">最新任务</button>
        </div>
      </div>
    </HistoryOpening>
    <div ref="filters" class="filters history-filters">
      <div v-glide="region" class="segment" role="group" aria-label="地区">
        <button
          v-for="item in ['全球', '中国']"
          :key="item"
          @click="region = item"
          :class="{ on: region === item }"
          :aria-pressed="region === item"
        >
          {{ item }}
        </button>
      </div>
      <select :value="category" @change="selectCategory($event.target.value)" aria-label="任务类型">
        <option v-for="item in types" :key="item">{{ item }}</option>
      </select>
    </div>
    <template v-if="active">
      <nav
        ref="dock"
        class="timeline"
        :class="{ series }"
        :style="{ '--timeline-reveal': timelineReveal, '--closing-fade': props.closingFade }"
        aria-label="航天历史时间轴"
        tabindex="-1"
      >
        <div class="dock-heading">
          <span class="dock-date">{{ series ? lunarSeries : era?.title }}</span>
          <div v-glide="era?.from" class="era-bar" role="group" aria-label="跳转年代">
            <button
              v-for="chapter in chapters"
              :key="chapter.from"
              class="mono"
              :class="{ on: active.year >= chapter.from && active.year <= chapter.to }"
              :aria-pressed="active.year >= chapter.from && active.year <= chapter.to"
              :disabled="!chapter.events.length"
              @click="pick(chapter.events[0].id)"
            >
              {{ chapter.from }}–{{ chapter.to }}
            </button>
          </div>
          <button class="lunar-filter" :aria-pressed="series" @click="selectCategory(series ? '全部任务' : lunarSeries)">
            {{ series ? '退出探月' : '中国探月' }}
          </button>
        </div>
        <div
          ref="rail"
          class="rail"
          :class="{ dragging }"
          tabindex="0"
          aria-label="拖动时间轴，或用左右方向键切换任务"
          @scroll.passive="onRailScroll"
          @keydown="onRailKey"
          @pointerdown="down"
          @pointermove="move"
          @pointerup="up"
          @pointercancel="up"
          @lostpointercapture="up"
          @pointerleave="!dragging && (origin = undefined)"
          @wheel="onRailWheel"
        >
          <div class="rail-inner" :style="{ '--completed': visible.indexOf(active) + 0.5 + '', '--events': visible.length }">
            <button
              v-for="mission in visible"
              :key="mission.id"
              :data-event="mission.id"
              class="event"
              :class="{ on: mission.id === active.id, preview: mission.id === previewNode }"
              :aria-current="mission.id === active.id ? 'true' : undefined"
              @click="pickFromRail(mission.id)"
            >
              <span class="node"></span><span class="mono">{{ mission.year }}</span
              ><span>{{ mission.name }}</span>
            </button>
          </div>
        </div>
      </nav>
      <div ref="story" class="history-story">
        <figure class="story-visual" :aria-label="active.name + '粒子演示'">
          <MissionScene :mission="active" />
        </figure>
        <div class="story-stream">
          <article
            v-for="mission in visible"
            :key="mission.id"
            :data-story-entry="mission.id"
            class="story-entry"
            tabindex="-1"
            :class="{ current: active.id === mission.id }"
          >
            <div class="mission-meta">
              <time class="mono">{{ mission.date }}</time>
              <span v-if="!series">{{ mission.region }}</span>
              <span v-if="!series">{{ mission.type }}</span>
            </div>
            <h3>
              <button @click="pick(mission.id)" :aria-current="mission.id === active.id ? 'step' : undefined">
                {{ mission.name }}
              </button>
            </h3>
            <p>{{ mission.description }}</p>
            <SignalPlayer v-if="mission.year === 1957" />
            <details class="story-details" @toggle="onPageScroll">
              <summary>任务档案</summary>
              <div class="story-links">
                <a class="plain-link" :href="mission.source" target="_blank" rel="noopener noreferrer">资料来源</a>
                <RouterLink
                  v-if="orbitNames[mission.body]"
                  :to="{ name: 'body', params: { id: mission.body }, query: { from: 'history', mission: mission.id } }"
                  >{{ orbitNames[mission.body] }}档案</RouterLink
                >
              </div>
            </details>
          </article>
        </div>
      </div>
    </template>
    <p v-else class="empty-state">
      没有符合条件的任务。
      <button class="light-button" @click="showAllMissions">显示全部任务</button>
    </p>
  </section>
</template>

<style scoped src="../styles/HistoryView.css"></style>
