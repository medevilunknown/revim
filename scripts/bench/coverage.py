# Which changed lines ran, according to Revim and to diff-cover, after random edits that coverage.py measures.
#   python3 -m venv judge && judge/bin/pip install coverage diff-cover
#   python3 scripts/bench/coverage.py judge/bin [seed] [seconds]
# Works in a temporary folder, on copies of modules of Python itself.
import json, os, random, subprocess, sys, sysconfig, tempfile, time, ast
B = os.path.abspath(sys.argv[1]) + "/"; seed0 = int((sys.argv[2:] or [1])[0]); budget = float((sys.argv[3:] or [45])[0])
cli = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../apps/vscode-extension/out/revim.cjs")
top = tempfile.TemporaryDirectory(prefix="revim-coverage-"); work = top.name + "/repo"; os.makedirs(work + "/lib_x"); env = {**os.environ, "REVIM_HOME": top.name + "/home", "GIT_CONFIG_GLOBAL": "/dev/null"}
def sh(*a, ok=True):
    r = subprocess.run(a, cwd=work, env=env, capture_output=True, text=True)
    if ok and r.returncode: raise SystemExit(f"{a}\n{r.stdout[-1500:]}{r.stderr[-1500:]}")
    return r.stdout
std = sysconfig.get_paths()["stdlib"]; mods = ["textwrap", "shlex", "fnmatch", "bisect", "heapq", "colorsys", "graphlib"]
orig = {}
for m in mods: orig[m] = open(f"{std}/{m}.py").read(); open(f"{work}/lib_x/{m}.py", "w").write(orig[m])
open(work + "/lib_x/__init__.py", "w").close()
open(work + "/run_it.py", "w").write("""from lib_x import textwrap, shlex, fnmatch, bisect, heapq, colorsys, graphlib
calls = [lambda: textwrap.fill('some words to wrap ' * 9, 30), lambda: textwrap.dedent('  a\\n  b'), lambda: shlex.split('a "b c" d'), lambda: fnmatch.filter(['a.py', 'b'], '*.py'), lambda: bisect.insort([1, 3], 2), lambda: heapq.nlargest(2, [3, 1, 2]), lambda: colorsys.rgb_to_hls(.1, .5, .3), lambda: list(graphlib.TopologicalSorter({1: [2], 2: [3]}).static_order())]
for call in calls:
    try: call()
    except Exception: pass
""")
sh("git", "init", "-q"); sh("git", "add", "-A"); sh("git", "-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "First"); sh("node", cli, "scan", ".")
end = time.time() + budget; rounds = files = same = lines = missed = stuck = 0; bad = []; n = 0
while time.time() < end:
    rnd = random.Random(seed0 * 10000 + rounds); rounds += 1
    for m in mods:
        src = orig[m].split("\n")
        for _ in range(rnd.randint(0, 6)):
            body = [x for x in ast.walk(ast.parse("\n".join(src))) if isinstance(x, ast.stmt) and not isinstance(x, (ast.ImportFrom, ast.FunctionDef, ast.ClassDef))]
            s = rnd.choice(body); n += 1; k = rnd.random(); pad = " " * s.col_offset; t = list(src)
            if k < .4: t.insert(s.lineno - 1, f"{pad}z{n} = {n}")
            elif k < .6: t.insert(s.lineno - 1, f"{pad}# note {n}")
            elif k < .75: t[s.lineno - 1:s.end_lineno] = [pad + "pass"]
            elif k < .9: t[s.lineno - 1:s.lineno - 1] = [f"{pad}if len('x') > {rnd.choice([0, 5])}:", f"{pad}    y{n} = [", f"{pad}        {n}]"]
            else: t.insert(s.lineno - 1, "")
            try: compile("\n".join(t), m, "exec"); src = t
            except SyntaxError: pass
        open(f"{work}/lib_x/{m}.py", "w").write("\n".join(src))
    # An edit can make a loop endless. Such a round measures nothing.
    try: subprocess.run([B + "coverage", "run", "--source=lib_x", "run_it.py"], cwd=work, env=env, capture_output=True, timeout=4)
    except subprocess.TimeoutExpired: stuck += 1; continue
    kind = rounds % 2; rep = "c.xml" if kind else "c.info"
    sh(B + "coverage", "xml" if kind else "lcov", "-o", rep); sh("node", cli, "import", rep)
    ran = json.loads(sh("node", cli, "changes", "--json"))["changeset"].get("ran") or {"files": [], "outdated": []}
    sh(B + "diff-cover", rep, "--compare-branch=HEAD", "--format", "json:d.json")
    truth = json.load(open(work + "/d.json"))["src_stats"]
    mine = {f["nodeId"][5:]: (f["lines"], sorted(l for a, b in f["missed"] for l in range(a, b + 1))) for f in ran["files"]}
    theirs = {}
    for f, v in truth.items():
        # diff-cover gives a percentage and the missed lines; with covered lines both are known.
        cov = v.get("covered_lines"); mis = sorted(v["violation_lines"]); theirs[f] = (len(cov) + len(mis) if cov is not None else None, mis)
    if ran["outdated"]: bad.append((rounds, "outdated", ran["outdated"]))
    for f in set(mine) | {f for f, v in theirs.items() if v[0] or v[1]}:
        files += 1; a, b = mine.get(f), theirs.get(f)
        if a and b and a[1] == b[1] and (b[0] is None or a[0] == b[0]): same += 1; lines += a[0]; missed += len(a[1])
        else: bad.append((rounds, "xml" if kind else "lcov", f, a, b))
print(json.dumps({"seed": seed0, "rounds": rounds, "endless": stuck, "files": files, "same": same, "lines": lines, "missed": missed, "different": len(bad)})); [print(x) for x in bad[:6]]
sys.exit(1 if bad else 0)
