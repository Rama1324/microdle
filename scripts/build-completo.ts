/**
 * Completo XL: arma public/completo-xl/preguntas.json.
 *
 *   npx tsx scripts/build-completo.ts
 *
 * - Respuestas válidas: Wikidata (todo lo que tenga artículo en es.wikipedia).
 * - Qué tan común es cada respuesta: visitas de su artículo en es.wikipedia en los
 *   últimos 60 días (API de MediaWiki, de a 50 artículos por consulta). Más visitas = más común = menos centímetros.
 *   Las visitas se guardan en data/completo-visitas.json para no repetir consultas.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fold, tierFor, type Question } from '../src/completo/game';

const UA = 'LaOnceBuild/1.0 (static site build script)';
const OUT = resolve('public/completo-xl/preguntas.json');
const VIEWS = resolve('data/completo-visitas.json');

interface Def {
  id: string;
  grupo: string;
  texto: string;
  /** Patrón SPARQL que liga ?x a las respuestas válidas */
  where: string;
  /** Prefijos que se pueden omitir al responder ("Volcán Osorno" → "Osorno") */
  strip?: RegExp;
  /** Aceptar solo el apellido (personas) */
  apellido?: boolean;
}

const LINEA = (n: string) =>
  `?x wdt:P16 wd:Q913314 ; wdt:P81 ?l . ?l rdfs:label ?ll . FILTER(LANG(?ll) = "es" && REGEX(?ll, "^[Ll][ií]nea ${n} "))`;

const DEFS: Def[] = [
  ...['1', '2', '3', '4', '5', '6'].map((n) => ({
    id: `metro-l${n}`,
    grupo: 'metro',
    texto: `Nombra una estación de la Línea ${n} del Metro de Santiago`,
    where: LINEA(n),
    strip: /^estaci[oó]n\s+/,
  })),
  { id: 'comuna-rm', grupo: 'comuna', texto: 'Nombra una comuna de la Región Metropolitana', where: '?p wdt:P131 wd:Q2131 . ?x wdt:P31 wd:Q1840161 ; wdt:P131 ?p .' },
  { id: 'region', grupo: 'region', texto: 'Nombra una región de Chile', where: '?x wdt:P31 wd:Q590080 .', strip: /^regi[oó]n\s+(de\s+(la\s+|los\s+)?|del\s+)?/ },
  { id: 'capital-regional', grupo: 'ciudades', texto: 'Nombra una capital regional de Chile', where: '?r wdt:P31 wd:Q590080 ; wdt:P36 ?x .' },
  { id: 'presidente', grupo: 'historia', texto: 'Nombra a un presidente o presidenta de Chile', where: '?x wdt:P39 wd:Q466956 .', apellido: true },
  { id: 'volcan', grupo: 'naturaleza', texto: 'Nombra un volcán de Chile', where: '?x wdt:P31/wdt:P279* wd:Q8072 ; wdt:P17 wd:Q298 .', strip: /^volc[aá]n\s+/ },
  { id: 'parque', grupo: 'parques', texto: 'Nombra un parque nacional de Chile', where: '?x wdt:P31 wd:Q46169 ; wdt:P17 wd:Q298 .', strip: /^parque\s+nacional\s+/ },
  { id: 'comida', grupo: 'comida', texto: 'Nombra una comida típica chilena', where: '?x wdt:P495 wd:Q298 ; wdt:P31/wdt:P279* wd:Q2095 .' },
  { id: 'club', grupo: 'futbol', texto: 'Nombra un club de fútbol chileno', where: '?x wdt:P31 wd:Q476028 ; wdt:P17 wd:Q298 .', strip: /^(club\s+(social\s+y\s+)?(deportivo|de\s+deportes)\s+|club\s+)/ },
  { id: 'universidad', grupo: 'cultura', texto: 'Nombra una universidad chilena', where: '?x wdt:P31/wdt:P279* wd:Q3918 ; wdt:P17 wd:Q298 .' },
];

async function get(url: string, accept?: string): Promise<Response> {
  for (let i = 0; ; i++) {
    let r: Response;
    try {
      r = await fetch(url, { headers: { 'User-Agent': UA, ...(accept ? { Accept: accept } : {}) }, signal: AbortSignal.timeout(45_000) });
    } catch (e) {
      if (i >= 3) throw e;
      console.warn(`  … reintento (${(e as Error).name})`);
      continue;
    }
    if ((r.status !== 429 && r.status < 500) || i >= 5) return r;
    await new Promise((res) => setTimeout(res, 3000 * (i + 1)));
  }
}

async function sparql(where: string) {
  const q = `SELECT DISTINCT ?x ?label ?art (GROUP_CONCAT(DISTINCT ?alt; separator="|") AS ?alts) WHERE {
    ${where}
    ?art schema:about ?x ; schema:isPartOf <https://es.wikipedia.org/> .
    ?x rdfs:label ?label . FILTER(LANG(?label) = "es")
    OPTIONAL { ?x skos:altLabel ?alt . FILTER(LANG(?alt) = "es") }
  } GROUP BY ?x ?label ?art`;
  const r = await get(`https://query.wikidata.org/sparql?query=${encodeURIComponent(q)}`, 'application/sparql-results+json');
  if (!r.ok) throw new Error(`Wikidata ${r.status}`);
  return ((await r.json()) as any).results.bindings as any[];
}

