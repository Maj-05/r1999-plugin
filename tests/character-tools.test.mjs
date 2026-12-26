import test from 'node:test'
import assert from 'node:assert/strict'
import { query, pageResult } from '../lib/query.mjs'

test('comparison accepts numeric names, exact IDs and English names; rejects ambiguous or invalid pairs', () => {
  const text = query('角色对比 Druvis III，6').text
  assert.equal(text, query('角色对比 10001 10064').text)
  assert.match(text, /槲寄生.*10001/)
  assert.match(text, /风入林/)
  assert.match(text, /10064/)
  assert.match(query('角色对比 100，6').text, /多个角色.*ID/)
  assert.match(query('角色对比 Druvis III 6').text, /逗号/)
  assert.match(query('角色对比 6 10064').text, /同一角色/)
  assert.match(query('角色对比 6，xyzzyxyzzy').text, /未找到/)
})

test('skill names, descriptions, effects and rituals are searchable, grouped by character', () => {
  for (const q of ['技能 风入林', '技能 石化', '角色技能 林间，静默将至', '技能 环伺滋长']) {
    assert.match(query(q).text, /槲寄生/)
  }
  assert.match(query('技能').text, /用法/)
  assert.match(query('技能 xyzzyxyzzy').text, /未找到/)
  const result = query('技能 精神创伤')
  assert.equal(new Set(result.state.ids).size, result.state.ids.length)
  assert.equal((result.text.match(/风入林/g) || []).length, 1)
  assert.deepEqual(pageResult(result.state, 2), query('技能 精神创伤 第2页'))
})

test('skill search keeps displayed numbering on Yunzai without taking over bare #技能', async () => {
  globalThis.plugin = class { constructor(opts) { Object.assign(this, opts) } }
  const { R1999Query } = await import('../apps/query.js')
  const bot = new R1999Query()
  const accepts = msg => bot.rule.some(r => new RegExp(r.reg).test(msg))
  assert.ok(!accepts('#技能 治疗'))
  for (const msg of ['#1999技能 治疗', '#r1999技能 治疗', '#角色技能 治疗', '#角色对比 6 37']) assert.ok(accepts(msg))
  bot.e = { msg: '#1999技能 治疗', user_id: 30, group_id: 20 }
  bot.reply = text => text
  await bot.lookup()
  bot.e.msg = '#下一页'
  const page = await bot.navigate()
  const id = page.match(/8\..*ID (\d+)/)[1]
  bot.e.msg = '1'
  assert.match(await bot.navigate(), /当前页/)
  bot.e.msg = '8'
  assert.equal(await bot.navigate(), query('角色 ' + id).text)
})
