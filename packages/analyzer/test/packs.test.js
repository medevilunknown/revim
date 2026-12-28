// Every language Revim says it reads, proved with a small project. A level without a sample here fails the last test.
import test from "node:test";
import assert from "node:assert/strict";
import { LANGUAGES, analyzeSources, compileTemplate, languageOf, languageSet, mergeGeneratedDocument, readPack, supportOf } from "../out/index.js";
import { NATIVE } from "../out/library/index.js";

const scan = (files, options = {}, configs = {}) => analyzeSources("p", Object.entries(files).map(([path, content]) => ({ path, content })), Object.entries(configs).map(([path, content]) => ({ path, content })), options);
const at = (document, path) => document.nodes.find(node => node.id === `file:${path}`);
const targets = (document, path) => document.relationships.filter(edge => edge.source === `file:${path}` && edge.id.startsWith("import:")).map(edge => edge.target.replace(/^file:/, "")).sort();
const symbols = (document, path) => at(document, path).sources.flatMap(source => source.symbol ?? []);

/** language id: files, the file looked at, what it defines, what it links to, and optionally concepts, routes and project files. */
const SAMPLES = {
  c: [{ "src/main.c": '#include <stdio.h>\n#include "util.h"\n// int ghost(void) {}\nstruct point { int x; };\nstatic int *make(int a,\n  int b) {\n  return malloc(4);\n}\nint main(void)\n{\n  if (x) { return 0; }\n}\n', "include/util.h": "int util(void);\n" }, "src/main.c", ["point", "main"], ["external:c:std", "include/util.h"], ["manual memory"]],
  cpp: [{ "a.cpp": '#include <vector>\n#include <boost/asio.hpp>\n#include "b.hpp"\nnamespace x {\ntemplate <typename T>\nclass Box { T value; };\nstd::map<int, int> Shop::total(int a) const {\n}\n}\n', "b.hpp": "class B {};\n" }, "a.cpp", ["Box", "Shop::total"], ["b.hpp", "external:c:boost", "external:c:std"], ["templates"]],
  cuda: [{ "k.cu": '#include "k.cuh"\n__global__ void add(float *a) {\n}\n', "k.cuh": "#pragma once\n" }, "k.cu", ["add"], ["k.cuh"], ["GPU kernels"]],
  "objective-c": [{ "App.m": '#import <UIKit/UIKit.h>\n#import "View.h"\n@implementation App\n@end\n', "View.h": "#import <Foundation/Foundation.h>\n@interface View : NSObject\n@end\n" }, "App.m", ["App"], ["View.h", "external:objective-c:UIKit"]],
  rust: [{ "app/src/main.rs": "mod shop;\nuse std::io;\nuse crate::shop::{cart::Cart, price as p};\nuse tokio::spawn;\nuse core_lib::Money;\n// mod ghost;\nfn main() { let s: &'static str = \"x\"; }\npub(crate) async fn run<'a>(x: &'a str) {}\n", "app/src/shop/mod.rs": "pub mod cart;\npub mod price;\n", "app/src/shop/cart.rs": "use super::price::Price;\npub struct Cart;\n", "app/src/shop/price.rs": "pub struct Price;", "core/src/lib.rs": "pub struct Money;" }, "app/src/main.rs", ["main", "run"], ["app/src/shop/cart.rs", "app/src/shop/mod.rs", "app/src/shop/price.rs", "core/src/lib.rs", "external:crate:std", "external:crate:tokio"], ["lifetimes"], { "app/Cargo.toml": '[package]\nname = "app"\n', "core/Cargo.toml": '[package]\nversion = "1"\nname = "core-lib"\n' }],
  mend: [{ "a.mend": '// Works out a price.\nstruct Item { price: i64 }\n\n@deny(io)\nfn total(item: Item) -> i64 {\n    return item.price\n}\n@deny(copy) fn main() { print("fn not_this()") }\n' }, "a.mend", ["Item", "total", "main"], []],
  zig: [{ "a.zig": 'const std = @import("std");\nconst b = @import("b.zig");\npub fn main() !void {}\n', "b.zig": "pub const X = 1;" }, "a.zig", ["main"], ["b.zig", "external:zig:standard"]],
  nim: [{ "a.nim": "import std/os, lib/b\nproc hello*(x: int) = discard\n", "lib/b.nim": "" }, "a.nim", ["hello"], ["external:nim:standard", "lib/b.nim"]],
  odin: [{ "a.odin": 'package main\nimport "core:fmt"\nmain :: proc() {}\n' }, "a.odin", ["main"], ["external:odin:standard"]],
  d: [{ "a.d": "module app.a;\nimport std.stdio;\nimport app.b;\nint main() {\n}\n", "b.d": "module app.b;\nclass B {}\n" }, "a.d", ["main"], ["b.d", "external:d:standard"]],
  crystal: [{ "a.cr": 'require "http"\nrequire "./b"\nclass Shop\nend\n', "b.cr": "module B\nend\n" }, "a.cr", ["Shop"], ["b.cr", "external:crystal:http"]],
  v: [{ "a.v": "module main\nimport os\nfn main() {\n}\n" }, "a.v", ["main"], ["external:v:os"]],
  assembly: [{ "a.s": '.include "b.inc.s"\n.globl start\nstart:\n  syscall\n', "b.inc.s": "" }, "a.s", ["start"], ["b.inc.s"], ["system calls"]],
  fortran: [{ "a.f90": "program demo\n  use grid\n  use iso_c_binding\nend program demo\n", "b.f90": "MODULE Grid\ncontains\n  pure real function area(x)\n  end function area\nend module\n" }, "a.f90", ["demo"], ["b.f90", "external:fortran:standard"]],
  chapel: [{ "a.chpl": "use B;\nproc main() {\n  coforall i in 1..2 {}\n}\n", "b.chpl": "module B {}\n" }, "a.chpl", ["main"], ["b.chpl"], ["parallel tasks"]],
  ada: [{ "a.adb": "with Ada.Text_IO;\nwith Shop.Cart;\nprocedure Main is\n", "shop-cart.ads": "package Shop.Cart is\nend Shop.Cart;\n" }, "a.adb", ["Main"], ["external:ada:standard", "shop-cart.ads"]],
  carbon: [{ "a.carbon": "package Shop;\nimport Core;\nfn Run() -> i32 {}\n" }, "a.carbon", ["Run"], ["external:carbon:Core"]],
  gdscript: [{ "game/player.gd": 'class_name Player\nextends Actor\nsignal died\nconst B = preload("res://game/bullet.gd")\nfunc _process(delta):\n\tpass\n', "game/bullet.gd": "extends Node\n", "game/actor.gd": "class_name Actor\n" }, "game/player.gd", ["Player", "died", "_process"], ["game/actor.gd", "game/bullet.gd"], ["signals", "frame updates"]],
  "godot-scene": [{ "main.tscn": '[ext_resource type="Script" path="res://main.gd" id="1"]\n[node name="Main" type="Node"]\n', "main.gd": "" }, "main.tscn", ["Main"], ["main.gd"]],
  lua: [{ "a.lua": 'local b = require("lib.b")\nlocal function run() end\nfunction M.go() end\n', "lib/b.lua": "" }, "a.lua", ["run", "M.go"], ["lib/b.lua"]],
  verse: [{ "a.verse": "using { /Fortnite.com/Devices }\nhello_device := class(creative_device):\n" }, "a.verse", ["hello_device"], ["external:verse:Fortnite.com"]],
  hlsl: [{ "a.hlsl": '#include "b.hlsli"\ncbuffer Camera { float4x4 vp; };\nfloat4 main(float4 p : POSITION) : SV_Target\n{\n}\n', "b.hlsli": "" }, "a.hlsl", ["Camera", "main"], ["b.hlsli"]],
  "unity-shader": [{ "a.shader": 'Shader "Shop/Glow" {\n #include "b.cginc"\n}\n', "b.cginc": "" }, "a.shader", ["Shop/Glow"], ["b.cginc"]],
  glsl: [{ "a.frag": '#version 330\n#include "b.glsl"\nuniform sampler2D tex;\nvoid main() {\n}\n', "b.glsl": "float f(float x) {\n}\n" }, "a.frag", ["tex", "main"], ["b.glsl"], ["textures"]],
  wgsl: [{ "a.wgsl": "struct U { x: f32 }\n@group(0) @binding(0) var<storage> data: array<f32>;\n@compute @workgroup_size(1)\nfn main() {}\n" }, "a.wgsl", ["U", "data", "main"], [], ["compute shaders"]],
  metal: [{ "a.metal": '#include <metal_stdlib>\n#include "b.h"\nkernel void add(device float *a) {\n}\n', "b.h": "" }, "a.metal", ["add"], ["b.h", "external:metal:standard"], ["GPU kernels"]],
  opencl: [{ "a.cl": '#include "b.h"\n__kernel void add(__global float *a) {\n}\n', "b.h": "" }, "a.cl", ["add"], ["b.h"], ["GPU kernels"]],
  verilog: [{ "top.sv": '`include "defs.svh"\nmodule top(input clk);\n  import bus_pkg::*;\n  counter #(.W(8)) c0 (.clk(clk));\n  always_ff @(posedge clk) begin end\nendmodule\n', "defs.svh": "", "counter.sv": "module counter(input clk);\nendmodule\n", "pkg.sv": "package bus_pkg;\nendpackage\n" }, "top.sv", ["top"], ["counter.sv", "defs.svh", "pkg.sv"], ["clocked logic"]],
  vhdl: [{ "top.vhd": "library ieee;\nuse work.types.all;\nentity top is\nend;\narchitecture a of top is\nbegin\n u: entity work.counter port map(c);\n", "types.vhd": "package types is\nend;\n", "counter.vhd": "ENTITY counter IS\nend;\n" }, "top.vhd", ["top"], ["counter.vhd", "external:vhdl:standard", "types.vhd"]],
  julia: [{ "a.jl": 'module Shop\nusing LinearAlgebra, Flux\ninclude("b.jl")\nfunction total(x)\nend\narea(r) = r^2\nend\n', "b.jl": "" }, "a.jl", ["Shop", "total", "area"], ["b.jl", "external:julia:standard"]],
  r: [{ "a.R": 'library(ggplot2)\nsource("b.R")\ntotal <- function(x) x\n', "b.R": "" }, "a.R", ["total"], ["b.R", "external:r:ggplot2"]],
  wolfram: [{ "a.wl": '(* Totals the orders of a day. *)\nNeeds["Shop`"]\ntotal[x_] := x\n', "b.wl": 'BeginPackage["Shop`"]\n' }, "a.wl", ["total"], ["b.wl"]],
  matlab: [{ "total.m": "function [a, b] = total(x)\n% adds\nend\n" }, "total.m", ["total"], []],
  mojo: [{ "a.mojo": "from lib.b import thing\nimport math\nfn main():\n    pass\nstruct Box:\n    pass\n", "lib/b.mojo": "" }, "a.mojo", ["main", "Box"], ["external:mojo:standard", "lib/b.mojo"]],
  solidity: [{ "contracts/Shop.sol": 'import {ERC20} from "@openzeppelin/contracts/ERC20.sol";\nimport "./Base.sol";\ncontract Shop is Base {\n  mapping(address => uint) paid;\n  function buy() external payable {}\n}\n', "contracts/Base.sol": "contract Base {}" }, "contracts/Shop.sol", ["Shop", "buy"], ["contracts/Base.sol", "external:solidity:@openzeppelin"], ["stored state", "money received"]],
  vyper: [{ "a.vy": "from lib import b\nimport lib.b as c\n@external\ndef pay():\n    pass\n", "lib/b.vy": "" }, "a.vy", ["pay"], ["external:vyper:lib", "lib/b.vy"], ["public functions"]],
  move: [{ "a.move": "module shop::cart {\n  use std::vector;\n  use shop::coin::{Self, Coin};\n  public entry fun buy() {}\n}\n", "b.move": "module shop::coin {\n struct Coin has key {}\n}\n" }, "a.move", ["shop::cart", "buy"], ["b.move", "external:move:standard"], ["entry points"]],
  cairo: [{ "src/lib.cairo": "mod cart;\nuse starknet::ContractAddress;\nfn go() {}\n", "src/cart.cairo": "pub struct Cart {}" }, "src/lib.cairo", ["go"], ["external:cairo:standard", "src/cart.cairo"]],
  "web-assembly": [{ "a.wat": '(module\n  (import "env" "log" (func $log))\n  (func $add (export "add")))\n' }, "a.wat", ["add"], ["external:web-assembly:env"]],
  wit: [{ "a.wit": "package shop:api;\ninterface cart {\n  record item {}\n}\n" }, "a.wit", ["cart", "item"], []],
  qsharp: [{ "a.qs": "namespace Shop {\n  open Microsoft.Quantum.Intrinsic;\n  open Lib;\n  operation Flip() : Unit {}\n}\n", "b.qs": "namespace Lib {\n}\n" }, "a.qs", ["Flip"], ["b.qs", "external:qsharp:standard"]],
  openqasm: [{ "a.qasm": 'OPENQASM 3;\ninclude "stdgates.inc";\ninclude "b.qasm";\nqubit[2] q;\ngate bell a, b {}\n', "b.qasm": "" }, "a.qasm", ["q", "bell"], ["b.qasm", "external:openqasm:standard"]],

  csharp: [{ "Api/Orders.cs": 'using System;\nusing Shop.Data;\nusing Dapper;\nnamespace Shop.Api;\npublic sealed class Orders {\n  Store s; string q = "select * from orders";\n}\n', "Data/Store.cs": "namespace Shop.Data {\n  public class Store {}\n}\n", "Data/Other.cs": "namespace Shop.Data { }\npublic record Other;\n", "Program.cs": 'app.MapGet("/orders", () => 1);\n' }, "Api/Orders.cs", ["Orders"], ["Data/Store.cs", "external:dotnet:Dapper", "external:dotnet:System"]],
  razor: [{ "Home.razor": '@page "/home"\n@using Shop.Data\n<h1>Hi</h1>\n', "Store.cs": "namespace Shop.Data;\nclass Store {}\n" }, "Home.razor", [], ["Store.cs"]],
  fsharp: [{ "A.fs": "module Shop.A\nopen System\nopen Shop.B\nlet total x = x\n", "B.fs": "module Shop.B\ntype Item = int\n" }, "A.fs", ["total"], ["B.fs", "external:fsharp:standard"]],
  "visual-basic": [{ "A.vb": "Imports System\nImports Shop.Data\nPublic Class Main\n  ' Class Ghost\n  Public Sub Go()\nEnd Class\n", "B.vb": "Namespace Shop.Data\nEnd Namespace\n" }, "A.vb", ["Main", "Go"], ["B.vb", "external:visual-basic:standard"]],
  php: [{ "app/A.php": "<?php\nnamespace App;\nuse App\\Models\\User;\nuse Illuminate\\Support\\Str;\nrequire_once __DIR__ . '/../b.php';\nfinal class A {\n  function x() { return \"SELECT id FROM users\"; }\n}\n", "app/Models/User.php": "<?php\nnamespace App\\Models;\nclass User {}\n", "b.php": "<?php\nRoute::get('/users', fn() => 1);\n" }, "app/A.php", ["A"], ["app/Models/User.php", "b.php", "external:php:Illuminate"]],
  ruby: [{ "app.rb": "require 'json'\nrequire 'sinatra'\nrequire_relative 'lib/store'\nget '/orders' do\nend\nclass Shop\n  def buy!; end\nend\n", "lib/store.rb": "module Store\nend\n" }, "app.rb", ["Shop"], ["external:gem:json", "external:gem:sinatra", "lib/store.rb"]],
  scala: [{ "A.scala": "package shop\nimport shop.data.{Store, Item => I}\nimport akka.actor.Actor\nobject Main extends App\n", "B.scala": "package shop.data\nclass Store\n", "J.java": "package shop.data;\npublic class Item {}\n" }, "A.scala", ["Main"], ["B.scala", "J.java", "external:scala:akka"]],
  groovy: [{ "Jenkinsfile": "pipeline {\n  stage('Build') {}\n}\n", "build.gradle": "apply from: 'gradle/x.gradle'\ndependencies { implementation project(':core') }\n", "gradle/x.gradle": "", "core/build.gradle": "" }, "build.gradle", [], ["core/build.gradle", "gradle/x.gradle"]],
  clojure: [{ "a.clj": "(ns shop.a\n  (:require [shop.data-store :as s]\n            [clojure.string :as str]))\n(defn total [x] x)\n", "b.clj": "(ns shop.data-store)\n(def x 1)\n" }, "a.clj", ["total"], ["b.clj", "external:clojure:standard"]],
  elixir: [{ "a.ex": "defmodule Shop.Web do\n  use GenServer\n  alias Shop.{Store, Cart}\n  import Ecto.Query\n  def total(x), do: x\nend\n", "b.ex": "defmodule Shop.Store do\nend\n", "c.ex": "defmodule Shop.Cart do\nend\n" }, "a.ex", ["Shop.Web", "total"], ["b.ex", "c.ex", "external:elixir:Ecto", "external:elixir:standard"], ["processes"]],
  erlang: [{ "src/a.erl": '-module(a).\n-behaviour(gen_server).\n-include("a.hrl").\ntotal(X) -> X.\n', "include/a.hrl": "-record(item, {}).\n" }, "src/a.erl", ["a", "total"], ["external:erlang:standard", "include/a.hrl"]],
  gleam: [{ "src/a.gleam": "import gleam/io\nimport shop/cart\npub fn main() {}\npub type Item\n", "src/shop/cart.gleam": "" }, "src/a.gleam", ["main", "Item"], ["external:gleam:standard", "src/shop/cart.gleam"]],
  haskell: [{ "src/A.hs": "module Shop.A where\nimport Data.List (sort)\nimport qualified Shop.B as B\nimport Data.Text\ndata Item = Item\ntotal :: Int -> Int\ntotal x' = x'\n", "src/B.hs": "module Shop.B (x) where\nx :: Int\n" }, "src/A.hs", ["Item", "total"], ["external:haskell:Data", "external:haskell:standard", "src/B.hs"]],
  ocaml: [{ "a.ml": "open Store\nopen Printf\nlet rec total x' = x'\ntype item = int\n", "store.ml": "" }, "a.ml", ["total", "item"], ["external:ocaml:standard", "store.ml"]],
  roc: [{ "a.roc": 'import Store\nimport pf.Stdout\ntotal : I64 -> I64\ntotal = |x| x\n', "Store.roc": "" }, "a.roc", ["total"], ["Store.roc", "external:roc:pf"]],
  koka: [{ "a.kk": "import std/core\nimport shop/store\npub fun total(x) x\n", "shop/store.kk": "" }, "a.kk", ["total"], ["external:koka:standard", "shop/store.kk"]],
  moonbit: [{ "a.mbt": "pub fn total(x : Int) -> Int { x }\nstruct Item {}\n" }, "a.mbt", ["total", "Item"], []],
  grain: [{ "a.gr": 'module Main\nfrom "list" include List\nfrom "./b" include B\nprovide let total = x => x\n', "b.gr": "module B\n" }, "a.gr", ["Main", "total"], ["b.gr", "external:grain:list"]],
  scheme: [{ "a.scm": '(load "b.scm")\n(define (total x) x)\n', "b.scm": "" }, "a.scm", ["total"], ["b.scm"]],
  "common-lisp": [{ "a.lisp": '(in-package :shop)\n(load "b")\n(defun total (x) x)\n', "b.lisp": "" }, "a.lisp", ["total"], ["b.lisp"]],
  "emacs-lisp": [{ "a.el": "(require 'b)\n(defun total (x) x)\n", "b.el": "" }, "a.el", ["total"], ["b.el"]],
  cobol: [{ "a.cbl": "      * CALL 'GHOST'\n       IDENTIFICATION DIVISION.\n       PROGRAM-ID. PAYROLL.\n       COPY EMPREC.\n           CALL 'TAXES' USING X.\n", "b.cbl": "       PROGRAM-ID. TAXES.\n", "copybooks/EMPREC.cpy": "" }, "a.cbl", ["PAYROLL"], ["b.cbl", "copybooks/EMPREC.cpy"]],
  pascal: [{ "Main.pas": "unit Main;\ninterface\nuses\n  SysUtils, Store;\ntype\n  TShop = class\n  end;\nprocedure TShop.Buy;\n", "store.pas": "unit Store;\n" }, "Main.pas", ["Main", "TShop", "TShop.Buy"], ["external:pascal:standard", "store.pas"]],
  abap: [{ "a.prog.abap": "REPORT zshop.\nINCLUDE zstore.\n", "zstore.prog.abap": "" }, "a.prog.abap", ["zshop"], ["zstore.prog.abap"]],
  pli: [{ "a.pli": "MAIN: PROCEDURE OPTIONS(MAIN);\n%INCLUDE STORE;\n", "include/STORE.pli": "" }, "a.pli", ["MAIN"], ["include/STORE.pli"]],
  rpg: [{ "a.rpgle": "**free\n/copy store\ndcl-proc total;\n", "store.rpgle": "" }, "a.rpgle", ["total"], ["store.rpgle"]],
  apex: [{ "Shop.cls": "public with sharing class Shop {\n}\n" }, "Shop.cls", ["Shop"], []],
  haxe: [{ "A.hx": "package shop;\nimport shop.Store;\nclass Main {}\n", "B.hx": "package shop;\nclass Store {}\n" }, "A.hx", ["Main"], ["B.hx"]],
  vala: [{ "a.vala": "using Gtk;\npublic class Shop : Window {}\n" }, "a.vala", ["Shop"], ["external:vala:Gtk"]],
  ballerina: [{ "a.bal": "import ballerina/http;\nservice / on new http:Listener(80) {\n  resource function get orders() {}\n}\n" }, "a.bal", ["get orders"], ["external:ballerina:standard"], ["services"]],
  coffeescript: [{ "a.coffee": "b = require './b'\nclass Shop\ntotal = (x) -> x\n", "b.coffee": "" }, "a.coffee", ["Shop", "total"], ["b.coffee"]],
  prolog: [{ "a.pl": ":- use_module(library(lists)).\n:- use_module('b.pl').\nparent(ann, bob).\nold(X) :- parent(X, _).\n", "b.pl": ":- module(b, []).\n" }, "a.pl", ["parent", "old"], ["b.pl", "external:prolog:lists"]],
  datalog: [{ "a.dl": '#include "b.dl"\n.decl edge(x:number)\n', "b.dl": "" }, "a.dl", ["edge"], ["b.dl"]],
  lean: [{ "Shop/A.lean": "import Shop.B\nimport Mathlib.Data.Nat\ntheorem ok : True := sorry\ndef total (x : Nat) := x\n", "Shop/B.lean": "" }, "Shop/A.lean", ["ok", "total"], ["Shop/B.lean", "external:lean:Mathlib"], ["unfinished proofs"]],
  rocq: [{ "A.v": "Require Import B.\nTheorem ok : True.\nAdmitted.\n", "B.v": "Definition x := 1.\n" }, "A.v", ["ok"], ["B.v"], ["unfinished proofs"]],
  agda: [{ "A.agda": "module A where\nopen import B\ndata Nat : Set where\n", "B.agda": "" }, "A.agda", ["Nat"], ["B.agda"]],
  idris: [{ "A.idr": "import B\ntotal' : Nat\nsum : Nat -> Nat\n", "B.idr": "" }, "A.idr", ["sum"], ["B.idr"]],
  dafny: [{ "a.dfy": 'include "b.dfy"\nmethod Total(x: int) returns (y: int)\n  ensures y > 0\n', "b.dfy": "" }, "a.dfy", ["Total"], ["b.dfy"], ["contracts"]],
  tla: [{ "A.tla": "---- MODULE A ----\nEXTENDS Naturals, B\nInit == x = 0\n====\n", "B.tla": "" }, "A.tla", ["A", "Init"], ["B.tla", "external:tla:standard"]],
  alloy: [{ "a.als": "open b\none sig Shop {}\npred ok {}\n", "b.als": "" }, "a.als", ["Shop", "ok"], ["b.als"]],
  shell: [{ "a.sh": '#!/bin/bash\n# Deploys the shop to the server.\nsource "$DIR/lib.sh"\nbuild() {\n  node scripts/build.mjs\n}\necho "node ghost.js"\n', "lib.sh": "", "scripts/build.mjs": "export {}" }, "a.sh", ["build"], ["lib.sh", "scripts/build.mjs"]],
  powershell: [{ "a.ps1": '. "$PSScriptRoot\\lib.ps1"\nfunction Get-Total {}\n', "lib.ps1": "" }, "a.ps1", ["Get-Total"], ["lib.ps1"]],
  batch: [{ "a.bat": "@echo off\ncall lib.bat\n:build\n", "lib.bat": "" }, "a.bat", ["build"], ["lib.bat"]],
  perl: [{ "a.pl": "use strict;\nuse Shop::Store;\nuse JSON;\nsub total { }\n", "lib/Shop/Store.pm": "package Shop::Store;\n" }, "a.pl", ["total"], ["external:perl:JSON", "lib/Shop/Store.pm"]],
  tcl: [{ "a.tcl": "source b.tcl\npackage require http\nproc total {x} {}\n", "b.tcl": "" }, "a.tcl", ["total"], ["b.tcl", "external:tcl:http"]],
  vim: [{ "a.vim": "source b.vim\nfunction! Total()\n", "b.vim": "" }, "a.vim", ["Total"], ["b.vim"]],

  css: [{ "a.css": '@import "./b.css";\n@import url(https://x.y/z.css);\n:root {\n  --brand: red;\n}\n', "b.css": "" }, "a.css", ["--brand"], ["b.css"]],
  sass: [{ "a.scss": '@use "sass:math";\n@use "parts/buttons";\n$gap: 4px;\n@mixin card { }\n', "parts/_buttons.scss": "" }, "a.scss", ["$gap", "card"], ["external:sass:standard", "parts/_buttons.scss"]],
  html: [{ "web/index.html": '<!-- <script src="ghost.js"></script> -->\n<p>Don\'t</p><link rel="stylesheet" href="css/a.css"><script type="module" src="/main.ts"></script><a href="about.html">x</a>', "web/css/a.css": "", "web/main.ts": "export {}", "web/about.html": "" }, "web/index.html", [], ["web/about.html", "web/css/a.css", "web/main.ts"]],
  templates: [{ "templates/a.twig": '{% extends "base.twig" %}', "templates/base.twig": "" }, "templates/a.twig", [], ["templates/base.twig"]],
  vue: [{ "src/App.vue": "<template><div>import x from './ghost'</div></template>\n<script setup lang=\"ts\">\nimport Card from './Card.vue'\nimport { ref } from 'vue'\nconst a = ref<number>(1)\nfetch('/api/orders')\n</script>\n", "src/Card.vue": "<script>\nexport const size = 1\n</script>", "src/main.ts": "import App from './App.vue'" }, "src/App.vue", [], ["external:vue", "src/Card.vue"]],
  svelte: [{ "a.svelte": "<script lang=\"ts\">\n  import B from './b.svelte';\n</script>\n<h1>x</h1>", "b.svelte": "" }, "a.svelte", [], ["b.svelte"]],
  astro: [{ "a.astro": "---\nimport B from './b.astro';\n---\n<B />", "b.astro": "" }, "a.astro", [], ["b.astro"]],
  notebook: [{ "a.ipynb": JSON.stringify({ metadata: { kernelspec: { language: "python" } }, cells: [{ cell_type: "markdown", source: ["import ghost"] }, { cell_type: "code", source: ["%matplotlib inline\n", "import pandas as pd\n", "from helpers import clean"], outputs: [{ text: ["import secret"] }] }, { cell_type: "code", source: ["def total(x):\n", "    return x"] }] }, null, 1), "helpers.py": "def clean(): pass" }, "a.ipynb", ["total"], ["external:py:pandas", "helpers.py"]],
  graphql: [{ "a.graphql": '#import "./b.graphql"\ntype Query { a: Int }\nextend type Shop { b: Int }\n', "b.graphql": "" }, "a.graphql", ["Query", "Shop"], ["b.graphql"]],
  protobuf: [{ "a.proto": 'import "google/protobuf/any.proto";\nimport "b.proto";\nmessage Item {}\nservice Shop {\n  rpc Buy (Item) returns (Item);\n}\n', "proto/b.proto": "" }, "a.proto", ["Item", "Shop", "Buy"], ["external:protobuf:standard", "proto/b.proto"]],
  thrift: [{ "a.thrift": 'include "b.thrift"\nstruct Item {}\n', "b.thrift": "" }, "a.thrift", ["Item"], ["b.thrift"]],
  capnproto: [{ "a.fbs": 'include "b.fbs";\ntable Item {}\n', "b.fbs": "" }, "a.fbs", ["Item"], ["b.fbs"]],
  openapi: [{ "openapi.yaml": 'paths:\n  /orders:\n    get:\n      operationId: listOrders\n      $ref: "./openapi-parts.yaml#/x"\n', "openapi-parts.yaml": "" }, "openapi.yaml", ["/orders", "listOrders"], ["openapi-parts.yaml"]],
  wsdl: [{ "a.wsdl": '<wsdl:import location="b.xsd"/>\n<wsdl:operation name="Buy">', "b.xsd": "" }, "a.wsdl", ["Buy"], ["b.xsd"]],
  prisma: [{ "schema.prisma": "model User {\n id Int @id\n}\n" }, "schema.prisma", ["User"], []],
  docker: [{ "Dockerfile": 'FROM node:20 AS build\nCOPY server.mjs .\nFROM build\nCMD ["node", "server.mjs"]\n', "server.mjs": "export {}" }, "Dockerfile", ["build"], ["external:image:node", "server.mjs"]],
  compose: [{ "docker-compose.yml": "services:\n  web:\n    build: ./web\n  db:\n    image: postgres:16\nvolumes:\n  data:\n", "web/Dockerfile": "FROM scratch\n" }, "docker-compose.yml", ["web", "db"], ["external:image:postgres", "web/Dockerfile"]],
  kubernetes: [{ "k8s/app.yaml": "kind: Deployment\nmetadata:\n  name: shop\nspec:\n      - image: ghcr.io/shop/api:1.2\n", "k8s/kustomization.yaml": "resources:\n  - app.yaml\n" }, "k8s/kustomization.yaml", [], ["k8s/app.yaml"]],
  terraform: [{ "main.tf": 'module "net" {\n  source = "./net"\n}\nresource "aws_s3_bucket" "files" {}\n', "net/main.tf": "" }, "main.tf", ["net", "files"], ["net/main.tf"]],
  bicep: [{ "a.bicep": "module net 'b.bicep' = {}\nparam place string\n", "b.bicep": "" }, "a.bicep", ["net", "place"], ["b.bicep"]],
  nix: [{ "flake.nix": "{ a = import ./shell.nix; b = import ./pkgs; }", "shell.nix": "", "pkgs/default.nix": "" }, "flake.nix", [], ["pkgs/default.nix", "shell.nix"]],
  make: [{ "Makefile": "CC := gcc\ninclude rules.mk\nbuild: a.o\n\tpython3 tools/gen.py\n", "rules.mk": "", "tools/gen.py": "" }, "Makefile", ["build"], ["rules.mk", "tools/gen.py"]],
  cmake: [{ "CMakeLists.txt": "project(Shop)\nadd_subdirectory(lib)\nfind_package(Boost REQUIRED)\nadd_executable(app main.cpp)\n", "lib/CMakeLists.txt": "" }, "CMakeLists.txt", ["Shop", "app"], ["external:cmake:Boost", "lib/CMakeLists.txt"]],
  bazel: [{ "BUILD": 'load("//tools:defs.bzl", "x")\nload("@rules_cc//cc:defs.bzl", "y")\ncc_binary(\n    name = "app",\n)\n', "tools/defs.bzl": "def x():\n" }, "BUILD", ["app"], ["external:bazel:rules_cc", "tools/defs.bzl"]],
  meson: [{ "meson.build": "project('shop')\nsubdir('src')\n", "src/meson.build": "" }, "meson.build", ["shop"], ["src/meson.build"]],
  maven: [{ "pom.xml": "<modules><module>core</module></modules>", "core/pom.xml": "" }, "pom.xml", [], ["core/pom.xml"]],
  "dotnet-project": [{ "app/app.csproj": '<ProjectReference Include="..\\core\\core.csproj" />\n<PackageReference Include="Dapper" Version="2" />', "core/core.csproj": "" }, "app/app.csproj", [], ["core/core.csproj", "external:dotnet-project:Dapper"]],
  "github-actions": [{ ".github/workflows/ci.yml": "on: push\njobs:\n  test:\n    steps:\n      - uses: actions/checkout@v4\n      - uses: ./.github/actions/setup\n      - run: node scripts/test.mjs\n", ".github/actions/setup/action.yml": "runs:\n  using: node20\n", "scripts/test.mjs": "export {}" }, ".github/workflows/ci.yml", ["test"], [".github/actions/setup/action.yml", "external:action:actions/checkout", "scripts/test.mjs"]],
  "gitlab-ci": [{ ".gitlab-ci.yml": "stages:\n  - test\ninclude:\n  - local: /ci/base.gitlab-ci.yml\ntest:\n  script:\n    - python3 run.py\n", "ci/base.gitlab-ci.yml": "", "run.py": "" }, ".gitlab-ci.yml", ["test"], ["ci/base.gitlab-ci.yml", "run.py"]],
  rego: [{ "a.rego": "package shop.api\nimport data.shop.users\nallow if { true }\n", "b.rego": "package shop.users\ndefault ok := false\n" }, "a.rego", ["allow"], ["b.rego"]],
  cedar: [{ "a.cedar": '@id("owner")\npermit(principal, action, resource);\n' }, "a.cedar", ["owner"], [], ["rules that allow"]],
  cue: [{ "a.cue": 'package shop\nimport "strings"\n#Item: { name: string }\n' }, "a.cue", ["#Item"], ["external:cue:strings"]],
  pkl: [{ "a.pkl": 'amends "b.pkl"\nname = "x"\n', "b.pkl": "module B\n" }, "a.pkl", ["name"], ["b.pkl"]],
  jsonnet: [{ "a.jsonnet": "local b = import 'b.libsonnet';\n{}", "b.libsonnet": "{}" }, "a.jsonnet", ["b"], ["b.libsonnet"]],
  "agent-instructions": [{ "AGENTS.md": "# Shop rules\nSee [the guide](docs/SKILL.md). Run `node check.mjs`.\n", "docs/SKILL.md": "## Steps\n", "check.mjs": "export {}" }, "AGENTS.md", ["Shop rules"], ["check.mjs", "docs/SKILL.md"]],
  latex: [{ "a.tex": "\\documentclass{article}\n\\input{b}\n\\section{Results}\n", "b.tex": "\\section{B}\n" }, "a.tex", ["Results"], ["b.tex"]]
};

