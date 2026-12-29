// Which part of a Kotlin package uses which other one, together with the Java next to it. Names and types are followed; nothing is run.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, codeChanges } from "../out/index.js";

function graphOf(files, options = {}) { let graph; const map = analyzeSources("S", Object.entries(files).map(([path, content]) => ({ path, content })), [], { ...options, uses: value => { graph = value; } }); return { graph, map }; }
/** Uses as "file:Part > file:Part". */
const usesOf = files => [...graphOf(files).graph.uses].flatMap(([from, targets]) => [...targets].map(target => `${from.replace("\0", ":")} > ${target.replace("\0", ":")}`)).sort();
const has = (list, ...wanted) => { for (const item of wanted) assert.ok(list.includes(item), `${item} is missing in\n${list.join("\n")}`); };
const lacks = (list, ...not) => { for (const item of not) assert.ok(!list.includes(item), `${item} should not be in\n${list.join("\n")}`); };

test("Kotlin: files of one package use each other without an import, and members are found by the type of a value", () => {
  const uses = usesOf({
    "cart.kt": "package shop\n\nclass Cart(private val items: List<Item>, by: Map<String, Item>) {\n    val first = by.getValue(\"a\")\n    fun total(): Int {\n        var sum = 0\n        for (item in items) sum += item.price()\n        return sum + first.cost\n    }\n    fun names() = items.filter { it.cost > 1 }.map { item -> item.name }.joinToString { \"$it ${total()}\" }\n}\n",
    "item.kt": "package shop\n\ndata class Item(val name: String, val cost: Int) { fun price(): Int = cost }\nclass Other(val name: String, val cost: Int) { fun price(): Int = 0 }\n"
  });
  has(uses, "cart.kt:Cart.total > item.kt:Item.price", "cart.kt:Cart.total > item.kt:Item.cost", "cart.kt:Cart.total > cart.kt:Cart.first", "cart.kt:Cart.total > cart.kt:Cart.items", "cart.kt:Cart.items > item.kt:Item",
    "cart.kt:Cart.names > item.kt:Item.cost", "cart.kt:Cart.names > item.kt:Item.name", "cart.kt:Cart.names > cart.kt:Cart.total", "item.kt:Item.price > item.kt:Item.cost");
  lacks(uses, "cart.kt:Cart.total > item.kt:Other.price", "cart.kt:Cart.names > item.kt:Other.name", "item.kt:Other.price > item.kt:Other.cost");
});

test("Kotlin: imports, other names for them, objects, companions and nested classes decide what a name means", () => {
  const uses = usesOf({
    "app/Main.kt": "package app\n\nimport store.Store\nimport store.open as launch\nimport store.Kind.*\nimport store.Store.Companion.LIMIT\nimport other.*\n\nval limit = 3\n\nfun main() {\n    val s = Store.create(limit)\n    println(s.load().title)\n    launch()\n    Registry.add(Store.Row(\"x\"))\n    if (LIMIT > 2) use(SMALL)\n    val limit = 4\n    println(limit)\n}\nfun use(kind: store.Kind) = kind.label\nfun shadow(limit: Int, launch: () -> Unit) { launch(); println(limit) }\n",
    "store/Store.kt": "package store\n\nclass Store private constructor() {\n    fun load(): Row = Row(\"a\")\n    class Row(val title: String)\n    companion object {\n        const val LIMIT = 3\n        fun create(n: Int): Store = Store()\n    }\n}\nenum class Kind(val label: String) { SMALL(\"s\"), LARGE(\"l\") }\nfun open() {}\n",
    "other/Registry.kt": "package other\n\nobject Registry { private val rows = mutableListOf<store.Store.Row>()\n    fun add(row: store.Store.Row) { rows += row } }\n"
  });
  has(uses, "app/Main.kt:main > store/Store.kt:Store.create", "app/Main.kt:main > store/Store.kt:Store.load", "app/Main.kt:main > store/Store.kt:Store.Row", "app/Main.kt:main > store/Store.kt:open", "app/Main.kt:main > other/Registry.kt:Registry.add", "app/Main.kt:main > store/Store.kt:Store.LIMIT",
    "app/Main.kt:main > store/Store.kt:Kind.SMALL", "app/Main.kt:main > app/Main.kt:limit", "app/Main.kt:use > store/Store.kt:Kind.label", "other/Registry.kt:Registry.add > other/Registry.kt:Registry.rows", "store/Store.kt:Kind.SMALL > store/Store.kt:Kind");
  lacks(uses, "app/Main.kt:shadow > store/Store.kt:open", "app/Main.kt:shadow > app/Main.kt:limit", "app/Main.kt:main > store/Store.kt:Kind.LARGE");
});

