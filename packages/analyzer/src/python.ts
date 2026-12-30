import * as path from "node:path";
import { readPythonFlow } from "./pyflow.js";
import { below, lineCounter, mask, purposeSentence, withFingerprints, type ImportReference, type ImportTarget, type LanguageAdapter, type Masking, type RouteReference, type SymbolReference } from "./facts.js";

const STANDARD = new Set("abc argparse array ast asyncio base64 bisect builtins calendar cmath cmd codecs collections concurrent configparser contextlib contextvars copy copyreg csv ctypes curses dataclasses datetime decimal difflib dis email enum errno faulthandler filecmp fileinput fnmatch fractions ftplib functools gc getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http imaplib importlib inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox marshal math mimetypes mmap multiprocessing netrc numbers operator os pathlib pdb pickle pkgutil platform plistlib poplib posixpath pprint profile pstats pty pwd py_compile queue random re readline reprlib resource runpy sched secrets select selectors shelve shlex shutil signal site smtplib socket socketserver sqlite3 ssl stat statistics string struct subprocess symtable sys sysconfig syslog tarfile tempfile textwrap threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle types typing unicodedata unittest urllib uuid venv warnings wave weakref webbrowser winreg wsgiref xml xmlrpc zipapp zipfile zipimport zlib zoneinfo __future__".split(" "));

const STYLE: Masking = { line: ["#"], quotes: ['"', "'"], triple: ['"""', "'''"] };

export const python: LanguageAdapter = {
  id: "python", name: "Python", style: STYLE, extensions: [".py", ".pyi"], configFiles: /^pyproject\.toml$/,
  inspect(_file, content) {
    const code = mask(content, STYLE);
    const lineAt = lineCounter(content);
    const imports: ImportReference[] = [];
    const names = (list: string) => list.replace(/[()\\]/g, " ").split(",").map(item => item.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
    const statement = /^[ \t]*(?:from[ \t]+(\.*[ \t]*[\w.]*)[ \t]+import[ \t]*(\([^)]*\)|(?:[^\n\\]|\\\r?\n)+)|import[ \t]+((?:[^\n\\;]|\\\r?\n)+))/gm;
    for (const match of code.matchAll(statement)) {
      const line = lineAt(match.index + match[0].length - match[0].trimStart().length);
      if (match[3]) for (const name of names(match[3])) imports.push({ specifier: name, line });
      else if (match[1]?.trim()) imports.push({ specifier: match[1].replace(/\s/g, ""), line, names: names(match[2].split(";")[0]), takes: names(match[2].split(";")[0]) });
    }
    const symbols: SymbolReference[] = [...code.matchAll(/^(?:async[ \t]+)?(?:def|class)[ \t]+([A-Za-z]\w*)/gm)].map(match => ({ name: match[1], line: lineAt(match.index) }));
    // `router = APIRouter(prefix="/users")` and `bp = Blueprint("users", __name__, url_prefix="/users")`.
    const prefixes = new Map([...content.matchAll(/^(\w+)\s*(?::[^=\n]+)?=\s*(?:\w+\.)?(?:APIRouter|Blueprint|APIBlueprint)\(([^()]*)/gm)].flatMap(match => { const prefix = code[match.index] === " " ? undefined : /\b(?:url_)?prefix\s*=\s*["']([^"'\n]*)["']/.exec(match[2])?.[1]; return prefix ? [[match[1], prefix] as const] : []; }));
    const routes: RouteReference[] = [...content.matchAll(/^[ \t]*@[\w.]+\.(get|post|put|patch|delete|route|websocket)\(\s*(?:path\s*=\s*)?["'](\/[^"'\n]*|)["']([^\n]*)/gm)]
      .filter(match => code[match.index + match[0].indexOf("@")] === "@")
      .map(match => ({ method: match[1] === "route" ? /methods\s*=\s*\[([^\]]*)\]/.exec(match[3])?.[1].replace(/["'\s]/g, "").replace(/,/g, "/") || "GET" : match[1].toUpperCase(), path: below(prefixes.get(/@(\w+)/.exec(match[0])![1]) ?? "", match[2] || "/"), line: lineAt(match.index) }));
    // Each step takes one whole line and in one way only. With two ways to read a blank line, the many blank lines of a notebook never end.
    const docstring = /^(?:[^\S\n]*(?:#[^\n]*)?\n)*[^\S\n]*[rRuU]?("""|''')([\s\S]*?)\1/.exec(content);
    const text = docstring && purposeSentence(docstring[2]);
    const flow = readPythonFlow(content);
    return withFingerprints({ imports, symbols, reexports: [], routes, ...(flow ? { flow } : {}), ...(text ? { documentation: { text, line: lineAt(docstring!.index + docstring![0].indexOf(docstring![1])) } } : {}) }, content, STYLE);
  },
  prepare({ paths }) {
    const module = (base: string): string | undefined => [`${base}.py`, `${base}/__init__.py`, `${base}.pyi`, `${base}/__init__.pyi`].find(item => paths.has(item));
    const folders = new Set<string>();
    for (const file of paths) if (/\.pyi?$/.test(file)) for (let folder = path.posix.dirname(file); ; folder = path.posix.dirname(folder)) { folders.add(folder); if (folder === ".") break; }
    const isPackage = (folder: string) => paths.has(`${folder}/__init__.py`);
    const roots = (importer: string): string[] => {
      const chain: string[] = [];
      for (let folder = path.posix.dirname(importer); ; folder = path.posix.dirname(folder)) { if (!isPackage(folder)) chain.unshift(folder); if (folder === ".") break; }
      return [...chain, ...chain.map(folder => path.posix.join(folder, "src")).filter(folder => folders.has(folder))];
    };
    const inside = (base: string, names: string[] | undefined): ImportTarget[] | undefined => {
      const own = module(base);
      const submodules = (names ?? []).map(name => module(path.posix.join(base, name)));
      if (!own && !submodules.some(Boolean)) return folders.has(base) && base !== "." ? [] : undefined;
      const files = new Set(submodules.filter((item): item is string => Boolean(item)));
      // Names that are not submodules come from the package itself.
      if (own && (!names?.length || submodules.some(item => !item))) files.add(own);
      return [...files].map(file => ({ file }));
    };
    return (importer, reference) => {
      const dots = /^\.*/.exec(reference.specifier)![0].length;
      const parts = reference.specifier.slice(dots).split(".").filter(Boolean);
      if (dots) {
        let folder = path.posix.dirname(importer);
        for (let level = 1; level < dots; level += 1) folder = path.posix.dirname(folder);
        return inside(path.posix.join(folder, ...parts), reference.names) ?? [];
      }
      for (const root of roots(importer)) {
        const found = inside(path.posix.join(root, ...parts), reference.names);
        if (found) return found;
      }
      const top = parts[0];
      return top ? [{ external: `py:${top}`, title: top, summary: STANDARD.has(top) ? "Python standard library module." : "External Python package." }] : [];
    };
  }
};
