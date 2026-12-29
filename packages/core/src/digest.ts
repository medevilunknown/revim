// SHA-256 for places that run in a web page too, where the built-in one cannot be asked without waiting.
const primes = (count: number): number[] => { const found: number[] = []; for (let next = 2; found.length < count; next += 1) if (found.every(item => next % item)) found.push(next); return found; };
const fraction = (value: number): number => (value - Math.floor(value)) * 0x100000000 | 0;
const START = primes(8).map(item => fraction(Math.sqrt(item))), ROUNDS = primes(64).map(item => fraction(Math.cbrt(item)));
const turn = (value: number, by: number): number => value >>> by | value << 32 - by;

/** Hexadecimal SHA-256 of a text as UTF-8. */
export function sha256(text: string): string {
  const bytes = new TextEncoder().encode(text), size = (bytes.length + 9 + 63 >> 6) << 6, block = new DataView(new ArrayBuffer(size)), state = [...START], words = new Int32Array(64);
  new Uint8Array(block.buffer).set(bytes);
  block.setUint8(bytes.length, 0x80);
  block.setUint32(size - 8, Math.floor(bytes.length / 0x20000000)); block.setUint32(size - 4, bytes.length * 8 >>> 0);
  for (let at = 0; at < size; at += 64) {
    for (let i = 0; i < 64; i += 1) {
      if (i < 16) { words[i] = block.getInt32(at + i * 4); continue; }
      const a = words[i - 15], b = words[i - 2];
      words[i] = words[i - 16] + (turn(a, 7) ^ turn(a, 18) ^ a >>> 3) + words[i - 7] + (turn(b, 17) ^ turn(b, 19) ^ b >>> 10) | 0;
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 64; i += 1) {
      const one = h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + (e & f ^ ~e & g) + ROUNDS[i] + words[i] | 0, two = (turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + (a & b ^ a & c ^ b & c) | 0;
      [h, g, f, e, d, c, b, a] = [g, f, e, d + one | 0, c, b, a, one + two | 0];
    }
    [a, b, c, d, e, f, g, h].forEach((value, i) => { state[i] = state[i] + value | 0; });
  }
  return state.map(value => (value >>> 0).toString(16).padStart(8, "0")).join("");
}
