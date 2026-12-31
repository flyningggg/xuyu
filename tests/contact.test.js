import test from 'node:test'
import assert from 'node:assert/strict'
import { bodies } from '../src/data/index.js'
import { bindContact, createContact, contactFor, influence } from '../src/rendering/particles/contact.js'
import { drawPlanet, hasPlanetMaterial } from '../src/rendering/planets/planetMaterial.js'
import { paintDisk } from '../src/rendering/universe/scaleVista.js'
import { dragMomentum } from '../src/utils/dragMomentum.js'

test('短按光圈固定在触点，光标移走后衰减停止，低动效没有脉冲', () => {
  const field = createContact()
  field.track({ x: 12, y: 24 })
  field.tap({ x: 12, y: 24 }, 0)
  field.step(16, false)
  field.track({ x: 20, y: 30 })
  field.step(32, false)
  assert.equal(field.state.pulse.x, 12)
  assert.ok(field.state.point.x > 12)
  field.track(null)
  for (let t = 48; t < 600; t += 16) field.step(t, false)
  assert.equal(field.step(610, false), false)
  assert.equal(field.state.point, null)
  assert.equal(field.state.pulse, null)
  field.track({ x: 2, y: 4 })
  field.tap({ x: 2, y: 4 }, 620)
  assert.equal(field.step(630, true), false)
  assert.equal(field.state.pulse, null)
  assert.equal(field.state.amount, 1)
})

test('同一时长下快拨的惯性相对保留更久', () => {
  function coast(speed) {
    const drag = dragMomentum()
    drag.sample(0, 0, 0)
    drag.sample(speed * 60, 0, 60)
    drag.release(60)
    const first = drag.step(76).x
    return drag.step(92).x / first
  }
  assert.ok(coast(0.0028) > coast(0.0006))
})

// 模拟画布的投影和绘制命令，逐个核对实际粒子位置。测试不依赖截图或显卡。
function fixture(t) {
  const inputs = new Map(),
    frames = new Map()
  let serial = 0,
    now = 0
  t.mock.method(performance, 'now', () => now)
  globalThis.requestAnimationFrame = (cb) => {
    frames.set(++serial, cb)
    return serial
  }
  globalThis.cancelAnimationFrame = (id) => frames.delete(id)
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  globalThis.document = {
    hidden: false,
    createElement: () => ({
      getContext: () => ({
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
        drawImage() {},
      }),
    }),
  }
  const el = {
    width: 400,
    height: 400,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }),
    addEventListener: (name, cb) => inputs.set(name, cb),
    removeEventListener: (name) => inputs.delete(name),
  }
  let dots = []
  const ctx = {
    canvas: el,
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    drawImage() {},
    getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 200, f: 200 }),
    fillRect(x, y, w) {
      dots.push([x, y, w])
    },
  }
  const binding = bindContact(
    el,
    () => {},
    () => true,
  )
  t.after(() => {
    binding.dispose()
    for (const key of ['document', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame']) delete globalThis[key]
  })
  function send(type, x = 100, y = 100) {
    inputs.get(type)({ type, isPrimary: true, button: 0, pointerType: 'mouse', clientX: x, clientY: y })
  }
  function advance(count = 30) {
    for (let i = 0; i < count; i++) {
      now += 16
      const callbacks = [...frames.values()]
      frames.clear()
      for (const cb of callbacks) cb(now)
    }
  }
  function draw(id) {
    dots = []
    ctx.globalAlpha = 1
    if (hasPlanetMaterial(id)) drawPlanet(ctx, id, { radius: 54, cx: 0, cy: 0, rotation: 0.55, pitch: 0, count: 1200 })
    else paintDisk(ctx, 0, 0, 54, 0.56, 0.8, 1, null, -0.3, 1, id === 'andromeda')
    return dots
  }
  return { ctx, send, advance, draw, frames, inputs, binding }
}

test('全部天体在悬停时实际移动局部粒子，移出后相同视角回到原图', (t) => {
  const { draw, advance, send, frames } = fixture(t)
  for (const { id } of bodies) {
    const before = draw(id)
    send('pointermove', 103, 100)
    advance()
    const response = draw(id)
    assert.ok(
      response.some(
        ([x, y, w], i) =>
          before[i] && (before[i][0] + before[i][2] / 2 !== x + w / 2 || before[i][1] + before[i][2] / 2 !== y + w / 2),
      ),
      id,
    )
    assert.equal(frames.size, 0)
    send('pointerleave')
    advance()
    assert.deepEqual(draw(id), before, id)
  }
})

test('星环在球面外也有反光，静态图只在反馈时申请绘制', (t) => {
  const { send, advance, draw, frames, binding } = fixture(t)
  for (const id of ['saturn', 'uranus']) {
    binding.reset()
    const clean = draw(id)
    send('pointermove', 188, 100)
    advance()
    assert.ok(draw(id).length > clean.length, id)
    assert.equal(frames.size, 0)
  }
})

test('拖动和取消不产生点按脉冲，卸载释放事件和待绘制帧', (t) => {
  const { ctx, send, advance, binding, frames, inputs } = fixture(t)
  send('pointerdown')
  send('pointermove', 128)
  send('pointerup')
  advance(1)
  assert.ok(!contactFor(ctx, 70)?.pulse)
  send('pointerdown')
  send('pointercancel')
  send('pointerup')
  advance(1)
  assert.ok(!contactFor(ctx, 70)?.pulse)
  send('pointerdown')
  send('pointerup')
  advance(1)
  const spot = contactFor(ctx, 70)
  assert.ok(spot.pulse)
  assert.equal(influence(spot, spot.x + spot.range * 2, spot.y), 0)
  binding.dispose()
  assert.equal(frames.size, 0)
  assert.equal(inputs.size, 0)
  assert.equal(contactFor(ctx, 70), null)
})
