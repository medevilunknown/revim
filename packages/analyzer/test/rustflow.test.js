// Which part of a Rust project uses which other one. Names and types are followed; nothing is run.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, codeChanges } from "../out/index.js";
import { readRustFlow } from "../out/rustflow.js";

const CARGO = [{ path: "Cargo.toml", content: "[package]\nname = \"shop\"\n" }];
function graphOf(files, options = {}, settings = CARGO) { let graph; const map = analyzeSources("S", Object.entries(files).map(([path, content]) => ({ path, content })), settings, { ...options, uses: value => { graph = value; } }); return { graph, map }; }
const listOf = graph => [...graph.uses].flatMap(([from, targets]) => [...targets].map(target => `${from.replace("\0", ":")} > ${target.replace("\0", ":")}`)).sort();
/** Uses as "file:Part > file:Part". Every file has to be read. */
const usesOf = (files, settings) => { const { graph } = graphOf(files, {}, settings); for (const file of Object.keys(files)) assert.ok(graph.follows(file), `${file} cannot be read`); return listOf(graph); };
/** For one file: "Part > Part". */
const inOne = content => usesOf({ "src/lib.rs": content }).map(use => use.replaceAll("src/lib.rs:", ""));
const has = (list, ...wanted) => { for (const item of wanted) assert.ok(list.includes(item), `${item} is missing in\n${list.join("\n")}`); };
const lacks = (list, ...not) => { for (const item of not) assert.ok(!list.includes(item), `${item} should not be in\n${list.join("\n")}`); };

test("Rust: members are found by the type of a value, written or not", () => {
  const uses = usesOf({
    "src/lib.rs": "mod item; use crate::item::Item as Thing;\npub fn run(x: &Thing) -> i32 { let y = Thing::new(); x.total() + y.price }\npub fn many(all: Vec<Thing>) -> i32 { let mut sum = 0; for x in &all { sum += x.total(); } sum }\npub fn mapped(all: &[Thing]) -> Vec<i32> { all.iter().filter(|x| x.price > 1).map(|x| x.total()).collect() }\npub fn maybe(x: Option<Thing>) -> i32 { match x { Some(i) => i.total(), None => 0 } }\npub fn tried() -> Result<i32, ()> { let i = item::load()?; Ok(i.total()) }\n",
    "src/item.rs": "pub struct Item { pub price: i32 }\nimpl Item { pub fn new() -> Self { Self { price: 1 } } pub fn total(&self) -> i32 { self.price } }\npub struct Other {}\nimpl Other { pub fn total(&self) -> i32 { 0 } }\npub fn load() -> Result<Item, ()> { Ok(Item::new()) }\n"
  });
  has(uses, ...["run", "many", "mapped", "maybe", "tried"].map(from => `src/lib.rs:${from} > src/item.rs:Item.total`), "src/lib.rs:run > src/item.rs:Item", "src/lib.rs:run > src/item.rs:Item.new", "src/lib.rs:run > src/item.rs:Item.price", "src/lib.rs:mapped > src/item.rs:Item.price", "src/lib.rs:tried > src/item.rs:load", "src/item.rs:Item.total > src/item.rs:Item.price", "src/item.rs:Item.new > src/item.rs:Item.price", "src/item.rs:load > src/item.rs:Item.new");
  lacks(uses, "src/lib.rs:run > src/item.rs:Other.total", "src/lib.rs:tried > src/item.rs:Item");
});

test("Rust: modules, `use` with names and globs, passed on names and other crates decide what is meant", () => {
  const uses = usesOf({
    "src/lib.rs": "pub mod deep; mod facade { pub use crate::deep::{Item as Public, work}; pub mod inner { use super::super::deep::*; pub fn go() -> i32 { work(Item {}) } } }\nuse facade::{Public, work};\npub use deep::er::far;\npub fn run(x: Public) -> i32 { work(x) + self::deep::er::far() }\npub mod sub { pub fn a() { super::top(); self::b(); } fn b() {} }\npub fn top() {}\n",
    "src/deep/mod.rs": "pub mod er;\npub struct Item {}\npub fn work(x: Item) -> i32 { er::far() }\n", "src/deep/er.rs": "pub fn far() -> i32 { 1 }\n",
    "tests/all.rs": "use shop::{far, deep};\nfn check() { far(); deep::work(shop::deep::Item {}); }\n"
  });
  has(uses, "src/lib.rs:run > src/deep/mod.rs:Item", "src/lib.rs:run > src/deep/mod.rs:work", "src/lib.rs:run > src/deep/er.rs:far", "src/lib.rs:go > src/deep/mod.rs:work", "src/lib.rs:go > src/deep/mod.rs:Item", "src/lib.rs:a > src/lib.rs:top", "src/lib.rs:a > src/lib.rs:b", "src/deep/mod.rs:work > src/deep/er.rs:far", "tests/all.rs:check > src/deep/er.rs:far", "tests/all.rs:check > src/deep/mod.rs:work", "tests/all.rs:check > src/deep/mod.rs:Item");
});

