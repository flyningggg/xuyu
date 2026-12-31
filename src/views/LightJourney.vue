<script setup>
/**
 * 单独路由下的光程演示。
 * 秒数用于实际传播时间的读数，动画时长将不同量级压缩到可观看的区间。
 * 保留原链接的访问方式，不插入主线滚动顺序。
 * @module views/LightJourney
 * @see [index.js](../router/index.js) 调用入口
 */
import { vGlide } from '../transitions/feedback.js'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ParticleScene from '../components/astronomy/ParticleScene.vue'

// 秒数用于计算读数，duration 只决定本页演示用时，单位为毫秒。
// 更换参考资料时应核对光源对象和距离单位，避免把往返光程写成单程时间。
const sources = [
  {
    // 以平均地月距离估算，月球轨道偏心导致的变化未纳入演示。
    id: 'moon',
    name: '月球',
    distance: '38.44 万 km',
    time: '1.3 秒',
    seconds: 384400 / 299792.458,
    duration: 1700,
    reference: 'https://science.nasa.gov/moon/facts/',
  },
  {
    // 使用一个天文单位换算单程时间，显示值采用便于阅读的近似数。
    id: 'sun',
    name: '太阳',
    distance: '1 AU',
    time: '8 分 20 秒',
    seconds: 149597870.7 / 299792.458,
    duration: 2900,
    reference: 'https://science.nasa.gov/sun/facts/',
  },
  {
    // 按每年 365.25 天换算为秒，展示距离与光行年数的对应关系。
    id: 'proxima',
    name: '比邻星',
    distance: '4.24 光年',
    time: '4.24 年',
    seconds: 4.24 * 31557600,
    duration: 3900,
    reference:
      'https://science.nasa.gov/exoplanets/other-stars-other-worlds/our-nearest-celestial-neighbor-an-exotic-3-star-system/',
  },
  {
    // 这里选取的是仙女座星系到银河系附近的距离量级，与星盘直径区分。
    id: 'andromeda',
    name: '仙女座星系',
    distance: '250 万光年',
    time: '250 万年',
    seconds: 2500000 * 31557600,
    duration: 4900,
    reference: 'https://science.nasa.gov/asset/hubble/andromeda-m31-phast-mosaic-video/',
  },
]
const route = useRoute(),
  router = useRouter()
const targetId = ref('sun'),
  progress = ref(0),
  playing = ref(false)
// 外部地址可能带有未知光源，默认读取太阳这一项以保证画布和读数都有数据。
const source = computed(() => sources.find((s) => s.id === targetId.value) || sources[1])
const arrived = computed(() => progress.value >= 1)
// 到达状态优先于暂停状态，播放结束后按钮会提示重新发射。
const phase = computed(() =>
  arrived.value ? '已收到光' : playing.value ? '光正在传播' : progress.value > 0 ? '传播已暂停' : '等待出发',
)
const buttonLabel = computed(() =>
  playing.value ? '暂停' : arrived.value ? '再发一次' : progress.value > 0 ? '继续传播' : '发出一束光',
)
let frame = 0

/**
 * 停止光程演示的计时。
 * 保留读数供暂停时查看。
 */
function stop() {
  playing.value = false
  cancelAnimationFrame(frame)
}
/**
 * 中断当前光程并将进度归零。
 * 切换光源后不能沿用上一段行程的时间。
 */
function reset() {
  stop()
  progress.value = 0
}
/**
 * 选取光源并同步页面地址。
 * 场景内用压缩的演示时长，数值采用对应光源的真实光程。
 * @param id 光源的稳定标识。
 */
function selectSource(id) {
  if (id === targetId.value) return
  targetId.value = id
  reset()
  if (route.name === 'light') router.replace({ name: 'light', query: { source: id } })
}
/**
 * 从当前进度启动光程演示。
 * 到达终点后再次播放从零开始。
 */
