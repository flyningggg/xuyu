import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { scales } from '../src/data/index.js'
import { drawPlanet } from '../src/rendering/planets/planetMaterial.js'
import { localGeometry } from '../src/rendering/universe/scaleModels.js'
import { scalePosition, scaleLayers, minScale, maxScale, wheelStep } from '../src/transitions/scaleMotion.js'
import { useScaleCamera } from '../src/composables/useScaleCamera.js'

test('七个参照物和各段中点都可精确抵达，整条标尺连续递增', () => {
  for (const [i, stop] of scales.entries()) {
    assert.equal(scalePosition(stop.exponent), i)
    if (!i) continue
    const mid = (stop.exponent + scales[i - 1].exponent) / 2
    assert.ok(Math.abs(scalePosition(mid) - (i - 0.5)) < 1e-10)
  }
  let last = scalePosition(minScale)
  for (let i = 1; i <= 2000; i++) {
    const current = scalePosition(minScale + i / 100)
    assert.ok(current > last && current - last < 0.007)
    last = current
  }
  assert.ok(scalePosition(minScale) < 0 && scalePosition(maxScale) > 6)
})

test('从地球到太阳系的锚点无跳变，轨道、恒星和星系逐层重叠', () => {
  for (const [w, h] of [
    [830, 520],
    [340, 260],
  ]) {
    const geometry = (x) => localGeometry(x, w, h, 0.55, -0.2)
    const start = geometry(0),
      lunar = geometry(1),
      overlap = geometry(1.5),
      system = geometry(2)
    assert.ok(start.earth.radius > lunar.earth.radius && lunar.earth.radius > system.earth.radius)
    assert.ok(Math.abs(lunar.earth.x - w * 0.5) < 1e-8)
    assert.equal(start.moonAlpha, 0)
    assert.ok(overlap.moonAlpha > 0 && overlap.systemAlpha > 0)
    assert.equal(system.earth, system.planets[3])
    assert.equal(system.moonAlpha, 0)
    assert.ok(geometry(2.5).systemAlpha > 0 && scaleLayers(2.5).sky > 0.08)
    for (const node of [0.5, 1, 1.5, 2, 2.5, 3]) {
      const before = geometry(node - 0.00001),
        after = geometry(node + 0.00001)
      for (const body of ['earth', 'moon'])
        for (const key of ['x', 'y', 'radius']) {
          assert.ok(Math.abs(before[body][key] - after[body][key]) < 0.05)
        }
    }
  }
  assert.ok(Math.abs(scaleLayers(3, 0.58 - 1e-6).sky - scaleLayers(3, 0.58).sky) < 1e-5)
  for (const node of [3, 3.5, 4, 4.5, 5, 5.5, 6]) {
    const a = scaleLayers(node - 1e-6),
      b = scaleLayers(node + 1e-6)
    for (const k of Object.keys(a)) assert.ok(Math.abs(a[k] - b[k]) < 0.0002)
  }
  assert.equal(scaleLayers(4.5).group, 0.5)
  assert.ok(scaleLayers(5.3).webOpacity > 0 && scaleLayers(5.3).web < 0.5)
})

// 用可推进的动画时钟驱动实际的缩放处理器，不用真实定时等待。
function cameraFixture(t, initial = 12) {
  const frames = new Map(),
    commits = []
  let now = 0,
    serial = 0
  const reduced = { matches: false }
  t.mock.method(performance, 'now', () => now)
  globalThis.requestAnimationFrame = (fn) => {
    frames.set(++serial, fn)
    return serial
  }
  globalThis.cancelAnimationFrame = (id) => frames.delete(id)
  const scope = effectScope()
  const camera = scope.run(() => useScaleCamera(initial, reduced, (value) => commits.push(value)))
  t.after(() => {
    scope.stop()
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  })
  function tick(count = 1) {
    for (let i = 0; i < count; i++) {
      now += 16
      const callbacks = [...frames.values()]
      frames.clear()
      for (const fn of callbacks) fn(now)
    }
    return camera.value.value
  }
  function scroll(deltaY, extra = {}) {
    const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaMode: 0, deltaX: 0, ...extra })
    camera.wheel(event)
    return event.defaultPrevented
  }
  return { camera, tick, scroll, commits, reduced, scope, frames }
}

