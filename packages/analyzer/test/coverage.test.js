// What a map leaves out, Dart and Swift, readable names, and reasons for files that stand alone.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, isGeneratedCode, isIgnoredPath, mergeGeneratedDocument } from "../out/index.js";
import { coverageSummary, coverageWarning, outlineMap, unconnectedReason } from "@revim/core";
import { parseRevim, serializeRevim } from "@revim/format";

const scan = (files, configs = {}, unread = []) => analyzeSources("shop", Object.entries(files).map(([path, content]) => ({ path, content })), Object.entries(configs).map(([path, content]) => ({ path, content })), { unread });
const file = (document, path) => document.nodes.find(node => node.id === `file:${path}`);
const links = (document, path) => document.relationships.filter(edge => edge.source === `file:${path}` && !edge.id.startsWith("group-")).map(edge => `${edge.kind} ${edge.target}`).sort();

test("the map says which code it could not read", () => {
  const document = scan({ "a.ts": "export const a = 1;" }, {}, ["core/x.jai", "core/y.jai", "legacy/z.elm", "notes.txt"]);
  assert.deepEqual(document.coverage.notRead, [{ language: "Jai", files: 2 }, { language: "Elm", files: 1 }]);
  assert.equal(coverageWarning(document.coverage), "This map is incomplete. 3 files are missing because Revim cannot read Jai (2) and Elm (1).");
  assert.deepEqual(parseRevim(serializeRevim(document)).coverage, document.coverage);
  assert.equal(coverageWarning(scan({ "a.ts": "" }).coverage), undefined, "nothing to warn about when all code was read");
  const later = mergeGeneratedDocument(scan({ "a.ts": "" }), document);
  assert.deepEqual(later.coverage.notRead, [], "an old warning does not stay");
  assert.throws(() => serializeRevim({ ...document, coverage: { read: "all" } }), /coverage/);
});

test("Dart files are linked through relative and package imports, parts and exports", () => {
  const document = scan({
    "app/lib/main.dart": "import 'dart:async';\nimport 'package:flutter/material.dart';\nimport 'package:shop/screens/home_screen.dart';\nimport 'stub.dart' if (dart.library.io) 'native.dart';\nvoid main() => runApp(const App());\n",
    "app/lib/screens/home_screen.dart": "/// Shows today's orders to the owner.\nlibrary;\nimport '../data/orders.dart' show Orders;\npart 'home_screen.g.dart';\nclass HomeScreen extends StatelessWidget {}\nclass _Private {}\n",
    "app/lib/screens/home_screen.g.dart": "part of 'home_screen.dart';",
    "app/lib/data/orders.dart": "export 'order.dart';\n// import 'ghost.dart';\nfinal ordersProvider = Provider((ref) => Orders());\nclass Orders {}\n",
    "app/lib/data/order.dart": "import 'missing.dart';\nclass Order {}\n",
    "app/lib/stub.dart": "", "app/lib/native.dart": "",
    "app/test/home_screen_test.dart": "import 'package:shop/screens/home_screen.dart';\nvoid main() {}\n",
    "backup/lib/screens/home_screen.dart": "class HomeScreen {}\n"
  }, { "app/pubspec.yaml": "name: shop\n", "backup/pubspec.yaml": "name: shop\n" });
  assert.deepEqual(links(document, "app/lib/main.dart"), ["imports external:dart:async", "imports external:pub:flutter", "imports file:app/lib/native.dart", "imports file:app/lib/screens/home_screen.dart", "imports file:app/lib/stub.dart"], "a copy of the project is not confused with it");
  assert.deepEqual(links(document, "app/lib/data/orders.dart"), ["imports file:app/lib/data/order.dart"]);
  const home = file(document, "app/lib/screens/home_screen.dart");
  assert.equal(home.kind, "software:screen"); assert.equal(home.summary, "Shows today's orders to the owner.");
  assert.deepEqual(home.sources.flatMap(source => source.symbol ?? []), ["HomeScreen"]);
  assert.ok(!home.claims.some(claim => /not found/.test(claim.text)), "a generated part is left out, not missing");
  assert.deepEqual(file(document, "app/lib/data/orders.dart").sources.flatMap(source => source.symbol ?? []), ["Orders", "ordersProvider"]);
  assert.equal(file(document, "app/test/home_screen_test.dart").kind, "software:test");
  assert.equal(file(document, "app/lib/screens/home_screen.g.dart"), undefined); assert.equal(document.coverage.generated, 1);
  assert.match(file(document, "app/lib/data/order.dart").claims.at(-1).text, /One import was not found.*missing\.dart \(line 1\)/);
});

