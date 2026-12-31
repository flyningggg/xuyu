/**
 * 档案与比较共用的数字格式。
 * 缺失值保留独立显示，避免在资料不足时给出错误的零值。
 * 输出仅用于界面文字，不能回流到物理量计算。
 * @module utils/numbers
 * @see [measurements.js](./measurements.js) 调用入口 · fmt、sci
 * @see [SolarView.vue](../views/SolarView.vue) 调用入口 · fmt
 */
/**
 * 按数值量级分配小数位数。
 * 较小的卫星参数保留更多位，缺失值与真实零值分开显示。
 * @param value 参与换算的原始数值。
 * @returns 中文区域格式的数字文本。
 * @example 未知数据采用占位符
 *   fmt(null)
 *   // → "—"
 * @example 零是有效测量值
 *   fmt(0)
 *   // → "0"
 * @example 半径显示千位分隔符
 *   fmt(6371)
 *   // → "6,371"
 * @example 极小量保留额外精度
 *   fmt(0.0123456)
 *   // → "0.01235"
 */
export const fmt = (value) =>
  value == null
    ? '—'
    : new Intl.NumberFormat('zh-CN', { maximumFractionDigits: Math.abs(value) < 0.1 ? 5 : Math.abs(value) < 2 ? 4 : 2 }).format(
        value,
      )
/**
 * 给质量等大数生成科学记数法中间表示。
 * 指数暂时保留脱字符，后续可按页面需求转为上标。
 * @param value 参与换算的原始数值。
 * @returns 包含乘号的数字文本或缺省符。
 * @example 地球质量使用两位小数
 *   sci(5.972e24)
 *   // → "5.97 × 10^24"
 * @example 保留科学计数法中的零
 *   sci(0)
 *   // → "0.00 × 10^0"
 * @example 资料缺失时避免计算指数
 *   sci(null)
 *   // → "—"
 */
export const sci = (value) => (value == null ? '—' : value.toExponential(2).replace('e+', ' × 10^'))
