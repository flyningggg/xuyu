<script setup>
/**
 * 应用外层。
 * 导航和跨页画面位于路由出口之外，因此旧视图卸载后仍可继续绘制。
 * 过渡期间将正文设为 inert，避免焦点误入暂时被遮挡的交互元素。
 * @module App
 * @see [main.js](./main.js) 调用入口
 */
import { provideExperience } from './composables/experience.js'
import { RouterView } from 'vue-router'
import NightSky from './components/common/NightSky.vue'
import ParticleScene from './components/astronomy/ParticleScene.vue'
import SiteHeader from './components/common/SiteHeader.vue'

const { shell, historyState } = provideExperience()
const { continuous, bodyMotion, transferFrame, bodyFrame } = shell
const { night } = historyState
</script>

<template>
  <NightSky v-if="continuous" :scene="night" />
  <SiteHeader />
  <main id="main" :inert="!!transferFrame || !!bodyFrame">
    <RouterView />
  </main>
  <div
    v-if="transferFrame"
    class="chapter-flight"
    :data-arrival="transferFrame.arrival?.kind"
    :style="{ '--chapter-veil': transferFrame.veil }"
    aria-hidden="true"
  >
    <ParticleScene :transfer-frame="transferFrame" />
  </div>
  <div
    v-if="bodyFrame"
    class="body-flight"
    :data-direction="bodyMotion.direction"
    :style="{ '--body-veil': bodyFrame.veil }"
    aria-hidden="true"
  >
    <ParticleScene :object="bodyMotion.entry.id" :object-flight="bodyFrame" />
  </div>
</template>
