/**
 * Andén: arma public/anden/estaciones.json y baja una foto por estación.
 *
 *   npx tsx scripts/build-anden.ts           (baja solo las fotos que faltan)
 *   npx tsx scripts/build-anden.ts --force   (vuelve a bajarlas todas)
 *
 * Datos: Wikidata (estaciones de la red "Metro de Santiago", Q913314: nombre,
 * coordenadas, líneas y foto P18). Fotos: Wikimedia Commons, solo con licencia
 * libre o dominio público, con su crédito. El resultado se commitea.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { slugStation, type Station } from '../src/anden/game';

const UA = 'LaOnceBuild/1.0 (static site build script)';
const OUT = resolve('public/anden');
const IMG = resolve(OUT, 'img');
const force = process.argv.includes('--force');
const OK_LICENSE = /^(cc0|cc[- ]by(-sa)?[- ]?\d|public domain|pd|cc-by|cc-by-sa)/i;

const SPARQL = `SELECT ?s ?sLabel ?coord ?img (GROUP_CONCAT(DISTINCT ?lineLabel; separator="|") AS ?lines) WHERE {
  ?s wdt:P16 wd:Q913314 ; wdt:P625 ?coord .
  OPTIONAL { ?s wdt:P18 ?img }
  OPTIONAL { ?s wdt:P81 ?line . ?line rdfs:label ?lineLabel . FILTER(LANG(?lineLabel) = "es") }
  ?s rdfs:label ?sLabel . FILTER(LANG(?sLabel) = "es")
} GROUP BY ?s ?sLabel ?coord ?img`;

async function get(url: string, accept?: string): Promise<Response> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, ...(accept ? { Accept: accept } : {}) } });
    if (r.status !== 429 || i >= 5) {
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return r;
    }
    await new Promise((res) => setTimeout(res, 5000 * (i + 1)));
  }
}

const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** "Estación Baquedano (Metro de Santiago)" → "Baquedano" */
function cleanName(label: string): string {
  return label
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/^estación\s+/i, '')
    .trim();
}

/** "línea 4A del Metro de Santiago" → "4A" */
function lineCode(label: string): string | null {
  const m = label.match(/l[ií]nea\s+(\d+[a-z]?)/i);
  return m ? m[1].toUpperCase() : null;
}

async function commonsInfo(fileTitle: string) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  const params = { action: 'query', format: 'json', titles: `File:${fileTitle}`, prop: 'imageinfo', iiprop: 'url|size|extmetadata|mime', iiurlwidth: '1400' };
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const data = (await (await get(u.toString())).json()) as any;
  const page = Object.values(data.query?.pages ?? {})[0] as any;
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const md = ii.extmetadata ?? {};
  const licencia = strip(md.LicenseShortName?.value ?? '');
  if (!OK_LICENSE.test(licencia)) return null;
  return {
    thumb: ii.thumburl ?? ii.url,
    credito: { archivo: page.title, autor: strip(md.Artist?.value ?? '').slice(0, 80) || 'Autor desconocido', licencia, url: ii.descriptionurl },
  };
}

async function main() {
  mkdirSync(IMG, { recursive: true });
  const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(SPARQL)}`;
  const rows = ((await (await get(url, 'application/sparql-results+json')).json()) as any).results.bindings as any[];

  // Una estación de combinación puede venir repetida (una fila por línea o por foto)
  type Raw = { nombre: string; lat: number; lng: number; lineas: Set<string>; img?: string; wd: string };
  const byName = new Map<string, Raw>();
  for (const r of rows) {
    const nombre = cleanName(r.sLabel.value);
    const m = r.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
    if (!m) continue;
    const id = slugStation(nombre);
    const cur: Raw = byName.get(id) ?? { nombre, lat: Number(m[2]), lng: Number(m[1]), lineas: new Set<string>(), wd: String(r.s.value) };
    for (const l of (r.lines?.value ?? '').split('|')) {
      const c = lineCode(l);
      if (c) cur.lineas.add(c);
    }
    if (!cur.img && r.img) cur.img = decodeURIComponent(r.img.value.split('/Special:FilePath/')[1] ?? '');
    byName.set(id, cur);
  }

  const prev: { estaciones: Station[] } | null = existsSync(resolve(OUT, 'estaciones.json'))
    ? JSON.parse(readFileSync(resolve(OUT, 'estaciones.json'), 'utf8'))
    : null;
  const prevById = new Map((prev?.estaciones ?? []).map((s) => [s.id, s]));
  const out: Station[] = [];
  for (const [id, s] of [...byName].sort(([a], [b]) => a.localeCompare(b))) {
    if (!s.lineas.size) continue; // sin línea conocida: probablemente no es del Metro
    let foto = prevById.get(id)?.foto ?? null;
    const file = resolve(IMG, `${id}.webp`);
    if (s.img && (force || !foto || !existsSync(file) || foto.archivo !== `File:${s.img}`)) {
      try {
        const info = await commonsInfo(s.img);
        if (info) {
          const buf = Buffer.from(await (await get(info.thumb)).arrayBuffer());
          await sharp(buf).resize({ width: 1280, height: 1280, fit: 'inside' }).webp({ quality: 60 }).toFile(file);
          foto = info.credito;
          console.log(`✓ ${s.nombre} ← ${info.credito.archivo} (${info.credito.licencia})`);
        } else {
          console.warn(`⚠ ${s.nombre}: la foto no tiene licencia libre`);
          foto = null;
        }
      } catch (e) {
        console.warn(`⚠ ${s.nombre}: ${(e as Error).message}`);
      }
      await new Promise((res) => setTimeout(res, 800));
    }
    out.push({
      id,
      nombre: s.nombre,
      lat: Math.round(s.lat * 1e5) / 1e5,
      lng: Math.round(s.lng * 1e5) / 1e5,
      lineas: [...s.lineas].sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b)),
      foto,
      // el foco del zoom se elige con scripts/focus-anden.ts; si cambia la foto hay que volver a correrlo
      ...(foto && prevById.get(id)?.foto?.archivo === foto.archivo && prevById.get(id)?.foco ? { foco: prevById.get(id)!.foco } : {}),
    });
  }
  writeFileSync(resolve(OUT, 'estaciones.json'), JSON.stringify({ fuente: 'Wikidata + Wikimedia Commons', estaciones: out }, null, 0).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
  console.log(`✓ andén: ${out.length} estaciones · ${out.filter((s) => s.foto).length} con foto`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
