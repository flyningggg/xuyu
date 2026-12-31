<script setup>
/**
 * 距离标尺、参照点与镜头读数。
 * 按键或点击选择离散参照物，滑块保留中间的连续视野。
 * 输入交给相机控制器处理，画布仍由主线容器统一持有。
 * @module views/ScaleView
 * @see [JourneyView.vue](./JourneyView.vue) 调用入口
 */
import { vGlide, vReadout } from '../transitions/feedback.js'
import { useExperience } from '../composables/experience.js'
import { RouterLink } from 'vue-router'
import { solar, scales, find } from '../data/index.js'
import { sunlight } from '../utils/experiments.js'
import { minScale, maxScale } from '../transitions/scaleMotion.js'

const { layout, scaleState } = useExperience()
const { scaleArt, scaleChapter, pullback, archiveTravel } = layout
const { solarScale, scaleCamera, exponent, scaleHandle, scaleReading, activeScale, lightTarget, chooseScale, scrubScale } =
  scaleState
const { destination } = scaleCamera
</script>

<template>
  <section
    id="chapter-scale"
    ref="scaleChapter"
    data-chapter="scale"
    class="page scale-page"
    @wheel="pullback === 1 && !archiveTravel && scaleCamera.wheel($event)"
  >
    <div class="page-head">
      <h2 class="chapter-title" tabindex="-1">宇宙尺度<small>示意比例</small></h2>
      <RouterLink class="light-button" to="/explore/solar">返回太阳系</RouterLink>
    </div>
    <div class="scale-feature">
      <div class="scale-copy">
        <div
          v-for="s in scales"
          :key="s.body"
          class="scale-stop"
          :class="{ current: s === activeScale }"
          :inert="s !== activeScale"
          :aria-hidden="s !== activeScale"
        >
          <h2>{{ s.name }}</h2>
          <p>{{ s.description }}</p>
          <div v-if="s === solarScale" class="light-time">
            <span>阳光抵达</span
            ><select aria-label="阳光抵达的行星" v-model="lightTarget">
              <option v-for="planet in solar.slice(1)" :key="planet.id" :value="planet.id">{{ planet.name }}</option>
            </select>
            <output v-readout="lightTarget" aria-live="polite">约 {{ sunlight(find(lightTarget).au) }}</output>
          </div>
          <RouterLink v-if="s === solarScale" class="plain-link" to="/explore/solar">探索太阳系</RouterLink>
          <RouterLink v-else-if="find(s.body)" class="plain-link" :to="'/archive/' + s.body">查看天体档案</RouterLink>
        </div>
      </div>
      <div ref="scaleArt" class="scale-art">
        <div v-if="pullback === 1 && !archiveTravel" class="scale-tools">
          <div class="scale-buttons" role="group" aria-label="缩放视野">
            <button aria-label="拉近视野" title="拉近视野 (+)" :disabled="exponent <= minScale" @click="scaleCamera.nudge(-0.48)">
              +
            </button>
            <button aria-label="拉远视野" title="拉远视野 (−)" :disabled="exponent >= maxScale" @click="scaleCamera.nudge(0.48)">
              −
            </button>
          </div>
        </div>
      </div>
    </div>
    <div class="scale-ruler">
      <div class="scale-reading mono">
        视野尺度
        <b
          >10<sup>{{ scaleReading.toFixed(1) }}</sup> km</b
        >
      </div>
      <div class="scale-track">
        <div v-if="destination != null" aria-hidden="true" class="scale-marker">
          <i :style="{ left: ((destination - minScale) / (maxScale - minScale)) * 100 + '%' }"></i>
        </div>
        <input
          type="range"
          :value="pullback > 0 && pullback < 1 ? scaleReading : scaleHandle"
          @input="scrubScale"
          :min="minScale"
          :max="maxScale"
          step=".01"
          aria-label="对数视野尺度"
          :aria-valuetext="activeScale.name + '，10 的 ' + scaleReading.toFixed(1) + ' 次方千米'"
        />
      </div>
      <div class="ticks mono" aria-hidden="true">
        <span v-for="value in [4, 8, 12, 16, 20, 24]" :key="value"
          >10<sup>{{ value }}</sup> km</span
        >
      </div>
      <div role="group" aria-label="尺度切换" v-glide="destination ?? activeScale.exponent" class="scale-chapters segment">
        <button
          v-for="s in scales"
          :key="s.name"
          :class="{ on: s.exponent === (destination ?? activeScale.exponent) }"
          :data-destination="s.exponent === destination ? '' : null"
          :aria-pressed="s === activeScale"
          @click="chooseScale(s)"
        >
          {{ s.name }}
        </button>
      </div>
    </div>
  </section>
</template>
