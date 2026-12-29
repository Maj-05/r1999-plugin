import test from 'node:test'
import assert from 'node:assert/strict'
import { query } from '../lib/query.mjs'

globalThis.plugin = class { constructor(opts) { Object.assign(this, opts) } }
const { R1999Query } = await import('../apps/query.js')

for (const term of ['角色筛选 六星 木', '心相筛选 六星']) {
  test('Yunzai image and text keep identical order and cursor: ' + term, async () => {
    const bot = new R1999Query()
    let image
    bot.e = { user_id: term, runtime: { render(_, tpl, data) {
      image = data.lines.map(row => row.text).join('\n')
      return true
    } } }
    bot.reply = text => text
    async function send(cmd) {
      bot.e.msg = '#1999' + cmd
      const rule = bot.rule.find(r => new RegExp(r.reg).test(bot.e.msg))
      image = null
      const result = await bot[rule.fnc]()
      return image ?? result
    }
    const ids = text => [...text.matchAll(/ID (\d+)/g)].map(m => Number(m[1]))
    const expected = query(term).state.ids
    assert.deepEqual(ids(await send('图片 ' + term)), expected.slice(0,7))
    assert.deepEqual(ids(await send('图片 下一页')), expected.slice(7))
    assert.match(await send('图片 下一页'), /最后一页/)
    assert.match(await send('图片 1'), /当前页/)
    assert.deepEqual(ids(await send('图片 8')), [expected[7]])
    assert.deepEqual(ids(await send('上一页')), expected.slice(0,7))
    assert.match(await send('上一页'), /第一页/)
    assert.deepEqual(ids(await send('图片 ' + term + ' 第2页')), expected.slice(7))
  })
}

function dispatch(cmd, render, group_id = 'a', reply = text => text) {
  const bot = new R1999Query()
  bot.e = { msg: '#1999 ' + cmd, user_id: 'shared', group_id, runtime: { render } }
  bot.reply = reply
  const rule = bot.rule.find(r => new RegExp(r.reg).test(bot.e.msg))
  return bot[rule.fnc]()
}

test('delayed image and subsequent text stay ordered within one session', async () => {
  const output = []
  let release, started
  const gate = new Promise(resolve => { release = resolve })
  const ready = new Promise(resolve => { started = resolve })
  const image = dispatch('图片 角色 六星', async (_, tpl, data) => {
    started()
    await gate
    output.push(data.lines[0].text)
    return true
  })
  await ready
  const text = dispatch('心相筛选 ATK').then(value => output.push(value))
  try {
    assert.match(await dispatch('角色 六星', null, 'b'), /ID 10001/)
  } finally {
    release()
  }
  await Promise.all([image, text])
  const selected = await dispatch('1')
  assert.deepEqual([...output, selected].map(s => s.match(/ID \d+/)[0]),
    ['ID 10001', 'ID 28', 'ID 28'])
  assert.match(await dispatch('1', null, 'b'), /ID 10001/)
})

test('failed render falls back to text and direct ID resets selection', async () => {
  assert.match(await dispatch('图片 心相筛选 ATK', () => { throw Error() }), /ID 28/)
  assert.match(await dispatch('图片 1', () => false), /ID 28/)
  assert.match(await dispatch('图片 角色 10001', () => false), /ID 10001/)
  assert.equal(await dispatch('1'), false)
})

test('failed sends preserve the visible list and release queued commands', async () => {
  await dispatch('角色 六星')
  const failed = dispatch('图片 心相筛选 ATK', () => false, 'a', async () => { throw Error('offline') })
  const next = dispatch('1')
  await assert.rejects(failed, /offline/)
  assert.match(await next, /ID 10001/)
  for (const cmd of ['下一页', '心相 28']) {
    assert.equal(await dispatch(cmd, null, 'a', () => false), false)
    assert.match(await dispatch('1'), /ID 10001/)
  }
})

test('offline bilingual snapshot identifies the English release scope', async () => {
  for (const [name, id, skill] of [['爱丝琳',10141,'请勿回头'], ['诺格青枝',10142,'技能名称不完整'], ['波泽蒂',10143,'泥浆调和']]) {
    const text = await dispatch('角色 ' + name)
    assert.equal(text, query('角色 ' + id).text)
    assert.match(text, /英文源标记：未实装/)
    assert.ok(text.includes(skill))
    assert.match(text, /3阶 .+/)
    assert.match(text, /至终的仪式/)
  }
  assert.match(await dispatch('角色 6'), /ID 10064/)
  assert.match(await dispatch('角色 10001'), /风入林/)
})
