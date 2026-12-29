import db from './db.mjs'

const kinds = { 角色: 'character', 人物: 'character', arcanist: 'character', 心相: 'psychube', psychube: 'psychube', 物品: 'item', item: 'item' }
const sources = {
  character: { label: '角色', get: id => db.getCharacter(id), find: q => db.searchCharacter(q) },
  psychube: { label: '心相', get: id => db.getPsychube(id), find: q => db.searchPsychube(q) },
  item: { label: '物品', get: id => db.getItem(id), find: q => db.searchItem(q) }
}
const digits = '一二三四五六'
const help = '【重返未来：1999 图鉴】\n角色 槲寄生 · 角色 Druvis III\n角色 六星 木 · 角色 六星 第2页\n角色对比 槲寄生，37 · 角色技能 治疗\n角色筛选 六星 木 现实 · 心相筛选 六星 Ultimate\n心相 Gluttony · 物品 87 · 图鉴状态\n图片 角色 槲寄生（云崽用 #1999图片）\n按显示的 ID 查询详情。'
export const size = 7

function title(row) {
  return row.nameZh && row.nameZh !== row.name ? row.nameZh + '（' + row.name + '）' : row.name
}

export function detail(kind, id) {
  const row = sources[kind].get(id)
  const lines = ['【' + title(row) + '】', ['ID ' + id, row.rarityName, row.afflatusName, row.dmgTypeName].filter(Boolean).join(' ｜ ')]
  if (kind === 'character') {
    if (!row.released) lines.push('英文源标记：未实装（不代表本地区状态）')
    if (row.skills?.some(s => s.name === '技能' + s.id)) lines.push('中文源技能名称不完整，编号和效果仅供参考。')
    if (row.tags?.length) lines.push(row.tags.join(' / '))
    const groups = new Map()
    for (const skill of row.skills || []) {
      if (!groups.has(skill.name)) groups.set(skill.name, [])
      groups.get(skill.name).push(skill)
    }
    for (const [name, skills] of groups) {
      lines.push('『' + name + '』')
      if (skills[0].desc) lines.push(skills[0].desc)
      for (const skill of skills) {
        if (skill.effect) lines.push((skill.tier ? skill.tier + '阶 ' : '') + skill.effect)
      }
    }
    if (row.ritual) lines.push('【至终的仪式】' + row.ritual.name, row.ritual.desc, row.ritual.effect)
  }
  if (row.tag && row.tag !== 'None') lines.push(row.tag)
  for (const level of row.amplification || []) {
    if (level.Effect) lines.push('增幅 ' + level.Id + ' ｜ ' + level.Effect)
  }
  if (row.category) lines.push('类别 ｜ ' + row.category)
  if (row.description) lines.push(row.description)
  if (row.source) lines.push('来源 ｜ ' + row.source)
  if (row.usage) lines.push('用途 ｜ ' + row.usage)
  if (row.impression) lines.push('【印象】', row.impression)
  return lines.filter(Boolean).join('\n')
}

function compareCharacters(args) {
  const pair = args.trim().split(/[,，、]/.test(args) ? /[,，、]/ : /\s+/).map(v => v.trim())
  if (pair.length !== 2 || pair.some(v => !v)) {
    return { text: '用法：角色对比 槲寄生，37。英文多词名请用逗号分隔，也可输入两个 ID。' }
  }
  const rows = []
  for (const key of pair) {
    const exact = /^\d+$/.test(key) && db.getCharacter(key)
    const ids = exact ? [exact.id] : db.searchCharacter(key)
    if (!ids.length) return { text: '未找到角色「' + key + '」' }
    if (ids.length > 1) {
      const options = ids.slice(0, 7).map(id => title(db.getCharacter(id)) + ' · ' + id)
      return { text: '「' + key + '」匹配多个角色，请指定 ID：\n' + options.join('\n') }
    }
    rows.push(db.getCharacter(ids[0]))
  }
  if (rows[0].id === rows[1].id) return { text: '两个目标是同一角色，请更换其中一个。' }
  const lines = ['【角色对比】']
  for (const row of rows) {
    lines.push(title(row) + ' ｜ ID ' + row.id,
      [row.rarityName, row.afflatusName, row.dmgTypeName, !row.released && '英文源标记：未实装（不代表本地区状态）'].filter(Boolean).join(' · '),
      '定位：' + (row.tags?.join(' / ') || '未收录'),
      '技能：' + ([...new Set(row.skills?.map(skill => skill.name))].join(' / ') || '未收录'),
      '仪式：' + (row.ritual?.name || '未收录'), row.ritual?.effect)
  }
  return { text: lines.filter(Boolean).join('\n') }
}

