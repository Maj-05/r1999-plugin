import test from 'node:test'
import assert from 'node:assert/strict'
import { query, pageResult, detail } from '../lib/query.mjs'
import db from '../lib/db.mjs'

test('character filters intersect rarity, afflatus, damage type and tags', () => {
  const result = query('角色筛选 六星 木 现实')
  assert.deepEqual(result.state.ids, db.characters.filter(r =>
    r.rarity === 6 && r.afflatusName === '木' && r.dmgTypeName === '现实创伤').map(r => r.id))
  assert.match(result.text, /现实创伤/)
  assert.equal(query('角色筛选 治疗 现实创伤 木 6星').text, query('角色 苏芙比').text)
  assert.match(query('角色筛选 精神 现实').text, /没有符合/)
  assert.match(query('角色筛选').text, /用法/)
})

test('psychube tag filters support aliases without matching incidental effect text', () => {
  const result = query('心相筛选 六星 标签:治疗')
  assert.deepEqual(result.state.ids, [30,33,35])
  assert.deepEqual(query('心相筛选 标签：HEAL 6星').state.ids, result.state.ids)
  assert.match(result.text, /Heal/)
  assert.match(query('心相筛选 增幅:Incantation 六星 标签:治疗').text, /ID 33/)
  assert.match(query('心相筛选 六星 ultimate').text, /ID 28/)
  assert.match(query('心相筛选 增幅:').text, /用法/)
  assert.match(query('心相筛选 标签:None').text, /没有符合/)
})

test('filtered pages keep their IDs, labels and displayed numbers for selection', () => {
  for (const command of ['心相筛选 ATK', '角色筛选 输出']) {
    const state = query(command).state
    const next = query(command + ' 第2页')
    assert.deepEqual(pageResult(state, 2), next)
    assert.equal(next.state.page, 2)
    assert.match(next.text, /筛选/)
    assert.ok(next.text.split('\n')[1].startsWith('8. '))
    assert.ok(next.text.split('\n')[1].includes('ID ' + state.ids[7]))
    assert.ok(detail(state.kind, state.ids[7]).includes('ID ' + state.ids[7]))
  }
})
