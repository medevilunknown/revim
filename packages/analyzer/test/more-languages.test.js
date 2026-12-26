// C#, C and C++, PHP, Ruby and Rust: what they import, define, answer and leave open.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, isGeneratedCode, isConfigFile } from "../out/index.js";

const list = object => Object.entries(object).map(([path, content]) => ({ path, content }));
const scan = (files, configs = {}) => analyzeSources("shop", list(files), list(configs), { unread: [] });
const file = (document, path) => document.nodes.find(node => node.id === `file:${path}`);
const links = (document, path) => document.relationships.filter(edge => edge.source === `file:${path}` && edge.id.startsWith("import:")).map(edge => edge.target.replace("file:", "")).sort();
const symbols = (document, path) => file(document, path).sources.flatMap(source => source.symbol ?? []);
const routes = (document, path) => file(document, path).tags.filter(tag => tag.startsWith("route:")).map(tag => tag.slice(6));
const missing = (document, path) => file(document, path).claims?.map(claim => claim.text).find(text => /not found among/.test(text));

test("C# namespaces lead to the files that define what is used", () => {
  const document = scan({
    "Shop/Controllers/OrdersController.cs": `using System.Text.Json;
using Shop.Models;
using Shop.Unused;
using static Shop.Tools.Text;
using Money = Shop.Models.Price;
// using Shop.Fake;
namespace Shop.Controllers;

/// <summary>Takes orders from the web shop.</summary>
[ApiController]
[Route("api/[controller]")]
public class OrdersController : ControllerBase
{
    private const string S = "class Fake { }";
    [HttpGet]
    public IActionResult All() { using var x = Open(); using (var y = Open()) { } return Ok(new Order()); }
    [HttpGet("{id:int}")]
    public IActionResult One(int id) => Ok();
    [HttpPost("/raw")]
    public void Raw() { }
    private class Inner { }
}
`,
    "Shop/Models/Order.cs": "namespace Shop.Models\n{\n    public record Order\n    {\n        public enum Kind { A }\n    }\n    public interface IStore { }\n}\n",
    "Shop/Models/Refund.cs": "namespace Shop.Models;\npublic class Refund { }\n", "Shop/Models/Price.cs": "namespace Shop.Models;\npublic readonly struct Price { }\n",
    "Shop/Tools/Text.cs": "namespace Shop.Tools;\npublic static class Text { }\n", "Shop/Unused/A.cs": "namespace Shop.Unused;\nclass A { }\n",
    "Shop/Program.cs": 'var app = builder.Build();\napp.MapGet("/health", () => "ok");\n',
    "Shop.Tests/OrderChecks.cs": "using Shop.Models;\nclass OrderChecks { Order order; }\n", "Shop/obj/Debug/x.cs": "class X { }", "web/api.ts": 'export const one = (id: string) => fetch(`/api/orders/${id}`);\n'
  });
  const main = "Shop/Controllers/OrdersController.cs";
  assert.deepEqual(links(document, main), ["Shop/Models/Order.cs", "Shop/Models/Price.cs", "Shop/Tools/Text.cs", "external:dotnet:System.Text"]);
  assert.equal(missing(document, main), undefined, "an unused namespace is not a missing file");
  assert.deepEqual(symbols(document, main), ["OrdersController"]); assert.deepEqual(symbols(document, "Shop/Models/Order.cs"), ["Order", "IStore"]);
  assert.deepEqual(routes(document, main), ["GET /api/orders", "GET /api/orders/{id}", "POST /raw"]); assert.deepEqual(routes(document, "Shop/Program.cs"), ["GET /health"]);
  assert.equal(file(document, main).summary, "Takes orders from the web shop.");
  assert.equal(file(document, "Shop.Tests/OrderChecks.cs").kind, "software:test"); assert.equal(file(document, "Shop/obj/Debug/x.cs"), undefined);
  assert.ok(document.relationships.some(edge => edge.source === "file:web/api.ts" && edge.target === `file:${main}` && edge.kind === "calls"), "a page is linked to the C# code that answers it");
});

