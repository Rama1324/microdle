/**
 * Rumbo al Paine: 7 preguntas abiertas al día; mientras menos común la respuesta,
 * más kilómetros avanza la micro hacia el sur (de Santiago a Torres del Paine).
 * Lógica pura (sin DOM). El módulo se llama "completo" por el nombre anterior del
 * juego: se mantiene para no perder los datos guardados de los jugadores.
 *
 * "Común" se mide con las visitas en es.wikipedia de cada respuesta (60 días):
 * no hay servidor ni datos de otros jugadores, así que es la mejor medida pública
 * de qué tan conocida es una cosa.
 */
import { GAMES } from '../shared/config';
import type { GenerateContext } from '../shared/schedule';
import { shareUrl } from '../shared/share';

export const COMPLETO_EPOCH = GAMES.completo.epoch;
export const COMPLETO_SALT = 'completo-xl';
export const ROUNDS = 7;
export const SECONDS = 25;
/** La micro parte en Santiago (km 0). La meta es Torres del Paine (public/paine/paradas.json). */
export const BASE_KM = 0;
export const GOAL_KM = 1948;

/** 0 muy común · 1 común · 2 poco común · 3 rarísima · 4 la menos vista de todas */
export type Tier = 0 | 1 | 2 | 3 | 4;
export const TIER_KM: Record<Tier, number> = { 0: 100, 1: 180, 2: 260, 3: 340, 4: 420 };
export const TIER_LABEL: Record<Tier, string> = { 0: 'Muy común', 1: 'Común', 2: '¡Poco común!', 3: '¡Rarísima!', 4: '¡La joyita!' };
const TIER_EMOJI: Record<Tier, string> = { 0: '🟫', 1: '🟨', 2: '🟧', 3: '🟥', 4: '🌶️' };

export interface Answer {
  /** Nombre para mostrar */
  n: string;
  t: Tier;
  /** Otras formas aceptadas (ya normalizadas con fold) */
  a: string[];
}

export interface Question {
  id: string;
  /** Preguntas del mismo grupo no salen el mismo día */
  grupo: string;
  texto: string;
  r: Answer[];
}

/** Resultado de un pedido: respuesta aceptada o tiempo agotado. */
export type Played = { q: string; ans: string; t: Tier } | { q: string; timeout: true };

/** Por posición en el ranking de visitas (0 = la más vista; la última es única). */
export function tierFor(rank: number, n: number): Tier {
  if (n > 1 && rank === n - 1) return 4;
  const p = n <= 1 ? 0 : rank / n;
  if (p < 0.1) return 0;
  if (p < 0.3) return 1;
  if (p < 0.6) return 2;
  return 3;
}

/** Minúsculas, sin tildes ni signos, espacios simples. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\u0001/g, 'ñ')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Busca la respuesta escrita entre las válidas. Acepta tildes faltantes, el
 * nombre sin prefijo ("Osorno" por "Volcán Osorno") y errores de tipeo chicos.
 */
export function match(q: Question, input: string): Answer | null {
  const f = fold(input).replace(/^(el|la|los|las)\s+/, '');
  if (f.length < 2) return null;
  for (const ans of q.r) {
    const name = fold(ans.n);
    if (name === f || name.replace(/^(el|la|los|las)\s+/, '') === f || ans.a.includes(f)) return ans;
  }
  if (f.length < 5) return null;
  const max = f.length >= 9 ? 2 : 1;
  let best: Answer | null = null;
  let bestD = max + 1;
  for (const ans of q.r) {
    for (const form of [fold(ans.n), ...ans.a]) {
      const d = lev(f, form, max);
      if (d < bestD) {
        bestD = d;
        best = ans;
      }
    }
  }
  return bestD <= max ? best : null;
}

export const kmFor = (p: Played) => ('timeout' in p ? 0 : TIER_KM[p.t]);
/** Km recorridos (nunca más allá de Torres del Paine). */
export const totalKm = (played: Played[]) => Math.min(GOAL_KM, BASE_KM + played.reduce((s, p) => s + kmFor(p), 0));

export interface Parada {
  nombre: string;
  zona: string;
  lat: number;
  /** Distancia al sur de Santiago */
  km: number;
}

/** Última parada a la que llegó la micro con `km` recorridos. */
export function lastStop(paradas: Parada[], km: number): Parada {
  let best = paradas[0];
  for (const p of paradas) if (p.km <= km) best = p;
  return best;
}

/** Km con separador chileno: 1948 → "1.948". */
export const fmtKm = (km: number) => km.toLocaleString('es-CL');

// ---------- schedule ----------
/**
 * 7 preguntas distintas por día, como máximo una por grupo (no dos líneas de
 * Metro el mismo día) y evitando repetir las de ayer cuando se puede.
 */