/** Estaciones de combinación (más de una línea), desde los datos de Andén. */
const COMBINACIONES = new Set<string>(
  (JSON.parse(readFileSync(resolve('public/anden/estaciones.json'), 'utf8')).estaciones as { nombre: string; lineas: string[] }[])
    .filter((e) => e.lineas.length > 1)
    .map((e) => fold(e.nombre)),
);

const views: Record<string, number> = existsSync(VIEWS) ? JSON.parse(readFileSync(VIEWS, 'utf8')) : {};

/**
 * Visitas de los últimos 60 días en es.wikipedia, de a 50 artículos por consulta
 * (API de MediaWiki, prop=pageviews). Sigue redirecciones. Nunca inventa un 0:
 * si la API falla, el script se corta para reintentar más tarde.
 */
async function pageviewsBatch(titles: string[]): Promise<void> {
  const missing = [...new Set(titles)].filter((t) => !(t in views));
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    const u = new URL('https://es.wikipedia.org/w/api.php');
    const params = { action: 'query', format: 'json', formatversion: '2', prop: 'pageviews', pvipdays: '60', redirects: '1', titles: chunk.join('|') };
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    // La API entrega las visitas por partes: se sigue pidiendo con "continue" hasta tenerlas todas
    const final = new Map<string, string>(chunk.map((t) => [t, t]));
    const sum = new Map<string, number>();
    let cont: Record<string, string> | null = {};
    while (cont) {
      for (const [k, v] of Object.entries(cont)) u.searchParams.set(k, v);
      let data: any = null;
      for (let tries = 0; tries < 6 && !data; tries++) {
        const r = await get(u.toString());
        if (r.ok) data = await r.json();
        else {
          console.warn(`  … ${r.status}, espero y reintento`);
          await new Promise((res) => setTimeout(res, 10_000 * (tries + 1)));
        }
      }
      if (!data?.query) throw new Error('No se pudieron leer las visitas de Wikipedia. Vuelve a correr el script más tarde.');
      for (const n of data.query.normalized ?? []) for (const [k, v] of final) if (v === n.from) final.set(k, n.to);
      for (const r of data.query.redirects ?? []) for (const [k, v] of final) if (v === r.from) final.set(k, r.to);
      for (const page of data.query.pages ?? []) {
        const pv = page.pageviews as Record<string, number | null> | undefined;
        if (pv) sum.set(page.title, Object.values(pv).reduce((s: number, x) => s + (x ?? 0), 0));
      }
      cont = data.continue ?? null;
      await new Promise((res) => setTimeout(res, 300));
    }
    for (const t of chunk) views[t] = sum.get(final.get(t)!) ?? 0;
    await new Promise((res) => setTimeout(res, 300));
  }
}

/** "Volcán Osorno (Chile)" → "Volcán Osorno" */
const display = (label: string) => label.replace(/\s*\(.*?\)\s*/g, ' ').trim();

async function main() {
  const preguntas: Question[] = [];
  for (const def of DEFS) {
    const rows = await sparql(def.where);
    const items: { nombre: string; title: string; v: number; alias: Set<string> }[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      const title = decodeURIComponent(r.art.value.split('/wiki/')[1]).replace(/_/g, ' ');
      if (seen.has(r.x.value)) continue;
      seen.add(r.x.value);
      const nombre = display(r.label.value);
      const alias = new Set<string>();
      for (const raw of [r.label.value, nombre, ...(r.alts?.value ? r.alts.value.split('|') : [])]) {
        const f = fold(display(raw));
        if (!f) continue;
        alias.add(f);
        if (def.strip) {
          const s = f.replace(def.strip, '').trim();
          if (s.length >= 3) alias.add(s);
        }
        if (def.apellido) {
          const parts = f.split(' ');
          if (parts.length > 1 && parts[parts.length - 1].length >= 4) alias.add(parts[parts.length - 1]);
        }
      }
      items.push({ nombre, title, v: 0, alias });
    }
    await pageviewsBatch(items.map((it) => it.title));
    for (const it of items) it.v = views[it.title] ?? 0;
    // Metro: las visitas a artículos de estaciones no dicen qué tan conocida es una
    // estación. Las de combinación (las más nombradas) van siempre arriba.
    if (def.grupo === 'metro') {
      for (const it of items) if (COMBINACIONES.has(fold(it.nombre))) it.v += 1e9;
    }
    // Más visitas primero; un alias repetido se queda con la respuesta más común
    items.sort((a, b) => b.v - a.v || a.nombre.localeCompare(b.nombre));
    const taken = new Set<string>();
    const respuestas = items.map((it, i) => {
      const own = [...it.alias].filter((a) => !taken.has(a));
      own.forEach((a) => taken.add(a));
      return { n: it.nombre, t: tierFor(i, items.length), a: own.filter((a) => a !== fold(it.nombre)) };
    });
    preguntas.push({ id: def.id, grupo: def.grupo, texto: def.texto, r: respuestas });
    console.log(`✓ ${def.id}: ${respuestas.length} respuestas · más común: ${items[0]?.nombre} (${items[0]?.v}) · más rara: ${items.at(-1)?.nombre} (${items.at(-1)?.v})`);
    writeFileSync(VIEWS, JSON.stringify(views) + '\n');
  }
  mkdirSync(resolve('public/completo-xl'), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ fuente: 'Wikidata + visitas de es.wikipedia (últimos 60 días)', preguntas }) + '\n');
  console.log(`✓ completo: ${preguntas.length} preguntas`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
