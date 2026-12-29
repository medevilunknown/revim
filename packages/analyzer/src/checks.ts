// Whether a test file asks for less than it did. Counts what is written; whether a check is a good one is left to the reader.
import ts from "typescript";
import { mask, type Masking } from "./facts.js";

interface Checks { tests: number; assertions: number; /** Assertions that accept almost anything, such as `assert.ok(value)`. */ loose: number; skipped: number; only: number }
const none = (): Checks => ({ tests: 0, assertions: 0, loose: 0, skipped: 0, only: 0 });

const DECIDES = /^(?:includes|some|every|test|has|startsWith|endsWith|isArray|equals|is|deepEqual|existsSync)$/;
/** `ok(a === b)` is exact although its name is not. */
function isVague(argument: ts.Expression | undefined): boolean {
  while (argument && (ts.isParenthesizedExpression(argument) || ts.isAwaitExpression(argument))) argument = argument.expression;
  if (!argument) return true;
  if (ts.isCallExpression(argument)) return !(ts.isPropertyAccessExpression(argument.expression) && DECIDES.test(argument.expression.name.text));
  return ts.isIdentifier(argument) || ts.isPropertyAccessExpression(argument) || ts.isElementAccessExpression(argument) || argument.kind === ts.SyntaxKind.TrueKeyword;
}
function readScript(content: string): Checks {
  const found = none(), source = ts.createSourceFile("test.tsx", content, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText(source).replace(/\s+/g, "");
      if (/^(?:test|it|describe|suite|context)\.(?:skip|todo)\b/.test(name) || /^x(?:it|test|describe)$/.test(name)) found.skipped += 1;
      if (/^(?:test|it|describe|suite|context)\.only\b/.test(name)) found.only += 1;
      if (/^x?(?:test|it)(?:\.(?:skip|only|concurrent|failing))*$/.test(name) && node.arguments.length > 1) found.tests += 1;
      const assertion = /^(?:\w+\.)?assert(?:\.\w+)*$/.exec(name);
      if (assertion || name === "expect") found.assertions += 1;
      if (assertion && /(?:^|\.)assert(?:\.ok)?$/.test(name) && isVague(node.arguments[0]) || /(?:^|\.)assert\.doesNot(?:Throw|Reject)$/.test(name) || /^expect\(.*\)\.(?:not\.)?(?:toBeTruthy|toBeFalsy|toBeDefined|toHaveBeenCalled|toThrow)$/s.test(name) && !node.arguments.length) found.loose += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
function readText(content: string, style: Masking): Checks {
  const code = mask(content, style), count = (pattern: RegExp) => code.match(pattern)?.length ?? 0;
  return {
    tests: count(/\bdef\s+test_\w+|\bfunc\s+(?:Test|test)\w+|@(?:Test|ParameterizedTest)\b|\[(?:Fact|Theory|Test|TestMethod)\b|#\[(?:\w+::)?test\b|\bfunction\s+test\w+|^\s*(?:it|test|specify)\b(?=\s*[("'])/gm),
    assertions: count(/\b(?:self\.)?(?:[Aa]ssert\w*|XCTAssert\w*|EXPECT_\w+|ASSERT_\w+|REQUIRE|expect|require)\b(?:(?:\.|::|->)\w+)?\s*!?\s*\(|^\s*assert\s+[^(\s]/gm),
    loose: count(/\b(?:self\.)?(?:assertIsNotNone|assertNotNull|assertNotNil|XCTAssertNotNil|refute_nil)\s*\(|\b(?:self\.)?assertTrue\s*\(\s*[\w.]+\s*\)|^\s*assert\s+(?:[\w.]+(?:\([^()\n]*\))?|\w+\s+is\s+not\s+None)\s*$/gm),
    skipped: count(/@(?:pytest\.mark\.(?:skip|xfail)|unittest\.skip|Disabled|Ignore)\w*|\bt\.Skip\w*\(|#\[ignore\b|\bmarkTestSkipped\b|\bXCTSkip\b|^\s*x(?:it|describe)\b/gm),
    only: count(/^\s*f(?:it|describe)\b/gm)
  };
}

const fewer = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"} fewer`;
/** What the later version of a test file no longer asks for. Empty when it asks for as much or more. */
export function weakerChecks(before: string, after: string, style?: Masking): string[] {
  const [old, now] = [before, after].map(content => style ? readText(content, style) : readScript(content));
  const exact = (checks: Checks) => Math.max(0, checks.assertions - checks.loose);
  return [
    ...(now.tests < old.tests ? [fewer(old.tests - now.tests, "test")] : []),
    ...(now.assertions < old.assertions ? [fewer(old.assertions - now.assertions, "assertion")]
      : exact(now) < exact(old) && now.loose > old.loose ? [`${exact(old) - exact(now)} exact assertion${exact(old) - exact(now) === 1 ? " is" : "s are"} now loose`] : []),
    ...(now.skipped > old.skipped ? [`${now.skipped - old.skipped} more skipped`] : []),
    ...(now.only > old.only ? ["the others in its file no longer run, because one is marked as the only one"] : [])
  ];
}
