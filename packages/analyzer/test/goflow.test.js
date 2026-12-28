// Which part of a Go package uses which other one. Names and types are followed; nothing is run.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, codeChanges } from "../out/index.js";

const MODULE = [{ path: "go.mod", content: "module example.com/shop\n\ngo 1.22\n" }];
function graphOf(files, options = {}) { let graph; const map = analyzeSources("S", Object.entries(files).map(([path, content]) => ({ path, content })), MODULE, { ...options, uses: value => { graph = value; } }); return { graph, map }; }
/** Uses as "file:Part > file:Part". */
const usesOf = files => [...graphOf(files).graph.uses].flatMap(([from, targets]) => [...targets].map(target => `${from.replace("\0", ":")} > ${target.replace("\0", ":")}`)).sort();
const has = (list, ...wanted) => { for (const item of wanted) assert.ok(list.includes(item), `${item} is missing in\n${list.join("\n")}`); };
const lacks = (list, ...not) => { for (const item of not) assert.ok(!list.includes(item), `${item} should not be in\n${list.join("\n")}`); };

test("files of one package use each other without an import, and members are found by the type of a value", () => {
  const uses = usesOf({
    "cart.go": "package shop\n\ntype Cart struct {\n\titems []*Item\n\tby map[string]Item\n}\n\nfunc (c *Cart) Total() (sum int) {\n\tfor _, item := range c.items {\n\t\tsum += item.Price()\n\t}\n\tif one, ok := c.by[\"a\"]; ok {\n\t\tsum += one.price\n\t}\n\treturn\n}\n",
    "item.go": "package shop\n\ntype Item struct{ price int }\n\nfunc (i Item) Price() int { return i.price }\n\ntype Other struct{ price int }\n\nfunc (o Other) Price() int { return 0 }\n"
  });
  has(uses, "cart.go:Cart.Total > item.go:Item.Price", "cart.go:Cart.Total > item.go:Item.price", "cart.go:Cart.Total > cart.go:Cart.items", "cart.go:Cart.items > item.go:Item", "item.go:Item.Price > item.go:Item.price");
  lacks(uses, "cart.go:Cart.Total > item.go:Other.Price", "item.go:Other.Price > item.go:Other.price");
});

test("imports, aliases and names of the function itself decide what a name means", () => {
  const uses = usesOf({
    "main.go": "package main\n\nimport (\n\t\"example.com/shop/store\"\n\tother \"example.com/shop/second\"\n\t\"fmt\"\n)\n\nvar limit = 3\n\nfunc main() {\n\ts := store.New()\n\tfmt.Println(s.Load(limit).Name, other.New())\n\t{\n\t\tlimit := 4\n\t\t_ = limit\n\t}\n}\n\nfunc shadow(limit int, store struct{ New int }) int { return limit + store.New }\n",
    "store/store.go": "package store\n\ntype Store struct{}\ntype Row struct{ Name string }\n\nfunc New() *Store { return &Store{} }\nfunc (s *Store) Load(n int) *Row { return nil }\n",
    "second/x.go": "package second\n\nfunc New() int { return 1 }\n"
  });
  has(uses, "main.go:main > store/store.go:New", "main.go:main > store/store.go:Store.Load", "main.go:main > store/store.go:Row.Name", "main.go:main > second/x.go:New", "main.go:main > main.go:limit");
  lacks(uses, "main.go:shadow > main.go:limit", "main.go:shadow > store/store.go:New");
});

test("embedded types, interfaces, literals, function values and assertions are followed", () => {
  const uses = usesOf({ "a.go": `package a

type Base struct{ id int }
func (b *Base) ID() int { return b.id }
type Reader interface{ Read() Data }
type Data struct{ Size int; Next *Data }
type Named interface { Reader; Name() string }
type Full struct { *Base; Named }

func promoted(f Full) int { return f.ID() + f.id + f.Read().Size }
func literal() []Data { return []Data{{Size: 1, Next: &Data{Size: 2}}} }
func keys(Size string) map[string]Data { return map[string]Data{Size: {Next: nil}} }
func handed(make func() (Data, error)) int { d, err := make(); if err != nil { return 0 }; return d.Next.Size }
func switched(x any) int {
	switch v := x.(type) {
	case *Base:
		return v.ID()
	case Data, *Data:
		return 0
	}
	if b, ok := x.(Reader); ok { return b.Read().Size }
	return 0
}
func closure() int { get := func(b *Base) *Data { return nil }; return get(nil).Size }
` });
  has(uses, "a.go:promoted > a.go:Base.ID", "a.go:promoted > a.go:Base.id", "a.go:promoted > a.go:Reader.Read", "a.go:promoted > a.go:Data.Size", "a.go:literal > a.go:Data.Size", "a.go:literal > a.go:Data.Next", "a.go:keys > a.go:Data.Next",
    "a.go:handed > a.go:Data.Next", "a.go:handed > a.go:Data.Size", "a.go:switched > a.go:Base.ID", "a.go:switched > a.go:Reader.Read", "a.go:switched > a.go:Data", "a.go:closure > a.go:Data.Size", "a.go:Named > a.go:Reader");
  lacks(uses, "a.go:keys > a.go:Data.Size");
});

