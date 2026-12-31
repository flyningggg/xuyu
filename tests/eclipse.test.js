import test from 'node:test'
import assert from 'node:assert/strict'
import { guidePoint, occlusion, projection, respiration } from '../src/rendering/particles/eclipse.js'

test('星尘和亮边错开呼吸，周期首尾的位置与速度连续', () => {
  const peak = { inner: 0, outer: 0, glow: 0 }
  for (let i = 0; i < 880; i++) {
    const t = i * 0.01,
      now = respiration(t),
      next = respiration(t + 8.8)
    for (const key of Object.keys(peak)) {
      assert.ok(now[key] >= 0 && now[key] <= 1)
      assert.ok(Math.abs(now[key] - next[key]) < 1e-10)
      if (now[key] > respiration(peak[key])[key]) peak[key] = t
    }
  }
  assert.ok(peak.inner < peak.outer && peak.outer < peak.glow)
  for (const key of Object.keys(peak)) {
    const a = respiration(8.8)[key] - respiration(8.799)[key]
    const b = respiration(0.001)[key] - respiration(0)[key]
    assert.ok(Math.abs(a - b) < 1e-6)
  }
})

test('呼吸只牵动环带和光晕，拖动和缩放后暗面半径仍稳定', () => {
  for (const radius of [100, 210, 320]) {
    for (const pitch of [-0.6, 0, 0.6]) {
      const diameters = new Set(),
        sizes = []
      for (let i = 0; i <= 88; i++) {
        const pose = projection(radius, pitch, i / 10)
        diameters.add(occlusion(radius, 1, pitch, pose.breath, 0, 0).face)
        sizes.push(pose.size)
        assert.ok(pose.flatten > 0 && pose.flatten < 1)
      }
      assert.equal(diameters.size, 1)
      assert.ok(Math.max(...sizes) - Math.min(...sizes) > 0.06 * radius)
    }
  }
})

test('亮边随遮挡缩小回到太阳中心，反向滚动沿原路径还原', () => {
  for (const t of [0, 4, 9]) {
    let prev = Infinity
    for (let i = 0; i <= 66; i++) {
      const pose = occlusion(233, 0.55, 0, respiration(t), i / 100, 0)
      assert.ok(pose.face <= prev)
      prev = pose.face
      if (i >= 60) assert.equal(Math.hypot(pose.lightX, pose.lightY), 0)
    }
  }
})

test('观测记录沿倾斜的轨道运动，保留地球周围的留白', () => {
  for (let i = 0; i < 88; i++) {
    const pose = projection(120, 0, i / 10, 1)
    for (const phase of [-1, 2.48, 0.16]) {
      const { x, y } = guidePoint(pose, phase)
      assert.ok(Math.hypot(x, y) > 120 * 0.74)
      assert.ok(Math.abs(x) < 120 * 1.45)
      assert.ok(Math.abs(y) < 120 * 0.94)
    }
  }
})
