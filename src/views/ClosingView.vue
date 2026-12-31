<script setup>
/**
 * 从最后一项航天任务收束到回望。
 * 首次进入时读取可见时间节点，随后用同一快照推进散开与汇聚。
 * 点击返回时把当前帧交给外层，让粒子球继续移到首屏。
 * @module views/ClosingView
 * @see [JourneyView.vue](./JourneyView.vue) 调用入口
 */
import { clamp, mix, ease } from '../utils/interpolation.js'
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import ParticleScene from '../components/astronomy/ParticleScene.vue'

const props = defineProps({
  travel: { type: Object, required: true },
  readRail: { type: Function, required: true },
  returnFrame: { type: Object, default: null },
  covered: Boolean,
})
const emit = defineEmits(['rail-fade', 'return-home'])
const runway = ref(null)
const art = ref(null)
const reveal = ref(0)
const scene = shallowRef(null)
const visibleScene = computed(() => props.returnFrame ?? scene.value)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let frame = 0
let lastFade = 0
let captured
let capturedWidth
let observer

/**
 * 在时间轴末端读取可见节点并计算收尾进度。
 * 先让节点离轨，再接到与开篇共用的粒子图形。
 */
function update() {
  frame = 0
  const track = runway.value.getBoundingClientRect()
  const height = window.innerHeight
  const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 72
  const lead = Math.min(380, height * 0.405)
  const progress = clamp((top + lead - track.top) / (track.height + lead))
  const wantsMotion = !reduced.matches
  const fade = wantsMotion ? ease(progress / 0.23) : 0
  if (fade !== lastFade) {
    lastFade = fade
    emit('rail-fade', fade)
  }
  reveal.value = wantsMotion ? ease((progress - 0.77) / 0.22) : 1

  // 年份节点的视口坐标依赖窗口宽度。
  // 宽度变化后必须重新采样，不能拉伸旧的位置。
  const width = document.documentElement.clientWidth
  if (wantsMotion && track.top < height * 1.1 && (progress <= 0.18 || capturedWidth !== width)) {
    const rail = props.readRail()
    if (rail && rail.nodes[0].y >= top && rail.nodes[0].y <= top + height * 0.29) {
      captured = rail
      capturedWidth = width
    }
  }
  if (progress === 0 && wantsMotion) {
    scene.value = null
    return
  }
  const box = art.value.getBoundingClientRect()
  if (box.bottom < top - 10 || (reduced.matches && box.top > height)) {
    scene.value = null
    return
  }

  const narrow = width <= 650
  // 先完成星点散开与会聚，最后一段再收回到回望版面中的留白区域。
  const landing = wantsMotion ? ease((progress - 0.63) / 0.37) : 1
  const flyX = width * mix(0.5, narrow ? 0.5 : 0.67, ease((progress - 0.35) / 0.43))
  const flyY = (height - top) * mix(0.47, 0.43, ease((progress - 0.36) / 0.48))
  const artRadius = Math.min(box.width * 0.34, box.height * 0.39)
  const flightRadius = Math.min(width * (narrow ? 0.27 : 0.17), (height - top) * 0.27)
  // 没有可复用的年份位置时让绘制器使用默认分布。
  const rail = capturedWidth === width ? captured : null
  scene.value = {
    progress: wantsMotion ? progress : 1,
    x: mix(flyX, box.left + box.width / 2, landing),
    y: mix(flyY, box.top - top + box.height * 0.49, landing),
    radius: mix(flightRadius, artRadius, landing),
    nodes: rail?.nodes.map((node) => ({ ...node, y: node.y - top })) ?? [],
    left: rail?.left ?? width * 0.07,
    right: rail?.right ?? width * 0.93,
  }
}

/**
 * 把最后一章的布局读取推迟到下一帧。
 * 连续滚动时始终只排队一次。
 */
function schedule() {
  if (!frame) frame = requestAnimationFrame(update)
}

/**
 * 携带当前粒子姿态请求返回开篇。
 * 区分键盘与鼠标触发，键盘返回后需恢复可读焦点。
 * @param event 触发本次操作的原生事件。
 */
function returnHome(event) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (props.returnFrame) return
  const keyboard = event.detail === 0
  // 鼠标返回时释放链接焦点，避免再次下滑时跳过题句淡入。
  if (!keyboard) event.currentTarget.blur()
  emit('return-home', reduced.matches ? null : scene.value, keyboard)
}

onMounted(() => {
  observer = new ResizeObserver(schedule)
  observer.observe(runway.value)
  observer.observe(art.value)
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
  <div class="closing" :class="{ 'is-returning': returnFrame }">
    <div ref="runway" class="closing-runway" aria-hidden="true"></div>
    <section id="chapter-about" data-chapter="about" class="page about-page" :style="{ '--about-reveal': reveal }">
      <div class="about-intro">
        <div class="hero-copy about-summary">
          <h2 class="chapter-title" tabindex="-1"><span>身有涯，</span><span>犹敢问天。</span></h2>
          <RouterLink to="/" custom v-slot="{ href }">
            <a class="light-button" :href="href" @click="returnHome">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M5 11l7-7 7 7M12 4v16" />
              </svg>
              返回首页
            </a>
          </RouterLink>
        </div>
        <div ref="art" class="about-art" role="img" :aria-label="travel.text || '星尘环绕的地球'"></div>
      </div>
    </section>
    <div v-if="visibleScene" class="closing-sky" :class="{ covered }" aria-hidden="true">
      <ParticleScene mode="closing" :contact-target="art" :closing-frame="visibleScene" :souvenirs="travel.ids" />
    </div>
  </div>
</template>

<style scoped>
.closing-runway {
  height: clamp(310px, 49svh, 470px);
}
.closing-sky {
  position: fixed;
  inset: var(--header-height) 0 0;
  pointer-events: none;
  z-index: 2;
}
.closing-sky.covered {
  opacity: 0;
}
.about-page {
  min-height: calc(100svh - var(--header-height));
  min-height: calc(100dvh - var(--header-height));
  display: grid;
  align-items: center;
}
.about-intro {
  display: grid;
  grid-template-columns: 0.98fr 1.22fr;
  align-items: center;
}
.about-summary {
  z-index: 3;
}
.about-summary > .light-button {
  gap: 7px;
  padding: 0 17px 0 14px;
  margin-top: clamp(22px, 3.5vh, 36px);
  font-size: 0.875rem;
  font-weight: 400;
  color: #505660;
  background: transparent;
}
.about-art {
  height: clamp(330px, 64svh, 680px);
  min-width: 0;
}
@media (prefers-reduced-motion: no-preference) {
  .about-summary:not(:focus-within) {
    opacity: var(--about-reveal);
    transform: translateY(calc((1 - var(--about-reveal)) * 20px));
  }
  .is-returning .about-page {
    opacity: 0;
    transform: translateY(-8px);
    pointer-events: none;
    transition:
      opacity 230ms ease,
      transform 230ms ease;
  }
}
@media (max-width: 650px) {
  .closing-runway {
    height: clamp(260px, 43svh, 395px);
  }
  .about-intro {
    grid-template-columns: minmax(0, 1fr);
    gap: clamp(16px, 4svh, 42px);
  }
  .about-art {
    height: clamp(220px, 40svh, 345px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .closing-runway {
    height: 18px;
  }
}
</style>
