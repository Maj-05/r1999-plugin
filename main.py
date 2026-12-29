"""重返未来：1999 离线图鉴的 AstrBot 入口。"""
import asyncio
import json
import re
from collections import OrderedDict
from time import monotonic
from pathlib import Path
from weakref import WeakValueDictionary

from astrbot.api import logger
from astrbot.api.event import AstrMessageEvent, filter
from astrbot.api.star import Context, Star


def _card_template():
    # Keep layout and styling identical to the Yunzai template; only translate fixed tokens.
    page = (Path(__file__).resolve().parent / "resources/archive/card.html").read_text(encoding="utf-8")
    page = page.replace("{{each lines line}}", "{% for line in lines %}").replace("{{/each}}", "{% endfor %}")
    for key in ("title", "line.kind", "line.text"):
        page = page.replace("{{" + key + "}}", "{{ " + key + " | e }}")
    return page


def _card_rows(rows):
    for text in rows:
        if not text:
            continue
        kind = ""
        if text.startswith(("『", "【")):
            kind = "section"
        elif text.startswith(("ID ", "第 ", "增幅 ", "类别")):
            kind = "meta"
        elif re.match(r"^[0-9]+(阶|[.])", text):
            kind = "tier"
        yield {"kind": kind, "text": text}


class R1999Plugin(Star):
    def __init__(self, context: Context):
        super().__init__(context)
        self.cli = Path(__file__).resolve().parent / "lib" / "cli.mjs"
        self.slots = asyncio.Semaphore(2)

        self.renders = asyncio.Semaphore(2)
        self.sessions = OrderedDict()
        # Serialize commands from the same chat participant without unbounded locks.
        self.locks = WeakValueDictionary()

    async def lookup(self, command, key=None):
        now = monotonic()
        while self.sessions and next(iter(self.sessions.values()))[0] <= now:
            self.sessions.popitem(last=False)
        request = {"command": command}
        navigating = re.fullmatch(r"[0-9]+|上一页|下一页", command)
        if navigating:
            if key not in self.sessions:
                return "没有有效列表，请先查询，例如 /r1999 角色 六星。", None, False
            request["state"] = self.sessions[key][1]

        result = await self._run(request)
        text = result["text"]
        state = result.get("state")
        if state:
            if key:
                text += "\n5 分钟内可用 /r1999 下一页、/r1999 上一页 或 /r1999 本页显示的序号。"
            else:
                text += "\n在查询末尾加「第2页」翻页，或按 ID 查询详情。"
        return text, state, not navigating

    async def _run(self, request):
        async with self.slots:
            child = await asyncio.create_subprocess_exec(
                "node", str(self.cli), stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
            )
            try:
                payload = json.dumps(request).encode()
                stdout, stderr = await child.communicate(payload)
                if child.returncode:
                    raise RuntimeError(stderr.decode(errors="replace")[:1000])
                return json.loads(stdout)
            finally:
                if child.returncode is None:
                    try:
                        child.kill()
                    except ProcessLookupError:
                        pass
                    await child.wait()

    async def _render(self, rows):
        async with self.renders:
            return await self.html_render(_card_template(), {
                "title": rows[0].strip("【】"), "lines": list(_card_rows(rows[1:]))
            })

    @filter.command("r1999", alias={"1999"})
    async def guide(self, event: AstrMessageEvent):
        """离线图鉴，例如 /r1999 角色 槲寄生 或 /r1999 心相 六星 第2页。"""
        parts = event.get_message_str().strip().split(maxsplit=1)
        command = parts[1] if len(parts) > 1 else "帮助"
        image = command.startswith("图片")
        if image:
            command = command[2:].strip() or "帮助"
        if len(command) > 256:
            yield event.plain_result("查询过长，请限制在 256 字以内。")
            return
        origin = getattr(event, "unified_msg_origin", None)
        sender = getattr(event, "get_sender_id", lambda: None)()
        group = getattr(event, "get_group_id", lambda: None)()
        key = (origin, group, sender) if origin and sender else None
        lock = self.locks.setdefault(key, asyncio.Lock())
        async with lock:
            try:
                text, state, replace = await asyncio.wait_for(self.lookup(command, key), timeout=12)
                result = await self._response(event, text, image)
            except FileNotFoundError:
                text = "请在 AstrBot 所在的运行环境安装 Node.js 20 或更高版本。"
            except asyncio.TimeoutError:
                text = "查询繁忙，请稍后重试。"
            except (OSError, ValueError, RuntimeError, KeyError) as error:
                logger.error(f"r1999 查询失败: {error}")
                text = "图鉴读取失败，请检查插件安装是否完整。"
            else:
                # Only advance after the consumer resumes normally after yield.
                yield result
                if key and (replace or state):
                    self.sessions.pop(key, None)
                    if state:
                        self.sessions[key] = (monotonic() + 300, state)
                        if len(self.sessions) > 512:
                            self.sessions.popitem(last=False)
                return
            yield event.plain_result(text)

    async def _response(self, event, text, image):
        if image and len(text) <= 2400 and len(text.splitlines()) <= 60:
            try:
                url = await asyncio.wait_for(self._render(text.splitlines()), timeout=12)
                if url:
                    return event.image_result(url)
            except Exception as exc:
                logger.error(f"r1999 图片不可用，返回文字: {type(exc).__name__}")
        return event.plain_result(text)
