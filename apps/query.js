import { renderCard } from '../lib/card.mjs'
import { rulePrefix } from '../lib/constants.mjs'
import { query, detail, pageResult, size } from '../lib/query.mjs'
import { rememberSelect, peekSelect, clearSelect } from '../lib/selection.mjs'

// Only retain a session while it has outstanding replies.
const pending = new Map()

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
  lookup() {
    const command = this.command()
    const image = command.startsWith('图片')
    const term = image ? command.slice(2).trim() : command
    if (image && /^(上一页|下一页|[1-9]\d*)$/.test(term)) return this.queueNavigation(term, true)
    return this.enqueue(() => {
      const result = query(term)
      return this.send(result, image, true)
    })
  }
  async enqueue(task) {
    const key = JSON.stringify(this.keys())
    const previous = pending.get(key)
    const current = (previous ?? Promise.resolve()).then(task, task)
    pending.set(key, current)
    try {
      return await current
    } finally {
      if (pending.get(key) === current) pending.delete(key)
    }
  }
  async send(result, image, replace = false) {
    if (result.state) {
      result.text += '\n回复显示的序号看详情，或发送 #1999下一页 / #1999上一页。'
    }
    const sent = image && await renderCard(this.e, result.text) ? true : await this.reply(result.text)
    if (sent !== false) {
      if (result.state) rememberSelect(...this.keys(), result.state)
      else if (replace) clearSelect(...this.keys())
    }
    return sent
  }
  navigate() {
    return this.queueNavigation(this.command(), false)
  }
  queueNavigation(cmd, image) {
    return this.enqueue(() => this.select(cmd, image))
  }
  select(cmd, image) {
    const state = peekSelect(...this.keys())
    if (!state) return image ? this.reply('没有有效列表，请先查询。') : false
    if (/^\d+$/.test(cmd)) {
      const index = Number(cmd) - 1
      if (index < (state.page - 1) * size || index >= state.page * size) return this.reply('请回复当前页显示的序号')
      const id = state.ids[index]
      return this.send({ text: id == null ? '序号超出范围' : detail(state.kind, id) }, image)
    }
    const page = state.page + (cmd === '下一页' ? 1 : -1)
    if (page < 1) return this.reply('已是第一页。')
    if ((page - 1) * size >= state.ids.length) return this.reply('已是最后一页。')
    return this.send(pageResult(state, page), image)
  }
}
