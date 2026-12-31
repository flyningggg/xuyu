<script setup>
/**
 * 主线各章节的共同容器。
 * 首页、轨道、尺度和档案入口共享一次挂载的主画布。
 * 时间轴与回望以节点位置接续，各自管理可见范围内的绘制。
 * @module views/JourneyView
 * @see [index.js](../router/index.js) 调用入口
 */
import { useExperience } from '../composables/experience.js'
import { clamp } from '../transitions/motion.js'
import { minScale, maxScale } from '../transitions/scaleMotion.js'
import ParticleScene from '../components/astronomy/ParticleScene.vue'
import ClosingView from './ClosingView.vue'
import HistoryView from './HistoryView.vue'
import HomeView from './HomeView.vue'
import SolarView from './SolarView.vue'
import ScaleView from './ScaleView.vue'
import ArchiveView from './ArchiveView.vue'

const { shell, layout, solarState, scaleState, historyState, bodyFlights, chapterFlights } = useExperience()
const { transferFrame, logEvent, travel } = shell

const {
  journey,
  opening,
  openingScene,
  homeReturn,
  openingProgress,
  pullback,
  archiveTravel,
  archiveProgress,
  openingStyle,
  homeZoom,
} = layout
const {
  actualScale,
  selected,
  reset,
  paused,
  speed,
  solarLightView,
  solarFocus,
  solarSatellite,
  lunarDetails,
  setSolar,
  focusSolar,
} = solarState
const { scaleCamera, flightScale, scaleReading, flightTarget } = scaleState
const { region, category, historyView, closingFade, readClosingRail, voyage, night } = historyState
const { orbitArrival, orbitDeparture } = bodyFlights
const { returnHome } = chapterFlights
</script>

<template>
  <div ref="journey" class="continuous-journey" :class="{ 'in-night': night }" :data-night="night || undefined">
    <div
      ref="opening"
      class="opening-sequence"
      :style="{
        '--formation': openingProgress,
        '--pullback': pullback,
        '--distance-tone':
          (0.22 + 0.78 * clamp((scaleReading - minScale) / (maxScale - minScale))) * pullback * (1 - archiveTravel),
      }"
    >
      <HomeView />
      <SolarView />
      <ScaleView />
      <ArchiveView />
      <div
        v-show="openingStyle"
        class="opening-canvas"
        :class="{
          'in-flight': (openingProgress > 0 && openingProgress < 1) || (pullback > 0 && pullback < 1) || archiveTravel > 0,
          'return-cover': homeReturn || transferFrame?.coverHome,
        }"
        :style="openingStyle"
        :data-progress="openingProgress.toFixed(3)"
        :data-pullback="pullback.toFixed(3)"
        :data-exhibit="archiveProgress.toFixed(3)"
      >
        <ParticleScene
          ref="openingScene"
          mode="solar"
          interactive
          sync-lighting
          :actual-scale="actualScale"
          :formation="openingProgress"
          :zoom="homeZoom"
          :pullback="pullback"
          :scale-exponent="scaleReading"
          :archive-travel="archiveTravel"
          :archive-progress="archiveProgress"
          :selected="orbitArrival ? null : selected"
          :focus-id="solarFocus"
          :satellite-id="solarSatellite"
          :lunar-details="lunarDetails"
          :speed="speed"
          :opening-arrival="transferFrame?.opening"
          :orbit-arrival="orbitArrival"
          :orbit-departure="orbitDeparture"
          :paused="paused || !!homeReturn || !!transferFrame?.coverHome || !!orbitArrival || !!orbitDeparture"
          :reset="reset"
          @select="setSolar"
          @focus="focusSolar"
          @lighting="solarLightView = $event"
          @scale-wheel="scaleCamera.wheel"
          @scale-nudge="scaleCamera.nudge"
        />
        <div v-if="pullback > 0.08 && pullback < 0.95" class="flight-reading mono" aria-hidden="true">
          <span>{{ flightTarget }}</span
          ><b
            >10<sup>{{ flightScale.toFixed(1) }}</sup> km</b
          >
        </div>
      </div>
    </div>

    <HistoryView
      @voyage="voyage = $event"
      @observed="(id) => logEvent('task', id)"
      v-model:region="region"
      v-model:category="category"
      id="chapter-history"
      ref="historyView"
      data-chapter="history"
      :closing-fade="closingFade"
    />

    <ClosingView
      :travel="travel"
      :read-rail="readClosingRail"
      :return-frame="homeReturn"
      :covered="transferFrame?.arrival?.kind === 'about'"
      @rail-fade="closingFade = $event"
      @return-home="returnHome"
    />
  </div>
</template>
