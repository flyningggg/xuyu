import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, reactive, nextTick } from 'vue'
import { useSceneControls } from '../src/composables/useSceneControls.js'

// 构造一个有画布边距的投影，保证命中检测会把视口坐标转换到局部坐标。
// 所有手势调用真实的控制器，只有 DOM 边界和事件接收端使用测试替身。
function controls(t) {
  const events = []
  const scene = {
    props: reactive({ interactive: true, mode: 'solar', syncLighting: true, formation: 1, pullback: 0, reset: 0 }),
    reduceMotion: { matches: false },
    canvas: { value: { getBoundingClientRect: () => ({ left: 90, top: 20 }), setPointerCapture() {} } },
    emit: (...args) => events.push(args),
    hitTargets: [{ id: 'saturn', x: 70, y: 60, size: 20 }],
    angle: 0.55,
    pitch: 0,
    scrollScale: 1,
  }
  const scope = effectScope()
  t.after(() => scope.stop())
  const actions = scope.run(() => useSceneControls(scene))
  return { scene, events, actions }
}
function pointer(fields = {}) {
  return {
    button: 0,
    isPrimary: true,
    pointerId: 1,
    clientX: 160,
    clientY: 80,
    timeStamp: 0,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    ...fields,
  }
}

test('普通滚轮仍然翻页，Alt 缩放仅影响正在观察的层级', async (t) => {
  const { scene, actions } = controls(t)
  const ordinary = pointer({ deltaY: -120 })
  actions.wheel(ordinary)
  assert.equal(ordinary.defaultPrevented, false)
  assert.equal(scene.scrollScale, 1)
  const zoom = pointer({ deltaY: -120, altKey: true })
  actions.wheel(zoom)
  assert.equal(zoom.defaultPrevented, true)
  assert.ok(scene.scrollScale > 1)
  const previous = scene.scrollScale
  scene.props.focusId = 'earth'
  await nextTick()
  actions.zoomBy(9)
  assert.equal(scene.desiredFocusZoom, 1.25)
  scene.props.satelliteId = 'moon'
  await nextTick()
  actions.zoomBy(9)
  assert.equal(scene.desiredSatelliteZoom, 1.38)
  assert.equal(scene.desiredFocusZoom, 1.25)
  assert.equal(scene.scrollScale, previous)
})

test('完全拉远才转交尺度事件，进入档案后不再触发相机操作', (t) => {
  const { scene, actions, events } = controls(t)
  const w = pointer({ altKey: true, deltaY: 12 })
  scene.props.pullback = 1
  actions.wheel(w)
  assert.deepEqual(events, [['scale-wheel', w]])
  scene.props.archiveTravel = 0.1
  actions.wheel(w)
  assert.equal(events.length, 1)
})

test('单击含环区域选中土星，双击时容许移动目标略微偏离', (t) => {
  const { scene, actions, events } = controls(t)
  const e = pointer({ clientX: 199 })
  actions.pointerDown(e)
  actions.pointerUp(e)
  scene.hitTargets = []
  actions.doubleClick(e)
  assert.deepEqual(events, [
    ['select', 'saturn'],
    ['focus', 'saturn'],
  ])
})
test('行星近景只命中卫星，拖动结束不会意外选择天体', async (t) => {
  const { scene, actions, events } = controls(t)
  actions.pointerDown(pointer())
  actions.pointerMove(pointer({ clientX: 171, timeStamp: 16 }))
  actions.pointerUp(pointer({ clientX: 171, timeStamp: 24 }))
  assert.notEqual(scene.angle, 0.55)
  assert.deepEqual(events, [])
  scene.props.focusId = 'earth'
  await nextTick()
  scene.hitTargets.push({ id: 'moon', x: 70, y: 60, size: 7, isSatellite: true })
  actions.doubleClick(pointer())
  assert.deepEqual(events, [['focus', 'moon']])
})
