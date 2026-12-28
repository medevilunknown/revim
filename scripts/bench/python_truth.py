"""What uses what in a Python project, according to Python's own parser and symbol tables.

Usage: python3 -I python_truth.py <folder>   (reads a JSON list of paths from standard input)
Prints JSON. The project's code is parsed, never run. A class counts as one definition.
"""
import ast, builtins, json, os, symtable, sys, warnings

warnings.simplefilter("ignore")
root, paths = sys.argv[1], json.load(sys.stdin)
known, trees, unread = set(paths), {}, []
for path in paths:
    try:
        with open(os.path.join(root, path), "rb") as file: source = file.read()
        trees[path] = (ast.parse(source), symtable.symtable(source.decode("utf-8-sig", "strict"), path, "exec"))
    except Exception: unread.append(path)

def module(base):
    base = os.path.normpath(base).replace(os.sep, "/")
    return next((item for item in (f"{base}.py", f"{base}/__init__.py", f"{base}.pyi", f"{base}/__init__.pyi") if item in known), None)
def roots(path):
    chain, folder = [], os.path.dirname(path)
    while True:
        if f"{folder}/__init__.py".lstrip("/") not in known: chain.insert(0, folder)
        if not folder: break
        folder = os.path.dirname(folder)
    return chain + [os.path.join(item, "src") for item in chain]
def locate(path, dotted, level):
    """The file of a module, or None when it is outside the project."""
    parts = [part for part in dotted.split(".") if part]
    if level:
        folder = os.path.dirname(path)
        for _ in range(level - 1): folder = os.path.dirname(folder)
        return module(os.path.join(folder, *parts))
    return next((found for base in roots(path) if (found := module(os.path.join(base, *parts)))), None)

def targets(node):
    if isinstance(node, ast.Name): yield node.id
    elif isinstance(node, (ast.Tuple, ast.List)):
        for item in node.elts: yield from targets(item)
    elif isinstance(node, ast.Starred): yield from targets(node.value)
SAME_SCOPE = (ast.If, ast.Try, ast.TryStar, ast.With, ast.For, ast.While, ast.Match, ast.AsyncFor, ast.AsyncWith)
def flat(body):
    """Statements that run in the same scope, blocks opened up."""
    for item in body:
        yield item
        if isinstance(item, SAME_SCOPE):
            for name in ("body", "orelse", "finalbody"): yield from flat(getattr(item, name, []))
            for handler in getattr(item, "handlers", []) + getattr(item, "cases", []): yield from flat(handler.body)

class Module: pass
modules = {}
for path, (tree, table) in trees.items():
    this = modules[path] = Module()
    this.defined, this.imported, this.stars, this.dotted = {}, {}, [], set()
    for item in flat(tree.body):
        if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)): this.defined.setdefault(item.name, []).append(item)
        elif isinstance(item, ast.Assign):
            for target in item.targets:
                for name in targets(target): this.defined.setdefault(name, []).append(item)
        elif isinstance(item, ast.AnnAssign): [this.defined.setdefault(name, []).append(item) for name in targets(item.target)]
        elif isinstance(item, ast.TypeAlias): this.defined.setdefault(item.name.id, []).append(item)
        elif isinstance(item, (ast.For, ast.AsyncFor)): [this.defined.setdefault(name, []) for name in targets(item.target)]
        elif isinstance(item, (ast.With, ast.AsyncWith)): [this.defined.setdefault(name, []) for part in item.items if part.optional_vars for name in targets(part.optional_vars)]
        elif isinstance(item, ast.Import):
            for part in item.names:
                if part.asname: this.imported.setdefault(part.asname, []).append((part.name, 0, None))
                else: this.dotted.add(part.name); this.imported.setdefault(part.name.split(".")[0], []).append((part.name.split(".")[0], 0, None))
        elif isinstance(item, ast.ImportFrom):
            for part in item.names:
                if part.name == "*": this.stars.append((item.module or "", item.level))
                else: this.imported.setdefault(part.asname or part.name, []).append((item.module or "", item.level, part.name))

def attribute(path, name, seen=None):
    """What `name` of a module stands for: definitions as (path, name), and modules as (path, None)."""
    seen = seen or set()
    if (path, name) in seen or path not in modules: return []
    seen.add((path, name)); this = modules[path]; found = []
    if name in this.defined: found.append((path, name))
    for source in this.imported.get(name, []): found += imported(path, source, seen)
    if not found:
        for dotted, level in this.stars:
            target = locate(path, dotted, level)
            if target and not name.startswith("_"): found += attribute(target, name, seen)
    if not found and os.path.basename(path).startswith("__init__."):
        inner = module(os.path.join(os.path.dirname(path), name))
        if inner: found.append((inner, None))
    return found
def imported(path, source, seen=None):
    dotted, level, name = source
    target = locate(path, dotted, level)
    if name is None: return [(target, None)] if target else []
    found = attribute(target, name, seen) if target and target != path else []
    if not found:
        inner = locate(path, f"{dotted}.{name}" if dotted else name, level)
        if inner: found = [(inner, None)]
    return found

