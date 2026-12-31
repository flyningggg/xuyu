<script setup>
/**
 * 独立的小组介绍页。
 * 正文内容来自分工表，右侧星轨只用来对应当前高亮的职责。
 * 离开此页即销毁轨道实例，回到主线时不继续消耗绘图资源。
 * @module views/TeamView
 * @see [index.js](../router/index.js) 调用入口
 */
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { roles } from '../data/team.js'
import { createTeamOrbit } from '../rendering/particles/teamOrbit.js'

// 星轨只作视觉呼应。职责和署名始终是可阅读、可复制的正文。
const art = ref(null)
const highlight = ref(-1)
let orbit

onMounted(() => {
  orbit = createTeamOrbit(art.value, roles)
})
watch(highlight, (index) => orbit?.focus(index))
onUnmounted(() => orbit?.dispose())
</script>

<template>
  <section id="chapter-team" class="team-page" aria-labelledby="team-title">
    <div class="credits">
      <h1 id="team-title" tabindex="-1">小组介绍</h1>
      <dl @pointerleave="highlight = -1" @pointercancel="highlight = -1">
        <div
          v-for="(role, i) in roles"
          :key="role.title"
          class="credit"
          :style="{ '--star': role.color }"
          @pointerenter="highlight = i"
        >
          <dt>{{ role.title }}</dt>
          <dd>
            <strong v-if="role.members.length">{{ role.members.join('、') }}</strong>
            {{ role.work }}
          </dd>
        </div>
      </dl>
    </div>
    <canvas ref="art" class="team-art" aria-hidden="true"></canvas>
  </section>
</template>

<style scoped>
.team-page {
  display: grid;
  grid-template-columns: minmax(25.5rem, 0.88fr) minmax(0, 1.22fr);
  align-items: center;
  gap: 2vw;
  max-width: 1570px;
  min-height: calc(100svh - var(--header-height));
  margin-inline: auto;
  padding: 42px 3.5% 52px 7.35%;
}
.credits {
  min-width: 0;
}
.credits h1 {
  font-size: clamp(2rem, 3.25vw, 3.125rem);
  letter-spacing: 0.035em;
  font-weight: 400;
  line-height: 1.35;
}
.credits dl {
  margin: clamp(25px, 5vh, 48px) 0;
}
.credit {
  display: grid;
  grid-template-columns: 8.5rem minmax(0, 1fr);
  padding-block: 15px;
  line-height: 1.75;
}
.credit dt {
  display: flex;
  align-items: baseline;
  gap: 14px;
  letter-spacing: 0.03em;
  font-weight: 500;
}
.credit dt::before {
  content: '';
  flex: none;
  width: 7px;
  height: 7px;
  align-self: flex-start;
  margin-top: calc(0.875em - 3.5px);
  border-radius: 50%;
  background: var(--star);
}
.credit dd {
  color: #505764;
  text-wrap: pretty;
}
.credit strong {
  display: block;
  font-size: 1.12rem;
  font-weight: 500;
  color: var(--ink);
}
.team-art {
  display: block;
  width: 100%;
  height: clamp(340px, 68svh, 690px);
}
@media (prefers-reduced-motion: no-preference) {
  .credit dt::before {
    transition: box-shadow 0.28s ease;
  }
  .credit:hover dt::before {
    box-shadow: 0 0 0 6px color-mix(in srgb, var(--star) 12%, transparent);
  }
}
@media (max-width: 965px) {
  .team-page {
    padding-inline: var(--pad);
    gap: 0;
    grid-template-columns: minmax(22.5rem, 1fr) 1.1fr;
  }
  .credit {
    grid-template-columns: 7.5rem minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .team-page {
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
    padding-block: 22px 44px;
  }
  .credits {
    width: min(100%, 26rem);
    justify-self: center;
  }
  .team-art {
    grid-row: 1;
    height: clamp(190px, 35svh, 330px);
    margin-bottom: 10px;
  }
  .credits h1 {
    text-align: center;
    font-size: 1.85rem;
  }
  .credits dl {
    margin: 22px 0 27px;
  }
  .credit {
    padding-block: 10px;
    grid-template-columns: 7.1rem minmax(0, 1fr);
  }
  .credit dt {
    gap: 9px;
  }
}
@media (max-width: 400px) {
  .credit {
    grid-template-columns: 1fr;
    gap: 3px;
  }
  .credit dd {
    margin-left: 16px;
  }
}
</style>
