<script setup>
/**
 * 航天任务片段的播放容器。
 * 组件负责时钟和观察器，分镜表负责动作与时长，实际投影交给历史绘制模块。
 * 播放结束后保留末帧，切换任务时可将其作为下一幕的起点。
 * @module components/history/MissionScene
 * @see [HistoryView.vue](../../views/HistoryView.vue) 调用入口
 */
import { observeCanvas } from '../../utils/canvasSupport.js'
import { bindContact } from '../../rendering/particles/contact.js'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { loadPlanetMaps } from '../../rendering/planets/planetMaterial.js'
import { ramp } from '../../transitions/scaleMotion.js'
import { describe, sceneFor } from '../../transitions/historyScenes.js'
import { paintHistory } from '../../rendering/spacecraft/paintHistory.js'

const props = defineProps({ mission: { type: Object, required: true } })
const canvas = ref(null)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const caption = ref('')
let contact
let ctx, width, height, frame, sizeObserver, visibilityObserver
let shot = sceneFor(props.mission),
  previous,
  pose
let elapsed = 0,
  last = 0,
  lastDraw = 0,
  visible = false

/**
 * 绘制任务画面并更新相应图注。
 * 事件切换的前 490 毫秒混合上一台镜头，结束即释放旧姿态。
 */
function paint() {
  if (!ctx || !width || !height) return
  const progress = previous ? ramp(elapsed, 0, 490) : 1
  pose = paintHistory(ctx, width, height, shot, elapsed, previous, progress)
  if (progress === 1) previous = null
  caption.value = describe(shot, elapsed)
}

/**
 * 取消播放回调并重置上一帧时间戳。
 * 保留片段的已播放时间，方便重新入场时继续。
 */
function stop() {
  cancelAnimationFrame(frame)
  frame = last = 0
}
/**
 * 累计任务已播放的毫秒数。
 * 绘制频率单独限制，到达终点时强制绘制完整一帧。
 * @param now 当前动画帧的毫秒时间戳。
 */
function tick(now) {
  frame = 0
  if (!visible || document.hidden) return
  // 从离屏暂停恢复后的第一帧只记录时间基准。
  // 进度封顶到分镜时长，图注与画面使用同一个结束时刻。
  elapsed = Math.min(shot.length, elapsed + (last ? now - last : 0))
  last = now
  // 限的是投影次数，时钟仍在每个回调中更新。
  // 末帧即使离上次投影很近，也要让天线和太阳翼到达最终位置。
  if (now - lastDraw >= 31 || elapsed === shot.length) {
    paint()
    lastDraw = now
  }
  if (elapsed < shot.length) frame = requestAnimationFrame(tick)
}
/**
 * 在任务仍有剩余时长时继续播放。
 * 禁止同一任务叠加多个动画回调。
 */
function resume() {
  if (!visible || !ctx || document.hidden) return
  paint()
  if (!frame && elapsed < shot.length) frame = requestAnimationFrame(tick)
}
/**
 * 同步标签页可见性与任务时钟。
 * 重新出现时沿用已经走过的片段进度。
 */
function visibility() {
  if (document.hidden) stop()
  else resume()
}
/**
 * 将布局尺寸换算成画布实际分辨率。
 * 缩放后立即绘制同一时刻，避免画面清空。
 */
function measure() {
  const el = canvas.value
  if (!el) return
  width = el.clientWidth
  height = el.clientHeight
  // 在高分屏上把线性采样倍率限制到二倍，避免面积开销按更高倍率平方增长。
  const dpr = Math.min(2, devicePixelRatio || 1)
  el.width = Math.max(1, Math.round(width * dpr))
  el.height = Math.max(1, Math.round(height * dpr))
  ctx = el.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  // 旧姿态采用上一次布局的像素坐标，调整尺寸后不能继续插值。
  // 保留 elapsed 即可在新画幅重建同一时刻的姿态。
  previous = pose = null
  resume()
}

/**
 * 为新任务准备纹理、片段长度与过渡起点。
 * 从上一幅可见姿态开始，连续切换时无需先退回默认角度。
 */