test("Kotlin: extension functions are chosen by what they extend, and a member comes before them", () => {
  const uses = usesOf({
    "a.kt": "package a\n\nopen class Animal { fun name() = \"\" }\nclass Dog : Animal() { val tail = 1 }\nclass Car { fun name() = \"\" ; val wheels = 4 }\n",
    "dogs.kt": "package a\n\nfun Animal.describe(): Dog = Dog()\nfun Animal.name(): Car = Car()\nval Dog.age: Int get() = tail\nfun <T : Animal> T.same(): T = this\n",
    "cars.kt": "package a\n\nfun Car.describe(): Car = this\nfun String.describe(): Int = length\n",
    "use.kt": "package a\n\nfun dog(d: Dog) = d.describe().tail + d.age\nfun car(c: Car?) = c?.describe()?.wheels\nfun text() = \"a\".describe()\nfun member(d: Dog) = d.name()\nfun kept(d: Dog) = d.same().tail\n"
  });
  has(uses, "use.kt:dog > dogs.kt:describe", "use.kt:dog > a.kt:Dog.tail", "use.kt:dog > dogs.kt:age", "use.kt:car > cars.kt:describe", "use.kt:car > a.kt:Car.wheels", "use.kt:text > cars.kt:describe", "use.kt:member > a.kt:Animal.name", "use.kt:kept > a.kt:Dog.tail", "dogs.kt:age > a.kt:Dog.tail");
  lacks(uses, "use.kt:dog > cars.kt:describe", "use.kt:car > dogs.kt:describe", "use.kt:member > dogs.kt:name");
});

test("Kotlin: a lambda gets its `it`, its parameters and its `this` from the function it is given to", () => {
  const uses = usesOf({
    "html.kt": "package h\n\nclass Html { fun body(make: Body.() -> Unit) { Body().make() } ; val lang = \"en\" }\nclass Body { fun p(text: String) {} ; var title = \"\" }\nfun html(make: Html.() -> Unit): Html = Html().apply(make)\nclass Box<T>(val value: T) { fun <R> map(turn: (T) -> R): Box<R> = Box(turn(value)) }\n",
    "use.kt": "package h\n\nfun page() = html { body { p(lang); title = \"x\" } }\nfun boxes() = Box(Body()).map { it.title }.value.length\nfun chain() = Box(Html()).map { h -> Box(h) }.value.value.lang\nfun scoped(b: Body?) = b?.let { one -> one.title } ?: Body().run { title }\nfun fluent() = Body().also { it.p(\"\") }.apply { title = \"y\" }.title\nfun block() = with(Html()) { body { this@with.lang } }\n"
  });
  has(uses, "use.kt:page > html.kt:html", "use.kt:page > html.kt:Html.body", "use.kt:page > html.kt:Html.lang", "use.kt:page > html.kt:Body.p", "use.kt:page > html.kt:Body.title", "use.kt:boxes > html.kt:Body.title", "use.kt:boxes > html.kt:Box.map", "use.kt:boxes > html.kt:Box.value",
    "use.kt:chain > html.kt:Html.lang", "use.kt:scoped > html.kt:Body.title", "use.kt:fluent > html.kt:Body.p", "use.kt:fluent > html.kt:Body.title", "use.kt:block > html.kt:Html.lang", "use.kt:block > html.kt:Html.body");
});

