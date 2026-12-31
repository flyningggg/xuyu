<script setup>
/**
 * 从天体档案返回地球的序幕。
 * 用滚动位置同时控制人造卫星、地球和首个年份，来回滚动可以复现同一画面。
 * 后续时间轴读取这里发出的进度，决定何时接管画面。
 * @module components/history/HistoryOpening
 * @see [HistoryView.vue](../../views/HistoryView.vue) 调用入口
 */
import { clamp, mix, ease } from '../../utils/interpolation.js'
import { onMounted, onUnmounted, ref } from 'vue'
import { drawCraft } from '../../rendering/spacecraft/drawCraft.js'
import { drawPlanet, loadPlanetMaps } from '../../rendering/planets/planetMaterial.js'

defineProps({ mission: { type: Object, required: true } })
const emit = defineEmits(['progress', 'first'])
const passage = ref(null)
const stage = ref(null)
const canvas = ref(null)
const dateOpacity = ref(0)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const tau = Math.PI * 2

let frame = 0
let lastProgress, lastPaint, context, observer
let sceneWidth = 0
let sceneHeight = 0
let pixelRatio = 1
let loaded = false

// 每次反向滚动仍沿用同一组背景星点，避免恒星位置闪烁。
const stars = Array.from({ length: 124 }, (_, i) => ({
  x: (i * 0.618034 + 0.21) % 1,
  y: (i * 0.414214 + 0.25) % 1,
  size: i % 13 === 0 ? 1.8 : 0.6 + (i % 7) * 0.07,
}))

/**
 * 在地球上方投影带天线的人造卫星。
 * 跟随轨道切线调整姿态，同时改变远近与透明度。
 * @param x 横向坐标。
 * @param y 纵向坐标。
 * @param attitude 卫星相对于画面的转角。
 * @param opacity 整体透明度，取值范围为零到一。
 * @param size 相对于局部坐标系的大小。
 */
function paintSatellite(x, y, attitude, opacity, size) {
  if (opacity <= 0.01) return
  // 序幕与第一个事件共用同一颗卫星。画布纵轴向下，模型纵轴向上。
  // 将模型尾部转向轨道切线的反方向，再应用旧镜头的缩放。
  drawCraft(context, 'sputnik', x, y, size * 13.1, {
    yaw: -0.5,
    pitch: -0.27,
    roll: -attitude - Math.PI / 2,
    opacity,
  })
}

/**
 * 把档案末尾的滚动进度映射为地球、卫星和年份的接力。
 * 主画面与文字取同一进度，向上回滚时可以逆向还原。
 * @param p 归一化播放进度。
 */
