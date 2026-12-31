/**
 * 连接不同空间尺度的合成画面。
 * 太阳系、近邻恒星和银河系之间有重叠区，不能只绘制最近的参照物。
 * 参照点使用同一帧实际投影的位置，保证文字跟随画面。
 * @module rendering/scene/createScalePainter
 * @see [useParticleScene.js](../../composables/useParticleScene.js) 调用入口 · createScalePainter
 */
import { drawLocalSystem } from '../universe/scaleModels.js'
import { scalePosition, scaleLayers, ramp } from '../../transitions/scaleMotion.js'
import { drawScaleVista } from '../universe/scaleVista.js'
import { drawScaleGuide } from '../universe/scaleGuide.js'
import { clamp, smooth } from './math.js'

/**
 * 连接轨道总览、连续尺度和档案入口。
 * 过渡前段复用太阳系绘制，后段叠加近邻星空、星盘和宇宙网。
 * @param scene 当前画布独享的场景状态。
 * @param {object} cloud 星空与点云绘制接口。
 * @param cloud.drawCloud 根据模型点集绘制天体或宇宙网。
 * @param {object} solar 轨道绘制接口。
 * @param solar.renderSolar 绘制轨道总览及两层近景。
 * @returns 随拉远进度更新画面的接口。
 */
export function createScalePainter(scene, { drawCloud }, { renderSolar }) {
  /**
   * 按距离指数计算可同时出现的图层。
   * 先清空上一阶段的点击目标，再把各层投影传给参照标记。
   * 接近档案区时保留星空背景，逐步让出代表天体的位置。
   * @param elapsed 相邻绘制之间经过的毫秒数。
   */
  function renderPullback(elapsed) {
    scene.hitTargets = []
    const progress = scene.props.pullback
    const archive = Math.max(scene.props.archiveTravel * 0.33, scene.props.archiveProgress)
    const expansion = scene.props.openingArrival?.kind === 'scale' ? scene.props.openingArrival : null
    const level = scalePosition(scene.props.scaleExponent)
    const rotation = (scene.scaleAngle - 0.55) * ramp(progress, 0, 0.58)
    const { sky, group, web, webOpacity, webZoom } = scaleLayers(level, progress)
    const entering = expansion ? ramp(expansion.progress, 0.33, 1) : 1
    const arriving = ramp(scene.props.archiveTravel, 0, 0.84)
    const opacity = 1 - arriving
    if (arriving > 0)
      drawScaleVista(scene.context, scene.width, scene.height, 1, { archive, skyOnly: true, opacity: arriving, rotation })
    if (webOpacity > 0 && opacity > 0) {
      const webRadius = Math.min(scene.width * 0.456, scene.height * 0.628) * webZoom
      drawCloud(
        'universe',
        scene.width * 0.5,
        scene.height * 0.5,
        webRadius,
        0.55 + rotation,
        9000,
        webOpacity * opacity * entering,
        null,
        scene.scalePitch,
      )
    }
    if (expansion && level < 3)
      drawScaleVista(scene.context, scene.width, scene.height, 0.51, { rotation, expansion, opacity: 1 - entering })
    const vista = drawScaleVista(scene.context, scene.width, scene.height, sky, {
      rotation,
      pitch: scene.scalePitch,
      group,
      web,
      opacity,
      expansion,
    })
    const local =
      progress >= 0.58 && level < 3
        ? drawLocalSystem(
            scene.context,
            scene.width,
            scene.height,
            level,
            scene.scaleAngle + scene.scaleClock * 0.00011,
            scene.scalePitch,
            opacity * entering,
          )
        : null
    drawScaleGuide(scene.context, scene.width, scene.height, level, local, vista, opacity * entering * ramp(progress, 0.33, 0.46))
    if (progress >= 0.45) return
    const zoom = Math.pow(0.008, smooth(clamp((progress - 0.035) / 0.415)))
    const cx = scene.width * 0.49,
      cy = scene.height * 0.53
    scene.context.save()
    scene.context.translate(cx, cy)
    scene.context.scale(zoom, zoom)
    scene.context.translate(-cx, -cy)
    renderSolar(elapsed)
    scene.context.restore()
  }
  return { renderPullback }
}
