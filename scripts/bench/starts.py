"""Compares where Revim says a project starts with what the project's own tools say.

    python3 scripts/bench/starts.py <folder with architecture.revim> [...]

Truth: `cargo metadata` for Rust, `go list` for Go, tomllib and Python's own module finder for pyproject.toml, and Node's own resolution rules, applied by
Node, for package.json. None of them builds or runs the project. Files in examples and tests are compared too.
`go list` leaves out folders that start with a dot and files marked "ignore", which can still be run by name.
Tools that are not installed are named and skipped.
"""
import json, os, shutil, subprocess, sys, tempfile
import tomllib
from pathlib import Path

SKIP = {"node_modules", ".git", "target", "dist", "build", "vendor", ".revim"}
def files(root, name):
    for folder, inner, names in os.walk(root):
        inner[:] = [item for item in inner if item not in SKIP]
        if name in names: yield Path(folder) / name
def run(command, cwd, env=None):
    return subprocess.run(command, cwd=cwd, capture_output=True, text=True, timeout=50, env={**os.environ, **(env or {})})

def rust(root):
    truth = set()
    for manifest in files(root, "Cargo.toml"):
        # The nearest workspace answers for its members, so each manifest is asked alone.
        said = run(["cargo", "metadata", "--no-deps", "--offline", "--format-version", "1", "--manifest-path", str(manifest)], "/")
        if said.returncode: continue
        for package in json.loads(said.stdout)["packages"]:
            for target in package["targets"]:
                if set(target["kind"]) & {"bin", "lib", "rlib", "cdylib", "staticlib", "dylib", "proc-macro"}: truth.add(os.path.relpath(target["src_path"], root))
    return truth
def golang(root):
    truth = set()
    for manifest in files(root, "go.mod"):
        module = next((line for line in manifest.read_text().splitlines() if line.startswith("module ")), None)
        if not module: continue  # Not a real one, such as sample text for a highlighter.
        # The installed Go refuses a project that asks for a newer one, so it gets the module's name without that wish.
        with tempfile.TemporaryDirectory() as folder:
            alone = Path(folder) / "go.mod"; alone.write_text(module + "\n")
            said = run(["go", "list", "-e", "-find", f"-modfile={alone}", "-json=Name,Dir,GoFiles", "./..."], manifest.parent, {"GOFLAGS": "-mod=mod", "GOPROXY": "off", "GOTOOLCHAIN": "local", "GOWORK": "off"})
        if "matched no packages" in said.stderr: continue
        if not said.stdout.strip(): raise SystemExit(f"go list gave no answer for {manifest}: {said.stderr[:300]}")
        reader, text = json.JSONDecoder(), said.stdout.strip()
        while text:
            package, end = reader.raw_decode(text); text = text[end:].strip()
            if package.get("Name") == "main":
                # Only the file with the function is the start; gofmt puts it at the start of a line.
                truth |= {os.path.relpath(Path(package["Dir"]) / name, root) for name in package.get("GoFiles") or [] if "\nfunc main()" in (Path(package["Dir"]) / name).read_text()}
    return truth
def python(root):
    truth = set()
    for manifest in files(root, "pyproject.toml"):
        data = tomllib.loads(manifest.read_text())
        named = {**data.get("project", {}).get("scripts", {}), **data.get("project", {}).get("gui-scripts", {}), **data.get("tool", {}).get("poetry", {}).get("scripts", {})}
        for value in named.values():
            if not isinstance(value, str): continue
            module = value.split(":")[0].replace(".", "/")
            for base in ["", "src/"]:
                for end in [".py", "/__init__.py"]:
                    if (manifest.parent / f"{base}{module}{end}").is_file(): truth.add(os.path.relpath(manifest.parent / f"{base}{module}{end}", root))
        # Python itself says which file it would load for the package's name. Looking for it does not run it.
        name = data.get("project", {}).get("name") or data.get("tool", {}).get("poetry", {}).get("name")
        if name:
            ask = "import importlib.machinery as m,sys;s=m.PathFinder.find_spec(sys.argv[1],sys.argv[2:]);print(s.origin if s and s.origin else '')"
            origin = subprocess.run([sys.executable, "-I", "-c", ask, name.replace("-", "_").replace(".", "_").lower(), str(manifest.parent), str(manifest.parent / "src")], capture_output=True, text=True, timeout=20).stdout.strip()
            if origin.endswith("__init__.py"): truth.add(os.path.relpath(origin, root))
    return truth
NODE = """const fs=require('fs'),path=require('path'),{createRequire}=require('module');const out=[];
for(const m of JSON.parse(fs.readFileSync(0))){let p;try{p=JSON.parse(fs.readFileSync(m))}catch{continue}const d=path.dirname(m),add=f=>{try{out.push(fs.realpathSync(f))}catch{}};
for(const b of typeof p.bin==='string'?[p.bin]:Object.values(p.bin||{}))add(path.resolve(d,b));
if(p.private&&!p.main&&!p.exports||!p.name)continue;const r=createRequire(path.join(d,'x.js'));
try{add(p.exports?r.resolve(p.name):r.resolve(d))}catch{}}console.log(JSON.stringify(out))"""
def node(root):
    said = subprocess.run(["node", "-e", NODE], input=json.dumps([str(item) for item in files(root, "package.json")]), capture_output=True, text=True, timeout=50)
    return {os.path.relpath(item, root) for item in json.loads(said.stdout)}

KINDS = [("cargo", rust, "Cargo.toml"), ("go", golang, "go.mod"), ("python3", python, "pyproject.toml"), ("node", node, "package.json")]
missed_all = wrong_all = right_all = 0
for name in sys.argv[1:]:
    root = Path(name).resolve(); document = json.loads((root / "architecture.revim").read_text())
    known = {node["sources"][0]["path"] for node in document["nodes"] if "source-file" in node.get("tags", [])}
    said = {}
    for item in document["nodes"]:
        for claim in item.get("claims", []):
            for ref in claim["evidenceRefs"]:
                if ref.startswith("start-site:"): said.setdefault(ref.split(":")[2].rsplit("/", 1)[-1], set()).add(item["sources"][0]["path"])
    for tool, truth_of, manifest in KINDS:
        if not next(files(root, manifest), None): continue
        if not shutil.which(tool): print(f"{root.name}: {tool} is not installed, skipped"); continue
        truth = truth_of(root) & known
        mine = set().union(*[found for key, found in said.items() if key == manifest or tool == "go" and key.endswith(".go")] or [set()])
        # A package may offer more files than its main one. Those are checked to exist, but Node is asked for the main one only.
        extra = mine - truth if tool != "node" else set()
        right_all += len(truth & mine); missed_all += len(truth - mine); wrong_all += len(extra)
        print(f"{root.name}, {tool}: {len(truth & mine)} of {len(truth)} found, {len(extra)} not confirmed" + (f"\n  missed {sorted(truth - mine)[:6]}" if truth - mine else "") + (f"\n  not confirmed {sorted(extra)[:6]}" if extra else ""))
print(f"\nFound {right_all}, missed {missed_all}, not confirmed {wrong_all}.")
