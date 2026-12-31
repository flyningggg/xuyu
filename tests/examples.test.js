import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

// 只读取形如“导出函数(JSON 参数).字段”的使用示例。标题可自由改写，
// 不把文档当作脚本执行。输出有近似符号时按示例中的六位小数比较。
const pattern = /^ \* @example (.+)\n \* {3}(\w+)\((.*)\)((?:\.\w+)*)\n \* {3}\/\/ (→|≈) (.+)$/gm
test('文档中的调用结果与当前导出函数一致', async () => {
  const root = new URL('../src/', import.meta.url)
  let count = 0
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.js')) continue
    const url = new URL(file.replaceAll('\\', '/'), root)
    const source = readFileSync(url, 'utf8').replaceAll('\r\n', '\n')
    const examples = Array.from(source.matchAll(pattern))
    if (!examples.length) continue
    const api = await import(url.href)
    for (const [, title, name, args, fields, symbol, expected] of examples) {
      const tag = file + ' · ' + name + ' · ' + title
      assert.ok(Object.hasOwn(api, name), tag)
      const result = api[name](...JSON.parse('[' + args + ']'))
      const actual = fields
        .split('.')
        .slice(1)
        .reduce((value, key) => value[key], result)
      const rounded = (_, value) => (typeof value === 'number' ? Number(value.toFixed(6)) : value)
      const json = JSON.stringify(actual, symbol === '≈' ? rounded : null)
      assert.deepEqual(JSON.parse(json), JSON.parse(expected), tag)
      count++
    }
  }
  assert.ok(count > 0, '未发现可验证的示例')
})