test('普通滚轮只翻页，Alt 缩放在边界处也不带动页面', (t) => {
  const { scroll, tick, camera, commits } = cameraFixture(t)
  assert.equal(wheelStep({ deltaY: 3, deltaMode: 1 }), wheelStep({ deltaY: 66 }))
  assert.equal(wheelStep({ deltaY: -1, deltaMode: 2 }), wheelStep({ deltaY: -200 }))
  assert.equal(scroll(100), false)
  assert.equal(scroll(-100), false)
  assert.equal(tick(5), 12)
  for (const extra of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { deltaX: 101 }]) {
    assert.equal(scroll(100, { altKey: true, ...extra }), false)
  }
  assert.equal(scroll(100, { altKey: true }), true)
  assert.ok(tick() > 12 && camera.value.value < 12.48)
  assert.equal(tick(60), 12.48)
  assert.equal(scroll(-1, { altKey: true }), true)
  assert.ok(tick(60) < 12.48)
  camera.reset(23.9)
  assert.equal(scroll(100, { altKey: true }), true)
  assert.equal(tick(60), 24)
  assert.equal(scroll(100, { altKey: true }), true)
  assert.equal(tick(5), 24)
  assert.equal(scroll(100), false)
  camera.reset(4)
  assert.equal(scroll(-100, { altKey: true }), true)
  assert.equal(tick(5), 4)
  assert.equal(scroll(-100), false)
  assert.equal(scroll(100, { altKey: true }), true)
  assert.equal(tick(60), 4.48)
  assert.equal(commits.length, 4)
})

test('跨段按钮、滚轮反向及滑杆可即时接管，只有最后落点被记录', (t) => {
  const { scroll, tick, camera, commits, scope, frames } = cameraFixture(t, 4)
  camera.fly(24)
  const halfway = tick(70)
  assert.ok(halfway > 13 && halfway < 15)
  scroll(-100, { altKey: true })
  assert.ok(tick() < halfway)
  scroll(-100, { altKey: true })
  const before = tick()
  scroll(20, { altKey: true })
  assert.ok(tick() > before)
  camera.scrub(6.31)
  assert.equal(camera.handle.value, 6.31)
  assert.ok(tick() > 6.31)
  camera.scrub(7.62)
  assert.equal(tick(100), 7.62)
  assert.deepEqual(commits, [7.62])
  camera.fly(23.94)
  assert.equal(tick(170), 23.94)
  assert.equal(camera.handle.value, 23.94)
  camera.fly(4)
  scope.stop()
  assert.equal(frames.size, 0)
})

test('减少动态效果模式下缩放依然可用且没有残余动画', (t) => {
  const { scroll, camera, reduced, frames } = cameraFixture(t)
  reduced.matches = true
  assert.ok(scroll(-100, { altKey: true }))
  assert.equal(camera.value.value, 11.52)
  camera.fly(19.98)
  assert.equal(camera.value.value, 19.98)
  assert.equal(frames.size, 0)
})

test('远景粒子逐步稀疏，抽样边界两侧保持相同的点位和亮度', () => {
  function surface(spacing) {
    const dots = new Map()
    const ctx = {
      globalAlpha: 1,
      fillRect(x, y, w, h) {
        assert.ok(Number.isFinite(w) && w > 0)
        const key = [x + w / 2, y + h / 2].map((n) => n.toFixed(6)).join(',')
        dots.set(key, w * h)
      },
    }
    drawPlanet(ctx, 'earth', {
      cx: 100,
      cy: 100,
      radius: 26,
      rotation: 0.55,
      pitch: 0,
      count: 23000,
      particleSize: 0.9 / Math.sqrt(spacing),
    })
    return dots
  }
  const near = surface(8 - 1e-6),
    far = surface(8 + 1e-6)
  assert.ok(far.size > 1000 && far.size < near.size)
  for (const [key, area] of near) assert.ok(Math.abs((far.get(key) ?? 0) - area) < 1e-5)
})

test('按钮提前标记目标，镜头保持原读数，拖动接手和落定时清空标记', (t) => {
  const { camera, tick } = cameraFixture(t, 12)
  camera.fly(19.98)
  assert.equal(camera.destination.value, 19.98)
  assert.equal(camera.handle.value, 12)
  tick(5)
  camera.fly(5.585)
  assert.equal(camera.destination.value, 5.585)
  camera.scrub(8.2)
  assert.equal(camera.destination.value, null)
  camera.fly(17.976)
  assert.equal(tick(180), 17.976)
  assert.equal(camera.destination.value, null)
})
