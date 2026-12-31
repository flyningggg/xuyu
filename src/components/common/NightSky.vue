<script setup>
/**
 * 章节暗场的远景层。
 * 暗场的进入条件在历史模块中判定，这里只负责背景绘制。
 * 以节点尺寸为准分配像素缓冲，避免在页面主循环中重复创建星点。
 * @module components/common/NightSky
 * @see [App.vue](../../App.vue) 调用入口
 */
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps({ scene: String })
const sky = ref(null)
let observer

/**
 * 固定星位，只在进入暗场或改变尺寸时绘制。阅读和拖动不会让远处的星星跟着抖动。
 * 按当前视口大小重建暗场星点。
 * 调整分辨率时重设随机序列，星点分布保持稳定。
 */
function draw() {
  if (!props.scene || !sky.value) return
  const canvas = sky.value,
    w = canvas.clientWidth,
    h = canvas.clientHeight
  const dpr = Math.min(2, devicePixelRatio || 1)
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  let seed = 0x1a25b
  /**
   * 为本次背景绘制生成确定的采样值。
   * 局部种子不会影响其它画布。
   * @returns 下一个星点的分布参数。
   */
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const voyage = props.scene === 'voyage'
  const narrow = w < 721
  const count = Math.min(4500, Math.ceil((w * h) / (voyage ? 870 : 1620)))
  const hues = ['#d2dcf2', '#eef1fa', '#94baff', '#ffe4bc']
  for (let i = 0; i < count; i++) {
    const x = random() * w,
      y = random() * h
    const rare = random() ** 9
    const radius = 0.26 + random() * 0.42 + rare * 0.6
    const light = 0.16 + random() * 0.42 + rare * 0.4
    const hue = hues[Math.floor(random() * hues.length)]
    // 年表正文一侧、手机画面下方及页眉附近保留负空间。
    const fade = voyage ? (narrow ? 1 - y / h : x / w) : 1
    const alpha = Math.min(1, light) * Math.min(1, Math.max(0, fade * 1.65 - 0.33)) * Math.min(1, y / 165)
    ctx.globalAlpha = alpha
    ctx.fillStyle = hue
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, 2 * Math.PI)
    ctx.fill()
    if (rare > 0.92) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 5)
      glow.addColorStop(0, '#adc7ff48')
      glow.addColorStop(1, '#adc7ff00')
      ctx.fillStyle = glow
      ctx.fillRect(x - 5, y - 5, 10, 10)
    }
  }
}
onMounted(() => {
  observer = new ResizeObserver(draw)
  observer.observe(sky.value)
})
watch(() => props.scene, draw, { flush: 'post' })
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <canvas ref="sky" aria-hidden="true" class="night-sky" :class="{ lit: scene }"></canvas>
</template>

<style scoped>
.night-sky {
  pointer-events: none;
  position: fixed;
  z-index: -1;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  background: radial-gradient(ellipse 68% 66% at 65% 54%, #111927 0%, #090e17 47%, #06090f 100%);
}
.night-sky.lit {
  opacity: 1;
}
@media (prefers-reduced-motion: no-preference) {
  .night-sky {
    transition: opacity 0.45s cubic-bezier(0.35, 0, 0.3, 1);
  }
  .night-sky.lit {
    transition-duration: 0.78s;
  }
}
</style>
