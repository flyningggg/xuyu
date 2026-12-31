import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localGeometry } from '../src/rendering/universe/scaleModels.js'
import { scaleLayers } from '../src/transitions/scaleMotion.js'
import { drawScaleVista } from '../src/rendering/universe/scaleVista.js'
import { guidePosition, drawScaleGuide, lunarGuide } from '../src/rendering/universe/scaleGuide.js'
import { bodies } from '../src/data/index.js'

function surface() {
  const noop = () => {}
  return new Proxy(
    { createRadialGradient: () => ({ addColorStop: noop }) },
    {
      get: (target, key) => target[key] ?? noop,
    },
  )
}

test('七个尺度站点的金色标记，都指向当前视野中包含地球的天体或星系群', () => {
  for (const [w, h] of [
    [342, 245],
    [820, 510],
  ]) {
    for (const rotation of [-1.2, 0.55, 1.2]) {
      for (const [level, label] of ['地球', '地球', '地球', '太阳', '太阳', '银河系', '本星系群'].entries()) {
        const { sky, group, web } = scaleLayers(level)
        const view = drawScaleVista(surface(), w, h, sky, { rotation, group, web })
        const local = level < 3 ? localGeometry(level, w, h, rotation, 0.24) : null
        const { x, y, name } = guidePosition(level, w, h, local, view)
        assert.equal(name, label)
        assert.ok(x > 0 && x < w && y > 0 && y < h)
        if (level < 3) assert.ok(Math.hypot(x - local.earth.x, y - local.earth.y) < 1.01 * local.earth.radius)
        else if (level <= 4) assert.ok(Math.hypot(x - view.sunX, y - view.sunY) < 1e-6)
        else if (level === 5) assert.ok(Math.hypot(x - view.centerX, y - view.centerY) < 1e-6)
        else assert.deepEqual([x, y], [w / 2, h / 2])
      }
    }
  }
})

test('地月距离示意与地球直径、月球平均轨道半径相符，离开该段后隐去', () => {
  const ctx = surface(),
    w = 620,
    h = 420
  const count = Math.round(384400 / (2 * bodies.find((b) => b.id === 'earth').radius))
  for (const [level, expected] of [
    [0, 0],
    [1, count],
    [2, 0],
  ]) {
    let dots = 0
    ctx.arc = () => {
      if (ctx.fillStyle === '#5582be') dots++
    }
    drawScaleGuide(ctx, w, h, level, localGeometry(level, w, h, 0, 0), null, 1)
    assert.equal(dots, expected)
  }
})

test('地球与太阳标记在两种坐标系交接时位置连续', () => {
  const w = 812,
    h = 410
  const position = (l) =>
    guidePosition(l, w, h, l < 2.93 ? localGeometry(l, w, h, 1.1, 0.1) : null, {
      sunX: 0.49 * w,
      sunY: 0.53 * h,
      shrink: 1,
      centerX: 0,
      centerY: 0,
    })
  for (const l of [2.08, 2.32, 2.56, 2.6, 2.93]) {
    const a = position(l - 0.0001),
      b = position(l + 0.0001)
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.5)
  }
})

test('月球在不同尺寸和最大俯仰角下不遮挡地月刻度', () => {
  for (const [w, h] of [
    [280, 120],
    [350, 290],
    [450, 245],
    [820, 525],
    [1340, 470],
  ]) {
    for (const pitch of [-0.6, 0.6])
      for (let i = 0; i < 100; i++) {
        const { moon } = localGeometry(1, w, h, (Math.PI * i) / 50, pitch)
        assert.ok(moon.y + moon.radius + Math.min(6, w * 0.011) < lunarGuide(1, h).y)
      }
  }
})