function paint(p) {
  const w = sceneWidth,
    h = sceneHeight
  const narrow = window.innerWidth <= 650
  const approach = ease((p + 0.02) / 0.36)
  const exit = ease((p - 0.63) / 0.37)
  const cx = w * (narrow ? 0.5 : mix(0.57, 0.67, approach))
  // 窄屏把年份放在地球下方。卫星靠近首个节点时，先收小球体，给年份留出空间。
  const makeRoom = narrow ? ease((p - 0.48) / 0.23) : 0
  const cy = narrow ? h * (0.63 - 0.084 * makeRoom) : h * (0.49 - 0.12 * exit)
  const radius =
    Math.min(w * (narrow ? 0.25 : 0.18), h * (narrow ? 0.25 : 0.32)) *
    mix(0.14, 1, approach) *
    mix(1, 0.81, exit) *
    (1 - 0.37 * makeRoom)
  const orbitRadius = radius * 1.57
  const inclination = 0.44,
    tilt = -0.32
  const co = Math.cos(tilt),
    si = Math.sin(tilt)
  const trailVisible = ease((p - 0.18) / 0.18) * (1 - exit)
  const flight = clamp((p - 0.25) / 0.47)
  const phase = mix(3.6, 0.48, flight)
  const nodeX = w * 0.5,
    nodeY = h * (narrow ? 0.9 : 0.8)

  /**
   * 根据相位取得卫星在倾斜轨道上的投影。
   * 轨迹线与卫星共用此函数，避免在窗口缩放后出现偏离。
   * @param angle 投影旋转角，单位弧度。
   * @returns 画面坐标中的轨道位置。
   */
  function orbitPoint(angle) {
    const x = Math.cos(angle) * orbitRadius
    const y = Math.sin(angle) * orbitRadius * inclination
    return [cx + x * co - y * si, cy + x * si + y * co]
  }
  /**
   * 在给定相位之间采样绘制轨迹。
   * 用线宽和透明度分开底轨与已经飞过的弧段。
   * @param start 起始相位。
   * @param end 结束相位。
   * @param opacity 整体透明度，取值范围为零到一。
   * @param color 当前部件的颜色。
   * @param thickness 轨迹的描边宽度。
   */
  function arc(start, end, opacity, color, thickness) {
    if (opacity <= 0.005) return
    context.globalAlpha = opacity
    context.strokeStyle = color
    context.lineWidth = thickness
    context.beginPath()
    for (let i = 0; i <= 50; i++) {
      const [x, y] = orbitPoint(mix(start, end, i / 50))
      if (i) context.lineTo(x, y)
      else context.moveTo(x, y)
    }
    context.stroke()
    context.globalAlpha = 1
  }

  context.clearRect(0, 0, w, h)
  context.fillStyle = '#7189b3'
  for (const star of stars) {
    context.globalAlpha = (0.12 + star.size * 0.19) * (1 - 0.76 * exit)
    const spread = 1 + approach * 0.13
    context.fillRect(w * (0.5 + (star.x - 0.5) * spread), h * (0.5 + (star.y - 0.5) * spread), star.size, star.size)
  }
  context.globalAlpha = 1
  if (radius > 1 && exit < 0.995) {
    context.save()
    context.beginPath()
    context.rect(0, 0, w, h)
    context.moveTo(cx + radius, cy)
    context.arc(cx, cy, radius, 0, tau)
    context.clip('evenodd')
    arc(Math.PI, tau, trailVisible * 0.42, '#6983b7', 0.9)
    context.restore()

    const glow = context.createRadialGradient(cx, cy, radius * 0.77, cx, cy, radius * 1.33)
    glow.addColorStop(0, 'rgba(126,156,207,.16)')
    glow.addColorStop(1, 'rgba(126,156,207,0)')
    context.globalAlpha = (1 - exit) * approach
    context.fillStyle = glow
    context.fillRect(cx - radius * 1.34, cy - radius * 1.34, 2.68 * radius, 2.68 * radius)
    context.globalAlpha = 1
    drawPlanet(context, 'earth', {
      cx,
      cy,
      radius,
      rotation: 0.54 + p * 0.85,
      pitch: 0.12,
      count: radius > 95 ? 13800 : 5600,
      opacity: 1 - exit,
      sunDirection: { x: -0.35, y: -0.32, z: 0.88 },
    })
    arc(0, Math.PI, trailVisible * 0.66, '#6983b7', 1)
    if (flight > 0) {
      context.save()
      if (Math.sin(phase) < 0) {
        context.beginPath()
        context.rect(0, 0, w, h)
        context.moveTo(cx + radius, cy)
        context.arc(cx, cy, radius, 0, tau)
        context.clip('evenodd')
      }
      arc(phase, phase + Math.min(0.62, flight * 3.12), trailVisible * 0.86, '#4569bb', 1.3)
      context.restore()
    }
  }

  const transfer = ease((p - 0.69) / 0.24)
  const [sx, sy] = orbitPoint(phase)
  const x = mix(sx, nodeX, transfer)
  const y = mix(sy, nodeY, transfer)
  const [tx, ty] = orbitPoint(phase - 0.02)
  const heading = Math.atan2(ty - sy, tx - sx)
  const satelliteVisible = ease((p - 0.235) / 0.12)
  // 扩散的波纹和卫星共用滚动进度，反向翻页也能原路收回。
  if (satelliteVisible > 0 && transfer < 1 && !reduced.matches) {
    context.save()
    const overEarth = Math.hypot(x - cx, y - cy) < radius
    context.strokeStyle = overEarth ? '#fff' : '#5271ab'
    context.lineWidth = overEarth ? 1.5 : 1.1
    for (let index = 0; index < 3; index++) {
      const wave = (flight * 2 + index / 3) % 1
      context.globalAlpha = satelliteVisible * (1 - transfer) * Math.sin(wave * Math.PI) * (overEarth ? 0.92 : 0.58)
      context.beginPath()
      context.arc(x, y, 10 + wave * (narrow ? 42 : 65), 0, tau)
      context.stroke()
    }
    context.restore()
  }
  paintSatellite(x, y, heading, satelliteVisible * (1 - transfer), mix(1.24, 0.47, transfer))

  const rail = ease((p - 0.79) / 0.21)
  if (rail > 0) {
    const span = w * 0.47 * rail
    const line = context.createLinearGradient(nodeX - span, nodeY, nodeX + span, nodeY)
    line.addColorStop(0, 'rgba(125,144,188,0)')
    line.addColorStop(0.5, 'rgba(103,130,186,.65)')
    line.addColorStop(1, 'rgba(125,144,188,0)')
    context.strokeStyle = line
    context.lineWidth = 1
    context.beginPath()
    context.moveTo(nodeX - span, nodeY)
    context.lineTo(nodeX + span, nodeY)
    context.stroke()
    const tail = context.createLinearGradient(nodeX, nodeY, nodeX, h)
    tail.addColorStop(0, 'rgba(103,130,186,.49)')
    tail.addColorStop(1, 'rgba(103,130,186,0)')
    context.strokeStyle = tail
    context.beginPath()
    context.moveTo(nodeX, nodeY)
    context.lineTo(nodeX, nodeY + (h - nodeY) * rail)
    context.stroke()
  }
  if (transfer > 0) {
    context.globalAlpha = transfer
    context.fillStyle = '#e0e8ff'
    context.beginPath()
    context.arc(x, y, 11, 0, tau)
    context.fill()
    context.fillStyle = '#3458c7'
    context.beginPath()
    context.arc(x, y, 4.5, 0, tau)
    context.fill()
    context.globalAlpha = 1
  }
}

