import { createHash } from 'node:crypto'
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const OUT = path.join(ROOT, 'resources', 'data');
const AFFLATUS_CN = { Beast: '兽', Star: '星', Mineral: '岩', Plant: '木', Intellect: '智', Spirit: '灵' };
const hashes = {}
function readJSON(p) {
  const raw = fs.readFileSync(p)
  hashes[path.basename(p)] = createHash('sha256').update(raw).digest('hex')
  const rows = JSON.parse(raw.toString('utf8'))
  if (!Array.isArray(rows) || !rows.length || rows.some(row => !row || typeof row !== 'object')) {
    throw new Error('构建源无效，保留现有快照 ' + p)
  }
  return rows
}
function rarityName(r) { const m = {6:'六星',5:'五星',4:'四星',3:'三星',2:'二星'}; return m[r] || ('R' + r) }
const arcanists = readJSON(path.join(DATA, 'arcanists.json'));
const characters = arcanists.map(a => ({
  id: a.Id, name: a.Name, rarity: a.Rarity, rarityName: rarityName(a.Rarity),
  afflatus: a.Afflatus, afflatusName: AFFLATUS_CN[a.Afflatus] || a.Afflatus,
  released: !!a.IsReleased,
  insight: (a.Insight || []).length, resonance: (a.Resonance || []).length
}));
characters.sort((a,b)=>b.rarity-a.rarity || a.id-b.id);
// ===== 合并 re1999-data 中文名 + 技能=====
const chnFile = readJSON(path.join(DATA, 'character.json'));
const skillFile = readJSON(path.join(DATA, 'skill.json'));
const skillEffFile = readJSON(path.join(DATA, 'skill_effect.json'));
const skillEffMap = new Map(skillEffFile.map(e => [e.id, e]));
const battleTagFile = readJSON(path.join(DATA, 'character_battle_tag.json'));
const battleTagMap = new Map(battleTagFile.map(t => [String(t.id), t.tagName]));
{
  const skillMap = new Map(skillFile.map(s => [s.id, s]));
  const chnMap = new Map(chnFile.map(c => [c.nameEng, c]));
  let matched = 0;
  for (const c of characters) {
    const zh = chnMap.get(c.name);
    if (!zh) { continue; }
    matched++;
    c.nameZh = zh.name;
    if (zh.dmgType != null) c.dmgTypeName = (zh.dmgType === 1 ? '现实创伤' : zh.dmgType === 2 ? '精神创伤' : String(zh.dmgType));
    if (zh.battleTag) {
      const tgs = String(zh.battleTag).split('#').map(t => battleTagMap.get(t)).filter(Boolean)
      if (tgs.length) c.tags = tgs
    }
    const skillIds = [];
    if (zh.skill) {
      for (const part of String(zh.skill).split('|')) {
        const seg = part.split('#');
        const slot = Number(seg[0]) || 0;
        for (let i = 1; i < seg.length; i++) {
          const id = Number(seg[i]);
          const sk = skillMap.get(id);
          if (sk) { const eff = skillEffMap.get(sk.skillEffect); skillIds.push({ slot, tier: i, id, name: sk.name || ('技能' + id), desc: sk.desc_art || '', effect: eff ? eff.desc : '' }); }
        }
      }
    }
    if (zh.exSkill) {
      const sk = skillMap.get(Number(zh.exSkill));
      if (sk) c.ritual = { id: Number(zh.exSkill), name: sk.name || ('仪式' + zh.exSkill), desc: sk.desc_art || '', effect: skillEffMap?.get(sk.skillEffect)?.desc || '' };
    }
    c.skills = skillIds;
  }
  console.log('合并中文名+技能: ' + matched + '/' + characters.length);
  if (!matched || !characters.some(c => c.skills?.length)) throw new Error('缺少中文或技能关联')
}
const psychubes = (readJSON(path.join(DATA, 'psychubes.json'))).map(p => ({
  id: p.Id, name: p.Name, rarity: p.Rarity, rarityName: rarityName(p.Rarity),
  tag: p.Tag, impression: p.Impression || '', amplification: p.Amplification || []
})).sort((a,b)=>b.rarity-a.rarity || a.id-b.id);
const items = (readJSON(path.join(DATA, 'items.json')));
const itemsOut = items.map(i => ({
  id: i.Id, name: i.Name, category: i.Category, description: i.Description, source: i.Source, usage: i.Usage, rarity: i.Rarity ?? null, rarityName: i.Rarity != null ? rarityName(i.Rarity) : ''
}));
if (![characters, psychubes, itemsOut].every(rows => rows.length > 0)) throw new Error('构建源不完整，保留现有快照')
for (const [name, rows] of Object.entries({characters, psychubes, items: itemsOut})) {
  const index = new Map(rows.map(row => [row.id, row]))
  if (index.size !== rows.length || rows.some(row => row.id == null || (!row.name && name !== 'psychubes'))) throw new Error('无效编号或名称 ' + name)
  const file = path.join(OUT, name + '.json')
  if (!fs.existsSync(file)) continue
  for (const old of JSON.parse(fs.readFileSync(file, 'utf8'))) {
    const next = index.get(old.id)
    if (!next || (old.ritual?.effect && !next.ritual?.effect) || (old.name && !next.name) || (old.nameZh && !next.nameZh) || (old.ritual && !next.ritual) ||
        (old.tags?.length && !next.tags?.length) || old.skills?.some(skill => {
          const current = next.skills?.find(s => s.slot === skill.slot && s.tier === skill.tier)
          return !current || (skill.effect && !current.effect)
        })) throw new Error('快照缺失记录或中文关联 ' + name + ' ' + old.id)
  }
}
const sources = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8'))
for (const source of Object.values(sources)) {
  for (const [file, digest] of Object.entries(source.sha256)) {
    if (hashes[file] !== digest) throw new Error('来源版本不符，请核对修订与校验值 ' + file)
  }
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'characters.json'), JSON.stringify(characters));
fs.writeFileSync(path.join(OUT, 'psychubes.json'), JSON.stringify(psychubes));
fs.writeFileSync(path.join(OUT, 'items.json'), JSON.stringify(itemsOut));
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ builtAt: new Date().toISOString(), sourceVersion: 'kornblume-raw', sources }));
console.log('build done: characters=' + characters.length + ' psychubes=' + psychubes.length + ' items=' + itemsOut.length);
