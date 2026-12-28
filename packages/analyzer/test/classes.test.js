// Which part of a class uses which other one, in Java. The names and types are followed; nothing is run.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, codeChanges, mergeGeneratedDocument } from "../out/index.js";

/** Uses as "File.Type.part > File.Type.part", without the uses inside one type when `across` is set. */
function usesOf(files, { problems } = {}) {
  let graph;
  analyzeSources("Sample", Object.entries(files).map(([path, content]) => ({ path, content })), [], { uses: value => { graph = value; }, problems });
  const name = id => { const [file, part] = id.split("\0"); return part || file; };
  return new Set([...graph.uses].flatMap(([from, targets]) => targets.map(target => `${name(from)} > ${name(target)}`)));
}
const has = (uses, ...wanted) => { for (const use of wanted) assert.ok(uses.has(use), `missing ${use}\n${[...uses].join("\n")}`); };
const lacks = (uses, ...unwanted) => { for (const use of unwanted) assert.ok(!uses.has(use), `wrong ${use}`); };
const store = "package shop; public class Store { public Item find(int id) { return null; } int size; static Store open() { return null; } }";
const item = "package shop; public class Item { String name() { return null; } Price price; }", price = "package shop; public class Price { long cents() { return 0; } }";

test("types of the same package are found without an import, and members by the type of a variable", () => {
  const uses = usesOf({ "shop/Store.java": store, "shop/Item.java": item, "shop/Price.java": price, "shop/Cart.java": `package shop;
    class Cart { private Store store; long total(Item extra) { Item first = store.find(1); first.name(); return extra.price.cents() + store.find(2).price.cents(); } void grow() { this.store.size += 1; total(null); } }` });
  has(uses, "Cart.store > Store", "Cart.total > Item", "Cart.total > Cart.store", "Cart.total > Store.find", "Cart.total > Item.name", "Cart.total > Item.price", "Cart.total > Price.cents", "Cart.grow > Store.size", "Cart.grow > Cart.total", "Item.price > Price", "Store.find > Item");
  lacks(uses, "Cart.total > Store", "Cart.grow > Store.find");
});
test("imports decide between equal names, also with a star and for static members", () => {
  const files = { "a/Tool.java": "package a; public class Tool { public static int LIMIT = 1; public static void run() {} public static class Part { public void go() {} } }", "b/Tool.java": "package b; public class Tool { public static void run() {} }" };
  const go = (head, body, file = "c/Main.java") => usesOf({ ...files, [file]: `${head} class Main { void m() { ${body} } }` });
  const by = (uses, at) => [...uses].filter(use => use.startsWith("Main.m") && use.includes(at)).length;
  let graph; analyzeSources("S", [...Object.entries(files), ["c/Main.java", "package c; import b.Tool; class Main { void m() { Tool.run(); } }"]].map(([path, content]) => ({ path, content })), [], { uses: value => { graph = value; } });
  assert.deepEqual(graph.uses.get("c/Main.java\0Main.m").sort(), ["b/Tool.java\0Tool", "b/Tool.java\0Tool.run"]);
  has(go("package c; import a.*;", "Tool.run();"), "Main.m > Tool", "Main.m > Tool.run");
  has(go("package c; import static a.Tool.run; import static a.Tool.*;", "run(); int x = LIMIT;"), "Main.m > Tool.run", "Main.m > Tool.LIMIT");
  has(go("package c; import a.Tool.Part;", "new Part().go();"), "Main.m > Tool.Part");
  has(go("package c;", "a.Tool.run();"), "Main.m > Tool.run");
  assert.equal(by(go("package c;", "Tool.run();"), "Tool"), 0, "another package is not in reach");
});
test("a local name hides a member, and only as long as it lives", () => {
  const uses = usesOf({ "Store.java": store, "Main.java": `package shop; class Main { int size; Item find; void a(int size) { size++; } void b() { { int size = 1; } size++; } void c() { Runnable r = () -> { int find = 0; }; java.util.function.Function<Integer, Integer> f = size -> size + 1; } void d() { for (int size = 0; size < 3; size++) { } } void e(Object o) { if (o instanceof Store s) { s.open(); } } void g() { size(1); } }`, "Item.java": item });
  lacks(uses, "Main.a > Main.size", "Main.c > Main.find", "Main.c > Main.size", "Main.d > Main.size", "Main.g > Main.size");
  has(uses, "Main.b > Main.size", "Main.e > Store", "Main.e > Store.open");
});
test("inherited members belong to the class that defines them", () => {
  const uses = usesOf({ "Base.java": "package p; abstract class Base<T> { protected T kept; protected T get() { return kept; } static class Inner { void in() {} } Base(int a) {} }", "Item.java": "package p; class Item { void use() {} }",
    "Child.java": "package p; class Child extends Base<Item> { Child() { super(1); } void m() { get().use(); kept.use(); Inner i = new Inner(); super.get(); } void n(Child other) { other.get().use(); } }" });
  has(uses, "Child > Base", "Child > Item", "Child.constructor > Base.constructor", "Child.m > Base.get", "Child.m > Base.kept", "Child.m > Item.use", "Child.m > Base.Inner", "Child.n > Base.get", "Child.n > Item.use");
});
test("var, casts, chains, arrays, lambdas and method references keep their type", () => {
  const uses = usesOf({ "Store.java": store, "Item.java": item, "Price.java": price, "Main.java": `package shop; import java.util.*;
    class Main { void a() { var found = Store.open().find(1); found.name(); } void b(Object o) { ((Item) o).name(); } void c(Item[] all) { all[0].name(); for (Item one : all) one.price.cents(); } void d(List<Item> list) { list.forEach(Item::name); list.get(0).name(); for (var one : list) one.name(); list.stream().map(it -> it.price).forEach(p -> p.cents()); } void e(Map<String, Item> map) { map.get("x").name(); } void f() { new Store().find(1); Store s = new Store() { @Override public Item find(int id) { return super.find(id); } }; } }` });
  has(uses, "Main.a > Store.open", "Main.a > Store.find", "Main.a > Item.name", "Main.b > Item.name", "Main.c > Item.name", "Main.c > Price.cents", "Main.d > Item.name", "Main.d > Item.price", "Main.d > Price.cents", "Main.e > Item.name", "Main.f > Store", "Main.f > Store.find");
});
test("records, enums, interfaces, annotations and generics are read", () => {
  const uses = usesOf({ "Item.java": item, "Kind.java": "package shop; enum Kind { SMALL(1), BIG(2) { @Override int size() { return 3; } }; private final int size; Kind(int size) { this.size = size; } int size() { return size; } }", "Mark.java": "package shop; @interface Mark { Kind value() default Kind.SMALL; }",
    "Pair.java": "package shop; record Pair<A extends Item>(A left, Kind kind) { Pair { left.name(); } static Pair<Item> of() { return null; } }", "Use.java": "package shop; @Mark(Kind.BIG) interface Use extends Comparable<Item> { default void go(Pair<Item> p) { p.left().name(); p.kind().size(); Pair.of().left().name(); } @Mark int x = 1; <T extends Item> void typed(T t); }" });
  has(uses, "Mark.value > Kind", "Mark.value > Kind.SMALL", "Pair > Item", "Pair.kind > Kind", "Pair.constructor > Item.name", "Use > Mark", "Use > Kind.BIG", "Use > Item", "Use.go > Pair", "Use.go > Pair.left", "Use.go > Item.name", "Use.go > Kind.size", "Use.go > Pair.of", "Use.x > Mark", "Use.typed > Item");
});
test("annotations inside a type, enum labels and silent calls of a parent are read", () => {
  const uses = usesOf({ "Kind.java": "package shop; enum Kind { SMALL, BIG }", "Item.java": "package shop; class Item { Item() {} Kind kind; static class Part {} }", "Big.java": "package shop; class Big extends Item { Big() { int x = 1; } Big(int i) { this(); } }",
    "Main.java": "package shop; class Main { static int SMALL; Item.@Mark Part a() { return null; } int @Mark [] b() { return null; } ?? broken { } int c(Item i) { switch (i.kind) { case SMALL: return 1; default: return 2; } } int d(Kind k) { return switch (k) { case SMALL, BIG -> 1; }; } int e(int n) { switch (n) { case SMALL: return 1; } return 0; } }" });
  has(uses, "Main.a > Item.Part", "Main.c > Kind.SMALL", "Main.d > Kind.SMALL", "Main.d > Kind.BIG", "Main.e > Main.SMALL", "Big.constructor > Item.constructor");
  lacks(uses, "Main.c > Main.SMALL", "Main.d > Main.SMALL");
});
test("text, comments and unusual layout do not mislead, and a broken file is reported", () => {
  const uses = usesOf({ "Item.java": item, "Main.java": `package shop; class Main { /* new Item() */ String s = "Item.name() { \\" "; char c = '"'; String t = """
      new Item() } " \\""" ; """; int a = 1 < 2 ? 3 : 4; boolean b(int i, int n) { return i < n && n > i; } void z() { label: while (true) { break label; } } // Item
    }` });
  lacks(uses, "Main.s > Item", "Main.t > Item", "Main > Item", "Main.z > Item");
  assert.doesNotThrow(() => usesOf({ "Item.java": item, "Broken.java": "package shop; class Broken { void a( { new Item(); " }));
});
test("a change in a class counts for who relies on it, and layout does not", () => {
  const relies = files => { const document = analyzeSources("S", Object.entries(files).map(([path, content]) => ({ path, content }))); return document.nodes.find(node => node.id === "file:Cart.java").sources[0].relies; };
  const files = { "Item.java": item, "Price.java": price, "Cart.java": "package shop; class Cart { long m(Item i) { return i.price.cents(); } }" }, before = relies(files);
  assert.ok(before);
  assert.notEqual(relies({ ...files, "Price.java": price.replace("return 0", "return 1") }), before);
  assert.equal(relies({ ...files, "Price.java": `${price.replace("{ long", "{\n\n  // more\n  long")}\n` }), before);
});
test("deep and hostile Java is read in little time", () => {
  const began = Date.now();
  usesOf({ "A.java": `class A { void m() { ${"a<".repeat(20000)} } }`, "B.java": `class B { int x = ${"(".repeat(20000)}1${")".repeat(20000)}; }`, "C.java": `class C { void m() { x${".y()".repeat(20000)}; } }`, "D.java": "class D extends E {} class E extends D { void m() { q(); } }", "F.java": `class F { void m() { ${"var a = a.b(c -> c.d());".repeat(3000)} } }` });
  assert.ok(Date.now() - began < 5000, `${Date.now() - began} ms`);
});

