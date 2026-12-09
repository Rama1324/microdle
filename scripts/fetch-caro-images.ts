/**
 * Descarga la imagen de cada ítem de ¿Qué sale más caro? desde Wikimedia Commons
 * (solo licencias libres o dominio público) y guarda su crédito.
 *
 *   npx tsx scripts/fetch-caro-images.ts            (descarga las que faltan o cambiaron)
 *   npx tsx scripts/fetch-caro-images.ts --force    (vuelve a descargar todas)
 *   npx tsx scripts/fetch-caro-images.ts --only a,b (solo esos ids)
 *
 * IMAGES: id del ítem → búsqueda en Commons, o "File:Título exacto".
 *   - "logo:" al inicio busca el logo (SVG/PNG) y el juego lo muestra sobre fondo blanco.
 *   - "#n" al final salta los n primeros resultados válidos (para no repetir foto).
 * Resultado: public/caro/img/<id>.webp y data/caro-images.json (créditos).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const UA = 'LaOnceBuild/1.0 (static site build script)';
const OUT_DIR = resolve('public/caro/img');
const CREDITS = resolve('data/caro-images.json');
const force = process.argv.includes('--force');
const onlyArg = process.argv[process.argv.indexOf('--only') + 1];
const only = process.argv.includes('--only') ? new Set(onlyArg.split(',')) : null;

export const IMAGES: Record<string, string> = {
  // Suscripciones: logos
  'netflix-estandar': 'logo:Netflix 2015 logo',
  'netflix-premium': 'logo:Netflix icon',
  'spotify-individual': 'logo:Spotify logo with text',
  'spotify-duo': 'logo:File:Spotify icon.svg',
  'disney-plus': 'logo:File:Disney+ logo.svg',
  'max-basico': 'logo:File:Max logo.svg',
  'game-pass-ultimate': 'logo:Xbox Game Pass logo',
  'apple-music': 'logo:Apple Music logo',
  'apple-tv': 'logo:Apple TV plus logo',
  'apple-one': 'logo:Apple logo black',
  'paramount-plus': 'logo:Paramount+ logo',
  'prime-video': 'logo:Amazon Prime Video logo',
  // Tecnología
  'nintendo-switch-2': 'Nintendo Switch 2 console',
  'xbox-series-s': 'Xbox Series S console',
  'jbl-flip': 'JBL Flip speaker',
  'ea-fc-ps5': 'logo:EA Sports FC logo',
  'ps5-digital': 'logo:File:PlayStation 5 logo and wordmark.svg',
  ipad: 'iPad 10th generation',
  'ipad-air': 'iPad Air 2020',
  'ipad-mini': 'iPad mini 6',
  // Eventos y panoramas
  fantasilandia: 'Fantasilandia Santiago',
  'teatro-municipal': 'File:Teatro Municipal, Santiago 20230521 01.jpg',
  'sky-costanera': 'Gran Torre Santiago Costanera Center',
  'buin-zoo': 'Buin Zoo Chile',
  // Transporte
  'metro-punta': 'File:Tren NS-2016 entrando a estación de Metro de Santiago.jpg',
  'metro-bajo': 'Metro de Santiago tren NS-74',
  'micro-adulto': 'Bus Red Movilidad Santiago',
  'pasaje-estudiante': 'bus Transantiago Santiago Chile',
  'tarjeta-bip': 'Tarjeta bip',
  'tarjeta-merval': 'tren Merval Viña del Mar',
  'tarjeta-tren-rancagua': 'Metrotren Rancagua EFE',
  // Educación, vivienda, deporte
  'arancel-medicina-uchile': 'Hospital Clínico Universidad de Chile',
  'matricula-uchile': 'Casa Central Universidad de Chile',
  'arriendo-pieza': 'File:Bedroom Make Over- Keep it simple - New Orleans.jpg',
  'gimnasio-smartfit': 'gym dumbbells',
  // Comida rápida
  'doggis-hotdog': 'completo italiano Chile',
  // Lo chileno nuevo: comida, fútbol, parques, trenes y despensa
  'completo-italiano-domino': 'Completo italiano',
  'as-italiano-domino': 'File:Barros Luco 20190525.jpg',
  'chorrillana-domino': 'Chorrillana',
  'sopaipillas-domino': 'Sopaipillas pebre',
  'empanada-lobos-de-ita': 'Empanada de pino',
  'empanada-don-guille': 'Empanadas de pino#2',
  'futbolito-la-pintana': 'Cancha de futbolito',
  'futbolito-penalolen': 'cancha de baby fútbol',
  'futbolito-puerto-varas': 'artificial turf five-a-side football pitch',
  'galeria-colo-colo-talca': 'Estadio Fiscal de Talca',
  'pacifico-colo-colo-talca': 'Estadio Fiscal de Talca#1',
  'galeria-u-coquimbo': 'Estadio El Teniente Rancagua',
  'marquesina-u-coquimbo': 'Estadio El Teniente#1',
  'entrada-conguillio': 'Parque Nacional Conguillío',
  'entrada-altos-de-lircay': 'Altos de Lircay',
  'entrada-rio-clarillo': 'Río Clarillo',
  'entrada-el-morado': 'El Morado glaciar',
  'entrada-torres-del-paine': 'Torres del Paine',
  'entrada-cueva-milodon': 'Cueva del Milodón',
  'entrada-pn-chiloe': 'Parque Nacional Chiloé',
  'tren-talca-constitucion': 'Buscarril Talca',
  'merval-puerto-vina': 'Tren Merval Viña del Mar',
  'merval-puerto-limache': 'Metro Valparaíso XTrapolis',
  'tren-rancagua': 'Tren Rancagua EFE',
  'bus-valparaiso': 'Terminal Rodoviario Valparaíso',
  'mote-huesillo-bidon': 'Mote con huesillo',
  'mote-huesillo-500': 'Mote con huesillo#1',
  'huesillos-1kg': 'Dried peaches',
  'aceitunas-azapa': 'Aceitunas negras',
  'kunstmann-torobayo': 'Kunstmann cerveza',
  'alfajores-entrelagos': 'Alfajores chilenos',
  'merken-los-boldos': 'Merkén',
  'cochayuyo': 'Cochayuyo',
  'harina-tostada': 'Ulpo',
  'miel-chiloe': 'Miel de ulmo',
  'sopaipillas-jumbo': 'Sopaipillas',
  'calzon-roto': 'Calzones rotos',
  // Supermercado (Jumbo y Santa Isabel: fotos distintas del mismo producto)
  'marraqueta-jumbo': 'marraqueta pan batido Chile',
  'marraqueta-santa-isabel': 'marraqueta',
  'hallulla-jumbo': 'hallulla pan',
  'hallulla-santa-isabel': 'hallulla pan#1',
  'coca-3l-jumbo': 'File:15-09-26-RalfR-WLC-0098 - Coca-Cola glass bottle (Germany).jpg',
  'coca-3l-santa-isabel': 'logo:File:Coca-Cola logo.svg',
  'leche-colun-jumbo': 'File:Vaso con leche, Madrid, España, 2021 01.jpg',
  'leche-colun-santa-isabel': 'milk bottles',
  'palta-hass-jumbo': 'Hass avocado',
  'palta-hass-santa-isabel': 'avocado halves#1',
  'huevos-12-jumbo': 'eggs in carton',
  'huevos-12-santa-isabel': 'brown chicken eggs',
  'fideos-carozzi': 'dry spaghetti',
  'arroz-tucapel': 'white rice grains',
  'pisco-mistral': 'pisco sour',
  'red-bull': 'Red Bull energy drink can',
  'cristal-sixpack': 'beer cans',
  'aceite-chef-jumbo': 'sunflower oil bottle',
  'azucar-iansa-jumbo': 'granulated sugar',
  'nescafe-tradicion-jumbo': 'logo:Nescafé logo',
  'mantequilla-colun-jumbo': 'butter block',
  'pan-molde-ideal-jumbo': 'sliced bread loaf',
  'super8-jumbo': 'chocolate wafer bar',
  'milo-jumbo': 'Milo chocolate drink',
  'mayonesa-hellmanns-jumbo': 'mayonnaise',
  'nutella-jumbo': 'Nutella jar',
  'confort-jumbo': 'toilet paper rolls',
  'omo-jumbo': 'washing powder',
  'cachantun-jumbo': 'sparkling mineral water glass',
  'te-supremo-jumbo': 'tea bags',
  'manjar-nestle-jumbo': 'dulce de leche',
  'vino-gato-jumbo': 'red wine glass',
  'casillero-jumbo': 'Casillero del Diablo wine',
  'escudo-12-jumbo': 'lager beer glass',
  'monster-jumbo': 'Monster Energy can',
  'lays-jumbo': 'potato chips',
  'jamon-pierna-jumbo': 'sliced ham',
  'yogurt-soprole-jumbo': 'yogurt cup',
  'leche-condensada-jumbo': 'condensed milk',
  'atun-jumbo': 'canned tuna',
  'ketchup-jumbo': 'ketchup bottle',
  'triton-jumbo': 'sandwich cookies',
  'bilz-3l-jumbo': 'Bilz Chile bebida',
  'alto-del-carmen-jumbo': 'pisco bottle Chile',
  'johnnie-red-jumbo': 'Johnnie Walker Red Label',
  'valdivieso-jumbo': 'sparkling wine glasses',
  'head-shoulders-jumbo': 'shampoo bottle',
  'rexona-jumbo': 'deodorant',
  'babysec-jumbo': 'Couche culotte Jetable Diaper Nappy Disposable Windel',
  'platano-jumbo': 'bananas bunch',
  'tomate-jumbo': 'tomatoes market',
  'carne-molida-jumbo': 'minced meat raw',
  'pollo-entero-jumbo': 'whole raw chicken',
  'helado-savory-jumbo': 'neapolitan ice cream',
};

const OK_LICENSE = /^(cc0|cc[- ]by(-sa)?[- ]?\d|public domain|pd|cc-by|cc-by-sa)/i;

interface Credit {
  archivo: string;
  autor: string;
  licencia: string;
  url: string;
  logo?: boolean;
}

const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** fetch con reintentos ante 429 (Commons limita la frecuencia). */
async function get(url: string): Promise<Response> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.status !== 429 || i >= 5) {
      if (!r.ok) throw new Error(`Commons ${r.status}`);
      return r;
    }
    await new Promise((res) => setTimeout(res, 5000 * (i + 1)));
  }
}

