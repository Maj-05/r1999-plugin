import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

test('AstrBot pages, displayed numbers, isolation, expiry and skill cursors', t => {
  const win = process.platform === 'win32'
  const python = win ? 'py' : 'python3'
  const prefix = win ? ['-3'] : []
  if (spawnSync(python, [...prefix, '--version']).status !== 0) return t.skip('Python unavailable')
  const code = String.raw`
import asyncio, re, runpy, sys, types
for name in ['astrbot','astrbot.api','astrbot.api.event','astrbot.api.star']:
    sys.modules[name] = types.ModuleType(name)
sys.modules['astrbot.api'].logger = types.SimpleNamespace(error=print)
sys.modules['astrbot.api.event'].filter = types.SimpleNamespace(command=lambda *a, **kw: lambda fn: fn)
sys.modules['astrbot.api.event'].AstrMessageEvent = object
class Star:
    def __init__(self, context): pass
star = sys.modules['astrbot.api.star']
star.Star, star.Context = Star, object
Plugin = runpy.run_path("main.py")["R1999Plugin"]
async def run():
    bot = Plugin(None)
    async def send(cmd, sender='1', origin='qq', group='a'):
        e = types.SimpleNamespace(
            get_message_str=lambda: '/r1999 ' + cmd,
            unified_msg_origin=origin, get_sender_id=lambda: sender,
            get_group_id=lambda: group, plain_result=str, image_result=lambda url: "card:" + url)
        return [r async for r in bot.guide(e)][0]
    async def render(template, data):
        assert "槲寄生" in data["title"] and data["lines"]
        assert "{{ title | e }}" in template and "{{each" not in template
        return "ok"
    assert "ID 10001" in await send("图片 角色 槲寄生")
    bot.html_render = render
    assert "card:ok" == await send("图片 角色 槲寄生")
    assert "第 1/" in await send("角色 六星")
    assert '第一页' in await send('上一页')
    assert '没有有效列表' in await send('1', sender='2')
    assert '没有有效列表' in await send('下一页', group='b')
    assert '没有有效列表' in await send('1', origin='other')
    page = await send('下一页')
    assert '第 2/' in page, page
    assert '当前页' in await send('1')
    ident = re.search(r'\n8\..*?ID (\d+)', page)[1]
    assert 'ID ' + ident in await send('8')
    assert '第 1/' in await send('上一页')
    await send('技能 精神创伤')
    page = await send('下一页')
    assert page == await send('技能 精神创伤 第2页')
    assert 'ID ' + re.search(r'\n8\..*?ID (\d+)', page)[1] in await send('8')
    key = next(iter(bot.sessions))
    bot.sessions[key] = (0, bot.sessions[key][1])
    assert '没有有效列表' in await send('8')
    assert '第2页' in await send('角色 六星', sender=None)
    assert '没有有效列表' in await send('1', sender=None)
asyncio.run(run())
`
  const run = spawnSync(python, [...prefix, '-B', '-c', code], {
    cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8', timeout: 30000,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
  })
  assert.equal(run.status, 0, run.stderr || run.stdout)
})
