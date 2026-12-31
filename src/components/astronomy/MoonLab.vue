<script setup>
/**
 * 月球同步自转实验。
 * 通过改变自转与公转之比来观察同一表面标记相对地球的朝向。
 * 播放逻辑和轨道数学分别由演示时钟与实验函数处理。
 * @module components/astronomy/MoonLab
 * @see [DetailView.vue](../../views/DetailView.vue) 调用入口
 */
import { onMounted, ref } from 'vue'
import { useExhibit } from '../../composables/useExhibit.js'
import { lunarPose } from '../../utils/experiments.js'
import { drawPlanet, loadPlanetMaps } from '../../rendering/planets/planetMaterial.js'

const emit = defineEmits(['close'])
const dialog = ref(null),
  speed = ref(1)
const modes = [
  { rate: 1, name: '同步自转', text: '月球自转一周，恰好绕地球一周。' },
  { rate: 0, name: '停止自转', text: '公转半圈后，月背朝向地球。' },
  { rate: 2, name: '两倍自转', text: '每公转一周，月球自转两周。' },
]
/**
 * 从轨道进度和自转比求月球朝向。
 * 同时绘制绕地位置与固定月面标记，以便观察朝向是否改变。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param t 归一化时间。
 */
function paint(ctx, w, h, t) {
  const pose = lunarPose(t, speed.value)
  const stack = w < 505
  ctx.clearRect(0, 0, w, h)
  const cx = w * (stack ? 0.5 : 0.275),
    cy = h * (stack ? 0.285 : 0.5)
  const r = Math.min(w * (stack ? 0.34 : 0.179), h * (stack ? 0.173 : 0.343)),
    small = r * 0.244
  const mx = cx + r * pose.x,
    my = cy + r * pose.y
  const ex = w * (stack ? 0.5 : 0.775),
    ey = h * (stack ? 0.79 : 0.5),
    mr = Math.min(w * (stack ? 0.2 : 0.136), h * (stack ? 0.143 : 0.292))
  /**
   * 在示意图上标出一个定位点。
   * 复用当前填充色，让标记与对应图例一致。
   * @param x 横向坐标。
   * @param y 纵向坐标。
   */
  const dot = (x, y) => {
    ctx.fillStyle = '#cc5a17'
    ctx.strokeStyle = '#fff6df'
    ctx.lineWidth = 1.45
    ctx.beginPath()
    ctx.arc(x, y, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.strokeStyle = '#617ca477'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([3, 4])
  ctx.beginPath()
  ctx.moveTo(cx, cy)
  ctx.lineTo(mx, my)
  ctx.stroke()
  ctx.setLineDash([])
  drawPlanet(ctx, 'earth', { cx, cy, radius: r * 0.45, rotation: 0.67 + t * 2 * Math.PI, pitch: 1.6, count: 4800 })
  ctx.save()
  ctx.translate(mx, my)
  ctx.rotate(-Math.PI * 2 * t * speed.value)
  drawPlanet(ctx, 'moon', { cx: 0, cy: 0, radius: small, rotation: 0.55, pitch: 1.6, count: 2200, lunarDetails: true })
  ctx.restore()
  dot(mx + small * pose.markX, my + small * pose.markY)
  drawPlanet(ctx, 'moon', { cx: ex, cy: ey, radius: mr, rotation: 0.55 + pose.face, pitch: 0.1, count: 12800, lunarDetails: true })
  if (Math.cos(pose.face) > 0) dot(ex + mr * Math.sin(pose.face), ey)
  ctx.fillStyle = '#526380'
  ctx.font = '14px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('轨道上方', cx, 16)
  ctx.fillText('从地球看', ex, stack ? h * 0.58 : 16)
}
const { canvas, progress, playing, seek, toggle, render } = useExhibit(paint, { duration: 12000, loop: true, still: 0.32 })
/**
 * 切换自转和公转之间的速率比。
 * 下一次绘制按新倍率计算月面标记的位置。
 * @param rate 每次公转对应的自转圈数。
 */
function choose(rate) {
  speed.value = rate
  render()
}
onMounted(() => {
  dialog.value.showModal()
  Promise.all(['earth', 'moon'].map(loadPlanetMaps)).then(render)
})
</script>

<template>
  <dialog ref="dialog" aria-label="月球潮汐锁定实验" @close="emit('close')">
    <header><span>月球 · 潮汐锁定</span><button autofocus class="light-button" @click="dialog.close()">返回月球</button></header>
    <canvas
      ref="canvas"
      role="img"
      aria-label="左侧或上方展示月球公转与自转，另一侧呈现地球看到的月面。橙点表示同一处月面。"
    ></canvas>
    <div class="segment" role="group" aria-label="月球自转">
      <button
        v-for="m in modes"
        :key="m.rate"
        :class="{ on: speed === m.rate }"
        :aria-pressed="speed === m.rate"
        @click="choose(m.rate)"
      >
        {{ m.name }}
      </button>
    </div>
    <p aria-live="polite">{{ modes.find((m) => m.rate === speed).text }}</p>
    <div class="phase">
      <button class="light-button" @click="toggle">{{ playing ? '暂停' : '播放' }}</button>
      <input
        type="range"
        min="0"
        max="360"
        step="1"
        :value="progress * 360"
        aria-label="月球公转角度"
        @input="seek(Number($event.target.value) / 360)"
      />
      <output class="mono">{{ Math.round(progress * 360) }}°</output>
    </div>
    <small>圆轨道示意 · 忽略天平动与月相</small>
  </dialog>
</template>
<style scoped>
dialog {
  margin: auto;
  border: 1px solid var(--line);
  padding: clamp(16px, 3vw, 32px);
  background: var(--paper);
  border-radius: 26px;
  color: inherit;
  width: min(870px, 96vw);
  max-width: 96vw;
  max-height: 95svh;
  overscroll-behavior: contain;
  box-shadow: 0 18px 65px #0e214016;
}
dialog::backdrop {
  background: #22345136;
  backdrop-filter: blur(12px);
}
header,
.phase {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}
header,
small,
output {
  color: var(--muted);
  font-size: 0.88rem;
}
canvas {
  display: block;
  width: 100%;
  height: clamp(245px, 40vh, 420px);
  margin: 15px 0;
}
.segment {
  justify-content: center;
}
p {
  margin: 11px auto 15px;
  text-align: center;
}
input {
  min-width: 0;
  flex: 1;
  accent-color: var(--blue);
  cursor: pointer;
}
output {
  min-width: 42px;
}
small {
  margin-top: 10px;
  display: block;
}
.light-button {
  min-height: 36px;
  white-space: nowrap;
}
@media (max-width: 570px) {
  canvas {
    height: clamp(310px, 42svh, 456px);
  }
  .segment button {
    font-size: 0.85rem;
    padding: 6px 8px;
  }
  p {
    min-height: 3.5em;
  }
}
</style>