test("C and C++ includes are found beside the file or in an include folder", () => {
  const document = scan({
    "src/pay.cpp": `/* Copyright 2026 */
#include "pay.h"
#include <vector>
#include <stdio.h>
#include <shop/money.h>
#include <openssl/ssl.h>
#include "missing.h"
#include "twice.h"
// #include "fake.h"
static int hidden(int a) { return a; }
int Pay::charge(int amount)
{
  if (amount) { return 1; }
  return 0;
}
REGISTER(Pay)
int main(int argc, char** argv) { const char* s = "int fake() {"; return 0; }
`,
    "src/pay.h": "#pragma once\n// Charges a customer once.\nclass SHOP_API Pay : public Base {\n public:\n  int charge(int amount);\n};\nstruct Later;\nint refund(int id,\n           int amount);\n",
    "include/shop/money.h": "typedef struct money { int cents; } money;\n", "a/twice.h": "", "b/twice.h": "", "lib/x.pb.h": "int x();"
  });
  assert.deepEqual(links(document, "src/pay.cpp"), ["external:c:openssl", "external:c:std", "include/shop/money.h", "src/pay.h"]);
  const copies = scan({ "all/list.h": "#include <util/move.h>", "util/move.h": "", "old/util/move.h": "" });
  assert.deepEqual(links(copies, "all/list.h"), ["util/move.h"], "a folder above the file wins over a copy elsewhere");
  assert.match(missing(document, "src/pay.cpp"), /missing\.h \(line 7\), twice\.h \(line 8\)/, "two files that fit equally well are not guessed between");
  assert.deepEqual(symbols(document, "src/pay.cpp"), ["Pay::charge", "main"]);
  assert.deepEqual(symbols(document, "src/pay.h"), ["Pay", "refund"]); assert.deepEqual(symbols(document, "include/shop/money.h"), ["money"]);
  assert.equal(file(document, "src/pay.h").summary, "Charges a customer once."); assert.equal(file(document, "lib/x.pb.h"), undefined);
});

test("PHP names resolve through declared namespaces, and routes are read", () => {
  const document = scan({
    "app/Http/OrderController.php": `<?php

namespace App\\Http;

use App\\Models\\{Order, Refund as Back};
use App\\Models\\Missing;
use Illuminate\\Http\\Request;
use Exception;
require_once __DIR__ . '/../helpers.php';
require 'vendor/autoload.php';
# use App\\Models\\Fake;

/**
 * Shows orders to staff.
 */
#[Route('/orders')]
final class OrderController
{
    use SomeTrait;
    #[Route('/{id}', methods: ['GET', 'HEAD'])]
    public function show() { $x = 'require "no.php"'; }
}
`,
    "app/Models/Order.php": "<?php\nnamespace App\\Models;\nclass Order {}\n", "app/Models/Refund.php": "<?php\nnamespace App\\Models;\nclass Refund {}\n",
    "app/helpers.php": "<?php\nfunction money($x) { return $x; }\n",
    "routes/web.php": "<?php\nuse App\\Http\\OrderController;\nRoute::get('orders', [OrderController::class, 'show']);\n// Route::get('/fake', x);\n"
  });
  const main = "app/Http/OrderController.php";
  assert.deepEqual(links(document, main), ["app/Models/Order.php", "app/Models/Refund.php", "app/helpers.php", "external:php:Illuminate", "external:php:standard"]);
  assert.match(missing(document, main), /App\\Models\\Missing \(line 6\)/);
  assert.deepEqual(symbols(document, main), ["OrderController"]); assert.deepEqual(symbols(document, "app/helpers.php"), ["money"]);
  assert.deepEqual(routes(document, main), ["GET/HEAD /orders/{id}"]); assert.deepEqual(routes(document, "routes/web.php"), ["GET /orders"]);
  assert.equal(file(document, main).summary, "Shows orders to staff."); assert.deepEqual(links(document, "routes/web.php"), [main]);
});

test("Ruby files are linked through require, and Rails and Sinatra routes are read", () => {
  const document = scan({
    "lib/shop.rb": "# Runs the shop for one store.\nrequire 'json'\nrequire \"shop/order\"\nrequire_relative 'shop/tools'\nrequire_relative 'gone'\nrequire 'rails/all'\n=begin\nrequire 'fake'\n=end\nmodule Shop\n  class Store < Base\n    class << self; end\n    def open?; end\n  end\nend\n",
    "lib/shop/order.rb": "module Shop\n  class Order; end\nend\n", "lib/shop/tools.rb": "def tidy!(x) = x\n",
    "config/routes.rb": "Rails.application.routes.draw do\n  get 'orders/:id', to: 'orders#show'\n  # get '/fake', to: 'x'\nend\n", "app.rb": "post '/pay' do\n  'ok'\nend\n",
    "spec/orders_spec.rb": "get '/orders/1'\n", "app/models/user.rb": "class User < ApplicationRecord\nend\n",
    "tool/cmd/run.rb": "require 'utils/text'\nrequire_relative '../start'\n", "tool/utils/text.rb": "", "tool/start.rb": ""
  });
  assert.deepEqual(links(document, "lib/shop.rb"), ["external:gem:json", "external:gem:rails", "lib/shop/order.rb", "lib/shop/tools.rb"]);
  assert.deepEqual(links(document, "tool/cmd/run.rb"), ["tool/start.rb", "tool/utils/text.rb"], "a folder above the file can be on the load path");
  assert.match(missing(document, "lib/shop.rb"), /\.\/gone \(line 5\)/);
  assert.deepEqual(symbols(document, "lib/shop.rb"), ["Shop", "Store"]); assert.deepEqual(symbols(document, "lib/shop/tools.rb"), ["tidy!"]);
  assert.deepEqual(routes(document, "config/routes.rb"), ["GET /orders/:id"]); assert.deepEqual(routes(document, "app.rb"), ["POST /pay"]); assert.deepEqual(routes(document, "spec/orders_spec.rb"), []);
  assert.equal(file(document, "lib/shop.rb").summary, "Runs the shop for one store."); assert.equal(file(document, "spec/orders_spec.rb").kind, "software:test");
  assert.match(file(document, "app/models/user.rb").claims.at(-1).text, /by name/);
});

