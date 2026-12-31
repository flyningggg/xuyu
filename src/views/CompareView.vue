<script setup>
/**
 * 天体比较的页面结构。
 * 两侧画布、下拉框和读数使用相同的槽位编号。
 * 交换时组件身份跟随天体，单侧替换时另一侧保持挂载。
 * @module views/CompareView
 * @see [index.js](../router/index.js) 调用入口
 */
import { vGlide, vReadout } from '../transitions/feedback.js'
import { useExperience } from '../composables/experience.js'
import { RouterLink } from 'vue-router'
import { metricData, metricUsable } from '../utils/measurements.js'
import { bodies, find } from '../data/index.js'
import { factor } from '../data/observations.js'
import GravityLab from '../components/astronomy/GravityLab.vue'
import ParticleScene from '../components/astronomy/ParticleScene.vue'

const { compareState, bodyFlights } = useExperience()
const {
  compareEntry,
  compareHeading,
  compareScenes,
  catalogueEntry,
  comparison,
  compareSwap,
  compareKeys,
  compareRequested,
  compareMorph,
  compareMotion,
  compareStyle,
  left,
  right,
  metric,
  compareHasGalaxy,
  chosen,
  values,
  ratio,
  comparisonSentence,
  comparisonView,
  useRadiusGraphic,
  compareReadouts,
  compareSize,
  returnCatalogue,
  changeCompareBody,
  setCompareMetric,
  swap,
} = compareState
const { backToEntry } = bodyFlights
</script>

<template>
  <section class="page compare-page" :class="{ gravity: metric === 'gravity' }" :style="compareStyle">
    <div class="breadcrumbs">
      <RouterLink v-if="compareEntry" :to="compareEntry.path" @click.capture="backToEntry($event, compareEntry)"
        >返回{{ find(compareEntry.id)?.name }}档案</RouterLink
      >
      <RouterLink v-else-if="catalogueEntry" :to="catalogueEntry.path" @click.capture="returnCatalogue">返回天体列表</RouterLink>
      <RouterLink v-else to="/archive">天体档案</RouterLink>
    </div>
    <div class="page-head">
      <h1 ref="compareHeading" tabindex="-1">天体对比</h1>
      <div v-glide="metric" class="segment" role="group" aria-label="对比指标">
        <button
          v-for="m in metricData"
          :key="m[0]"
          :class="{ on: metric === m[0] }"
          :aria-pressed="metric === m[0]"
          :disabled="!!compareRequested || !metricUsable(m[0], chosen)"
          @click="setCompareMetric(m[0])"
        >
          {{ m[1] }}
        </button>
      </div>
    </div>
    <div class="pair-select">
      <select :value="compareRequested?.[0] ?? left" @change="changeCompareBody(0, $event)" aria-label="左侧天体">
        <option v-for="b in bodies" :key="b.id" :value="b.id">{{ b.name }}</option>
      </select>
      <button
        class="icon-button"
        aria-label="交换天体"
        :aria-disabled="!!compareSwap || !!compareRequested || left === right"
        @click="swap"
      >
        ⇄
      </button>
      <select :value="compareRequested?.[1] ?? right" @change="changeCompareBody(1, $event)" aria-label="右侧天体">
        <option v-for="b in bodies" :key="b.id" :value="b.id">{{ b.name }}</option>
      </select>
    </div>
    <div
      ref="comparison"
      class="comparison"
      :class="{ 'is-swapping': compareSwap, 'is-morphing': compareMorph }"
      :aria-busy="!!compareSwap || !!compareRequested"
    >
      <div
        v-for="(b, i) in chosen"
        :key="compareKeys[i]"
        class="comparison-item"
        :class="{ 'comparison-partner': compareMotion && compareMotion.slot !== i }"
      >
        <div class="comparison-art">
          <div
            :class="{ 'body-art-hidden': compareMotion?.slot === i || compareMorph?.slot === i }"
            :style="{ height: compareSize(i), width: compareSize(i) }"
          >
            <ParticleScene
              :ref="
                (scene) => {
                  compareScenes[i] = scene
                }
              "
              mode="comparison"
              :object="b.id"
              :zoom="comparisonView.frames[i].zoom"
            />
          </div>
          <ParticleScene v-if="compareMorph?.slot === i" class="comparison-morph" mode="comparison" :object-morph="compareMorph" />
        </div>
        <div class="comparison-bars" :class="{ 'comparison-bars-hidden': !ratio || useRadiusGraphic || compareMorph?.slot === i }">
          <div v-if="ratio" :style="{ width: (values[i] / Math.max(...values)) * 100 + '%', background: b.color }" />
        </div>
        <div
          class="comparison-data"
          :style="{ opacity: compareReadouts[i].opacity, '--reading-lift': compareReadouts[i].lift ?? 0 }"
        >
          <h2 class="comparison-name">{{ compareReadouts[i].body.name }}</h2>
          <div class="comparison-reading">
            <span>{{ compareReadouts[i].name }}</span>
            <strong v-readout="metric" class="mono"
              >{{ compareReadouts[i].value }} <small>{{ compareReadouts[i].unit }}</small></strong
            >
          </div>
        </div>
      </div>
      <div v-if="ratio" class="ratio">
        <strong v-readout="ratio" class="mono">{{ factor(ratio) }}×</strong><span>{{ chosen[1].name }} / {{ chosen[0].name }}</span>
      </div>
    </div>
    <div class="comparison-summary" :class="{ changing: compareMorph || compareSwap }" aria-live="polite" aria-atomic="true">
      <p v-if="ratio" class="insight">{{ comparisonSentence }}</p>
      <p v-if="compareHasGalaxy || metric !== 'mass'" class="comparison-note">
        {{
          compareHasGalaxy
            ? '星系按可见星盘估算。'
            : useRadiusGraphic
              ? '等比例半径，不含星环。'
              : metric === 'radius'
                ? '图像单独缩放。'
                : metric === 'period'
                  ? '行星绕太阳，卫星绕母行星。'
                  : '巨行星取大气参考面，卫星取平均值。'
        }}
      </p>
    </div>
    <GravityLab v-if="metric === 'gravity' && ratio" :key="left + '-' + right" :pair="chosen" />
  </section>
</template>
