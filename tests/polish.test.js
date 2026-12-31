import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createRoutes } from '../src/router/routes.js'
import { readingChannel, isReadingUpdate, solarQuery, readSolarQuery, scaleQuery } from '../src/router/reading.js'
import { createQuality } from '../src/rendering/scene/quality.js'
import { bodyTerms, filterBodies, normalize, rankMatch } from '../src/utils/search.js'
import { bodies, solar, missions, satelliteScenes, scales } from '../src/data/index.js'

function reader() {
  const history = createMemoryHistory()
  const router = createRouter({
    history,
    routes: createRoutes({ JourneyView: {}, DetailView: {}, CompareView: {}, TeamView: {}, LightJourney: {} }),
  })
  return { router, write: readingChannel(router) }
}

test('滚动到卫星替换本条地址，后退一步直接回到上一条显式导航', async () => {
  const { router, write } = reader()
  await router.push('/team')
  await router.push('/')
  await write({ name: 'solar', query: solarQuery('saturn', 'saturn', 'titan') })
  assert.equal(router.currentRoute.value.fullPath, '/explore/solar?body=saturn&moon=titan')
  assert.ok(isReadingUpdate(router.currentRoute.value))
  const back = () =>
    new Promise((resolve) => {
      const off = router.afterEach((to) => {
        off()
        resolve(to)
      })
      router.back()
    })
  const previous = await back()
  assert.equal(previous.name, 'team')
  assert.equal(isReadingUpdate(previous), false)
  await write({ name: 'home' })
  assert.equal(router.currentRoute.value.name, 'team')
})

test('顶部导航与复制链接重新访问同一地址时不能被当成正在滚动', async () => {
  const { router, write } = reader()
  await router.push('/')
  await write({ name: 'history', query: { mission: 0 } })
  const path = router.currentRoute.value.fullPath
  assert.equal(path, '/history?mission=0')
  await router.push('/archive')
  await router.push(path)
  assert.equal(isReadingUpdate(router.currentRoute.value), false)
})

test('快速连续选星后只保留最后的母星与卫星', async () => {
  const { router, write } = reader()
  await router.push('/')
  const writes = [
    ['earth', 'moon'],
    ['mars', 'phobos'],
    ['saturn', 'titan'],
  ].map(([id, moon]) => write({ name: 'solar', query: solarQuery(id, id, moon) }))
  await Promise.all(writes)
  assert.deepEqual(readSolarQuery(router.currentRoute.value.query), { body: 'saturn', focus: 'saturn', moon: 'titan' })
  assert.ok(isReadingUpdate(router.currentRoute.value))
})

test('九颗主体总览和近景都能恢复，六个卫星拒绝错误的母星', () => {
  for (const { id } of solar) {
    for (const focus of [null, id]) assert.deepEqual(readSolarQuery(solarQuery(id, focus, null)), { body: id, focus, moon: null })
    const moon = satelliteScenes[id]?.id
    if (!moon) continue
    assert.deepEqual(readSolarQuery(solarQuery(id, id, moon)), { body: id, focus: id, moon })
    assert.equal(readSolarQuery({ body: 'sun', moon }).moon, null)
  }
  assert.deepEqual(readSolarQuery({ body: 'missing', moon: 'titan' }), { body: 'earth', focus: null, moon: null })
})

test('尺度停靠点按名称保存，拖动到中间位置保留三位小数', () => {
  for (const s of scales) assert.deepEqual(scaleQuery(s.exponent), { focus: s.body })
  assert.deepEqual(scaleQuery(8.12345), { zoom: '8.123' })
})
test('全站与档案使用相同别名，类别筛选仍然生效', () => {
  for (const [q, id] of [
    ['泰坦', 'titan'],
    ['月亮', 'moon'],
    ['M 31', 'andromeda'],
    ['Ｍ－３１', 'andromeda'],
    ['Titan', 'titan'],
    ['银河', 'milky-way'],
  ]) {
    const archive = filterBodies(bodies, '全部', q)
    assert.deepEqual(
      archive.map((b) => b.id),
      [id],
    )
    assert.ok(rankMatch(bodyTerms(archive[0]), normalize(q)) < 3)
  }
  assert.equal(filterBodies(bodies, '行星', '泰坦').length, 0)
  assert.equal(filterBodies(bodies, '全部', '  ').length, bodies.length)
})
test('任务外链不再指向机构首页或通用目录', () => {
  for (const mission of missions) {
    const link = new URL(mission.source)
    assert.equal(link.protocol, 'https:')
    assert.ok(!['/', '/missions/'].includes(link.pathname), mission.name)
  }
})
test('偶发慢帧不降精度，持续高开销逐步降档，恢复需要充足余量', () => {
  const q = createQuality()
  function paint(n, cost) {
    for (let i = 0; i < n; i++) {
      q.sample(cost)
      q.advance()
    }
  }
  paint(11, 32)
  q.reset()
  paint(1, 32)
  assert.equal(q.maxSurface, 960)
  paint(11, 27)
  assert.equal(q.maxSurface, 576)
  assert.ok(q.advance() > 0.95)
  paint(60, 31)
  assert.equal(q.maxSurface, 368)
  assert.equal(q.advance(), 0.62)
  paint(119, 4)
  assert.equal(q.maxSurface, 368)
  paint(145, 4)
  assert.equal(q.maxSurface, 960)
  assert.equal(q.advance(), 1)
})