async function api(params: Record<string, string>) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  for (const [k, v] of Object.entries({ format: 'json', action: 'query', ...params })) u.searchParams.set(k, v);
  return (await get(u.toString())).json() as Promise<any>;
}

function parse(spec: string) {
  let q = spec;
  const logo = q.startsWith('logo:');
  if (logo) q = q.slice(5);
  let skip = 0;
  const m = q.match(/#(\d+)$/);
  if (m) {
    skip = Number(m[1]);
    q = q.slice(0, m.index);
  }
  return { q, logo, skip };
}

async function candidates(q: string, logo: boolean): Promise<any[]> {
  const common = { prop: 'imageinfo', iiprop: 'url|size|extmetadata|mime', iiurlwidth: logo ? '800' : '1200' };
  const data = q.startsWith('File:')
    ? await api({ ...common, titles: q })
    : await api({ ...common, generator: 'search', gsrsearch: `${q} ${logo ? '' : 'filetype:bitmap'}`.trim(), gsrnamespace: '6', gsrlimit: '20' });
  const pages = Object.values(data.query?.pages ?? {}) as any[];
  return pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

async function pick(id: string, spec: string): Promise<{ thumb: string; credit: Credit } | null> {
  const { q, logo, skip } = parse(spec);
  let left = skip;
  for (const p of await candidates(q, logo)) {
    const ii = p.imageinfo?.[0];
    if (!ii) continue;
    if (logo) {
      if (!/image\/(svg\+xml|png)/.test(ii.mime)) continue;
    } else if (!/image\/(jpeg|png)/.test(ii.mime) || ii.width < 800 || ii.height < 450) continue;
    const md = ii.extmetadata ?? {};
    const lic = strip(md.LicenseShortName?.value ?? '');
    if (!OK_LICENSE.test(lic)) continue;
    if (left-- > 0) continue;
    const autor = strip(md.Artist?.value ?? 'Autor desconocido').slice(0, 80) || 'Autor desconocido';
    return {
      thumb: ii.thumburl ?? ii.url,
      credit: { archivo: p.title, autor, licencia: lic, url: ii.descriptionurl, ...(logo ? { logo: true } : {}) },
    };
  }
  console.warn(`⚠ ${id}: sin candidato con licencia libre para "${spec}"`);
  return null;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const credits: Record<string, Credit & { spec?: string }> = existsSync(CREDITS) ? JSON.parse(readFileSync(CREDITS, 'utf8')) : {};
  for (const [id, spec] of Object.entries(IMAGES)) {
    if (only && !only.has(id)) continue;
    const file = resolve(OUT_DIR, `${id}.webp`);
    if (!force && !only && existsSync(file) && credits[id]?.spec === spec) continue;
    const got = await pick(id, spec);
    if (!got) continue;
    const buf = Buffer.from(await (await get(got.thumb)).arrayBuffer());
    const img = sharp(buf);
    if (got.credit.logo) await img.resize({ width: 640, height: 400, fit: 'inside' }).webp({ quality: 85 }).toFile(file);
    else await img.resize({ width: 960, height: 960, fit: 'inside' }).webp({ quality: 62 }).toFile(file);
    credits[id] = { ...got.credit, spec };
    writeFileSync(CREDITS, JSON.stringify(credits, null, 2) + '\n');
    console.log(`✓ ${id} ← ${got.credit.archivo} (${got.credit.licencia})`);
    await new Promise((res) => setTimeout(res, 1200));
  }
  // Limpia imágenes y créditos que ya no corresponden a ningún ítem
  for (const f of readdirSync(OUT_DIR)) if (!(f.replace(/\.webp$/, '') in IMAGES)) rmSync(resolve(OUT_DIR, f));
  const sorted = Object.fromEntries(Object.entries(credits).filter(([k]) => k in IMAGES).sort());
  writeFileSync(CREDITS, JSON.stringify(sorted, null, 2) + '\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
