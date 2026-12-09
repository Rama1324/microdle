/**
 * Andén: elige en cada foto el punto donde empieza el zoom.
 *
 * Busca la zona con más detalle (bordes y variedad de color) para que el
 * primer recorte a 6× tenga algo que se pueda interpretar, evitando las zonas
 * censuradas (carteles con el nombre). Los puntos elegidos a mano en
 * data/anden-focos.json ("manual": true) no se tocan.
 *
 *   npx tsx scripts/focus-anden.ts                 calcula y escribe el foco en estaciones.json
 *   npx tsx scripts/focus-anden.ts --sheets DIR    además arma hojas con el recorte a 6× para revisar
 *   npx tsx scripts/focus-anden.ts --set id=x,y    fija a mano el centro del primer recorte (en % de la foto)
 *   npx tsx scripts/focus-anden.ts --grid OUT.jpg id…  fotos completas con grilla 10×10, para elegir el punto
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { ZOOMS } from '../src/anden/game';

const ROOT = resolve(import.meta.dirname, '..');
const IMG = resolve(ROOT, 'public/anden/img');
const ST = resolve(ROOT, 'public/anden/estaciones.json');
const FOCOS = resolve(ROOT, 'data/anden-focos.json');
const CENS = resolve(ROOT, 'data/anden-censura.json');

type Foco = { x: number; y: number; manual?: boolean };
type Box = [number, number, number, number]; // x, y, w, h en %

const W = 192;
const H = 144;
const S0 = ZOOMS[0];
const S1 = ZOOMS[1];

/** Punto de origen del zoom (en %) para que la ventana a escala s quede centrada en c. */
const focusFromCenter = (c: number, s: number) => Math.max(0, Math.min(100, (c - 50 / s) / (1 - 1 / s)));
/** Centro de la ventana visible a escala s con origen f. */
const centerFromFocus = (f: number, s: number) => f * (1 - 1 / s) + 50 / s;

async function detailMap(file: string) {
  const { data } = await sharp(file).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const g = new Float32Array(W * H);
  const lum = (i: number) => 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const gx = lum(i + 1) - lum(i - 1);
      const gy = lum(i + W) - lum(i - W);
      g[i] = Math.min(80, Math.hypot(gx, gy));
    }
  return { g, rgb: data };
}

function windowScore(m: Awaited<ReturnType<typeof detailMap>>, cx: number, cy: number, s: number, boxes: Box[]) {
  const ww = W / s;
  const wh = H / s;
  const x0 = Math.round((cx / 100) * W - ww / 2);
  const y0 = Math.round((cy / 100) * H - wh / 2);
  let gsum = 0;
  let n = 0;
  const hist = new Map<number, number>();
  for (let y = Math.max(1, y0); y < Math.min(H - 1, y0 + wh); y++)
    for (let x = Math.max(1, x0); x < Math.min(W - 1, x0 + ww); x++) {
      const i = y * W + x;
      gsum += m.g[i];
      n++;
      // variedad de color: colores cuantizados distintos
      const q = (m.rgb[i * 3] >> 5) * 64 + (m.rgb[i * 3 + 1] >> 5) * 8 + (m.rgb[i * 3 + 2] >> 5);
      hist.set(q, (hist.get(q) ?? 0) + 1);
    }
  if (!n) return -1;
  // fracción del píxel más común: una pared de un solo color da ~1
  const dominant = Math.max(...hist.values()) / n;
  // las zonas censuradas no cuentan (y castigan)
  const L = (x0 / W) * 100;
  const T = (y0 / H) * 100;
  const R = L + 100 / s;
  const B = T + 100 / s;
  let censored = 0;
  for (const [bx, by, bw, bh] of boxes) {
    const ox = Math.max(0, Math.min(R, bx + bw) - Math.max(L, bx));
    const oy = Math.max(0, Math.min(B, by + bh) - Math.max(T, by));
    censored += (ox * oy) / ((100 / s) * (100 / s));
  }
  return (gsum / n) * (1 - dominant * 0.6) * (1 - Math.min(1, censored * 2));
}