test("Kotlin: a check for a type counts from there on", () => {
  const uses = usesOf({ "a.kt": `package a

sealed interface Shape
class Circle(val radius: Int) : Shape
class Square(val side: Int) : Shape
class Holder(val shape: Shape)

fun size(s: Shape) = when (s) {
    is Circle -> s.radius
    is Square -> s.side
}
fun early(s: Shape): Int { if (s !is Circle) return 0; return s.radius }
fun both(s: Any?) = s is Square && s.side > 1
fun cast(s: Shape): Int { (s as Square); return s.side }
fun deep(h: Holder) = if (h.shape is Circle) h.shape.radius else 0
fun safe(s: Shape) = (s as? Square)?.side
fun other(s: Shape) = if (s is Circle) 1 else 2
` });
  has(uses, "a.kt:size > a.kt:Circle.radius", "a.kt:size > a.kt:Square.side", "a.kt:early > a.kt:Circle.radius", "a.kt:both > a.kt:Square.side", "a.kt:cast > a.kt:Square.side", "a.kt:deep > a.kt:Circle.radius", "a.kt:deep > a.kt:Holder.shape", "a.kt:safe > a.kt:Square.side", "a.kt:other > a.kt:Circle");
  lacks(uses, "a.kt:other > a.kt:Circle.radius");
});

test("Kotlin: operators, `by`, taking apart, named arguments and references to functions are uses", () => {
  const uses = usesOf({ "a.kt": `package a

import kotlin.reflect.KProperty

data class Point(val x: Int, val y: Int = 0) { operator fun plus(o: Point) = Point(x + o.x, y) ; operator fun compareTo(o: Point) = 0 }
class Grid { operator fun get(at: Int): Point = Point(at) ; operator fun set(at: Int, p: Point) {} ; operator fun iterator(): Iterator<Point> = TODO() ; operator fun contains(p: Point) = true ; operator fun invoke() = Point(1) }
infix fun Point.to2(o: Point) = this
class Saved<T>(val v: T) { operator fun getValue(own: Any?, p: KProperty<*>): T = v }
fun <T> saved(make: () -> T) = Saved(make())
class Rows(inner: List<Point>) : List<Point> by inner

fun sum(a: Point, b: Point) = (a + b).x
fun less(a: Point, b: Point) = a < b
fun cell(g: Grid) = g[1].x
fun put(g: Grid) { g[1] = Point(2) }
fun apart(p: Point): Int { val (a, b) = p; return a + b }
fun each(g: Grid) { for ((x, y) in g) println(x + y) }
fun inside(g: Grid, p: Point) = p in g
fun called(g: Grid) = g().y
fun word(p: Point) = p to2 p
fun named() = Point(x = 1, y = 2)
fun copied(p: Point) = p.copy(y = 3)
fun handed(all: List<Point>) = all.map(Point::x) + all.map(::first)
fun first(p: Point) = p.x
fun makers() = listOf(1).map(::Point).first().y
val lazyPoint by saved { Point(1) }
fun late() = lazyPoint.y
val kept by lazy { Point(3) }
fun later() = kept.x
fun firstOf(r: Rows) = r.first().x
` });
  has(uses, "a.kt:sum > a.kt:Point.plus", "a.kt:sum > a.kt:Point.x", "a.kt:less > a.kt:Point.compareTo", "a.kt:cell > a.kt:Grid.get", "a.kt:cell > a.kt:Point.x", "a.kt:put > a.kt:Grid.set", "a.kt:apart > a.kt:Point.x", "a.kt:apart > a.kt:Point.y", "a.kt:each > a.kt:Grid.iterator", "a.kt:each > a.kt:Point.x",
    "a.kt:inside > a.kt:Grid.contains", "a.kt:called > a.kt:Grid.invoke", "a.kt:called > a.kt:Point.y", "a.kt:word > a.kt:to2", "a.kt:named > a.kt:Point.x", "a.kt:named > a.kt:Point.y", "a.kt:copied > a.kt:Point.y", "a.kt:handed > a.kt:Point.x", "a.kt:handed > a.kt:first", "a.kt:makers > a.kt:Point", "a.kt:makers > a.kt:Point.y",
    "a.kt:lazyPoint > a.kt:saved", "a.kt:lazyPoint > a.kt:Saved.getValue", "a.kt:late > a.kt:Point.y", "a.kt:late > a.kt:lazyPoint", "a.kt:later > a.kt:Point.x", "a.kt:firstOf > a.kt:Point.x");
  lacks(uses, "a.kt:cell > a.kt:Grid.set", "a.kt:copied > a.kt:Point.x");
});

