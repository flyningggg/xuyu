/**
 * 天体特征与比较时使用的测量口径。
 * 可见星盘用光年记录直径，参与计算时换算成千米半径。
 * 说明与形态参数以稳定的英文编号关联，无需依赖中文名称。
 * @module data/observations
 * @see [useComparison.js](../composables/useComparison.js) 调用入口 · disks、factor、measurement
 * @see [useDetail.js](../composables/useDetail.js) 调用入口 · disks
 * @see [useBodyFlights.js](../transitions/useBodyFlights.js) 调用入口 · disks
 * @see [archive.test.js](../../tests/archive.test.js) 回归用例 · factor、measurement、observations
 */
// 每段说明对应粒子模型实际表现的特征。天体类型不同，详情页的测量口径也不同。
export const observations = {
  sun: '肉眼可见的太阳表面叫光球层。',
  mercury: '水星几乎没有大气，古老的撞击坑至今清晰可见。',
  venus: '浓厚的二氧化碳大气让金星表面比水星更热。',
  earth: '海洋覆盖了约七成地表。',
  mars: '氧化铁让地表呈红褐色。两极的白色极冠由水冰和二氧化碳冰组成。',
  jupiter: '南半球的大红斑是一场巨型风暴。',
  saturn: '土星环由无数冰粒组成。A 环和 B 环之间的暗带叫卡西尼环缝。',
  uranus: '天王星的自转轴倾角约为 98°，几乎侧躺在轨道平面上。',
  neptune: '大气中的甲烷吸收红光，海王星因此呈淡蓝色。',
  moon: '深色的月海是古老的熔岩平原。',
  phobos: '火卫一绕火星一圈不到八小时，比火星自转一圈还快。',
  europa: '红褐色的裂纹横贯冰原，冰壳下可能有一片液态海洋。',
  titan: '土卫六也会下雨，河流和湖泊里流动的是液态甲烷和乙烷。',
  miranda: '旅行者二号拍下了彼此交错的山脊、峡谷和撞击坑。',
  triton: '海卫一的公转方向与海王星的自转方向相反。',
  'milky-way': '夜空中的银河，是我们从星盘内部看到的景象。',
  andromeda: '今天抵达地球的星光，约在 250 万年前离开仙女座星系。',
}

// 以可见星盘估算线性尺寸，避开把星系暗物质晕和行星表面混作同一边界。
export const disks = {
  'milky-way': { diameter: 100000, type: '棒旋星系', offset: 26000, label: '太阳距银心' },
  andromeda: { diameter: 200000, type: '旋涡星系', offset: 2500000, label: '距地球' },
}
export const lightYearKm = 9.46073e12

/**
 * 取得可直接参与比例计算的物理量。
 * 星盘直径需要先折半再统一到千米，常规行星已采用千米。
 * @param body 原始天体记录。
 * @param key 要显示的物理量键名。
 * @returns 指定物理量，缺失时保留原来的空值。
 * @example 计算时使用千米作为统一长度
 *   measurement({"id": "earth", "radius": 6371}, "radius")
 *   // → 6371
 * @example 星系直径先减半再由光年换成千米
 *   measurement({"id": "milky-way"}, "radius")
 *   // → 473036500000000000
 * @example 重力数值不参与长度换算
 *   measurement({"id": "earth", "gravity": 9.81}, "gravity")
 *   // → 9.81
 */
export function measurement(body, key) {
  if (key === 'radius' && disks[body.id]) return (disks[body.id].diameter * lightYearKm) / 2
  return body[key]
}

/**
 * 从小量级切换到科学记数法，保留比值方向，避免 0.00× 和过长的小数。
 * 将带符号的十进制指数换成上标。
 * 保留负号，避免颠倒小于一的比值方向。
 * @param exponent 需要显示的有符号指数。
 * @returns 可在普通文本节点内显示的指数。
 * @example 负指数需要真正的上标负号
 *   superscript(-12)
 *   // → "⁻¹²"
 * @example 宇宙尺度的正指数
 *   superscript(24)
 *   // → "²⁴"
 * @example 十的零次方
 *   superscript(0)
 *   // → "⁰"
 */
export const superscript = (exponent) =>
  String(exponent).replace(/[-0-9]/g, (char) => (char === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(char)]))
/**
 * 为比较倍数选择适当的有效位和记数法。
 * 数量级相距很远时改用科学记数法，缺失数据输出破折号。
 * @param value 参与换算的原始数值。
 * @returns 不带倍率符号的文本。
 * @example 不足百分之一时使用负指数
 *   factor(0.000273)
 *   // → "2.73·10⁻⁴"
 * @example 一般倍数保留三位有效数字
 *   factor(1.23456)
 *   // → "1.23"
 * @example 跨过千倍时切换格式
 *   factor(1000)
 *   // → "1·10³"
 * @example 零不能作为有效的物理比值
 *   factor(0)
 *   // → "—"
 */
export function factor(value) {
  if (!(value > 0)) return '—'
  if (value < 0.01 || value >= 1000) {
    const [mantissa, exponent] = value.toExponential(2).split('e')
    return Number(mantissa) + '·10' + superscript(Number(exponent))
  }
  return String(Number(value.toPrecision(3)))
}
