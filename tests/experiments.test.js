import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bodies, scales, solar } from '../src/data/index.js'
import { jump, lunarPose, solarSizes, sunlight, auKm } from '../src/utils/experiments.js'
import { relayGeometry } from '../src/rendering/spacecraft/relay.js'
import { readLog, remember, recap } from '../src/utils/travelLog.js'

const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' ≠ ' + y)

test('有重力数据的天体使用相同起跳初速，顶点和落地时间符合各自重力', () => {
  for (const { gravity } of bodies.filter((b) => b.gravity > 0)) {
    const f = jump(gravity)
    close(f.height(-1), 0)
    close(f.height(0), 0)
    close(f.apex * gravity, 9.81 / 2)
    close(f.height(f.duration / 2), f.apex)
    close(f.height(f.duration * 0.25), f.height(f.duration * 0.75))
    close(f.height(f.duration), 0)
    close(f.height(f.duration + 1), 0)
  }
  close(jump(9.81).apex, 0.5)
  assert.equal(jump(1.62).apex.toFixed(2), '3.03')
})

test('不同宽度下太阳、行星半径和轨道半长轴共用千米比例', () => {
  const last = solar.at(-1)
  for (const extent of [165, 550, 1270]) {
    const unit = extent / (last.au * auKm)
    for (const body of solar) {
      const { axis, radius } = solarSizes(body, last.au, extent)
      close(axis, (body.au ?? 0) * unit * auKm)
      close(radius, body.radius * unit)
      assert.ok(radius > 0)
    }
    close(solarSizes(last, last.au, extent).axis, extent)
    assert.ok(solarSizes(solar[3], last.au, extent).radius * 2 < 1)
  }
})

test('月球同步自转时标记始终朝向地球，停止和加倍时扫过相反方向', () => {
  for (let i = 0; i <= 72; i++) {
    const t = i / 72
    const sync = lunarPose(t, 1),
      still = lunarPose(t, 0),
      double = lunarPose(t, 2)
    close(sync.markX, -sync.x)
    close(sync.markY, -sync.y)
    close(sync.face, 0)
    close(still.markX, -1)
    close(still.markY, 0)
    close(still.face, -double.face)
  }
  close(Math.cos(lunarPose(0.5, 0).face), -1)
  close(Math.cos(lunarPose(0.5, 2).face), -1)
})

test('太阳光行时覆盖八颗行星，小时和秒数正确换算', () => {
  const times = solar.slice(1).map((p) => sunlight(p.au))
  assert.equal(times[2], '8 分 19 秒')
  assert.equal(times.at(-1), '4 小时 10 分')
  assert.equal(new Set(times).size, 8)
})

test('横竖画幅中月背直连经过月心，地球与鹊桥连线避开月球', () => {
  for (const [w, h] of [
    [275, 210],
    [350, 280],
    [480, 280],
    [650, 265],
    [900, 250],
  ]) {
    const { earth, moon, lander, relay, radius } = relayGeometry(w, h)
    assert.ok(earth.x < moon.x && moon.x < lander.x && relay.x > lander.x)
    close(lander.y, moon.y)
    close(earth.y, moon.y)
    close(lander.x - moon.x, radius)
    const distance = Math.abs((moon.x - earth.x) * (relay.y - earth.y)) / Math.hypot(relay.x - earth.x, relay.y - earth.y)
    assert.ok(distance > radius)
  }
})

test('回顾只反映已浏览的内容，重复访问不重复显示，忽略错误的编号', () => {
  assert.deepEqual(readLog(), [])
  const log = []
  for (const event of [
    ['task', -1],
    ['pair', 'earth', 'moon', 'none'],
    ['body', 'fake'],
    ['view', 'earth'],
  ])
    remember(log, event)
  assert.deepEqual(recap(log), { ids: [], text: '' })
  remember(log, ['body', 'saturn'])
  assert.doesNotMatch(recap(log).text, /回望|嫦娥四号/)
  remember(log, ['view', 'saturn'])
  remember(log, ['pair', 'earth', 'moon', 'gravity'])
  remember(log, ['task', 13])
  remember(log, ['task', 13])
  assert.equal(log.length, 4)
  const { text, ids } = recap(log)
  assert.deepEqual(ids, ['saturn', 'earth', 'moon'])
  assert.match(text, /从土星环下回望了地球.*地球和月球的重力.*嫦娥四号/)
  for (const s of scales) {
    const single = []
    remember(single, ['scale', s.body])
    assert.ok(recap(single).text.includes(s.name))
  }
})

test('会话足迹限制为最近 48 个不同条目，画面最多保留三个天体', () => {
  const log = []
  for (const a of solar) for (const b of solar) remember(log, ['pair', a.id, b.id, 'radius'])
  assert.equal(log.length, 48)
  assert.ok(recap(log).ids.length <= 3)
})
