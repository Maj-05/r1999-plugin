import { fileURLToPath } from 'node:url'
import { basename } from 'node:path'

const pluginName = basename(fileURLToPath(new URL('../', import.meta.url)))
let active = 0

export function cardData(text) {
  const [title, ...rows] = text.split('\n')
  const lines = rows.filter(Boolean).map(text => ({
    kind: /^[『【]/.test(text) ? 'section' : /^(ID |第 |增幅 |类别)/.test(text) ? 'meta' : /^\d+(阶|\.)/.test(text) ? 'tier' : '',
    text
  }))
  return { title: title.replace(/^【(.*)】$/, '$1'), lines }
}

export async function renderCard(event, text) {
  if (!event.runtime?.render || active >= 2 || text.length > 2400 || text.split('\n').length > 60) return false
  active++
  try {
    return (await event.runtime.render(pluginName, 'archive/card', cardData(text), { scale: 1.3 })) !== false
  } catch {
    return false
  } finally {
    active--
  }
}