export function generateCompletoDay(questions: Question[]) {
  return (day: number, ctx: GenerateContext): string[] => {
    const yesterday = new Set(ctx.history[day - 1] ?? []);
    const shuffled = [...questions].sort(() => 0).map((q) => ({ q, k: ctx.rng() }));
    shuffled.sort((a, b) => a.k - b.k);
    const out: Question[] = [];
    const groups = new Set<string>();
    for (const pass of [0, 1, 2]) {
      for (const { q } of shuffled) {
        if (out.length >= ROUNDS || out.includes(q)) continue;
        if (pass < 2 && groups.has(q.grupo)) continue;
        if (pass < 1 && yesterday.has(q.id)) continue;
        out.push(q);
        groups.add(q.grupo);
      }
    }
    return out.map((q) => q.id);
  };
}

// ---------- compartir ----------
export function buildCompletoShare(opts: { number: number; played: Played[]; parada?: string }): string {
  const km = totalKm(opts.played);
  const row = opts.played.map((p) => ('timeout' in p ? '⬛' : TIER_EMOJI[p.t])).join('');
  const where = km >= GOAL_KM ? ' · ¡llegué a Torres del Paine!' : opts.parada ? ` · llegué a ${opts.parada}` : '';
  return [`Rumbo al Paine #${opts.number} 🚌 ${fmtKm(km)} km${where}`, row, shareUrl(GAMES.completo.path)].join('\n');
}

/**
 * Sugerencias mientras se escribe: respuestas cuyo nombre empieza parecido a
 * lo escrito, o que se parecen al texto completo aunque tenga varios errores
 * ("plaza de aramdawd" → Plaza de Armas). Las más parecidas primero.
 */
export function suggest(q: Question, input: string, limit = 4): Answer[] {
  return scored(q, input)
    .slice(0, limit)
    .map((s) => s.ans);
}

/**
 * Completa al apretar Enter lo que se escribió a medias ("plaza de arm" → Plaza de
 * Armas), sin mostrar opciones. Si dos respuestas calzan casi igual de bien
 * ("plaza de") devuelve 'varias'; si ninguna, null.
 */
export function complete(q: Question, input: string): Answer | 'varias' | null {
  const list = scored(q, input);
  if (!list.length) return null;
  if (list.length > 1 && list[1].d - list[0].d < 0.1) return 'varias';
  return list[0].ans;
}

function scored(q: Question, input: string): { ans: Answer; d: number }[] {
  const f = fold(input).replace(/^(el|la|los|las)\s+/, '');
  if (f.length < 4) return [];
  const scored: { ans: Answer; d: number }[] = [];
  for (const ans of q.r) {
    let best = Infinity;
    for (const raw of [fold(ans.n), ...ans.a]) {
      const form = raw.replace(/^(el|la|los|las)\s+/, '');
      // lo escrito como comienzo del nombre (todavía escribiendo)
      const pre = form.slice(0, f.length);
      const dPre = lev(f, pre, 99) / f.length;
      // también como comienzo de cualquier palabra ("armas" → Plaza de Armas)
      const words = form.split(' ');
      let dWord = Infinity;
      for (let i = 1; i < words.length; i++) {
        const rest = words.slice(i).join(' ');
        if (rest.length >= 3) dWord = Math.min(dWord, lev(f, rest.slice(0, f.length), 99) / f.length + 0.05);
      }
      // el nombre completo con errores
      const dFull = lev(f, form, 99) / Math.max(f.length, form.length);
      best = Math.min(best, f.length >= 4 ? dPre * 0.9 : dPre, dWord, dFull);
    }
    const tol = f.length < 5 ? 0.01 : f.length < 8 ? 0.2 : 0.38;
    if (best <= tol) scored.push({ ans, d: best });
  }
  scored.sort((a, b) => a.d - b.d);
  return scored;
}

/**
 * Corrección al responder: solo si lo escrito se parece al nombre COMPLETO
 * ("plaza de aramdawd" → Plaza de Armas), nunca a un comienzo ("plaza d").
 */
export function autocorrect(q: Question, input: string): Answer | null {
  const f = fold(input).replace(/^(el|la|los|las)\s+/, '');
  if (f.length < 6) return null;
  let best: Answer | null = null;
  let bestD = Infinity;
  for (const ans of q.r) {
    for (const raw of [fold(ans.n), ...ans.a]) {
      const form = raw.replace(/^(el|la|los|las)\s+/, '');
      const d = lev(f, form, 99) / Math.max(f.length, form.length);
      if (d < bestD) {
        bestD = d;
        best = ans;
      }
    }
  }
  return bestD <= 0.4 ? best : null;
}