test("Rust: a trait leads to the part that the type wrote, or to the trait when the type is open", () => {
  const uses = inOne(`pub struct Item { pub price: i32 }
pub trait Read { const N: i32; type Out; fn read(&self) -> i32; fn twice(&self) -> i32 { self.read() * 2 } }
impl Read for Item { const N: i32 = 1; type Out = Item; fn read(&self) -> i32 { self.price } }
pub fn known(a: Item) -> i32 { a.read() + a.twice() }
pub fn open<T: Read>(a: T) -> i32 { a.read() + T::N }
pub fn full(a: Item) -> i32 { Read::read(&a) }
pub fn dynamic(r: &dyn Read<Out = Item>) -> i32 { r.read() }
pub fn boxed(r: Box<dyn Read<Out = Item>>) -> i32 { r.read() }
pub fn hidden(r: impl Read) -> i32 { r.read() }
pub fn whered<T>(a: &T) -> i32 where T: Read { a.twice() }
pub fn assoc(a: <Item as Read>::Out) -> i32 { a.price + <Item as Read>::N }
`);
  has(uses, "Item > Read", "known > Item.read", "known > Read.twice", "Read.twice > Read.read", "open > Read", "open > Read.read", "open > Read.N", "full > Item.read", "full > Read", "dynamic > Read.read", "dynamic > Read.Out", "boxed > Read.read", "hidden > Read.read", "whered > Read.twice", "assoc > Read.Out", "assoc > Item.price");
  lacks(uses, "known > Read.read", "open > Item.read", "dynamic > Item.read");
});

test("Rust: signs and conversions lead to the part that is called for them", () => {
  const uses = inOne(`use std::ops::Add; use std::fmt; use std::str::FromStr;
pub struct Item { pub price: i32 }
pub struct Wrap(pub Item, i32);
impl Add for Item { type Output = Item; fn add(self, o: Item) -> Item { Item { price: self.price + o.price } } }
impl From<i32> for Item { fn from(price: i32) -> Self { Self { price } } }
impl From<Wrap> for Item { fn from(w: Wrap) -> Self { w.0 } }
impl FromStr for Item { type Err = (); fn from_str(_: &str) -> Result<Self, ()> { Ok(Self { price: 1 }) } }
impl fmt::Display for Item { fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { write!(f, "{}", self.price) } }
impl std::ops::Deref for Wrap { type Target = Item; fn deref(&self) -> &Item { &self.0 } }
impl std::ops::Index<usize> for Wrap { type Output = Item; fn index(&self, _: usize) -> &Item { &self.0 } }
impl PartialEq for Item { fn eq(&self, o: &Item) -> bool { self.price == o.price } }
impl Iterator for Wrap { type Item = Item; fn next(&mut self) -> Option<Item> { None } }
pub fn plus(a: Item, b: Item) -> i32 { (a + b).price }
pub fn into(a: i32) -> Item { a.into() }
pub fn parse(a: &str) -> i32 { a.parse::<Item>().unwrap().price }
pub fn text(a: Item) -> String { a.to_string() }
pub fn deref(a: Wrap) -> i32 { a.price }
pub fn index(a: Wrap) -> i32 { a[0].price }
pub fn eq(a: Item, b: Item) -> bool { a == b }
pub fn each(w: Wrap) -> i32 { let mut n = 0; for x in w { n += x.price; } n }
pub fn mapped(w: &mut Wrap) -> Vec<i32> { w.map(|x| x.price).collect() }
`);
  has(uses, "plus > Item.add", "plus > Item.price", "into > Item.from", "parse > Item.from_str", "parse > Item.price", "text > Item.fmt", "deref > Item.price", "index > Item.price", "eq > Item.eq", "each > Item.price", "mapped > Item.price", "Item.fmt > Item.price", "Item.eq > Item.price");
});