for (const [id, [files, path, defines, links, concepts = [], configs = {}]] of Object.entries(SAMPLES)) test(`reads ${id}`, () => {
  const problems = [], document = scan(files, { problems, unread: [] }, configs), claims = (at(document, path)?.claims ?? []).map(claim => claim.text).join(" ");
  assert.ok(at(document, path), "the file is on the map");
  assert.deepEqual(problems, []);
  for (const name of defines) assert.ok(symbols(document, path).includes(name), `${name} in ${symbols(document, path)}`);
  assert.deepEqual(targets(document, path), links);
  for (const concept of concepts) assert.match(claims, new RegExp(concept));
  assert.doesNotMatch(claims, /ghost|secret/i);
});

/** The older readers: each concept appears once here, so a concept that is claimed and never found fails. */
const CONCEPTS = {
  typescript: ["a.ts", { workers: 'new Worker("x.js");', generators: "function* ids() {}", "live connections": 'new WebSocket("ws://x");', WebAssembly: "WebAssembly.compile(x);" }],
  python: ["a.py", { coroutines: "async def go(): pass", "threads and processes": "threading.Thread(target=x)", "neural networks": "class Net(nn.Module): pass", "GPU work": 'x.to("cuda")', "C interoperability": 'ctypes.CDLL("x")', "prompt programs": "class Ask(dspy.Module): pass" }],
  go: ["a.go", { goroutines: "\tgo run()", channels: "\tc := make(chan int)", locks: "var mu sync.Mutex", interfaces: "type Shop interface {}", "C interoperability": 'import "C"' }],
  jvm: ["a.kt", { coroutines: "suspend fun load() {}", threads: "Thread.startVirtualThread(x)", "streams of values": "val a: Flow<Int> = x", "native code": "external fun add(): Int", "composable screens": "@Composable" }],
  dart: ["a.dart", { isolates: "final a = Isolate.run(x);", "streams of values": "Stream<int>? a;", "native code": "final a = MethodChannel(x);" }],
  swift: ["a.swift", { actors: "actor Bank {}", "async code": "Task { }", "unsafe memory": "let a: UnsafePointer<Int>", queues: "DispatchQueue.main" }],
  sql: ["a.sql", { transactions: "BEGIN;", functions: "create function f() returns int;", triggers: "create trigger t after insert on a;", indexes: "create index i on a (b);", "scheduled jobs": "select cron.schedule(x);", "vector search": "create table a (b vector(3));", "code that runs with its owner's rights": "alter function f() security definer;" }]
};
for (const [id, [path, lines]] of Object.entries(CONCEPTS)) test(`recognises what is particular to ${id}, once and at its line`, () => {
  assert.deepEqual(Object.keys(lines).sort(), Object.keys(NATIVE[id].concepts).sort());
  for (const [name, line] of Object.entries(lines)) {
    const claims = at(scan({ [path]: `\n\n${line}\n` }), path).claims.map(claim => claim.text).join(" ");
    assert.ok(claims.includes(`${name} (line 3)`), `${name}: ${claims}`);
  }
});

