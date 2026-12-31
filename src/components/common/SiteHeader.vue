<script setup>
/**
 * 全站固定导航。
 * 主线高亮取自实际阅读位置，独立页面的返回入口则取决于路由和来处。
 * 保留原生链接目标，让复制地址与修饰键点击继续可用。
 * @module components/common/SiteHeader
 * @see [App.vue](../../App.vue) 调用入口
 */
import { useExperience } from '../../composables/experience.js'
import { ref } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import QuickFind from './QuickFind.vue'

const { shell, detail, historyState, bodyFlights, chapterFlights } = useExperience()
const { header, menu, continuous, activeChapter } = shell
const { detailEntry } = detail
const { night } = historyState
const { backToEntry } = bodyFlights
const { jumpChapter, findResult } = chapterFlights
const route = useRoute()
const sources = ref(null),
  exploreButton = ref(null)
</script>

<template>
  <header ref="header" class="header" :class="{ 'in-night': night, 'archive-header': route.name === 'body' }">
    <RouterLink to="/" class="brand" aria-label="须臾首页" @click.capture="jumpChapter($event, 'home')"
      ><span class="brand-icon"></span><span>须臾</span></RouterLink
    >
    <nav aria-label="主导航" class="nav">
      <div
        class="explore-menu"
        @keydown.esc="menu = false"
        @focusout="!$event.currentTarget.contains($event.relatedTarget) && (menu = false)"
      >
        <button
          ref="exploreButton"
          class="nav-link"
          :class="{ active: ['light', 'team'].includes(route.name) || (continuous && ['solar', 'scale'].includes(activeChapter)) }"
          @click="menu = !menu"
          :aria-expanded="menu"
        >
          探索 <span class="chevron"></span>
        </button>
        <div v-show="menu" class="menu glass" @click="menu = false">
          <RouterLink to="/explore/solar" @click.capture="jumpChapter($event, 'solar')">太阳系</RouterLink>
          <RouterLink to="/explore/scale" @click.capture="jumpChapter($event, 'scale')">宇宙尺度</RouterLink>
          <button type="button" aria-haspopup="dialog" @click="sources.showModal()">资料与许可</button>
          <RouterLink to="/team" @click.capture="jumpChapter($event, 'team')">小组介绍</RouterLink>
        </div>
      </div>
      <RouterLink
        class="nav-link"
        :class="{ active: ['body', 'compare'].includes(route.name) || (continuous && activeChapter === 'archive') }"
        :to="detailEntry?.path ?? '/archive'"
        @click.capture="route.name === 'body' && detailEntry ? backToEntry($event, detailEntry) : jumpChapter($event, 'archive')"
        >天体档案</RouterLink
      >
      <RouterLink
        class="nav-link"
        :class="{ active: continuous && activeChapter === 'history' }"
        to="/history"
        @click.capture="jumpChapter($event, 'history')"
        >航天历史</RouterLink
      >
      <RouterLink
        class="nav-link"
        :class="{ active: continuous && activeChapter === 'about' }"
        to="/about"
        @click.capture="jumpChapter($event, 'about')"
        >回望</RouterLink
      >
      <div class="nav-tools" :class="{ 'icon-only': !continuous || activeChapter !== 'home' }">
        <QuickFind @open="findResult" />
        <RouterLink
          v-if="continuous && activeChapter === 'home'"
          class="dark-button header-cta"
          to="/explore/solar"
          @click.capture="jumpChapter($event, 'solar')"
          >开始探索</RouterLink
        >
      </div>
    </nav>
  </header>
  <dialog
    ref="sources"
    class="sources"
    aria-labelledby="sources-title"
    @click.self="sources.close()"
    @close="exploreButton?.focus({ preventScroll: true })"
  >
    <div class="sources-body">
      <header>
        <h2 id="sources-title">资料与许可</h2>
        <button type="button" aria-label="关闭" autofocus @click="sources.close()">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M6 18L18 6" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
      </header>
      <details>
        <summary>天体参数来源</summary>
        <p>
          天体尺度、轨道和物理参数采用科普近似值。<a
            href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/"
            target="_blank"
            rel="noopener noreferrer"
            >行星参数参考</a
          >
          · <a href="https://ssd.jpl.nasa.gov/sats/phys_par/" target="_blank" rel="noopener noreferrer">卫星参数参考</a> ·
          <a href="https://ssd.jpl.nasa.gov/sats/elem/" target="_blank" rel="noopener noreferrer">卫星轨道</a> ·
          <a href="https://science.nasa.gov/earth/facts/" target="_blank" rel="noopener noreferrer">地球内部结构</a
          >。卫星重力按平均半径估算，巨行星的重力以大气参考面为准。
        </p>
      </details>
      <details>
        <summary>星系大小如何比较</summary>
        <p>
          星系没有清晰的外缘。以可见星盘直径约 10 万和 20 万光年作为量级参考，不计暗物质晕。<a
            href="https://science.nasa.gov/universe/galaxies/"
            target="_blank"
            rel="noopener noreferrer"
            >星系资料</a
          >
          ·
          <a
            href="https://science.nasa.gov/asset/hubble/andromeda-m31-phast-mosaic-video/"
            target="_blank"
            rel="noopener noreferrer"
            >仙女座星系</a
          >
        </p>
      </details>
      <details>
        <summary>航天任务资料</summary>
        <p>
          各任务档案中附有资料链接。首颗人造卫星的信号以合成音模拟无线电接收节奏，未使用历史录音。航天器模型根据参考构型绘制，动画的距离和时长为示意。
        </p>
      </details>
      <details>
        <summary>实验与尺度说明</summary>
        <p>
          真实比例按行星轨道半长轴和平均半径换算，轨道简化为共面的圆，角位置与演示时间不对应实时星历。光行时按真空光速和轨道半长轴估算。恒星、星系分布和通信路径为示意。
        </p>
        <p>
          <a href="https://science.nasa.gov/moon/facts/" target="_blank" rel="noopener noreferrer">月球同步自转</a> ·
          <a href="https://www.cnsa.gov.cn/n6758823/n6758838/c6801551/content.html" target="_blank" rel="noopener noreferrer"
            >鹊桥中继星</a
          >
          ·
          <a
            href="https://science.nasa.gov/exoplanets/other-stars-other-worlds/our-nearest-celestial-neighbor-an-exotic-3-star-system/"
            target="_blank"
            rel="noopener noreferrer"
            >比邻星</a
          >
          ·
          <a href="https://science.nasa.gov/universe/galaxies/large-scale-structures/" target="_blank" rel="noopener noreferrer"
            >宇宙网</a
          >
        </p>
      </details>
      <details>
        <summary>素材与许可</summary>
        <p>
          行星、太阳和月球的粒子颜色采样自
          <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener noreferrer">Solar System Scope</a>
          的行星地图（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a
          >），部分贴图经过配色调整。除月球外的卫星采用程序化纹理示意，卫星轨道距离和大小为便于观察而放大。
        </p>
      </details>
    </div>
  </dialog>
</template>
