/**
 * Reglas de "¿Qué sale más caro?" (sin DOM, testeable).
 */
import type { CaroItem, Guess, PricedRef } from './types';
import { DAILY_ROUNDS } from './types';
import type { GenerateContext } from '../shared/schedule';
import { GAMES } from '../shared/config';
import { shareUrl } from '../shared/share';
import { mulberry32 } from '../shared/rng';

export const CARO_EPOCH = GAMES.caro.epoch;
/** Sal de ofuscación del schedule de Caro (no es secreta: el repo es público) */
export const CARO_SALT = 'caro-cl';

/** Diferencia mínima entre dos precios para compararlos (10%): menos que eso es azar. */
export const MIN_RATIO = 1.1;

export function farEnough(a: number, b: number): boolean {
  if (a <= 0 || b <= 0) return false;
  return Math.max(a, b) / Math.min(a, b) >= MIN_RATIO;
}

/** Razón entre dos precios (≥ 1). */
export const ratio = (a: number, b: number) => Math.max(a, b) / Math.min(a, b);

/** ¿Acertó? Si los precios son iguales, cualquier respuesta vale. */
export function isCorrect(a: number, b: number, guess: Guess): boolean {
  if (a === b) return true;
  return guess === 'higher' ? b > a : b < a;
}

const clp = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });

/** 1299990 → "$1.299.990" */
export function formatCLP(n: number): string {
  return `$${clp.format(Math.round(n))}`;
}

/** Artículo y frase con artículo ("el completo italiano"); si no hay, el nombre. */
type Nombrable = Pick<CaroItem, 'item' | 'precio'> & Partial<Pick<CaroItem, 'frase' | 'corto'>>;
const enFrase = (x: Nombrable) => x.frase ?? x.item;
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Frase del resultado, en pesos: "El completo italiano cuesta $2.260 más que el mote con huesillo envasado."
 * El porcentaje va aparte (en segundo plano, ver `pctMore`).
 */
export function revealPhrase(a: Nombrable, b: Nombrable): string {
  if (a.precio === b.precio) return `${mayus(enFrase(a))} y ${enFrase(b)} cuestan exactamente lo mismo.`;
  const [big, small] = a.precio > b.precio ? [a, b] : [b, a];
  return `${mayus(enFrase(big))} cuesta ${formatCLP(big.precio - small.precio)} más que ${enFrase(small)}.`;
}

/** "+84%": cuánto más cuesta el caro que el barato (o "×12" si es más del triple). */
export function pctMore(a: number, b: number): string {
  if (a === b) return '';
  const r = Math.max(a, b) / Math.min(a, b);
  return r >= 3 ? `${clp.format(Math.floor(r))} veces más` : `${Math.round((r - 1) * 100)}% más`;
}

// ---------- secuencias ----------

/**
 * Dificultad de un duelo según la razón entre precios:
 * fácil (≥2,5×), media (1,5–2,5×) o ajustada (1,1–1,5×).
 */
export type Dificultad = 'facil' | 'media' | 'ajustada';
export function dificultad(a: number, b: number): Dificultad {
  const r = ratio(a, b);
  return r >= 2.5 ? 'facil' : r >= 1.5 ? 'media' : 'ajustada';
}
const NIVELES: Dificultad[] = ['facil', 'media', 'ajustada'];

/** Duelos pensados a mano (data/caro-duelos.json): pares que dan para discutir. */
export interface Duelos {
  /** id → ids con los que tiene un duelo curado */
  pares: Map<string, Set<string>>;
  /** Pares que nunca se arman (p. ej. el ejemplo de la portada, para no adelantar nada) */
  vetados: Set<string>;
}
export const parKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export function duelosFrom(file: { duelos: [string, string][]; vetados?: [string, string][] } | null): Duelos {
  const pares = new Map<string, Set<string>>();
  for (const [a, b] of file?.duelos ?? []) {
    pares.set(a, (pares.get(a) ?? new Set()).add(b));
    pares.set(b, (pares.get(b) ?? new Set()).add(a));
  }
  return { pares, vetados: new Set((file?.vetados ?? []).map(([a, b]) => parKey(a, b))) };
}
const SIN_DUELOS: Duelos = { pares: new Map(), vetados: new Set() };
const esCurado = (d: Duelos, a: PricedRef, b: PricedRef) => !!d.pares.get(a.id)?.has(b.id);

