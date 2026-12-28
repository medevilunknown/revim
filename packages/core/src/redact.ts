// Keeps things that look like credentials out of anything that leaves the code.
const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, /\bgithub_pat_\w{40,}\b/g, /\bsk-[A-Za-z0-9_-]{20,}/g, /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAIza[\w-]{30,}/g, /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, /(?<=:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/g,
  /(?<=\b(?:password|passwd|secret|token|api[_-]?key)\s*[=:]\s*["']?)[^\s"',;]{8,}/gi
];
/** Blanks out text shaped like a credential. It is a safety net, not a guarantee. */
export function redact(text: string): { text: string; count: number } {
  let count = 0;
  for (const pattern of SECRETS) text = text.replace(pattern, () => { count += 1; return "[removed]"; });
  return { text, count };
}
