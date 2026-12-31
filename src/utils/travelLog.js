/**
 * 本标签页的浏览足迹。
 * 继续使用既有存储键和记录数组结构，保证先前打开页面的回望内容可恢复。
 * 只处理站内标识，存储不可用时仍可在当前实例中生成回望。
 * @module utils/travelLog
 * @see [useShell.js](../composables/useShell.js) 调用入口 · readLog、remember、recap
 * @see [experiments.test.js](../../tests/experiments.test.js) 回归用例 · readLog、remember、recap
 */
import { bodies, missions, scales } from '../data/index.js'

const key = 'deep-space-archive:session:v1'
const bodyById = new Map(bodies.map((b) => [b.id, b]))
const scaleById = new Map(scales.map((s) => [s.body, s]))
const measures = { radius: '大小', mass: '质量', period: '公转周期', gravity: '重力' }
/**
 * 逐类验证会话中的记录结构。
 * 尤其检查不同天体的组合与可识别指标，避免旧数据造成空引用。
 * @param entry 以类型开头的足迹数组。
 * @returns 记录能否用于本次回望。
 */
function valid(entry) {
  if (!Array.isArray(entry)) return false
  const [type, id, other, metric] = entry
  if (type === 'task') return Number.isInteger(id) && !!missions[id]
  if (type === 'scale') return scaleById.has(id)
  if (type === 'pair')
    return id !== other && bodyById.has(id) && bodyById.has(other) && Object.prototype.hasOwnProperty.call(measures, metric)
  if (type === 'view') return ['moon', 'saturn'].includes(id)
  return type === 'body' && bodyById.has(id)
}
/**
 * 仅保留本标签页会话内的站内编号，不写入访问时间、用户信息或服务器。
 * 从当前标签页恢复最近四十八条有效足迹。
 * 存储关闭、首次访问或旧值损坏时都从空记录开始。
 * @returns 按时间先后排列的足迹数组。
 */
export function readLog() {
  try {
    return JSON.parse(sessionStorage.getItem(key)).filter(valid).slice(-48)
  } catch {
    return []
  }
}
/**
 * 就地更新内存记录，再尝试同步到标签页存储。
 * 完全相同的操作移到末尾，超过容量只移除最早一项。
 * @param log 本标签页按时间排列的足迹。
 * @param entry 以类型开头的足迹数组。
 */
export function remember(log, entry) {
  if (!valid(entry)) return
  const old = log.findIndex((item) => entry.join(':') === item.join(':'))
  if (old >= 0) log.splice(old, 1)
  log.push(entry)
  if (log.length > 48) log.shift()
  try {
    sessionStorage.setItem(key, JSON.stringify(log))
  } catch {
    /* 存储受限时只保留内存中的足迹。 */
  }
}
/**
 * 选出最近的观察、比较和航天任务。
 * 优先使用特殊视角，普通观察尽量不重复已比较的两颗天体。
 * @param log 本标签页按时间排列的足迹。
 * @returns 回望用的天体编号列表和无障碍描述。
 * @example 首次到达尾页时不虚构足迹
 *   recap([]).text
 *   // → ""
 * @example 重复访问只显示一个天体入口
 *   recap([["body", "earth"], ["body", "earth"]]).ids
 *   // → ["earth"]
 * @example 比较时按访问顺序保留两侧对象
 *   recap([["pair", "saturn", "mars", "mass"]]).text
 *   // → "这一次，你比较了土星和火星的质量。欢迎回来。"
 * @example 特殊视角优先于普通浏览记录
 *   recap([["view", "moon"], ["body", "earth"]]).text
 *   // → "这一次，你观察了月球的自转。欢迎回来。"
 * @example 先后访问三个天体时最近的档案排在前面
 *   recap([["body","venus"],["body","moon"],["body","mars"]]).ids
 *   // → ["mars","moon","venus"]
 * @example 从同一颗天体反复返回时仍保留其他足迹
 *   recap([["body","mars"],["body","earth"],["body","mars"]]).ids
 *   // → ["mars","earth"]
 * @example 月球自转实验优先于两颗对比天体
 *   recap([["view","moon"],["pair","saturn","mars","mass"]]).ids
 *   // → ["moon","saturn","mars"]
 * @example 连续切换两组比较对象后取最近一组
 *   recap([["pair","earth","moon","mass"],["pair","mars","venus","mass"]]).ids
 *   // → ["mars","venus"]
 */
export function recap(log) {
  const seen = [],
    words = []
  /**
   * 从已验证的编号取得中文名称。
   * 上层已过滤本地目录不再包含的天体。
   * @param id 天体标识。
   * @returns 显示在回望中的名称。
   */
  const name = (id) => bodyById.get(id).name
  // 先复制再逆序，避免改变写入本地存储的顺序。
  // 摘要和收尾的粒子层共用同一份倒序列表，旧版浏览器无需 findLast。
  const newestFirst = log.slice().reverse()
  /**
   * 从末尾寻找指定类型的最后一次操作。
   * 缺少某类足迹时省略相应的回望片段。
   * @param type 要查找的足迹类别。
   * @returns 最新记录或空值。
   */
  const latest = (type) => newestFirst.find((e) => e[0] === type)
  const special = latest('view'),
    pair = latest('pair'),
    task = latest('task'),
    scale = latest('scale')
  const body = newestFirst.find((e) => e[0] === 'body' && !pair?.slice(1, 3).includes(e[1])) ?? latest('body')
  if (special) words.push(special[1] === 'saturn' ? '从土星环下回望了地球' : '观察了月球的自转')
  else if (body) words.push('观察了' + name(body[1]))
  else if (scale) words.push('把视野调到了' + scaleById.get(scale[1]).name)
  if (pair && pair[1] !== pair[2]) words.push('比较了' + name(pair[1]) + '和' + name(pair[2]) + '的' + measures[pair[3]])
  if (task) words.push('回顾了 ' + missions[task[1]].year + ' 年的「' + missions[task[1]].name + '」')
  /**
   * 按展示优先级补齐回望画面中的天体。
   * 只保留三个不同的有效编号，忽略无对应天体的尺度。
   * @param id 天体标识。
   */
  const add = (id) => {
    if (bodyById.has(id) && !seen.includes(id) && seen.length < 3) seen.push(id)
  }
  if (special) add(special[1])
  if (pair) {
    add(pair[1])
    add(pair[2])
  }
  for (const [type, id] of newestFirst) if (['body', 'view', 'scale'].includes(type)) add(id)
  return {
    /** 最多三个不重复的主体，交给收尾粒子层。 */
    ids: seen,
    /** 供辅助阅读使用的本次浏览摘要。 */
    text: words.length ? '这一次，你' + words.join('，') + '。欢迎回来。' : '',
  }
}
