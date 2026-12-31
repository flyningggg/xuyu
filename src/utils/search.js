/**
 * 两个搜索入口共用天体名、英文名及别名。
 * 关键词独立保存，防止把相邻两个别名的首尾拼成新的命中词。
 * @module utils/search
 * @see [useArchive.js](../composables/useArchive.js) 调用入口 · filterBodies
 * @see [QuickFind.vue](../components/common/QuickFind.vue) 调用入口 · normalize、bodyTerms、rankMatch
 * @see [polish.test.js](../../tests/polish.test.js) 回归用例 · bodyTerms、filterBodies、normalize
 */
const aliases = {
  moon: ['月亮', '潮汐锁定实验', '月球自转', '同步自转'],
  saturn: ['卡西尼号', '从土星回望地球', '从这里看地球'],
  sun: ['日'],
  titan: ['泰坦'],
  andromeda: ['M31'],
  'milky-way': ['银河'],
}

// 兼容全角输入、英文大小写、星表编号及日期中的分隔符。
/**
 * @example 全角编号与半角检索词对齐
 *   normalize("Ｍ３１")
 *   // → "m31"
 * @example 忽略中英文间的空格与大小写
 *   normalize(" Milky Way ")
 *   // → "milkyway"
 * @example 统一长短连接号
 *   normalize("Tianwen–2")
 *   // → "tianwen2"
 * @example 保留中文名称中的数字
 *   normalize("嫦娥·四号")
 *   // → "嫦娥四号"
 */
export const normalize = (text) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·.\-‐‑–—]/gu, '')

/**
 * 收集同一天体可用的检索名称。原始资料保留标点和大小写供界面显示。
 * @param body 含有唯一编号及中英文名的天体记录。
 * @returns 首项始终是中文标题，后续项目用于辅助命中。
 * @example 档案名称和常用译名共同参与匹配
 *   bodyTerms({"id": "titan", "name": "土卫六", "en": "Titan"})
 *   // → ["土卫六","Titan","泰坦"]
 * @example 没有别名时只保留中英文标题
 *   bodyTerms({"id": "mars", "name": "火星", "en": "Mars"})
 *   // → ["火星","Mars"]
 */
export function bodyTerms(body) {
  return [body.name, body.en, ...(aliases[body.id] ?? [])]
}

// 档案按原目录顺序过滤，全站搜索再按名称、片段、别名排序。
// 单独抽取匹配等级，避免两个入口分别维护关键词及标点规则。
/**
 * 先比较中文标题，英文名和别名共享辅助匹配优先级。
 * @param terms 同一天体或事件的独立检索词。
 * @param normalizedQuery 经 normalize 处理的查询字符串。
 * @returns 数值越小越优先，三表示未命中。
 * @example 中文全称优先
 *   rankMatch(["土卫六", "Titan", "泰坦"], "土卫六")
 *   // → 0
 * @example 中文标题的一部分
 *   rankMatch(["土卫六", "Titan", "泰坦"], "土卫")
 *   // → 1
 * @example 别名命中时仍保留该结果
 *   rankMatch(["土卫六", "Titan", "泰坦"], "泰坦")
 *   // → 2
 * @example 无关名称由列表排除
 *   rankMatch(["土卫六", "Titan", "泰坦"], "火星")
 *   // → 3
 */
export function rankMatch(terms, normalizedQuery) {
  const [name, ...others] = terms.map(normalize)
  if (name === normalizedQuery) return 0
  if (name.includes(normalizedQuery)) return 1
  return others.some((word) => word.includes(normalizedQuery)) ? 2 : 3
}

/**
 * 在分类范围内按别名和正式名称筛选，维持档案原有顺序。
 * @param bodies 完整档案列表。
 * @param category 中文分类标签，选择全部时不限制类型。
 * @param query 输入框的原始内容，空字符串只进行分类筛选。
 * @returns 满足两个条件的原始天体记录。
 * @example 用别名定位到卫星
 *   filterBodies([{"id": "moon", "name": "月球", "en": "Moon", "type": "卫星"}], "全部", "月亮").length
 *   // → 1
 * @example 关键词不会越过分类限制
 *   filterBodies([{"id": "moon", "name": "月球", "en": "Moon", "type": "卫星"}], "行星", "月球").length
 *   // → 0
 * @example 清除关键词后仍保留分类
 *   filterBodies([{"type": "卫星"}, {"type": "行星"}], "卫星", "")
 *   // → [{"type":"卫星"}]
 */
export function filterBodies(bodies, category, query) {
  const normalized = normalize(query)
  return bodies.filter(
    (body) => (category === '全部' || body.type === category) && (!normalized || rankMatch(bodyTerms(body), normalized) < 3),
  )
}
