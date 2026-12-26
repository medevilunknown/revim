// Monoline rounded capitals and lowercase used by the lockups, so no logo depends on an installed font.
// Each glyph: [advance, path] on a 0 (cap height) to 20 (baseline) grid; x-height starts at 7.
const L = {
  A: [16, 'M1 20L8 0L15 20M3.6 13L12.4 13'], C: [16, 'M15 4A9 10 0 1 0 15 16'], D: [16, 'M1 0L6 0A10 10 0 0 1 6 20L1 20Z'],
  E: [13, 'M12 0L1 0L1 20L12 20M1 10L10 10'], G: [17, 'M15 4A9 10 0 1 0 16 13L16 11L10 11'], I: [2, 'M1 0L1 20'], L: [12, 'M1 0L1 20L11 20'],
  M: [18, 'M1 20L1 0L9 13L17 0L17 20'], N: [15, 'M1 20L1 0L14 20L14 0'], O: [20, 'M10 0A9 10 0 1 0 10 20A9 10 0 1 0 10 0Z'],
  R: [14, 'M1 20L1 0L7 0A5.6 5.6 0 0 1 7 11.2L1 11.2M7 11.2L13 20'], S: [13, 'M12 3C10 -0.6 2 -1 1.4 5C1 10.6 12 8.6 12 14.6C12 21 3 21.4 1 16.6'],
  T: [14, 'M0 0L14 0M7 0L7 20'], U: [15, 'M1 0L1 13A6.5 7 0 0 0 14 13L14 0'], V: [16, 'M1 0L8 20L15 0'],
  a: [12, 'M11 7L11 20M11 13.5A5 6.5 0 1 0 11 13.6'], b: [12, 'M1 0L1 20M1 13.5A5 6.5 0 1 1 1 13.6'], d: [12, 'M11 0L11 20M11 13.5A5 6.5 0 1 0 11 13.6'],
  e: [12, 'M1 13.4L11 13.4A5 6.4 0 1 0 9.6 18.2'], h: [11, 'M1 0L1 20M1 12A4.5 5 0 0 1 10 12L10 20'], i: [2, 'M1 7.4L1 20M1 1.6L1 1.7'], l: [2, 'M1 0L1 20'],
  o: [12, 'M6 7A5 6.5 0 1 0 6 20A5 6.5 0 1 0 6 7Z'], r: [7, 'M1 7L1 20M1 12C1.4 8 4 6.6 6.6 7.2'], s: [9, 'M8 9C6.4 6.4 1.6 6.4 1.2 10C1.2 13.8 8.2 12.6 8.2 16.6C8.2 20.6 2.4 21 0.8 18'],
  t: [8, 'M3 2L3 16.6Q3 20 7 19.8M0 7L7 7'], u: [11, 'M1 7L1 15A4.5 5 0 0 0 10 15M10 7L10 20'], w: [16, 'M1 7L4.8 20L8 9L11.2 20L15 7'], y: [11, 'M1 7L5.8 19M10 7L5.8 19Q4 25 0.6 25.4'],
  '.': [2, 'M1 19.6L1 19.7'], ' ': [6, '']
};

export function lettering(text, { x = 0, y = 0, size = 20, tracking = 3, color = 'currentColor', weight = 2.4 } = {}) {
  const scale = size / 20;
  let cursor = 0;
  const paths = [...text].map(char => {
    const glyph = L[char];
    if (!glyph) throw new Error(`No lettering for "${char}"`);
    const part = glyph[1] ? `<path transform="translate(${cursor.toFixed(1)} 0)" d="${glyph[1]}"/>` : '';
    cursor += glyph[0] + tracking;
    return part;
  }).join('');
  return { width: (cursor - tracking) * scale, svg: `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="${color}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>` };
}
