// Which part of a Dart or Flutter project uses which other one. Names and types are followed; nothing is run.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, codeChanges } from "../out/index.js";
import { readDartFile } from "../out/dartflow.js";

const PUB = [{ path: "pubspec.yaml", content: "name: shop\n" }];
function graphOf(files, options = {}) { let graph; const map = analyzeSources("S", Object.entries(files).map(([path, content]) => ({ path, content })), PUB, { ...options, uses: value => { graph = value; } }); return { graph, map }; }
/** Uses as "file:Part > file:Part". Every file has to be read. */
const usesOf = files => { const { graph } = graphOf(files); for (const file of Object.keys(files)) assert.ok(graph.follows(file), `${file} cannot be read`); return [...graph.uses].flatMap(([from, targets]) => [...targets].map(target => `${from.replace("\0", ":")} > ${target.replace("\0", ":")}`)).sort(); };
const has = (list, ...wanted) => { for (const item of wanted) assert.ok(list.includes(item), `${item} is missing in\n${list.join("\n")}`); };
const lacks = (list, ...not) => { for (const item of not) assert.ok(!list.includes(item), `${item} should not be in\n${list.join("\n")}`); };

test("Dart: members are found by the type of a value, written or not", () => {
  const uses = usesOf({
    "lib/item.dart": "class Item { final int price; Item(this.price); int total() => price; }\nclass Other { int total() => 0; }\nclass Plain {}\n",
    "lib/main.dart": "import 'package:shop/item.dart';\nint typed(Item x) => x.total();\nint made() { final x = Item(3); return x.total(); }\nvar plain = Plain();\nint many(List<Item> all) => all.where((i) => i.price > 1).map((i) => i.total()).first;\nFuture<int> later(Future<Item> f) async { final i = await f; return i.price; }\n"
  });
  has(uses, "lib/main.dart:typed > lib/item.dart:Item", "lib/main.dart:typed > lib/item.dart:Item.total", "lib/main.dart:made > lib/item.dart:Item.constructor", "lib/main.dart:made > lib/item.dart:Item.total", "lib/main.dart:plain > lib/item.dart:Plain", "lib/item.dart:Item.total > lib/item.dart:Item.price", "lib/item.dart:Item.constructor > lib/item.dart:Item.price", "lib/main.dart:many > lib/item.dart:Item.price", "lib/main.dart:many > lib/item.dart:Item.total", "lib/main.dart:later > lib/item.dart:Item.price");
  lacks(uses, "lib/main.dart:typed > lib/item.dart:Other.total", "lib/main.dart:made > lib/item.dart:Item");
});

test("Dart: names given to imports, `show`, `hide`, passed on files and private names decide what is meant", () => {
  const uses = usesOf({
    "a.dart": "int shared() => 1;\nint hidden() => 2;\nint _own() => 3;\nclass Cart { Cart.empty(); static int count = 0; }\ntypedef Basket = Cart;\n",
    "b.dart": "export 'a.dart' show shared, Cart, Basket;\n",
    "c.dart": "import 'b.dart' as p;\nimport 'a.dart' hide hidden;\nint one() => p.shared() + p.Cart.count;\nint two() => hidden() + _own();\nfinal cart = p.Cart.empty();\nfinal basket = Basket.empty();\n"
  });
  has(uses, "c.dart:one > a.dart:shared", "c.dart:one > a.dart:Cart", "c.dart:one > a.dart:Cart.count", "c.dart:cart > a.dart:Cart.empty", "c.dart:basket > a.dart:Basket", "c.dart:basket > a.dart:Cart.empty");
  lacks(uses, "c.dart:two > a.dart:hidden", "c.dart:two > a.dart:_own");
});

test("Dart: the files of one library share private names and imports, other files do not", () => {
  const uses = usesOf({
    "model.dart": "class Model { int value() => 1; }\n", "lib.dart": "import 'model.dart';\npart 'part.dart';\nint _read(Model m) => m.value();\n",
    "part.dart": "part of 'lib.dart';\nint use(Model m) => _read(m);\n", "other.dart": "import 'lib.dart';\nint nope() => _read(use);\n"
  });
  has(uses, "part.dart:use > lib.dart:_read", "part.dart:use > model.dart:Model", "other.dart:nope > lib.dart:_read".replace("_read", "use").replace("lib.dart:use", "part.dart:use")); lacks(uses, "other.dart:nope > lib.dart:_read");
});

