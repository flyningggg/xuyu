import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createRoutes } from '../src/router/routes.js'
import { bodies } from '../src/data/index.js'
import { plainClick, ease } from '../src/transitions/motion.js'
import { interpolateBody } from '../src/transitions/bodyFrame.js'

// 这里要验证的是路由实际匹配出的组件身份。用五个不同对象代替浏览器里的组件即可。
function navigation() {
  const views = { JourneyView: {}, CompareView: {}, DetailView: {}, TeamView: {}, LightJourney: {} }
  const router = createRouter({ history: createMemoryHistory(), routes: createRoutes(views) })
  return { router, views }
}

test('六个主线入口都指向同一个可持续挂载的视图', async () => {
  const { router, views } = navigation()
  for (const path of ['/', '/explore/solar', '/explore/scale', '/archive', '/history', '/about']) {
    await router.push(path)
    const route = router.currentRoute.value
    assert.equal(route.fullPath, path)
    assert.equal(route.meta.continuous, true)
    assert.equal(route.matched[0].components.default, views.JourneyView)
  }
})

test('独立路由保留原地址，比较入口不会被当作天体编号', async () => {
  const { router, views } = navigation()
  for (const [path, component] of [
    ['/archive/compare?left=saturn&right=mars', views.CompareView],
    ['/team', views.TeamView],
    ['/explore/light', views.LightJourney],
  ]) {
    const route = router.resolve(path)
    assert.equal(route.matched[0].components.default, component)
    assert.ok(!route.meta.continuous)
    assert.equal(route.fullPath, path)
  }
  for (const { id } of bodies) {
    const route = router.resolve('/archive/' + id)
    assert.equal(route.matched[0].components.default, views.DetailView)
    assert.equal(route.params.id, id)
  }
  await router.push('/missing')
  assert.equal(router.currentRoute.value.name, 'home')
})

test('链接不接管修饰键、非主键或已经被消费的事件', () => {
  const click = { button: 0 }
  assert.equal(plainClick(click), true)
  for (const key of ['altKey', 'metaKey', 'ctrlKey', 'shiftKey', 'defaultPrevented'])
    assert.equal(plainClick({ ...click, [key]: true }), false)
  assert.equal(plainClick({ button: 1 }), false)
})

// 将两个方向放在零度两侧，能检查角度插值是否绕了接近一整圈。
const start = Object.freeze({ cx: 32, cy: 72, radius: 8, rotation: Math.PI * 2 - 0.1, pitch: 0.4, orbitalBlend: 1 })
const end = Object.freeze({ cx: 400, cy: 380, radius: 512, rotation: 0.1, pitch: -0.2, cover: 1, portrait: 1 })
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ≠ ' + b)

test('轨道进入档案再返回，半径按比例变化，旋转走最短弧', () => {
  for (const [from, to, kind] of [
    [start, end, 'orbit-detail'],
    [end, start, 'locate'],
  ]) {
    const middle = interpolateBody(from, to, kind, 0.5, 0.5)
    near(middle.radius, 64)
    near(Math.cos(middle.rotation), 1)
    for (const p of [0, 1]) {
      const frame = interpolateBody(from, to, kind, p, p)
      const expected = p ? to : from
      for (const key of ['cx', 'cy', 'pitch', 'radius']) near(frame[key], expected[key])
      near(Math.sin(frame.rotation), Math.sin(expected.rotation))
    }
  }
})

test('打开比较页先移动主天体，再让搭档淡入', () => {
  for (const p of [0, 0.35, 0.71, 0.9, 1]) {
    const frame = interpolateBody(start, end, 'compare-open', ease(p), p)
    if (p <= 0.71) near(frame.partnerOpacity, 0)
    if (p >= 0.71) near(frame.cx, end.cx)
    if (p > 0.71) assert.ok(frame.partnerOpacity > 0)
    if (p === 1) near(frame.partnerOpacity, 1)
  }
})

test('缩回轨道时沿途更新太阳方向，最后恢复轨道照明', () => {
  const from = { ...end, sunDirection: { x: 1, y: 0, z: 0 } }
  const to = { ...start, sunDirection: { x: 0, y: 1, z: 0 }, orbitalCount: 1200 }
  const middle = interpolateBody(from, to, 'locate', 0.5, 0.5)
  assert.deepEqual(middle.sunDirection, { x: 0.5, y: 0.5, z: 0 })
  const landing = interpolateBody(from, to, 'locate', 1, 1)
  assert.equal(landing.orbitalCount, 1200)
  near(landing.orbitalBlend, 1)
  near(landing.veil, 0)
})
