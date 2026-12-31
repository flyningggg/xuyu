<script setup>
/**
 * 档案中的观测笔记与任务来源。
 * 显示字段取决于天体类别，星盘和行星不能使用同一套物理量。
 * 任务被选中后交给详情页导航，此处只发出任务记录。
 * @module components/astronomy/BodyNotes
 * @see [DetailView.vue](../../views/DetailView.vue) 调用入口
 */
import { computed } from 'vue'
import { missions, satelliteScenes, hosts, bodies } from '../../data/index.js'
import { disks, observations } from '../../data/observations.js'

const props = defineProps({ body: { type: Object, required: true } })
const emit = defineEmits(['mission'])
// 按实际探测目标关联任务。旅行者一号飞掠两颗行星，望远镜按观测主题归档。
const related = computed(() =>
  missions.filter(
    (m) =>
      (m.body === props.body.id && !m.name.includes('天问二号')) ||
      (props.body.id === 'saturn' && m.name === '旅行者一号') ||
      (props.body.id === 'andromeda' && m.name === '哈勃望远镜'),
  ),
)
const neighbor = computed(() =>
  bodies.find(
    (b) =>
      b.id ===
      (hosts[props.body.id] ??
        satelliteScenes[props.body.id]?.id ??
        (disks[props.body.id] ? (props.body.id === 'milky-way' ? 'andromeda' : 'milky-way') : null)),
  ),
)
</script>

<template>
  <section class="notes" aria-label="观测笔记">
    <div>
      <h2>观测笔记</h2>
      <p>{{ observations[body.id] }}</p>
      <RouterLink v-if="neighbor" class="neighbor" :to="{ name: 'body', params: { id: neighbor.id } }">
        <i :style="{ background: neighbor.color }"></i>
        {{ hosts[body.id] ? '绕行天体' : disks[body.id] ? '邻近星系' : '代表卫星' }} · {{ neighbor.name }}
      </RouterLink>
    </div>
    <div v-if="related.length">
      <h2>相关任务</h2>
      <RouterLink
        v-for="mission in related"
        :key="mission.id"
        class="event-link"
        :to="{ name: 'history', query: { mission: mission.id } }"
        @click.capture="emit('mission', $event, mission.id)"
      >
        <span class="mono">{{ mission.year }}</span
        >{{ mission.name }}
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.notes {
  margin-top: clamp(36px, 7vh, 90px);
  border-top: 1px solid var(--line);
  padding: 30px 0;
  display: grid;
  grid-template-columns: 1.16fr 1fr;
  gap: 25px;
}
h2 {
  font-size: 1.45rem;
  letter-spacing: 0;
  margin: 0 0 17px;
}
p {
  max-width: 32em;
  padding-right: 20px;
}
.neighbor {
  display: inline-flex;
  gap: 9px;
  align-items: center;
  margin-top: 18px;
  font-size: 0.92rem;
  color: #254584;
}
i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.event-link {
  display: flex;
  align-items: center;
  gap: 20px;
  border-bottom: 1px solid var(--line);
  padding: 14px 0;
}
.event-link span {
  font-size: 0.86rem;
  color: var(--muted);
}
.event-link span:last-child {
  margin-left: auto;
  white-space: nowrap;
}
a:hover,
a:hover span {
  color: var(--blue);
}
@media (max-width: 760px) {
  .notes {
    grid-template-columns: 1fr;
    gap: 29px;
  }
  p {
    padding: 0;
  }
}
</style>