test("Rust: taking apart, making and enums use the parts by name", () => {
  const uses = inOne(`pub struct Item { pub price: i32, name: String }
pub struct Wrap(pub Item, i32);
pub enum Shape { Dot, Round(Item), Box { side: Item } }
impl Shape { pub const ZERO: Shape = Shape::Dot; fn size(&self) -> i32 { match self { Self::Dot => 0, Shape::Round(i) => i.price, Shape::Box { side } => side.price } } }
pub fn pat(w: Wrap, i: Item) -> i32 { let Item { price, .. } = i; match w { Wrap(Item { price: p, .. }, _) => p + price } }
pub fn tuple(w: &Wrap) -> i32 { w.1 }
pub fn ctor(i: Item) -> Wrap { Wrap(i, 2) }
pub fn mapped(all: Vec<Item>) -> Vec<Shape> { all.into_iter().map(Shape::Round).collect() }
pub fn cond(s: Option<Shape>) -> i32 { if let Some(Shape::Round(x)) = s && x.price > 1 { x.price } else { Shape::ZERO.size() } }
pub fn other(s: Shape) -> bool { matches!(s, Shape::Box { .. }) }
`);
  has(uses, "Shape.size > Shape.Dot", "Shape.size > Shape.Round", "Shape.size > Shape.Box", "Shape.size > Item.price", "Shape.ZERO > Shape.Dot", "Shape.Round > Item", "Wrap > Item", "pat > Wrap", "pat > Item.price", "tuple > Wrap", "ctor > Wrap", "mapped > Shape.Round", "cond > Shape.Round", "cond > Item.price", "cond > Shape.ZERO", "cond > Shape.size", "other > Shape.Box");
});

test("Rust: generics, closures and constructors carry types along", () => {
  const uses = inOne(`use std::collections::HashMap; use std::sync::{Arc, Mutex}; use std::rc::Rc; use std::cell::RefCell;
pub struct Item { price: i32 } impl Item { fn total(&self) -> i32 { self.price } fn change(&mut self) {} }
pub struct Holder<T> { inner: T } impl<T> Holder<T> { fn new(inner: T) -> Self { Holder { inner } } fn get(&self) -> &T { &self.inner } fn with<R>(&self, f: impl Fn(&T) -> R) -> R { f(&self.inner) } }
type Shared = Arc<Mutex<Item>>;
fn holder() -> i32 { let h = Holder::new(Item { price: 1 }); h.get().total() }
fn with(h: &Holder<Item>) -> i32 { h.with(|i| i.total()) }
fn map(m: HashMap<String, Item>) -> i32 { m.get("a").map(|i| i.total()).unwrap_or(0) }
fn values(m: &HashMap<String, Vec<Item>>) -> i32 { m.values().flatten().map(|i| i.total()).sum() }
fn shared(s: Shared) -> i32 { s.lock().unwrap().total() }
fn cell(s: Rc<RefCell<Item>>) { s.borrow_mut().change(); }
fn later() -> i32 { let mut all = Vec::new(); all.push(Item { price: 1 }); all[0].total() }
fn local() -> i32 { let f = |i: &Item| i.total(); f(&Item { price: 1 }) }
fn pairs(all: Vec<(String, Item)>) -> i32 { all.iter().enumerate().map(|(_, (_, i))| i.total()).max().unwrap() }
async fn load() -> Item { Item { price: 1 } } async fn wait() -> i32 { load().await.total() }
fn fold(all: &[Item]) -> i32 { all.iter().fold(0, |sum, i| sum + i.total()) }
fn collected(all: Vec<Item>) -> i32 { let kept: Vec<_> = all.into_iter().filter(|i| i.price > 1).collect(); kept.first().unwrap().total() }
`);
  has(uses, ...["holder", "with", "map", "values", "shared", "later", "local", "pairs", "wait", "fold", "collected"].map(name => `${name} > Item.total`), "cell > Item.change", "holder > Holder.new", "holder > Holder.get", "with > Holder.with", "shared > Shared", "Holder.get > Holder.inner", "wait > load");
});