/**
 * 读取章节位置并推进时间轴开场。
 * 将计算好的可见程度通知时间轴，避免两处各自判断入场。
 */
function update() {
  frame = 0
  const box = passage.value.getBoundingClientRect()
  const stageBox = stage.value.getBoundingClientRect()
  const stickyTop =
    parseFloat(getComputedStyle(stage.value).top) ||
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) + 6
  const lead = Math.min(170, innerHeight * 0.19)
  const dwell = Math.max(64, box.height - stageBox.height)
  const offset = stickyTop - box.top
  const progress = reduced.matches ? 1 : clamp((offset + lead) / (dwell + lead - 12))
  if (progress !== lastProgress) {
    lastProgress = progress
    dateOpacity.value = reduced.matches ? 1 : ease((progress - 0.61) / 0.25)
    emit('progress', progress)
  }
  if (box.top > innerHeight + 85 || stageBox.bottom < -40) return
  if (!loaded) {
    loaded = true
    loadPlanetMaps('earth').then(() => {
      lastPaint = undefined
      if (stage.value) schedule()
    })
  }
  const w = Math.round(stageBox.width),
    h = Math.round(stageBox.height)
  if (!w || !h) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  if (!context || w !== sceneWidth || h !== sceneHeight || dpr !== pixelRatio) {
    sceneWidth = w
    sceneHeight = h
    pixelRatio = dpr
    canvas.value.width = Math.round(w * dpr)
    canvas.value.height = Math.round(h * dpr)
    context = canvas.value.getContext('2d')
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    lastPaint = undefined
  }
  const paintingProgress = reduced.matches ? 0.86 : progress
  if (paintingProgress === lastPaint) return
  paint(paintingProgress)
  lastPaint = paintingProgress
}

/**
 * 合并滚动和布局更新请求。
 * 同一帧内只重算一次卫星位置。
 */
function schedule() {
  if (!frame) frame = requestAnimationFrame(update)
}

onMounted(() => {
  observer = new ResizeObserver(schedule)
  observer.observe(stage.value)
  observer.observe(passage.value)
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  reduced.addEventListener('change', schedule)
  schedule()
})

onUnmounted(() => {
  observer.disconnect()
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('resize', schedule)
  reduced.removeEventListener('change', schedule)
  cancelAnimationFrame(frame)
})
</script>

<template>
  <div ref="passage" class="history-passage">
    <div ref="stage" class="history-flight">
      <canvas ref="canvas" aria-hidden="true"></canvas>
      <div class="history-flight-copy"><slot /></div>
      <button
        type="button"
        class="launch-year"
        :class="{ 'at-node': dateOpacity > 0.5 }"
        :style="{ '--date': dateOpacity }"
        @click="emit('first')"
      >
        <strong class="mono">{{ mission.year }}</strong>
        <span>{{ mission.name }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.history-passage {
  --orbit-height: clamp(435px, calc(100svh - var(--header-height) - 205px), 625px);
  --orbit-dwell: clamp(305px, 47svh, 460px);
  min-height: calc(var(--orbit-height) + var(--orbit-dwell));
}
.history-flight {
  --orbit-top: calc(var(--header-height) + 6px);
  position: sticky;
  top: var(--orbit-top);
  height: var(--orbit-height);
  isolation: isolate;
}
.history-flight canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.history-flight-copy {
  position: absolute;
  inset: 47% auto auto 0;
  transform: translateY(-50%);
  max-width: min(42%, 460px);
}
.launch-year {
  position: absolute;
  top: 78%;
  left: 50%;
  transform: translate(-50%, calc(-100% + (1 - var(--date)) * 12px));
  display: grid;
  justify-items: center;
  padding: 7px 16px;
  color: #1d376d;
  border-radius: 14px;
  opacity: var(--date);
  pointer-events: none;
  white-space: nowrap;
}
.launch-year.at-node {
  pointer-events: auto;
}
.launch-year:is(:hover, :focus-visible) {
  background: rgba(250, 249, 248, 0.88);
}
.launch-year:focus-visible {
  opacity: 1;
}
.launch-year strong {
  font-size: clamp(2.3rem, 5.75vw, 5rem);
  font-weight: 500;
  line-height: 1;
}
.launch-year span {
  font-size: clamp(0.85rem, 1.2vw, 1.05rem);
  margin-top: 6px;
}
@media (max-width: 650px) {
  .history-passage {
    --orbit-height: clamp(440px, calc(100svh - var(--header-height) - 124px), 605px);
    --orbit-dwell: clamp(260px, 43svh, 400px);
  }
  .history-flight-copy {
    inset: 4px 0 auto;
    transform: none;
    max-width: none;
  }
  .launch-year {
    top: 88%;
  }
}
@media (max-height: 490px), (prefers-reduced-motion: reduce) {
  .history-passage {
    --orbit-dwell: 8px;
  }
  .history-flight {
    position: relative;
    top: auto;
  }
}
</style>
