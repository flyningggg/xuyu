<script setup>
/**
 * 通用粒子画布的 Vue 边界。
 * 父组件通过属性描述本帧目标，通过事件接收选择和光照结果。
 * 只向外公开缩放及取景方法，绘制细节由每个实例自己的控制器持有。
 * @module components/astronomy/ParticleScene
 * @see [App.vue](../../App.vue) 调用入口
 * @see [ArchiveView.vue](../../views/ArchiveView.vue) 调用入口
 * @see [ClosingView.vue](../../views/ClosingView.vue) 调用入口
 */
import { ref } from 'vue'
import { scales } from '../../data/index.js'
import { useParticleScene } from '../../composables/useParticleScene.js'

const props = defineProps({
  // 未传入时采用常规画幅，传入零则表示已经展开的详情全景。
  cover: Number,
  layer: { type: Number, default: 0 },
  object: { type: String, default: 'earth' },
  mode: { type: String, default: 'object' },
  // 选中项控制轨道高亮，近景层级由下面的两个焦点编号独立决定。
  selected: { type: String, default: 'earth' },
  speed: { type: Number, default: 1 },
  paused: Boolean,
  interactive: Boolean,
  zoom: { type: Number, default: 1 },
  // 每次递增表示一次复位操作，连续点击也可以被观察器区分。
  reset: { type: Number, default: 0 },
  actualScale: Boolean,
  // 主画布向资料卡反馈实际受光方向，独立卡片可以只消费光照结果。
  syncLighting: Boolean,
  lightView: Object,
  focusId: String,
  satelliteId: String,
  lunarDetails: Boolean,
  // 前两段进度分别描述粒子展开与镜头拉远。
  // 尺度指数描述具体距离，不能用过渡百分比替代。
  formation: { type: Number, default: 1 },
  pullback: { type: Number, default: 0 },
  scaleExponent: { type: Number, default: scales[4].exponent },
  // 进入档案时画布移动与推荐卡片展开使用两条独立曲线。
  archiveTravel: { type: Number, default: 0 },
  archiveProgress: { type: Number, default: 0 },
  souvenirs: { type: Array, default: () => [] },
  // 尾页与导航只在过渡期间提供临时帧，其余时间保持为空。
  closingFrame: { type: Object, default: null },
  // 尾页全屏画布不接管正文操作，只旁听插图占位区域。
  contactTarget: Object,
  transferFrame: { type: Object, default: null },
  openingArrival: Object,
  objectFlight: Object,
  // 同一天体的入轨与离轨分别影响高亮、冻结和遮罩逻辑。
  orbitArrival: Object,
  orbitDeparture: Object,
  // 比较页下拉选择时只向变化的一侧传入起止帧和进度。
  objectMorph: Object,
})
const emit = defineEmits(['select', 'lighting', 'focus', 'scale-wheel', 'scale-nudge'])
const canvas = ref(null)
const {
  pointerDown,
  pointerUp,
  pointerMove,
  lostCapture,
  pointerLeave,
  keyView,
  doubleClick,
  stopMotion,
  wheel,
  zoomBy,
  readOpeningPose,
  readObjectFrame,
  readSolarObjectFrame,
  readVisibleSolarObjectFrame,
} = useParticleScene(canvas, props, emit)
// 上层只需取景快照和统一的缩放入口，不能直接改写粒子缓冲。
defineExpose({ zoomBy, readOpeningPose, readObjectFrame, readSolarObjectFrame, readVisibleSolarObjectFrame })
</script>

<template>
  <canvas
    ref="canvas"
    class="particle"
    :class="{ interactive, focused: focusId }"
    :aria-hidden="!interactive || archiveTravel > 0"
    :aria-label="
      interactive
        ? pullback === 1
          ? '宇宙尺度，滚轮翻页，按住 Alt 滚动或用加减键缩放，拖动或用方向键旋转'
          : '粒子视图，拖动或用方向键旋转'
        : undefined
    "
    :tabindex="interactive && archiveTravel === 0 ? 0 : undefined"
    @keydown="keyView"
    @pointerdown="pointerDown"
    @pointermove="pointerMove"
    @pointerup="pointerUp"
    @pointercancel="stopMotion"
    @lostpointercapture="lostCapture"
    @pointerleave="pointerLeave"
    @dblclick="doubleClick"
    @wheel="wheel"
  ></canvas>
</template>
