<script setup>
/**
 * 由天体编号决定的单独档案视图。
 * 封面、信息区和附加实验共用一份记录，返回入口保留原来的章节语义。
 * 离开时由共享过渡层读取可见画面，组件只负责提供对应引用。
 * @module views/DetailView
 * @see [index.js](../router/index.js) 调用入口
 */
import { vGlide, vReadout } from '../transitions/feedback.js'
import { useExperience } from '../composables/experience.js'
import { useRoute, RouterLink } from 'vue-router'
import { metricData, number } from '../utils/measurements.js'
import { bodies, solar, find } from '../data/index.js'
import { layers } from '../rendering/planets/earthCutaway.js'
import BodyNotes from '../components/astronomy/BodyNotes.vue'
import MoonLab from '../components/astronomy/MoonLab.vue'
import ParticleScene from '../components/astronomy/ParticleScene.vue'
import SaturnView from '../components/astronomy/SaturnView.vue'

const { shell, detail, bodyFlights, chapterFlights } = useExperience()
const { bodyFrame, logEvent } = shell
const {
  detailEntry,
  compareButton,
  detailScene,
  detailHeading,
  portraitStage,
  detailSheet,
  cover,
  showFacts,
  cassini,
  moonLab,
  earthLayer,
  bodyMode,
  currentBody,
  sourceMission,
  disk,
  focusedHost,
  bodyModes,
} = detail

const { setCompare, backToEntry } = bodyFlights

const { jumpChapter, locateBody } = chapterFlights
const route = useRoute()

/**
 * 打开月球自转演示并记录本次观察。
 * 普通档案浏览与进入实验分别计入回望内容。
 */
function openMoonLab() {
  moonLab.value = true
  logEvent('view', 'moon')
}
</script>

