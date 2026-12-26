// The .revim glyph: two ears, an open cat-head contour and three connected graph nodes.
// Geometry follows assets/references/glyph-grey.png. The inner-ear marks of that
// reference are omitted because they close up below 32px.
export const GLYPH = {
  viewBox: '0 0 24 24',
  strokeWidth: 1.7,
  head: 'M1.9 16.4C1.7 14.4 2.1 12.8 3.1 11.3C2.8 8.4 3.1 5.7 4 3.2C5.9 3.8 7.5 5.2 8.7 7.2Q12 6.2 15.3 7.2C16.5 5.2 18.1 3.8 20 3.2C20.9 5.7 21.2 8.4 20.9 11.3C21.9 12.8 22.3 14.4 22.1 16.4',
  links: 'M10.5 13.9L8 17M13.5 13.9L16 17',
  nodes: [[12, 12.3], [6.7, 18.7], [17.3, 18.7]],
  radius: 2.1
};

export const GLYPH_VARIANTS = {
  dark: { color: '#F97316', use: 'File icon on dark themes' },
  light: { color: '#B45309', use: 'File icon on light themes' },
  grey: { color: '#A1A1AA', use: 'Monochrome reference and disabled states' },
  activity: { color: 'currentColor', use: 'Activity Bar mask; VS Code supplies the colour' }
};

export function glyphBody() {
  const rings = GLYPH.nodes.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${GLYPH.radius}"/>`).join('');
  return `<path d="${GLYPH.head}"/><path d="${GLYPH.links}"/>${rings}`;
}

export function glyphSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${GLYPH.viewBox}" width="24" height="24" fill="none" stroke="${color}" stroke-width="${GLYPH.strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${glyphBody()}</svg>\n`;
}
