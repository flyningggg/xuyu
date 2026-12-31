<script setup>
/**
 * 首屏题句与天文单位标尺。
 * 右侧区域只提供开篇画布的测量位置，实际粒子由主线视图绘制。
 * 从结尾返回时先隐藏标题，等粒子到位后恢复。
 * @module views/HomeView
 * @see [JourneyView.vue](./JourneyView.vue) 调用入口
 */
import { useExperience } from '../composables/experience.js'
import { RouterLink } from 'vue-router'

const { layout } = useExperience()
const { homeArt, homeHeading, homeReturn, homeArriving, openingProgress, homeScale } = layout
</script>

<template>
  <section
    id="chapter-home"
    data-chapter="home"
    class="page home"
    :class="{ 'return-wait': homeReturn, 'return-arrival': homeArriving }"
  >
    <div class="home-hero">
      <div class="hero-copy" :inert="!!homeReturn">
        <h1 ref="homeHeading" tabindex="-1" aria-description="王勃《滕王阁序》">
          <span>天高地迥，</span><span>觉宇宙之无穷。</span>
        </h1>
      </div>
      <div ref="homeArt" class="home-art">
        <span v-if="openingProgress < 0.28" class="home-coordinate mono">{{ (10 ** Number(homeScale)).toPrecision(3) }} AU</span>
      </div>
    </div>
    <div class="home-ruler" :inert="!!homeReturn">
      <RouterLink to="/explore/solar" class="scroll-guide" aria-label="前往太阳系"
        ><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="1.5" /></svg
      ></RouterLink>
      <input
        v-model.number="homeScale"
        class="ruler-input"
        type="range"
        min="-2"
        max="2"
        step=".01"
        aria-label="粒子视野尺度"
        :aria-valuetext="(10 ** Number(homeScale)).toPrecision(3) + ' AU'"
      />
      <div class="ticks mono" aria-hidden="true">
        <span>0.01 AU</span><span>0.1 AU</span><span>1 AU</span><span>10 AU</span><span>100 AU</span>
      </div>
    </div>
  </section>
</template>