<template>
  <section class="detail-page">
    <div v-if="currentBody" class="detail-sequence">
      <div ref="portraitStage" class="portrait-stage">
        <div class="detail-art" :class="{ 'body-art-hidden': bodyFrame, 'detail-study': bodyMode !== '外部形态' }">
          <ParticleScene
            ref="detailScene"
            :key="bodyMode + currentBody.id"
            :mode="bodyMode === '轨道特征' && solar.includes(currentBody) ? 'solar' : 'object'"
            :cover="bodyMode === '外部形态' ? cover : undefined"
            :selected="currentBody.id"
            :layer="earthLayer"
            :object="bodyMode === '内部结构' ? 'layers' : currentBody.id"
            interactive
            :paused="!!bodyFrame || cassini || moonLab"
          />
          <span v-if="bodyMode !== '外部形态'" class="figure-note">{{
            bodyMode === '内部结构' ? '内部结构示意' : '轨道示意 · 半长轴 ' + currentBody.au + ' AU'
          }}</span>
        </div>
      </div>
      <div class="portrait-intro">
        <div class="portrait-label mono">
          {{ String(bodies.indexOf(currentBody)).padStart(2, '0') }} <span>/</span> {{ currentBody.en }}
        </div>
        <h1 ref="detailHeading" tabindex="-1" :class="{ long: currentBody.name.length > 3 }">{{ currentBody.name }}</h1>
        <button v-if="currentBody.id === 'saturn'" class="portrait-action" @click="cassini = true">从这里看地球</button>
        <button v-else-if="currentBody.id === 'moon'" class="portrait-action" @click="openMoonLab">潮汐锁定实验</button>
        <button v-else class="portrait-action portrait-down" @click="showFacts">查看数据</button>
      </div>
      <div ref="detailSheet" class="detail-sheet" tabindex="-1">
        <div class="detail-copy">
          <div class="breadcrumbs">
            <RouterLink
              v-if="sourceMission"
              :to="{ name: 'history', query: { mission: sourceMission.id } }"
              @click.capture="jumpChapter($event, 'history', { mission: sourceMission.id })"
              >返回{{ sourceMission.name }}</RouterLink
            >
            <RouterLink
              v-else-if="route.query.from === 'solar'"
              :to="{
                name: 'solar',
                query: {
                  body: focusedHost || currentBody?.id,
                  focus: !focusedHost && route.query.focus === '1' ? '1' : undefined,
                  moon: focusedHost ? currentBody?.id : undefined,
                },
              }"
              >太阳系</RouterLink
            >
            <RouterLink v-else :to="detailEntry?.path ?? '/archive'" @click.capture="backToEntry($event, detailEntry)"
              >天体档案</RouterLink
            ><span v-if="currentBody">{{ currentBody.name }}</span>
          </div>
          <div v-if="bodyModes.length > 1" v-glide="bodyMode" class="segment glass detail-modes">
            <button
              v-for="m in bodyModes"
              :key="m"
              :class="{ on: bodyMode === m }"
              :aria-pressed="bodyMode === m"
              @click="bodyMode = m"
            >
              {{ m }}
            </button>
          </div>
          <template v-if="bodyMode === '内部结构'">
            <div class="strata" role="group" aria-label="选择地球内部层次">
              <button v-for="(layer, i) in layers" :key="layer.name" :aria-pressed="earthLayer === i" @click="earthLayer = i">
                <i :style="{ background: layer.color }"></i>{{ layer.name }}
              </button>
            </div>
            <p class="strata-note" aria-live="polite">{{ layers[earthLayer].note }}</p>
          </template>
          <div v-if="disk" class="fact-grid">
            <div>
              <span>星盘直径</span><strong>约 {{ disk.diameter / 10000 }} 万光年</strong>
            </div>
            <div>
              <span>{{ disk.label }}</span
              ><strong>约 {{ disk.offset / 10000 }} 万光年</strong>
            </div>
            <div>
              <span>类型</span><strong>{{ disk.type }}</strong>
            </div>
            <div><span>所属星系群</span><strong>本星系群</strong></div>
          </div>
          <div v-else-if="currentBody.radius" class="fact-grid">
            <div v-for="[key, , label, unit] in metricData.filter((m) => currentBody[m[0]])" :key="key">
              <span>{{ label }}</span
              ><strong v-readout="currentBody[key]" class="mono"
                >{{ number(currentBody[key], key) }} <small>{{ unit }}</small></strong
              >
            </div>
          </div>
          <div class="actions">
            <button ref="compareButton" class="light-button" @click="setCompare($event, currentBody.id)">比较其他天体</button>
            <RouterLink
              v-if="solar.includes(currentBody)"
              class="plain-link"
              :to="{ name: 'solar', query: { body: currentBody.id } }"
              @click.capture="locateBody($event, currentBody.id)"
              >在太阳系中定位</RouterLink
            >
            <RouterLink
              v-else-if="focusedHost"
              class="plain-link"
              :to="{ name: 'solar', query: { body: focusedHost, moon: currentBody.id } }"
              @click.capture="locateBody($event, currentBody.id)"
              >在{{ find(focusedHost).name }}附近观察</RouterLink
            >
            <RouterLink
              v-else-if="disk"
              class="plain-link"
              :to="{ name: 'scale', query: { focus: currentBody.id === 'andromeda' ? 'group' : 'milky-way' } }"
              @click.capture="jumpChapter($event, 'scale', { focus: currentBody.id === 'andromeda' ? 'group' : 'milky-way' })"
              >查看宇宙尺度</RouterLink
            >
          </div>
        </div>
      </div>
    </div>
    <p v-else class="empty-state">此天体档案暂未收录。 <RouterLink to="/archive" class="plain-link">浏览天体档案</RouterLink></p>
    <MoonLab v-if="moonLab && currentBody?.id === 'moon'" @close="moonLab = false" />
    <SaturnView v-if="cassini && currentBody?.id === 'saturn'" @close="cassini = false" @observed="logEvent('view', 'saturn')" />
    <div v-if="currentBody" class="page detail-notes">
      <BodyNotes :body="currentBody" @mission="(event, id) => jumpChapter(event, 'history', { mission: id })" />
    </div>
  </section>
</template>
