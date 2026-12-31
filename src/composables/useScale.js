/**
 * 尺度展示层与路由读数的换算。
 * 距离统一以千米的十进制对数表示，倍率变化对应指数加减。
 * 参照物的文字由当前读数决定，记录链接时优先采用稳定标识。
 * @module composables/useScale
 * @see [experience.js](./experience.js) 调用入口 · useScale
 */
import { ref, computed } from 'vue'
import { scaleQuery } from '../router/reading.js'
import { useRoute } from 'vue-router'
import { mix } from '../transitions/motion.js'
import { scales } from '../data/index.js'
import { useScaleCamera } from './useScaleCamera.js'
import { minScale, maxScale } from '../transitions/scaleMotion.js'

/**
 * 把尺度标尺、镜头和可分享地址绑定到同一指数。
 * 跨章节时用临时读数经过邻近恒星，完成后交给独立镜头。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @param modules.layout 章节占位区域与连续滚动进度。
 * @returns 当前参照物、读数及交互方法。
 */
export function useScale({ shell, layout }) {
  const { header, chapterJump, reducedMotion } = shell
  const { scaleArt, scaleChapter, pullback, archiveTravel } = layout
  const route = useRoute()

  const solarScale = scales[2],
    nearbyScale = scales[3],
    galaxyScale = scales[4]
  const scaleCamera = useScaleCamera(galaxyScale.exponent, reducedMotion, commitScale)
  const { value: exponent, handle: scaleHandle } = scaleCamera
  // 跨章镜头在总行程的 58% 到达邻近恒星。
  // 绘制器也以同一位置衔接两段星空，调整节点时需同步修改。
  const flightScale = computed(() => {
    const progress = pullback.value
    if (progress < 0.58) return mix(solarScale.exponent, nearbyScale.exponent, progress / 0.58)
    return mix(nearbyScale.exponent, exponent.value, (progress - 0.58) / 0.42)
  })
  const scaleReading = computed(() => (pullback.value > 0 && pullback.value < 1 ? flightScale.value : exponent.value))
  // 把说明文字绑定到指数距离最近的参照物，这一步不改变连续的镜头位置。
  const activeScale = computed(() =>
    scales.reduce((nearest, s) =>
      Math.abs(s.exponent - scaleReading.value) < Math.abs(nearest.exponent - scaleReading.value) ? s : nearest,
    ),
  )
  const lightTarget = ref('earth')
  const flightTarget = computed(() => activeScale.value.name)
  /**
   * 优先识别参照物，其次解析连续缩放值。
   * 照顾旧版 solar 链接，超界或缺失的值回到银河系。
   * @param query 当前地址中的查询参数。
   * @returns 以千米为基准的十进制指数。
   */
  function scaleFromQuery(query) {
    const focus = scales.find((s) => s.body === query.focus)
    if (focus) return focus.exponent
    if (query.focus === 'solar') return solarScale.exponent
    const zoom = Number(query.zoom)
    return zoom >= minScale && zoom <= maxScale ? zoom : galaxyScale.exponent
  }
  /**
   * 只记录停下来的视野，让中途可分享，也不在缩放时反复触发路由更新。
   * 镜头停止后保存参照物或三位小数的指数。
   * 自动章节过渡有自己的地址，期间不抢写路由。
   * @param x 以千米为基准的十进制指数。
   */
  function commitScale(x) {
    if (chapterJump.value || shell.bodyMotion.value || shell.activeChapter.value !== 'scale') return
    shell.replaceReading({ name: 'scale', query: scaleQuery(x) })
  }
  /**
   * 在相邻章节的过渡尚未结束时对齐尺度画布。
   * 取导航栏高度作为偏移，已完全就位时无需移动页面。
   */
  function revealScale() {
    if (!scaleArt.value || !scaleChapter.value) return
    if (pullback.value < 1 || archiveTravel.value > 0) {
      const top = scrollY + scaleChapter.value.getBoundingClientRect().top - header.value.offsetHeight
      window.scrollTo({ top, behavior: reducedMotion.matches ? 'instant' : 'smooth' })
    }
  }
  /**
   * 将所选参照物交给飞行动画。
   * 先把镜头所在章节带回可操作区域。
   * @param scale 标尺中的目标参照物。
   */
  function chooseScale(scale) {
    revealScale()
    scaleCamera.fly(scale.exponent)
  }
  /**
   * 从范围输入框取得数值类型的指数。
   * 拖动时直接移动手柄，显像交给镜头追随。
   * @param event 触发本次操作的原生事件。
   */
  function scrubScale(event) {
    revealScale()
    scaleCamera.scrub(event.target.valueAsNumber)
  }
  /**
   * 恢复历史地址里的观测尺度。
   * 容差略大于三位小数舍入误差，避免自己写回的地址触发抖动。
   */
  function syncScaleRoute() {
    if (route.name === 'scale') {
      const x = scaleFromQuery(route.query)
      if (Math.abs(x - exponent.value) > 0.00051) scaleCamera.reset(x)
    } else scaleCamera.stop()
  }
  return {
    /** 太阳系视野的锚点，同时启用光行时间换算。 */
    solarScale,
    /** 处理拖动、按键和滚轮的独立尺度镜头。 */
    scaleCamera,
    /** 当前画面对应的距离指数。 */
    exponent,
    /** 直接跟随输入的标尺手柄，可领先实际画面。 */
    scaleHandle,
    /** 跨章节移动时的连续距离读数。 */
    flightScale,
    /** 文字和绘制共同采用的最终指数。 */
    scaleReading,
    /** 离当前指数最近的参照物。 */
    activeScale,
    /** 光程读数对应的目标行星。 */
    lightTarget,
    /** 飞行途中显示的地点名称。 */
    flightTarget,
    /** 兼容命名锚点、任意缩放值和早期地址。 */
    scaleFromQuery,
    /** 在调用尺度控件后把视野带回观察区。 */
    revealScale,
    /** 沿连续曲线飞到指定参照物。 */
    chooseScale,
    /** 把标尺输入的数值交给追随镜头。 */
    scrubScale,
    /** 恢复历史视野并取消过期动画。 */
    syncScaleRoute,
  }
}
