<script setup>
/**
 * 本地跨章节检索。
 * 索引来自天体、航天任务与尺度参照物，额外别名只参与匹配。
 * 按完整名称、名称片段和辅助信息的优先级展示结果。
 * @module components/common/QuickFind
 * @see [SiteHeader.vue](./SiteHeader.vue) 调用入口
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { normalize, bodyTerms, rankMatch } from '../../utils/search.js'
import { bodies, missions, scales } from '../../data/index.js'

const emit = defineEmits(['open'])
const dialog = ref(null)
const field = ref(null)
const input = ref('')
const index = ref(0)
// 结果只引用已有的天体、任务和尺度，无需外部搜索请求。
const entries = [
  ...bodies.map((b) => ({
    label: b.name,
    hint: b.en,
    type: b.type,
    id: b.id,
    color: b.color,
    terms: bodyTerms(b),
    route: 'body',
  })),
  ...missions.map((m) => ({
    label: m.name,
    hint: m.date,
    type: m.type,
    id: m.id,
    terms: [m.name, m.date, m.region, m.type, m.description, m.name === '嫦娥四号' ? '鹊桥中继卫星 月背通信' : ''],
    route: 'history',
  })),
  ...scales.map((s) => ({ label: s.name, hint: '宇宙尺度', type: '视野', id: s.body, terms: [s.name], route: 'scale' })),
]
const suggestions = ['土星', '月球', '嫦娥四号', '中国空间站', '仙女座星系', '可观测宇宙']
const results = computed(() => {
  const term = normalize(input.value)
  if (!term) return suggestions.map((name) => entries.find((item) => item.label === name)).filter(Boolean)
  return entries
    .map((item) => ({ item, rank: rankMatch(item.terms, term) }))
    .filter((result) => result.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map((result) => result.item)
})

/**
 * 打开原生模态搜索并将焦点放入输入框。
 * 每次重置关键词、选中序号与列表滚动位置。
 */
function open() {
  input.value = ''
  index.value = 0
  dialog.value.showModal()
  field.value.focus()
  dialog.value.querySelector('ul')?.scrollTo(0, 0)
}
/**
 * 先关闭搜索框，再将结果交给导航模块。
 * 空结果没有可跳转的目标，保持当前对话框。
 * @param item 搜索索引中的一项。
 */
function choose(item) {
  if (!item) return
  dialog.value.close()
  emit('open', item)
}
/**
 * 处理键盘选中结果的动作。
 * 中文输入法尚未确认时不提交，已确认的回车只消费一次。
 * @param event 触发本次操作的原生事件。
 */
function submit(event) {
  if (event.isComposing) return
  // 关闭后焦点回到原按钮，需阻止同一次 Enter 再次触发该按钮。
  event.preventDefault()
  choose(results.value[index.value])
}
/**
 * 在结果间循环移动高亮。
 * 等列表更新后仅滚动必要的距离，空列表不执行取模。
 * @param offset 相对当前项的移动步数。
 */
function step(offset) {
  if (!results.value.length) return
  index.value = (index.value + offset + results.value.length) % results.value.length
  nextTick(() => dialog.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }))
}
/**
 * 输入法合成过程中，回车用于确认汉字。编辑搜索框时也不抢占斜杠。
 * 监听站内搜索快捷键。
 * 编辑文字或组合输入时把按键交还给当前输入控件。
 * @param event 触发本次操作的原生事件。
 */
function shortcut(event) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.key !== '/' ||
    document.querySelector('dialog[open]') ||
    event.target.closest?.('input,textarea,select,[contenteditable]')
  )
    return
  event.preventDefault()
  open()
}
watch(input, () => {
  index.value = 0
  dialog.value.querySelector('ul')?.scrollTo(0, 0)
})
onMounted(() => window.addEventListener('keydown', shortcut))
onUnmounted(() => window.removeEventListener('keydown', shortcut))
</script>