test("Flutter: a widget, its state, its builders and what it finds above it lead to the right class", () => {
  const uses = usesOf({ "lib/screen.dart": `import 'package:flutter/material.dart';
class Screen extends StatefulWidget { const Screen({super.key, required this.title, this.model}); final String title; final Counter? model; @override State<Screen> createState() => _ScreenState(); }
class Counter extends ChangeNotifier { int count = 0; void add() { count++; notifyListeners(); } }
class Scope extends InheritedWidget { const Scope({required this.counter, required super.child}); final Counter counter; static Scope of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<Scope>()!; }
class _ScreenState extends State<Screen> {
  int taps = 0;
  @override Widget build(BuildContext context) => Column(children: [
    Text(widget.title), Button(onPressed: () => setState(() { taps += 1; })),
    ListenableBuilder(listenable: widget.model!, builder: (context, child) => Text('\${widget.model!.count} \${Scope.of(context).counter.count}')),
    ValueListenableBuilder(valueListenable: ValueNotifier(Counter()), builder: (context, value, _) => Text('\${value.count}')),
    if (taps case > 3) const Big(size: 3) else ...[for (final n in [1, 2]) Big(size: n)],
  ]);
}
class Big extends StatelessWidget { const Big({required this.size}); final int size; @override Widget build(BuildContext context) => _part(context); Widget _part(BuildContext c) => Text('$size'); }
` });
  has(uses, "lib/screen.dart:Screen.createState > lib/screen.dart:_ScreenState", "lib/screen.dart:_ScreenState > lib/screen.dart:Screen", "lib/screen.dart:_ScreenState.build > lib/screen.dart:Screen.title", "lib/screen.dart:_ScreenState.build > lib/screen.dart:_ScreenState.taps", "lib/screen.dart:_ScreenState.build > lib/screen.dart:Counter.count", "lib/screen.dart:_ScreenState.build > lib/screen.dart:Scope.of", "lib/screen.dart:_ScreenState.build > lib/screen.dart:Scope.counter", "lib/screen.dart:_ScreenState.build > lib/screen.dart:Big.constructor", "lib/screen.dart:Big.build > lib/screen.dart:Big._part", "lib/screen.dart:Big._part > lib/screen.dart:Big.size", "lib/screen.dart:Counter.add > lib/screen.dart:Counter.count");
});

test("Dart: mixins come before the class above, and what that class is limited to comes last", () => {
  const uses = usesOf({ "a.dart": `class Base { void set() {} void go() {} int get size => 1; }
class Middle extends Base { @override void set() {} @override int get size => super.size; }
mixin Extra on Base { void more() { set(); } }
mixin Last { void go() {} }
class Full extends Middle with Extra, Last { void run() { set(); go(); more(); super.set(); } bool operator ==(Object other) => super == other; }
class Eq { bool operator ==(Object o) => true; }
class Eq2 extends Eq { bool operator ==(Object o) => super == o; }
bool same(Eq a, Eq b) => a != b;
` });
  has(uses, "a.dart:Full.run > a.dart:Middle.set", "a.dart:Full.run > a.dart:Last.go", "a.dart:Full.run > a.dart:Extra.more", "a.dart:Extra.more > a.dart:Base.set", "a.dart:Middle.size > a.dart:Base.size", "a.dart:Eq2.== > a.dart:Eq.==", "a.dart:same > a.dart:Eq.==");
  lacks(uses, "a.dart:Full.run > a.dart:Base.set", "a.dart:Full.run > a.dart:Base.go", "a.dart:Eq2.== > a.dart:Eq2.==");
});

