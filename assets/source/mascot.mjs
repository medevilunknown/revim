// Revim mascot as layered, editable vector parts.
// Coordinates are those of assets/references/file-badge.png cropped at (370,110),
// so the drawing can be overlaid on the supplied artwork to check its anatomy.
// Poses follow the "Mascot variations" row of assets/references/brand-sheet.png.
export const PALETTE = {
  ink: '#19191A', fur: '#FD8232', stripe: '#C44001', eye: '#5EC339', muzzle: '#FCF6F2',
  box: '#E39F5C', boxDark: '#C47B3B', boxShade: '#C57E3E', flap: '#F1B068', backFlap: '#E5A25D',
  tape: '#FCBB5C', ray: '#FD7B00', cream: '#FFF1DC', steel: '#A9ABB3', steelDark: '#6F727C', charcoal: '#33353F', bulb: '#FFD34D'
};
const P = PALETTE;
const outline = (width = 12) => `stroke="${P.ink}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
const line = (d, width = 6, color = P.ink) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d, fill, width = 12) => `<path d="${d}" fill="${fill}" ${width ? outline(width) : ''}/>`;

const backFlaps = shape('M70 314L176 300L170 436L127 436Z', P.backFlap) + shape('M536 329L628 347L580 440L536 440Z', P.backFlap);

const HEAD = 'M156 452C164 400 172 360 184 316L231 151L297 242Q362 232 428 249L515 193C528 270 538 360 545 452Z';
// Head without the left/right box, shared by every pose.
function head({ eyes = 'open', whiskers = true, look = 0 } = {}) {
  const left = { x: 253, y: 344, r: 67 };
  const right = { x: 434, y: 364, r: 72 };
  const ball = eye => `<circle cx="${eye.x}" cy="${eye.y}" r="${eye.r}" fill="${P.eye}" ${outline(8)}/>`;
  let face;
  if (eyes === 'open') {
    const pupil = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="12" ry="31" transform="rotate(3 ${x} ${y})" fill="${P.ink}"/>`;
    face = ball(left) + ball(right) + pupil(219 + look, 344) + pupil(391 + look, 363);
  } else if (eyes === 'down') {
    // Looking down at the laptop: lids lowered over the same oversized eyes.
    face = ball(left) + ball(right) + line('M212 352Q250 366 290 350', 9) + line('M394 372Q432 386 474 368', 9);
  } else if (eyes === 'closed') {
    face = line('M196 352Q252 388 304 352', 10) + line('M382 368Q436 404 492 366', 10);
  } else {
    face = line('M196 366Q250 296 306 366', 11) + line('M378 382Q434 310 494 380', 11);
  }
  const marks = whiskers
    ? line('M126 362Q158 364 181 382') + line('M127 401Q156 393 185 402') + line('M569 392Q538 389 506 405') + line('M560 425Q530 418 500 424')
    : '';
  return shape(HEAD, P.fur)
    + `<path d="M343 344C332 372 322 398 292 412C270 422 256 434 246 450L452 450C438 438 408 428 386 404C364 384 354 366 343 344Z" fill="${P.muzzle}"/>`
    + `<path d="M321 246C317 270 321 290 333 305C341 288 342 264 341 244Z" fill="${P.stripe}"/><path d="M367 246C358 268 354 288 357 306C373 292 383 270 388 249Z" fill="${P.stripe}"/>`
    + line('M229 234L254 242L223 257') + line('M494 233L464 263L497 271') + line('M465 263L486 250', 5)
    + face
    + `<path d="M323 397L350 397L337 410Z" fill="${P.ink}" ${outline(5)}/>` + line('M336 410L335 430', 5)
    + marks;
}

const body = '<g>'
  + `<path d="M127 520L131 626Q132 632 140 633L430 658L430 465Z" fill="${P.box}"/><path d="M430 465L430 658L553 630Q558 628 558 622L563 520Z" fill="${P.boxDark}"/>`
  + `<path d="M127 520L129 566L384 592Q402 594 410 574L430 480Z" fill="${P.boxShade}"/><path d="M430 480L470 556L561 572L563 520Z" fill="#AE6529"/>`
  + `<path d="M220 536L281 542L281 607L219 602Z" fill="${P.tape}"/>`
  + `<path d="M127 520L131 626Q132 632 140 633L430 658L553 630Q558 628 558 622L563 520" fill="none" ${outline()}/>`
  + line('M430 480L430 652', 4, '#8F5520')
  + '</g>';
const frontFlaps = shape('M128 437L429 459L387 552L68 512Z', P.flap) + shape('M429 459L577 444L622 523L473 547Z', P.flap);
const box = body + frontFlaps;

const rays = line('M171 110L180 146', 27, P.ray) + line('M106 152L140 180', 27, P.ray) + line('M89 230L125 233', 25, P.ray);

const magnifier = `<g>${line('M214 446L112 566', 44)}${line('M214 446L112 566', 26, P.steelDark)}`
  + `<circle cx="258" cy="372" r="104" fill="${P.steelDark}" ${outline(10)}/><circle cx="258" cy="372" r="80" fill="${P.muzzle}" ${outline(7)}/>`
  + `<circle cx="258" cy="372" r="68" fill="${P.eye}"/><ellipse cx="286" cy="372" rx="15" ry="38" fill="${P.ink}"/>`
  + `${line('M210 344Q222 322 244 316', 9, '#D9F5CC')}</g>`
  + `<path d="M126 500Q168 476 196 512Q206 548 172 566Q132 578 112 546Q108 516 126 500Z" fill="${P.fur}" ${outline(9)}/>${line('M140 520L158 540M160 508L178 528', 5)}`;

