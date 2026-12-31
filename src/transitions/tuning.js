/**
 * 交互时长都以毫秒为单位。先保留原节奏，切换画质只改变采样密度。
 * 日蚀、章节跳转和天体比较使用不同的时间轴，分别保留阶段时长。
 * @module transitions/tuning
 * @see [useComparison.js](../composables/useComparison.js) 调用入口 · timing
 * @see [useSceneControls.js](../composables/useSceneControls.js) 调用入口 · zoomBounds
 * @see [useReadingPosition.js](../router/useReadingPosition.js) 调用入口 · timing
 */
export const timing = Object.freeze({
  // 章节先在中央合并，遮住跳转后再按目标布局展开。
  gather: 220,
  reveal: 370,
  // 回望的文字退场、主体移动、开篇题句淡入依次发生。
  farewell: 230,
  returnBall: 820,
  returnTitle: 360,
  // 天体离开轨道时先短暂靠近，返回轨道则先完成拉远。
  orbitLift: 135,
  locate: 450,
  cover: 75,
  coverCompare: 105,
  // 同一画面只移动一个主体，不让数据换位比粒子晚落定。
  detail: 360,
  compareIn: 420,
  compareBack: 390,
  // 微反馈独立于章节和镜头时钟，不能推迟路由提交、选择或下一次点击。
  readout: 175,
  orbitAccent: 185,
  glint: 390,
  swap: 500,
  replace: 500,
  // 太阳系三级镜头分别控制比例、母行星近景及卫星近景。
  proportions: 840,
  planet: 720,
  satellite: 610,
  // 尺度间距使用对数千米，每跨一个数量级多留出一段移动时间。
  // 横轴停止滚动后吸附。纵向长跳比平滑移动更早恢复读数。
  rail: 320,
  railSnap: 125,
  railInstant: 60,
  railSmooth: 680,
  readMission: 1100,
  afterDrag: 250,
  // 地址写回比足迹记录更快，读者可以在任务开始播放时就复制链接。
  readPosition: 180,
  scaleBase: 440,
  scaleStep: 108,
  scaleMax: 2240,
})

// 主体的几何尺寸不随精度变化。较密的采样仅在真正进入特写后启用。
export const samples = Object.freeze({
  eclipse: 15200,
  miniature: 2600,
  closingEarth: 14000,
  sun: 2200,
  planet: 1200,
  moon: 2200,
  closePlanet: 23000,
  closeMoon: 37000,
  closeSatellite: 26000,
  small: 2000,
  medium: 7600,
  galaxy: 9000,
  cloud: 8450,
})

// 各镜头使用独立倍率，防止缩放过卫星后总览也变大。
export const zoomBounds = Object.freeze({
  satellite: [0.65, 1.38],
  planet: [0.7, 1.25],
  scene: [0.65, 2.2],
})
