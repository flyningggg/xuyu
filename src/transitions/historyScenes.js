/**
 * 航天历史分镜索引。
 * 每个事件以对应的任务名查找动作、天体、航天器、图注和持续时间。
 * 任务正文与分镜的名称需要一起维护，缺少配置时应在测试阶段发现。
 * @module transitions/historyScenes
 * @see [MissionScene.vue](../components/history/MissionScene.vue) 调用入口 · describe、sceneFor
 * @see [paintHistory.js](../rendering/spacecraft/paintHistory.js) 调用入口 · missionCamera、blendCamera
 * @see [history.test.js](../../tests/history.test.js) 回归用例 · sceneFor、missionCamera、describe
 * @see [night.test.js](../../tests/night.test.js) 回归用例 · sceneFor
 */
import { mix, ramp } from './scaleMotion.js'
import { relayGeometry } from '../rendering/spacecraft/relay.js'

/**
 * 每个事件的动作、镜头主体、模型和图注。共用主体的任务沿用上一帧的相机。
 * 从紧凑分镜表展开后的语义字段，任务动作与档案链接分开维护。
 * @typedef {object} MissionShot
 * @property {string} action 决定进入哪一种任务动作。
 * @property {string|null} body 背景天体的材质标识，纯模型特写可为空。
 * @property {string} model 航天器模型名称，同一飞行器可以对应多个分镜。
 * @property {string} label 默认图注，通信示意会按时间进一步分段。
 * @property {number} length 一次播放的总毫秒数。
 */
const shots = {
  首颗人造卫星: ['orbit', 'earth', 'sputnik', '斯普特尼克一号 · 无线电脉冲', 4100],
  首次载人航天: ['orbit', 'earth', 'vostok', '东方一号 · 载人绕地飞行', 3750],
  阿波罗11号: ['landing', 'moon', 'apollo', '静海 · 载人登月', 3050],
  东方红一号: ['orbit', 'earth', 'dongfang', '东方红一号 · 卫星入轨', 4080],
  旅行者一号: ['voyage', 'jupiter', 'voyager', '飞过木星与土星', 4720],
  哈勃望远镜: ['detail', null, 'hubble', '哈勃 · 筒形镜身与太阳翼', 2060],
  国际空间站: ['orbit', 'earth', 'iss', '国际空间站 · 首个舱段', 3480],
  神舟一号: ['orbit', 'earth', 'shenzhou1', '神舟一号 · 无人试飞', 3780],
  神舟五号: ['detail', null, 'shenzhou', '轨道舱、返回舱与推进舱', 2100],
  嫦娥一号: ['orbit', 'moon', 'orbiter', '嫦娥一号 · 环月飞行', 5400],
  天宫一号: ['orbit', 'earth', 'tiangong', '天宫一号 · 在轨运行', 3350],
  嫦娥三号: ['yutu', 'moon', 'yutu', '月球正面 · 软着陆', 1650],
  新视野号飞掠冥王星: ['flyby', 'pluto', 'horizons', '新视野号 · 飞掠冥王星', 3050],
  嫦娥四号: ['relay', 'moon', 'change4', '冯·卡门撞击坑 · 月背着陆', 6650],
  嫦娥五号: ['return', 'moon', 'change5', '月球正面 · 月壤返回地球', 4120],
  天问一号: ['mars', 'mars', 'zhurong', '祝融号 · 火星着陆', 2210],
  韦布望远镜: ['detail', null, 'webb', '韦布 · 分段主镜与遮阳板', 2450],
  中国空间站: ['detail', null, 'station', '天和、问天与梦天 · T 字构型', 2870],
  阿尔忒弥斯一号: ['around', 'moon', 'orion', '猎户座 · 无人绕月试飞', 4050],
  嫦娥六号: ['ascent', 'moon', 'change6', '月球背面 · 上升器携带月壤起飞', 3670],
  天问二号发射: ['launch', 'earth', 'tianwen', '天问二号 · 离开地球', 3140],
  阿尔忒弥斯二号: ['around', 'moon', 'orion', '猎户座 · 载人绕月飞行', 4260],
  天问二号抵近: ['approach', 'ho3', 'tianwen', '抵近小行星 2016 HO₃', 3420],
  天问二号采样: ['sample', 'ho3', 'tianwen', '接近表面、采样、飞离', 4600],
}

/**
 * 依据任务名从分镜表提取播放配置。
 * 时间轴筛选可改变事件顺序，因此这里不用当前列表下标。
 * @param mission 航天任务表中的记录。
 * @returns {MissionShot} 动作、主体、模型、图注与时长。
 * @example 月背着陆需要中继通信分镜
 *   sceneFor({"name": "嫦娥四号"}).action
 *   // → "relay"
 * @example 采样返回改用上升器分镜
 *   sceneFor({"name": "嫦娥六号"}).action
 *   // → "ascent"
 * @example 深空任务抵近时更换目标天体
 *   sceneFor({"name": "天问二号抵近"}).body
 *   // → "ho3"
 */
export function sceneFor(mission) {
  const [action, body, model, label, length] = shots[mission.name]
  return { action, body, model, label, length }
}

