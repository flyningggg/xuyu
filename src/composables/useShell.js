/**
 * 应用级的交互状态。
 * 章节高亮来自滚动观察，路由元数据只用于判定主线是否存在。
 * 两个浅引用分别承载跨章与跨天体的临时绘制参数。
 * @module composables/useShell
 * @see [experience.js](./experience.js) 调用入口 · useShell
 */
import { motionKey } from '../router/keys.js'
import { ref, computed, shallowRef, inject } from 'vue'
import { useRoute } from 'vue-router'
import { readLog, remember, recap } from '../utils/travelLog.js'

/**
 * 收集导航栏、临时画面和本次浏览足迹。
 * 跨页图层只替换整帧，使用 shallowRef 跳过内部粒子的深层追踪。
 * @returns 各视图共用的状态和记录接口。
 */
export function useShell() {
  const route = useRoute()
  const continuous = computed(() => route.meta.continuous === true)
  const header = ref(null),
    menu = ref(false)
  const { chapterJump, bodyMotion, replaceReading } = inject(motionKey)
  const transferFrame = shallowRef(null),
    bodyFrame = shallowRef(null)
  const activeChapter = ref('home')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const log = ref(readLog())
  /**
   * 把调用点的分散参数组成一条足迹。
   * 校验、去重与容量限制集中在 remember 中。
   * @param entry 足迹类型及该类型所需的编号和指标。
   */
  const logEvent = (...entry) => remember(log.value, entry)
  const travel = computed(() => recap(log.value))
  return {
    /** 顶部导航的实际高度由该节点测量。 */
    header,
    /** 探索下拉菜单的展开状态。 */
    menu,
    /** 同一主视图内的滚动章节共享布局。 */
    continuous,
    /** 只替换当前一条浏览记录，禁止触发二次定位。 */
    replaceReading,
    /** 章节跳转持有的取消句柄。 */
    chapterJump,
    /** 天体跨页移动的方向和目标信息。 */
    bodyMotion,
    /** 覆盖中间章节的临时粒子画面。 */
    transferFrame,
    /** 从原画布接管的天体当前姿态。 */
    bodyFrame,
    /** 按阅读基线确定的章节，更新标题与高亮。 */
    activeChapter,
    /** 复用同一系统动效偏好对象。 */
    reducedMotion,
    /** 仅记录经过验证的站内事件。 */
    logEvent,
    /** 回望页需要的粒子主体与朗读文本。 */
    travel,
  }
}
