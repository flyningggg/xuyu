/**
 * 手势结束后的惯性积分。
 * 采样值使用相机角度，帧间隔使用真实毫秒。
 * 每台相机在切换目标时清空上一段的速度记录。
 * @module utils/dragMomentum
 * @see [useSceneControls.js](../composables/useSceneControls.js) 调用入口 · dragMomentum
 * @see [materials.test.js](../../tests/materials.test.js) 回归用例 · dragMomentum
 */
/**
 * 建立只属于本次拖动的采样队列。
 * 速度按真实毫秒积分，不随太阳系倍速一起变化。
 * @returns 记录、释放、推进和清零四个动作。
 */
export function dragMomentum() {
  const samples = []
  let velocityX = 0,
    velocityY = 0,
    decayTime = 310,
    last = 0
  /**
   * 丢弃未释放的样本和两个方向的残余速度。
   * 下一次按下从新的相机姿态起算。
   */
  function stop() {
    samples.length = 0
    velocityX = velocityY = 0
  }
  /**
   * 在短时间窗口内记录实际转角。
   * 丢弃时间倒退的事件，至少留下两个样本供估计斜率。
   * @param x 已应用转角限制的水平角。
   * @param y 已应用转角限制的俯仰角。
   * @param time 与帧循环同源的毫秒时间戳。
   */
  function sample(x, y, time) {
    if (samples.length && time < samples[samples.length - 1].time) return
    samples.push({ x, y, time })
    while (samples.length > 2 && samples[1].time <= time - 86) samples.shift()
  }
  /**
   * 根据最后一段角位移估算松手速度。
   * 短暂停留会削弱惯性，停住再放手时完全取消滑行。
   * @param time 与帧循环同源的毫秒时间戳。
   */
  function release(time) {
    if (samples.length < 2) return stop()
    const first = samples[0],
      end = samples[samples.length - 1]
    const delay = Math.max(0, time - end.time)
    const dt = Math.max(16, end.time - first.time)
    stop()
    if (delay >= 100 || dt > 210) return
    const dx = end.x - first.x,
      dy = end.y - first.y
    const speed = Math.hypot(dx, dy) / dt
    if (speed < 0.00012) return
    // 轻拨在较短时间内收住，快速扫动沿原方向多走一段。
    // 高速段采用平滑限幅，避免不同力度的手势都在同一速度上截断。
    const capped = speed <= 0.002 ? speed : 0.002 + 0.0012 * Math.tanh((speed - 0.002) / 0.0012)
    const releaseRatio = (1 - delay / 100) ** 2
    decayTime = 180 + 160 * Math.min(1, (capped * releaseRatio) / 0.0025)
    const gain = ((capped / speed) * releaseRatio) / dt
    velocityX = dx * gain
    velocityY = dy * gain
    last = time
  }
  /**
   * 积分指数衰减后的角速度得到本帧位移。
   * 帧间隔过长通常意味着标签页切换，直接停住避免视野跳跃。
   * @param time 与帧循环同源的毫秒时间戳。
   * @returns 横纵角增量，静止时为空。
   */
  function step(time) {
    if (!velocityX && !velocityY) return null
    const elapsed = time - last
    if (elapsed <= 0) return null
    if (elapsed > 220) {
      stop()
      return null
    }
    last = time
    const decay = Math.exp(-elapsed / decayTime)
    const distance = decayTime * (1 - decay)
    const delta = { x: velocityX * distance, y: velocityY * distance }
    velocityX *= decay
    velocityY *= decay
    if (Math.hypot(velocityX, velocityY) < 0.000018) stop()
    return delta
  }
  return {
    /** 在焦点改变时丢弃上一手势的速度与采样。 */
    stop,
    /** 输入带时间戳的相机角度。 */
    sample,
    /** 用松开之前的轨迹估算惯性速度。 */
    release,
    /** 提取此帧需要累加的角位移，停止后为空。 */
    step,
  }
}