test("reading a project again after an edit replaces what was noted about it, in every language", () => {
  for (const [id, [files, path, , , , configs = {}]] of Object.entries(SAMPLES)) {
    const before = scan(files, {}, configs), after = scan({ ...files, [path]: `\n${files[path]}` }, {}, configs);
    const merged = mergeGeneratedDocument(after, before), ids = merged.evidence.map(item => item.id);
    assert.deepEqual(ids, after.evidence.map(item => item.id), `${id} keeps nothing from the earlier reading`);
    assert.equal(new Set(ids).size, ids.length, `${id} has each piece of evidence once`);
  }
});

test("a level is claimed only where a sample proves it", () => {
  const native = new Set(Object.keys(CONCEPTS));
  for (const language of LANGUAGES) {
    if (native.has(language.id)) continue;
    const sample = SAMPLES[language.id], { levels } = supportOf(language);
    assert.ok(sample, `${language.id} has no sample`);
    assert.ok(Object.keys(sample[0]).some(path => languageOf(path, sample[0][path])?.id === language.id), `${language.id} reads none of its sample`);
    if (levels.links !== "no") assert.ok(sample[3].some(link => !link.startsWith("external:")), `${language.id} claims links`);
    if (levels.symbols !== "no" && !["vue", "svelte", "astro", "groovy", "kubernetes"].includes(language.id)) assert.ok(sample[2].length, `${language.id} claims definitions`);
  }
});

