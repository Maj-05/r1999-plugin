import { renderCard } from '../lib/card.mjs'
import { rulePrefix } from '../lib/constants.mjs'
import { query, detail, pageResult, size } from '../lib/query.mjs'
import { rememberSelect, peekSelect, clearSelect } from '../lib/selection.mjs'

export class R1999Query extends plugin {
  constructor() {
    super({ name: '[r1999]图鉴', dsc: '重返未来1999图鉴查询', event: 'message', priority: 500, rule: [
      { reg: '^[#/]r?1999\\s*图片.+$', fnc: 'lookup' },
      { reg: '^' + rulePrefix + '(?:(?:角色|人物|arcanist|心相|psychube|物品|item).*|(?:图鉴状态|状态)\\s*)$', fnc: 'lookup' },
      { reg: '^[#/]r?1999\\s*技能.*$', fnc: 'lookup' },
      { reg: '^[#/](?:r?1999)\\s*(?:帮助)?$', fnc: 'lookup' },
      { reg: '^' + rulePrefix + '(下一页|上一页|[1-9]\\d*)\\s*$|^[1-9]\\d*$', fnc: 'navigate' }
    ] })
  }
  keys() {
    const e = this.e
    return [String(e.user_id), JSON.stringify([e.self_id, e.group_id, e.guild_id, e.channel_id, e.session_id])]
  }
  command() {
    return String(this.e.msg).replace(/^[#/](?:r?1999)?\s*/i, '').trim()
  }
  async lookup() {
    const command = this.command()
    const image = command.startsWith('图片')
    const result = query(image ? command.slice(2).trim() : command)
    clearSelect(...this.keys())
    return this.send(result, image)
  }
  async send(result, image = false) {
    if (result.state) {
      rememberSelect(...this.keys(), result.state)
      result.text += '\n回复显示的序号看详情，或发送 #1999下一页 / #1999上一页。'
    }
    if (image && await renderCard(this.e, result.text)) return true
    return this.reply(result.text)
  }
  async navigate() {
    const state = peekSelect(...this.keys())
    if (!state) return false
    const cmd = this.command()
    if (/^\d+$/.test(cmd)) {
      const index = Number(cmd) - 1
      if (index < (state.page - 1) * size || index >= state.page * size) return this.reply('请回复当前页显示的序号')
      const id = state.ids[index]
      return this.reply(id == null ? '序号超出范围' : detail(state.kind, id))
    }
    return this.send(pageResult(state, state.page + (cmd === '下一页' ? 1 : -1)))
  }
}
