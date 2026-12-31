import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countLines } from '../scripts/checkComments.js'

test('统计纯注释时排除字符串、正则、行尾说明和空行', () => {
  const code =
    [
      "const url='https://example.org' // 含代码",
      'const pattern=/\\/\\//',
      "const s='/* 文字 */'",
      '',
      '// 说明',
      '/**',
      ' * 边界情况',
      ' */',
      '/* 前段 */ /* 后段 */',
    ].join('\r\n') + '\r\n'
  assert.deepEqual(countLines(code, 'link.js'), { total: 9, pure: 5, meaningful: 3 })
})

test('Vue 的脚本、模板和局部样式在同一份源码里按行去重', () => {
  const code = [
    '<template>',
    '<!-- 状态切换 -->',
    '<div>普通文字</div>',
    '</template>',
    '<script setup>',
    '// 选择状态',
    "const id='earth'",
    '</script>',
    '<style scoped>',
    '/* 负责布局 */',
    'div {color:gray} /* 非纯注释 */',
    '</style>',
  ].join('\n')
  assert.deepEqual(countLines(code, 'panel.vue'), { total: 12, pure: 3, meaningful: 3 })
})
test('CSS 中的链接和内容不计为注释，文件末尾无换行也能识别', () => {
  const css = 'a {content:"/*abc*/"; background: url(https://example.org/a)}\n/* 图标 */'
  assert.deepEqual(countLines(css, 'link.css'), { total: 2, pure: 1, meaningful: 1 })
})