test("languages with a reader of their own also get their other file names, concepts and queries", () => {
  const cs = scan({ "a.csx": "using Shop;\nvar s = new Store();\nasync Task Go() {}\n", "b.fs": "namespace Shop\ntype Store = int\n" });
  assert.deepEqual(targets(cs, "a.csx"), ["b.fs"]); assert.ok(at(cs, "a.csx").tags.includes("concept:async code") || JSON.stringify(at(cs, "a.csx")).includes("async code"));
  const php = scan({ "view.phtml": "<?php\nuse App\\User;\n$q = \"SELECT id FROM users\";\n", "User.php": "<?php\nnamespace App;\nclass User {}\n", "s.sql": "create table users (id int);" });
  assert.deepEqual(targets(php, "view.phtml"), ["User.php"]); assert.ok(php.relationships.some(edge => edge.source === "file:view.phtml" && edge.target === "table:users" && edge.kind === "reads"));
  const ruby = scan({ "Gemfile": "gem 'rails'\ngem 'store'\n", "lib/store.rb": "module Store\nend\n", "Rakefile": "require_relative 'lib/store'\n" });
  assert.deepEqual(targets(ruby, "Gemfile"), ["external:gem:rails", "external:gem:store"]); assert.deepEqual(targets(ruby, "Rakefile"), ["lib/store.rb"]);
  const cpp = scan({ "a.cpp": "import shop.cart;\nimport std;\n#include_next <vector>\n", "cart.ixx": "export module shop.cart;\ntypedef struct {\n  int x;\n} Point;\n" });
  assert.deepEqual(targets(cpp, "a.cpp"), ["cart.ixx", "external:c:std"]); assert.deepEqual(symbols(cpp, "cart.ixx"), ["Point"]);
});

