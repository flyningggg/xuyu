/**
 * 双天体比较的交互状态。
 * 交换改变两侧整体顺序，下拉选择只改变单侧，切换指标重新评估图形比例。
 * 这三种操作需要共享一组已提交的天体编号和指标。
 * @module composables/useComparison
 * @see [experience.js](./experience.js) 调用入口 · useComparison
 */
import { timing } from '../transitions/tuning.js'
import { ref, computed, onMounted, onUnmounted, shallowRef } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ease, animateFlight, plainClick } from '../transitions/motion.js'
import { readout, metricData, metricUsable } from '../utils/measurements.js'
import { find } from '../data/index.js'
import { disks, factor, measurement } from '../data/observations.js'
import { comparisonLayout } from '../utils/comparisonLayout.js'

/**
 * 管理比较对象、指标、图形比例及过渡。
 * 请求中的配对和已显示的配对分开保存，数据在粒子消散时才交接。
 * @param {object} modules 由根组件组装的会话依赖。
 * @param modules.shell 导航、全局动效偏好和浏览记录。
 * @returns 两侧画布引用、显示值和比较动作。
 */
export function useComparison({ shell }) {
  const { bodyMotion, bodyFrame, reducedMotion } = shell
  const route = useRoute()
  const router = useRouter()

  // 来自详情时，记录天体身份和原来的封面进度所对应的页面位置。
  // 来自完整目录时，另存目录入口，两种返回动作不混用。
  // 记录进入对比前的具体档案，返回时用它确定路径和承接动画的天体。
  const compareEntry = shallowRef(null),
    compareHeading = ref(null)
  const compareScenes = [null, null]
  const catalogueEntry = shallowRef(null)
  const comparison = ref(null),
    compareSwap = shallowRef(null)
  // 组件键跟随天体移动，即使左右交换也保留原来的自转相位。
  // 临时布局只在指标和两侧编号仍然一致时可用。
  // 组件键跟随天体跨列移动，保留画布内部的自转进度。
  // 单侧替换完成后还需保留未替换一侧的尺寸，直到指标或对象再次变化。
  const compareKeys = ref([0, 1]),
    compareLayoutOverride = shallowRef(null)
  // 把尚未完成的用户选择与当前已经显示的值分开。
  // 队列里只需要保留最后一次要求的配对。
  // 把下拉框最新请求和已提交的数据分开，过渡期间可以先显示选择结果。
  const compareRequested = shallowRef(null),
    compareMorph = shallowRef(null)
  let compareRun
  // 跨页飞行动画只在打开和返回对比页时接管布局，左右互换有独立的时钟。
  const compareMotion = computed(() =>
    bodyFrame.value && ['compare-open', 'compare-back'].includes(bodyMotion.value?.direction) ? bodyMotion.value : null,
  )
  // 进入比较页的伴星可能位于左侧或右侧。
  // 从哪边进入由本次过渡的实际槽位决定。
  const compareStyle = computed(() => {
    if (!compareMotion.value) return undefined
    // 主天体从任意一侧返回时，另一侧的漂移都朝向该列的外侧。
    // 漂移量与可见度互补，完全显现时正好回到网格中心。
    const reveal = bodyFrame.value.partnerOpacity ?? 0
    return { '--compare-reveal': reveal, '--compare-drift': `${(compareMotion.value.slot === 0 ? 20 : -20) * (1 - reveal)}px` }
  })
  const left = ref('earth'),
    right = ref('mars'),
    metric = ref('radius')
  const compareHasGalaxy = computed(() => chosen.value.some((body) => disks[body.id]))
  const chosen = computed(() => [find(left.value), find(right.value)])
  const metricInfo = computed(() => metricData.find((m) => m[0] === metric.value))
  const values = computed(() => chosen.value.map((b) => measurement(b, metric.value)))
  // 计算以左侧为基准的倍数，两个值必须都存在且大于零。
  // 自然语言描述时再根据大小调整主语和倍数方向。
  // 固定以右栏除以左栏，交换后倍率自然互为倒数。
  // 任一数据不可用时停止提供比例，避免除以零生成无穷大。
  const ratio = computed(() => (values.value.every((v) => v > 0) ? values.value[1] / values.value[0] : null))
  // 将右除以左的仪表读数翻译为较大值相对较小值的直观关系。
  const comparisonSentence = computed(() => {
    const [a, b] = chosen.value
    if (a === b) return '两侧为同一天体。'
    const label = metric.value === 'radius' ? '半径' : metricInfo.value[2]
    if (ratio.value === 1) return a.name + '和' + b.name + '的' + label + '相同。'
    // 摘要始终从数值较大的一端开始，互换左右时比较结论保持一致。
    const [big, small] = ratio.value > 1 ? [b, a] : [a, b]
    const multiple = Math.max(ratio.value, 1 / ratio.value)
    return big.name + '的' + label + '约为' + small.name + '的 ' + factor(multiple) + ' 倍。'
  })
  const comparisonView = computed(() => {
    const override = compareLayoutOverride.value
    // 只有同一指标、同一排列的两颗天体才能复用过渡结束时的布局。
    // 刷新或从其他入口打开时重新按当前数据算尺寸。
    if (override?.metric === metric.value && override.frames.every((frame, i) => frame.id === chosen.value[i].id)) return override
    return comparisonLayout(chosen.value, metric.value)
  })
  const useRadiusGraphic = computed(() => comparisonView.value.proportional)
  // 旧读数在散开前淡出，新值等聚拢后才出现。
  // 中点切换数据时两侧文字均处于不可见阶段。
  const compareReadouts = computed(() =>
    chosen.value.map((body, i) => {
      const motion = compareMorph.value
      // 保留侧直接读取已提交的数据，不叠加另一列的淡出或竖向位移。
      if (motion?.slot !== i) return { body, opacity: 1, ...readout(body, metric.value) }
      const progress = motion.progress
      // 等旧读数退场后再切换整组名称、数值和单位。
      // 目标天体缺少当前指标时暂取半径，禁止把两套单位拼在一起。
      const showing = progress < 0.5 ? body : find(motion.to.id)
      const key = measurement(showing, metric.value) > 0 ? metric.value : 'radius'
      // 读数的消失与出现分别落在粒子散开前段和重聚末段。
      // 中间的空档覆盖指标切换，避免显示没有物理意义的中间数值。
      const opacity = progress < 0.5 ? 1 - ease(progress / 0.26) : ease((progress - 0.77) / 0.23)
      // 数字在已有的半秒转场内移出、移入，另一侧不偏移。
      const lift = (progress < 0.5 ? -1 : 1) * (1 - opacity)
      return { body: showing, opacity, lift, ...readout(showing, key) }
    }),
  )
  /**
   * 将排版结果中的相对尺寸转成面板百分比。
   * 环外缘占用的额外空间已在布局计算时预留。
   * @param slot 左侧为 0，右侧为 1。
   * @returns 可直接绑定到样式的宽度。
   */
  function compareSize(slot) {
    return comparisonView.value.frames[slot].size * 100 + '%'
  }
  /**
   * 浏览器历史负责恢复从目录进入对比之前的滚动位置。
   * 根据原入口回到筛选后的完整目录。
   * 普通点击才接管浏览器行为，修饰键点击保留原生链接语义。
   * @param event 触发本次操作的原生事件。
   */
  function returnCatalogue(event) {
    if (plainClick(event) && catalogueEntry.value && router.options.history.state.back === catalogueEntry.value.path) {
      event.preventDefault()
      router.back()
    }
  }
  /**
   * 用当前左右次序和指标更新同一条浏览记录。
   * 保留详情或目录入口，交换多次后仍能一次返回。
   */
  function updatePair() {
    stopCompareSwap()
    router.replace({
      name: 'compare',
      query: { left: left.value, right: right.value, metric: metric.value === 'radius' ? undefined : metric.value },
    })
  }
  /**
   * 撤销正在进行的单侧粒子替换。
   * 清理待处理的组合，并让等待动画结束的控制流可以退出。
   */
  function stopCompareChange() {
    const run = compareRun
    compareRun = null
    compareRequested.value = null
    compareMorph.value = null
    if (!run) return
    cancelAnimationFrame(run.frame)
    run.finish?.()
  }
  /**
   * 合并下拉框的新选择。
   * 另一侧优先采用尚未处理的请求值，快速连续选择不会丢掉其中一侧。
   * @param slot 左侧为 0，右侧为 1。
   * @param event 触发本次操作的原生事件。
   */
  function changeCompareBody(slot, event) {
    const id = event.target.value
    if (!find(id) || bodyMotion.value) return
    stopCompareSwap()
    const requested = [...(compareRequested.value ?? [left.value, right.value])]
    requested[slot] = id
    compareRequested.value = requested
    if (!compareRun) return runCompareChanges()
  }
  /**
   * 串行执行两侧的变化。
   * 每轮只移动首个不同的槽位，以未动一侧的真实尺寸为基准。
   * 目标缺少当前指标时切回半径，地址提交后再次核对请求。
   */
  async function runCompareChanges() {
    const run = {}
    compareRun = run
    try {
      // 异步等待期间可以收到新的选择。
      // 每次从当前结果开始比较，只处理第一个尚不同的槽位。
      while (compareRun === run) {
        const ids = [left.value, right.value]
        const slot = compareRequested.value.findIndex((id, i) => id !== ids[i])
        if (slot < 0) break
        const next = [...ids]
        next[slot] = compareRequested.value[slot]
        const previous = comparisonView.value
        // 只有新组合不支持当前指标时才回退到大小，另一侧保留原有画幅。
        const nextMetric = metricUsable(metric.value, next.map(find)) ? metric.value : 'radius'
        const layout = comparisonLayout(next.map(find), nextMetric, { slot: 1 - slot, frame: previous.frames[1 - slot] })
        if (!reducedMotion.matches) {
          const morph = { slot, from: previous.frames[slot], to: layout.frames[slot] }
          compareMorph.value = { ...morph, progress: 0 }
          await animateFlight(run, timing.replace, (eased, progress) => {
            compareMorph.value = { ...morph, progress }
          })
        }
        if (compareRun !== run) return
        const target = {
          name: 'compare',
          query: { left: next[0], right: next[1], metric: nextMetric === 'radius' ? undefined : nextMetric },
        }
        run.path = router.resolve(target).fullPath
        metric.value = nextMetric
        left.value = next[0]
        right.value = next[1]
        compareLayoutOverride.value = layout
        compareMorph.value = null
        const failure = await router.replace(target)
        // 路由没有接受新地址时，画布和读数也应回到同一份快照。
        // 仅当前操作仍有效时才回滚，避免覆盖后续输入。
        if (failure && compareRun === run && route.fullPath !== run.path) {
          metric.value = previous.metric
          left.value = ids[0]
          right.value = ids[1]
          compareLayoutOverride.value = previous
          break
        }
      }
    } finally {
      if (compareRun === run) stopCompareChange()
    }
  }
  /**
   * 在可用的读数之间切换。
   * 手工更换指标后重新计算两侧的显示比例。
   * @param key 比较指标的内部标识。
   */
  function setCompareMetric(key) {
    stopCompareSwap()
    compareLayoutOverride.value = null
    metric.value = key
    updatePair()
  }
  /**
   * 清除交换时附着在面板上的临时动画。
   * 释放对最终帧的保持，避免新一轮布局沿用旧位移。
   */
  function stopCompareSwap() {
    const motion = compareSwap.value
    if (!motion) return
    compareSwap.value = null
    for (const animation of motion.animations) animation.cancel()
  }
  /**
   * 按列整体走两条弧线。等动画都落定再交换键和比例，避免重建画布。
   * 让两组天体与数据沿相反的弧线交错通过。
   * 根据两栏实际间距求位移，动画结束后对换组件身份和数值。
   * 低动效模式沿用同一套数据提交逻辑。
   */
  async function swap() {
    if (compareSwap.value || compareRun || bodyMotion.value || left.value === right.value) return
    const panels = comparison.value?.querySelectorAll(':scope > .comparison-item')
    if (!reducedMotion.matches && panels?.length === 2 && typeof panels[0].animate === 'function') {
      // 横向位移取两列真实的起点间距，已经包含网格间隙。
      // 用该距离限制纵向弧高，适配窄屏和超宽屏的不同跨度。
      const distance = panels[1].getBoundingClientRect().left - panels[0].getBoundingClientRect().left
      const separation = Math.min(106, Math.max(31, distance * 0.16))
      const motion = {
        animations: [...panels].map((panel, index) => {
          const direction = index === 0 ? 1 : -1
          const keyframes = Array.from({ length: 13 }, (_, step) => {
            const progress = ease(step / 12)
            // 拱高在中点达到最大，起止处回到同一水平线。
            // 两侧使用相反符号，垂直分离时同时略微缩小。
            const crest = Math.sin(Math.PI * progress)
            return {
              transform: `translate(${direction * distance * progress}px,${-direction * separation * crest}px) scale(${1 - 0.13 * crest})`,
            }
          })
          return panel.animate(keyframes, { duration: timing.swap, fill: 'both' })
        }),
      }
      compareSwap.value = motion
      try {
        // 等待两栏同时完成再对换 DOM 身份。
        // 取消动画会拒绝 finished，此时不应交换已确认的数据。
        await Promise.all(motion.animations.map((animation) => animation.finished))
      } catch (error) {
        if (compareSwap.value === motion) stopCompareSwap()
        if (error.name === 'AbortError') return
        throw error
      }
      if (compareSwap.value !== motion) return
    }
    const current = comparisonView.value
    compareLayoutOverride.value = { ...current, frames: [current.frames[1], current.frames[0]] }
    compareKeys.value = [compareKeys.value[1], compareKeys.value[0]]
    const previousLeft = left.value
    left.value = right.value
    right.value = previousLeft
    updatePair()
  }
  /**
   * 在离开比较页时清理未结束的切换。
   * 用导航目标判断是否确实离开当前配对。
   * @param path 即将导航到的完整路径。
   */
  function leaveComparison(path) {
    stopCompareSwap()
    if (compareRun?.path !== path) stopCompareChange()
  }
  /**
   * 从分享链接或历史记录恢复比较条件。
   * 天体和指标均以本地目录为准，非法值使用可展示的默认配对。
   */
  function syncComparisonRoute() {
    compareEntry.value = route.name === 'compare' ? (router.options.history.state.compareEntry ?? null) : null
    if (route.name === 'compare') {
      catalogueEntry.value = router.options.history.state.catalogueEntry ?? null
      left.value = find(route.query.left)?.id ?? 'earth'
      right.value = find(route.query.right)?.id ?? 'mars'
      metric.value = metricData.some(([key]) => key === route.query.metric && metricUsable(key, chosen.value))
        ? route.query.metric
        : 'radius'
    } else compareLayoutOverride.value = null
  }
  // 两栏的交换路径基于起始宽度。窗口中途改变大小时直接完成动画，
  // 由原来的完成回调交换数据，避免卡片还在旧位置、名称已在新位置。
  function settleOnResize() {
    for (const animation of compareSwap.value?.animations ?? []) {
      if (animation.playState === 'running') animation.finish()
    }
  }
  onMounted(() => window.addEventListener('resize', settleOnResize))
  onUnmounted(() => {
    window.removeEventListener('resize', settleOnResize)
    stopCompareSwap()
    stopCompareChange()
  })
  return {
    /** 返回详情所需的来处和滚动坐标。 */
    compareEntry,
    /** 从详情以键盘进入时的焦点落点。 */
    compareHeading,
    /** 记录两侧真实画布的普通数组，顺序与面板一致。 */
    compareScenes,
    /** 从目录双选进入时的上一条浏览记录。 */
    catalogueEntry,
    /** 测量左右面板实际间距的共同容器。 */
    comparison,
    /** 当前两条位移动画，离开比较页时成对取消。 */
    compareSwap,
    /** 随天体移动的组件键，交换后保留原自转状态。 */
    compareKeys,
    /** 用户最后指定的配对，可能还在等待动画。 */
    compareRequested,
    /** 当前变化一侧的起始姿态、目标姿态和进度。 */
    compareMorph,
    /** 进入或离开比较页时的主天体和所在侧。 */
    compareMotion,
    /** 伴星的淡入量与起始偏移，以 CSS 变量传给面板。 */
    compareStyle,
    /** 已经完成替换的左侧编号。 */
    left,
    /** 已经完成替换的右侧编号。 */
    right,
    /** 两侧均有数据的比较量，缺失时回到半径。 */
    metric,
    /** 决定是否展示星盘半径的说明。 */
    compareHasGalaxy,
    /** 两个已经确认的天体对象，先左后右。 */
    chosen,
    /** 当前指标的短名称、长名称及单位。 */
    metricInfo,
    /** 用于计算比值的原始物理量，不含格式化文本。 */
    values,
    /** 右侧除以左侧，缺少读数时不显示倍数。 */
    ratio,
    /** 按大小重新组织主语，避免把小数倍误读为差值。 */
    comparisonSentence,
    /** 当前两颗天体的构图及是否按实际比例呈现。 */
    comparisonView,
    /** 为真时用球面半径直接表达差异。 */
    useRadiusGraphic,
    /** 单侧过渡中按消散与聚合阶段切换读数。 */
    compareReadouts,
    /** 把指定一侧的归一化尺寸转成百分比。 */
    compareSize,
    /** 仅在上一条记录确实是目录时使用后退。 */
    returnCatalogue,
    /** 接受一侧选择并保留另一侧尚未完成的请求。 */
    changeCompareBody,
    /** 取消旧布局后重新计算比例关系。 */
    setCompareMetric,
    /** 等待两栏移动完毕后同时提交数据与顺序。 */
    swap,
    /** 页面被替换前释放动画与等待任务。 */
    leaveComparison,
    /** 从历史记录恢复配对和返回入口。 */
    syncComparisonRoute,
  }
}