test("Rust: local names hide others, and what stands inside a function belongs to it", () => {
  const uses = inOne(`pub fn work() -> i32 { 1 } pub fn deep() -> i32 { 1 }
pub fn run(work: fn() -> i32) -> i32 { work() }
macro_rules! call { ($x:expr) => { work($x) }; }
pub fn mac() -> i32 { call!(deep()) }
pub fn local() -> i32 { fn inner() -> i32 { deep() } struct L { a: i32 } impl L { fn go(&self) -> i32 { self.a + deep() } } inner() + L { a: 1 }.go() }
pub fn strange() { unknown!(a => deep, "work"); }
`);
  has(uses, "mac > call", "mac > deep", "local > deep"); lacks(uses, "run > work", "mac > work", "strange > work");
});

test("Rust: the same method from several `impl` blocks is chosen by what is given", () => {
  const uses = usesOf({ "src/lib.rs": "mod a; mod b;\npub struct Item { n: i32 }\npub trait Make<T> { fn make(&self, t: T) -> T; }\npub fn one(i: Item, a: a::A) { i.make(a).first(); }\npub fn two(i: Item, b: b::B) { i.make(b).second(); }\n", "src/a.rs": "pub struct A; impl A { pub fn first(&self) {} }\nimpl crate::Make<A> for crate::Item { fn make(&self, t: A) -> A { t } }\n", "src/b.rs": "pub struct B; impl B { pub fn second(&self) {} }\nimpl crate::Make<B> for crate::Item { fn make(&self, t: B) -> B { t } }\n" });
  has(uses, "src/lib.rs:one > src/a.rs:Item.make", "src/lib.rs:one > src/a.rs:A.first", "src/lib.rs:two > src/b.rs:Item.make", "src/lib.rs:two > src/b.rs:B.second"); lacks(uses, "src/lib.rs:one > src/b.rs:Item.make", "src/lib.rs:two > src/a.rs:Item.make");
});

test("Rust: globs next to each other, in circles and of an enum all count", () => {
  const uses = usesOf({
    "src/lib.rs": "mod a; mod b; mod kind;\npub use a::*; pub use b::*;\npub fn run() -> i32 { one() + two() }\n",
    "src/a.rs": "pub use crate::*;\npub fn one() -> i32 { two() }\n", "src/b.rs": "pub use crate::*;\npub fn two() -> i32 { 2 }\npub fn back() -> i32 { one() }\n",
    "src/kind.rs": "pub enum Head { Long, Short }\npub mod read { use super::Head::*; use super::*; pub fn of(h: &Head) -> i32 { match h { Long => 1, Short => 2 } } }\n"
  });
  has(uses, "src/lib.rs:run > src/a.rs:one", "src/lib.rs:run > src/b.rs:two", "src/a.rs:one > src/b.rs:two", "src/b.rs:back > src/a.rs:one", "src/kind.rs:of > src/kind.rs:Head");
});

test("Rust: what a method is called on, by value, by reference or pinned, decides which one is meant", () => {
  const uses = inOne(`use std::pin::Pin;
pub struct Item {}
pub struct Rows {}
pub trait Fill { fn fill(self) -> i32; }
impl Fill for &mut Rows { fn fill(self) -> i32 { 1 } }
pub trait Extra { fn extra(&self) -> Item; }
impl Extra for str { fn extra(&self) -> Item { Item {} } }
impl Extra for Vec<u8> { fn extra(&self) -> Item { Item {} } }
impl Item { pub fn go(self: Pin<&mut Self>) -> i32 { 1 } pub fn last(&self) -> i32 { 2 } }
pub fn changed(r: &mut Rows) -> i32 { r.fill() }
pub fn foreign(s: &str) -> i32 { s.extra().last() }
pub fn pinned(i: Pin<&mut Item>) -> i32 { i.go() }
`);
  has(uses, "changed > Rows.fill", "foreign > Item.last", "pinned > Item.go");
  lacks(uses, "changed > Fill.fill");
});

test("Rust: a macro counts from where it is written, and `Self::X` is the trait's", () => {
  const uses = usesOf({
    "src/lib.rs": "#[macro_use] mod tools; mod work;\n", "src/tools.rs": "macro_rules! twice { ($x:expr) => { $x + $x }; }\n",
    "src/work.rs": "pub trait Next { type Out; fn next(&self) -> Self::Out; }\npub struct Row { pub n: i32 }\nimpl Next for Row { type Out = i32; fn next(&self) -> Self::Out { twice!(self.n) } }\n"
  });
  has(uses, "src/work.rs:Row.next > src/tools.rs:twice", "src/work.rs:Row.next > src/work.rs:Row.n", "src/work.rs:Row.next > src/work.rs:Next.Out");
});