test("a test module inside a Rust file is not mistaken for a link to the parent", () => {
  const document = scan({ "src/lib.rs": "mod shop;\npub struct Lib;\n", "src/shop.rs": "pub fn sell() {}\n#[cfg(test)]\nmod tests {\n    use super::*;\n    use crate::util::Money;\n}\n", "src/util.rs": "pub struct Money;" });
  assert.deepEqual(targets(document, "src/shop.rs"), ["src/util.rs"]);
});

test("Rust modules are found inside inline modules and at a stated path", () => {
  const document = scan({ "src/lib.rs": "mod client {\n    mod hs;\n}\n#[path = \"other/imp.rs\"]\nmod sys;\nmod gone;\n", "src/client/hs.rs": "", "src/other/imp.rs": "" });
  assert.deepEqual(targets(document, "src/lib.rs"), ["src/client/hs.rs", "src/other/imp.rs"]);
  assert.match(at(document, "src/lib.rs").claims.at(-1).text, /One import was not found.*gone/);
});

test("languages that share a file ending are told apart by their text", () => {
  for (const [path, content, id] of [["a.m", "@implementation A", "objective-c"], ["a.m", "x = 1;", "matlab"], ["a.m", "(* x *)", "wolfram"], ["a.v", "module a(input b);", "verilog"], ["a.v", "Theorem x : True.", "rocq"], ["a.v", "fn main() {", "v"], ["a.h", "int x;", "c"], ["a.h", "class A {};", "cpp"], ["a.h", "@interface A", "objective-c"], ["a.pl", "use strict;", "perl"], ["a.pl", "p(a).", "prolog"], ["a.fs", "module A", "fsharp"], ["a.fs", "uniform float x;", "glsl"], ["a.cl", "(defun x ())", "common-lisp"], ["a.cls", "\\documentclass{x}", "latex"]]) assert.equal(languageOf(path, content)?.id, id, `${path} ${content}`);
  assert.equal(languageOf("proguard-rules.pro", "-keep class a.b"), undefined, "a file that fits no language is left alone");
});