function matchedSkills(row, keyword) {
  const names = new Set()
  for (const skill of [...(row.skills || []), row.ritual]) {
    if (skill && [skill.name, skill.effect, skill.desc].some(v => v?.toLowerCase().includes(keyword))) {
      names.add((skill === row.ritual ? '仪式·' : '') + skill.name)
    }
  }
  return [...names]
}

function skillSearch(args) {
  const tail = args.trim().match(/^(.*?)(?:\s+第\s*(\d+)\s*页)?$/)
  const skill = tail?.[1].trim().toLowerCase()
  if (!skill) return { text: '用法：角色技能 治疗 第2页。按技能和仪式的名称、描述、效果检索。' }
  const ids = db.characters.filter(row => matchedSkills(row, skill).length).map(row => row.id)
  if (!ids.length) return { text: '未找到技能或仪式「' + skill + '」' }
  if (ids.length === 1) return { text: detail('character', ids[0]) }
  return pageResult({ kind: 'character', ids, skill }, Number(tail[2]) || 1)
}

const tagAliases = new Map([['攻击', 'atk'], ['治疗', 'heal'], ['暴击', 'critical'], ['生存', 'survival']])

function catalogFilter(kind, args, page) {
  const character = kind === 'character'
  const usage = character
    ? '用法：角色筛选 六星 木 现实 治疗。可按星级、灵感、创伤和定位组合。'
    : '用法：心相筛选 六星 Ultimate。支持 标签:治疗、增幅:critical，增幅为英文。'
  if (!args) return { text: usage }
  const tests = []
  for (const token of args.toLowerCase().split(/\s+/)) {
    const rarity = token.match(/^([一二三四五六1-6])星?$/)
    if (rarity) {
      const stars = Number(rarity[1]) || digits.indexOf(rarity[1]) + 1
      tests.push(row => row.rarity === stars)
    } else if (character) {
      if (/^[兽星岩木灵智]$/.test(token)) tests.push(row => row.afflatusName === token)
      else if (/^(现实|精神)(创伤)?$/.test(token)) tests.push(row => row.dmgTypeName?.startsWith(token))
      else tests.push(row => row.tags?.includes(token))
    } else {
      const scope = token.match(/^(标签|增幅)[:：]/)?.[1]
      const word = scope ? token.slice(3) : token
      if (!word) return { text: usage }
      const tag = tagAliases.get(word) || word
      tests.push(row => {
        const tags = row.tag && row.tag !== 'None' ? row.tag.toLowerCase().split(/,\s*/) : []
        if (scope !== '增幅' && tags.includes(tag)) return true
        return scope !== '标签' && row.amplification?.some(level => level.Effect?.toLowerCase().includes(word))
      })
    }
  }
  const rows = character ? db.characters : db.psychubes
  const ids = rows.filter(row => tests.every(test => test(row))).map(row => row.id)
  if (!ids.length) return { text: '没有符合条件的' + sources[kind].label + '，请减少条件。' }
  if (ids.length === 1) return { text: detail(kind, ids[0]) }
  return pageResult({ kind, ids, filter: args }, page)
}

