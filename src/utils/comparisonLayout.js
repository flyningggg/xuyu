/**
 * 双天体画面的尺寸决策。
 * 两侧数据按同一种物理单位计算，能否按比例绘制取决于半径比与环带宽度。
 * 画面不适合真实比例时仍保留准确的数字关系。
 * @module utils/comparisonLayout
 * @see [useComparison.js](../composables/useComparison.js) 调用入口 · comparisonLayout
 * @see [archive.test.js](../../tests/archive.test.js) 回归用例 · comparisonLayout
 */
import { measurement } from '../data/observations.js'

/**
 * 单侧构图先决定面板中的相对大小，再在局部画布中应用镜头倍率。
 * @typedef {object} ComparisonFrame
 * @property {string} id 此槽位当前对应的天体。
 * @property {number} size 画布在所在面板中的相对尺寸。
 * @property {number} zoom 局部投影的倍率，受环带可见范围限制。
 */
/**
 * 行星环也必须落入图框，因此先计算外缘可接受的最大缩放。
 * 按环带最外缘限制镜头倍率。
 * 土星与天王星单独留白，以免画面裁掉倾斜的环。
 * @param id 天体标识。
 * @returns 对应天体可用的最大倍率。
 */
function zoomLimit(id) {
  // 半径指标只比较天体本身，画布仍需给环系留出横向边界。
  if (id === 'saturn') return 0.63
  if (id === 'uranus') return 0.81
  return 1.09
}

/**
 * 决定比较双方是否可以直接用球体尺寸表示比例。
 * 半径相差超过十一倍时优先保证较小一侧依然可读。
 * 单侧替换会固定另一侧，超出显示范围时改用数值条。
 * @param pair 按左右顺序排列的天体记录。
 * @param metric 本次比较的指标。
 * @param anchor 单侧替换时固定的槽位和原始画面。
 * @returns {{metric:string, proportional:boolean, frames:ComparisonFrame[]}} 比例标志和左右两份画面参数。
 * @example 大小相近时共用同一把尺
 *   comparisonLayout([{"id": "earth", "radius": 6371}, {"id": "moon", "radius": 1737}], "radius").proportional
 *   // → true
 * @example 超过十一倍时分开处理
 *   comparisonLayout([{"id": "sun", "radius": 695700}, {"id": "earth", "radius": 6371}], "radius").proportional
 *   // → false
 * @example 质量比较不把球体面积当作量值
 *   comparisonLayout([{"radius": 6371}, {"radius": 3390}], "mass").proportional
 *   // → false
 * @example 半径之比刚好十一倍时仍共用比例
 *   comparisonLayout([{"radius": 1100}, {"radius": 100}], "radius").proportional
 *   // → true
 * @example 一侧缺少半径时不声明图形等比例
 *   comparisonLayout([{"radius": 10}, {"radius": 0}], "radius").proportional
 *   // → false
 * @example 保留左栏后，右侧实际尺寸超过画框上限
 *   comparisonLayout([{"radius": 5}, {"radius": 10}], "radius", {"slot":0,"frame":{"size":1,"zoom":1}}).proportional
 *   // → false
 * @example 固定右栏后，较小的左侧天体仍在可读范围
 *   comparisonLayout([{"radius": 5}, {"radius": 10}], "radius", {"slot":1,"frame":{"size":1,"zoom":1}}).proportional
 *   // → true
 */
export function comparisonLayout(pair, metric, anchor) {
  const radii = pair.map((body) => measurement(body, 'radius'))
  const largest = Math.max(...radii)
  // 同尺度比较需要两边都有有效半径。
  // 超过十一倍时较小的对象难以辨认，改由可读图形和独立数值呈现差异。
  const proportional = metric === 'radius' && radii.every((radius) => radius > 0) && largest / Math.min(...radii) <= 11

  if (!anchor) {
    // 第一次进入时取两侧都能容纳的倍率，带环一侧也不会超出画框。
    const zoom = Math.min(...pair.map((body) => zoomLimit(body.id)))
    return {
      metric,
      proportional,
      frames: pair.map((body, i) => ({
        id: body.id,
        size: proportional ? radii[i] / largest : 0.86,
        zoom,
      })),
    }
  }

  // 下拉切换只允许改变一侧。新天体过大或过小时，改用条形图表示真实比例。
  // 单侧替换只重算另一个槽位，锚点保留已显示的尺寸和倍率。
  const other = 1 - anchor.slot
  const limit = zoomLimit(pair[other].id)
  // 可见半径与 size 和 zoom 的乘积成正比。
  // 先根据锚点算出目标乘积，再将它分给画布尺寸和内部缩放。
  const scale = proportional ? (anchor.frame.size * anchor.frame.zoom * radii[other]) / radii[anchor.slot] : 0
  const zoom = Math.min(limit, Math.max(anchor.frame.zoom, scale))
  const size = scale / zoom
  // 目标尺寸仍需满足最小可读值和最大容器宽度。
  // 超出范围时取消等比例标记，保留侧的画布继续复用。
  const fits = proportional && size >= 0.06 && size <= 1
  const frames = pair.map((body, i) =>
    i === anchor.slot
      ? anchor.frame
      : {
          id: body.id,
          size: fits ? size : 0.86,
          zoom: fits ? zoom : Math.min(limit, anchor.frame.zoom),
        },
  )
  return {
    /** 决定图示形式的比较量。 */
    metric,
    /** 能否直接通过球体尺寸读取半径关系。 */
    proportional: fits,
    /** 按面板次序保存的两幅取景。 */
    frames,
  }
}