/**
 * 根据任务动作和播放时间求镜头。
 * 绕行动作保留轨道空间，采样和发射为航天器留出移动方向。
 * 嫦娥四号先旋转到月背，再对齐中继通信示意图。
 * @param {MissionShot} shot 任务动作、主体与片段时长配置。
 * @param t 从任务开始计起的毫秒数。
 * @param w 画布逻辑宽度，单位像素。
 * @param h 画布逻辑高度，单位像素。
 * @returns 球心、半径与镜头转角。
 * @example 环绕镜头为飞行轨迹保留边缘
 *   missionCamera({"body": "moon", "action": "around", "length": 4000}, 0, 800, 600).radius
 *   // → 229.6
 * @example 背面着陆之前月心位于画面中央
 *   missionCamera({"body": "moon", "action": "relay", "length": 6500}, 0, 800, 600).cx
 *   // → 400
 * @example 进入中继示意后月心对齐几何模型
 *   missionCamera({"body": "moon", "action": "relay", "length": 6500}, 4500, 800, 600).cx
 *   // → 428
 */
export function missionCamera(shot, t, w, h) {
  const { body, action, length } = shot
  const s = ramp(t, 0, length)
  const camera = { cx: w * 0.5, cy: h * 0.51, radius: Math.min(h * 0.39, w * 0.314), rotation: 0.55, pitch: 0.1 }
  if (body === 'earth') camera.rotation = 0.12 + s * 0.91
  if (action === 'orbit' || action === 'around') {
    camera.radius = Math.min(h * 0.39, w * 0.287)
    camera.cy = h * 0.49
  }
  if (action === 'relay') {
    const view = ramp(t, 3100, 4140),
      model = relayGeometry(w, h)
    const land = ramp(t, 1410, 2350)
    camera.cx = mix(w * (0.5 - 0.079 * land), model.moon.x, view)
    camera.cy = mix(h * 0.49, model.moon.y, view)
    camera.radius = mix(Math.min(h * 0.395, w * (0.314 - 0.061 * land)), model.radius, view)
    camera.rotation = 0.55 + Math.PI * (ramp(t, 220, 1920) + view * 0.5)
  }
  if (action === 'ascent' || action === 'landing') {
    camera.cx = w * 0.327
    camera.radius = Math.min(h * 0.356, w * 0.251)
    if (action === 'ascent') camera.rotation += Math.PI
  }
  if (action === 'return') {
    const pull = ramp(t, 700, 2050)
    camera.cx = mix(w * 0.5, w * 0.226, pull)
    camera.radius = mix(camera.radius, Math.min(w * 0.148, h * 0.234), pull)
  }
  if (action === 'voyage' || action === 'launch') {
    camera.cx = w * 0.219
    camera.cy = h * (action === 'voyage' ? 0.635 : 0.595)
    camera.radius = Math.min(w * 0.151, h * 0.27)
  }
  if (action === 'approach' || action === 'sample') {
    camera.cx = w * 0.3
    camera.radius = Math.min(w * 0.21, h * 0.32)
    camera.rotation = 0.55 + (action === 'sample' ? 0.5 : 0) + s * 0.5
  }
  if (action === 'flyby' || action === 'mars') camera.rotation -= 0.46 * (1 - s)
  return camera
}

/**
 * 在相邻任务间平滑接续取景参数。
 * 取旋转差的最短弧，防止经过零度时多转一整圈。
 * @param a 前一个任务的相机快照。
 * @param b 新任务的目标相机。
 * @param p 由前一台相机向下一台的混合权重。
 * @returns 混合后的相机参数。
 * @example 跨越零度时使用更短的旋转弧
 *   blendCamera({"rotation": 6.2}, {"rotation": 0.1}, 0.5).rotation
 *   // ≈ 6.291593
 * @example 相同视角下只改变取景大小
 *   blendCamera({"radius": 80}, {"radius": 120}, 0.5).radius
 *   // → 100
 * @example 最后一帧与目标月心对齐
 *   blendCamera({"cx": 180}, {"cx": 340}, 1).cx
 *   // → 340
 */
export function blendCamera(a, b, p) {
  const delta = b.rotation - a.rotation
  return {
    cx: mix(a.cx, b.cx, p),
    cy: mix(a.cy, b.cy, p),
    radius: mix(a.radius, b.radius, p),
    rotation: a.rotation + Math.atan2(Math.sin(delta), Math.cos(delta)) * p,
    pitch: mix(a.pitch, b.pitch, p),
  }
}

/**
 * 为任务当前时刻选择图注。
 * 中继任务依次说明转向、着陆、遮挡和转发，其余沿用静态说明。
 * @param {MissionShot} shot 任务动作、主体与片段时长配置。
 * @param t 从任务开始计起的毫秒数。
 * @returns 本帧对应的中文图注。
 * @example 镜头先展示月球转向
 *   describe({"action": "relay"}, 0)
 *   // → "从月球正面转向背面"
 * @example 直达路径被月球阻断
 *   describe({"action": "relay"}, 4000)
 *   // → "月球挡住了直达地球的信号"
 * @example 中继链路建立
 *   describe({"action": "relay"}, 5000)
 *   // → "鹊桥中继卫星转发信号"
 * @example 信号最后落在地球一端
 *   describe({"action": "relay"}, 6400)
 *   // → "月背的信号抵达地球"
 */
export function describe(shot, t) {
  if (shot.action !== 'relay') return shot.label
  if (t < 1580) return '从月球正面转向背面'
  if (t < 3700) return shot.label
  if (t < 4780) return '月球挡住了直达地球的信号'
  if (t < 6260) return '鹊桥中继卫星转发信号'
  return '月背的信号抵达地球'
}