test("Kotlin: an extension of a type from outside is found by the name of that type", () => {
  const uses = usesOf({
    "ext.kt": "package e\n\nimport org.lib.Node\nimport org.lib.Leaf\n\nclass Name(val text: String)\nfun Node.toName(): Name = Name(\"\")\n",
    "leaf.kt": "package e\n\nimport org.lib.Leaf\n\nfun Leaf.toName(): Name = Name(\"\")\nfun String.shout(): Name = Name(this)\n",
    "use.kt": "package u\n\nimport e.toName\nimport e.shout\nimport org.lib.*\nimport org.lib.Node\nimport org.lib.Leaf\nimport kotlin.properties.ReadOnlyProperty\n\nfun a(n: Node) = n.toName().text\nfun b(l: Leaf) = l.toName()\nfun c(n: Node) = n.children().first().value.shout()\nfun <T : Any> d(make: (String) -> T): ReadOnlyProperty<e.Name, T> = ReadOnlyProperty { own, _ -> make(own.text) }\nclass Kept(val turn: Node.(List<Int>) -> Int)\nfun Kept.turn(on: Boolean, more: () -> Int) = 1\nfun e(k: Kept) = k.turn(true) { 2 }\n"
  });
  has(uses, "use.kt:a > ext.kt:toName", "use.kt:a > ext.kt:Name.text", "use.kt:b > leaf.kt:toName", "use.kt:c > leaf.kt:shout", "use.kt:d > ext.kt:Name.text", "use.kt:e > use.kt:turn");
  lacks(uses, "use.kt:a > leaf.kt:toName", "use.kt:b > ext.kt:toName", "use.kt:e > use.kt:Kept.turn");
});

test("Kotlin: private constructors, inherited defaults, `this` that was checked, `<*>` and `expect` are understood", () => {
  const uses = usesOf({
    "a.kt": `package a

class Tags private constructor(val all: List<Int>) { companion object { operator fun invoke(n: Int): Tags = Tags(listOf(n)) ; operator fun invoke(all: List<Int>, more: Int = 0): Tags = Tags(all) } }
open class Name(val text: String) { open fun copy(maybe: Boolean = false, tags: Int = 0): Name = this }
class Own(val part: Int) : Name("") { override fun copy(maybe: Boolean, tags: Int): Own = this }
class List2(val rawType: Name) : Name("")
abstract class Node<T : Node<T>> { val inner: List<T> = listOf() ; val label = "" }
data class Value<T>(val base: T, val more: T)
interface Tagged { val tags: Int }
class Holder(by: Tagged) : Tagged by by
abstract class Adapter(val element: String)
class Hidden(private val size: Int) { val shared = size }
open class Outer { val size = 1 ; fun inside(h: Hidden) = h.shared }
class Shell { class Core { private val depth = 1 ; fun own() = depth } ; fun depth() = 2 ; fun peek(c: Core) = with(c) { depth() } ; companion object { private val secret = 3 ; private object Empty } ; fun told() = secret ; fun empty(v: Any?) = v === Empty }
`,
    "b.kt": `package a

fun made() = Tags(1)
fun madeOf() = Tags(all = listOf(1))
fun copied(o: Own) = o.copy(maybe = true).part
fun Name.raw(): Name? = when (this) { is List2 -> rawType ; is Own -> null ; else -> this }
fun labels(n: Node<*>) = n.inner.map { it.label }
fun <T> Value<T>.with(base: T) = copy(base = base)
fun held(h: Holder) = h.tags
fun adapter(element: String): Adapter = object : Adapter(element) {}
fun unknown(x: Missing) = x.go().both()
fun one(x: Missing) = x.go().single2()
fun Name.both() = 1
fun plat() = system()
class Sub : Outer()
fun Outer.seen(h: Hidden) = with(h) { size }
`,
    "c.kt": "package a\n\nfun Tags.both() = 1\nfun Tags.single2() = 1\nexpect fun system(): Name\n", "jvm/c.kt": "package a\n\nactual fun system(): Name = Name(\"\")\n"
  });
  has(uses, "b.kt:made > a.kt:Tags.invoke", "b.kt:madeOf > a.kt:Tags.invoke", "a.kt:Tags.invoke > a.kt:Tags", "b.kt:copied > a.kt:Own.copy", "b.kt:copied > a.kt:Own.part", "b.kt:raw > a.kt:List2.rawType", "b.kt:labels > a.kt:Node.label", "b.kt:with > a.kt:Value.base", "b.kt:held > a.kt:Tagged.tags", "b.kt:one > c.kt:single2", "b.kt:plat > jvm/c.kt:system", "b.kt:seen > a.kt:Outer.size", "a.kt:Outer.inside > a.kt:Hidden.shared", "a.kt:Shell.told > a.kt:Shell.secret", "a.kt:Shell.empty > a.kt:Shell.Empty");
  lacks(uses, "b.kt:seen > a.kt:Hidden.size", "a.kt:Shell.peek > a.kt:Core.depth", "b.kt:made > a.kt:Tags.all", "b.kt:madeOf > a.kt:Tags.all", "b.kt:adapter > a.kt:Adapter.element", "b.kt:unknown > b.kt:both", "b.kt:unknown > c.kt:both");
});

