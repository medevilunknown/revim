// Keeps things that look like credentials out of anything that leaves the code.
const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, /\bgithub_pat_\w{40,}\b/g, /\bsk-[A-Za-z0-9_-]{20,}/g, /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAIza[\w-]{30,}/g, /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, /(?<=:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/g,
];
const LABEL = /\b(password|passwd|secret|token|api[_-]?key)\s*[=:]\s*["']?/gi, VALUE = /[^\s"',;]{8,}/y;
/**
 * What stands behind such a label. Labels are walked forwards, also those inside a value that was found: a pattern that
 * looks back from every position took minutes on a long row of spaces, and one that takes label and value together misses some.
 */
function labelled(text: string): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  let done = 0;
  LABEL.lastIndex = 0;
  for (let match = LABEL.exec(text); match; match = LABEL.exec(text)) {
    const start = VALUE.lastIndex = match.index + match[0].length;
    LABEL.lastIndex = match.index + match[1].length;
    if (start >= done && VALUE.test(text)) { done = VALUE.lastIndex; found.push([start, done]); }
  }
  return found;
}
/** Blanks out text shaped like a credential. It is a safety net, not a guarantee. */
export function redact(text: string): { text: string; count: number } {
  let count = 0;
  for (const pattern of SECRETS) text = text.replace(pattern, () => { count += 1; return "[removed]"; });
  const values = labelled(text);
  if (values.length) { count += values.length; text = values.map(([start], at) => `${text.slice(at ? values[at - 1][1] : 0, start)}[removed]`).join("") + text.slice(values[values.length - 1][1]); }
  return { text, count };
}
