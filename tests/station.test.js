import { test } from 'node:test'
import assert from 'node:assert/strict'
import { missionModel } from '../src/rendering/spacecraft/missionGeometry.js'
import { stationFrame, projectStation } from '../src/rendering/spacecraft/drawStation.js'
import { stride } from '../src/rendering/spacecraft/stationSurface.js'
import { detailCamera } from '../src/rendering/spacecraft/paintHistory.js'
import { sceneFor } from '../src/transitions/historyScenes.js'

const shot = sceneFor({ name: '中国空间站' })
const model = missionModel(shot.model)

test('中国空间站保留三舱分镜、四片外翼和两片短翼，重播共用同一份几何数据', () => {
  assert.equal(shot.length, 2870)
  assert.equal(shot.action, 'detail')
  assert.equal(missionModel('station'), model)
  const wings = model.groups.filter((g) => g.hinge)
  assert.equal(wings.filter((g) => g.hinge.short).length, 2)
  assert.equal(wings.filter((g) => !g.hinge.short).length, 4)
  assert.equal(new Set(wings.map((g) => [g.hinge.x, g.hinge.y].join(','))).size, 6)
  assert.equal(new Set(wings.map((g) => g.start)).size, 2)
  for (const g of model.groups) {
    assert.ok(g.start >= 0 && g.start < g.end && g.end <= model.points.length)
    assert.equal((g.end - g.start) % stride, 0)
  }
  assert.equal(detailCamera(shot, 180, 701, 666).pose.open, 0)
  assert.equal(detailCamera(shot, shot.length * 0.77, 701, 666).pose.open, 1)
})

// 直接统计最终输出的像素，覆盖法线剔除、铰链方向与深度测试。
function bounds({ width, pixels }) {
  let left = width,
    top = width,
    right = 0,
    bottom = 0,
    total = 0
  for (let k = 0; k < width * width; k++) {
    if (!pixels[k * 4 + 3]) continue
    const x = k % width,
      y = Math.floor(k / width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
    total++
  }
  return { x: Math.max(width / 2 - left, right + 1 - width / 2), y: Math.max(width / 2 - top, bottom + 1 - width / 2), total }
}

test('空间站从收拢到展开保持在宽屏和窄屏内，直接显示末帧与重播结果一致', () => {
  const frame = stationFrame(510)
  const poses = [0, 0.25, 0.5, 0.64, 0.77, 0.88, 1]
  const extents = []
  const last = projectStation(frame, model, detailCamera(shot, shot.length, 701, 666).pose).slice()
  for (const t of poses) {
    const ms = t * shot.length
    projectStation(frame, model, detailCamera(shot, ms, 701, 666).pose)
    const current = bounds(frame)
    extents.push(current)
    assert.ok(current.total > 3000)
    for (const [w, h] of [
      [701, 666],
      [313, 188],
      [270, 130],
      [768, 372],
      [300, 645],
    ]) {
      const { size } = detailCamera(shot, ms, w, h)
      const unit = (size * 62) / frame.width
      assert.ok(current.x * unit < w * 0.48 && current.y * unit < h * 0.48, `翼尖越界 ${w}×${h} t=${t}`)
    }
  }
  assert.ok(extents.at(-1).total > extents[0].total * 2)
  assert.deepEqual(frame.pixels, last)
})

test('舱壁遮挡后方粒子，与提交顺序无关', () => {
  const render = (nearFirst) => {
    const near = [0, 0, 1, 0, 0, 1, 5, 0.67],
      far = [0, 0, -1, 0, 0, 1, 8, 0.75]
    const points = Float32Array.from(nearFirst ? [...near, ...far] : [...far, ...near])
    const frame = stationFrame(428)
    projectStation(
      frame,
      { points, groups: [{ start: 0, end: points.length, hinge: null }] },
      { yaw: 0, pitch: 0, roll: 0, open: 1 },
    )
    const k = 214 * 428 + 214
    assert.equal(frame.depth[k], 1)
    assert.ok(frame.pixels[4 * k] > frame.pixels[4 * k + 2])
    return frame.pixels
  }
  assert.deepEqual(render(true), render(false))
})