test("Kotlin: a value that cannot be called does not hide a function of the same name", () => {
  const uses = usesOf({
    "a.kt": `package a
import kotlin.properties.ReadOnlyProperty
interface Config { fun sub(k: String): Config }
open class Rule(val config: Config)
class Callable { operator fun invoke(x: Boolean) = x }
fun <T : Any> config(defaultValue: T): ReadOnlyProperty<Rule, T> = config(defaultValue) { it }
fun <T : Any, U : Any> config(defaultValue: T, transformer: (T) -> U): ReadOnlyProperty<Rule, U> = TODO()
class V(val value: String)
class Vs(private val values: List<V>) : Iterable<V> by values
fun vs(vararg p: String): Vs = TODO()
`, "b.kt": `package b
import a.*
class One(config: Config) : Rule(config) {
  private val on: Boolean by config(true)
  private val list: List<String> by config(vs("a")) { l -> l.map { it.value } }
}
class Two(config: Callable) { val on = config(true) }
` });
  has(uses, "b.kt:One.on > a.kt:config", "b.kt:One.list > a.kt:config", "b.kt:One.list > a.kt:V.value", "b.kt:Two.on > a.kt:Callable.invoke");
  lacks(uses, "b.kt:Two.on > a.kt:config");
});
test("Kotlin and Java of one project use each other", () => {
  const files = {
    "shop/Item.java": "package shop;\n\npublic class Item {\n    public static final int MAX = 3;\n    private String name;\n    public String getName() { return name; }\n    public void setName(String name) { this.name = name; }\n    public static Item of(String name) { return new Item(); }\n    public Shelf shelf() { return new Shelf(1); }\n    public int width() { return shelf().getWidth() + Tools.twice(2) + ToolsKt.wide(shelf()) + Tools.INSTANCE.once(1); }\n    public interface Watcher { void seen(Item item); }\n}\n",
    "shop/Shelf.kt": "package shop\n\nclass Shelf(val width: Int) {\n    var label = \"\"\n    fun first(): Item = Item.of(\"a\")\n    fun title(): String { val item = first(); item.name = \"b\"; return item.name + Item.MAX }\n    fun watch(w: Item.Watcher) = watch(Item.Watcher { it.width() })\n}\n",
    "shop/tools.kt": "@file:JvmName(\"ToolsKt\")\npackage shop\n\nobject Tools { @JvmStatic fun twice(n: Int) = n * 2 ; fun once(n: Int) = n }\nfun wide(s: Shelf) = s.width\n"
  };
  const uses = usesOf(files);
  has(uses, "shop/Shelf.kt:Shelf.first > shop/Item.java:Item.of", "shop/Shelf.kt:Shelf.title > shop/Item.java:Item.setName", "shop/Shelf.kt:Shelf.title > shop/Item.java:Item.getName", "shop/Shelf.kt:Shelf.title > shop/Item.java:Item.MAX", "shop/Shelf.kt:Shelf.watch > shop/Item.java:Item.Watcher", "shop/Shelf.kt:Shelf.watch > shop/Item.java:Item.width");
  has(uses, "shop/Item.java:Item.shelf > shop/Shelf.kt:Shelf", "shop/Item.java:Item.width > shop/Shelf.kt:Shelf.width", "shop/Item.java:Item.width > shop/tools.kt:Tools.twice", "shop/Item.java:Item.width > shop/tools.kt:wide", "shop/Item.java:Item.width > shop/tools.kt:Tools.once");
});