function start() {
  contact?.reset()
  stop()
  // 快速连续切换时只保留正在显示的镜头，之前的任务不会排队播放。
  if (!reduced.matches && visible && pose) {
    // 在过渡最初的短间隔内连续选取任务时，沿用先前完整的分镜来源。
    // 只更新屏幕上的姿态，避免把几乎不可见的中间任务当作下一次起点。
    if (!previous || elapsed > 180) previous = { shot, pose, time: elapsed }
    else previous.pose = pose
  } else previous = null
  shot = sceneFor(props.mission)
  elapsed = reduced.matches ? shot.length : 0
  caption.value = describe(shot, elapsed)
  resume()
}
/**
 * 响应减少动态效果设置。
 * 在持续播放和静态终帧之间选择。
 */
function motion() {
  start()
}
/**
 * 从所选任务开头重新播放。
 * 清掉来自前一个事件的混合状态。
 */
function replay() {
  if (!reduced.matches) start()
}

watch(
  () => props.mission.id,
  () => start(),
)
onMounted(() => {
  // 只让已停住的分镜按需刷新。播放中的镜头仍沿同一时钟推进。
  contact = bindContact(
    canvas.value,
    () => {
      if (!frame) paint()
    },
    () => visible,
  )
  start()
  measure()
  sizeObserver = new ResizeObserver(measure)
  sizeObserver.observe(canvas.value)
  // 这里判断画布是否随页面滚出视口，标签页切后台另由 visibilitychange 处理。
  visibilityObserver = observeCanvas(canvas.value, (inView) => {
    visible = inView
    if (!visible) {
      contact.reset()
      stop()
      return
    }
    // 先允许分镜按现有数据播放，纹理就绪后再补绘当前时刻。
    // 加载完成时可能已经切换任务，回调只使用最新的分镜和可见状态。
    Promise.all(['earth', 'moon', 'mars', 'jupiter', 'saturn'].map(loadPlanetMaps)).then(() => {
      if (visible) paint()
    })
    resume()
  })
  reduced.addEventListener('change', motion)
  document.addEventListener('visibilitychange', visibility)
})
onUnmounted(() => {
  contact?.dispose()
  stop()
  visible = false
  sizeObserver.disconnect()
  visibilityObserver.disconnect()
  reduced.removeEventListener('change', motion)
  document.removeEventListener('visibilitychange', visibility)
})
</script>

<template>
  <figure class="mission-scene">
    <canvas ref="canvas" role="img" :aria-label="mission.name + ' · ' + caption + '，示意比例'"></canvas>
    <figcaption>
      <span>{{ caption }}</span>
      <button type="button" @click="replay" :aria-label="'重播' + mission.name" title="重播当前任务">
        <svg
          width="15"
          height="15"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          stroke-linecap="round"
          stroke-width="1.6"
          aria-hidden="true"
        >
          <path d="M3 7a7.3 7.3 0 1 1-.1 5.5M3 2.5V7h4.5" />
        </svg>
      </button>
      <small>示意比例</small>
    </figcaption>
  </figure>
</template>

<style scoped>
.mission-scene {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
  min-width: 0;
}
canvas {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  display: block;
}
figcaption {
  --caption-height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  min-height: var(--caption-height);
  color: var(--muted);
  font-size: 0.9rem;
}
figcaption button {
  /*
   * 重播按钮位于吸顶画布底部。若浏览器把按钮滚至视口中心，
   * 同一页左侧的正文会跟着前进，时间轴随即切到下一项任务。
   * 用滚动边距将焦点区域的中心对齐视口，不改变按钮的可见位置。
   * 上下排列时画布更矮，偏移可能反向，改由底部边距补偿。
   */
  --caption-bottom: calc(var(--dock-end) + var(--stage-height) - var(--stage-foot));
  --focus-shift: calc(2 * var(--caption-bottom) - var(--caption-height) - 100svh);
  scroll-margin-top: max(0px, var(--focus-shift));
  scroll-margin-bottom: max(0px, -1 * var(--focus-shift));
}
button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: #3755ae;
  min-height: var(--caption-height);
  padding: 0 9px;
  border-radius: 22px;
}
button:hover {
  background: var(--tint);
}
small {
  font-size: 0.79rem;
  color: #687287;
}
@media (max-width: 910px) {
  figcaption {
    gap: 6px;
    font-size: 0.83rem;
  }
  small {
    display: none;
  }
  button {
    padding: 0 5px;
    flex-shrink: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  button {
    display: none;
  }
}
</style>
