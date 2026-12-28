"""Asks Serena, through its own MCP server, who references each definition. Usage: python serena_uses.py <serena> <project folder> <truth.json> <out.json> [limit]"""
import asyncio, json, re, sys, time
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
import os

async def main():
    serena, root, truth, out = sys.argv[1:5]; limit = int(sys.argv[5]) if len(sys.argv) > 5 else None
    items = json.load(open(truth))["definitions"][:limit]
    server = StdioServerParameters(command=serena, args=["start-mcp-server", "--project", root, "--context", "agent", "--agent-interface", "tools", "--enable-web-dashboard", "false", "--log-level", "ERROR"], env=dict(os.environ))
    async with stdio_client(server, errlog=open(out + ".log", "w")) as (read, write), ClientSession(read, write) as session:
        await session.initialize()
        if limit: print([tool.name for tool in (await session.list_tools()).tools])
        answers, begun, times = [], time.time(), []
        for item in items:
            at = time.time(); result = await session.call_tool("find_referencing_symbols", {"name_path": item["name"], "relative_path": item["file"], "max_answer_chars": 50_000_000})
            text = "\n".join(part.text for part in result.content if hasattr(part, "text"))
            # A name with several signatures is refused with a list of exact names. Any agent would ask again with those.
            if "Found multiple" in text:
                places = {}
                for exact in dict.fromkeys(re.findall(r'"name_path": "([^"]+)"', text)):
                    if exact.split("[")[0] != item["name"]: continue
                    again = await session.call_tool("find_referencing_symbols", {"name_path": exact, "relative_path": item["file"], "max_answer_chars": 50_000_000})
                    try: places.update(json.loads(again.content[0].text))
                    except ValueError: pass
                text = json.dumps(places)
            times.append(time.time() - at)
            answers.append({**item, "text": text})
            if limit: print(item, round(times[-1], 2), text[:600])
        times.sort()
        json.dump({"seconds": time.time() - begun, "median": times[len(times) // 2], "answers": answers}, open(out, "w"))
        print(root, len(items), "questions", round(time.time() - begun, 1), "s")
asyncio.run(main())
