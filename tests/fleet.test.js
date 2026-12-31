import { test } from 'node:test'
import assert from 'node:assert/strict'
import { missions } from '../src/data/index.js'
import { sceneFor } from '../src/transitions/historyScenes.js'
import { missionModel } from '../src/rendering/spacecraft/missionGeometry.js'
import { materials, amber, honey, sun, brass } from '../src/rendering/spacecraft/materials.js'
import { stride, surfaces } from '../src/rendering/spacecraft/stationSurface.js'
import { projectStation, stationFrame } from '../src/rendering/spacecraft/drawStation.js'
import { detailCamera } from '../src/rendering/spacecraft/paintHistory.js'

const shots = missions.map(sceneFor)
const fixed = { yaw: -0.39, pitch: -0.29, roll: -0.04, open: 1 }
const get = (name) => sceneFor({ name }).model

test('任务都有相应的模型，分开的探测器不再借用同一副轮廓', () => {
  assert.ok(shots.every((shot) => shot.model))
  assert.notEqual(get('旅行者一号'), get('新视野号飞掠冥王星'))
  assert.notEqual(get('嫦娥五号'), get('嫦娥六号'))
  assert.notEqual(get('天问一号'), get('天问二号抵近'))
  assert.equal(get('天问二号发射'), get('天问二号采样'))
  const ids = new Set([...shots.map((shot) => shot.model), 'queqiao'])
  for (const id of ids) {
    const model = missionModel(id)
    const { points, groups } = model
    assert.equal(missionModel(id), model)
    assert.ok(points.length > 10000 * stride && points.every(Number.isFinite), id)
    for (const { start, end } of groups) {
      assert.ok(start >= 0 && end <= points.length && start < end, id)
      assert.equal((end - start) % stride, 0)
    }
    for (let i = 0; i < points.length; i += stride) {
      const n = points[i + 3] ** 2 + points[i + 4] ** 2 + points[i + 5] ** 2
      if (Math.abs(n - 1) > 0.0001 || !materials[points[i + 6]]) assert.fail(id + ' 存在无效法线或材质')
    }
  }
})

test('哈勃消光筒的内表面朝向光轴，与同尺寸外壁采样数量一致', () => {
  const cylinder = (inside) => {
    const m = surfaces()
    m.tube([0, 0, 0], [0, 4, 0], 3, 1, 3, inside)
    return m.finish().points
  }
  const outside = cylinder(false),
    inside = cylinder(true)
  assert.equal(outside.length, inside.length)
  for (let i = 0; i < inside.length; i += stride) {
    assert.ok(inside[i] * inside[i + 3] + inside[i + 2] * inside[i + 5] < 0)
  }
})

function bounds(frame) {
  let left = frame.width,
    top = frame.width,
    right = 0,
    bottom = 0,
    count = 0
  for (let k = 0; k < frame.depth.length; k++) {
    if (!frame.pixels[k * 4 + 3]) continue
    count++
    const x = k % frame.width,
      y = Math.floor(k / frame.width)
    left = Math.min(left, x)
    right = Math.max(right, x + 1)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y + 1)
  }
  assert.ok(count > 500)
  assert.ok(Math.min(left, top, frame.width - right, frame.width - bottom) > 2, '离屏投影被裁切')
  return { top, left, right, bottom, count }
}

test('三个特写从折叠、半开到展开保持完整，重播终点与直接渲染一致', () => {
  for (const shot of shots.filter((s) => s.action === 'detail' && s.model !== 'station')) {
    const model = missionModel(shot.model)
    const frame = stationFrame(380, model)
    const camera = (u, w, h) => detailCamera(shot, u * shot.length, w, h)
    const last = projectStation(frame, model, camera(1, 701, 666).pose).slice()
    for (const t of [0, 0.25, 0.5, 0.77, 1]) {
      const { pose } = camera(t, 701, 666)
      projectStation(frame, model, pose)
      if (t === 0) assert.notDeepEqual(frame.pixels, last)
      const { left, right, top, bottom } = bounds(frame)
      for (const [w, h] of [
        [701, 666],
        [270, 130],
        [300, 645],
      ]) {
        const scale = (camera(t, w, h).size * model.field) / 16 / frame.width
        assert.ok(Math.max(frame.width / 2 - left, right - frame.width / 2) * scale < w / 2)
        assert.ok(Math.max(frame.width / 2 - top, bottom - frame.width / 2) * scale < h / 2)
      }
    }
    assert.deepEqual(frame.pixels, last)
  }
})

test('韦布十八块主镜均有独立的镀层表面，固定区十二块', () => {
  const { groups, points } = missionModel('webb')
  const mirrors = groups.filter(({ start, end }) => {
    for (let i = start; i < end; i += stride)
      if ([amber, honey, sun, brass].includes(points[i + 6]) && points[i + 1] > 0) return true
    return false
  })
  assert.equal(mirrors.length, 18)
  assert.equal(mirrors.filter((m) => !m.hinge).length, 12)
})

test('月面上升只带走上升器，着陆平台与足垫固定', () => {
  const model = missionModel('change6')
  const frame = stationFrame(360, model)
  assert.equal(model.groups.filter((g) => g.hinge?.kind === 'ascent').length, 1)
  const before = projectStation(frame, model, fixed).slice()
  const start = bounds(frame)
  projectStation(frame, model, { ...fixed, lift: 16 * 1.16 })
  const end = bounds(frame)
  assert.ok(start.top - end.top > frame.width * 0.21)
  const foot = 4 * frame.width * 210
  assert.deepEqual(frame.pixels.slice(foot), before.slice(foot))
  assert.deepEqual(projectStation(frame, model, fixed), before)
})

test('嫦娥四号由离散粒子聚合，回看时使用同样的扰动', () => {
  const model = missionModel('change4')
  const frame = stationFrame(384, model)
  const landing = { ...fixed, open: 0, scatter: 16 * 1.34 }
  const early = projectStation(frame, model, landing).slice()
  const scatter = bounds(frame)
  projectStation(frame, model, fixed)
  const steady = bounds(frame)
  assert.ok(scatter.right - scatter.left > steady.right - steady.left)
  assert.deepEqual(projectStation(frame, model, landing), early)
})
