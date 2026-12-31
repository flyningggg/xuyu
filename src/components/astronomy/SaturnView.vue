<script setup>
/**
 * 土星环下的回望场景。
 * 对话框在进入时持有焦点，退出动画结束后归还给原入口。
 * 背景星点由固定种子生成，避免回放时天空重新排列。
 * @module components/astronomy/SaturnView
 * @see [DetailView.vue](../../views/DetailView.vue) 调用入口
 */
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useExhibit } from '../../composables/useExhibit.js'
import { ramp, mix } from '../../transitions/scaleMotion.js'
import { loadPlanetMaps } from '../../rendering/planets/planetMaterial.js'
import { paintPortrait, planetShadow, localLighting } from '../../rendering/planets/archivePortrait.js'

const emit = defineEmits(['close', 'observed'])
const dialog = ref(null)
const leaving = ref(false)
let exitTimer
/**
 * 退出从土星环下回望地球的独立场景。
 * 通过对话框的关闭流程统一处理返回。
 */
function exit() {
  if (leaving.value) return
  if (reduced.value) {
    dialog.value.close()
    return
  }
  leaving.value = true
  exitTimer = setTimeout(() => dialog.value?.close(), 490)
}
/**
 * 在退出动画真正结束时关闭模态窗口。
 * 检查动画名，忽略内部其它元素冒泡的结束事件。
 * @param event 触发本次操作的原生事件。
 */
function finish(event) {
  if (leaving.value && event.animationName.startsWith('leave-sky')) dialog.value.close()
}
const tau = Math.PI * 2
let seed = 20130719
/**
 * 生成可复现的星点分布。
 * 动画重绘时继续使用预先选定的位置。
 * @returns 落在单位区间的伪随机数。
 */
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0
  return seed / 4294967296
}
const stars = Array.from({ length: 750 }, () => [random(), random(), random(), random()])
const bands = [
  [1.23, 1.5, 0.22],
  [1.52, 1.88, 0.75],
  [1.96, 2.19, 0.58],
  [2.2, 2.27, 0.36],
  [2.32, 2.33, 0.68],
]
// 各环带按半径的负 3/2 次幂差速转动，掠过环面时保留远近遮挡。
const grains = Array.from({ length: 36500 }, (_, i) => {
  const [a, b, shine] = bands[i % 16 === 0 ? 4 : i % 7 === 0 ? 3 : i % 4 === 0 ? 0 : i % 2 === 0 ? 2 : 1]
  const radius = mix(a, b, random()),
    angle = tau * random()
  return {
    radius,
    angle,
    rate: 0.68 / radius ** 1.5,
    light: shine * (0.78 + 0.22 * Math.sin(radius * 240)) * (0.48 + random() * 0.52),
  }
})
/**
 * 根据演示时间绘制土星、环和远处的地球。
 * 将背景与前景分开处理，避免环带穿过星体。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param t 归一化时间。
 */