test("one feature is followed across languages", () => {
  const document = scan({
    "app/lib/api.dart": "final r = http.get(Uri.parse('/orders'));", "web/src/api.ts": "export const load = () => fetch('/orders');",
    "server/app.rb": "get '/orders' do\n  db.query(\"SELECT * FROM orders\")\nend\n", "worker/main.go": "package main\nconst q = `insert into orders (id) values (1)`\n", "ml/train.py": "sql = 'select id from orders'\n", "db/schema.sql": "create table orders (id int);\n"
  });
  const edges = document.relationships.map(edge => `${edge.source} ${edge.kind} ${edge.target} ${edge.certainty}`);
  for (const edge of ["file:web/src/api.ts calls file:server/app.rb inferred", "file:server/app.rb reads table:orders inferred", "file:worker/main.go writes table:orders inferred", "file:ml/train.py reads table:orders inferred"]) assert.ok(edges.includes(edge), edge);
});

const PACK = { id: "shoplang", name: "ShopLang", files: ["*.shop"], comments: { line: ["#"] }, symbols: ["(pub|async)* rule {name}"], imports: [{ match: "use {path}", resolve: { by: "path", extensions: [".shop"] } }], concepts: { "waiting": "wait" } };
test("a project can describe a language of its own", () => {
  const languages = languageSet([{ path: "revim-languages/shop.json", content: JSON.stringify(PACK) }]), files = { "a.shop": "# Sells things to people.\nuse \"b\"\npub rule buy\n  wait\nwaiter\n", "b.shop": "rule pay" };
  assert.deepEqual(languages.problems, []);
  const document = scan(files, { languages, unread: [] });
  assert.deepEqual([symbols(document, "a.shop"), targets(document, "a.shop"), at(document, "a.shop").summary], [["buy"], ["b.shop"], "Sells things to people."]);
  assert.match(at(document, "a.shop").claims.map(claim => claim.text).join(" "), /waiting \(line 4\)/);
  assert.equal(at(scan(files), "a.shop"), undefined, "other projects are not affected");
  // A changed description reads the same files again.
  const cache = new Map(), changed = languageSet([{ path: "revim-languages/shop.json", content: JSON.stringify({ ...PACK, symbols: [] }) }]);
  scan(files, { languages, cache });
  assert.deepEqual(symbols(scan(files, { languages: changed, cache }), "a.shop"), []);
});

