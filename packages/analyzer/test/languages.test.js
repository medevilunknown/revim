import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, isConfigFile, languageOf } from "../out/index.js";

const imports = document => document.relationships.filter(edge => edge.id.startsWith("import:")).map(edge => `${edge.source.replace("file:", "")} -> ${edge.target.replace("file:", "")}`).sort();
const sameImports = (document, expected) => assert.deepEqual(imports(document), expected.sort());
const files = object => Object.entries(object).map(([path, content]) => ({ path, content }));
const nodeOf = (document, path) => document.nodes.find(node => node.id === `file:${path}`);

test("Python imports resolve to files, packages and libraries", () => {
  const document = analyzeSources("Py", files({
    "app/__init__.py": "",
    "app/main.py": `"""Starts the web service. Second sentence."""
from __future__ import annotations
import os, requests
import app.config as config
from app.db import (
    models,  # the tables
    session as s,
)
from . import helpers
from .helpers import slug
text = """
import fake_one
"""
# import fake_two
def _private(): pass
class Server:
    def method(self): pass
async def start(): pass
`,
    "app/config.py": "VALUE = 1\n", "app/helpers.py": "from ..outside import x\ndef slug(): pass\n",
    "app/db/__init__.py": "engine = 1\n", "app/db/models.py": "import logging\n", "app/db/logging.py": "", "app/db/session.py": "from app.db import engine, models\n",
    "services/a/main.py": "import utils\n", "services/a/utils.py": ""
  }));
  sameImports(document, [
    "app/db/models.py -> external:py:logging",
    "app/db/session.py -> app/db/__init__.py", "app/db/session.py -> app/db/models.py",
    "app/main.py -> app/config.py", "app/main.py -> app/db/models.py", "app/main.py -> app/db/session.py", "app/main.py -> app/helpers.py",
    "app/main.py -> external:py:__future__", "app/main.py -> external:py:os", "app/main.py -> external:py:requests",
    "services/a/main.py -> services/a/utils.py"
  ]);
  const main = nodeOf(document, "app/main.py");
  assert.equal(main.summary, "Starts the web service.");
  assert.deepEqual(main.sources.slice(1).map(source => [source.symbol, source.line]), [["Server", 16], ["start", 18]]);
  assert.match(document.evidence.find(item => item.id === "import-site:app/main.py:3").summary, /"os", "requests"/);
});

test("Go imports point at the files that define what is used", () => {
  const document = analyzeSources("Go", files({
    "cmd/main.go": `// Package main runs the shop.
package main

import (
	"fmt"
	st "example.com/shop/store"
	"example.com/shop/util/v2"
	"github.com/acme/lib/sub"
	// "example.com/shop/nope"
)

func main() { fmt.Println(st.Open(), helpers.Trim(" st.Fake "), lib.X) }
`,
    "store/open.go": "package store\nfunc Open() int { return 1 }\n", "store/fake.go": "package store\nfunc Fake() {}\n", "store/open_test.go": "package store\nfunc Open() {}\n",
    "util/v2/trim.go": "package helpers\nconst (\n\tTrim = 1\n)\n"
  }), files({ "go.mod": "module example.com/shop\n\ngo 1.22\n" }));
  sameImports(document, ["cmd/main.go -> external:go:fmt", "cmd/main.go -> external:go:github.com/acme/lib", "cmd/main.go -> store/open.go", "cmd/main.go -> util/v2/trim.go"]);
  assert.equal(nodeOf(document, "cmd/main.go").summary, "Package main runs the shop.");
});

test("Java and Kotlin imports resolve through declared packages", () => {
  const document = analyzeSources("Jvm", files({
    "src/main/java/com/shop/App.java": `package com.shop;
import com.shop.pay.Card;
import com.shop.pay.Card.Kind;
import static com.shop.util.Text.trim;
import com.shop.model.*;
import java.util.List;
/** Runs the shop. */
@Component
public class App { Order order; /* Refund */ }`,
    "src/main/java/com/shop/pay/Card.java": "package com.shop.pay;\npublic final class Card {}",
    "src/main/kotlin/com/shop/util/Text.kt": "package com.shop.util\nobject Text { fun trim() {} }\nfun shout(value: String) = value",
    "src/main/java/com/shop/model/Order.java": "package com.shop.model;\nclass Order {}", "src/main/java/com/shop/model/Refund.java": "package com.shop.model;\nclass Refund {}"
  }));
  const root = "src/main/java/com/shop";
  sameImports(document, [`${root}/App.java -> external:jvm:java.util`, `${root}/App.java -> ${root}/model/Order.java`, `${root}/App.java -> ${root}/pay/Card.java`, `${root}/App.java -> src/main/kotlin/com/shop/util/Text.kt`]);
  assert.equal(nodeOf(document, `${root}/App.java`).summary, "Runs the shop.");
});