test("Dart: extensions, generic classes, cascades, enums, records and patterns are followed", () => {
  const uses = usesOf({ "a.dart": `class Item { int value = 1; void bump() {} Item operator +(Item o) => o; int operator [](int i) => i; }
class Box<T> { final T item; const Box(this.item); T get() => item; Box<R> to<R>(R Function(T) f) => Box(f(item)); }
extension Reading on Item { int read() => value; }
extension on String { int half() => length; }
extension Bad on int { int read() => this; }
enum Kind { small(1), big.wide(2); const Kind(this.n); const Kind.wide(this.n); final int n; bool get isBig => this == big; }
enum Tone { light, dark }
sealed class Shape {} class Circle extends Shape { final double r; Circle(this.r); } class Square extends Shape { final double side; Square(this.side); }
`, "b.dart": `import 'a.dart';
int read(Box<Item> box) => box.get().read() + box.to((i) => i.value).get().read();
Item chain() => Item()..bump()..value = 2;
Item plus(Item a) => (a + a)..[0];
double area(Shape s) => switch (s) { Circle(:final r) => r, Square(side: var x) when x > 0 => x, _ => 0 };
double old(Shape s) { if (s is Circle) return s.r; if (s is! Square) return 0; return s.side; }
(Item, {Item second}) both() => (Item(), second: Item());
int apart() { final (a, second: b) = both(); a.bump(); return b.value + both().$1.value; }
bool tone(Tone t) { switch (t) { case Tone.light: return true; case Tone.dark: return Kind.small.isBig; } }
Iterable<String> names() => Tone.values.map((t) => t.name);
` });
  has(uses, "b.dart:read > a.dart:Box.get", "b.dart:read > a.dart:Reading.read", "b.dart:read > a.dart:Bad.read", "b.dart:read > a.dart:Item.value", "b.dart:chain > a.dart:Item.bump", "b.dart:chain > a.dart:Item.value", "b.dart:plus > a.dart:Item.+", "b.dart:plus > a.dart:Item.[]", "a.dart:Kind.small > a.dart:Kind.constructor", "a.dart:Kind.big > a.dart:Kind.wide", "a.dart:Kind.isBig > a.dart:Kind.big", "a.dart:Tone.light > a.dart:Tone",
    "b.dart:area > a.dart:Circle.r", "b.dart:area > a.dart:Square.side", "b.dart:old > a.dart:Circle.r", "b.dart:old > a.dart:Square.side", "b.dart:apart > b.dart:both", "b.dart:apart > a.dart:Item.bump", "b.dart:apart > a.dart:Item.value", "b.dart:tone > a.dart:Tone.light", "b.dart:tone > a.dart:Kind.isBig", "b.dart:names > a.dart:Tone");
});

test("Dart: constructors, initializers and types that are left out are followed", () => {
  const uses = usesOf({ "a.dart": `class Log { void write(String s) {} }
abstract class Repo { Log get log; Future<List<Row>> load(Query q); }
class Row { final int id; Row(this.id); Row.from(Map<String, Object?> json) : id = parse(json), super(); factory Row.zero() = Row._z; Row._z() : this(0); }
class Query { final Log log; Query({Log? log}) : log = log ?? Log(); }
int parse(Map<String, Object?> json) => 1;
class Real extends Repo { @override final log = Log(); @override load(q) async { q.log.write(''); return [Row.from({})]; } }
void use(Repo r) async { for (final row in await r.load(Query())) { print(row.id); } r.log.write('x'); }
void local(int parse) { print(parse); void inner(Row r) => r.id; inner(Row.zero()); }
` });
  has(uses, "a.dart:Row.from > a.dart:parse", "a.dart:Row.from > a.dart:Row.id", "a.dart:Row.zero > a.dart:Row._z", "a.dart:Row._z > a.dart:Row.constructor", "a.dart:Query.constructor > a.dart:Log", "a.dart:Real.load > a.dart:Log.write", "a.dart:Real.load > a.dart:Query.log", "a.dart:Real.load > a.dart:Row.from", "a.dart:use > a.dart:Row.id", "a.dart:use > a.dart:Log.write", "a.dart:use > a.dart:Repo.load", "a.dart:local > a.dart:Row.id", "a.dart:local > a.dart:Row.zero");
  lacks(uses, "a.dart:local > a.dart:parse");
});

