// Kleine Pixel-Tiere. Jedes Tier besteht aus Ebenen (Zeichen-Raster);
// "." ist durchsichtig. Ebenen mit Klassen werden per CSS animiert:
//   bob   = wippt 1 Pixel auf und ab
//   blink = blinzelt ab und zu
//   fa/fb = zwei Bilder, die sich abwechseln (Flügel, Kiemen)

export const DUCK = {
  name: 'duck',
  w: 16, h: 15,
  pal: { o: '#5b3a12', y: '#ffd54a', l: '#fff1a8', w: '#f0b429', b: '#ff8f3a', e: '#2b1a08', c: '#ff9db0' },
  layers: [
    { cls: 'bob', rows: [
      '....oooo........',
      '...oyyyyo.......',
      '..oylyyyyo......',
      '..oyeyyyyo......',
      'oobcyyyyyo......',
      'obbbyyyyyo....oo',
      '.oooyyyyyyooooyo',
      '..oyyyyyyyyyyyyo',
      '.oyyyyyyyyyyyyyo',
      '.oyyyyyyyyyyyyyo',
      '.oylyyyyyyyyyyo.',
      '..oyllyyyyyyyo..',
      '...ooooooooooo..',
    ] },
    { cls: 'bob blink', rows: ['', '', '', '....y'] },
    { cls: 'bob fa', rows: ['', '', '', '', '', '', '', '', '.......owwwwo', '.......owwwwo', '........oooo'] },
    { cls: 'bob fb', rows: ['', '', '', '', '', '', '', '.......owwwwo', '.......owwwwo', '........oooo'] },
    { rows: ['', '', '', '', '', '', '', '', '', '', '', '', '', '.....bb...bb....', '....bbb..bbb....'] },
  ],
};

export const BEAR = {
  name: 'bear',
  w: 16, h: 18,
  pal: { o: '#4a2c17', b: '#c98a4f', d: '#a96d3b', l: '#f3d9b1', t: '#e7bd8a', p: '#f2a0a8', e: '#1f120a', n: '#4a2c17', r: '#e0505a', k: '#b93a44' },
  layers: [
    // Körper zuerst, Kopf darüber; der ganze Teddy wippt
    { cls: 'bob', rows: [
      '', '', '', '', '', '', '', '', '', '',
      '...oorrkkrroo...',
      '.obbbrbbbbrbbbo.',
      'obbobllllllbobbo',
      'obbobllllllbobbo',
      '.ooobllllllbooo.',
      'obbbobbbbbbobbbo',
      'otttoooooooottto',
      '.ooo........ooo.',
    ] },
    { cls: 'bob', rows: [
      '.oo..........oo.',
      'obbo.oooooo.obbo',
      'ollbobbbbbbobllo',
      'obbbbbbbbbbbbbbo',
      '.obbbbbbbbbbbbo.',
      '.obbebbbbbbebbo.',
      '.obbebbllbbebbo.',
      '.obpbbllllbbpbo.',
      '.obbbllnnllbbbo.',
      '..obbbllllbbbo..',
    ] },
    { cls: 'bob blink', rows: ['', '', '', '', '', '....b......b'] },
  ],
};

// Axolotl (frontal, rund)
const AXO_PINK = { o: '#a8456f', k: '#f7bad1', l: '#fde3ee', d: '#ec7fa8', g: '#a8456f', e: '#2a1320', w: '#ffffff', c: '#ff8fb4', m: '#8f3560' };

// B: rund und süß mit großen Augen
export const AXO_B = {
  name: 'axo', w: 22, h: 13, pal: AXO_PINK,
  layers: [
    { cls: 'bob fa', rows: [
      '',
      'dd..................dd',
      '.dd................dd.',
      'ddd................ddd',
      '.dd................dd.',
      'ddd................ddd',
      '.d..................d.',
    ] },
    { cls: 'bob fb', rows: [
      'dd..................dd',
      '.dd................dd.',
      'ddd................ddd',
      '.dd................dd.',
      'ddd................ddd',
      '.d..................d.',
    ] },
    { cls: 'bob', rows: [
      '.......oooooooo.......',
      '.....ookkkkkkkkoo.....',
      '....okkkkkkkkkkkko....',
      '...okkkkkkkkkkkkkko...',
      '...okkwekkkkkkwekko...',
      '...okkeekkkkkkeekko...',
      '...occkkkmkkmkkkcco...',
      '....okkkkkmmkkkkko....',
      '.....ookkkkkkkkoo.....',
      '......okkllllkko......',
      '.....okkllllllkko.....',
      '....ookkllllllkkoo....',
      '....oo.oooooooo.oo....',
    ] },
    { cls: 'bob blink', rows: ['', '', '', '', '......kk......kk', '......oo......oo'] },
  ],
};

export const AXOLOTL = AXO_B;

function rects(rows, pal) {
  let out = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const c = row[x];
      if (!pal[c]) { x++; continue; }
      let x2 = x;
      while (row[x2] === c) x2++;
      out += `<rect x="${x}" y="${y}" width="${x2 - x}" height="1" fill="${pal[c]}"/>`;
      x = x2;
    }
  });
  return out;
}

// Gibt ein <svg> zurück. cls = zusätzliche CSS-Klasse (Größe/Position), delay = Animationsversatz in s
export function sprite(def, cls = '', delay = 0) {
  const body = def.layers.map((l) => {
    let g = rects(l.rows, def.pal);
    for (const c of (l.cls || '').split(' ').filter(Boolean).reverse()) g = `<g class="${c}">${g}</g>`;
    return g;
  }).join('');
  return `<svg class="px px-${def.name} ${cls}" viewBox="0 0 ${def.w} ${def.h}" style="--d:${-delay}s" aria-hidden="true" shape-rendering="crispEdges">${body}</svg>`;
}