<template>
  <button class="search-toggle" @click="open" aria-label="全站搜索" title="搜索天体、任务或年份（/）" aria-keyshortcuts="/">
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7.25" />
      <path d="m16 16 5 5" stroke-linecap="round" />
    </svg>
  </button>
  <dialog ref="dialog" aria-label="全站搜索" @click.self="dialog.close()">
    <div class="finder">
      <div class="find-head">
        <input
          ref="field"
          type="search"
          v-model="input"
          placeholder="搜索天体、任务或年份"
          aria-label="搜索天体、任务或年份"
          role="combobox"
          aria-controls="hits"
          aria-autocomplete="list"
          aria-expanded="true"
          :aria-activedescendant="results.length ? 'hit-' + index : undefined"
          @keydown.down="!$event.isComposing && ($event.preventDefault(), step(1))"
          @keydown.up="!$event.isComposing && ($event.preventDefault(), step(-1))"
          @keydown.enter="submit"
          @keydown.esc.prevent="dialog.close()"
        />
        <button @click="dialog.close()">关闭</button>
      </div>
      <div class="meta" role="status">{{ normalize(input) ? results.length + ' 条结果' : '推荐' }}</div>
      <ul role="listbox" id="hits" aria-label="搜索结果">
        <li
          v-for="(item, i) in results"
          :key="item.route + item.id"
          role="option"
          :id="'hit-' + i"
          :aria-selected="i === index"
          @click="choose(item)"
          @pointermove="index = i"
        >
          <i :style="{ background: item.color }"></i>
          {{ item.label }} <span class="type">{{ item.type }}</span
          ><span class="mono">{{ item.hint }}</span>
        </li>
      </ul>
      <p v-if="!results.length">无匹配结果</p>
    </div>
  </dialog>
</template>

<style scoped>
.search-toggle {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  padding: 0;
  border-radius: 50%;
}
.search-toggle:hover {
  color: var(--blue);
  background: var(--tint);
}
dialog {
  background: transparent;
  width: min(580px, 94vw);
  max-width: none;
  color: inherit;
  padding: 0;
  border: none;
  margin: clamp(15px, 15vh, 140px) auto auto;
  border-radius: 23px;
  box-shadow: 0 18px 70px #0c224b21;
}
dialog::backdrop {
  background: #101b3730;
  backdrop-filter: blur(5px);
}
.finder {
  padding: 17px;
  background: var(--paper);
}
.find-head {
  display: flex;
  align-items: center;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--line);
}
.find-head input {
  font-size: 1.12rem;
  flex: 1;
  min-width: 0;
  border: none;
  padding: 0 12px;
  outline: none;
}
.find-head button {
  font-size: 0.9rem;
  padding: 10px;
  color: var(--blue);
}
.meta,
.type,
.mono {
  font-size: 0.82rem;
  color: var(--muted);
}
.meta {
  margin: 15px 12px 8px;
}
ul {
  list-style: none;
  padding: 0;
  margin: 0;
  max-height: 52dvh;
  overflow: auto;
  overscroll-behavior: contain;
}
li {
  display: flex;
  align-items: center;
  gap: 13px;
  min-height: 51px;
  border-radius: 13px;
  padding: 8px 13px;
  cursor: pointer;
}
li[aria-selected='true'] {
  background: #e9effd;
  color: #254ba2;
}
i {
  width: 8px;
  height: 8px;
  border: 1px solid #33458042;
  border-radius: 50%;
  flex: none;
}
.mono {
  margin-left: auto;
  letter-spacing: 0.03em;
}
p {
  padding: 13px;
}
@media (max-width: 650px) {
  .search-toggle {
    position: absolute;
    top: 4px;
    right: 12px;
  }
  .type {
    display: none;
  }
  .mono {
    font-size: 0.76rem;
  }
  li {
    gap: 8px;
    padding: 8px;
  }
}
</style>
