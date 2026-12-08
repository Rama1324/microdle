/**
 * Andén: tapa en las fotos los letreros con el nombre de la estación, para que
 * alejar la foto no regale la respuesta.
 *
 *   npx tsx scripts/censor-anden.ts --detect   busca el nombre con OCR (lento) y guarda recuadros "auto"
 *   npx tsx scripts/censor-anden.ts --sheets   hojas de revisión con los recuadros y una grilla 10×10
 *   npx tsx scripts/censor-anden.ts            aplica los recuadros (auto + manual) a las fotos
 *
 * Recuadros en data/anden-censura.json, en % de la foto: [x, y, ancho, alto].
 * "manual" se edita a mano (lo que el OCR no encontró); "ok": true = revisada.
 * Las fotos originales se guardan en .cache/anden-orig/ para poder rehacer la censura.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { fold, type Station } from '../src/anden/game';

type Box = [number, number, number, number];
interface Entry {
  auto: Box[];
  manual: Box[];
  ok?: boolean;
}

const IMG = resolve('public/anden/img');
const ORIG = resolve('.cache/anden-orig');
const DATA = resolve('data/anden-censura.json');
const stations: Station[] = JSON.parse(readFileSync('public/anden/estaciones.json', 'utf8')).estaciones;
const db: Record<string, Entry> = existsSync(DATA) ? JSON.parse(readFileSync(DATA, 'utf8')) : {};
const save = () =>
  writeFileSync(DATA, '{\n' + Object.keys(db).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(db[k])}`).join(',\n') + '\n}\n');

function backupOriginals() {
  mkdirSync(ORIG, { recursive: true });
  for (const f of readdirSync(IMG)) if (!existsSync(resolve(ORIG, f))) copyFileSync(resolve(IMG, f), resolve(ORIG, f));
}

/** Distancia de edición acotada. */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 4) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

async function detect() {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('spa');
  await worker.setParameters({ tessedit_pageseg_mode: '11' as never });
  for (const s of stations.filter((x) => x.foto && existsSync(resolve(ORIG, `${x.id}.webp`)))) {
    const src = resolve(ORIG, `${s.id}.webp`);
    const meta = await sharp(src).metadata();
    const W = meta.width!;
    const H = meta.height!;
    const scale = 2560 / W;
    const png = await sharp(src).resize({ width: 2560 }).grayscale().normalize().sharpen().png().toBuffer();
    const { data } = await worker.recognize(png);
    const name = fold(s.nombre).toUpperCase();
    const tokens = name.split(/\s+/).filter((t) => t.length >= 3);
    const boxes: Box[] = [];
    for (const w of data.words) {
      const t = fold(w.text).toUpperCase().replace(/[^A-Z0-9Ñ]/g, '');
      if (t.length < 3) continue;
      const tok = tokens.find((k) => near(t, k));
      if (!tok) continue;
      // Del trozo encontrado se estima dónde está el nombre completo en el letrero
      const charW = (w.bbox.x1 - w.bbox.x0) / scale / tok.length;
      const start = name.indexOf(tok);
      const x0 = w.bbox.x0 / scale - start * charW - charW;
      const x1 = x0 + (name.length + 2) * charW;
      const h = (w.bbox.y1 - w.bbox.y0) / scale;
      const y0 = w.bbox.y0 / scale - h * 0.8;
      const y1 = w.bbox.y1 / scale + h * 0.8;
      const pct = (v: number, of: number) => Math.round((Math.max(0, Math.min(of, v)) / of) * 1000) / 10;
      boxes.push([pct(x0, W), pct(y0, H), pct(x1, W) - pct(x0, W), pct(y1, H) - pct(y0, H)]);
    }
    db[s.id] = { auto: boxes, manual: db[s.id]?.manual ?? [], ...(db[s.id]?.ok ? { ok: true } : {}) };
    console.log(`${s.id}: ${boxes.length ? `${boxes.length} letrero(s)` : '—'}`);
    save();
  }
  await worker.terminate();
}

