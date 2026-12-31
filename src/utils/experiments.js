/**
 * 实验中使用的简化物理模型。
 * 距离、重力和时间保持各自单位，只有投影函数才换成像素。
 * 忽略大气阻力或使用圆轨道等近似只用于对应的演示。
 * @module utils/experiments
 * @see [ScaleView.vue](../views/ScaleView.vue) 调用入口 · sunlight
 * @see [GravityLab.vue](../components/astronomy/GravityLab.vue) 调用入口 · jump
 * @see [MoonLab.vue](../components/astronomy/MoonLab.vue) 调用入口 · lunarPose
 * @see [experiments.test.js](../../tests/experiments.test.js) 回归用例 · jump、lunarPose、solarSizes
 */
// 以地球上起跳高度 0.5 m 确定统一初速。局部匀强重力场，忽略空气阻力。
const speed = Math.sqrt(9.81)
/**
 * 求相同起跳初速下的竖直上抛轨迹。
 * 起跳前和落地后高度固定为零，两个对象可以共用同一时钟。
 * @param gravity 当地重力加速度，单位米每二次方秒。
 * @returns 最高点、飞行秒数及任意时刻的高度函数。
 * @example 地球上的基准高度，单位米
 *   jump(9.81).apex
 *   // → 0.5
 * @example 月面沿用相同初速
 *   jump(1.62).apex
 *   // ≈ 3.027778
 * @example 月面从离地到落地的秒数
 *   jump(1.62).duration
 *   // ≈ 3.86678
 */
export function jump(gravity) {
  const duration = (2 * speed) / gravity
  return {
    /** 最高点相对地面的高度，单位米。 */
    apex: (speed * speed) / (2 * gravity),
    /** 返回地面的总用时，单位秒。 */
    duration,
    /** 在同一个时间点查询高度，超出飞行区间返回零。 */
    height: (t) => (t <= 0 || t >= duration ? 0 : t * (speed - (gravity * t) / 2)),
  }
}

export const auKm = 149597870.7
/**
 * 将天体半径和轨道半长轴按同一比例投影。
 * 先把天文单位换算为千米，太阳缺省的轨道半径按零处理。
 * @param body 原始天体记录。
 * @param outerOrbit 用作外边界的日心距离，单位 AU。
 * @param extent 外边界在屏幕上的半径。
 * @returns 轨道半径与星球半径的像素值。
 * @example 以一百像素表示一个天文单位
 *   solarSizes({"au": 1, "radius": 6371}, 1, 100).axis
 *   // → 100
 * @example 同一比例下地球远小于一个像素
 *   solarSizes({"au": 1, "radius": 6371}, 1, 100).radius
 *   // ≈ 0.004259
 * @example 太阳位于原点，无需填写轨道半径
 *   solarSizes({"radius": 695700}, 30, 450).axis
 *   // → 0
 */
export function solarSizes(body, outerOrbit, extent) {
  const px = extent / (outerOrbit * auKm)
  return {
    /** 从太阳到轨道中心线的投影距离。 */
    axis: (body.au ?? 0) * auKm * px,
    /** 实际星球半径按同一比例换算出的像素数。 */
    radius: body.radius * px,
  }
}

/**
 * 圆轨道俯视模型。月面相对地球的转角等于自转角减去公转角。
 * 在俯视圆轨道上计算月心及月面标记。
 * 画布纵轴向下，正弦分量需要匹配屏幕坐标的方向。
 * @param fraction 已走过的公转周期比例。
 * @param speed 自转与公转的角速度之比。
 * @returns 月心、标记方向和相对地球的转角。
 * @example 同步自转一周后月面朝向不变
 *   lunarPose(1, 1).face
 *   // → 0
 * @example 关闭自转后半周可见另一面
 *   lunarPose(0.5, 0).face
 *   // ≈ -3.141593
 * @example 双倍自转在四分之一周时超前九十度
 *   lunarPose(0.25, 2).face
 *   // ≈ 1.570796
 * @example 俯视画布上方对应负的纵坐标
 *   lunarPose(0.25, 1).y
 *   // → -1
 */
export function lunarPose(fraction, speed) {
  const orbit = fraction * Math.PI * 2
  const spin = orbit * speed
  return {
    /** 以地球为原点的月心横坐标。 */
    x: Math.cos(orbit),
    /** 屏幕纵轴向下，因此与标准正弦方向相反。 */
    y: -Math.sin(orbit),
    /** 月面标记相对月心的水平偏移。 */
    markX: -Math.cos(spin),
    /** 月面标记相对月心的垂直偏移。 */
    markY: Math.sin(spin),
    /** 相对地球转过的弧度，同步自转时恒为零。 */
    face: spin - orbit,
  }
}

/**
 * 根据日心距离计算单程光行时间。
 * 按真空光速换算并取整到秒，超过一小时改用时分显示。
 * @param au 光传播的距离，单位 AU。
 * @returns 带中文时间单位的文本。
 * @example 日地之间的单程光行时间
 *   sunlight(1)
 *   // → "8 分 19 秒"
 * @example 火星轨道的近似值
 *   sunlight(1.524)
 *   // → "12 分 40 秒"
 * @example 海王星距离改用时分显示
 *   sunlight(30.07)
 *   // → "4 小时 10 分"
 */
export function sunlight(au) {
  const s = Math.round((au * auKm) / 299792.458)
  return s >= 3600
    ? Math.floor(s / 3600) + ' 小时 ' + Math.round((s % 3600) / 60) + ' 分'
    : Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒'
}
