/**
 * Genera íconos, manifest PWA e imagen Open Graph a partir de SVG.
 * Requiere public/micro/routes.json (corre antes `npm run data`).
 *
 *   npm run assets
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { decodePolyline } from '../src/micro/game/polyline';
import type { LatLng, RoutesFile } from '../src/micro/types';
import { GAMES, HUB } from '../src/shared/config';

const PUB = resolve('public');

// ---------- Ícono de La Once: marraqueta vista desde arriba (tres trazos negros) ----------
const MARRAQUETA = `<path d="M32 19 C41 12 58 15 60 26 C61 29.5 59.5 31 58.5 32 C60 33.5 61 36 60 39 C57 49 41 51 32 45.5 C23 51 7 49 4 39 C3 36 4 33.5 5.5 32 C4.5 31 3 29.5 4 26 C6 15 23 12 32 19 Z" fill="#E3A63F" stroke="#17191B" stroke-width="3.6" stroke-linejoin="round"/><path d="M9 32.5 C22 29.5 42 29.5 55 32.5" fill="none" stroke="#17191B" stroke-width="3.6" stroke-linecap="round"/><path d="M32 21.5 C30.8 27 30.8 37 32 43" fill="none" stroke="#17191B" stroke-width="3.6" stroke-linecap="round"/>`;
const icon = (opts: { padded?: boolean } = {}) => {
  // padded = versión "maskable" / apple-touch: fondo papel y la marraqueta en el 70% central
  if (!opts.padded) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${MARRAQUETA}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#F4F1EA"/>
  <g transform="translate(9.6 9.6) scale(0.7)">${MARRAQUETA}</g>
</svg>`;
};

async function png(svg: string, size: number, file: string) {
  await sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(resolve(PUB, file));
}

// ---------- Imagen OG ----------
function ogSvg(data: RoutesFile): string {
  const W = 1200;
  const H = 630;
  const routes = data.routes.map((r) => ({ r, pts: decodePolyline(r.shape) }));

  // Encuadre: zona urbana de Santiago
  const box = { minLat: -33.65, maxLat: -33.3, minLng: -70.85, maxLng: -70.5 };
  const mapX = 600;
  const mapY = 15;
  const mapW = 585;
  const mapH = 600;
  const kx = Math.cos((-33.45 * Math.PI) / 180);
  const spanX = (box.maxLng - box.minLng) * kx;
  const spanY = box.maxLat - box.minLat;
  const scale = Math.min(mapW / spanX, mapH / spanY);
  const offX = mapX + (mapW - spanX * scale) / 2;
  const offY = mapY + (mapH - spanY * scale) / 2;
  const proj = ([lat, lng]: LatLng) =>
    `${(offX + (lng - box.minLng) * kx * scale).toFixed(1)},${(offY + (box.maxLat - lat) * scale).toFixed(1)}`;
  const path = (pts: LatLng[]) => 'M' + pts.map(proj).join('L');

  // Destacamos un servicio NO elegible (nunca será respuesta): sin spoilers.
  const hero =
    routes
      .filter((x) => !x.r.elegible)
      .sort((a, b) => b.r.largoKm - a.r.largoKm)
      .find((x) => x.r.largoKm < 40) ?? routes[0];

  const network = routes
    .map((x) => `<path d="${path(x.pts)}"/>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <clipPath id="mapclip"><rect x="${mapX}" y="${mapY}" width="${mapW}" height="${mapH}" rx="28"/></clipPath>
    <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r="1.3" fill="#2a2f2f"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="#121414"/>
  <g clip-path="url(#mapclip)">
    <rect x="${mapX}" y="${mapY}" width="${mapW}" height="${mapH}" fill="#171a1a"/>
    <rect x="${mapX}" y="${mapY}" width="${mapW}" height="${mapH}" fill="url(#dots)"/>
    <g fill="none" stroke="#3b4141" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.8">${network}</g>
    <path d="${path(hero.pts)}" fill="none" stroke="#0d0f0f" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${path(hero.pts)}" fill="none" stroke="#6AAA64" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <rect x="${mapX}" y="${mapY}" width="${mapW}" height="${mapH}" rx="28" fill="none" stroke="#2c3131" stroke-width="2"/>

  <g transform="translate(70 150) scale(1.9)">
    <rect x="2" y="2" width="60" height="60" rx="14" fill="#6AAA64"/>
    <rect x="14" y="11" width="36" height="38" rx="8" fill="#fff"/>
    <rect x="18" y="15" width="28" height="4" rx="2" fill="#C9B458"/>
    <rect x="18" y="22" width="28" height="13" rx="3" fill="#1d2b2a"/>
    <circle cx="22" cy="42" r="3" fill="#C9B458"/>
    <circle cx="42" cy="42" r="3" fill="#C9B458"/>
    <rect x="17" y="49" width="7" height="6" rx="2" fill="#1d2b2a"/>
    <rect x="40" y="49" width="7" height="6" rx="2" fill="#1d2b2a"/>
  </g>
  <g font-family="Inter, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif" fill="#ececeb">
    <text x="66" y="365" font-size="92" font-weight="800" letter-spacing="5">MICRODLE</text>
    <text x="70" y="425" font-size="38" font-weight="600" fill="#c9cdcd">Adivina la micro del día</text>
    <g transform="translate(70 470)">
      ${['#6AAA64', '#C9B458', '#787C7E']
        .map((c, i) => `<rect x="${i * 50}" y="0" width="42" height="42" rx="9" fill="${c}"/>`)
        .join('')}
      <text x="170" y="31" font-size="28" font-weight="700" fill="#a7acad">6 intentos · Santiago</text>
    </g>
    <text x="70" y="580" font-size="24" font-weight="600" fill="#7d8384">${HUB.domain}${GAMES.micro.path}</text>
  </g>
</svg>`;
}

// ---------- OG del hub y de Caro (estilo "Letrero") ----------
const INK = '#17191B', PAPER = '#F4F1EA', SURFACE = '#FFFDF8', SIGN = '#F2C230', CARO = '#E07A3F', MICRO = '#6AAA64';
const FONT = "Chivo, 'Arial Black', Arial, sans-serif";
const MONO = "'Chivo Mono', 'Courier New', monospace";

function hubOgSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <rect x="0" y="0" width="1200" height="72" fill="${SIGN}"/><rect x="0" y="72" width="1200" height="6" fill="${INK}"/>
  <text x="60" y="48" font-family="${MONO}" font-size="28" font-weight="700" fill="${INK}">UN JUEGO CHILENO AL DÍA</text>
  <text x="60" y="250" font-family="${FONT}" font-size="150" font-weight="900" fill="${INK}">${HUB.name}</text>
  <text x="64" y="320" font-family="${FONT}" font-size="40" fill="${INK}">Sin cuentas ni anuncios. Mañana hay otro.</text>
  <g transform="translate(60 380)">
    <rect width="500" height="190" rx="8" fill="${SURFACE}" stroke="${INK}" stroke-width="6"/>
    <rect width="170" height="190" rx="8" fill="${INK}"/><rect x="164" width="6" height="190" fill="${INK}"/>
    <text x="85" y="112" text-anchor="middle" font-family="${MONO}" font-size="64" font-weight="700" fill="${SIGN}">506</text>
    <text x="85" y="150" text-anchor="middle" font-family="${MONO}" font-size="22" font-weight="700" fill="${MICRO}">MICRO</text>
    <text x="200" y="90" font-family="${FONT}" font-size="40" font-weight="900" fill="${INK}">Microdle</text>
    <text x="200" y="135" font-family="${FONT}" font-size="26" fill="${INK}">¿Qué micro es?</text>
  </g>
  <g transform="translate(620 380)">
    <rect width="520" height="190" rx="8" fill="${SURFACE}" stroke="${INK}" stroke-width="6"/>
    <text x="30" y="52" font-family="${MONO}" font-size="22" font-weight="700" fill="${INK}">¿QUÉ SALE MÁS CARO?</text>
    <line x1="30" y1="72" x2="490" y2="72" stroke="${INK}" stroke-width="4" stroke-dasharray="12 10"/>
    <text x="30" y="150" font-family="${MONO}" font-size="64" font-weight="700" fill="${CARO}">$ ???</text>
  </g>
  <text x="60" y="610" font-family="${MONO}" font-size="24" font-weight="700" fill="${INK}">${HUB.domain}</text>
</svg>`;
}

function caroOgSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <g transform="translate(60 60)">
    <text font-family="${FONT}" font-size="96" font-weight="900" fill="${INK}" y="90">¿Qué sale</text>
    <text font-family="${FONT}" font-size="96" font-weight="900" fill="${INK}" y="190">más caro?</text>
    <text font-family="${FONT}" font-size="36" fill="${INK}" y="260">Precios reales de Chile,</text>
    <text font-family="${FONT}" font-size="36" fill="${INK}" y="306">con su fuente. 10 al día.</text>
    <g transform="translate(0 370)">
      <rect width="280" height="96" rx="8" fill="${CARO}" stroke="${INK}" stroke-width="6"/>
      <text x="140" y="62" text-anchor="middle" font-family="${FONT}" font-size="34" font-weight="900" fill="${INK}">ESTE ←</text>
      <rect x="300" width="320" height="96" rx="8" fill="${SURFACE}" stroke="${INK}" stroke-width="6"/>
      <text x="460" y="62" text-anchor="middle" font-family="${FONT}" font-size="34" font-weight="900" fill="${INK}">O ESTE →</text>
    </g>
  </g>
  <g transform="translate(730 60)">
    <rect width="410" height="510" rx="8" fill="${SURFACE}" stroke="${INK}" stroke-width="6"/>
    <text x="30" y="60" font-family="${MONO}" font-size="24" font-weight="700" fill="${INK}">BOLETA N° 0001</text>
    <line x1="30" y1="84" x2="380" y2="84" stroke="${INK}" stroke-width="4" stroke-dasharray="12 10"/>
    <text x="30" y="150" font-family="${MONO}" font-size="30" fill="${INK}">✓ MÁS CARO</text>
    <text x="30" y="200" font-family="${MONO}" font-size="30" fill="${INK}">✓ MÁS BARATO</text>
    <text x="30" y="250" font-family="${MONO}" font-size="30" fill="${INK}">✗ MÁS CARO</text>
    <line x1="30" y1="300" x2="380" y2="300" stroke="${INK}" stroke-width="4" stroke-dasharray="12 10"/>
    <text x="30" y="380" font-family="${MONO}" font-size="30" font-weight="700" fill="${INK}">TOTAL</text>
    <text x="380" y="460" text-anchor="end" font-family="${MONO}" font-size="88" font-weight="700" fill="${CARO}">7/10</text>
  </g>
  <text x="60" y="610" font-family="${MONO}" font-size="24" font-weight="700" fill="${INK}">${HUB.domain}/caro</text>
</svg>`;
}

function cachaiOgSvg(): string {
  const OK = '#6AAA64';
  const NEAR = '#C9B458';
  const MISS = '#7B7F81';
  const rows: [string, string][][] = [
    [['P', MISS], ['O', MISS], ['L', MISS], ['O', MISS], ['L', MISS], ['O', MISS]],
    [['C', OK], ['H', NEAR], ['A', NEAR], ['N', MISS], ['T', MISS], ['A', NEAR]],
    [['C', OK], ['A', OK], ['C', OK], ['H', OK], ['A', OK], ['I', OK]],
  ];
  const tiles = rows
    .map((row, r) =>
      row
        .map(([ch, c], i) => `<g transform="translate(${i * 84} ${r * 84})"><rect width="74" height="74" rx="6" fill="${c}"/><text x="37" y="52" text-anchor="middle" font-family="${FONT}" font-size="44" font-weight="900" fill="${INK}">${ch}</text></g>`)
        .join(''),
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <text x="60" y="190" font-family="${FONT}" font-size="150" font-weight="900" fill="${INK}">Cachai</text>
  <text x="64" y="262" font-family="${FONT}" font-size="44" fill="${INK}">La palabra chilena del día.</text>
  <text x="64" y="318" font-family="${FONT}" font-size="34" fill="${INK}">Completo, pololo, cahuín, bacán… 6 intentos.</text>
  <g transform="translate(636 356)">${tiles}</g>
  <text x="60" y="610" font-family="${MONO}" font-size="24" font-weight="700" fill="${INK}">${HUB.domain}/cachai</text>
</svg>`;
}

function andenOgSvg(): string {
  const RED = '#D9534A';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <text x="60" y="190" font-family="${FONT}" font-size="150" font-weight="900" fill="${INK}">Andén</text>
  <text x="64" y="262" font-family="${FONT}" font-size="40" fill="${INK}">¿En qué estación de Metro estás?</text>
  <text x="64" y="318" font-family="${FONT}" font-size="30" fill="${INK}">Una foto muy de cerca que se va alejando.</text>
  <g transform="translate(60 370)">
    <rect width="520" height="110" rx="8" fill="${SURFACE}" stroke="${INK}" stroke-width="6"/>
    <text x="24" y="70" font-family="${FONT}" font-size="38" font-weight="900" fill="${INK}">Los Héroes</text>
    <text x="330" y="70" font-family="${MONO}" font-size="34" font-weight="700" fill="${INK}">2,4 km →</text>
  </g>
  <g transform="translate(880 60)">
    <rect width="260" height="260" rx="12" fill="${RED}" stroke="${INK}" stroke-width="8"/>
    <circle cx="130" cy="115" r="76" fill="none" stroke="${INK}" stroke-width="11"/>
    <text x="130" y="152" text-anchor="middle" font-family="${FONT}" font-size="104" font-weight="900" fill="${INK}">M</text>
    <text x="130" y="236" text-anchor="middle" font-family="${MONO}" font-size="40" font-weight="700" fill="${INK}">¿?</text>
  </g>
  <text x="60" y="610" font-family="${MONO}" font-size="24" font-weight="700" fill="${INK}">${HUB.domain}/anden</text>
</svg>`;
}

/** Tócate Una: etiqueta de disco burdeo y la franja de seis cortes con el primero sonando. */
function tocateOgSvg(): string {
  const BURDEO = '#8B2635', CREMA = '#FBF3EA';
  const cortes = [1, 2, 4, 7, 11, 16];
  const W = 700, x0 = 440, y0 = 380;
  const segs = cortes
    .map((c, i) => {
      const a = ((cortes[i - 1] ?? 0) / 16) * W, b = (c / 16) * W;
      return `<rect x="${x0 + a}" y="${y0}" width="${b - a}" height="70" fill="${i === 0 ? BURDEO : 'none'}" stroke="${INK}" stroke-width="4"/><text x="${x0 + b - 8}" y="${y0 + 106}" text-anchor="end" font-family="${MONO}" font-size="26" font-weight="700" fill="${INK}">${c} s</text>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <rect x="0" y="0" width="1200" height="72" fill="${SIGN}"/><rect x="0" y="72" width="1200" height="6" fill="${INK}"/>
  <text x="60" y="48" font-family="${MONO}" font-size="28" font-weight="700" fill="${INK}">${HUB.name.toUpperCase()} · TÓCATE UNA</text>
  <circle cx="230" cy="380" r="170" fill="${BURDEO}"/>
  <circle cx="230" cy="380" r="150" fill="none" stroke="${CREMA}" stroke-opacity=".45" stroke-width="3"/>
  <path d="M195 315 v130 l105 -65 z" fill="${CREMA}"/>
  <text x="440" y="200" font-family="${FONT}" font-size="64" font-weight="900" fill="${INK}">¿Sacas la canción</text>
  <text x="440" y="275" font-family="${FONT}" font-size="64" font-weight="900" fill="${INK}">chilena en <tspan fill="${BURDEO}">1 segundo</tspan>?</text>
  ${segs}
  <text x="60" y="610" font-family="${MONO}" font-size="24" font-weight="700" fill="${INK}">${HUB.domain}/tocateuna</text>
</svg>`;
}

function paineOgSvg(): string {
  const stops = [
    ['Santiago', 0],
    ['Temuco', 589],
    ['Puerto Montt', 892],
    ['Coyhaique', 1347],
    ['Torres del Paine', 1948],
  ] as const;
  const y = (km: number) => 70 + km * 0.25;
  const signs = stops
    .map(([n, km]) => `<g transform="translate(850 ${y(km)})"><rect x="0" y="-22" width="310" height="40" rx="5" fill="#1f7a3f" stroke="#fff" stroke-width="3"/><text x="155" y="5" text-anchor="middle" font-family="${FONT}" font-size="19" font-weight="800" fill="#fff">${n} · ${km.toLocaleString('es-CL')} km</text></g>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <text x="60" y="170" font-family="${FONT}" font-size="104" font-weight="900" fill="${INK}">Rumbo al</text>
  <text x="60" y="280" font-family="${FONT}" font-size="104" font-weight="900" fill="${INK}">Paine</text>
  <text x="64" y="350" font-family="${FONT}" font-size="32" fill="${INK}">Mientras más rara tu respuesta,</text>
  <text x="64" y="392" font-family="${FONT}" font-size="32" fill="${INK}">más al sur llega la micro.</text>
  <text x="64" y="470" font-family="${MONO}" font-size="26" font-weight="700" fill="${INK}">7 preguntas · 25 s · 1.948 km</text>
  <g>
    <rect x="640" y="0" width="560" height="630" fill="#2d6c9c"/>
    <path d="M700 0 Q680 200 720 400 Q740 520 730 630 L1200 630 L1200 0 Z" fill="#8fbf6a"/>
    <path d="M730 470 Q735 560 730 630 L1200 630 L1200 470 Z" fill="#cbbf8f"/>
    <path d="M780 0 Q750 200 790 400 Q810 520 790 560" fill="none" stroke="#3b3b3f" stroke-width="26" stroke-linecap="round"/>
    <path d="M780 0 Q750 200 790 400 Q810 520 790 560" fill="none" stroke="#f2c230" stroke-width="4" stroke-dasharray="16 14"/>
    <g transform="translate(752 240)"><rect width="44" height="88" rx="8" fill="#f2c230" stroke="#2a211b" stroke-width="4"/><rect x="6" y="70" width="32" height="12" rx="3" fill="#3d5a73"/></g>
    ${signs}
  </g>
  <text x="60" y="600" font-family="${MONO}" font-size="24" font-weight="700" fill="${INK}">${HUB.domain}/paine</text>
</svg>`;
}

async function main() {
  const data: RoutesFile = JSON.parse(readFileSync(resolve(PUB, 'micro/routes.json'), 'utf8'));

  const svgIcon = icon();
  writeFileSync(resolve(PUB, 'favicon.svg'), svgIcon);
  writeFileSync(resolve(PUB, 'icon.svg'), svgIcon);
  await png(svgIcon, 32, 'favicon-32.png');
  await png(svgIcon, 192, 'icon-192.png');
  await png(svgIcon, 512, 'icon-512.png');
  await png(icon({ padded: true }), 512, 'icon-maskable-512.png');
  await png(icon({ padded: true }), 180, 'apple-touch-icon.png');

  const og = ogSvg(data);
  await sharp(Buffer.from(og)).png({ compressionLevel: 9 }).toFile(resolve(PUB, 'micro/og.png'));
  await sharp(Buffer.from(hubOgSvg())).png({ compressionLevel: 9 }).toFile(resolve(PUB, 'og.png'));
  mkdirSync(resolve(PUB, 'caro'), { recursive: true });
  await sharp(Buffer.from(caroOgSvg())).png({ compressionLevel: 9 }).toFile(resolve(PUB, 'caro/og.png'));
  mkdirSync(resolve(PUB, 'cachai'), { recursive: true });
  await sharp(Buffer.from(cachaiOgSvg())).png({ compressionLevel: 9 }).toFile(resolve(PUB, 'cachai/og.png'));
  mkdirSync(resolve(PUB, 'anden'), { recursive: true });
  await sharp(Buffer.from(andenOgSvg())).png({ compressionLevel: 9 }).toFile(resolve(PUB, 'anden/og.png'));
  mkdirSync(resolve(PUB, 'paine'), { recursive: true });
  await sharp(Buffer.from(paineOgSvg())).png({ compressionLevel: 9 }).toFile(resolve(PUB, 'paine/og.png'));
  mkdirSync(resolve(PUB, 'tocateuna'), { recursive: true });
  await sharp(Buffer.from(tocateOgSvg())).png({ compressionLevel: 9 }).toFile(resolve(PUB, 'tocateuna/og.png'));

  const manifest = {
    name: HUB.name,
    short_name: HUB.name,
    description: HUB.description,
    lang: 'es-CL',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#F4F1EA',
    theme_color: '#F2C230',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
    shortcuts: [
      { name: GAMES.micro.title, url: `${GAMES.micro.path}/`, description: GAMES.micro.tagline },
      { name: GAMES.caro.title, url: `${GAMES.caro.path}/`, description: GAMES.caro.tagline },
      { name: GAMES.cachai.title, url: `${GAMES.cachai.path}/`, description: GAMES.cachai.tagline },
      { name: GAMES.anden.title, url: `${GAMES.anden.path}/`, description: GAMES.anden.tagline },
      { name: GAMES.completo.title, url: `${GAMES.completo.path}/`, description: GAMES.completo.tagline },
    ],
  };
  writeFileSync(resolve(PUB, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
  console.log('Íconos, manifest y og.png generados en public/');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
