/**
 * 粒子场景的绘制调度。
 * 页面布局与输入只更新状态，绘制统一在浏览器的动画回调内提交。
 * 长时间不可见后恢复时不追赶丢失的帧。
 * @module composables/useFrameLoop
 * @see [useParticleScene.js](./useParticleScene.js) 调用入口 · useFrameLoop
 */
import { bindContact } from '../rendering/particles/contact.js'
import { onMounted, onUnmounted, watch } from 'vue'
import { solar } from '../data/index.js'
import { hasPlanetMaterial, loadPlanetMaps } from '../rendering/planets/planetMaterial.js'
import { paintCutaway } from '../rendering/planets/earthCutaway.js'
import { scalePosition } from '../transitions/scaleMotion.js'

/**
 * 注册单个场景的帧循环、尺寸观察器和可见性监听。
 * 控制器只改变相机参数，最终绘制模式在这里统一选择。
 * 销毁时取消回调，避免异步纹理完成后访问已卸载画布。
 * @param scene 当前画布独享的场景状态。
 * @param {object} objects 独立天体绘制接口。
 * @param objects.paintObject 在指定上下文绘制单天体。
 * @param objects.renderObjectMorph 绘制比较页更换天体的中间状态。
 * @param objects.renderObject 按布局绘制独立天体。
 * @param {object} solar 轨道绘制接口。
 * @param solar.renderSolar 绘制轨道总览及两层近景。
 * @param {object} scale 尺度绘制接口。
 * @param scale.renderPullback 绘制从太阳系到宇宙尺度的连续视野。
 * @param {object} transitions 跨章节绘制接口。
 * @param transitions.renderClosing 根据时间轴末端节点生成回望画面。
 * @param transitions.renderTransfer 绘制直接跳转章节的临时画面。
 * @param {object} controls 当前相机的输入控制器。
 * @param controls.coast 在帧开始时应用惯性角位移。
 * @param controls.stopMotion 清空当前拖动和剩余角速度。
 * @param controls.escapeFocus 按层级退出近景的按键处理器。
 * @returns 主动刷新当前场景的接口。
 */
