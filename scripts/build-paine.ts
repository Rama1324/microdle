/**
 * Rumbo al Paine: arma public/paine/paradas.json con las paradas del recorrido
 * (de Santiago a Torres del Paine) y su latitud real, desde Wikidata.
 *
 *   npx tsx scripts/build-paine.ts
 *
 * El "km" de cada parada es la distancia hacia el sur desde Santiago medida en
 * latitud (1° ≈ 111 km), no el kilometraje por carretera.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const UA = 'LaOnceBuild/1.0 (static site build script)';

/** [nombre en el juego, etiqueta exacta en Wikidata, zona del paisaje] */
const PARADAS: [string, string, string][] = [
  ['Santiago', 'Santiago de Chile', 'centro'],
  ['Rancagua', 'Rancagua', 'centro'],
  ['Talca', 'Talca', 'centro'],
  ['Chillán', 'Chillán', 'centro'],
  ['Los Ángeles', 'Los Ángeles', 'sur'],
  ['Temuco', 'Temuco', 'sur'],
  ['Valdivia', 'Valdivia', 'sur'],
  ['Osorno', 'Osorno', 'lagos'],
  ['Puerto Montt', 'Puerto Montt', 'lagos'],
  ['Castro', 'Castro', 'chiloe'],
  ['Chaitén', 'Chaitén', 'austral'],
  ['Coyhaique', 'Coyhaique', 'austral'],
  ['Cochrane', 'Cochrane', 'austral'],
  ['Torres del Paine', 'Parque Nacional Torres del Paine', 'patagonia'],
];

async function main() {
  const values = PARADAS.map(([, l]) => `"${l}"@es`).join(' ');
  const q = `SELECT ?l ?x ?coord ?pop WHERE { VALUES ?l { ${values} } ?x rdfs:label ?l ; wdt:P17 wd:Q298 ; wdt:P625 ?coord . OPTIONAL { ?x wdt:P1082 ?pop } }`;
  const r = await fetch(`https://query.wikidata.org/sparql?query=${encodeURIComponent(q)}`, {
    headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' },
  });
  if (!r.ok) throw new Error(`Wikidata ${r.status}`);
  const rows = ((await r.json()) as any).results.bindings as any[];
  // Si una etiqueta trae varios lugares (p. ej. comuna y ciudad), se queda con el más poblado
  const best = new Map<string, { lat: number; pop: number; qid: string }>();
  for (const b of rows) {
    const m = b.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
    if (!m) continue;
    const pop = Number(b.pop?.value ?? 0);
    const cur = best.get(b.l.value);
    if (!cur || pop > cur.pop) best.set(b.l.value, { lat: Number(m[2]), pop, qid: b.x.value.split('/').pop() });
  }
  const lat0 = best.get(PARADAS[0][1])!.lat;
  const paradas = PARADAS.map(([nombre, label, zona]) => {
    const p = best.get(label);
    if (!p) throw new Error(`Wikidata no trajo coordenadas para "${label}"`);
    return { nombre, zona, lat: Math.round(p.lat * 1000) / 1000, km: Math.round((lat0 - p.lat) * 111), wikidata: p.qid };
  });
  for (let i = 1; i < paradas.length; i++) {
    if (paradas[i].km <= paradas[i - 1].km) throw new Error(`Las paradas no van hacia el sur: ${paradas[i - 1].nombre} → ${paradas[i].nombre}`);
  }
  mkdirSync(resolve('public/paine'), { recursive: true });
  writeFileSync(resolve('public/paine/paradas.json'), JSON.stringify({ fuente: 'Wikidata (latitud); km = distancia al sur de Santiago (1° ≈ 111 km)', paradas }, null, 1) + '\n');
  for (const p of paradas) console.log(`${p.km.toString().padStart(5)} km · ${p.nombre} (${p.lat})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
