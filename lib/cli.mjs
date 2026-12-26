import db from './db.mjs'
import { query, detail, pageResult, size } from './query.mjs'

function dispatch({ command, state }) {
  if (!state) return query(command)
  if (!db.load()) return { text: '图鉴数据不完整，请重新安装完整插件包。' }
  const { kind, ids, page } = state
  const start = (page - 1) * size
  if (command === '上一页' || command === '下一页') {
    const next = page + (command === '下一页' ? 1 : -1)
    if (next < 1) return { text: '已是第一页。' }
    if ((next - 1) * size >= ids.length) return { text: '已是最后一页。' }
    return pageResult(state, next)
  }
  const index = Number(command) - 1
  if (!Number.isSafeInteger(index) || index < start || index >= start + size || index >= ids.length) {
    return { text: '请输入当前页显示的序号。' }
  }
  return { text: detail(kind, ids[index]) }
}

let input = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) input += chunk
console.log(JSON.stringify(dispatch(JSON.parse(input))))