async function best(file: string, boxes: Box[]): Promise<Foco> {
  const m = await detailMap(file);
  let bestF: Foco = { x: 50, y: 50 };
  let bestS = -Infinity;
  const lo = 50 / S0 + 2;
  for (let cy = lo; cy <= 100 - lo; cy += 2)
    for (let cx = lo; cx <= 100 - lo; cx += 2) {
      const fx = focusFromCenter(cx, S0);
      const fy = focusFromCenter(cy, S0);
      // el segundo recorte (4×) con el mismo origen también debe tener algo
      const s4 = windowScore(m, centerFromFocus(fx, S1), centerFromFocus(fy, S1), S1, boxes);
      const s6 = windowScore(m, cx, cy, S0, boxes);
      // leve preferencia por no estar pegado al borde (suele ser cielo, piso o techo)
      const edge = Math.min(cx, 100 - cx, cy, 100 - cy) < 15 ? 0.9 : 1;
      const sc = (s6 + 0.5 * s4) * edge;
      if (sc > bestS) {
        bestS = sc;
        bestF = { x: Math.round(fx), y: Math.round(fy) };
      }
    }
  return bestF;
}

async function sheets(dir: string, ids: string[], focos: Record<string, Foco>) {
  mkdirSync(dir, { recursive: true });
  const PER = 20;
  const CW = 240;
  const CH = 180;
  for (let p = 0; p * PER < ids.length; p++) {
    const page = ids.slice(p * PER, p * PER + PER);
    const tiles = await Promise.all(
      page.map(async (id) => {
        const f = focos[id];
        const meta = await sharp(resolve(IMG, `${id}.webp`)).metadata();
        const w = meta.width!;
        const h = meta.height!;
        const cw = w / S0;
        const ch = h / S0;
        const left = Math.round((f.x / 100) * w * (1 - 1 / S0));
        const top = Math.round((f.y / 100) * h * (1 - 1 / S0));
        const crop = await sharp(resolve(IMG, `${id}.webp`))
          .extract({ left, top, width: Math.round(cw), height: Math.round(ch) })
          .resize(CW, CH, { fit: 'fill' })
          .toBuffer();
        const label = Buffer.from(
          `<svg width="${CW}" height="20"><rect width="100%" height="100%" fill="#000"/><text x="4" y="15" font-family="Arial" font-size="13" fill="#ff0">${id} ${f.manual ? '(m)' : ''}</text></svg>`,
        );
        return sharp({ create: { width: CW, height: CH + 20, channels: 3, background: '#000' } })
          .composite([
            { input: crop, top: 0, left: 0 },
            { input: label, top: CH, left: 0 },
          ])
          .png()
          .toBuffer();
      }),
    );
    const cols = 5;
    const rows = Math.ceil(tiles.length / cols);
    await sharp({ create: { width: cols * (CW + 4), height: rows * (CH + 24), channels: 3, background: '#333' } })
      .composite(tiles.map((t, i) => ({ input: t, left: (i % cols) * (CW + 4), top: Math.floor(i / cols) * (CH + 24) })))
      .jpeg({ quality: 80 })
      .toFile(resolve(dir, `focos-${p}.jpg`));
  }
}