test("Kotlin: strings, comments, new lines and odd forms are read as they are meant", () => {
  const uses = usesOf({ "a.kt": `@file:Suppress("x")
package a

/* one /* inside */ still a comment: gone() */
fun gone() = 1
fun here() = 2
val text = """
  gone() \${ here() } $name "quoted" \${ "\${here()}" }
"""
val name: String
    get() = "a{b" + '{'
val other
    get() = name
fun chain(l: List<String>) = l
    .map { \`odd name\`(it) }
    // a comment in between
    ?.first()
fun \`odd name\`(s: String): Int = s.length
fun lines(): Int {
    val a = here()
    -gone()
    return a
}
fun interface Step { fun run(): Int }
val step = Step { here() }
fun <T> pick(vararg all: T, or: T? = null): T where T : Any = all[0]
class Deep { inner class In { fun up() = this@Deep.low() } ; private fun low() = 1 ; init { low() } ; constructor(a: Int) : this() { here() } ; constructor() }
typealias Many = List<Deep>
fun many(m: Many) = pick(m.first(), or = null)
val made = object : Step { override fun run() = here() + own() ; fun own() = gone() }
annotation class Mark(val on: Int)
@Mark(on = 1) fun marked() { val f = fun(x: Int): Int { return x + here() }; f(1) }
fun last() { outer@ for (i in 0..2) { if (i > 1) break@outer else continue }; try { here() } catch (e: Exception) { gone() } finally { name } }
fun generic(a: Int, b: Int) = here() < a && b > (gone())
` });
  has(uses, "a.kt:text > a.kt:here", "a.kt:text > a.kt:name", "a.kt:other > a.kt:name", "a.kt:chain > a.kt:odd name", "a.kt:lines > a.kt:here", "a.kt:lines > a.kt:gone", "a.kt:step > a.kt:Step", "a.kt:step > a.kt:here", "a.kt:Deep.In > a.kt:Deep.low", "a.kt:Deep > a.kt:Deep.low", "a.kt:Deep.constructor > a.kt:here",
    "a.kt:many > a.kt:Many", "a.kt:Many > a.kt:Deep", "a.kt:many > a.kt:pick", "a.kt:made > a.kt:Step", "a.kt:made > a.kt:here", "a.kt:made > a.kt:gone", "a.kt:marked > a.kt:Mark.on", "a.kt:marked > a.kt:here", "a.kt:last > a.kt:gone", "a.kt:last > a.kt:name", "a.kt:generic > a.kt:gone");
  lacks(uses, "a.kt:text > a.kt:gone", "a.kt:gone > a.kt:here");
});

test("Kotlin: a changed function names who is affected in other files, and the map gets the uses between files", () => {
  const files = { "a.kt": "package a\n\nfun price(): Int = 1\nfun other(): Int = 2\n", "b.kt": "package a\n\nclass Shop { fun total() = price() }\n", "c.kt": "package a\n\nfun show(s: Shop) = s.total()\n" };
  const { graph, map } = graphOf(files), [change] = codeChanges("a.kt", files["a.kt"], files["a.kt"].replace("= 1", "= 3"), graph);
  assert.equal(change.name, "price"); assert.deepEqual([change.users[0].path, change.users[0].symbol], ["b.kt", "Shop.total"]);
  const edge = map.relationships.find(({ source, target }) => source === "file:b.kt" && target === "file:a.kt"); assert.equal(edge?.kind, "uses"); assert.equal(edge.certainty, "confirmed");
});