test("Dart and Swift code is linked to the tables it uses, and Flutter routes are listed", () => {
  const sql = "create table posts (id int); create table likes (id int);";
  const document = scan({
    "schema.sql": sql,
    "lib/feed.dart": "const likesTable = 'likes';\nfinal a = client.from('posts')\n    .select();\nfinal b = client.from(likesTable).insert({});\nfinal c = client.storage.from('posts').upload(x);\nfinal d = List.from('likes');\n// client.from('likes').select()\n",
    "lib/router.dart": "final router = GoRouter(routes: [GoRoute(name: 'home', path: '/', builder: x), GoRoute(path: '/post/:id', routes: [GoRoute(path: 'edit')])]);\nfinal more = {'/about': (context) => About()};\n",
    "ios/Feed.swift": "import SwiftUI\n/// Loads posts.\npublic struct Feed {\n  let q = client\n    .from(\"posts\").delete()\n}\n",
    "ios/Other.swift": "struct Other {}\n"
  });
  assert.deepEqual(links(document, "lib/feed.dart"), ["reads table:posts", "writes table:likes"]);
  assert.deepEqual(file(document, "lib/router.dart").tags.filter(tag => tag.startsWith("route:")), ["route:PAGE /", "route:PAGE /post/:id", "route:PAGE edit", "route:PAGE /about"]);
  assert.equal(file(document, "lib/router.dart").kind, "component", "a list of routes is not itself a screen");
  assert.deepEqual(links(document, "ios/Feed.swift"), ["imports external:swift:SwiftUI", "writes table:posts"]);
  assert.equal(file(document, "ios/Feed.swift").summary, "Loads posts.");
  assert.match(unconnectedReason(file(document, "ios/Other.swift")), /without importing/);
});

test("generated, minified and vendored files are left out, ordinary code is not", () => {
  for (const name of ["a.min.js", "x/user.g.dart", "x/user.freezed.dart", "java/GeneratedPluginRegistrant.java", "api/user_pb2.py", "api/user.pb.go"]) assert.ok(isGeneratedCode(name, ""), name);
  for (const name of ["admin.js", "x/config.dart", "flag.dart", "x/app.config.dart"]) assert.equal(isGeneratedCode(name, ""), false, name);
  assert.ok(isGeneratedCode("viewer.js", "a=1;".repeat(3000)));
  assert.equal(isGeneratedCode("data.js", `export const picture = "${"x".repeat(6000)}";\n${"const a = 1;\n".repeat(400)}`), false, "one long line is not minified code");
  for (const path of ["ios/Flutter/ephemeral/a.dart", ".testsprite/runs/1/code.py", "ios/Pods/x.swift", "app/ios/.symlinks/plugins/camera/lib/camera.dart", "app/.dart_tool/x.dart"]) assert.ok(isIgnoredPath(path), path);
});

test("pages carry their address, and generic names carry their folder", () => {
  const document = scan({
    "web/app/admin/users/page.tsx": "export default function Page() { return null }", "web/app/api/users/route.ts": "export function GET() {}",
    "functions/send-mail/index.ts": "export {}", "functions/send-mail/handler_test.ts": "", "native/app/chat/[id].tsx": "", "packages/core/src/index.ts": "", "lib/feed.ts": ""
  }, { "web/package.json": '{"dependencies":{"next":"15"}}' });
  const title = path => file(document, path).title;
  assert.deepEqual(["web/app/admin/users/page.tsx", "web/app/api/users/route.ts", "functions/send-mail/index.ts", "functions/send-mail/handler_test.ts", "native/app/chat/[id].tsx", "packages/core/src/index.ts", "lib/feed.ts"].map(title),
    ["/admin/users", "/api/users", "send-mail/index.ts", "send-mail/handler_test.ts", "chat/[id].tsx", "core/index.ts", "feed.ts"]);
  assert.ok(!document.nodes.some(node => /Give it a name/.test(node.summary)));
});

test("a file without connections says why", () => {
  const document = scan({ "orphan.ts": "export const x = 1;", "styles.ts": "import './a.css';", "lost.ts": "import './gone';", "x.test.ts": "", "db/grants.sql": "alter table ghosts add column a int;", "db/fn.sql": "select 1;", "vite.config.ts": "export default {}", "a.ts": "import './b'", "b.ts": "export {}" });
  const reason = path => file(document, path).tags.find(tag => tag.startsWith("unconnected:"))?.slice(12);
  assert.deepEqual(["orphan.ts", "styles.ts", "lost.ts", "x.test.ts", "db/grants.sql", "db/fn.sql", "vite.config.ts", "a.ts", "b.ts"].map(reason), ["unclear", "unclear", "unresolved", "expected", "unresolved", "expected", "expected", undefined, undefined]);
  assert.match(unconnectedReason(file(document, "orphan.ts")), /may be unused/);
  assert.match(unconnectedReason(file(document, "db/grants.sql")), /ghosts/);
  assert.match(coverageSummary(document).join(" "), /7 files have no connections: 3 as expected, 2 because .* and 2 for no clear reason/);
});

test("the outline is short, complete and marks what is inferred", () => {
  const document = scan({ "schema.sql": "create table posts (id int);", "src/feed.ts": "import React from 'react';\nimport './util';\nexport const feed = () => client.from('posts').select();", "src/util.ts": "export {}" }, {}, ["x.jai"]);
  const text = outlineMap(document);
  for (const part of [/incomplete.*Jai \(1\)/, /imports: react, src\/util\.ts/, /reads\?: posts/, /- src\/feed\.ts/]) assert.match(text, part);
  assert.ok(text.length * 4 < serializeRevim(document).length);
  assert.throws(() => outlineMap(document, { scopeId: "nope" }), /No part/);
});