test("Rust modules, crates and nested use statements resolve", () => {
  const document = scan({
    "core/src/lib.rs": "//! Prices and orders of the shop.\npub mod order;\nmod util;\nmod gone;\npub use order::Order;\npub struct Shop<'a> { name: &'a str }\n",
    "core/src/order/mod.rs": "mod line;\nuse self::line::Line;\nuse super::util;\nuse crate::{Shop, util::{round, text as t}};\nuse std::collections::{HashMap, HashSet};\npub struct Order;\npub(crate) async fn pay<'a>(x: &'a str) {}\nfn private() {}\n#[cfg(test)]\nmod tests {\n    use super::*;\n}\n",
    "core/src/order/line.rs": "use self::Line::*;\npub enum Line { A }\npub const MAX: u8 = 1;\n", "core/src/util.rs": "pub fn round() {}\npub static NAME: &str = \"pub fn fake() {}\";\n",
    "web/src/main.rs": "use shop_core::order::Order;\nuse serde::{self, Deserialize};\n// use shop_core::fake;\n#[get(\"/orders/{id}\")]\nasync fn one() {}\nfn main() { app.route(\"/pay\", post(pay)); }\n"
  }, { "core/Cargo.toml": '[package]\nversion = "1.0.0"\nname = "shop-core"\n', "web/Cargo.toml": '[package]\nname = "web"\n[dependencies]\nserde = "1"\n' });
  assert.deepEqual(links(document, "core/src/lib.rs"), ["core/src/order/mod.rs", "core/src/util.rs"]);
  assert.match(missing(document, "core/src/lib.rs"), /self::gone \(line 4\)/);
  assert.deepEqual(links(document, "core/src/order/mod.rs"), ["core/src/lib.rs", "core/src/order/line.rs", "core/src/util.rs", "external:crate:std"]);
  assert.equal(missing(document, "core/src/order/line.rs"), undefined, "a name of the same file is not missing");
  assert.deepEqual(links(document, "web/src/main.rs"), ["core/src/order/mod.rs", "external:crate:serde"]);
  assert.deepEqual(symbols(document, "core/src/order/mod.rs"), ["Order", "pay"]); assert.deepEqual(symbols(document, "core/src/util.rs"), ["round", "NAME"]);
  assert.deepEqual(routes(document, "web/src/main.rs"), ["GET /orders/{id}", "POST /pay"]);
  assert.equal(file(document, "core/src/lib.rs").summary, "Prices and orders of the shop.");
  assert.ok(isConfigFile("Cargo.toml"));
});

test("a change inside a body is seen when its brace stands on the next line", () => {
  const print = body => file(scan({ "a.c": `int pay(int x)\n{\n  return ${body};\n}\nint other(void)\n{\n  return 1;\n}\n` }), "a.c").sources.slice(1).map(source => source.fingerprint);
  const [before, after] = [print("x"), print("x + 1")];
  assert.notEqual(before[0], after[0]); assert.equal(before[1], after[1]);
  for (const name of ["Form1.Designer.cs", "x/moc_window.cpp", "api/a.pb.cc"]) assert.ok(isGeneratedCode(name, ""), name);
  assert.equal(isGeneratedCode("src/Designer.cs", ""), false);
});

test("odd and unfinished code is read without an error, and quickly", () => {
  const samples = ["", "\"", "'", "/*", "#include", "use a::{", "use {{{", "namespace", "class", "<?php use ;", "=begin", "[HttpGet(", "{".repeat(20000), "a ".repeat(30000), "((((".repeat(8000), "int f(".repeat(8000), "/// x\n".repeat(8000), "use a::{".repeat(3000)];
  const started = Date.now();
  for (const extension of ["cs", "c", "hpp", "php", "rb", "rs"]) for (const text of samples) scan({ [`x.${extension}`]: text });
  assert.ok(Date.now() - started < 10_000, `took ${Date.now() - started} ms`);
});