function play() {
  if (playing.value) {
    stop()
    return
  }
  if (arrived.value) progress.value = 0
  // 按已完成的比例反推起始时间，恢复播放时从拖动或暂停处继续。
  // 这一偏移量只与屏幕演示时长有关，不含光源的真实传播秒数。
  const start = performance.now() - progress.value * source.value.duration
  playing.value = true
  /**
   * 按光源设定的演示时长推进光点。
   * 末帧固定在终点，避免继续累计误差。
   * @param now 当前动画帧的毫秒时间戳。
   */
  function tick(now) {
    progress.value = Math.min(1, (now - start) / source.value.duration)
    if (progress.value < 1) frame = requestAnimationFrame(tick)
    else playing.value = false
  }
  frame = requestAnimationFrame(tick)
}
/**
 * 接收手动拖动的光程进度。
 * 同步更新位置和剩余时间。
 * @param event 触发本次操作的原生事件。
 */
function scrub(event) {
  stop()
  progress.value = Number(event.target.value) / 1000
}

const elapsed = computed(() => {
  if (progress.value === 0) return '0 秒'
  if (arrived.value) return source.value.time
  const secs = source.value.seconds * progress.value
  if (source.value.id === 'moon') return secs.toFixed(2) + ' 秒'
  if (source.value.id === 'sun') {
    const total = Math.floor(secs + 0.5)
    return total >= 60 ? Math.floor(total / 60) + ' 分 ' + (total % 60) + ' 秒' : total + ' 秒'
  }
  const years = secs / 31557600
  if (source.value.id === 'proxima') return years.toFixed(2) + ' 年'
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(years / 10000) + ' 万年'
})
watch(
  () => [route.name, route.query.source],
  ([chapter, id]) => {
    if (chapter !== 'light' || !id) return
    const resolved = sources.some((s) => s.id === id) ? id : 'sun'
    if (resolved !== targetId.value) {
      targetId.value = resolved
      reset()
    }
  },
  { immediate: true },
)
onUnmounted(stop)
</script>

<template>
  <section class="page journey-page">
    <div class="journey-head">
      <div><h2 class="chapter-title">光的旅程</h2></div>
      <div v-glide="targetId" class="segment journey-tabs" aria-label="选择出发天体">
        <button
          v-for="s in sources"
          :key="s.id"
          :class="{ on: s.id === targetId }"
          :aria-pressed="s.id === targetId"
          @click="selectSource(s.id)"
        >
          {{ s.name }}
        </button>
      </div>
    </div>

    <div class="light-bench" :class="['light-' + source.id, { arrived }]" :style="{ '--flight': progress * 100 + '%' }">
      <div class="bench-reading">
        <div>
          <div class="bench-label">光行时</div>
          <strong class="mono">{{ source.time }}</strong>
        </div>
        <span class="bench-distance mono">{{ source.distance }}</span>
      </div>

      <div class="optical-track" aria-hidden="true">
        <div class="emitter" :class="{ mapped: source.id === 'moon' || source.id === 'sun' }">
          <template v-if="source.id === 'moon' || source.id === 'sun'"
            ><i class="planet-halo"></i><ParticleScene :object="source.id" :zoom="source.id === 'moon' ? 1.11 : 1.43"
          /></template>
          <i v-else class="emitter-surface"></i>
        </div>
        <div class="light-path">
          <i class="path-base"></i>
          <i class="path-fill"></i>
          <i v-for="mark in 3" :key="mark" class="path-tick" :style="{ left: mark * 25 + '%' }"></i>
          <i v-show="progress > 0" class="photon"></i>
        </div>
        <div class="receiver mapped"><i class="planet-halo"></i><ParticleScene object="earth" :zoom="1.43" /></div>
      </div>

      <div class="bench-labels">
        <div>
          <span>{{ source.name }}</span>
        </div>
        <div class="propagation" role="status">{{ phase }}</div>
        <div><span>地球</span></div>
      </div>
    </div>

    <div class="journey-controls">
      <button class="dark-button" @click="play">{{ buttonLabel }}</button>
      <div class="journey-scrubber">
        <label for="flight-progress">演示进度</label>
        <input
          id="flight-progress"
          type="range"
          min="0"
          max="1000"
          :value="Math.round(progress * 1000)"
          :aria-valuetext="Math.round(progress * 100) + '%，已传播约 ' + elapsed"
          @input="scrub"
        />
      </div>
      <span class="mono journey-elapsed">已传播 {{ elapsed }}</span>
      <button v-if="progress > 0" class="plain-link" @click="reset">重置</button>
    </div>

    <div class="journey-explainer">
      <div><span>时间、距离为示意比例</span><a :href="source.reference" target="_blank" rel="noopener noreferrer">数据来源</a></div>
    </div>
  </section>
</template>