test("generic types and functions carry their types along", () => {
  const uses = usesOf({ "g.go": `package g

type Item struct{ Price int }
type List[T any] struct{ all []T; next *List[T] }
func (l *List[E]) First() E { return l.all[0] }
func Map[T, R any](in []T, f func(T, int) R) []R { return nil }
func Filter[T any, S ~[]T](in S, f func(T) bool) S { return in }
type Items []Item
type Priced interface{ Cost() Item }
func Sum[P Priced](all []P) int { return all[0].Cost().Price }
func a(l List[Item]) int { return l.next.First().Price }
func b(names []string) int { return Map(names, func(s string, _ int) *Item { return nil })[0].Price }
func c(l Items) int { return Filter(l, func(i Item) bool { return true })[0].Price }
func d() int { return Map[int, Item](nil, nil)[0].Price }
` });
  has(uses, "g.go:a > g.go:List.First", "g.go:a > g.go:Item.Price", "g.go:b > g.go:Item.Price", "g.go:c > g.go:Item.Price", "g.go:d > g.go:Item.Price", "g.go:Sum > g.go:Priced.Cost", "g.go:Sum > g.go:Item.Price", "g.go:List.First > g.go:List.all");
});

test("constants, variables and files for one system are kept apart", () => {
  const files = { "k.go": "package k\n\ntype Kind int\n\nconst (\n\tA Kind = iota\n\tB\n)\n\nfunc (k Kind) Show() string { return open() }\n\nvar first, second = pair()\n\nfunc pair() (Kind, error) { return A, nil }\nfunc use() string { return first.Show() + B.Show() }\n",
    "open_linux.go": "package k\n\nfunc open() string { return deep() }\nfunc deep() string { return \"l\" }\n", "open_other.go": "//go:build !linux\n\npackage k\n\nfunc open() string { return deep() }\nfunc deep() string { return \"o\" }\n" };
  const uses = usesOf(files);
  has(uses, "k.go:use > k.go:Kind.Show", "k.go:use > k.go:first", "k.go:use > k.go:B", "k.go:first > k.go:pair", "k.go:Kind.Show > open_linux.go:open", "k.go:Kind.Show > open_other.go:open", "open_linux.go:open > open_linux.go:deep", "open_other.go:open > open_other.go:deep");
  lacks(uses, "open_linux.go:open > open_other.go:deep", "open_other.go:open > open_linux.go:deep");
  const before = files["k.go"], [change] = codeChanges("k.go", before, before.replace("\tA Kind = iota\n", "\tA Kind = iota\n\tNew\n"), graphOf(files).graph);
  assert.ok(change, "a constant that counts up changes when one is added before it");
});

test("the map links files of one package, and a change names the method and its users", () => {
  const item = "package shop\n\ntype Item struct{ price int }\n\nfunc (i Item) Price() int {\n\treturn i.price * 2\n}\n", files = { "item.go": item, "cart.go": "package shop\n\nfunc total(i Item) int {\n\treturn i.Price()\n}\n", "alone.go": "package shop\n\nfunc alone() {}\n" };
  const { graph, map } = graphOf(files), edge = map.relationships.find(({ source, target }) => source === "file:cart.go" && target === "file:item.go");
  assert.equal(edge?.kind, "uses"); assert.equal(edge.certainty, "confirmed");
  const alone = map.nodes.find(node => node.id === "file:alone.go"); assert.doesNotMatch(JSON.stringify(alone.claims), /does not follow/);
  const [change] = codeChanges("item.go", item, item.replace("* 2", "* 3"), graph);
  assert.equal(change.in, "Item.Price"); assert.deepEqual([change.users[0].path, change.users[0].symbol], ["cart.go", "total"]);
});

test("a reading that keeps earlier results says the same as a fresh one", () => {
  const files = [["a.go", "package a\n\nfunc get() One { return One{} }\n"], ["b.go", "package a\n\ntype One struct{}\n\nfunc (One) Go() {}\n\ntype Two struct{}\n\nfunc (Two) Go() {}\n"], ["c.go", "package a\n\nfunc use() { get().Go() }\n"]].map(([path, content]) => ({ path, content })), cache = new Map();
  const read = kept => { let graph; analyzeSources("S", files, MODULE, { cache: kept, uses: value => { graph = value; } }); return JSON.stringify([...graph.uses].filter(([from]) => !from.startsWith("b.go")).sort()); };
  assert.match(read(cache), /One\.Go/);
  files[0] = { path: "a.go", content: files[0].content.replaceAll("One", "Two") };
  const kept = read(cache); assert.equal(kept, read(new Map())); assert.match(kept, /Two\.Go/); assert.doesNotMatch(kept, /One\.Go/);
});

test("broken and hostile Go is refused or read quickly", () => {
  const n = 50_000, began = performance.now();
  for (const body of ["(".repeat(n), "x" + ".a()".repeat(n), "a" + "+a".repeat(n), "func(){".repeat(n) + "}".repeat(n), "[]".repeat(n) + "int{}", "f(".repeat(n) + ")".repeat(n), "`", "'", "/*", "x.", "a[", "*".repeat(n) + "x", "-".repeat(n) + "x"]) analyzeSources("S", [{ path: "x.go", content: `package x\n\nfunc f() { _ = ${body} }\n` }]);
  analyzeSources("S", [{ path: "x.go", content: `package x\n\nfunc f() {\n${Array.from({ length: 20_000 }, (_, at) => `x${at + 1} := x${at}.a(x${at})`).join("\n")}\n}\n` }]);
  usesOf({ "x.go": "package x\n\ntype A = B\ntype B = A\ntype C struct{ C }\ntype D interface{ D }\ntype E[T any] struct{ E[E[T]] }\nvar v = w\nvar w = v\nfunc f(a A, c C, d D, e E[int]) { a.x(); c.x(); d.x(); e.x(); v.x() }\n" });
  assert.ok(performance.now() - began < 5000, `${performance.now() - began} ms`);
  for (const content of ["", "package", "package x\nfunc", "package x\ntype A struct { b }\nfunc (", "package x\nvar a = {", "package x\nfunc f() { if x { }", "\u0000"]) analyzeSources("S", [{ path: "x.go", content }]);
});
