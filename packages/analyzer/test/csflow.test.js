// Which part of a class uses which other one, in C#. The names and types are followed; nothing is run.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, codeChanges } from "../out/index.js";

function usesOf(files) {
  let graph;
  analyzeSources("Sample", Object.entries(files).map(([path, content]) => ({ path, content })), [], { uses: value => { graph = value; } });
  for (const file of Object.keys(files)) assert.ok(graph.follows(file), `${file} was not read`);
  const name = id => { const [file, part] = id.split("\0"); return part || file; };
  return new Set([...graph.uses].flatMap(([from, targets]) => targets.map(target => `${name(from)} > ${name(target)}`)));
}
const has = (uses, ...wanted) => { for (const use of wanted) assert.ok(uses.has(use), `missing ${use}\n${[...uses].join("\n")}`); };
const lacks = (uses, ...unwanted) => { for (const use of unwanted) assert.ok(!uses.has(use), `wrong ${use}`); };
const item = "namespace Shop; public class Item { public string Name { get; set; } = \"\"; public Price Price => new Price(2); public int Count; }", price = "namespace Shop { public record Price(int Cents) { public int Half() => Cents / 2; } }";

test("types of one namespace are found without an import, and members by the type of a value", () => {
  const uses = usesOf({ "Item.cs": item, "Price.cs": price, "Store.cs": "namespace Shop; public class Store { public Item Find(int id) => null!; public static int Limit = 3; public Item this[int at] => Find(at); }",
    "Cart.cs": `namespace Shop.Web;
    public class Cart {
      private readonly Store _store = new();
      public int Total(Item extra) { var first = _store.Find(1); var other = _store[2]; return extra.Price.Half() + first!.Count + (other?.Price.Cents ?? 0) + Store.Limit; }
      public Item Make() => new Item { Name = "a", Count = 2 };
      public string Text(Item one) => $"{one.Name,10} costs {{not}} {one.Price.Cents:N2}";
    }` });
  has(uses, "Cart._store > Store", "Cart.Total > Item", "Cart.Total > Cart._store", "Cart.Total > Store.Find", "Cart.Total > Store.this[]", "Cart.Total > Item.Price", "Cart.Total > Price.Half", "Cart.Total > Price.Cents", "Cart.Total > Item.Count", "Cart.Total > Store.Limit", "Cart.Make > Item.Name", "Cart.Make > Item.Count", "Cart.Text > Item.Name", "Cart.Text > Price.Cents", "Item.Price > Price", "Price.Half > Price.Cents", "Store.this[] > Store.Find");
  lacks(uses, "Cart.Total > Item.Name", "Cart.Text > Item.Count");
});
test("imports, aliases and the number of type arguments decide between equal names", () => {
  const uses = usesOf({ "a/Tool.cs": "namespace A; public static class Tool { public static void Run() {} } public interface IAsk { } ", "b/Tool.cs": "namespace B; public static class Tool { public static void Run() {} public class Part { public void Go() {} } }", "a/IAsk1.cs": "namespace A; public interface IAsk<T> : IAsk { T Answer(); }",
    "One.cs": "using A; class One { void M() { Tool.Run(); } }", "Two.cs": "using T = B.Tool; class Two { void M() { T.Run(); B.Tool.Run(); new T.Part().Go(); } }", "Three.cs": "using static A.Tool; class Three { void M() => Run(); }", "Four.cs": "using A; class Four : IAsk<One> { public One Answer() => null; void M(IAsk<Two> x) { x.Answer().ToString(); } }" });
  has(uses, "One.M > Tool.Run", "Two.M > Tool.Run", "Two.M > Tool.Part", "Three.M > Tool.Run", "Four.M > IAsk.Answer", "Four > IAsk", "Four.M > Two");
  let graph; analyzeSources("S", [{ path: "a.cs", content: "namespace A; public class X { public void Go() {} }" }, { path: "b.cs", content: "namespace B; public class X { public void Go() {} }" }, { path: "c.cs", content: "using B; class C { X x; void M() => x.Go(); }" }], [], { uses: value => { graph = value; } });
  const users = file => graph.usersOf(file, "X.Go").filter(user => user.path === "c.cs" && user.distance === 1).map(user => user.symbol); assert.deepEqual([users("a.cs"), users("b.cs")], [[], ["C.M"]]);
});
test("partial classes, base classes, extension methods and generic types are followed", () => {
  const uses = usesOf({ "A1.cs": "namespace N; public partial class Big { private int one; public void First() { Second(); } }", "A2.cs": "namespace N; partial class Big { void Second() { one = 2; } }",
    "Base.cs": "namespace N; public abstract class Base<T> { protected Base(int x) { } protected T Get() => default; public virtual void Close() {} }", "Item.cs": "namespace N; public class Item { public void Go() {} public static implicit operator int(Item i) => 1; }",
    "Kid.cs": "namespace N; class Kid : Base<Item> { public Kid() : base(1) { } void M() { Get().Go(); base.Close(); this.Close(); } }",
    "Ext.cs": "namespace N.More; public static class Ext { public static Item Twice(this Item item, int n = 2) => item; public static T Same<T>(this T x) => x; public static void AddShop(this IServices s) {} }",
    "Use.cs": `using N.More; using System.Linq; namespace N { class Use { List<Item> all = new(); Task<Item> Load() => null;
      async Task M(IServices s, Dictionary<string, Item> map, Item[] array) { all.First().Twice().Go(); foreach (var one in map.Values) one.Go(); var x = await Load(); x.Go(); s.AddShop(); }
      void L() { all.Where(i => i != null).Select(i => i.Twice()).ToList().ForEach(k => k.Go()); }
      void P(object o) { if (o is Item { } it) it.Go(); switch (o) { case Kid kid when kid != null: kid.Close(); break; } var r = o switch { Item q => q.Twice(), _ => null }; r.Go(); }
      T Pick<T>() => default; void G() { Pick<Item>().Go(); }
      void D(Action<Item> run) {} void E() { D(z => z.Go()); void Inner() { Go(); } Inner(); } void Go() {} } }` });
  has(uses, "Big.First > Big.Second", "Big.Second > Big.one", "Kid.constructor > Base.constructor", "Kid.M > Base.Get", "Kid.M > Item.Go", "Kid.M > Base.Close", "Use.M > Ext.Twice", "Use.M > Item.Go", "Use.M > Use.Load", "Use.M > Ext.AddShop", "Use.L > Ext.Twice", "Use.L > Item.Go", "Use.P > Item.Go", "Use.P > Kid", "Use.P > Base.Close", "Use.P > Ext.Twice", "Use.G > Item.Go", "Use.G > Use.Pick", "Use.E > Item.Go", "Use.E > Use.Go");
  lacks(uses, "Use.P > Use.Go", "Use.M > Use.Go", "Use.E > Use.Inner");
});
test("attributes, enums, delegates, events, raw text and switched-off code are read", () => {
  const uses = usesOf({ "Mark.cs": "namespace N; public class MarkAttribute : Attribute { public int Level { get; set; } }", "Color.cs": "namespace N; public enum Color { Red, Green = 4 } public delegate Item Maker(int n);", "Item.cs": "namespace N; public class Item { public event Action Done; public void Go() {} }",
    "Use.cs": "namespace N;\n[Mark(Level = 2)]\nclass Use {\n#if NETFRAMEWORK\n  void Old( { \n#else\n  Color Color { get; } = Color.Red;\n#endif\n  void M(Maker make, Item i) { make(1).Go(); i.Done += H; var s = \"\"\"\n    { \"a\": Color.Green \"\n    \"\"\"; var v = @\"c:\\\"; var w = $@\"{i}\"\"x\"; char c = '\"'; }\n  void H() {}\n  string N() => nameof(Item.Go) + typeof(Mark2<>).Name; }\nclass Mark2<T> { }" });
  has(uses, "Use > MarkAttribute", "Use > MarkAttribute.Level", "Use.Color > Color", "Use.Color > Color.Red", "Use.M > Maker", "Use.M > Item.Go", "Use.M > Item.Done", "Use.M > Use.H", "Use.N > Item.Go", "Use.N > Mark2");
  lacks(uses, "Use.M > Color.Green", "Use.M > Color");
});
test("an extension that fits wins over a method that does not, and nothing is guessed from a common name", () => {
  const uses = usesOf({ "Shop.cs": "namespace N; public interface IShop { void Check(int a); } public delegate int Ask(int n); public class Set { public void Strict() {} } public static class Ext { public static void Check(this IShop shop, int a, System.Action<Set> with) {} public static void Where(this IShop shop, int a) {} public static void OnlyHere(this IShop shop) {} }",
    "Use.cs": "namespace N; class Use { void A(IShop shop) { shop.Check(1, o => o.Strict()); } void B(Missing m) { m.Get().Where(1); m.Get().OnlyHere(); } int C(Ask ask) => ask(1) + ask.Invoke(2); }" });
  has(uses, "Use.A > Ext.Check", "Use.A > Set.Strict", "Use.B > Ext.OnlyHere", "Use.C > Ask"); lacks(uses, "Use.A > IShop.Check", "Use.B > Ext.Where", "Use.C > Ask.Invoke");
});
test("two projects with a class of the same full name each use their own", () => {
  const guard = "namespace Tools; static class Guard { public static void Check() {} }", use = "namespace Tools; class Use { void M() => Guard.Check(); }"; let graph;
  analyzeSources("S", [["one/Guard.cs", guard], ["one/Use.cs", use], ["two/Guard.cs", guard], ["two/in/Use.cs", use]].map(([path, content]) => ({ path, content })), [], { uses: value => { graph = value; } });
  assert.deepEqual(["one", "two"].map(folder => graph.usersOf(`${folder}/Guard.cs`, "Guard.Check").filter(user => user.symbol === "Use.M").map(user => user.path)), [["one/Use.cs"], ["two/in/Use.cs"]]);
});
test("a map with very many links is drawn", { timeout: 60_000 }, () => {
  const many = 380, files = Array.from({ length: many }, (_, at) => ({ path: `f${at}.cs`, content: `namespace N; class C${at} { ${Array.from({ length: many }, (_, other) => `C${other} a${other};`).join(" ")} }` }));
  assert.ok(analyzeSources("S", files).relationships.length > 140_000);
});
test("the map links C# files of one namespace, and a change names the method and its users", () => {
  const files = [{ path: "Item.cs", content: "namespace Shop;\n\npublic class Item\n{\n    public int Price()\n    {\n        return 2;\n    }\n}\n" }, { path: "Cart.cs", content: "namespace Shop;\n\npublic class Cart\n{\n    public int Total(Item item)\n    {\n        return item.Price();\n    }\n}\n" }];
  let graph; const map = analyzeSources("Shop", files, [], { uses: value => { graph = value; } });
  assert.ok(map.relationships.some(edge => edge.kind === "uses" && edge.source === "file:Cart.cs" && edge.target === "file:Item.cs"));
  const [change] = codeChanges("Item.cs", files[0].content, files[0].content.replace("return 2", "return 3"), graph);
  assert.equal(change.in, "Item.Price"); assert.equal(change.users[0].symbol, "Cart.Total");
});
test("broken and hostile C# is refused or read quickly", () => {
  for (const content of ["class A {", "class A { string s = \"open; }", "class A { void M() { $\"{\" } }", "/* open"]) { let graph; analyzeSources("S", [{ path: "A.cs", content }], [], { uses: value => { graph = value; } }); assert.ok(!graph.follows("A.cs"), content); }
  const began = performance.now(), nested = `class A { object M() => ${"x.Select(y => ".repeat(300)}y${")".repeat(300)}; int N() => ${"(".repeat(2000)}1${")".repeat(2000)}; ${"List<".repeat(400)}int${">".repeat(400)} f; bool B() => ${"a < b && ".repeat(2000)} true; }`;
  let graph; analyzeSources("S", [{ path: "A.cs", content: nested }], [], { uses: value => { graph = value; } });
  assert.ok(performance.now() - began < 3000, `${performance.now() - began} ms`);
});