export function pageResult(state, requested) {
  const { kind, ids } = state
  const pages = Math.ceil(ids.length / size)
  const page = Math.min(pages, Math.max(1, requested))
  const start = (page - 1) * size
  const lines = ids.slice(start, start + size).map((id, i) => {
    const row = sources[kind].get(id)
    const facets = state.filter
      ? [row.dmgTypeName, row.tags?.join('/'), row.tag !== 'None' && row.tag] : []
    const matches = state.skill ? ' ｜ ' + matchedSkills(row, state.skill).join(' / ') : ''
    return (start + i + 1) + '. ' + title(row) + ' ｜ ' + [row.rarityName, row.afflatusName, row.released === false && '英文源未实装', ...facets, 'ID ' + id].filter(Boolean).join(' · ') + matches
  })
  const label = state.filter ? sources[kind].label + '筛选 · ' + state.filter : state.skill ? '角色技能 · ' + state.skill : sources[kind].label
  return { text: ['【' + label + '】共 ' + ids.length + ' 条', ...lines, '第 ' + page + '/' + pages + ' 页'].join('\n'), state: { kind, ids, page, ...(state.skill && { skill: state.skill }), ...(state.filter && { filter: state.filter }) } }
}

export function query(command) {
  const raw = command.trim()
  if (!db.load()) return { text: '图鉴数据不完整，请重新安装完整插件包。' }
  if (/^(图鉴状态|状态)$/.test(raw)) {
    const s = db.stats()
    return { text: '【1999 图鉴】角色 ' + s.characters + ' · 心相 ' + s.psychubes + ' · 物品 ' + s.items + '\n快照构建于 ' + s.builtAt }
  }
  if (raw.startsWith('角色对比')) return compareCharacters(raw.slice(4))
  if (/^(?:角色)?技能/.test(raw)) return skillSearch(raw.replace(/^(?:角色)?技能/, ''))
  const match = raw.match(/^(角色|人物|arcanist|心相|psychube|物品|item)\s*(.*)$/i)
  if (!match) return { text: help }
  const kind = kinds[match[1].toLowerCase()]
  const tail = match[2].match(/^(.*?)(?:\s+第\s*(\d+)\s*页)?$/)
  const q = tail[1].trim()
  if (kind !== 'item' && q.startsWith('筛选')) return catalogFilter(kind, q.slice(2).trim(), Number(tail[2]) || 1)
  if (!q && kind === 'character') {
    db.load()
    const counts = obj => Object.entries(obj).map(([key, n]) => key + ' ' + n).join(' · ')
    return { text: '【角色分布】\n' + counts(db.rarityCounts()) + '\n' + counts(db.afflatusCounts()) + '\n' + help }
  }
  if (!q) return { text: help }
  const filters = q.split(/\s+/)
  const criteria = []
  for (const token of filters) {
    const rarity = token.match(/^([一二三四五六1-6])星?$/)
    if (rarity) criteria.push(row => row.rarity === (Number(rarity[1]) || digits.indexOf(rarity[1]) + 1))
    else if (kind === 'character' && /^[兽星岩木灵智]$/.test(token)) criteria.push(row => row.afflatusName === token)
    else break
  }
  const filtered = criteria.length === filters.length
  db.load()
  const rows = { character: db.characters, psychube: db.psychubes, item: db.items }[kind]
  // Bare numeric IDs have priority; use “六星” or “6星” for filters.
  const exactId = /^\d+$/.test(q) && sources[kind].get(q)
  if (exactId) return { text: detail(kind, exactId.id) }
  // A bare digit can also be a character's name (e.g. 6); 6星 remains a filter.
  const numericName = kind === 'character' && /^[1-6]$/.test(q) &&
    rows.some(row => row.name === q || row.nameZh === q)
  const ids = filtered && !numericName
    ? rows.filter(row => criteria.every(test => test(row))).map(row => row.id)
    : sources[kind].find(q)
  if (!ids.length) return { text: '未找到' + sources[kind].label + '「' + q + '」' }
  if (ids.length === 1) return { text: detail(kind, ids[0]) }
  return pageResult({ kind, ids }, Number(tail[2]) || 1)
}