test("Rust: marks on the first item of a file count, also behind marks of the file", () => {
  const uses = usesOf({ "src/lib.rs": "#![no_std]\n#[path = \"other.rs\"] mod tools;\npub fn run() { tools::go() }\n", "src/other.rs": "pub fn go() {}\n" });
  has(uses, "src/lib.rs:run > src/other.rs:go");
});

test("Rust: a method of a trait only counts where the trait is in scope, and only what says so can be called", () => {
  const uses = usesOf({
    "src/lib.rs": "mod make; mod wrap; mod near;\n",
    "src/make.rs": "use other::Service;\npub trait Connect { fn ready(&self) -> i32; }\nimpl<C> Connect for C where C: Service { fn ready(&self) -> i32 { 1 } }\npub trait Handle { fn call(&self) -> i32; }\nimpl<F> Handle for F where F: Fn() -> i32 { fn call(&self) -> i32 { 2 } }\n",
    "src/wrap.rs": "use other::Service;\npub struct Wrap<S> { s: S }\nimpl<S> Wrap<S> where S: Service { pub fn ready(&self) -> i32 { self.s.ready() } }\n",
    "src/near.rs": "use other::Service; use crate::make::{Connect, Handle};\npub fn seen<S: Service>(s: S) -> i32 { s.ready() }\npub fn served<S: Service>(s: S) -> i32 { s.call() }\npub fn called<S: Fn() -> i32>(s: S) -> i32 { s.call() }\n"
  });
  has(uses, "src/near.rs:called > src/make.rs:F.call");
  lacks(uses, "src/wrap.rs:Wrap.ready > src/make.rs:C.ready", "src/near.rs:served > src/make.rs:F.call");
});

test("Rust: a trait passed on under another name, or without one, is in scope", () => {
  const uses = usesOf({
    "src/lib.rs": "mod ext; pub mod prelude { pub use crate::ext::{Ext as __Ext, More as _}; }\nmod work { use crate::prelude::*; pub fn run(x: i32) -> i32 { x.double() + x.triple() } }\n",
    "src/ext.rs": "pub trait Ext { fn double(&self) -> i32; }\nimpl Ext for i32 { fn double(&self) -> i32 { *self } }\npub trait More { fn triple(&self) -> i32; }\nimpl More for i32 { fn triple(&self) -> i32 { *self } }\n"
  });
  has(uses, "src/lib.rs:run > src/ext.rs:i32.double", "src/lib.rs:run > src/ext.rs:i32.triple");
});

test("Rust: code for another system stands back behind the code for this one", () => {
  const uses = inOne("#[cfg(windows)] mod os { pub fn go() {} pub fn only() {} }\n#[cfg(not(windows))] mod os { pub fn go() { super::here() } }\npub fn here() {}\npub fn run() { os::go() }\n#[cfg(test)] mod tests { use super::*; #[test] fn runs() { run(); } }\n");
  has(uses, "run > go", "go > here", "runs > run");
});

test("Rust: comments and raw strings are no uses, and broken code is refused", () => {
  const uses = inOne("pub fn target() {}\npub fn text<'a>(x: &'a str) { let s = r###\"target() {\"###; /* outer /* nested */ target() */ let c = '\"'; let l = b'{'; }\n");
  lacks(uses, "text > target");
  for (const bad of ["class Nope {", "/* unclosed", "(".repeat(1000) + ")".repeat(1000), "fn a( {"]) assert.equal(readRustFlow(bad), undefined, bad.slice(0, 20));
});

test("Rust: an edit is followed through files that did not change", () => {
  const files = { "src/lib.rs": "mod a;\npub fn run() { a::make().first(); }\n", "src/a.rs": "pub struct A; impl A { pub fn first(&self) {} }\npub struct B; impl B { pub fn first(&self) {} }\npub fn make() -> A { A }\n" }, cache = new Map();
  has(listOf(graphOf(files, { cache }).graph), "src/lib.rs:run > src/a.rs:A.first"); files["src/a.rs"] = files["src/a.rs"].replace("-> A { A }", "-> B { B }");
  const kept = listOf(graphOf(files, { cache }).graph); assert.deepEqual(kept, listOf(graphOf(files).graph)); has(kept, "src/lib.rs:run > src/a.rs:B.first"); lacks(kept, "src/lib.rs:run > src/a.rs:A.first");
});

