import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { basename } from 'node:path'
import { observeCanvas, visibleFraction, traceOrbitLabel } from '../src/utils/canvasSupport.js'
import { missions } from '../src/data/missions.js'

// 每次测试都还原宿主环境，避免模拟对象被后续用例复用。
function install(t, symbols) {
  for (const [key, value] of Object.entries(symbols)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (before) Object.defineProperty(globalThis, key, before)
      else delete globalThis[key]
    })
  }
}

test('轨道标签优先使用原生圆角，缺失时仍保持两端位置和半径', () => {
  const lines = []
  const ctx = {
    roundRect: (...args) => lines.push(args),
    arc: (...args) => lines.push(args),
    closePath: () => lines.push('close'),
  }
  traceOrbitLabel(ctx, 40, 50)
  assert.deepEqual(lines.pop(), [15, 37, 50, 26, 13])
  delete ctx.roundRect
  traceOrbitLabel(ctx, 40, 50)
  assert.deepEqual(lines, [[52, 50, 13, -Math.PI / 2, Math.PI / 2], [28, 50, 13, Math.PI / 2, (3 * Math.PI) / 2], 'close'])
})

function box(left, top, width = 100, height = 100) {
  return { left, top, width, height, right: left + width, bottom: top + height }
}
test('画布可见比例按两轴求交，处理零尺寸、贴边与部分遮挡', () => {
  assert.equal(visibleFraction(box(0, 0, 0), 100, 100), 0)
  assert.equal(visibleFraction(box(100, 0), 100, 100), 0)
  assert.equal(visibleFraction(box(-50, -20), 100, 100), 0.4)
  assert.equal(visibleFraction(box(0, 0), 100, 100), 1)
  assert.equal(visibleFraction(box(-110, -130), 100, 100), 0)
})

test('原生观察器沿用实验的 40% 阈值，卸载时释放原有观察器', (t) => {
  const canvas = {}
  const events = []
  let send
  install(t, {
    IntersectionObserver: class {
      constructor(receive, options) {
        assert.deepEqual(options.threshold, [0, 0.4])
        send = receive
      }
      observe(element) {
        assert.equal(element, canvas)
      }
      disconnect() {
        events.push('done')
      }
    },
  })
  const handle = observeCanvas(canvas, (state) => events.push(state), 0.4)
  for (const ratio of [0.39, 0.4, 0]) send([{ isIntersecting: ratio > 0, intersectionRatio: ratio }])
  handle.disconnect()
  assert.deepEqual(events, [false, true, false, 'done'])
})

test('缺少交叉观察器时合并滚动与缩放，离屏暂停，销毁后没有待绘制帧', (t) => {
  const win = Object.assign(new EventTarget(), { innerWidth: 100, innerHeight: 100 })
  const frames = new Map()
  let serial = 0
  install(t, {
    window: win,
    IntersectionObserver: undefined,
    ResizeObserver: undefined,
    requestAnimationFrame: (cb) => {
      frames.set(serial, cb)
      return serial++
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  })
  let top = 61
  const events = []
  const handle = observeCanvas({ getBoundingClientRect: () => box(0, top) }, (state) => events.push(state), 0.4)
  const update = () => {
    win.dispatchEvent(new Event('scroll'))
    win.dispatchEvent(new Event('resize'))
  }
  for (top of [61, 60, 5, 120]) {
    update()
    assert.equal(frames.size, 1)
    const [[key, draw]] = frames
    frames.delete(key)
    draw()
  }
  assert.deepEqual(events, [false, true, false])
  update()
  handle.disconnect()
  update()
  assert.equal(frames.size, 0)
})

test('外链样式和视图同名，公共样式仅由 App 导入一次', () => {
  const components = new Set(
    readdirSync('src', { recursive: true })
      .filter((p) => p.endsWith('.vue'))
      .map((p) => basename(p, '.vue')),
  )
  const entries = readFileSync('src/styles/App.css', 'utf8')
  const imports = [...entries.matchAll(/@import '\.\/(.*?)';/g)].map((m) => m[1])
  const css = readdirSync('src/styles', { recursive: true })
    .filter((p) => p.endsWith('.css'))
    .map((p) => p.replaceAll('\\', '/'))
  for (const file of css) {
    if (!file.startsWith('shared/')) assert.ok(components.has(basename(file, '.css')), file)
  }
  assert.deepEqual(imports.sort(), css.filter((file) => !['App.css', 'HistoryView.css'].includes(file)).sort())
  assert.match(readFileSync('src/views/HistoryView.vue', 'utf8'), /<style[^>]*HistoryView\.css/)
})

test('航天任务均有 HTTPS 资料，首颗卫星、绕月和采样返回分别引用各自的记录', () => {
  for (const item of missions) assert.equal(new URL(item.source).protocol, 'https:')
  for (const [name, record] of [
    ['东方红一号', 'c6798659'],
    ['嫦娥一号', 'c6809239'],
    ['嫦娥五号', 'c6810928'],
  ]) {
    const item = missions.find((entry) => entry.name === name)
    assert.ok(item.source.endsWith('/' + record + '/content.html'), name)
  }
  const light = readFileSync('src/views/LightJourney.vue', 'utf8')
  const links = [...light.matchAll(/reference:\s*'([^']+)'/g)].map((m) => new URL(m[1]))
  assert.equal(new Set(links.map((url) => url.href)).size, 4)
  assert.ok(links.every((url) => url.hostname === 'science.nasa.gov' && url.protocol === 'https:'))
})