function paint(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h)
  const narrow = w < h * 0.85
  const fly = ramp(t, 0, 0.66),
    pass = Math.sin(Math.PI * fly)
  const cx = w * mix(0.5, narrow ? 0.36 : 0.29, fly),
    cy = h * mix(0.45, narrow ? 0.085 : -0.02, fly)
  const radius = Math.min(w, h) * (0.19 + (narrow ? 0.46 : 0.36) * fly + 0.38 * pass)
  const roll = mix(-0.29, -0.17, fly) + pass * 0.22
  const tilt = 0.32 - 0.225 * pass
  for (const [x, y, lum, depth] of stars) {
    ctx.fillStyle = 'rgba(196,215,254,' + (0.18 + 0.61 * lum) + ')'
    ctx.fillRect(((x - fly * depth * 0.056 + 1) % 1) * w, ((y - fly * depth * 0.15 + 1) % 1) * h, 0.42 + lum, 0.42 + lum)
  }
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(roll)
  const grainSize = Math.min(2.5, 0.65 + radius / 430 + pass * 0.67)
  const light = localLighting('saturn', 0, { x: -0.65, y: -0.3, z: 0.74 - 2.8 * fly })
  const cosine = Math.sqrt(1 - tilt * tilt)
  const flybyPlane = { saturn: true, tilt, cosine, slope: tilt / cosine, offset: 0, scale: 1 }
  /**
   * 单独绘制面向镜头或背向镜头的半环。
   * 两次调用之间插入星体本身以建立遮挡。
   * @param front 是否绘制靠近观察者的一半。
   */
  function ring(front) {
    ctx.fillStyle = front ? '#ffe2ac' : '#bacce7'
    for (const g of grains) {
      const angle = g.angle + g.rate * t,
        z = Math.sin(angle) * g.radius
      if (z > 0 !== front) continue
      const x = Math.cos(angle) * g.radius
      const shade = 1 - 0.74 * planetShadow(x, tilt * z, cosine * z, light)
      const near = pass * ramp(z, 0.8, 2.2)
      const size = grainSize * (0.69 + g.light * 0.68 + near * 0.77)
      ctx.globalAlpha = g.light * shade * (1 - near * 0.58)
      ctx.fillRect(x * radius - size / 2, z * radius * tilt - size / 2, size, size)
    }
    ctx.globalAlpha = 1
  }
  ring(false)
  ctx.save()
  ctx.scale(1, 0.925)
  const glow = ctx.createRadialGradient(0, 0, radius * 0.89, 0, 0, radius * 1.11)
  glow.addColorStop(0, '#050d1a00')
  glow.addColorStop(0.465, '#bda58055')
  glow.addColorStop(0.5, '#ffe9c5aa')
  glow.addColorStop(0.57, '#ffdb9f33')
  glow.addColorStop(1, '#ffdfb100')
  ctx.fillStyle = glow
  ctx.fillRect(-1.11 * radius, -1.11 * radius, 2.22 * radius, 2.22 * radius)
  ctx.restore()
  paintPortrait(
    ctx,
    'saturn',
    { cx: 0, cy: 0, radius, rotation: 0.55 + t * 0.82, pitch: 0.1 - Math.asin(tilt), flybyPlane, focusDepth: pass },
    light,
    0,
  )
  ring(true)
  ctx.restore()
  const x = w * (narrow ? 0.57 : 0.675),
    y = h * (narrow ? 0.49 : 0.535)
  const show = ramp(t, 0.54, 0.76)
  if (!show) return
  ctx.globalAlpha = show
  const halo = ctx.createRadialGradient(x, y, 0, x, y, 21)
  halo.addColorStop(0, '#b1e2ff')
  halo.addColorStop(0.18, '#74b3ff88')
  halo.addColorStop(1, '#437bff00')
  ctx.fillStyle = halo
  ctx.fillRect(x - 21, y - 21, 42, 42)
  ctx.fillStyle = '#d4f3ff'
  ctx.beginPath()
  ctx.arc(x, y, 2.7, 0, tau)
  ctx.fill()
  const line = ramp(t, 0.68, 0.85)
  ctx.strokeStyle = '#b0d4ffb3'
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.moveTo(x + 7, y - 7)
  ctx.lineTo(x + 7 + line * 29, y - 7 - line * 29)
  ctx.lineTo(x + 7 + line * 52, y - 7 - line * 29)
  ctx.stroke()
  ctx.globalAlpha = ramp(t, 0.81, 0.94)
  ctx.font = '13px monospace'
  ctx.fillStyle = '#c0deff'
  ctx.fillText('地球  EARTH', x + 36, y - 47)
  ctx.globalAlpha = 1
}
const { canvas, progress, playing, seek, render, reduced } = useExhibit(paint, { duration: 5300 })
watch(
  () => progress.value >= 0.9,
  (visible) => {
    if (visible) emit('observed')
  },
  { immediate: true },
)
onMounted(() => {
  dialog.value.showModal()
  loadPlanetMaps('saturn').then(render)
})
onUnmounted(() => {
  clearTimeout(exitTimer)
  dialog.value?.close()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="cassini"
    :class="{ leaving }"
    @cancel.prevent="exit"
    @animationend.self="finish"
    aria-label="从土星回望地球"
    @close="emit('close')"
  >
    <canvas ref="canvas" role="img" aria-label="从土星环下方回望，一粒蓝光就是地球。"></canvas>
    <header>
      <span>卡西尼号 <span class="mono"> / 2013.07.19</span></span> <button autofocus @click="exit">返回土星</button>
    </header>
    <div class="memory" :style="{ opacity: ramp(progress, 0.77, 1) }">
      <div class="mono">EARTH&#x3000;·&#x3000;约 14.4 亿千米</div>
    </div>
    <footer>
      <a
        href="https://science.nasa.gov/photojournal/the-day-the-earth-smiled-sneak-preview/"
        target="_blank"
        rel="noopener noreferrer"
        >NASA 原片</a
      >
      <button v-if="playing" @click="seek(1)">跳过</button>
      <button v-else-if="!reduced" @click="seek(0, true)">重播</button>
    </footer>
  </dialog>
</template>

<style scoped>
.cassini {
  position: fixed;
  inset: 0;
  margin: 0;
  border: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  padding: 0;
  overflow: hidden;
  background: radial-gradient(ellipse at 70% 34%, #111c30, #090e17 62%, #06090f);
  color: #f6f8ff;
}
.cassini::backdrop {
  background: transparent;
}
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
header,
footer {
  position: absolute;
  inset: auto 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: clamp(15px, 3.6vh, 42px) var(--pad);
  gap: 6px;
}
header {
  top: 0;
  background: linear-gradient(#050b18a1, transparent);
}
footer {
  bottom: 0;
  font-size: 0.875rem;
  color: #cdd6e7;
}
a {
  text-decoration: underline;
  text-underline-offset: 5px;
}
button {
  border: 1px solid #ffffff52;
  background: #13213e66;
  color: white;
  min-height: 40px;
  padding: 0 18px;
  border-radius: 32px;
  font-size: 0.9rem;
  white-space: nowrap;
}
button:hover {
  background: #334466;
}
.memory {
  position: absolute;
  left: var(--pad);
  bottom: max(99px, 14vh);
  pointer-events: none;
}
.memory .mono {
  color: #b5d6ff;
  font-size: 0.87rem;
}
@media (max-width: 375px) {
  header {
    font-size: 0.84rem;
  }
  button {
    padding: 0 12px;
  }
  footer {
    font-size: 0.8rem;
  }
}
@media (max-height: 500px) {
  .memory {
    bottom: 62px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .cassini[open] {
    animation: arrive 0.72s cubic-bezier(0.35, 0, 0.3, 1) both;
  }
  .cassini[open].leaving {
    animation: leave-sky 0.44s cubic-bezier(0.32, 0, 0.3, 1) forwards;
  }
  @keyframes arrive {
    from {
      opacity: 0;
    }
  }
  @keyframes leave-sky {
    to {
      opacity: 0;
    }
  }
}
</style>