/** Categorías "globales": como mucho dos por día, y nunca seguidas. */
const GLOBALES = new Set(['Tecnología', 'Suscripciones']);
/** Al menos 8 de los 10 duelos del diario comparan dos cosas de la vida en Chile. */
export const MIN_CHILENOS = 8;

const pick = <T>(xs: T[], rng: () => number): T => xs[Math.floor(rng() * xs.length)];

/**
 * Elige el siguiente ítem decidiendo PRIMERO al azar (50/50) si será más caro o más
 * barato, y recién después cuál. Sin esto, un paseo aleatorio tiende a alternar
 * (tras algo caro casi todo es más barato) y "responder lo contrario de la vez
 * anterior" se vuelve una estrategia ganadora.
 *
 * Dentro de esa dirección prefiere, en orden: un duelo curado con el actual; algo
 * chileno (si el actual lo es); otra categoría que los dos anteriores; y el nivel de
 * dificultad pedido. Cada preferencia se aplica solo si deja alguna opción.
 */
function pickNext(
  pool: PricedRef[],
  chain: PricedRef[],
  used: Set<string>,
  rng: () => number,
  duelos: Duelos,
  nivel: Dificultad,
  chileno = 0.9,
): PricedRef | null {
  const last = chain[chain.length - 1];
  const prev = chain[chain.length - 2];
  const ok = pool.filter((p) => !used.has(p.id) && p.id !== last.id && farEnough(p.precio, last.precio) && !duelos.vetados.has(parKey(p.id, last.id)));
  if (!ok.length) return null;
  const curados = ok.filter((p) => esCurado(duelos, last, p));
  if (curados.length && rng() < 0.55) return pick(curados, rng);
  const up = ok.filter((p) => p.precio > last.precio);
  const down = ok.filter((p) => p.precio < last.precio);
  const wantUp = rng() < 0.5;
  let list = (wantUp ? up : down).length ? (wantUp ? up : down) : wantUp ? down : up;
  const globales = chain.filter((p) => GLOBALES.has(p.cat ?? '')).length;
  const prefer = [
    (p: PricedRef) => !!p.cl,
    (p: PricedRef) => p.cat !== last.cat && p.cat !== prev?.cat,
    (p: PricedRef) => !GLOBALES.has(p.cat ?? '') || (globales < 2 && !GLOBALES.has(last.cat ?? '')),
    (p: PricedRef) => dificultad(p.precio, last.precio) === nivel,
  ];
  const wantChile = rng() < chileno;
  prefer.forEach((f, i) => {
    if (i === 0 && !wantChile) return;
    const f2 = list.filter(f);
    if (f2.length) list = f2;
  });
  return pick(list, rng);
}

/** Cuenta los duelos donde las dos cosas son de la vida en Chile. */
export const chileanDuels = (c: PricedRef[]) => c.slice(1).filter((r, i) => r.cl && c[i].cl).length;

/**
 * Puntaje de una secuencia candidata (más es mejor). Premia: duelos chilenos, duelos
 * curados, que la dificultad cambie de un duelo al siguiente y que estén los tres
 * niveles. Castiga: tres seguidos de la misma categoría, más de dos cosas
 * globales (tecnología, suscripciones), y direcciones predecibles.
 */