test("routes are read from common frameworks with their location", () => {
  const document = analyzeSources("Web", files({
    "web/app/(shop)/orders/[id]/page.tsx": "export default function Page() { return null; }",
    "web/app/api/orders/route.ts": "export async function GET() {}\nexport async function POST() {}",
    "server/users.ts": 'router.get("/users/:id", auth, (q, s) => {});\nclient.get("/not-a-route", () => 1);\napp.post("/x", { retry: 1 });',
    "py/views.py": '@app.route("/login", methods=["GET", "POST"])\ndef login(): pass\nDOC = """\n@app.get("/fake")\n"""\n',
    "go/main.go": 'package main\nfunc main() { mux.HandleFunc("GET /health", h) }',
    "J.java": 'class J { @GetMapping("/items") void a() {} }'
  }), files({ "web/package.json": '{"name":"web","dependencies":{"next":"15"}}' }));
  const claim = path => nodeOf(document, path).claims?.find(item => item.text.startsWith("Registers"))?.text.split(". A prefix")[0];
  assert.equal(claim("web/app/(shop)/orders/[id]/page.tsx"), "Registers PAGE /orders/[id]");
  assert.equal(claim("web/app/api/orders/route.ts"), "Registers GET /api/orders, POST /api/orders");
  assert.equal(claim("server/users.ts"), "Registers GET /users/:id");
  assert.equal(claim("py/views.py"), "Registers GET/POST /login");
  assert.equal(claim("go/main.go"), "Registers GET /health");
  assert.equal(claim("J.java"), "Registers GET /items");
  assert.equal(nodeOf(document, "server/users.ts").kind, "software:api");
});

test("path aliases follow extends, sibling configs and baseUrl", () => {
  const document = analyzeSources("Alias", files({
    "apps/web/src/a.ts": 'import "@/b"; import "shared/c"; import "react";', "apps/web/src/b.ts": "", "libs/shared/c.ts": "",
    "apps/api/main.ts": 'import "lib/tool";', "apps/api/lib/tool.ts": ""
  }), files({
    "tsconfig.base.json": '{ "compilerOptions": { "paths": { "shared/*": ["libs/shared/*"], "@/*": ["wrong/*"] } } }',
    "apps/web/tsconfig.json": '{ "extends": "../../tsconfig.base" }',
    "apps/web/tsconfig.app.json": '{ "extends": ["./tsconfig.json"], "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    "apps/api/tsconfig.json": '{ "extends": "./tsconfig.json", "compilerOptions": { "baseUrl": "." } }'
  }));
  sameImports(document, ["apps/api/main.ts -> apps/api/lib/tool.ts", "apps/web/src/a.ts -> apps/web/src/b.ts", "apps/web/src/a.ts -> external:react", "apps/web/src/a.ts -> libs/shared/c.ts"]);
});

test("a README describes its folder when no manifest does", () => {
  const document = analyzeSources("Docs", files({ "billing/a.ts": "", "billing/b.ts": "" }), files({ "billing/README.md": "# Billing\n\n[![badge](x)](y)\n\n```\ncode\n```\n\n**Charges** customers and [sends](x) receipts. More.\n" }));
  assert.equal(document.nodes.find(node => node.id === "group:billing").summary, "Charges customers and sends receipts.");
});

test("file rules agree across hosts", () => {
  assert.equal(languageOf("a/b.PY").id, "python");
  assert.equal(languageOf("a/b.rs").id, "rust"); assert.equal(languageOf("a/b.jai"), undefined); assert.equal(languageOf("data.json"), undefined);
  assert.ok(["tsconfig.app.json", "package.json", "go.mod", "README.md"].every(isConfigFile));
  assert.equal(isConfigFile("data.json"), false);
});