/** Fotos completas con grilla cada 10 % y el recuadro del recorte a 6× actual. */
async function grid(out: string, ids: string[], focos: Record<string, Foco>) {
  const GW = 600;
  const GH = 450;
  const tiles = await Promise.all(
    ids.map(async (id) => {
      const img = await sharp(resolve(IMG, `${id}.webp`)).resize(GW, GH, { fit: 'fill' }).toBuffer();
      let svg = '';
      for (let i = 1; i < 10; i++) {
        svg += `<line x1="${(i * GW) / 10}" y1="0" x2="${(i * GW) / 10}" y2="${GH}" stroke="#ff0" stroke-opacity=".5"/><text x="${(i * GW) / 10 + 2}" y="12" font-size="11" fill="#ff0" font-family="Arial">${i * 10}</text>`;
        svg += `<line y1="${(i * GH) / 10}" x1="0" y2="${(i * GH) / 10}" x2="${GW}" stroke="#0ff" stroke-opacity=".5"/><text y="${(i * GH) / 10 - 2}" x="2" font-size="11" fill="#0ff" font-family="Arial">${i * 10}</text>`;
      }
      const f = focos[id];
      if (f) {
        const L = f.x * (1 - 1 / S0);
        const T = f.y * (1 - 1 / S0);
        svg += `<rect x="${(L / 100) * GW}" y="${(T / 100) * GH}" width="${GW / S0}" height="${GH / S0}" fill="none" stroke="#f0f" stroke-width="3"/>`;
      }
      svg += `<rect y="${GH - 20}" width="${GW}" height="20" fill="#000"/><text x="4" y="${GH - 5}" font-size="14" fill="#fff" font-family="Arial">${id}</text>`;
      return sharp(img)
        .composite([{ input: Buffer.from(`<svg width="${GW}" height="${GH}">${svg}</svg>`) }])
        .png()
        .toBuffer();
    }),
  );
  const cols = 2;
  const rows = Math.ceil(tiles.length / cols);
  await sharp({ create: { width: cols * (GW + 4), height: rows * (GH + 4), channels: 3, background: '#333' } })
    .composite(tiles.map((t, i) => ({ input: t, left: (i % cols) * (GW + 4), top: Math.floor(i / cols) * (GH + 4) })))
    .jpeg({ quality: 80 })
    .toFile(out);
}

async function main() {
  const args = process.argv.slice(2);
  const gI = args.indexOf('--grid');
  if (gI >= 0) {
    const focos: Record<string, Foco> = existsSync(FOCOS) ? JSON.parse(readFileSync(FOCOS, 'utf8')) : {};
    return grid(args[gI + 1], args.slice(gI + 2), focos);
  }
  const st = JSON.parse(readFileSync(ST, 'utf8')) as { fuente: string; estaciones: { id: string; foto: unknown; foco?: { x: number; y: number } }[] };
  const focos: Record<string, Foco> = existsSync(FOCOS) ? JSON.parse(readFileSync(FOCOS, 'utf8')) : {};
  const cens: Record<string, { auto: Box[]; manual: Box[] }> = existsSync(CENS) ? JSON.parse(readFileSync(CENS, 'utf8')) : {};

  const setI = args.indexOf('--set');
  if (setI >= 0) {
    for (const spec of args.slice(setI + 1).filter((a) => !a.startsWith('--'))) {
      const [id, xy] = spec.split('=');
      const [cx, cy] = xy.split(',').map(Number);
      const x = Math.round(focusFromCenter(cx, S0));
      const y = Math.round(focusFromCenter(cy, S0));
      focos[id] = { x, y, manual: true };
      console.log(`✓ ${id}: recorte centrado en ${cx}%, ${cy}% → origen ${x}%, ${y}% (a mano)`);
    }
  }

  const ids = st.estaciones.filter((s) => s.foto && existsSync(resolve(IMG, `${s.id}.webp`))).map((s) => s.id);
  for (const id of ids) {
    if (focos[id]?.manual) continue;
    const c = cens[id];
    focos[id] = await best(resolve(IMG, `${id}.webp`), [...(c?.auto ?? []), ...(c?.manual ?? [])]);
  }
  const sorted = Object.fromEntries(Object.entries(focos).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(FOCOS, JSON.stringify(sorted, null, 0).replace(/\},"/g, '},\n"') + '\n');
  for (const s of st.estaciones) {
    const f = focos[s.id];
    if (f && s.foto) s.foco = { x: f.x, y: f.y };
  }
  writeFileSync(ST, JSON.stringify(st, null, 0).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
  console.log(`✓ andén: foco en ${ids.length} fotos (${ids.filter((id) => focos[id].manual).length} a mano)`);

  const shI = args.indexOf('--sheets');
  if (shI >= 0) await sheets(args[shI + 1], ids, focos);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
