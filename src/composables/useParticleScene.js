/**
 * 场景实例的组装入口。
 * 普通对象保存高频变化的数据，模板只访问需要交互的少量方法。
 * 各绘制器通过明确的函数参数复用投影能力。
 * @module composables/useParticleScene
 * @see [ParticleScene.vue](../components/astronomy/ParticleScene.vue) 调用入口 · useParticleScene
 */
import { createQuality } from '../rendering/scene/quality.js'
import { createCloudPainter } from '../rendering/scene/createCloudPainter.js'
import { createObjectPainter } from '../rendering/scene/createObjectPainter.js'
import { createSolarPainter } from '../rendering/scene/createSolarPainter.js'
import { createScalePainter } from '../rendering/scene/createScalePainter.js'
import { createTransitionPainter } from '../rendering/scene/createTransitionPainter.js'
import { useSceneControls } from './useSceneControls.js'
import { useFrameLoop } from './useFrameLoop.js'

/**
 * 为每个画布装配绘制函数、控制器和时钟。
 * 绘制依赖按需传入，主画布、档案小图与比较两侧互不覆盖。
 * 跨页转场通过公开的取景函数读取画面，无需访问内部缓冲区。
 * @param canvas 绑定到画布节点的 Vue 引用。
 * @param props 由上层控制的场景属性。
 * @param emit 向父组件派发选择、光照与镜头事件的函数。
 * @returns 模板事件处理器和公开的镜头快照接口。
 */
export function useParticleScene(canvas, props, emit) {
  /**
   * 帧循环持有的可变状态，角度使用弧度，位置采用当前画布的逻辑像素。
   * @typedef {object} SceneState
   * @property {object} canvas Vue 模板绑定的画布引用。
   * @property {object} props 当前组件传入的响应式场景参数。
   * @property {Function} emit 选择与镜头变化的通知入口。
   * @property {MediaQueryList} reduceMotion 操作系统的动态效果偏好。
   * @property {CanvasRenderingContext2D|null} context 画布挂载后获得的绘图上下文。
   * @property {number} pixelRatio 实际绘制像素和逻辑像素的比值。
   * @property {number} width 画布逻辑宽度。
   * @property {number} height 画布逻辑高度。
   * @property {number|undefined} last 上一帧的时间戳，重新入场后清空。
   * @property {number} clock 受暂停与倍速影响的仿真毫秒数。
   * @property {boolean} inView 是否需要运行或刷新该实例。
   * @property {object|null} morphParticles 单侧粒子替换时复用的粒子映射。
   * @property {string|null} focusTarget 行星近景正在追踪的对象。
   * @property {number} focusProgress 从总览到行星近景的权重。
   * @property {number} focusYaw 行星近景的观察经度偏移。
   * @property {number} focusPitch 行星近景的观察纬度偏移。
   * @property {number} focusZoom 行星近景已经显示的倍率。
   * @property {number} desiredFocusZoom 下一次输入所设定的行星倍率。
   * @property {string|null} satelliteTarget 局部轨道中的卫星目标。
   * @property {number} satelliteProgress 从母行星到卫星的镜头权重。
   * @property {number} satelliteYaw 卫星独立的水平观察角。
   * @property {number} satellitePitch 卫星独立的俯仰角。
   * @property {number} satelliteZoom 卫星当前显示的倍率。
   * @property {number} desiredSatelliteZoom 卫星相机追随的目标倍率。
   * @property {number} angle 默认或单体场景的水平角。
   * @property {number} pitch 默认或单体场景的垂直角。
   * @property {Array} hitTargets 本帧允许选择的投影圆和标签位置。
   * @property {number} proportion 示意比例向实际比例靠近的权重。
   * @property {number} scaleAngle 尺度视图的水平角。
   * @property {number} scalePitch 尺度视图的俯仰角。
   * @property {number} scaleClock 独立于公转倍速的尺度计时。
   * @property {boolean} hovering 光标是否在画布内部。
   * @property {number} mouseX 光标相对于画布左侧的距离。
   * @property {number} mouseY 光标相对于画布顶部的距离。
   * @property {number} scrollScale 总览或单个模型的缩放倍率。
   * @property {Map} visibleSolarFrames 按天体编号保存的可见轨道帧。
   */
  /** @type {SceneState} */
  const scene = {
    canvas,
    props,
    emit,
    reduceMotion: matchMedia('(prefers-reduced-motion: reduce)'),
    context: null,
    pixelRatio: 1,
    width: 0,
    height: 0,
    last: undefined,
    clock: 0,
    inView: false,
    morphParticles: null,
    focusTarget: null,
    focusProgress: 0,
    focusYaw: 0,
    focusPitch: 0,
    focusZoom: 1,
    desiredFocusZoom: 1,
    satelliteTarget: null,
    satelliteProgress: 0,
    satelliteYaw: 0,
    satellitePitch: 0,
    satelliteZoom: 1,
    desiredSatelliteZoom: 1,
    angle: 0.55,
    pitch: 0,
    hitTargets: [],
    proportion: 0,
    scaleAngle: 0.55,
    scalePitch: 0,
    scaleClock: 0,
    hovering: false,
    hoveredBody: null,
    quality: createQuality(),
    density: 1,
    mouseX: 0,
    mouseY: 0,
    scrollScale: 1,
    visibleSolarFrames: new Map(),
  }
  const cloudPainter = createCloudPainter(scene)
  const objectPainter = createObjectPainter(scene, cloudPainter)
  const solarPainter = createSolarPainter(scene, cloudPainter, objectPainter)
  const scalePainter = createScalePainter(scene, cloudPainter, solarPainter)
  const transitionPainter = createTransitionPainter(scene, cloudPainter)
  const sceneControls = useSceneControls(scene)
  useFrameLoop(scene, objectPainter, solarPainter, scalePainter, transitionPainter, sceneControls)
  return {
    ...sceneControls,
    /** 读取开篇姿态，保证返回动画最后一帧角度连续。 */
    readOpeningPose: transitionPainter.readOpeningPose,
    /** 取得独立画布的视口中心、半径与朝向。 */
    readObjectFrame: objectPainter.readObjectFrame,
    /** 优先从最近完成的一帧取出实际显示的天体。 */
    readVisibleSolarObjectFrame: solarPainter.readVisibleSolarObjectFrame,
    /** 尚未显示时根据总览布局估算将要抵达的位置。 */
    readSolarObjectFrame: solarPainter.readSolarObjectFrame,
  }
}