export function scoreChain(c: PricedRef[], duelos: Duelos = SIN_DUELOS): number {
  let s = 0;
  const n = c.length - 1;
  s += 3 * chileanDuels(c);
  let curados = 0;
  const niveles: Dificultad[] = [];
  for (let i = 1; i <= n; i++) {
    if (esCurado(duelos, c[i - 1], c[i])) curados++;
    niveles.push(dificultad(c[i - 1].precio, c[i].precio));
  }
  s += 4 * Math.min(curados, 3);
  for (let i = 1; i < niveles.length; i++) {
    if (niveles[i] !== niveles[i - 1]) s += 2;
    if (i > 1 && niveles[i] === niveles[i - 1] && niveles[i] === niveles[i - 2]) s -= 6;
  }
  for (const l of NIVELES) if (niveles.includes(l)) s += 3;
  // Variedad de categorías
  const porCat = new Map<string, number>();
  c.forEach((r, i) => {
    porCat.set(r.cat ?? '', (porCat.get(r.cat ?? '') ?? 0) + 1);
    if (i > 1 && r.cat === c[i - 1].cat && r.cat === c[i - 2].cat) s -= 20;
  });
  for (const [cat, k] of porCat) {
    if (k > 4) s -= 5 * (k - 4);
    if (GLOBALES.has(cat)) s -= k > 2 ? 20 * (k - 2) : 0;
  }
  // Direcciones: ni "siempre sube" ni rachas largas
  const dirs = c.slice(1).map((r, i) => r.precio > c[i].precio);
  const ups = dirs.filter(Boolean).length;
  if (ups < 3 || ups > n - 3) s -= 10;
  // Que "responder lo contrario de la vez anterior" no sirva: cambios de dirección cerca de la mitad
  let run = 1;
  let cambios = 0;
  for (let i = 1; i < dirs.length; i++) {
    if (dirs[i] !== dirs[i - 1]) cambios++;
    run = dirs[i] === dirs[i - 1] ? run + 1 : 1;
    if (run > 4) s -= 10;
  }
  s -= 4 * Math.abs(cambios - (dirs.length - 1) / 2);
  return s;
}

/**
 * Secuencia del día: `length` ítems distintos donde cada par consecutivo difiere ≥10%
 * (el ítem de abajo pasa arriba en el duelo siguiente). Arma muchas candidatas con
 * `rng` y se queda con la de mejor puntaje que tenga al menos 8 duelos chilenos.
 * Determinística dado `rng`. Devuelve null si no es posible con este pool.
 */
export function buildChain(
  pool: PricedRef[],
  length: number,
  rng: () => number,
  avoid: Set<string> = new Set(),
  duelos: Duelos = SIN_DUELOS,
  intentos = 160,
): PricedRef[] | null {
  if (pool.length < length) return null;
  const preferred = pool.filter((p) => !avoid.has(p.id));
  const minChile = Math.min(MIN_CHILENOS, length - 1);
  let best: PricedRef[] | null = null;
  let bestScore = -Infinity;
  let fallback: PricedRef[] | null = null;
  for (let attempt = 0; attempt < intentos; attempt++) {
    const source = attempt < intentos * 0.75 && preferred.length >= length ? preferred : pool;
    const chileSrc = source.filter((p) => p.cl);
    const chain: PricedRef[] = [pick(chileSrc.length ? chileSrc : source, rng)];
    const used = new Set([chain[0].id]);
    // Niveles en orden variado: se baraja una secuencia que alterna
    const start = Math.floor(rng() * 3);
    while (chain.length < length) {
      const nivel = NIVELES[(start + chain.length + (rng() < 0.3 ? 1 : 0)) % 3];
      const next = pickNext(source, chain, used, rng, duelos, nivel);
      if (!next) break;
      chain.push(next);
      used.add(next.id);
    }
    if (chain.length !== length) continue;
    fallback ??= chain;
    if (chileanDuels(chain) < minChile) continue;
    const s = scoreChain(chain, duelos);
    if (s > bestScore) {
      best = chain;
      bestScore = s;
    }
  }
  return best ?? fallback;
}

