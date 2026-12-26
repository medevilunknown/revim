import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeSources, matchesRoute, mergeGeneratedDocument } from "../out/index.js";
import { tablesInQuery } from "../out/sql.js";
import { validateRevim } from "@revim/format";

const root = fileURLToPath(new URL("../../../examples/social-app/", import.meta.url));
const read = (folder = "") => fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? read(path.posix.join(folder, entry.name)) : [path.posix.join(folder, entry.name)]);
const files = read().filter(file => !file.endsWith(".revim")).map(file => ({ path: file, content: fs.readFileSync(path.join(root, file), "utf8") }));
const social = () => analyzeSources("Social", files.filter(file => /\.(?:ts|sql)$/.test(file.path)), files.filter(file => /\.(?:json|md)$/.test(file.path)));
const edges = (document, prefix) => document.relationships.filter(edge => edge.id.startsWith(`${prefix}:`)).map(edge => `${edge.source} ${edge.kind} ${edge.target}`);

test("follows one request from the browser to the table it ends in", () => {
  const document = social();
  assert.deepEqual(validateRevim(document).errors, []);
  assert.deepEqual(edges(document, "request"), ["file:web/feed.ts calls file:server/app.ts", "file:web/profile.ts calls file:server/app.ts"]);
  assert.deepEqual(edges(document, "data-access"), [
    "file:server/posts.ts reads table:posts", "file:server/posts.ts writes table:posts", "file:server/posts.ts reads table:users", "file:server/users.ts reads table:users"
  ]);
  assert.deepEqual(edges(document, "table-reference"), ["table:follows data:references table:users", "table:posts data:references table:users"]);
  assert.deepEqual(edges(document, "table-definition").filter(edge => edge.endsWith("table:posts")), ["file:db/migrations/002_posts.sql data:defines table:posts", "file:db/migrations/003_security.sql data:defines table:posts"]);
  for (const edge of document.relationships.filter(item => /^(?:request|data-access):/.test(item.id))) {
    assert.equal(edge.certainty, "inferred");
    assert.ok(edge.evidenceRefs.length);
  }
});

test("combines migrations into one table with columns, keys and row security", () => {
  const document = social();
  const posts = document.nodes.find(node => node.id === "table:posts");
  assert.deepEqual(posts.sources, [{ path: "db/migrations/002_posts.sql", line: 2 }, { path: "db/migrations/003_security.sql", line: 2 }]);
  assert.match(posts.claims[0].text, /columns id, author_id, body, created_at, edited_at/);
  assert.match(posts.claims[1].text, /Row-level security is switched on with authors change their own posts/);
  const users = document.nodes.find(node => node.id === "table:users");
  assert.match(users.claims[0].text, /columns id, email, name, created_at\./);
  assert.equal(users.claims.length, 1);
  assert.equal(posts.parentId, "group:tables");
});

test("ignores SQL in comments, strings, function bodies and temporary tables", () => {
  const document = analyzeSources("Sample", [{ path: "a.sql", content: `-- create table one (id int);
/* create table two (id int); */
insert into log values ('create table three (id int)');
create function f() returns void as $body$ begin create table four (id int); end $body$ language plpgsql;
create temp table five (id int);
CREATE TABLE "Real Table" ("Odd, name" int, note text default 'a, b (c', CONSTRAINT k PRIMARY KEY (note));` }]);
  const tables = document.nodes.filter(node => node.tags.includes("table"));
  assert.deepEqual(tables.map(node => node.title), ["real table"]);
  assert.match(tables[0].claims[0].text, /columns Odd, name, note\./);
});

test("reads tables from query text without mistaking prose for SQL", () => {
  assert.deepEqual(tablesInQuery("Select a team from the list"), [{ table: "the", access: "reads" }]);
  assert.deepEqual(tablesInQuery("Update your profile"), [{ table: "your", access: "writes" }]);
  assert.deepEqual(tablesInQuery("Remove it from posts"), []);
  assert.deepEqual(tablesInQuery("DELETE FROM public.posts WHERE id = $1"), [{ table: "posts", access: "writes" }]);
  // Names that are not tables in the project never become connections.
  const document = analyzeSources("Sample", [{ path: "a.ts", content: 'export const label = "Select a team from the list";' }, { path: "a.sql", content: "create table teams (id int);" }]);
  assert.deepEqual(edges(document, "data-access"), []);
});

test("recognises query builders and leaves other from() calls alone", () => {
  const document = analyzeSources("Sample", [
    { path: "a.sql", content: "create table posts (id int);" },
    { path: "a.ts", content: 'client.from("posts").select(); client.from("posts").insert({}); Array.from("posts"); client.storage.from("posts").upload();' }
  ]);
  assert.deepEqual(edges(document, "data-access"), ["file:a.ts reads table:posts", "file:a.ts writes table:posts"]);
  assert.equal(document.relationships.find(edge => edge.id.startsWith("data-access:") && edge.kind === "reads").evidenceRefs.length, 1);
});

test("matches requests to routes and stays silent when two files could answer", () => {
  const get = path => ({ method: "GET", path });
  assert.ok(matchesRoute(get("/users/*"), get("/users/:id")));
  assert.ok(matchesRoute(get("/docs/a/b"), get("/docs/[...slug]")));
  assert.ok(!matchesRoute(get("/users"), get("/users/:id")));
  assert.ok(!matchesRoute({ method: "POST", path: "/users" }, get("/users")));
  assert.ok(!matchesRoute(get("/users"), { method: "PAGE", path: "/users" }));
  const server = name => ({ path: `${name}/app.ts`, content: 'app.get("/health", () => 1);' });
  const client = { path: "web.ts", content: 'fetch("/health"); fetch("https://example.com/health"); fetch(url);' };
  assert.equal(edges(analyzeSources("Sample", [server("a"), client]), "request").length, 1);
  assert.equal(edges(analyzeSources("Sample", [server("a"), server("b"), client]), "request").length, 0);
});

test("drops a table and its links when the schema no longer has it, and keeps the reader's names", () => {
  const before = social();
  before.nodes.find(node => node.id === "table:users").presentation = { title: "People" };
  const later = analyzeSources("Social", files.filter(file => /\.(?:ts|sql)$/.test(file.path) && !file.path.endsWith("002_posts.sql")), []);
  const merged = mergeGeneratedDocument(later, before);
  assert.deepEqual(validateRevim(merged).errors, []);
  assert.equal(merged.nodes.some(node => node.id === "table:posts"), false);
  assert.equal(merged.relationships.some(edge => edge.id.includes("table:posts")), false);
  assert.equal(merged.nodes.find(node => node.id === "table:users").presentation.title, "People");
});
