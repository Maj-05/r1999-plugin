import test from 'node:test'
import assert from 'node:assert/strict'
import { query } from '../lib/query.mjs'
import { renderCard } from '../lib/card.mjs'

test('explicit card renders; failure and oversized cards fall back to text', async () => {
  globalThis.plugin = class { constructor(o) { Object.assign(this, o) } }
  const { R1999Query } = await import('../apps/query.js')
  const app = new R1999Query()
  let data
  app.e = { msg: '#1999图片 角色 槲寄生', user_id: 1, runtime: {
    render(_, path, card) { data = { path, card }; return true }
  } }
  app.reply = text => text
  assert.ok(app.rule.some(r => new RegExp(r.reg).test(app.e.msg)))
  assert.equal(await app.lookup(), true)
  assert.equal(data.path, 'archive/card')
  assert.match(data.card.title, /槲寄生/)
  assert.ok(data.card.lines.some(r => r.kind === 'tier'))
  assert.equal(await renderCard(app.e, 'a'.repeat(2401)), false)
  app.e.runtime.render = () => { throw Error('offline') }
  assert.equal(await app.lookup(), query('角色 槲寄生').text)
})
