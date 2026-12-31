import { test } from 'node:test'
import assert from 'node:assert/strict'
import { missions } from '../src/data/index.js'
import { lunarSeries, matchesType, nearestEntry, readingOffset } from '../src/utils/historyTrack.js'
import { sceneFor, missionCamera, describe, blendCamera } from '../src/transitions/historyScenes.js'
import { missionModel } from '../src/rendering/spacecraft/missionGeometry.js'
import { paintHistory } from '../src/rendering/spacecraft/paintHistory.js'
import { relayGeometry } from '../src/rendering/spacecraft/relay.js'

const lunar = missions.filter((m) => matchesType(m, lunarSeries))

test('中国探月按年表中的任务顺序筛选，保留各自的档案和原始编号', () => {
  assert.deepEqual(
    lunar.map((m) => m.year),
    [2007, 2013, 2019, 2020, 2024],
  )
  assert.deepEqual(
    lunar.map((m) => m.id),
    [9, 11, 13, 14, 19],
  )
  assert.ok(lunar.every((m) => m.region === '中国' && sceneFor(m).body === 'moon'))
  assert.ok(missions.every((m) => matchesType(m, '全部任务') && matchesType(m, m.type)))
})

test('跨年快滑、逆向滑动和展开档案都按实际标题位置计算，同年不合并', () => {
  const rows = missions.filter((m) => m.year === 2026)
  assert.equal(rows.length, 3)
  for (const h of [160, 330, 780]) {
    const line = 196 + readingOffset(h)
    const tops = [line, line + 260, line + 678]
    for (const [delta, index] of [
      [0, 0],
      [145, 1],
      [468, 1],
      [650, 2],
      [710, 2],
      [230, 1],
      [-150, 0],
    ]) {
      assert.equal(
        nearestEntry(
          tops.map((n) => n - delta),
          line,
        ),
        index,
      )
    }
  }
})

test('嫦娥三号和四号保持月面朝向连续，先转半圈再转入中继示意', () => {
  const a = sceneFor(lunar[1]),
    b = sceneFor(lunar[2])
  const from = missionCamera(a, a.length, 676, 530)
  const to = missionCamera(b, 0, 676, 530)
  assert.deepEqual(blendCamera(from, to, 0), from)
  assert.equal(from.rotation, to.rotation)
  assert.equal(missionCamera(b, 2350, 676, 530).rotation - from.rotation, Math.PI)
  assert.match(describe(b, 4000), /挡住/)
  assert.match(describe(b, 5100), /鹊桥/)
  assert.match(describe(b, b.length), /抵达/)
  for (const [w, h] of [
    [270, 130],
    [320, 251],
    [630, 685],
    [780, 435],
  ]) {
    const final = missionCamera(b, b.length, w, h)
    const diagram = relayGeometry(w, h)
    assert.equal(final.cx, diagram.moon.x)
    assert.equal(final.cy, diagram.moon.y)
    assert.equal(final.radius, diagram.radius)
    assert.ok(diagram.earth.x > diagram.radius * 1.18)
  }
})

test('韦布主镜两翼分开铰接', () => {
  const { points, groups } = missionModel('webb')
  for (const s of [-1, 1]) {
    const mirrors = groups.filter((g) => g.hinge?.kind === 'wing' && s * g.hinge.x > 0)
    assert.equal(mirrors.length, 3)
    for (const { start, end } of mirrors) {
      assert.ok(end > start)
      assert.ok(points[start] * s > 0)
    }
  }
})

// 检查实际画布指令的数值，避免只验证元数据而漏掉绘制分支。
function testCanvas(width, height) {
  const states = []
  let dots = 0
  function path(...args) {
    if (args.some((n) => typeof n === 'number' && !Number.isFinite(n))) assert.fail('画布坐标无效')
  }
  return {
    canvas: { width, height },
    globalAlpha: 1,
    save() {
      states.push(this.globalAlpha)
    },
    restore() {
      this.globalAlpha = states.pop()
    },
    clearRect() {
      dots = 0
    },
    fillRect(x, y, w, h) {
      if (!Number.isFinite(x + y + w + h + this.globalAlpha)) assert.fail('粒子位置或透明度无效')
      if (x >= 0 && x < width && y >= 0 && y < height && this.globalAlpha > 0) dots++
    },
    verify() {
      assert.equal(states.length, 0)
      assert.equal(this.globalAlpha, 1)
      assert.ok(dots > 50, '画面缺少粒子')
    },
    strokeText: path,
    fillText: path,
    beginPath: path,
    moveTo: path,
    lineTo: path,
    stroke: path,
    arc: path,
    fill: path,
    clip: path,
    rect: path,
    setLineDash: path,
    translate: path,
    scale: path,
    rotate: path,
  }
}
test('每个任务在桌面和手机上都能从前一幕过渡到稳定画面', () => {
  for (const [w, h] of [
    [680, 497],
    [323, 204],
  ]) {
    const ctx = testCanvas(w, h)
    let previous = null
    for (const mission of missions) {
      const shot = sceneFor(mission)
      assert.ok(shot.length > 490 && describe(shot, 0))
      const time = shot.length
      if (previous) {
        paintHistory(ctx, w, h, shot, 245, previous, 0.5)
        ctx.verify()
      }
      const pose = paintHistory(ctx, w, h, shot, time, null, 1)
      ctx.verify()
      previous = { pose, shot, time }
    }
  }
})