test("Kotlin: code that cannot be read in full is left out, and code that never ends does no harm", () => {
  assert.deepEqual(usesOf({ "a.kt": "package a\nfun broken( {\nfun other() = broken()\n" }), []);
  assert.doesNotThrow(() => usesOf({ "a.kt": "package a\nval a = b\nval b = a\nfun f() = g()\nfun g() = f()\nclass X : Y()\nopen class Y : X()\nfun <T : T> loop(t: T) = t.x\ntypealias A = B\ntypealias B = A\nfun h(a: A) = a.z\n" }));
  assert.doesNotThrow(() => usesOf({ "a.kt": `package a\nfun f() = ${"(".repeat(3000)}1${")".repeat(3000)}\nfun g() = ${"g { ".repeat(400)}1${" }".repeat(400)}\nfun h() = 1${" + h()".repeat(5000)}\n` }));
});

test("Kotlin: a reading that keeps earlier results says the same as a fresh one", () => {
  const files = [["a.kt", "package a\nfun get() = One()\n"], ["b.kt", "package a\nclass One { fun go() = 1 }\nclass Two { fun go() = 1 }\n"], ["c.kt", "package a\nfun use() = get().go()\n"], ["d.kt", "package a\nfun One.far() = 1\nfun Two.far() = 2\n"], ["e.kt", "package a\nfun far() = get().far()\n"], ["F.java", "package a; class F { int f() { return AKt.get().go(); } }"]].map(([path, content]) => ({ path, content })), cache = new Map();
  const read = kept => { let graph; analyzeSources("S", files, [], { cache: kept, uses: value => { graph = value; } }); return [...graph.uses].flatMap(([from, targets]) => [...targets].map(target => `${from.replace("\0", ":")} > ${target.replace("\0", ":")}`)).filter(use => !use.startsWith("b.kt")).sort(); };
  has(read(cache), "c.kt:use > b.kt:One.go", "F.java:F.f > b.kt:One.go");
  files[0] = { path: "a.kt", content: "package a\nfun get() = Two()\n" };
  const kept = read(cache); assert.deepEqual(kept, read(new Map())); has(kept, "c.kt:use > b.kt:Two.go", "F.java:F.f > b.kt:Two.go"); lacks(kept, "c.kt:use > b.kt:One.go", "F.java:F.f > b.kt:One.go");
});

test("Kotlin: broken and hostile code is refused or read quickly", () => {
  const n = 50_000, began = performance.now(), slow = [];
  // The slowdown this guards against took ten seconds. GitHub's computers are about three times slower than a Mac.
  const time = (name, content) => { const at = performance.now(); analyzeSources("S", [{ path: "x.kt", content }]); const ms = performance.now() - at; if (ms > 3000) slow.push(`${name}: ${Math.round(ms)} ms`); };
  for (const body of ["(".repeat(n), "x" + ".a()".repeat(n), "a" + "+a".repeat(n), "{".repeat(n) + "}".repeat(n), "f(".repeat(n) + ")".repeat(n), "f<".repeat(n), "a<b ".repeat(n), "x" + "?.let { it }".repeat(5000), "if (a) b else ".repeat(n) + "c", "\"${".repeat(n), "\"\"\"", "'", "/*".repeat(n), "x.", "a[", "!".repeat(n) + "x", "when(x) { ".repeat(n), "a ?: ".repeat(n) + "b", "a as ".repeat(n) + "B", "@A ".repeat(n) + "x", "x" + "!!".repeat(n), "a b ".repeat(n)]) time(body.slice(0, 16), `package x\nfun f() = ${body}\n`);
  time("values", `package x\nfun f() {\n${Array.from({ length: 20_000 }, (_, at) => `val x${at + 1} = x${at}.a(x${at})`).join("\n")}\n}\n`);
  time("overloads", `package x\n${Array.from({ length: 400 }, (_, at) => `fun g(a: T${at}, b: () -> Int) = 1`).join("\n")}\nfun f() = ${"g(1) { ".repeat(12)}1${" }".repeat(12)}\n`);
  time("types", `package x\nval a: ${"List<".repeat(n)}Int${">".repeat(n)}\n`);
  assert.deepEqual(slow, []); assert.ok(performance.now() - began < 30_000, `${performance.now() - began} ms`);
  for (const content of ["", "package", "package x\nfun", "class", "class A(", "class A { fun", "fun (", "val", "val a by", "enum class A { B, ", "object", "import", "@", "fun f() = \u0000", "}"]) analyzeSources("S", [{ path: "x.kt", content }]);
});
