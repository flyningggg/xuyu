<script setup>
/**
 * 太阳系的信息卡、行星选择器和时间控制。
 * 选中对象由主画布反馈，控制坞也可以直接改变相同状态。
 * 总览和卫星视角共用资料入口，近景层级由场景控制器维护。
 * @module views/SolarView
 * @see [JourneyView.vue](./JourneyView.vue) 调用入口
 */
import { vGlide, vReadout } from '../transitions/feedback.js'
import { useExperience } from '../composables/experience.js'
import { RouterLink } from 'vue-router'
import { solar } from '../data/bodies.js'
import { fmt } from '../utils/numbers.js'
import ParticleScene from '../components/astronomy/ParticleScene.vue'

const { layout, solarState, bodyFlights } = useExperience()
const { solarArt, solarChapter, openingScene } = layout
const {
  planetList,
  actualScale,
  selected,
  reset,
  paused,
  speed,
  speedChoices,
  solarLightView,
  solarFocus,
  solarSatellite,
  lunarDetails,
  solarBody,
  localSatellite,
  displaySolar,
  solarDetailTarget,
  setSolar,
  focusSolar,
} = solarState
const { orbitArrival, openSolarBody } = bodyFlights
</script>

<template>
  <section
    id="chapter-solar"
    ref="solarChapter"
    data-chapter="solar"
    class="page solar-page"
    :class="{ 'is-locating': orbitArrival }"
  >
    <div class="page-head">
      <h2 class="chapter-title" tabindex="-1">
        太阳系 <small v-if="solarFocus">{{ displaySolar.name }}</small>
        <span v-else v-glide="actualScale" class="scale-toggle" role="group" aria-label="太阳系比例">
          <button :aria-pressed="!actualScale" @click="actualScale = false">示意比例</button>
          <button :aria-pressed="actualScale" @click="actualScale = true">真实比例</button>
        </span>
      </h2>
      <div v-if="solarFocus" class="actions">
        <button v-if="solarSatellite" class="light-button" @click="focusSolar(solarFocus)">返回{{ solarBody.name }}</button>
        <button class="light-button solar-overview" @click="focusSolar(null)">返回总览</button>
      </div>
      <RouterLink v-else to="/explore/scale" class="light-button">宇宙尺度</RouterLink>
    </div>
    <div class="solar-view">
      <div ref="solarArt" class="solar-art">
        <div v-if="solarFocus" class="solar-zoom glass" role="group" aria-label="近景缩放">
          <button aria-label="放大近景" @click="openingScene?.zoomBy(1.15)">+</button>
          <button aria-label="缩小近景" @click="openingScene?.zoomBy(1 / 1.15)">−</button>
        </div>
      </div>
      <aside class="planet-card glass">
        <div class="planet-thumb" :key="displaySolar.id">
          <ParticleScene :object="displaySolar.id" :light-view="solarLightView" />
        </div>
        <h2>{{ displaySolar.name }}</h2>
        <div class="mono eyebrow">{{ displaySolar.en }}</div>
        <dl class="quick-facts">
          <div v-if="solarSatellite">
            <dt>绕行天体</dt>
            <dd v-readout="solarBody.name">{{ solarBody.name }}</dd>
          </div>
          <div v-if="displaySolar.au">
            <dt>轨道半长轴</dt>
            <dd v-readout="displaySolar.au">{{ displaySolar.au.toFixed(2) }} AU</dd>
          </div>
          <div v-if="displaySolar.period">
            <dt>公转周期</dt>
            <dd v-readout="displaySolar.period">{{ fmt(displaySolar.period) }} 天</dd>
          </div>
          <div>
            <dt>平均半径</dt>
            <dd v-readout="displaySolar.radius">{{ fmt(displaySolar.radius) }} km</dd>
          </div>
        </dl>
        <div class="solar-card-actions">
          <button v-if="!solarFocus" class="light-button" @click="focusSolar(selected)">近距离观察</button>
          <button v-else-if="localSatellite && !solarSatellite" class="light-button" @click="focusSolar(localSatellite.id)">
            观察{{ localSatellite.name }}
          </button>
          <button
            v-if="solarSatellite === 'moon'"
            class="light-button"
            :class="{ on: lunarDetails }"
            :aria-pressed="lunarDetails"
            @click="lunarDetails = !lunarDetails"
          >
            增强月面细节
          </button>
          <RouterLink class="plain-link" :to="solarDetailTarget" @click.capture="openSolarBody">查看完整档案</RouterLink>
        </div>
      </aside>
    </div>
    <div class="control-dock glass">
      <div ref="planetList" v-glide="selected" class="planet-select segment" role="group" aria-label="选择天体">
        <button
          v-for="b in solar"
          :key="b.id"
          :class="{ on: b.id === selected }"
          :aria-pressed="b.id === selected"
          @click="setSolar(b.id)"
        >
          {{ b.name }}
        </button>
      </div>
      <div class="solar-controls">
        <button class="icon-button" :aria-label="paused ? '播放公转' : '暂停公转'" @click="paused = !paused">
          {{ paused ? '▷' : 'Ⅱ' }}
        </button>
        <label for="speed">时间流速</label>
        <input
          id="speed"
          aria-label="时间流速"
          type="range"
          min="0"
          max="3"
          step="1"
          :value="speedChoices.indexOf(speed)"
          @input="speed = speedChoices[$event.target.value]"
          :aria-valuetext="speed + ' 倍'"
        />
        <select class="mono" aria-label="时间倍速" v-model.number="speed">
          <option v-for="s in speedChoices" :key="s" :value="s">{{ s }}×</option>
        </select>
        <button class="plain-link" @click="reset++">重置视角</button>
      </div>
    </div>
  </section>
</template>
