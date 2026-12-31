import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nightScene } from '../src/utils/night.js'
import { missions } from '../src/data/index.js'
import { sceneFor } from '../src/transitions/historyScenes.js'

test('月球近景收起、切换卫星和拉远时退出暗场', () => {
  assert.equal(nightScene('solar', 'moon', 1, 0, false), 'moon')
  for (const target of [null, 'earth', 'phobos', 'titan']) {
    assert.equal(nightScene('solar', target, 1, 0, false), '')
  }
  assert.equal(nightScene('solar', 'moon', 0.7, 0, false), '')
  assert.equal(nightScene('solar', 'moon', 1, 0.1, false), '')
})

test('跨章跳转后，保留的月球和旅行者选择不会改变其它章节的底色', () => {
  for (const chapter of ['home', 'scale', 'archive', 'about']) {
    assert.equal(nightScene(chapter, 'moon', 1, 0, true), '')
  }
  assert.equal(nightScene('history', 'moon', 1, 1, false), '')
  assert.equal(nightScene('history', null, 1, 1, true), 'voyage')
  assert.deepEqual(
    missions.filter((m) => sceneFor(m).action === 'voyage').map((m) => m.name),
    ['旅行者一号'],
  )
})
