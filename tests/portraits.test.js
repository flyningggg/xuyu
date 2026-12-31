import test from 'node:test'
import assert from 'node:assert/strict'
import { bodies } from '../src/data/index.js'
import { portraitPose, ringTilt } from '../src/rendering/planets/archivePortrait.js'
import { hasPlanetMaterial } from '../src/rendering/planets/planetMaterial.js'

const screens = [
  [320, 481],
  [375, 757],
  [720, 800],
  [752, 875],
  [1333, 864],
  [1672, 864],
  [2300, 900],
]

test('全部档案从特写连续拉远，完整视图给数据留出位置', () => {
  for (const { id } of bodies)
    for (const [w, h] of screens) {
      const first = portraitPose(id, w, h, 1)
      assert.equal(hasPlanetMaterial(id), !first.wide)
      let previous = first
      for (let step = 1; step <= 100; step++) {
        const frame = portraitPose(id, w, h, 1 - step / 100)
        assert.ok(frame.radius > 0 && frame.radius <= previous.radius)
        assert.ok(Math.abs(frame.radius - previous.radius) < 0.035 * first.radius)
        previous = frame
      }
      const { cx, cy, radius } = previous
      const reach = id === 'saturn' ? radius * 2.25 : radius
      assert.ok(cx - reach >= (w <= 740 ? 0 : 0.45 * w), id)
      assert.ok(cx + reach <= w && cy - radius >= 0 && cy + radius < h, id)
    }
})

test('土星在大倾角下保留可见环缝，拉远时星环先退出参数区', () => {
  for (let i = 0; i <= 12; i++) {
    const pitch = (i - 6) / 10
    assert.ok(ringTilt('saturn', 1, pitch, false) < 0.16)
    assert.ok(ringTilt('saturn', 1, pitch, true) >= 0.04)
    assert.ok(ringTilt('saturn', 0, pitch, true) === ringTilt('saturn', 0, pitch, false))
  }
  for (const [w, h] of screens.filter(([w]) => w > 740)) {
    const { cx, radius } = portraitPose('saturn', w, h, 0.5)
    assert.ok(cx - radius * 2.25 > 0.46 * w)
  }
})
