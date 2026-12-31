/**
 * 阅读进度写回地址时页面已经在正确的位置。这个方向不能再触发定位，
 * 也不能把旧地址里的默认参数重新应用到正在旋转的相机上。
 * 只标记本次导航的对象，刷新、粘贴同一链接或浏览器回退均按普通导航处理。
 * @module router/reading
 * @see [useScale.js](../composables/useScale.js) 调用入口 · scaleQuery
 * @see [useSolarSystem.js](../composables/useSolarSystem.js) 调用入口 · solarQuery、readSolarQuery
 * @see [index.js](./index.js) 调用入口 · isReadingUpdate、readingChannel
 * @see [polish.test.js](../../tests/polish.test.js) 回归用例 · readingChannel、isReadingUpdate、solarQuery
 */
import { solar, hosts, scales } from '../data/index.js'
const readings = new WeakSet()
export const isReadingUpdate = (route) => readings.has(route)

// pending 只存活到路由守卫接管的时刻。两个快速选择只认最后一个目标。
// 路由器实例之间相互独立，未命中的普通导航也会清掉过期标记。
/**
 * 每个路由器只创建一次登记器，交给页面的各个阅读入口共用。
 * @param router 已装配路由表的 Vue Router 实例。
 * @returns 接受命名路由和参数的异步写入函数。
 */
export function readingChannel(router) {
  let pending
  router.beforeEach((to) => {
    if (to.fullPath === pending?.path) readings.add(to)
    pending = undefined
  })
  return async function replaceReading(target) {
    if (!router.currentRoute.value.meta.continuous) return
    const path = router.resolve(target).fullPath
    if (path === router.currentRoute.value.fullPath && !pending) return
    // 两次提交即使路径相同，前一条任务的清理函数也只能释放自己的标记。
    const ticket = { path }
    pending = ticket
    try {
      await router.replace(target)
    } finally {
      if (pending === ticket) pending = undefined
    }
  }
}

// 兼容原有 body + moon 链接。仅行星近景需要额外的 focus 标记。
// 总览里选中某颗行星与已经进入它的近景需要分开表达。
/**
 * @example 总览只记录当前选中项
 *   solarQuery("saturn", null, null)
 *   // → {"body":"saturn"}
 * @example 已进入土星近景
 *   solarQuery("saturn", "saturn", null)
 *   // → {"body":"saturn","focus":"1"}
 * @example 进入土卫六后由卫星隐含近景
 *   solarQuery("saturn", "saturn", "titan")
 *   // → {"body":"saturn","moon":"titan"}
 * @example 切换母星后清除旧卫星
 *   solarQuery("earth", "earth", "titan")
 *   // → {"body":"earth","focus":"1"}
 */
export function solarQuery(body, focus, moon) {
  if (moon && hosts[moon] === body) return { body, moon }
  return focus === body ? { body, focus: '1' } : { body }
}

/**
 * @example 恢复只有主体的旧链接
 *   readSolarQuery({"body": "saturn"})
 *   // → {"body":"saturn","focus":null,"moon":null}
 * @example 分享时同时保留母星与卫星
 *   readSolarQuery({"body": "saturn", "moon": "titan"})
 *   // → {"body":"saturn","focus":"saturn","moon":"titan"}
 * @example 拒绝把月球挂到土星上
 *   readSolarQuery({"body": "saturn", "moon": "moon", "focus": "1"})
 *   // → {"body":"saturn","focus":"saturn","moon":null}
 * @example 无效主体回落到指定行星
 *   readSolarQuery({"body": "missing"}, "mars")
 *   // → {"body":"mars","focus":null,"moon":null}
 */
export function readSolarQuery(query, fallback = 'earth') {
  const body = solar.some((b) => b.id === query.body) ? query.body : fallback
  const moon = typeof query.moon === 'string' && hosts[query.moon] === body ? query.moon : null
  return {
    /** 总览高亮的太阳系主体编号。 */
    body,
    /** 为空表示总览，非空时决定观察的母星。 */
    focus: moon || query.focus === '1' ? body : null,
    /** 只有匹配母星的卫星才能占据第二层近景。 */
    moon,
  }
}

// 固定停靠点使用稳定名称，连续视野保留三位小数。两种入口采用同一精度。
/**
 * @example 地月系统具备固定的分享地址
 *   scaleQuery(5.585)
 *   // → {"focus":"moon"}
 * @example 跨帧浮点误差不破坏停靠点
 *   scaleQuery(17.976001)
 *   // → {"focus":"milky-way"}
 * @example 两站之间保留视野精度
 *   scaleQuery(16.12345)
 *   // → {"zoom":"16.123"}
 */
export function scaleQuery(exponent) {
  const stop = scales.find((s) => Math.abs(s.exponent - exponent) < 0.0001)
  return stop ? { focus: stop.body } : { zoom: exponent.toFixed(3) }
}
