import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'

// 拆分视图时，模板中若残留父级的局部变量，浏览器往往到点击之后才会报错。
// 先编译脚本并传入真实绑定，再检查生成的渲染函数是否依赖未声明的实例属性。
test('全部 Vue 模板可以编译，事件和表达式都能找到所属组件的绑定', () => {
  const components = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.vue'))
  assert.ok(components.length)
  for (const file of components) {
    const filename = join('src', file)
    const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename })
    assert.deepEqual(errors, [], filename)
    const options = { id: 'xuyu-test', isProd: true }
    const script = compileScript(descriptor, options)
    const render = compileTemplate({
      ...options,
      filename,
      source: descriptor.template.content,
      compilerOptions: { bindingMetadata: script.bindings },
    })
    assert.deepEqual(render.errors, [], filename)
    // 项目没有注册全局模板属性，脚本变量应该由 setup 或 props 提供。
    assert.deepEqual(render.code.match(/_ctx\.\w+/g) ?? [], [], filename)
  }
})