test("Dart: texts, comments, old and new forms are read as they are meant", () => {
  const uses = usesOf({ "a.dart": `#!/usr/bin/env dart
library shop.a;
/* outer /* inner target() */ */
int target() => 1;
String raw() => r'\${target()}' "\\\${target()} target()"; // target()
String text(Map<String, int> m) => 'a \${m['b'] ?? '\${target()}'} \$other' '''x \${ {1: 'y}'}.length }''';
final other = 1;
int shift(int a) => a >> 2 >>> 1; bool more(int a) => a >= 2; var nested = <Map<String, List<int>>>[];
int pick(bool a, List<int>? b) => a ? [1].first : b?[0] ?? -1;
int Function(int)? callback; void Function() get act => () {}; late final (int, {String n}) pair;
external int far(); Iterable<int> gen() sync* { yield* [target()]; yield 1; }
void loops() { outer: for (var i = 0, j = 1; i < 3; i++, j--) { if (i case 1 || 2) continue outer; do { break; } while (true); } try { rethrow; } on StateError catch (e, s) { print(e); } finally {} assert(target() > 0, 'x'); }
` });
  has(uses, "a.dart:text > a.dart:target", "a.dart:text > a.dart:other", "a.dart:gen > a.dart:target", "a.dart:loops > a.dart:target"); lacks(uses, "a.dart:raw > a.dart:target");
});

test("Dart: a changed method names who is affected in other files, and the map gets the uses between files", () => {
  const files = { "a.dart": "class Cart {\n  int total() {\n    return 1;\n  }\n}\n", "b.dart": "import 'a.dart';\nint pay(Cart c) => c.total();\n" };
  const { graph, map } = graphOf(files), before = "class Cart {\n  int total() {\n    return 1;\n  }\n}\n", after = before.replace("total()", "total(int by)");
  const [change] = codeChanges("a.dart", before, after, graph); assert.equal(change.in, "Cart.total"); assert.ok(change.users.some(user => user.path === "b.dart" && user.symbol === "pay"), JSON.stringify(change.users));
  const edge = map.relationships.find(({ source, target }) => source === "file:b.dart" && target === "file:a.dart"); assert.ok(edge); assert.equal(edge.certainty, "confirmed");
});

test("Dart: a reading that keeps earlier results says the same as a fresh one", () => {
  const files = [["a.dart", "import 'b.dart';\nOne get() => One();\n"], ["b.dart", "class One { void go() {} }\nclass Two { void go() {} }\nextension A on One { void far() {} }\nextension B on Two { void far() {} }\n"], ["c.dart", "import 'a.dart';\nimport 'b.dart';\nvoid use() { get().go(); get().far(); }\n"]].map(([path, content]) => ({ path, content })), cache = new Map();
  const read = kept => { let graph; analyzeSources("S", files, PUB, { cache: kept, uses: value => { graph = value; } }); return [...graph.uses].flatMap(([from, targets]) => [...targets].map(target => `${from.replace("\0", ":")} > ${target.replace("\0", ":")}`)).filter(use => use.startsWith("c.dart")).sort(); };
  has(read(cache), "c.dart:use > b.dart:One.go", "c.dart:use > b.dart:A.far"); files[0] = { path: "a.dart", content: files[0].content.replaceAll("One", "Two") };
  const kept = read(cache); assert.deepEqual(kept, read(new Map())); has(kept, "c.dart:use > b.dart:Two.go", "c.dart:use > b.dart:B.far"); lacks(kept, "c.dart:use > b.dart:One.go");
});

