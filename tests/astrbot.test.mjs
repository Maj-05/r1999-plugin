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
    def stream(cmd, sender='1', origin='qq', group='a'):
        e = types.SimpleNamespace(
            get_message_str=lambda: '/r1999 ' + cmd,
            unified_msg_origin=origin, get_sender_id=lambda: sender,
            get_group_id=lambda: group, plain_result=str, image_result=lambda url: "card:" + url)
        return bot.guide(e)
    async def send(*args, **kwargs):
        return [r async for r in stream(*args, **kwargs)][0]
    async def render(template, data):
        assert "槲寄生" in data["title"] and data["lines"]
        assert "{{ title | e }}" in template and "{{each" not in template
        return "ok"
    assert "ID 10001" in await send("图片 角色 槲寄生")
    assert "ID 10064" in await send("角色 6")
    for name, skill in [("爱丝琳","请勿回头"), ("诺格青枝","技能名称不完整"), ("波泽蒂","泥浆调和")]:
        result = await send("角色 " + name)
        assert "英文源标记：未实装" in result and skill in result and "3阶 " in result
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
    started, release = asyncio.Event(), asyncio.Event()
    async def delayed(template, data):
        started.set()
        await release.wait()
        return data["lines"][0]["text"]
    bot.html_render = delayed
    output = []
    async def record(cmd):
        output.append(await send(cmd))
    image = asyncio.create_task(record("图片 角色 六星"))
    await started.wait()
    text = asyncio.create_task(record("心相筛选 ATK"))
    try:
        await send("角色 六星", group="other")
        assert "ID 10001" in await send("1", group="other")
    finally:
        release.set()
    await asyncio.gather(image, text)
    output.append(await send("1"))
    ids = [re.search(r"ID (\d+)", msg)[1] for msg in output]
    assert ids == ["10001", "28", "28"], ids
    page = await send("图片 下一页")
    assert page.startswith("card:8.")
    assert re.search(r"ID \d+", page)[0] in await send("8")
    async def broken(template, data):
        raise RuntimeError("render failed")
    bot.html_render = broken
    assert "ID 28" in await send("图片 心相筛选 ATK")
    assert "ID 28" in await send("1")
    assert "ID 10001" in await send("角色 10001")
    assert "没有有效列表" in await send("1")
    await send("角色 六星")
    failed = stream("心相筛选 ATK")
    assert "ID 28" in await failed.__anext__()
    waiting = asyncio.create_task(send("1"))
    await asyncio.sleep(0)
    assert not waiting.done()
    try:
        await failed.athrow(OSError("send failed"))
    except OSError:
        pass
    else:
        raise AssertionError("send failure swallowed")
    assert "ID 10001" in await waiting
    cancelled = stream("下一页")
    assert "第 2/" in await cancelled.__anext__()
    await cancelled.aclose()
    assert "ID 10001" in await send("1")
    assert not any(lock.locked() for lock in bot.locks.values())
asyncio.run(run())
`
  const run = spawnSync(python, [...prefix, '-B', '-c', code], {
    cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8', timeout: 30000,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
  })
  assert.equal(run.status, 0, run.stderr || run.stdout)
})