test("a language description is data that cannot harm", () => {
  const refuse = (change, reason) => assert.throws(() => readPack(JSON.stringify({ ...PACK, ...change })), reason);
  refuse({ extract: "x" }, /Unknown field/); refuse({ files: ["../*.x"] }, /files/); refuse({ files: ["/etc/*"] }, /files/); refuse({ files: ["*"] }, /files/); refuse({ id: "X y" }, /id/);
  refuse({ symbols: ["f( {name}"] }, /single bracket/); refuse({ symbols: ["{name}{name}"] }, /space/); refuse({ symbols: ["{word}x{name}"] }, /space/); refuse({ symbols: ["rule"] }, /needs/); refuse({ symbols: ["(a|b)* (a|b)* {name}"] }, /one/); refuse({ symbols: ["x".repeat(201)] }, /symbols/);
  refuse({ imports: [{ match: "use {path}", resolve: { by: "path", roots: ["../.."] } }] }, /roots/); refuse({ imports: [{ match: "use {path}", resolve: { by: "shell" } }] }, /resolve/);
  // Ordinary signs that mean something in an expression stay ordinary.
  assert.ok(new RegExp(compileTemplate("a.b+ {name}"), "u").test("a.b+ x")); assert.ok(!new RegExp(compileTemplate("a.b+ {name}"), "u").test("axbb x"));
  const clash = languageSet([{ path: "revim-languages/x.json", content: JSON.stringify({ ...PACK, files: ["*.ts"] }) }, { path: "revim-languages/y.json", content: "{" }]);
  assert.equal(clash.problems.length, 2); assert.equal(clash.of("a.ts").id, "typescript");
  const problems = []; scan({ "a.ts": "" }, { languages: clash, problems }); assert.match(problems[0].message, /already reads \*\.ts/);
});