test("the map links Java files that use each other without an import, and a change says what it reaches", () => {
  const item = "package shop;\n\npublic class Item {\n  private int price = 2;\n  public int price() {\n    return price;\n  }\n}\n", cart = "package shop;\n\npublic class Cart {\n  Item item = new Item();\n  public int total() {\n    return item.price();\n  }\n}\n";
  const files = [{ path: "src/shop/Item.java", content: item }, { path: "src/shop/Cart.java", content: cart }, { path: "src/shop/Alone.java", content: "package shop;\nclass Alone {}\n" }, { path: "src/web/Page.java", content: "package web;\nimport shop.Item;\nclass Page { Item item; }\n" }];
  let graph; const map = analyzeSources("Shop", files, [], { uses: value => { graph = value; } }), between = map.relationships.filter(edge => edge.source.startsWith("file:") && edge.target.startsWith("file:"));
  assert.deepEqual(between.map(edge => [edge.source, edge.target, edge.kind, edge.certainty]).sort(), [["file:src/shop/Cart.java", "file:src/shop/Item.java", "uses", "confirmed"], ["file:src/web/Page.java", "file:src/shop/Item.java", "imports", "confirmed"]]);
  const seen = between.find(edge => edge.kind === "uses").evidenceRefs.map(ref => map.evidence.find(entry => entry.id === ref));
  assert.ok(seen.some(entry => entry.summary === "Cart.total uses Item.price" && entry.source.line === 5), JSON.stringify(seen));
  const alone = map.nodes.find(node => node.id === "file:src/shop/Alone.java");
  assert.ok(alone.tags.includes("unconnected")); assert.doesNotMatch(JSON.stringify(alone.claims), /does not follow/);
  const [change] = codeChanges("src/shop/Item.java", item, item.replace("return price;", "return price * 3;"), graph);
  assert.equal(change.in, "Item.price"); assert.deepEqual([change.users[0].path, change.users[0].symbol, change.users[0].distance], ["src/shop/Cart.java", "Cart.total", 1]);
  // A second reading replaces these links and keeps none that is gone.
  const again = mergeGeneratedDocument(analyzeSources("Shop", files.map(file => file.path.endsWith("Cart.java") ? { ...file, content: "package shop;\nclass Cart {}\n" } : file)), map);
  assert.ok(!again.relationships.some(edge => edge.source === "file:src/shop/Cart.java" && edge.target === "file:src/shop/Item.java"));
});

