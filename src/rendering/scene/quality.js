/**
 * 根据实际绘制开销调节采样，与屏幕刷新率和用户主动暂停无关。
 * 每个活动画布独立统计。小图的低开销不能抬高主画面的预算。
 * @module rendering/scene/quality
 * @see [useParticleScene.js](../../composables/useParticleScene.js) 调用入口 · createQuality
 * @see [polish.test.js](../../../tests/polish.test.js) 回归用例 · createQuality
 */
// density 是对稳定粒子序列的取样比例，maxSurface 限制表面缓存的边长。
// 这两项不改变天体在屏幕上的半径，点击命中范围也无需跟随档位计算。
const levels = [
  { density: 1, maxSurface: 960 },
  { density: 0.8, maxSurface: 576 },
  { density: 0.62, maxSurface: 368 },
]

// 达到慢帧阈值后才降档，恢复需要更长的连续余量，避免来回闪烁。
// 第一次编译纹理、窗口重排和标签页切回造成的尖峰不会单独改变精度。
export function createQuality() {
  let level = 0,
    slow = 0,
    fast = 0
  // 刚恢复绘制时清掉旧样本，保留离开前已经达到的画质。
  function reset() {
    slow = 0
    fast = 0
  }
  /**
   * 只在真正绘制一帧之后采样。
   * @param cost 从进入绘制分支到完成该分支所用的毫秒数。
   */
  function sample(cost) {
    slow = cost > 22 ? slow + 1 : 0
    fast = cost < 10 ? fast + 1 : 0
    if (slow >= 12 && level < levels.length - 1) {
      level++
      reset()
    } else if (fast >= 120 && level > 0) {
      level--
      reset()
    }
  }
  // 缓慢改变星点总量，按固定顺序截取，保证保留下来的粒子不换位置。
  let density = 1
  function advance() {
    const difference = levels[level].density - density
    density += Math.sign(difference) * Math.min(Math.abs(difference), 0.01)
    return density
  }
  return {
    /** 放弃上一轮连续采样。 */
    reset,
    /** 依据绘制耗时决定目标档位。 */
    sample,
    /** 每个绘制帧只推进一次，让同一帧内各层共用密度。 */
    advance,
    get maxSurface() {
      return levels[level].maxSurface
    },
  }
}
