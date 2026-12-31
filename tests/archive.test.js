// 使用 Node 内置测试运行器，不依赖浏览器、网络或额外测试包。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bodies, missions, hosts, satelliteScenes, solar } from '../src/data/index.js'
import { factor, measurement, observations } from '../src/data/observations.js'
import { comparisonLayout } from '../src/utils/comparisonLayout.js'
import { cosmicWeb } from '../src/rendering/universe/scaleModels.js'
import { layers } from '../src/rendering/planets/earthCutaway.js'

test('档案编号唯一，观测文字完整，卫星和航天节点能回到已有档案', () => {
  const ids = new Set(bodies.map((b) => b.id))
  assert.equal(ids.size, bodies.length)
  for (const b of bodies) {
    assert.ok(observations[b.id])
    assert.ok(measurement(b, 'radius') > 0)
    if (b.type !== '卫星') continue
    assert.equal(satelliteScenes[hosts[b.id]].id, b.id)
    assert.ok(solar.some((parent) => parent.id === hosts[b.id]))
    assert.ok(b.period > 0 && b.mass > 0 && b.gravity > 0)
  }
  for (const [i, m] of missions.entries()) {
    assert.equal(m.id, i)
    assert.ok(!m.body || ids.has(m.body))
    assert.ok(!i || m.year >= missions[i - 1].year)
    assert.ok(new URL(m.source).protocol === 'https:')
  }
})

test('星系与微小卫星的单位、极端比值和倒数不会丢失数量级', () => {
  const size = (id) =>
    measurement(
      bodies.find((b) => b.id === id),
      'radius',
    )
  assert.equal(size('andromeda') / size('milky-way'), 2)
  assert.equal(factor(1.87e-11), '1.87·10⁻¹¹')
  assert.equal(factor(size('saturn') / size('mars')), '17.2')
  assert.equal(factor(size('mars') / size('saturn')), '0.0582')
  assert.equal(factor(0), '—')
})

test('逐对检查初始布局、单边替换时的锚点与线性半径比例', () => {
  function check(pair, layout) {
    for (const [i, frame] of layout.frames.entries()) {
      assert.equal(frame.id, pair[i].id)
      assert.ok(frame.size > 0 && frame.size <= 1 && frame.zoom > 0)
    }
    if (!layout.proportional) return
    const [left, right] = layout.frames.map((frame) => frame.zoom * frame.size)
    const [a, b] = pair.map((body) => measurement(body, 'radius'))
    assert.ok(Math.abs(left / right - a / b) < 1e-8)
  }
  for (const left of bodies)
    for (const right of bodies) {
      for (const metric of ['radius', 'mass', 'gravity', 'period']) {
        const pair = [left, right]
        const layout = comparisonLayout(pair, metric)
        check(pair, layout)
        for (const slot of [0, 1])
          for (const candidate of bodies) {
            const next = pair.slice()
            next[1 - slot] = candidate
            const frame = layout.frames[slot]
            const key = next.every((body) => measurement(body, metric) > 0) ? metric : 'radius'
            const changed = comparisonLayout(next, key, { slot, frame })
            assert.equal(changed.frames[slot], frame)
            check(next, changed)
          }
      }
    }
})

test('剖面由外至内缩小，宇宙网的所有三维粒子坐标均有效', () => {
  assert.equal(layers.length, 4)
  layers.forEach((layer, i) => assert.ok(layer.radius > 0 && (!i || layer.radius < layers[i - 1].radius)))
  let seed = 23,
    total = 0
  cosmicWeb(
    () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
    9000,
    (x, y, z) => {
      assert.ok([x, y, z].every(Number.isFinite))
      total++
    },
  )
  assert.equal(total, 9000)
})
