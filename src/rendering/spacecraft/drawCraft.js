/**
 * 航天器的逐帧投影。
 * 模型构造已完成法线与部件标记，这里只处理姿态、光照和运动。
 * 几何和颗粒基色共用同一套模型坐标。
 * @module rendering/spacecraft/drawCraft
 * @see [paintHistory.js](./paintHistory.js) 调用入口 · drawCraft
 */
import { missionModel } from './missionGeometry.js'
import { drawStation } from './drawStation.js'

/**
 * 将任务点云变换到本帧姿态并投影。
 * 按部件标记绕各自铰链打开太阳翼，再执行整机旋转。
 * 在同一坐标系内控制粒子聚拢、上升与明暗。
 * @param context 绘制航天器的二维上下文。
 * @param model 分镜所指定的航天器模型键。
 * @param cx 画布中主体中心的横坐标。
 * @param cy 画布中主体中心的纵坐标。
 * @param size 相对于局部坐标系的大小。
 * @param {object} pose 航天器朝向及部件动作。
 * @param pose.yaw 航天器的偏航角。
 * @param pose.pitch 画面俯仰角。
 * @param pose.roll 航天器绕纵轴的滚转角。
 * @param pose.scatter 粒子的离散程度。
 * @param pose.open 太阳翼从折叠到完全展开的比例。
 * @param pose.lift 分离部件的上升位移。
 * @param pose.opacity 所有图层的整体可见度。
 */
export function drawCraft(context, model, cx, cy, size, { yaw, pitch, roll, scatter = 0, open = 1, lift = 0, opacity = 1 }) {
  if (opacity <= 0) return
  // 分镜以旧模型单位描述尺寸和位移。进入共同的粒子坐标系时只换算一次。
  // 中国空间站的相机从一开始就以舱段坐标计量。
  const unit = model === 'station' ? 1 : 16
  context.save()
  context.globalAlpha *= opacity * (model === 'station' ? 1 : 0.86)
  drawStation(context, missionModel(model), cx, cy, size / unit, {
    yaw,
    pitch,
    roll,
    open,
    scatter: scatter * unit,
    lift: lift * unit,
  })
  context.restore()
}