export function useFrameLoop(
  scene,
  { paintObject, renderObjectMorph, renderObject },
  { renderSolar },
  { renderPullback },
  { renderClosing, renderTransfer },
  { coast, stopMotion, escapeFocus },
) {
  let contact
  let observer,
    viewObserver,
    frame,
    lastPaint = 0,
    lastStillView,
    alive = false,
    near = false,
    requestNumber = 0,
    portraitReady = scene.props.cover == null
  /**
   * 合并输入、时钟更新和一次画面提交。
   * 区分轨道时间、尺度时间和真实帧间隔，倍速只改变公转场景。
   * 清除命中区并按实际绘制顺序重建，防止点到上一帧的天体。
   * @param time 与帧循环同源的毫秒时间戳。
   */
  function redraw(time) {
    if (!scene.inView) return
    const elapsed = scene.last == null ? 16 : Math.min(35, time - scene.last)
    scene.last = time
    coast(time)
    // 暂停只冻结仿真时钟，拖动相机仍要改变画面。
    // 真实时间和倍速时间不能混入同一个累加器。
    const moving = scene.props.interactive && !scene.props.paused && !scene.reduceMotion.matches
    if (scene.props.pullback === 1 && !scene.reduceMotion.matches) scene.scaleClock += elapsed
    if (moving && scene.props.pullback === 0)
      scene.clock +=
        elapsed *
        (scene.props.mode === 'solar' && scene.props.formation === 1
          ? Math.min(scene.props.speed, 1000)
          : scene.props.cover != null
            ? 0.21
            : 1)
    // 远景缺少需要持续推进的局部公转，可以按镜头签名跳过重复绘制。
    // 档案过渡也会改变背景透明度，因此进度同样参与签名。
    const stillView =
      !scene.props.openingArrival &&
      scene.props.pullback === 1 &&
      (scalePosition(scene.props.scaleExponent) >= 3 || scene.reduceMotion.matches)
        ? [
            scene.props.scaleExponent,
            scene.scaleAngle,
            scene.scalePitch,
            scene.props.archiveTravel,
            scene.props.archiveProgress,
          ].join(':')
        : null
    // 暂停和低动效模式下保留最后一帧，直到镜头、选中对象或贴图变化。
    const stable =
      scene.proportion === Number(scene.props.actualScale && !scene.props.focusId) &&
      !moving &&
      scene.props.interactive &&
      !scene.props.openingArrival &&
      !scene.props.orbitArrival &&
      !scene.props.orbitDeparture &&
      !scene.props.pullback &&
      scene.props.formation === 1 &&
      scene.focusProgress === Number(!!scene.props.focusId) &&
      scene.satelliteProgress === Number(!!scene.props.satelliteId) &&
      Math.abs(scene.focusZoom - scene.desiredFocusZoom) < 0.001 &&
      Math.abs(scene.satelliteZoom - scene.desiredSatelliteZoom) < 0.001
    // 相机停止且不再处于过渡期间才允许复用最后一帧。
    // 把会改变显示的输入全部列出，确保暂停时操作仍有响应。
    const signature = stable
      ? [
          scene.hoveredBody,
          scene.props.cover,
          scene.proportion,
          scene.props.layer,
          scene.props.selected,
          scene.props.focusId,
          scene.props.satelliteId,
          scene.props.lunarDetails,
          scene.angle,
          scene.pitch,
          scene.focusYaw,
          scene.focusPitch,
          scene.satelliteYaw,
          scene.satellitePitch,
          scene.scrollScale,
          scene.desiredFocusZoom,
          scene.desiredSatelliteZoom,
        ].join(':')
      : stillView
    // 回望末段需要继续驱动呼吸，即使没有新的滚动事件。
    // 返回过程改由外部过渡接管，不能同时运行两个时钟。
    const breathing =
      scene.props.mode === 'closing' &&
      scene.props.closingFrame?.progress >= 0.61 &&
      scene.props.closingFrame.returnProgress == null &&
      !scene.reduceMotion.matches
    const needsPaint =
      portraitReady && ((scene.accentMoving && !scene.props.pullback) || !lastPaint || !signature || signature !== lastStillView)
    if (
      needsPaint &&
      scene.context &&
      scene.width &&
      scene.height &&
      (!breathing || !lastPaint || time - lastPaint >= 32) &&
      (scene.props.pullback > 0 || !scene.props.interactive || !hasPlanetMaterial(scene.props.object) || time - lastPaint >= 26)
    ) {
      // 限频后相邻两次实际绘制之间可能经过多个浏览器回调。
      // 近景插值使用实际绘制间隔，限制恢复首帧的最大步长。
      const paintElapsed = lastPaint ? Math.min(50, time - lastPaint) : elapsed
      const timed = scene.props.interactive && !scene.reduceMotion.matches && !stable && !stillView && !scene.props.openingArrival
      const started = timed ? performance.now() : 0
      scene.density = scene.quality.advance()
      lastPaint = time
      lastStillView = signature
      scene.visibleSolarFrames.clear()
      scene.context.clearRect(0, 0, scene.width, scene.height)
      const departure = scene.props.orbitDeparture
      if (departure) {
        const box = scene.canvas.value.getBoundingClientRect()
        const x = ((departure.cx - box.left) * scene.width) / box.width,
          y = ((departure.cy - box.top) * scene.height) / box.height
        scene.context.save()
        scene.context.translate(x, y)
        scene.context.scale(departure.zoom, departure.zoom)
        scene.context.translate(-x, -y)
      }
      // 临时图层优先于常规模式，一个画布在同一帧只进入一种绘制路径。
      // 例如比较替换期间仍有有效天体编号，但不能再画一次普通球面。
      if (scene.props.objectMorph) renderObjectMorph()
      else if (scene.props.objectFlight)
        paintObject(scene.props.object, scene.props.objectFlight, false, scene.props.objectFlight.opacity ?? 1)
      else if (scene.props.transferFrame) renderTransfer()
      else if (scene.props.mode === 'closing' && scene.props.closingFrame) renderClosing()
      else if (scene.props.pullback > 0) renderPullback(paintElapsed)
      else if (scene.props.mode === 'solar') renderSolar(paintElapsed)
      else if (scene.props.object === 'layers')
        paintCutaway(scene.context, scene.width, scene.height, scene.angle + scene.clock * 0.00008, scene.pitch, scene.props.layer)
      else if (scene.props.mode === 'home')
        renderObject('abstract', scene.props.zoom, scene.angle + scene.clock * 0.000045, scene.pitch, true)
      else renderObject(scene.props.object, scene.props.zoom * scene.scrollScale, scene.angle + scene.clock * 0.00016, scene.pitch)
      if (departure) scene.context.restore()
      // 只度量本次实际绘图，不把限帧等待、网络请求和标签页休眠计入开销。
      if (timed) scene.quality.sample(performance.now() - started)
    }
    if (scene.props.interactive || breathing) {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(redraw)
    }
  }
  /**
   * 同步画布的逻辑尺寸与分辨率。
   * 重置变换矩阵后再绘制，防止重复叠加屏幕像素比。
   */
  function measure() {
    const el = scene.canvas.value
    if (!el) return
    // 限制高密屏的缓冲尺寸，命中区域和绘制坐标继续使用 CSS 像素。
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (scene.context && scene.width === el.clientWidth && scene.height === el.clientHeight && scene.pixelRatio === dpr) return
    scene.width = el.clientWidth
    scene.height = el.clientHeight
    scene.pixelRatio = dpr
    el.width = Math.max(1, Math.round(scene.width * dpr))
    el.height = Math.max(1, Math.round(scene.height * dpr))
    scene.context = el.getContext('2d')
    scene.context.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (scene.inView) {
      cancelAnimationFrame(frame)
      lastPaint = 0
      redraw(performance.now())
    }
  }
  /**
   * 按当前天体与场景预取表面纹理。
   * 资源就绪后使静态缓存失效，已经销毁的实例不再请求绘制。
   */
  function requestTextures() {
    if (!scene.inView || scene.props.transferFrame) return
    const ids =
      scene.props.mode === 'closing'
        ? ['earth', ...scene.props.souvenirs.filter(hasPlanetMaterial)]
        : scene.props.objectMorph
          ? [scene.props.objectMorph.from.id, scene.props.objectMorph.to.id]
          : scene.props.mode === 'solar'
            ? [...solar.map((b) => b.id), 'moon']
            : [scene.props.object === 'layers' ? 'earth' : scene.props.object]
    const request = ++requestNumber
    Promise.all(ids.map(loadPlanetMaps)).then(() => {
      // 快速更换目标时，迟到的上一批贴图不能解除新画面的等待状态。
      if (!alive || request !== requestNumber || !scene.inView) return
      scene.morphParticles = null
      portraitReady = true
      lastPaint = 0
      if (!scene.props.interactive) redraw(performance.now())
    })
  }
  /**
   * 只有接近视口时才解码纹理和运行交互画布。离开视口时释放帧回调。
   * 根据画布与视口是否相交调度下一帧。
   * 重复通知直接跳过，重新入场时重置计时基准。
   * @param visible 画布是否进入可见范围。
   */
  function setVisible(visible) {
    if (scene.inView === visible) return
    scene.inView = visible
    if (!visible) {
      requestNumber++
      contact?.reset()
      scene.quality.reset()
      stopMotion()
      cancelAnimationFrame(frame)
      return
    }
    scene.last = undefined
    lastPaint = 0
    requestTextures()
    redraw(performance.now())
  }
  watch(
    () => [
      scene.props.object,
      scene.props.mode,
      scene.props.focusId,
      scene.props.satelliteId,
      scene.props.pullback > 0,
      scene.props.formation === 1,
      scene.props.archiveTravel > 0,
    ],
    (next, previous) => {
      // 真正换对象时清除上一目标的按下状态，同一场景内的重绘不干预点击。
      if (next.some((value, i) => value !== previous[i])) contact?.reset()
    },
  )
  watch(() => [scene.props.object, scene.props.mode, scene.props.souvenirs.join()], requestTextures)
  watch(
    () => [scene.props.closingFrame, scene.props.transferFrame, scene.props.objectFlight, scene.props.objectMorph],
    () => {
      if (scene.props.closingFrame) lastPaint = 0
      redraw(performance.now())
    },
    { flush: 'post' },
  )
  watch(
    () => [scene.props.object, scene.props.zoom, scene.props.lightView],
    () => {
      if (!scene.props.interactive) redraw(performance.now())
    },
  )
  // 进入后台不等于滚出视口，两种条件同时满足才恢复绘制。
  // 保留交叉观察器的最近结论，避免前台恢复时一次激活全部离屏缩略图。
  function syncVisibility() {
    if (alive) setVisible(near && !document.hidden)
  }
  onMounted(() => {
    alive = true
    // 临时转场图层只复现源帧。常驻的资料卡、目录与比较图可按需重画，
    // 无需让二十张缩略图在静止时也分别运行永久循环。
    if (!scene.props.objectFlight && !scene.props.transferFrame && !scene.props.objectMorph) {
      contact = bindContact(
        scene.canvas.value,
        () => {
          lastStillView = null
          if (!scene.props.interactive) redraw(performance.now())
        },
        () =>
          scene.inView &&
          !scene.props.archiveTravel &&
          !scene.props.openingArrival &&
          (!scene.props.closingFrame ||
            (scene.props.closingFrame.progress > 0.9 && scene.props.closingFrame.returnProgress == null)),
        scene.props.contactTarget ?? scene.canvas.value,
      )
    }
    document.addEventListener('visibilitychange', syncVisibility)
    if (scene.props.syncLighting) window.addEventListener('keydown', escapeFocus)
    observer = new ResizeObserver(measure)
    observer.observe(scene.canvas.value)
    measure()
    // 跨页画面只存在很短的时间，不能等待异步相交回调再绘制第一帧。
    // 普通画布则提前一个小边距加载，避免目录下方所有小图同时运行。
    if (scene.props.objectFlight || scene.props.objectMorph) {
      near = true
      syncVisibility()
    } else if ('IntersectionObserver' in window) {
      viewObserver = new IntersectionObserver(
        (entries) => {
          near = entries[entries.length - 1].isIntersecting
          syncVisibility()
        },
        { rootMargin: '100px 0px' },
      )
      viewObserver.observe(scene.canvas.value)
    } else {
      near = true
      syncVisibility()
    }
  })
  onUnmounted(() => {
    alive = false
    contact?.dispose()
    document.removeEventListener('visibilitychange', syncVisibility)
    scene.inView = false
    observer?.disconnect()
    viewObserver?.disconnect()
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', escapeFocus)
  })
  return { redraw }
}
