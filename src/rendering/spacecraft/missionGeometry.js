/**
 * 航天器分组点云入口。只构造进入镜头的型号，同一任务重播不重新采样。
 * @see [historyScenes.js](../../transitions/historyScenes.js) 分镜名称和型号的对应关系。
 * @see [drawCraft.js](./drawCraft.js) 将镜头位移换算为模型单位。
 * @see [fleet.test.js](../../../tests/fleet.test.js) 点云完整性、展开和分离动作的回归用例。
 * @module rendering/spacecraft/missionGeometry
 */
import { buildStation } from './chinaStation.js'
import { surfaces } from './stationSurface.js'
import { sputnik, dongfang, vostok, shenzhou, laboratory, orion } from './orbitalCraft.js'
import { webb, hubble } from './observatories.js'
import { apollo, change4, change6, rover } from './surfaceCraft.js'
import { voyager, horizons, orbiter, change5, queqiao, tianwen } from './deepSpaceCraft.js'

/**
 * 构造函数、表面粒子间距、投影范围。
 * 近景保留细密接缝，远景放宽采样间距，减轻天体和探测器同时绘制的开销。
 * 月背着陆与月面上升需要额外空间，容纳聚拢前的粒子和脱离后的上升器。
 */
const models = {
  sputnik: [sputnik, 0.216],
  dongfang: [dongfang, 0.213],
  vostok: [vostok, 0.233],
  // 空间站首舱与天宫实验室只有轨道远景。中国空间站使用独立的六翼构造器。
  iss: [(m) => laboratory(m, true), 0.225],
  tiangong: [(m) => laboratory(m, false), 0.226],
  // 两艘神舟的主体形制共用，试验型的顶部附件和点距单独设置。
  shenzhou1: [(m) => shenzhou(m, true), 0.223],
  shenzhou: [shenzhou, 0.121],
  orion: [orion, 0.209],
  // 韦布有五层大面积薄膜，哈勃有细窄的环箍。按部件密度分别选取点距。
  webb: [webb, 0.166],
  hubble: [hubble, 0.133],
  apollo: [apollo, 0.175],
  change4: [change4, 0.19, 92],
  change6: [change6, 0.18, 72],
  yutu: [(m) => rover(m, false), 0.204],
  zhurong: [(m) => rover(m, true), 0.204],
  // 同为深空飞掠任务，两艘探测器的舱体和仪器分布独立构造。
  voyager: [voyager, 0.214],
  horizons: [horizons, 0.218],
  orbiter: [orbiter, 0.211],
  change5: [change5, 0.221],
  // 中继星与着陆器同时出现，两套几何和缓存需能同时存在。
  queqiao: [queqiao, 0.246],
  tianwen: [tianwen, 0.19],
}

const cache = new Map()

/**
 * 根据分镜中的模型键创建并缓存整机粒子。
 * 上下滚动时优先保留最近几个节点，回到更早的节点则按固定种子复建。
 * @param id 航天器标识，鹊桥由嫦娥四号的通信分镜单独请求。
 * @returns {import("./stationSurface.js").CraftCloud} 以连续区间存储的采样点及各区间的铰链信息。
 */
export function missionModel(id) {
  let model = cache.get(id)
  // Map 按插入顺序迭代，命中后移到末尾，淘汰时取最久未使用的型号。
  if (model) cache.delete(id)
  else if (id === 'station') model = buildStation()
  else {
    if (!Object.prototype.hasOwnProperty.call(models, id)) throw new Error('Unknown mission model: ' + id)
    // 默认宽度包括飞行器转动时的翼尖余量，与显示在页面上的尺寸独立。
    const [build, step, field = 56] = models[id]
    const m = surfaces(step)
    build(m)
    model = { ...m.finish(), field }
  }
  cache.set(id, model)
  if (cache.size > 5) cache.delete(cache.keys().next().value)
  return model
}
