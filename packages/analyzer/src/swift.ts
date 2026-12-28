import { lineCounter, mask, purposeSentence, tableCalls, withFingerprints, type LanguageAdapter, type Masking } from "./facts.js";

const STYLE: Masking = { line: ["//"], block: ["/*", "*/"], quotes: ['"'], triple: ['"""'] };
const TYPE = /^(?:@\w+(?:\([^)\n]*\))?\s+)*(?:(?:public|open|internal|package|final|indirect|nonisolated)[ \t]+)*(?:class|struct|enum|protocol|actor)[ \t]+(?!func\b|var\b)(\w+)/gm;
const FUNCTION = /^(?:@\w+(?:\([^)\n]*\))?\s+)*(?:(?:public|internal|package)[ \t]+)*func[ \t]+(\w+)/gm;

/** Swift, read as text. Files of one module use each other without an import, so only imported modules become links. */
export const swift: LanguageAdapter = {
  id: "swift", name: "Swift", style: STYLE, extensions: [".swift"],
  inspect(_file, content) {
    const code = mask(content, STYLE), lineAt = lineCounter(content);
    const imports = [...code.matchAll(/^(?:@\w+[ \t]+)*(?:public[ \t]+|internal[ \t]+)?import[ \t]+(?:(?:class|struct|enum|protocol|func|var|let|typealias)[ \t]+)?(\w+)/gm)].map(match => ({ specifier: match[1], line: lineAt(match.index) }));
    const types = [...code.matchAll(TYPE)].map(match => ({ name: match[1], line: lineAt(match.index), offset: match.index }));
    const comment = types[0] && /((?:^\/\/\/[^\n]*\n)+)(?:@[^\n]*\n)*$/m.exec(content.slice(0, types[0].offset));
    const text = comment && purposeSentence(comment[1]);
    const names = new Map([...content.matchAll(/\blet\s+(\w+)(?:\s*:\s*String)?\s*=\s*(")([\w.]+)\2/g)].map(match => [match[1], match[3]]));
    const dataAccess = tableCalls(content, code, lineAt, names);
    return withFingerprints({
      imports, reexports: [], symbols: [...types.map(({ name, line }) => ({ name, line })), ...[...code.matchAll(FUNCTION)].map(match => ({ name: match[1], line: lineAt(match.index) }))],
      ...(dataAccess.length ? { dataAccess } : {}), ...(text ? { documentation: { text, line: lineAt(comment!.index) } } : {})
    }, content, STYLE);
  },
  prepare: ({ paths }) => {
    const own = new Set([...paths].flatMap(file => file.endsWith(".swift") ? /(?:^|\/)Sources\/(\w+)\//.exec(file)?.slice(1) ?? [] : []));
    return (_importer, { specifier }) => own.has(specifier) ? "skip" : [{ external: `swift:${specifier}`, title: specifier, summary: "Swift module." }];
  }
};
