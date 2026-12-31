/**
 * 粒子场景的输入适配。
 * 依次判断事件归属、命中对象和当前焦点，再更新对应相机。
 * 不改变画布尺寸或触发独立绘制，帧循环负责消费输入结果。
 * @module composables/useSceneControls
 * @see [useParticleScene.js](./useParticleScene.js) 调用入口 · useSceneControls
 * @see [controls.test.js](../../tests/controls.test.js) 回归用例 · useSceneControls
 */
import { zoomBounds } from '../transitions/tuning.js'
import { watch } from 'vue'
import { dragMomentum } from '../utils/dragMomentum.js'
import { clamp } from '../rendering/scene/math.js'

/**
 * 集中处理指针、键盘以及聚焦层级的变化。
 * 命中检测读取渲染器留在画布本地的坐标，输入端无需推演公转。
 * @param scene 当前画布独享的场景状态。
 * @returns 可直接绑定到画布与帧循环的处理函数。
 */
export function useSceneControls(scene) {
  let lastPick,
    dragging = false,
    moved = false,
    start = {}
  // 与其他画布分开采样，左右比较栏之间不共享惯性。
  const motion = dragMomentum()
  /**
   * 根据当前过渡和焦点决定操作哪台相机。
   * 卫星优先于母行星，拉远完成后切到尺度相机。
   * @returns 当前手势操作的相机类别。
   */
  function cameraMode() {
    if (scene.props.pullback === 1) return 'scale'
    if (scene.props.formation === 1 && scene.props.satelliteId) return 'satellite'
    if (scene.props.formation === 1 && scene.props.focusId) return 'planet'
    return 'scene'
  }
  /**
   * 读取当前相机的两个转角。
   * 与 setView 使用相同的模式判定，拖动起点不会沿用上一层角度。
   * @returns 水平转角和俯仰角组成的弧度对。
   */
  function readView() {
    switch (cameraMode()) {
      case 'scale':
        return [scene.scaleAngle, scene.scalePitch]
      case 'satellite':
        return [scene.satelliteYaw, scene.satellitePitch]
      case 'planet':
        return [scene.focusYaw, scene.focusPitch]
      default:
        return [scene.angle, scene.pitch]
    }
  }
  /**
   * 将拖动或惯性产生的转角写回对应相机。
   * 总览俯仰范围较窄，近景允许观察更靠近两极的表面。
   * @param x 水平旋转角，单位弧度。
   * @param y 垂直俯仰角，单位弧度。
   */
  function setView(x, y) {
    switch (cameraMode()) {
      case 'scale':
        scene.scaleAngle = x
        scene.scalePitch = clamp(y, -0.6, 0.6)
        break
      case 'satellite':
        scene.satelliteYaw = x
        scene.satellitePitch = clamp(y, -1.12, 1.12)
        break
      case 'planet':
        scene.focusYaw = x
        scene.focusPitch = clamp(y, -1.12, 1.12)
        break
      default:
        scene.angle = x
        scene.pitch = clamp(y, -0.6, 0.6)
    }
  }
  /**
   * 终止当前拖动并清空角速度。
   * 切换天体时防止旧速度传给下一颗星球。
   */
  function stopMotion() {
    dragging = false
    motion.stop()
  }
  /**
   * 在拖动松开后按真实时间累加惯性角位移。
   * 暂停交互或开启低动效时立即停止滑行。
   * @param time 与帧循环同源的毫秒时间戳。
   */
  function coast(time) {
    if (scene.reduceMotion.matches || !scene.props.interactive) {
      motion.stop()
      return
    }
    const delta = motion.step(time)
    if (!delta) return
    const [x, y] = readView()
    setView(x + delta.x, y + delta.y)
  }
  /**
   * 捕获主指针并记录开始位置和相机角度。
   * 近景和远景采用不同转速系数，移出画布仍能收到释放事件。
   * @param event 触发本次操作的原生事件。
   */
  function pointerDown(event) {
    if (!scene.props.interactive || event.button !== 0 || !event.isPrimary) return
    motion.stop()
    scene.canvas.value.setPointerCapture(event.pointerId)
    const [yaw, tilt] = readView()
    clearHover()
    dragging = true
    moved = false
    const local = cameraMode() === 'planet' || cameraMode() === 'satellite'
    start = { x: event.clientX, y: event.clientY, yaw, tilt, sx: local ? 0.009 : 0.007, sy: local ? 0.007 : 0.005 }
    motion.sample(yaw, tilt, event.timeStamp)
  }
  /**
   * 先记录光标与画布的相对位置，再判断是否旋转。
   * 移动总量超过五像素才认作拖动，轻触不会被误判。
   * @param event 触发本次操作的原生事件。
   */
  function pointerMove(event) {
    if (!scene.props.interactive || !event.isPrimary) return
    const rect = scene.canvas.value.getBoundingClientRect()
    scene.mouseX = event.clientX - rect.left
    scene.mouseY = event.clientY - rect.top
    scene.hovering = true
    if (!dragging) {
      // 悬停只改变视觉提示，选中项和资料卡留给单击更新。
      // 重用双击的命中规则，让土星环与卫星也有相同的指针反馈。
      if (
        event.pointerType !== 'touch' &&
        scene.props.syncLighting &&
        scene.props.formation === 1 &&
        !scene.props.pullback &&
        !scene.props.satelliteId
      ) {
        scene.hoveredBody = bodyAt(event, rect)?.id
        if (scene.canvas.value.style) scene.canvas.value.style.cursor = scene.hoveredBody ? 'pointer' : ''
      } else clearHover()
      return
    }
    const dx = event.clientX - start.x,
      dy = event.clientY - start.y
    if (Math.abs(dx) + Math.abs(dy) > 5) moved = true
    if (!moved) return
    setView(start.yaw + dx * start.sx, start.tilt + dy * start.sy)
    motion.sample(...readView(), event.timeStamp)
  }
  /**
   * 在最近一次绘制的命中区中挑选目标。
   * 标签可以直接命中，投影重叠时按中心距离选取，土星额外计入环宽。
   * @param event 触发本次操作的原生事件。
   * @returns 最近的可选天体或空值。
   */
  function bodyAt(event, rect = scene.canvas.value.getBoundingClientRect()) {
    const x = event.clientX - rect.left,
      y = event.clientY - rect.top
    let hit,
      distance = Infinity
    for (const body of scene.hitTargets) {
      if (!!body.isSatellite !== !!scene.props.focusId) continue
      if (body.label && Math.abs(x - body.x) < 25 && Math.abs(y - body.y) < 17) return body
      const d = Math.hypot(body.x - x, body.y - y)
      const area = body.id === 'saturn' ? body.size * 1.9 : body.size
      if (d < area + 11 && d < distance) {
        hit = body
        distance = d
      }
    }
    return hit
  }
  /**
   * 区分单击和拖动结束。
   * 单击记录命中的编号供双击使用，拖动只提交惯性速度。
   * @param event 触发本次操作的原生事件。
   */
  function pointerUp(event) {
    if (!event.isPrimary) return
    if (dragging && !moved && scene.props.mode === 'solar' && scene.props.pullback === 0 && !scene.props.satelliteId) {
      const hit = bodyAt(event)
      if (hit) {
        lastPick = { id: hit.id, host: scene.props.focusId, x: event.clientX, y: event.clientY, time: performance.now() }
        if (!hit.isSatellite) scene.emit('select', hit.id)
      }
    }
    if (dragging && moved && !scene.reduceMotion.matches) motion.release(event.timeStamp)
    else motion.stop()
    dragging = false
  }
  /**
   * 从总览进入行星或从行星进入卫星。
   * 允许短时复用相邻的点击位置，弥补两次点击之间的轨道位移。
   * @param event 触发本次操作的原生事件。
   */
  function doubleClick(event) {
    if (scene.props.mode !== 'solar' || !scene.props.syncLighting || scene.props.satelliteId || scene.props.pullback > 0) return
    const hit = bodyAt(event)
    // 两次点击之间轨道还在运动，允许使用刚才命中的天体。
    // 必须仍在相同的母星层级，且时间和指针距离均在容差内。
    const recent =
      lastPick &&
      lastPick.host === scene.props.focusId &&
      performance.now() - lastPick.time < 500 &&
      Math.hypot(lastPick.x - event.clientX, lastPick.y - event.clientY) < 15
    const id = hit?.id || (recent ? lastPick.id : null)
    if (id) {
      event.preventDefault()
      scene.emit('focus', id)
    }
  }
  /**
   * 把滚轮事件交给当前层级。
   * 到达尺度阶段后由尺度控制器处理，主线总览保留普通滚动。
   * @param event 触发本次操作的原生事件。
   */
  function wheel(event) {
    if (scene.props.pullback === 1) {
      if (!scene.props.archiveTravel) scene.emit('scale-wheel', event)
      return
    }
    // 主线太阳系只有在按住 Alt 时才消费垂直滚轮。
    // 普通滚动要交给浏览器，让读者可以继续访问下一个章节。
    if (scene.props.mode !== 'solar' || scene.props.formation < 1 || (scene.props.syncLighting && !event.altKey)) return
    event.preventDefault()
    zoomBy(Math.exp(-event.deltaY * 0.001))
  }
  /**
   * 乘以增量系数并限制缩放范围。
   * 行星与卫星分别记忆目标倍率，由绘制端平滑追随。
   * @param factor 乘在当前倍率上的缩放因子。
   */
  function zoomBy(factor) {
    if (scene.props.satelliteId) scene.desiredSatelliteZoom = clamp(scene.desiredSatelliteZoom * factor, ...zoomBounds.satellite)
    else if (scene.props.focusId) scene.desiredFocusZoom = clamp(scene.desiredFocusZoom * factor, ...zoomBounds.planet)
    else scene.scrollScale = clamp(scene.scrollScale * factor, ...zoomBounds.scene)
  }
  /**
   * 键盘与触摸按钮复用滚轮缩放的边界。方向键在聚焦画布后才占用。
   * 将方向键转换成固定弧度步长。
   * 加减键在尺度和星体近景有不同含义，保留系统组合键。
   * @param event 触发本次操作的原生事件。
   */
  function keyView(event) {
    if (!scene.props.interactive || event.ctrlKey || event.metaKey || event.altKey) return
    // 键盘移动的步长以弧度表示，与画布像素和屏幕倍率无关。
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!direction) {
      if (scene.props.pullback === 1 && ['+', '=', '-'].includes(event.key)) {
        event.preventDefault()
        scene.emit('scale-nudge', event.key === '-' ? 0.48 : -0.48)
      } else if (scene.props.focusId && ['+', '=', '-'].includes(event.key)) {
        event.preventDefault()
        zoomBy(event.key === '-' ? 1 / 1.15 : 1.15)
      }
      return
    }
    event.preventDefault()
    motion.stop()
    const [x, y] = readView()
    setView(x + direction[0] * 0.14, y + direction[1] * 0.14)
  }
  /**
   * 按一次退出一层近景。
   * 打开的对话框优先处理 Esc，离屏画布不响应。
   * @param event 触发本次操作的原生事件。
   */
  function escapeFocus(event) {
    if (
      !event.defaultPrevented &&
      !document.querySelector('dialog[open]') &&
      scene.inView &&
      event.key === 'Escape' &&
      scene.props.focusId &&
      scene.props.pullback === 0
    ) {
      event.preventDefault()
      scene.emit('focus', scene.props.satelliteId ? scene.props.focusId : null)
    }
  }
  watch(
    () => [
      scene.props.focusId,
      scene.props.satelliteId,
      scene.props.reset,
      scene.props.object,
      scene.props.mode,
      scene.props.paused,
      scene.props.formation === 1,
      scene.props.pullback === 1,
      scene.props.pullback === 0,
      scene.props.archiveTravel > 0,
      !!scene.props.openingArrival,
    ],
    stopMotion,
  )
  watch(
    () => scene.props.focusId,
    (id) => {
      if (!id) return
      if (scene.focusTarget !== id || !scene.focusProgress) {
        scene.focusYaw = 0
        scene.focusPitch = 0
        scene.focusZoom = 1
        scene.desiredFocusZoom = 1
      }
      scene.focusTarget = id
    },
    { immediate: true },
  )
  watch(
    () => scene.props.satelliteId,
    (id) => {
      if (!id) return
      if (scene.satelliteTarget !== id || !scene.satelliteProgress) {
        scene.satelliteYaw = 0
        scene.satellitePitch = 0
        scene.satelliteZoom = 1
        scene.desiredSatelliteZoom = 1
      }
      scene.satelliteTarget = id
    },
    { immediate: true },
  )
  watch(
    () => scene.props.reset,
    () => {
      if (scene.props.satelliteId) {
        scene.satelliteYaw = 0
        scene.satellitePitch = 0
        scene.desiredSatelliteZoom = 1
      } else if (scene.props.focusId) {
        scene.focusYaw = 0
        scene.focusPitch = 0
        scene.desiredFocusZoom = 1
      } else {
        scene.angle = 0.55
        scene.pitch = 0
        scene.scrollScale = 1
      }
    },
  )
  /**
   * 关闭指针附近的局部反馈。
   * 离开画布和结束被捕获的拖动是两种不同事件。
   */
  function clearHover() {
    scene.hoveredBody = null
    if (scene.canvas.value?.style) scene.canvas.value.style.cursor = ''
  }
  watch(() => [scene.props.focusId, scene.props.satelliteId, scene.props.pullback, scene.props.formation], clearHover)
  function pointerLeave() {
    clearHover()
    scene.hovering = false
  }
  /**
   * 处理系统中断指针捕获的情况。
   * 避免下一次悬停被当作尚未结束的拖动。
   */
  function lostCapture() {
    if (dragging) stopMotion()
  }
  return {
    /** 渲染前施加当前相机的剩余角速度。 */
    coast,
    /** 清除悬停样式但不打断已捕获的拖动。 */
    pointerLeave,
    /** 指针捕获被系统抢走时取消手势。 */
    lostCapture,
    /** 记录指针起点及当前观察角度。 */
    pointerDown,
    /** 在画布内区分悬停和拖动。 */
    pointerMove,
    /** 轻触提交选中，拖动只保留惯性。 */
    pointerUp,
    /** 允许两次单击之间的目标有轻微公转。 */
    doubleClick,
    /** 优先满足页面滚动和浏览器原生快捷键。 */
    wheel,
    /** 把缩放系数限制在当前镜头的安全区间。 */
    zoomBy,
    /** 清空拖动与残余角速度。 */
    stopMotion,
    /** 处理获得焦点的画布上的方向键。 */
    keyView,
    /** 按卫星、行星、总览顺序退出。 */
    escapeFocus,
  }
}