test("Dart: broken, circular and hostile code is refused or read quickly", () => {
  const n = 50_000, began = performance.now(), slow = [];
  const time = (name, content) => { const at = performance.now(); analyzeSources("S", [{ path: "x.dart", content }]); const ms = performance.now() - at; if (ms > 3000) slow.push(`${name}: ${Math.round(ms)} ms`); };
  for (const body of ["(".repeat(n), "x" + ".a()".repeat(n), "a" + "+a".repeat(n), "{".repeat(n) + "}".repeat(n), "f(".repeat(n) + ")".repeat(n), "f<".repeat(n), "a<b ".repeat(n), "x" + "?.let((i) => i)".repeat(5000), "a ? b : ".repeat(n) + "c", "'${".repeat(n), "'''", "'", "/*".repeat(n), "x.", "a[", "!".repeat(n) + "x", "switch (x) { _ => ".repeat(n), "a ?? ".repeat(n) + "b", "a as ".repeat(n) + "B", "x" + "!".repeat(n), "a b ".repeat(n), "x" + "..a()".repeat(n), "a is ".repeat(n) + "B", "a && ".repeat(n) + "b", "a = ".repeat(n) + "b", "a?[".repeat(n)]) time(body.slice(0, 16), `f() => ${body};\n`);
  time("values", `f() {\n${Array.from({ length: 20_000 }, (_, at) => `var x${at + 1} = x${at}.a(x${at});`).join("\n")}\n}\n`); time("types", `${"List<".repeat(n)}int${">".repeat(n)} a = 1;\n`); time("marks", `${"@a ".repeat(n)}class A {}\n`);
  time("calls", `T g<T>(T Function(T) f) => throw 1;\nf() => ${"g((a) => ".repeat(14)}1${")".repeat(14)};\n`);
  assert.deepEqual(slow, []); assert.ok(performance.now() - began < 30_000, `${performance.now() - began} ms`);
  for (const content of ["", "class", "class A {", "class A extends", "import", "import 'a.dart' show", "enum A { b,", "f() =>", "@", "typedef", "extension on", "f() { if (x", "\u0000", "}"]) analyzeSources("S", [{ path: "x.dart", content }]);
  assert.equal(readDartFile("class Nope {"), undefined);
  assert.doesNotThrow(() => usesOf({ "a.dart": "import 'a.dart';\nexport 'a.dart';\nclass A extends B {}\nclass B extends A { var c = c; }\ntypedef T = U;\ntypedef U = T;\nvar a = b; var b = a;\nf(A a, T t) { a.x; t.y; a.c; }\nclass G<T extends G<T>> { T get me => throw 1; }\ng(G g) => g.me.me.me.me;\nmixin M on M {}\nextension E on E {}\nh<T extends T>(T t) => t.x;\n" }));
});

test("Dart: taking a value apart by name uses its fields, and an extension type is made by its own name", () => {
  const uses = usesOf({ "a.dart": `class Pair { final int left; final int right; Pair(this.left, this.right); }
extension type Id(String text) { Id.empty() : this(''); int get size => text.length; }
int sum(Pair p) { final Pair(:left, right: other) = p; return left + other; }
int all(List<Pair> list) { var n = 0; for (final Pair(:left) in list) { n += left; } return n; }
Id make() => Id('x');
Id none() => Id.empty();
int size() => make().size;
` });
  has(uses, "a.dart:sum > a.dart:Pair.left", "a.dart:sum > a.dart:Pair.right", "a.dart:all > a.dart:Pair.left", "a.dart:make > a.dart:Id", "a.dart:none > a.dart:Id.empty", "a.dart:size > a.dart:Id.size", "a.dart:Id.size > a.dart:Id.text");
  lacks(uses, "a.dart:make > a.dart:Id.constructor", "a.dart:Id.constructor > a.dart:Id.text");
});

test("Dart: constructors in the short form of Dart 3.13 are read", () => {
  const uses = usesOf({ "a.dart": `class Unit {}
Unit unit() => Unit();
class Name {
  final String text; final Unit? unit;
  const new(this.text, {this.unit});
  const new parts(String a, String b) : this('$a:$b');
  factory empty() => Name.parts('', '');
}
class Point(final int x, var int y, {final Unit? unit}) { int sum() => x + y; }
class const Fixed._(final int size) { static const one = Fixed._(1); }
class Child(super.x, super.y) extends Point { this : assert(x > 0) { unit(); } }
class Plain;
class Failure(String text) implements Exception;
mixin Mixed;
Name name() => Name('x');
Name parts() => Name.parts('a', 'b');
Name empty() => Name.empty();
int sum(Point p) => p.sum() + p.y;
Point point() => Point(1, 2);
Child child() => Child(1, 2);
Failure failure() => Failure('x');
` });
  has(uses, "a.dart:name > a.dart:Name.constructor", "a.dart:parts > a.dart:Name.parts", "a.dart:empty > a.dart:Name.empty", "a.dart:Name.empty > a.dart:Name.parts", "a.dart:Name.parts > a.dart:Name.constructor", "a.dart:sum > a.dart:Point.sum", "a.dart:sum > a.dart:Point.y",
    "a.dart:Point.sum > a.dart:Point.x", "a.dart:Point.sum > a.dart:Point.y", "a.dart:point > a.dart:Point", "a.dart:child > a.dart:Child", "a.dart:failure > a.dart:Failure", "a.dart:Point > a.dart:Unit", "a.dart:Fixed.one > a.dart:Fixed", "a.dart:Child > a.dart:Point");
});
