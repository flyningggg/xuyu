import test from 'node:test'
import assert from 'node:assert/strict'
import { dragMomentum } from '../src/utils/dragMomentum.js'
import { localLighting, planetShadow, ringPlane, ringShadow } from '../src/rendering/planets/archivePortrait.js'
import { captureParticles } from '../src/rendering/particles/particleMorph.js'
import { drawPlanet } from '../src/rendering/planets/planetMaterial.js'
import { paintDisk } from '../src/rendering/universe/scaleVista.js'
import { bodies } from '../src/data/index.js'
import { rockMesh } from '../src/rendering/planets/rockMesh.js'

function fling(delay = 0) {
  const motion = dragMomentum()
  for (let i = 0; i <= 4; i++) motion.sample(i * 0.04, -i * 0.01, i * 20)
  motion.release(80 + delay)
  return motion
}

test('惯性按时间衰减，在不同刷新率下没有反方向回弹', () => {
  function distance(dt) {
    const motion = fling()
    let total = 0,
      last = Infinity
    for (let t = dt; t <= 960; t += dt) {
      const step = motion.step(80 + t)
      assert.ok(step.x > 0 && step.x < last && step.y < 0)
      last = step.x
      total += step.x
    }
    return total
  }
  assert.ok(Math.abs(distance(8) - distance(32)) < 1e-8)
  assert.ok(distance(16) > 0.5 && distance(16) < 0.62)
})

test('松手前停住、再次抓取和长时间离开页面都能停止惯性', () => {
  const motion = fling()
  motion.stop()
  assert.equal(motion.step(100), null)
  assert.equal(fling(110).step(206), null)
  assert.equal(fling().step(500), null)
  assert.ok(fling(50).step(146).x < fling().step(96).x)
})

test('星环与行星互投阴影，方向由光源和倾角决定，环缝能透光', () => {
  const light = localLighting('saturn', 0, { x: -1, y: 0, z: 0 })
  assert.equal(planetShadow(-1.7, 0, 0, light), 0)
  assert.equal(planetShadow(1.7, 0, 0, light), 1)
  assert.equal(planetShadow(1.7, 0.8, 0.8, light), 0)
  for (const id of ['saturn', 'uranus']) {
    const plane = ringPlane(id, 0, 0)
    const dark = ringShadow(0, 0.6, 0.8, plane, { x: 0, y: 0, z: 1 })
    const at = (r) => ringShadow(0, r * plane.tilt, 0.8, plane, { x: 0, y: 0, z: 1 })
    assert.ok(Number.isFinite(dark))
    assert.ok(at(1.54) > 0.28)
    assert.ok(at(1.94) < 0.1)
    assert.equal(ringShadow(0, 1.54 * plane.tilt, 0.8, plane, { x: 0, y: 0, z: -1 }), 0)
  }
})

test('不规则天体转动时保持轮廓内部连续，所有投影坐标有效', () => {
  const n = 144,
    depth = new Float32Array(n * n),
    uv = new Int32Array(n * n)
  for (const id of ['ho3', 'phobos'])
    for (const angle of [0, 0.91, 1.5, 3.14, 5.3]) {
      rockMesh(id)(n, angle, -angle * 0.3, depth, uv, 512)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const k = y * n + x
          if (Math.hypot(x - n / 2, y - n / 2) < n * 0.28) assert.ok(depth[k] > 0)
          if (depth[k]) assert.ok(uv[k] >= 0 && uv[k] < 512 * 256)
        }
    }
})

test('所有档案天体都能生成用于交换与替换的可着色粒子', () => {
  for (const { id } of bodies) {
    const cloud = captureParticles((ctx) => {
      if (id === 'andromeda' || id === 'milky-way') paintDisk(ctx, 120, 90, 80, 0.4, 0, 1, null, -0.24, 2, id === 'andromeda')
      else drawPlanet(ctx, id, { cx: 120, cy: 90, radius: 80, rotation: 0.55, pitch: 0, count: 2100 })
    })
    assert.ok(cloud.length >= 900, id)
    assert.ok(
      cloud.every((p) => p.color.length === 3 && [p.x, p.y, p.size, p.opacity, ...p.color].every(Number.isFinite)),
      id,
    )
  }
})
