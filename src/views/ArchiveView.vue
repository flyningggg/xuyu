<script setup>
/**
 * 推荐天体与可检索的完整档案。
 * 两块区域共享选中数据，但各自登记独立的粒子画布。
 * 卡片中的真实链接与点击过渡指向同一天体。
 * @module views/ArchiveView
 * @see [JourneyView.vue](./JourneyView.vue) 调用入口
 */
import { vGlide } from '../transitions/feedback.js'
import { useArchiveCanvases } from '../composables/useArchiveCanvases.js'
import { useExperience } from '../composables/experience.js'
import { RouterLink } from 'vue-router'
import { find } from '../data/index.js'
import ParticleScene from '../components/astronomy/ParticleScene.vue'

const { shell, layout, bodyFlights, archive } = useExperience()
const { bodyMotion, bodyFrame } = shell
const { archivePassage, archiveArt } = layout
const { vNearby, showCanvas } = useArchiveCanvases(bodyMotion)
const { trackArchiveScene, openArchiveBody } = bodyFlights
const {
  catalogue,
  filter,
  query,
  selecting,
  picks,
  categories,
  featuredFrames,
  archiveBodies,
  pickObject,
  goCompare,
  toggleCompare,
  showCatalogue,
} = archive

/**
 * 恢复所有天体并清空搜索词。
 * 类别和文本共同决定结果，必须在同一次更新中清除。
 */
function clearFilters() {
  query.value = ''
  filter.value = '全部'
}
</script>

<template>
  <section id="chapter-archive" data-chapter="archive" class="page archive-page">
    <div ref="archivePassage" class="archive-passage">
      <div class="archive-stage">
        <div ref="archiveArt" class="archive-sky" aria-hidden="true"></div>
        <div class="archive-stage-head">
          <h2 class="chapter-title" tabindex="-1">天体档案</h2>
          <button class="light-button" @click="showCatalogue">全部天体</button>
        </div>
        <div class="archive-featured">
          <RouterLink
            v-for="item in featuredFrames"
            :key="item.body.id"
            class="archive-feature"
            :class="{ 'is-opening': item.unfold > 0.3 }"
            :style="{ '--rise': item.rise, '--unfold': item.unfold, '--from-x': item.x, '--from-y': item.y }"
            v-nearby
            :data-archive-card="'featured-' + item.body.id"
            @click.capture="openArchiveBody($event, item.body.id, 'featured-' + item.body.id)"
            :to="{ name: 'body', params: { id: item.body.id } }"
          >
            <div
              class="archive-feature-image"
              :class="{ 'body-art-hidden': bodyFrame && bodyMotion?.entry.key === 'featured-' + item.body.id }"
              aria-hidden="true"
            >
              <ParticleScene
                v-if="showCanvas('featured-' + item.body.id)"
                :ref="(scene) => trackArchiveScene('featured-' + item.body.id, scene)"
                :object="item.body.id"
                :zoom="item.zoom"
              />
            </div>
            <div class="archive-feature-copy">
              <span class="mono">{{ item.body.en }}</span>
              <h3>{{ item.body.name }}</h3>
            </div>
          </RouterLink>
        </div>
      </div>
    </div>
    <div ref="catalogue" class="archive-catalogue" tabindex="-1">
      <div class="page-head">
        <h3>全部天体</h3>
        <div class="filters">
          <input v-model="query" type="search" placeholder="搜索天体" aria-label="搜索天体" />
          <button class="light-button" @click="toggleCompare">{{ selecting ? '取消对比' : '比较天体' }}</button>
        </div>
      </div>
      <div v-glide="filter" class="segment archive-filters" role="group" aria-label="天体类型">
        <button v-for="t in categories" :key="t" :class="{ on: filter === t }" :aria-pressed="filter === t" @click="filter = t">
          {{ t }}
        </button>
      </div>
      <div v-if="archiveBodies.length" class="archive-grid" :class="{ selecting }">
        <component
          :is="selecting ? 'button' : RouterLink"
          v-for="b in archiveBodies"
          :key="b.id"
          class="exhibit"
          :class="{ picked: picks.includes(b.id) }"
          :to="selecting ? undefined : { name: 'body', params: { id: b.id } }"
          :type="selecting ? 'button' : undefined"
          v-nearby
          :data-archive-card="'catalogue-' + b.id"
          @click.capture="pickObject($event, b.id)"
          :aria-pressed="selecting ? picks.includes(b.id) : undefined"
        >
          <div class="exhibit-image" :class="{ 'body-art-hidden': bodyFrame && bodyMotion?.entry.key === 'catalogue-' + b.id }">
            <ParticleScene
              v-if="showCanvas('catalogue-' + b.id)"
              :ref="(scene) => trackArchiveScene('catalogue-' + b.id, scene)"
              :object="b.id"
            />
          </div>
          <strong>{{ b.name }}</strong
          ><small>{{ b.type }}</small>
        </component>
      </div>
      <p v-else class="empty-state">
        没有找到匹配的天体。
        <button class="light-button" @click="clearFilters">重置筛选</button>
      </p>
      <div v-if="selecting" class="compare-dock glass" role="group" aria-label="选择两个天体" aria-live="polite">
        <span class="mono">{{ picks.length }} / 2</span>
        <button
          v-for="id in picks"
          :key="id"
          class="pick-chip"
          :aria-label="'移除' + find(id).name"
          @click="picks = picks.filter((other) => other !== id)"
        >
          {{ find(id).name }} <span aria-hidden="true">×</span>
        </button>
        <button class="dark-button" :disabled="picks.length !== 2" @click="goCompare">开始对比</button>
      </div>
    </div>
  </section>
</template>
