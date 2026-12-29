import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

for (const missing of ['character','skill','skill_effect','character_battle_tag','arcanists','psychubes','items']) {
  test('missing ' + missing + ' preserves all four files', t => {
    const dir = mkdtempSync(join(tmpdir(), 'r1999-'))
    t.after(() => rmSync(dir, {recursive:true, force:true}))
    for (const sub of ['scripts','data','resources/data']) mkdirSync(join(dir, sub), {recursive:true})
    copyFileSync(new URL('../scripts/build_data.mjs', import.meta.url), join(dir, 'scripts/build_data.mjs'))
    const sources = {
      arcanists: [{Id:1,Name:'test',IsReleased:true}], psychubes: [{Id:2,Name:'p'}], items: [{Id:3,Name:'i'}],
      character: [{id:1,nameEng:'test',name:'测',skill:'1#5',battleTag:'1'}],
      skill: [{id:5,skillEffect:6,name:'技能'}], skill_effect: [{id:6,desc:'效果'}], character_battle_tag: [{id:1,tagName:'标签'}]
    }
    for (const [name, rows] of Object.entries(sources)) {
      if (name !== missing) writeFileSync(join(dir,'data',name+'.json'), JSON.stringify(rows))
    }
    const files = ['characters','psychubes','items','meta'].map(name => join(dir,'resources/data',name+'.json'))
    for (const file of files) writeFileSync(file, '[]')
    const result = spawnSync(process.execPath, ['scripts/build_data.mjs'], {cwd:dir, encoding:'utf8'})
    assert.deepEqual(files.map(file => readFileSync(file,'utf8')), files.map(() => '[]'))
    assert.notEqual(result.status, 0)
    assert.ok(result.stderr.includes(missing + '.json'), result.stderr)
  })
}