/** Tapa cada recuadro con la misma zona muy desenfocada y oscurecida. */
async function apply() {
  for (const s of stations.filter((x) => x.foto)) {
    const src = resolve(ORIG, `${s.id}.webp`);
    if (!existsSync(src)) continue;
    const e = db[s.id];
    const boxes = [...(e?.auto ?? []), ...(e?.manual ?? [])];
    const meta = await sharp(src).metadata();
    const W = meta.width!;
    const H = meta.height!;
    const layers: sharp.OverlayOptions[] = [];
    for (const [x, y, w, h] of boxes) {
      const left = Math.max(0, Math.round((x / 100) * W));
      const top = Math.max(0, Math.round((y / 100) * H));
      const width = Math.max(4, Math.min(W - left, Math.round((w / 100) * W)));
      const height = Math.max(4, Math.min(H - top, Math.round((h / 100) * H)));
      const patch = await sharp(src).extract({ left, top, width, height }).blur(Math.max(8, height / 3)).modulate({ brightness: 0.75 }).toBuffer();
      layers.push({ input: patch, left, top });
    }
    const out = sharp(src);
    await (layers.length ? out.composite(layers) : out).webp({ quality: 60 }).toFile(resolve(IMG, `${s.id}.webp`));
  }
  console.log(`✓ censura aplicada (${Object.values(db).filter((e) => e.auto.length + e.manual.length).length} fotos con letreros tapados)`);
}

/** Hojas para revisar a ojo: foto con recuadros en rojo y grilla cada 10%. */
async function sheets() {
  const out = resolve('.cache/anden-sheets');
  mkdirSync(out, { recursive: true });
  const list = stations.filter((x) => x.foto && existsSync(resolve(ORIG, `${x.id}.webp`)));
  const TW = 640;
  for (let p = 0; p * 4 < list.length; p++) {
    const comps: sharp.OverlayOptions[] = [];
    const chunk = list.slice(p * 4, p * 4 + 4);
    let yy = 0;
    for (const s of chunk) {
      const img = sharp(resolve(ORIG, `${s.id}.webp`)).resize({ width: TW });
      const { width = TW, height = 480 } = await img.clone().metadata().then(async () => {
        const b = await img.clone().toBuffer({ resolveWithObject: true });
        return b.info;
      });
      const e = db[s.id] ?? { auto: [], manual: [] };
      const rects = [...e.auto.map((b) => [b, 'red'] as const), ...e.manual.map((b) => [b, 'lime'] as const)]
        .map(([[x, y, w, h], c]) => `<rect x="${(x / 100) * width}" y="${(y / 100) * height}" width="${(w / 100) * width}" height="${(h / 100) * height}" fill="none" stroke="${c}" stroke-width="3"/>`)
        .join('');
      const grid = Array.from({ length: 9 }, (_, i) => `<line x1="${((i + 1) * width) / 10}" y1="0" x2="${((i + 1) * width) / 10}" y2="${height}" stroke="#fff" stroke-opacity=".45"/><line x1="0" y1="${((i + 1) * height) / 10}" x2="${width}" y2="${((i + 1) * height) / 10}" stroke="#fff" stroke-opacity=".45"/><text x="${((i + 1) * width) / 10 + 2}" y="12" font-size="11" fill="#ff0">${(i + 1) * 10}</text><text x="2" y="${((i + 1) * height) / 10 - 2}" font-size="11" fill="#ff0">${(i + 1) * 10}</text>`).join('');
      const label = `<rect width="${width}" height="18" y="${height - 18}" fill="#000"/><text x="4" y="${height - 4}" font-size="14" fill="#fff" font-family="sans-serif">${s.id}</text>`;
      comps.push({ input: await img.toBuffer(), left: 0, top: yy });
      comps.push({ input: Buffer.from(`<svg width="${width}" height="${height}">${grid}${rects}${label}</svg>`), left: 0, top: yy });
      yy += height + 6;
    }
    await sharp({ create: { width: TW, height: yy, channels: 3, background: '#333' } }).composite(comps).png().toFile(resolve(out, `hoja-${String(p).padStart(2, '0')}.png`));
  }
  console.log(`✓ hojas en ${out}`);
}

backupOriginals();
if (process.argv.includes('--detect')) await detect();
else if (process.argv.includes('--sheets')) await sheets();
else await apply();
