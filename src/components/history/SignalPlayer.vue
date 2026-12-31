<script setup>
/**
 * 首颗卫星的无线电信号播放。
 * 只在用户主动操作后读取播放状态，页面滚动不会自动发声。
 * 音频由构建器解析本地路径，站点子目录变化不影响引用。
 * @module components/history/SignalPlayer
 * @see [HistoryView.vue](../../views/HistoryView.vue) 调用入口
 */
import { onMounted, onUnmounted, ref } from 'vue'
import signalUrl from '../../assets/audio/sputnik.wav?url'

const player = ref(null)
const panel = ref(null)
const playing = ref(false)
const elapsed = ref(0)
const failed = ref(false)
let observer

/**
 * 只在听众点击后播放，离开任务卡、切换标签或卸载组件时停止。
 * 根据原生音频的实际状态切换播放。
 * 异步启动失败或播放被打断时允许再次操作。
 */
async function toggle() {
  const audio = player.value
  if (!audio.paused) return audio.pause()
  failed.value = false
  try {
    if (audio.ended) audio.currentTime = 0
    await audio.play()
  } catch (error) {
    if (error.name !== 'AbortError') failed.value = true
  }
}
/**
 * 标签页不可见时暂停卫星信号。
 * 避免在后台持续发声。
 */
function pauseIfHidden() {
  if (document.hidden) player.value?.pause()
}
onMounted(() => {
  document.addEventListener('visibilitychange', pauseIfHidden)
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) player.value?.pause()
    })
    observer.observe(panel.value)
  }
})
onUnmounted(() => {
  observer?.disconnect()
  document.removeEventListener('visibilitychange', pauseIfHidden)
})
</script>

<template>
  <div ref="panel" class="signal">
    <audio
      ref="player"
      :src="signalUrl"
      preload="none"
      @playing="playing = true"
      @timeupdate="elapsed = $event.target.currentTime"
      @pause="playing = false"
      @ended="elapsed = 0"
    />
    <button type="button" @click="toggle" :aria-label="playing ? '暂停信号' : '试听卫星信号'">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
        <path v-if="!playing" d="M4 2L14 8L4 14Z" />
        <path v-else d="M3 2h3v12H3zm7 0h3v12h-3z" />
      </svg>
      {{ playing ? '暂停信号' : '试听信号' }}
      <span class="pulse" aria-hidden="true">
        <i
          v-for="n in 60"
          :key="n"
          :class="{ lit: n <= elapsed * 10 }"
          :style="{ height: [3, 11, 17, 13, 3, 3][(n - 1) % 6] + 'px' }"
        ></i>
      </span>
      <span class="mono">0:0{{ 6 - Math.floor(elapsed) }}</span>
    </button>
    <small role="status">{{ failed ? '暂时无法播放，请重试' : '无线电脉冲 · 合成示意' }}</small>
  </div>
</template>

<style scoped>
.signal {
  margin-top: 16px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
}
.signal button {
  background: #eef1fb;
  border-radius: 24px;
  color: #29468f;
  padding: 0 14px;
  display: flex;
  align-items: center;
  gap: 9px;
  height: 40px;
  font-size: 0.88rem;
}
.signal button:hover {
  background: #e3e9fc;
}
.pulse {
  width: clamp(58px, 8vw, 104px);
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.pulse i {
  width: 1px;
  background: #a2b1d8;
}
.pulse i.lit {
  background: var(--blue);
}
.signal small {
  font-size: 0.79rem;
  color: var(--muted);
}
.signal .mono {
  font-size: 0.78rem;
}
</style>
