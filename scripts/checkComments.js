import { readFileSync, readdirSync } from 'node:fs'
import { join, extname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse as parseScript } from '@babel/parser'
import { parse as parseComponent } from 'vue/compiler-sfc'
import postcss from 'postcss'

// 在语法树上找注释，避免将网址、正则表达式和字符串里的双斜杠算入。
// 统一转换成原文件中的半开区间，才能合并同一行的多个注释。
function ranges(source, filename) {
  const found = []
  const js = (code, offset) => {
    const { comments } = parseScript(code, { sourceType: 'module' })
    for (const token of comments) found.push([offset + token.start, offset + token.end])
  }
  const css = (code, offset) =>
    postcss.parse(code, { from: filename }).walkComments(({ source }) => {
      found.push([offset + source.start.offset, offset + source.end.offset])
    })
  const type = extname(filename)
  if (type === '.vue') {
    const { descriptor, errors } = parseComponent(source, { filename })
    if (errors.length) throw errors[0]
    for (const block of [descriptor.script, descriptor.scriptSetup, ...descriptor.styles]) {
      if (block) (block.type === 'style' ? css : js)(block.content, block.loc.start.offset)
    }
    // SFC 的模板节点已经带有相对于文件开头的位置。仅接受 HTML 注释节点。
    function visit(node) {
      if (node.type === 3) found.push([node.loc.start.offset, node.loc.end.offset])
      for (const child of node.children ?? []) visit(child)
    }
    if (descriptor.template?.ast) visit(descriptor.template.ast)
  } else if (type === '.css') css(source, 0)
  else js(source, 0)
  return found.sort((a, b) => a[0] - b[0])
}

export function countLines(source, filename) {
  const comments = ranges(source, filename)
  let pure = 0,
    meaningful = 0,
    total = 0,
    cursor = 0
  for (const line of source.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    total++
    const start = cursor,
      end = start + line.length
    let code = '',
      note = ''
    while (comments.length && comments[0][0] < end) {
      const [a, b] = comments[0]
      code += source.slice(cursor, Math.max(a, cursor))
      note += source.slice(Math.max(cursor, a), Math.min(b, end))
      cursor = Math.min(end, b)
      if (b <= end) comments.shift()
      else break
    }
    code += source.slice(cursor, end)
    cursor = end
    if (!code.trim() && note.trim()) {
      pure++
      if (/[\p{L}\p{N}]/u.test(note)) meaningful++
    }
  }
  return { pure, meaningful, total }
}

export function checkDirectory(root) {
  const sums = { pure: 0, meaningful: 0, total: 0 }
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/\.(?:js|css|vue)$/.test(file)) continue
    const path = join(root, file)
    const stats = countLines(readFileSync(path, 'utf8'), path)
    for (const key of Object.keys(sums)) sums[key] += stats[key]
  }
  return sums
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { pure, meaningful, total } = checkDirectory('src')
  const ratio = (lines) => ((100 * lines) / total).toFixed(2) + '%'
  console.log('src 下的 JS、Vue 和 CSS 共 ' + total + ' 行，含空行。')
  console.log(
    '纯注释 ' +
      pure +
      ' 行，占 ' +
      ratio(pure) +
      '。其中带文字或数字的注释有 ' +
      meaningful +
      ' 行，占 ' +
      ratio(meaningful) +
      '。',
  )
  if (!total || meaningful * 5 < total) process.exitCode = 1
}
