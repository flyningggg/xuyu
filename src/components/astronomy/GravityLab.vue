<script setup>
/**
 * 双天体重力实验。
 * 比较的是同一初速度在不同重力下的飞行过程，两个面板必须取同一物理时刻。
 * 动画时长只控制演示节奏，页面读数来自抛体计算。
 * @module components/astronomy/GravityLab
 * @see [CompareView.vue](../../views/CompareView.vue) 调用入口
 */
import { computed } from 'vue'
import { useExhibit } from '../../composables/useExhibit.js'
import { jump } from '../../utils/experiments.js'

const props = defineProps({ pair: { type: Array, required: true } })
const flights = props.pair.map((b) => jump(b.gravity))
const end = Math.max(...flights.map((b) => b.duration))
const peak = Math.max(...flights.map((b) => b.apex))
/**
 * 用适合当前跳高的单位显示高度。
 * 低于十分之一米切换为厘米，保留小重力差异。
 * @param m 跳跃高度，单位米。
 * @returns 带单位与两位小数的读数。
 */
const distance = (m) => (m < 0.1 ? (m * 100).toFixed(2) + ' cm' : m.toFixed(2) + ' m')
const unusual = props.pair.some((b) => ['sun', 'jupiter', 'saturn', 'uranus', 'neptune'].includes(b.id))
/**
 * 将演示进度换算为统一的物理时刻。
 * 开场保留准备动作，运动时段使用两人中较长的腾空时间。
 * @param p 归一化播放进度。
 * @returns 从起跳算起的秒数。
 */
const instant = (p) => Math.max(0, (p - 0.09) / 0.86) * end
const { canvas, progress, playing, seek } = useExhibit(paint, { duration: 3700 })
const time = computed(() => instant(progress.value))

/**
 * 脚下用点阵表现局部地平线；小人由躯干、两段式四肢和头盔组成。
 * 根据脚底位置和伸展程度绘制人物。
 * 所有部件围绕同一局部原点缩放，双脚落地时对齐水平线。
 * @param ctx 当前图层的二维绘制上下文。
 * @param x 横向坐标。
 * @param y 纵向坐标。
 * @param scale 局部缩放系数。
 * @param reach 四肢的伸展程度。
 * @param color 当前部件的颜色。
 */
function jumper(ctx, x, y, scale, reach, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const hips = -13 + reach * 2
  /**
   * 沿关节点依次连接一条肢体。
   * 用线宽区分较粗的腿部和较细的手臂。
   * @param points 按连接次序排列的采样点。
   * @param width 肢体线条的粗细。
   */
  function limb(points, width) {
    ctx.lineWidth = width
    ctx.beginPath()
    for (const point of points) ctx.lineTo(...point)
    ctx.stroke()
  }
  limb(
    [
      [0, hips],
      [0, hips - 9],
    ],
    7,
  )
  for (const side of [-1, 1]) {
    limb(
      [
        [0, hips],
        [side * (3 + reach * 2), -7],
        [side * 4, 0],
        [side * 6, 0],
      ],
      3,
    )
    limb(
      [
        [side * 2, hips - 8],
        [side * 7, hips - 5 - reach * 6],
        [side * 10, hips - 1 - reach * 17],
      ],
      2.8,
    )
  }
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(0, hips - 16, 5.25, 0, Math.PI * 2)
  ctx.fill()
  limb(
    [
      [-2.1, hips - 16],
      [2.2, hips - 16],
    ],
    2,
  )
  ctx.fillStyle = '#d9e6f7'
  ctx.fillRect(-3, hips - 17, 6, 2.3)
  ctx.restore()
}
/**
 * 在相同初速和共同时间下绘制两次跳跃。
 * 共用最大高度作为纵轴基准，先落地的一侧停在地面等待。
 * @param ctx 当前图层的二维绘制上下文。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @param p 归一化播放进度。
 */