/** Pool ordenado por id (el schedule es determinístico). */
export function pricedPool(items: CaroItem[]): PricedRef[] {
  return items
    .filter((i) => !i.retirado) // lo que ya no se vende no entra en partidas nuevas
    .map((i) => ({ id: i.id, precio: i.precio, cat: i.categoria, cl: !!i.chile }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Entrada del schedule: "id@precio" (el precio queda congelado para ese día). */
export const encodeRef = (r: PricedRef) => `${r.id}@${r.precio}`;
export function decodeRef(s: string): PricedRef {
  const at = s.lastIndexOf('@');
  return { id: s.slice(0, at), precio: Number(s.slice(at + 1)) };
}

/** Generador de días futuros: 11 ítems (10 comparaciones), evitando los de ayer. */
export function generateCaroDay(pool: PricedRef[], duelos: Duelos = SIN_DUELOS) {
  return (day: number, ctx: GenerateContext): string[] => {
    const yesterday = new Set((ctx.history[day - 1] ?? []).map((s) => decodeRef(s).id));
    const chain = buildChain(pool, DAILY_ROUNDS + 1, ctx.rng, yesterday, duelos);
    if (!chain) throw new Error(`No se puede armar el día ${day}: faltan ítems verificados con precios distintos`);
    return chain.map(encodeRef);
  };
}

/** Dificultad del infinito: al principio más fáciles; con la racha, más ajustados. */
export function infiniteLevel(streak: number, rng: () => number): Dificultad {
  const pAjustada = Math.min(0.6, 0.15 + 0.04 * streak);
  const pFacil = Math.max(0.1, 0.45 - 0.04 * streak);
  const r = rng();
  return r < pFacil ? 'facil' : r < pFacil + pAjustada ? 'ajustada' : 'media';
}

/**
 * Siguiente ítem del modo infinito: no repetido en la partida (hasta agotar), ≥10% de
 * diferencia y con los mismos criterios de variedad que el diario (`recent` son los
 * últimos ítems mostrados, para no repetir categoría).
 */
export function nextInfinite(
  pool: PricedRef[],
  current: PricedRef,
  used: Set<string>,
  rng = Math.random,
  streak = 0,
  duelos: Duelos = SIN_DUELOS,
  recent: PricedRef[] = [],
): PricedRef | null {
  const chain = [...recent.filter((r) => r.id !== current.id).slice(-1), current];
  const nivel = infiniteLevel(streak, rng);
  return pickNext(pool, chain, used, rng, duelos, nivel, 0.85) ?? pickNext(pool, chain, new Set(), rng, duelos, nivel, 0.85);
}

/**
 * Ítem con el precio congelado de un día. Si ese precio es uno anterior, se muestran
 * su fecha y fuente de entonces (nunca un precio viejo con fecha nueva).
 */
export function itemAt(base: CaroItem, precio: number): CaroItem {
  if (base.precio === precio) return base;
  const h = base.historial?.find((x) => x.precio === precio);
  return h ? { ...base, precio: h.precio, fechaPrecio: h.fecha, fuente: h.fuente, fuenteUrl: h.fuenteUrl } : { ...base, precio };
}

/**
 * Los 11 ítems del diario. Si la partida ya guardó los suyos, se usan esos (así una
 * actualización del catálogo no cambia una partida empezada); si no, salen del
 * schedule con su precio congelado. null si el catálogo ya no tiene alguno.
 */
export function resolveDaily(saved: CaroItem[] | undefined, refs: PricedRef[] | null, byId: Map<string, CaroItem>): CaroItem[] | null {
  if (saved?.length === DAILY_ROUNDS + 1) return saved;
  if (!refs || refs.length !== DAILY_ROUNDS + 1 || refs.some((r) => !byId.has(r.id))) return null;
  // Sin el historial (no hace falta guardarlo en la partida)
  return refs.map((r) => {
    const { historial: _h, ...it } = itemAt(byId.get(r.id)!, r.precio);
    return it;
  });
}

/** Semilla aleatoria para el infinito (no afecta al diario). */
export const randomRng = () => mulberry32(Math.floor(Math.random() * 2 ** 32));

// ---------- compartir ----------

export function buildCaroShare(opts: { number: number; results: boolean[] }): string {
  const score = opts.results.filter(Boolean).length;
  const squares = opts.results.map((r) => (r ? '🟩' : '🟥')).join('');
  return [`¿Qué sale más caro? #${opts.number} 💸 ${score}/${DAILY_ROUNDS}`, squares, shareUrl(GAMES.caro.path)].join('\n');
}