test("a reading that keeps earlier results says the same as a fresh one, also when another file changes its types or imports", () => {
  const files = [["a/Base.java", "package a; import b.One; public class Base { public One get() { return null; } }"], ["b/One.java", "package b; public class One { public void go() {} public void stop() {} }"], ["c/One.java", "package c; public class One { public void go() {} }"], ["d/Main.java", "package d; class Main extends a.Base { void run() { get().go(); } }"]].map(([path, content]) => ({ path, content }));
  const read = (list, cache) => { let graph; analyzeSources("S", list, [], { cache, uses: value => { graph = value; } }); return JSON.stringify([...graph.uses].sort()); }, cache = new Map();
  assert.match(read(files, cache), /b\/One\.java\\u0000One\.go/);
  for (const [path, from, to, wanted] of [["d/Main.java", "go()", "stop()", /One\.stop/], ["a/Base.java", "import b.One", "import c.One", /c\/One\.java/], ["d/Main.java", "stop()", "go()", /c\/One\.java\\u0000One\.go/], ["c/One.java", "void go()", "void went()", /One/]]) {
    const at = files.findIndex(file => file.path === path); files[at] = { path, content: files[at].content.replace(from, to) };
    const kept = read(files, cache); assert.equal(kept, read(files, new Map())); assert.match(kept, wanted);
  }
});

test("a map with very many links is drawn", { timeout: 60_000 }, () => {
  const many = 380, files = Array.from({ length: many }, (_, at) => ({ path: `n/C${at}.java`, content: `package n; class C${at} { ${Array.from({ length: many }, (_, other) => `C${other} a${other};`).join(" ")} }` }));
  assert.ok(analyzeSources("S", files).relationships.length > 140_000);
});

test("two projects with a class of the same full name each use their own", () => {
  const guard = "package tools; class Guard { static void check() {} }", use = "package tools; class Use { void m() { Guard.check(); } }"; let graph;
  analyzeSources("S", [["one/tools/Guard.java", guard], ["one/tools/Use.java", use], ["two/tools/Guard.java", guard], ["two/tools/Use.java", use]].map(([path, content]) => ({ path, content })), [], { uses: value => { graph = value; } });
  const users = folder => [...graph.uses].filter(([, targets]) => [...targets].includes(`${folder}/tools/Guard.java\0Guard.check`)).map(([from]) => from.split("\0")[0]).filter(path => path.endsWith("Use.java"));
  assert.deepEqual(["one", "two"].map(users), [["one/tools/Use.java"], ["two/tools/Use.java"]]);
});