function paint(ctx, w, h, p) {
  ctx.clearRect(0, 0, w, h)
  const base = h - 13,
    span = h - 57,
    compact = w < 520
  const t = instant(p)
  for (const [i, b] of props.pair.entries()) {
    const f = flights[i]
    const x = w * (i ? 0.75 : 0.25) + (i ? 1 : -1) * (compact ? 0 : 14)
    const top = base - (span * f.apex) / peak
    const height = f.height(t)
    const y = base - (span * height) / peak
    const size = compact ? 0.81 : 1.1
    ctx.save()
    ctx.translate(x, base)
    ctx.fillStyle = b.color
    const half = Math.min(w * 0.205, 187)
    for (let k = 0; k < 420; k++) {
      const dx = half * 2 * (((k * 0.618034) % 1) - 0.5)
      const d = (dx / half) ** 2
      ctx.globalAlpha = (1 - d) * (0.68 - (0.5 * (k % 4)) / 4)
      ctx.fillRect(dx, (k % 7) * 1.45 + d * 8, 1.65, 1.65)
    }
    ctx.restore()
    const lx = x + (compact ? 22 : 34)
    ctx.strokeStyle = '#8596b6'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(lx, base)
    ctx.lineTo(lx, top)
    ctx.moveTo(lx - 4, top)
    ctx.lineTo(lx + 4, top)
    ctx.stroke()
    ctx.setLineDash([2, 4])
    ctx.beginPath()
    ctx.moveTo(x - 13, top)
    ctx.lineTo(lx - 4, top)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = b.color
    ctx.beginPath()
    ctx.arc(lx, y, 3.1, 0, 2 * Math.PI)
    ctx.fill()
    jumper(ctx, x, y - 1, size, Math.sqrt(height / f.apex), b.color)
  }
}
</script>
<template>
  <section class="lab" aria-label="跳跃高度实验">
    <div class="heading">
      <h2>同初速跳跃</h2>
      <button class="light-button" @click="seek(0, true)">{{ playing ? '重新起跳' : '同时起跳' }}</button>
    </div>
    <p>地球基准高度 50 cm</p>
    <div class="records">
      <div v-for="(body, i) in pair" :key="i">
        <span>{{ body.name }}</span>
        <strong class="mono">{{ distance(flights[i].apex) }}</strong>
        <small
          >滞空 {{ flights[i].duration.toFixed(2) }} 秒 ·
          {{ time >= flights[i].duration ? '已落地' : time > 0 ? '腾空' : '准备' }}</small
        >
      </div>
    </div>
    <canvas ref="canvas" aria-hidden="true"></canvas>
    <p class="fine">恒定重力，忽略空气阻力。{{ unusual ? '太阳与巨行星取参考面重力。' : '' }}</p>
  </section>
</template>
<style scoped>
.lab {
  margin: 16px auto 0;
  max-width: 1120px;
  border-top: 1px solid var(--line);
  padding-top: 19px;
}
.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
h2 {
  font-size: clamp(1.24rem, 2.4vw, 2rem);
}
.heading button {
  white-space: nowrap;
  min-height: 36px;
}
.records {
  display: grid;
  grid-template-columns: 1fr 1fr;
  text-align: center;
  margin-top: 16px;
}
.records strong {
  font-size: clamp(1.05rem, 1.9vw, 1.55rem);
  margin-left: 12px;
  font-weight: 500;
}
small,
.fine {
  display: block;
  color: var(--muted);
  font-size: 0.84rem;
  margin-top: 4px;
}
canvas {
  width: 100%;
  height: clamp(154px, 21svh, 252px);
  display: block;
}
.fine {
  text-align: center;
}
@media (max-width: 560px) {
  .heading {
    margin-bottom: 9px;
  }
  .heading button {
    padding: 0 11px;
  }
  .records strong {
    display: block;
    margin: 4px 0 0;
  }
  .records small {
    font-size: 0.77rem;
  }
}
</style>
