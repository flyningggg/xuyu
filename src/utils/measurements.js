/**
 * 比较面板的单位与读数。
 * 指标数组按键、简短名称、完整名称和单位排列。
 * 数值计算使用原始资料，只在最终展示时添加文字与上标。
 * @module utils/measurements
 * @see [useComparison.js](../composables/useComparison.js) 调用入口 · readout、metricData、metricUsable
 * @see [CompareView.vue](../views/CompareView.vue) 调用入口 · metricData、metricUsable
 * @see [DetailView.vue](../views/DetailView.vue) 调用入口 · metricData、number
 */
import { fmt, sci } from './numbers.js'
import { disks, measurement } from '../data/observations.js'

export const metricData = [
  ['radius', '大小', '平均半径', 'km'],
  ['mass', '质量', '质量', 'kg'],
  ['gravity', '表面重力', '表面重力', 'm/s²'],
  ['period', '公转周期', '公转周期', '天'],
]
/**
 * 检查双方是否都具备当前比较量。
 * 缺少任意一个正读数就放弃计算倍数，防止除零。
 * @param key 要显示的物理量键名。
 * @param pair 按左右顺序排列的天体记录。
 * @returns 指标能否用于这组天体。
 * @example 两个半径均可用时允许比较
 *   metricUsable("radius", [{"radius": 6371}, {"radius": 1737}])
 *   // → true
 * @example 缺少任何一侧就应禁用指标
 *   metricUsable("mass", [{"mass": 5.972e24}, {}])
 *   // → false
 * @example 零周期不能参与比值计算
 *   metricUsable("period", [{"period": 365}, {"period": 0}])
 *   // → false
 */
export const metricUsable = (key, pair) => pair.every((body) => measurement(body, key) > 0)
/**
 * 生成面板中配套的指标名、数值和单位。
 * 星系以万光年展示近似星盘半径，其余按指标表取单位。
 * @param body 原始天体记录。
 * @param key 要显示的物理量键名。
 * @returns 面板可直接消费的三项读数。
 * @example 星系按可见星盘的尺度标注
 *   readout({"id": "milky-way"}, "radius")
 *   // → {"name":"星盘半径约","value":5,"unit":"万光年"}
 * @example 岩石行星按平均半径标注
 *   readout({"id": "earth", "radius": 6371}, "radius")
 *   // → {"name":"平均半径","value":"6,371","unit":"km"}
 * @example 未知质量保留字段和单位
 *   readout({"id": "unknown", "mass": null}, "mass")
 *   // → {"name":"质量","value":"—","unit":"kg"}
 */
export function readout(body, key) {
  const galaxy = disks[body.id]
  if (galaxy && key === 'radius') return { name: '星盘半径约', value: galaxy.diameter / 20000, unit: '万光年' }
  const info = metricData.find((row) => row[0] === key)
  return { name: info[2], value: number(body[key], key), unit: info[3] }
}
/**
 * 将质量指数中的十进制数字转换成上标。
 * 保留非数字字符，保证正文无需依赖富文本解析。
 * @param num 质量读数中的指数部分。
 * @returns 替换后的显示文本。
 * @example 两位指数逐字替换
 *   shorten(24)
 *   // → "²⁴"
 * @example 已有底数与乘号时只传入指数
 *   shorten(10)
 *   // → "¹⁰"
 */
export const shorten = (num) => String(num).replace(/[0-9]/g, (n) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(n)])
/**
 * 根据物理量决定数字展示方式。
 * 只有有效质量采用科学记数法，其它读数走普通格式化。
 * @param value 参与换算的原始数值。
 * @param key 要显示的物理量键名。
 * @returns 不含单位的数值文本。
 * @example 质量的指数应以上标呈现
 *   number(5.972e24, "mass")
 *   // → "5.97 × 10²⁴"
 * @example 长度按常规十进制格式呈现
 *   number(6371, "radius")
 *   // → "6,371"
 * @example 未定义公转周期时显示横线
 *   number(null, "period")
 *   // → "—"
 */
export function number(value, key) {
  if (key === 'mass' && value) return sci(value).replace(/\^([0-9]+)/, (_, p) => shorten(p))
  return fmt(value)
}