const laptop = `<path d="M92 626L574 660L640 634L560 612Z" fill="${P.steelDark}" ${outline(10)}/>`
  + shape('M72 420Q70 406 84 407L424 424Q438 425 441 438L486 646L112 628Z', P.charcoal)
  + `<path d="M216 512L226 480L252 502Q272 497 292 504L322 486L328 524Q330 566 272 566Q214 562 216 512Z" fill="${P.steel}" ${outline(7)}/>`
  + `<path d="M500 586Q532 556 566 580Q580 606 556 624L506 626Q486 606 500 586Z" fill="${P.fur}" ${outline(9)}/>${line('M522 612L528 596M542 614L546 598', 5)}`;

const bulb = `<g>${line('M338 -118L338 -86M218 -72L240 -48M458 -72L436 -48M186 28L216 28M490 28L460 28', 11, P.bulb)}`
  + `<path d="M306 118C304 92 268 76 268 26C268 -18 300 -48 338 -48C376 -48 408 -18 408 26C408 76 372 92 370 118Z" fill="${P.bulb}" ${outline(9)}/>`
  + `${line('M324 112L318 40L338 54L358 40L352 112', 6, '#A86B00')}`
  + `<path d="M306 122L370 122L366 152Q338 170 310 152Z" fill="${P.steel}" ${outline(9)}/>${line('M308 138L368 138', 5)}</g>`;

const goggles = `<path d="M158 330Q148 262 196 214Q340 160 512 218Q556 262 546 330Q350 262 158 330Z" fill="${P.charcoal}" ${outline(11)}/>`
  + [[262, 232], [442, 238]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="80" ry="58" fill="${P.charcoal}" ${outline(11)}/><ellipse cx="${x}" cy="${y}" rx="54" ry="36" fill="${P.steelDark}" ${outline(6)}/><path d="M${x - 38} ${y + 6}Q${x - 30} ${y - 26} ${x + 12} ${y - 28}L${x - 14} ${y + 26}Q${x - 32} ${y + 22} ${x - 38} ${y + 6}Z" fill="#D8DBE4"/>`).join('');

const wrench = `<g transform="translate(560 470) rotate(28)"><path d="M-22 128L-22 -70Q-66 -94 -60 -150Q-56 -184 -26 -200L-26 -142L26 -142L26 -200Q56 -184 60 -150Q66 -94 22 -70L22 128Q0 154 -22 128Z" fill="${P.steel}" ${outline(11)}/>${line('M-4 -56L-4 104', 6, '#D3D5DC')}</g>`
  + `<path d="M502 540Q518 496 566 508Q600 528 588 566Q568 604 524 590Q494 574 502 540Z" fill="${P.fur}" ${outline(9)}/>${line('M520 530L552 542M514 556L546 566', 5)}`;

const zed = (x, y, s) => `<path d="M${x} ${y}L${x + s} ${y}L${x} ${y + s}L${x + s} ${y + s}" fill="none" stroke="${P.cream}" stroke-width="${s / 3.4}" stroke-linecap="round" stroke-linejoin="round"/>`;
const sparkle = (x, y, r) => `<path d="M${x} ${y - r}Q${x + r * 0.22} ${y - r * 0.22} ${x + r} ${y}Q${x + r * 0.22} ${y + r * 0.22} ${x} ${y + r}Q${x - r * 0.22} ${y + r * 0.22} ${x - r} ${y}Q${x - r * 0.22} ${y - r * 0.22} ${x} ${y - r}Z" fill="${P.ray}" stroke="${P.ray}" stroke-width="8" stroke-linejoin="round"/>`;

export const MASCOT_STATES = {
  welcome: { label: 'Revim cat looking out of its box', use: 'Welcome and empty document', reference: 'Logo pose', viewBox: '40 80 620 600', art: rays + backFlaps + head() + box },
  indexing: { label: 'Revim cat inspecting with a magnifying glass', use: 'Analysis in progress', reference: 'Mascot variation 1', viewBox: '40 80 620 600', art: backFlaps + head({ look: 60 }) + box + magnifier },
  working: { label: 'Revim cat working on a laptop', use: 'Live synchronisation and agent activity', reference: 'Mascot variation 2', viewBox: '40 80 620 600', art: backFlaps + head({ eyes: 'down' }) + box + laptop },
  idle: { label: 'Revim cat asleep in its box', use: 'Live analysis paused', reference: 'Mascot variation 3', viewBox: '40 80 620 600', art: zed(530, 170, 34) + zed(588, 104, 46) + backFlaps + `<g transform="translate(0 34)">${head({ eyes: 'closed' })}</g>` + box },
  explaining: { label: 'Revim cat with an idea', use: 'Visual explanation', reference: 'Mascot variation 4', viewBox: '-20 -140 740 820', art: bulb + backFlaps + head() + box },
  repair: { label: 'Revim cat with goggles and a wrench', use: 'Invalid document or failed analysis', reference: 'Mascot variation 5', viewBox: '40 80 660 600', art: backFlaps + head({ look: 60 }) + goggles + box + wrench },
  success: { label: 'Revim cat pleased with the result', use: 'Analysis complete', reference: 'New pose; not in the supplied sheet', viewBox: '40 80 620 600', art: sparkle(150, 170, 40) + sparkle(96, 262, 24) + sparkle(590, 190, 30) + backFlaps + head({ eyes: 'happy' }) + box }
};

export function mascotSvg(state) {
  const { label, viewBox, art } = MASCOT_STATES[state];
  const [, , width, height] = viewBox.split(' ').map(Number);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}" role="img"><title>${label}</title>${art}</svg>\n`;
}