test("hostile text does not stall a scan", () => {
  const worst = languageSet([{ path: "revim-languages/x.json", content: JSON.stringify({ ...PACK, symbols: ["(a)* (a)? (a)? (a)? (a)? {word} {word} {word} {module} ;"] }) }]);
  const lines = Array.from({ length: 300 }, () => "a ".repeat(249)).join("\n"), started = Date.now();
  scan({ "a.shop": lines, "b.shop": "a".repeat(400_000) }, { languages: worst });
  assert.ok(Date.now() - started < 3000, `${Date.now() - started} ms`);
  for (const language of LANGUAGES) {
    if (!language.pack) continue;
    const name = (language.pack.files[0].replaceAll("**/", "")).replaceAll("*", "x"), from = Date.now();
    for (const text of ["a ".repeat(20_000), "a".repeat(40_000), "(".repeat(20_000), " ".repeat(40_000), "\n".repeat(40_000), "'\"".repeat(10_000), "a::".repeat(10_000), "use {a,".repeat(5000), "[a b ".repeat(8000), "<script ".repeat(5000), "#include ".repeat(4000), "public static ".repeat(3000)]) language.inspect(name, text);
    assert.ok(Date.now() - from < 2500, `${language.id} took ${Date.now() - from} ms`);
  }
});