uses, dynamic = set(), 0
class Uses(ast.NodeVisitor):
    def __init__(self, path, table, owner): self.path, self.tables, self.owner, self.locals = path, [table], owner, [{}]
    def add(self, found):
        for file, name in found:
            if name is not None: uses.add((self.path, self.owner, file, name))
    def scope(self, name, node, parts, arguments=None):
        children = [item for item in self.tables[-1].get_children() if item.get_name() == name and item.get_lineno() == node.lineno and id(item) not in self.used]
        if not children: # A type parameter scope lies between the two.
            children = [inner for item in self.tables[-1].get_children() for inner in item.get_children() if inner.get_name() == name and inner.get_lineno() == node.lineno and id(inner) not in self.used]
        if not children: return [self.visit(part) for part in parts]
        self.used.add(id(children[0])); keep.append(children[0]); self.tables.append(children[0]); self.locals.append({})
        for part in parts: self.visit(part)
        self.tables.pop(); self.locals.pop()
    used = set()
    def outside(self, name):
        """The local imports behind a name, "global", or None for an ordinary local."""
        for table, own in zip(reversed(self.tables[1:]), reversed(self.locals[1:])):
            try: symbol = table.lookup(name)
            except KeyError: continue
            if name in own: return own[name]
            if symbol.is_global(): return "global"
            if symbol.is_free(): continue
            return None
        return "global"
    def find(self, name):
        where = self.outside(name)
        if where is None: return [], None
        if where != "global": return [item for source in where for item in imported(self.path, source)], where
        return attribute(self.path, name), modules[self.path].imported.get(name)
    def visit_Name(self, node):
        if isinstance(node.ctx, ast.Load) or len(self.tables) == 1: self.add(self.find(node.id)[0])
    def visit_Attribute(self, node):
        chain, at = [], node
        while isinstance(at, ast.Attribute): chain.insert(0, at.attr); at = at.value
        if not isinstance(at, ast.Name): return self.generic_visit(node)
        found, sources = self.find(at.id)
        if sources and any(name is None and "." not in dotted for dotted, _, name in sources):
            for length in range(len(chain), 0, -1):
                dotted = ".".join([at.id, *chain[:length]])
                if dotted in modules[self.path].dotted and (target := locate(self.path, dotted, 0)): found, chain = [(target, None)], chain[length:]; break
        while chain and found and all(name is None for _, name in found): name = chain.pop(0); found = [item for file, _ in found for item in attribute(file, name)]
        self.add(found)
    def local(self, node):
        if len(self.tables) == 1: return
        for part in node.names:
            if part.name == "*": continue
            if isinstance(node, ast.Import): name, source = (part.asname, (part.name, 0, None)) if part.asname else (part.name.split(".")[0], (part.name.split(".")[0], 0, None)); modules[self.path].dotted.add(part.name) if not part.asname else None
            else: name, source = part.asname or part.name, (node.module or "", node.level, part.name)
            self.locals[-1].setdefault(name, []).append(source)
    visit_Import = visit_ImportFrom = local
    def head(self, node):
        for part in node.decorator_list: self.visit(part)
        for part in getattr(node, "type_params", []): self.generic_visit(part)
    def visit_FunctionDef(self, node):
        self.head(node); given = node.args
        for part in [*given.defaults, *(item for item in given.kw_defaults if item), *(item.annotation for item in [*given.posonlyargs, *given.args, *given.kwonlyargs, given.vararg, given.kwarg] if item and item.annotation), *([node.returns] if node.returns else [])]: self.visit(part)
        self.scope(node.name, node, node.body)
    visit_AsyncFunctionDef = visit_FunctionDef
    def visit_ClassDef(self, node):
        self.head(node)
        for part in [*node.bases, *(item.value for item in node.keywords)]: self.visit(part)
        self.scope(node.name, node, node.body)
    def visit_Lambda(self, node):
        for part in [*node.args.defaults, *(item for item in node.args.kw_defaults if item)]: self.visit(part)
        self.scope("lambda", node, [node.body])
    def comprehension(self, node, name):
        first, *rest = node.generators
        self.visit(first.iter)
        self.scope(name, node, [first.target, *first.ifs, *(part for item in rest for part in (item.iter, item.target, *item.ifs)), *([node.key, node.value] if name == "dictcomp" else [node.elt])])
    def visit_ListComp(self, node): self.comprehension(node, "listcomp")
    def visit_SetComp(self, node): self.comprehension(node, "setcomp")
    def visit_DictComp(self, node): self.comprehension(node, "dictcomp")
    def visit_GeneratorExp(self, node): self.comprehension(node, "genexpr")
keep = []
def visit(path, table, owner, node): Uses(path, table, owner).visit(node)
for path, (tree, table) in trees.items():
    Uses.used = set()
    def run(body):
        for item in body:
            if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)): visit(path, table, item.name, item)
            elif isinstance(item, (ast.Assign, ast.AnnAssign, ast.TypeAlias)):
                names = list(targets(item.target)) if isinstance(item, ast.AnnAssign) else [item.name.id] if isinstance(item, ast.TypeAlias) else [name for target in item.targets for name in targets(target)]
                for name in names or [""]:
                    Uses.used = set()
                    for part in ([item.value] if item.value else []) + ([item.annotation] if isinstance(item, ast.AnnAssign) else []): visit(path, table, name, part)
            elif isinstance(item, SAME_SCOPE):
                for name in ("test", "iter", "subject"):
                    if hasattr(item, name): visit(path, table, "", getattr(item, name))
                for part in getattr(item, "items", []): visit(path, table, "", part.context_expr)
                for name in ("body", "orelse", "finalbody"): run(getattr(item, name, []))
                for handler in getattr(item, "handlers", []):
                    if handler.type: visit(path, table, "", handler.type)
                    run(handler.body)
                for case in getattr(item, "cases", []): run(case.body)
            elif not isinstance(item, (ast.Import, ast.ImportFrom)): visit(path, table, "", item)
    run(tree.body)
print(json.dumps({"uses": sorted({f"{a}#{b} > {c}#{d}" for a, b, c, d in uses if (a, b) != (c, d)}), "unread": unread}))