test("Rust: broken, circular and hostile code is refused or read quickly", () => {
  const n = 50_000, began = performance.now(), slow = [];
  const time = (name, content) => { const at = performance.now(); analyzeSources("S", [{ path: "x.rs", content }]); const ms = performance.now() - at; if (ms > 3000) slow.push(`${name}: ${Math.round(ms)} ms`); };
  for (const body of ["(".repeat(n), "x" + ".a()".repeat(n), "a" + "+a".repeat(n), "{".repeat(n) + "}".repeat(n), "f(".repeat(n) + ")".repeat(n), "f::<".repeat(n), "a<b ".repeat(n), "a < b > ".repeat(n), "x" + ".map(|i| i)".repeat(5000), "if a { b } else ".repeat(n) + "{ c }", "/*".repeat(n), "r#\"".repeat(n), "'a ".repeat(n), "x.", "a[", "!".repeat(n) + "x", "&".repeat(n) + "x", "&&".repeat(n) + "x", "*".repeat(n) + "x", "match x { _ => ".repeat(n), "|a| ".repeat(n) + "b", "a as ".repeat(n) + "B", "x" + "?".repeat(n), "a b ".repeat(n), "a && ".repeat(n) + "b", "a = ".repeat(n) + "b", "m!(".repeat(n) + ")".repeat(n), "a..".repeat(n)]) time(body.slice(0, 16), `fn f() { ${body} }\n`);
  time("values", `fn f() {\n${Array.from({ length: 20_000 }, (_, at) => `let x${at + 1} = x${at}.a(x${at});`).join("\n")}\n}\n`); time("types", `const A: ${"Vec<".repeat(n)}i32${">".repeat(n)} = 1;\n`); time("marks", `${"#[a] ".repeat(n)}struct A;\n`);
  time("calls", `fn g<T>(f: impl Fn(T) -> T) -> T { todo!() }\nfn f() { ${"g(|a| ".repeat(14)}1${")".repeat(14)}; }\n`); time("pairs", `fn d<T>(t: T) -> (T, T) { todo!() }\nfn f() { ${Array.from({ length: 60 }, (_, at) => `let x${at + 1} = d(x${at});`).join(" ")} }\n`.replace("fn f() {", "fn f() { let x0 = 1;"));
  assert.deepEqual(slow, []); assert.ok(performance.now() - began < 30_000, `${performance.now() - began} ms`);
  for (const content of ["", "struct", "struct A {", "impl", "use", "use a::{", "enum A { b,", "fn f() ->", "#[", "type", "fn f() { if x", "\u0000", "}"]) analyzeSources("S", [{ path: "x.rs", content }]);
  assert.doesNotThrow(() => usesOf({ "src/lib.rs": `pub mod a; mod lib; use a::*; pub use self::*; use self::x as y; use y as x;
type T = U; type U = T; type V<A> = V<V<A>>; struct S<A>(Box<S<S<A>>>); trait P: Q { type I: P<I = Self::I>; fn p(&self) -> Self::I; } trait Q: P {}
impl<X: P> Q for X {} impl<X: Q> P for X { type I = X; fn p(&self) -> X { todo!() } } impl std::ops::Deref for T2 { type Target = T2; fn deref(&self) -> &T2 { self } } struct T2;
impl<X> From<X> for T2 where T2: From<X> { fn from(x: X) -> T2 { x.into() } } const A: i32 = B; const B: i32 = A;
fn f(t: T, v: V<i32>, s: S<i32>, d: T2) { t.x(); v.y(); s.0.0.0.z(); d.nothing(); d.field; let a = |x| x(x); a(a); let mut b = vec![]; b.push(b.clone()); let z = z; T2::from(d).p().p().p(); }
`, "src/a.rs": "pub use super::*; pub use crate::a::*; pub mod b { pub use super::*; }\nfn g() { h(); x(); y(); }\n" }));
});

test("Rust: a change is told with what uses it", () => {
  const before = { "src/lib.rs": "mod a;\npub fn run(i: a::Item) -> i32 { i.total() }\n", "src/a.rs": "pub struct Item { n: i32 }\nimpl Item { pub fn total(&self) -> i32 { 1 } }\n" }, after = { ...before, "src/a.rs": before["src/a.rs"].replace("{ 1 }", "{ 2 }") };
  const old = graphOf(before).graph, next = graphOf(after).graph; assert.ok(old.follows("src/a.rs") && next.follows("src/a.rs"));
  assert.ok(codeChanges); has(listOf(next), "src/lib.rs:run > src/a.rs:Item.total");
});
