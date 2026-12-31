/**
 * 单天体的取景与绘制。
 * 先在本地画布坐标排版，只有跨页面移动时才换成视口坐标。
 * 替换天体时分别保留起止模型，正常浏览只绘制一个对象。
 * @module rendering/scene/createObjectPainter
 * @see [useParticleScene.js](../../composables/useParticleScene.js) 调用入口 · createObjectPainter
 */
import { samples } from '../../transitions/tuning.js'
import { portraitPose } from '../planets/archivePortrait.js'
import { drawPlanet, hasPlanetMaterial } from '../planets/planetMaterial.js'
import { buildParticleMorph, captureParticles, paintParticleMorph } from '../particles/particleMorph.js'
import { clamp, smooth } from './math.js'

/**
 * 管理单天体的排版、图像和切换过程。
 * 档案列表、详情封面和比较两侧复用同一套出发帧读法。
 * @param scene 当前画布独享的场景状态。
 * @param {object} cloud 星空与点云绘制接口。
 * @param cloud.drawCloud 根据模型点集绘制天体或宇宙网。
 * @param cloud.renderSky 合成日蚀和周围粒子带。
 * @returns 画布绘制与屏幕坐标转换接口。
 */
export function createObjectPainter(scene, { drawCloud, renderSky }) {
  /**
   * 按容器尺寸和天体轮廓选择构图。
   * 详情封面调用专门的取景函数，普通卡片为星系和土星环预留空间。
   * @param id 天体标识。
   * @param boxWidth 当前容器的逻辑宽度。
   * @param boxHeight 当前容器的逻辑高度。
   * @param zoom 相对基础构图的镜头倍率。
   * @returns 画布局部坐标中的中心与尺寸。
   */
  function objectLayout(id, boxWidth, boxHeight, zoom) {
    if (scene.props.cover != null)
      return { ...portraitPose(id, boxWidth, boxHeight, scene.props.cover, innerWidth <= 740), portrait: 1 }
    const wide = ['milky-way', 'andromeda', 'universe'].includes(id)
    const ringFit = id === 'saturn' && scene.props.mode !== 'comparison'
    return {
      cx: boxWidth * 0.5,
      cy: boxHeight * (scene.props.mode === 'comparison' ? 0.5 : 0.49),
      radius: Math.min(boxWidth * (wide ? 0.405 : ringFit ? 0.216 : 0.34), boxHeight * (wide ? 0.59 : 0.39)) * zoom,
      wide,
    }
  }
  /**
   * 将画布内部的球体投影换算到视口坐标。
   * 按显示矩形与布局尺寸的比例修正缩放，忽略尚无尺寸的画布。
   * @param frame 这一帧的位置、朝向与绘制参数。
   * @returns 覆盖层可直接使用的帧或空值。
   */
  function screenObjectFrame(frame) {
    const el = scene.canvas.value
    if (!el?.clientWidth || !el.clientHeight) return null
    const box = el.getBoundingClientRect()
    // CSS 对显示区域做过缩放时，布局宽度和视觉宽度并不相同。
    // 中心按两轴分别换算，半径取较小倍率以保留圆形轮廓。
    const scaleX = box.width / el.clientWidth,
      scaleY = box.height / el.clientHeight
    return {
      ...frame,
      cx: box.left + frame.cx * scaleX,
      cy: box.top + frame.cy * scaleY,
      radius: frame.radius * Math.min(scaleX, scaleY),
    }
  }
  /**
   * 读取此刻正在显示的单天体取景。
   * 转场起点必须包含已积累的自转和用户拖动产生的倾角。
   * @returns 当前对象的屏幕姿态。
   */
  function readObjectFrame() {
    const el = scene.canvas.value
    if (!el?.clientWidth || !el.clientHeight) return null
    return screenObjectFrame({
      ...objectLayout(scene.props.object, el.clientWidth, el.clientHeight, scene.props.zoom * scene.scrollScale),
      rotation: scene.angle + scene.clock * 0.00016,
      pitch: scene.pitch,
    })
  }
  /**
   * 根据对象类型选择日蚀、行星材质或通用点云。
   * 卡片与轨道选中项一致时沿用轨道光源，避免昼夜方向反转。
   * @param id 天体标识。
   * @param pose 当前天体的位置、半径和视角。
   * @param home 是否采用开篇的日蚀构图。
   * @param opacity 整体透明度，取值范围为零到一。
   * @param ctx 当前图层的二维绘制上下文。
   */
  function paintObject(id, pose, home = false, opacity = 1, ctx = scene.context) {
    const { cx, cy, radius, rotation, pitch: cameraPitch, wide } = pose
    if (home) return renderSky(cx, cy, radius, rotation, cameraPitch, opacity)
    if (hasPlanetMaterial(id)) {
      const count = radius < 38 ? samples.small : radius < 115 ? samples.medium : samples.closePlanet
      const orbit = scene.props.lightView?.id === id ? scene.props.lightView : null
      const frame = orbit ? { ...pose, ...orbit, viewYaw: orbit.yaw, orbitalBlend: 1 } : pose
      drawPlanet(ctx, id, { ...frame, maxSurface: scene.quality.maxSurface, count, opacity })
    } else drawCloud(id, cx, cy, radius, rotation, wide ? samples.galaxy : samples.cloud, opacity, null, cameraPitch, ctx)
  }
  /**
   * 动画首尾使用真实模型覆盖，散开阶段才改为较轻的采样点云。
   * 只在发生替换的那一侧重建粒子对应关系。
   * 原画面、散开的粒子和新画面按同一进度互相交接。
   */
  function renderObjectMorph() {
    const { from, to, progress } = scene.props.objectMorph
    /**
     * 将比较布局换算成可被粒子记录器消费的姿态。
     * 两端共享当前相机的观察方向。
     * @param {object} frame 单侧天体画面的布局。
     * @param frame.id 当前槽位对应的天体。
     * @param frame.size 在该侧面板中的相对大小。
     * @param frame.zoom 对应环带范围的取景倍率。
     * @returns 替换前或替换后的局部取景。
     */
    const pose = ({ id, size, zoom }) => ({
      ...objectLayout(id, Math.round(scene.width * size), Math.round(scene.height * size), zoom),
      cx: scene.width / 2,
      cy: scene.height / 2,
      rotation: scene.angle,
      pitch: scene.pitch,
    })
    const fromPose = pose(from),
      toPose = pose(to)
    // 首段淡出原始材质，末段淡入新材质，中间由少量采样点承担形变。
    const fromOpacity = 1 - smooth(clamp(progress / 0.2)),
      toOpacity = smooth(clamp((progress - 0.81) / 0.19))
    if (fromOpacity > 0) paintObject(from.id, fromPose, false, fromOpacity)
    if (toOpacity > 0) paintObject(to.id, toPose, false, toOpacity)
    const cloudOpacity = 1 - fromOpacity - toOpacity
    if (cloudOpacity <= 0) return
    // 粒子路径缓存在画布的局部坐标中。
    // 一旦容器宽高改变，必须重新获取两端样本，不能沿用原来的路径。
    if (!scene.morphParticles || scene.morphParticles.width !== scene.width || scene.morphParticles.height !== scene.height) {
      const source = captureParticles((ctx) => paintObject(from.id, fromPose, false, 1, ctx))
      const target = captureParticles((ctx) => paintObject(to.id, toPose, false, 1, ctx))
      scene.morphParticles = {
        width: scene.width,
        height: scene.height,
        points: buildParticleMorph(source, target, scene.width, scene.height),
      }
    }
    paintParticleMorph(scene.context, scene.morphParticles.points, progress, cloudOpacity)
  }
  /**
   * 以当前画布尺寸确定单天体位置并绘制。
   * 把取景与实际投影分开，转场时可单独读取前者。
   * @param id 天体标识。
   * @param zoom 相对基础构图的镜头倍率。
   * @param rotation 自转或视角绕轴旋转的弧度。
   * @param cameraPitch 用户拖动产生的俯仰角。
   * @param home 是否采用开篇的日蚀构图。
   * @param opacity 整体透明度，取值范围为零到一。
   */
  function renderObject(id, zoom, rotation, cameraPitch, home = false, opacity = 1) {
    paintObject(id, { ...objectLayout(id, scene.width, scene.height, zoom), rotation, pitch: cameraPitch }, home, opacity)
  }
  return {
    /** 把画布局部投影换成过渡层使用的屏幕坐标。 */
    screenObjectFrame,
    /** 保存画面朝向和镜头倍率。 */
    readObjectFrame,
    /** 依据材质选择粒子球、星盘或通用点云。 */
    paintObject,
    /** 只在正在替换的一侧绘制消散与重聚。 */
    renderObjectMorph,
    /** 给定目标与相机角度后绘制单个主体。 */
    renderObject,
  }
}
