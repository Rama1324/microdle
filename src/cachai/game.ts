/**
 * Cachai: la palabra chilena del día. Lógica pura (sin DOM), la usan el cliente,
 * los scripts y los tests.
 */
import { GAMES } from '../shared/config';
import type { GenerateContext } from '../shared/schedule';
import { pickNoRepeat } from '../shared/schedule';
import { shareUrl } from '../shared/share';
import { dateForDay } from '../shared/time';

export const CACHAI_EPOCH = GAMES.cachai.epoch;
export const CACHAI_SALT = 'cachai-cl';
export const MAX_TRIES = 6;
export const MIN_LEN = 4;
export const MAX_LEN = 8;

export interface Palabra {
  /** Forma escrita con tildes, en minúsculas ("bacán") */
  palabra: string;
  categoria: string;
  significado: string;
  /** Frase que contiene la palabra (sirve de pista con la palabra tapada) */
  ejemplo: string;
  /** Palabra poco conocida: solo sale los domingos */
  dificil?: boolean;
}

export type Mark = 'ok' | 'near' | 'miss';

/** Letras para jugar: minúsculas, sin tildes ni diéresis, pero la ñ se mantiene. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\u0001/g, 'ñ');
}

/** Id estable de una palabra (la forma normalizada). */
export const wordId = (p: Palabra) => normalize(p.palabra);

export const VALID_WORD = /^[a-zñ]+$/;

/** Feedback tipo "letra en su lugar / está en otro lugar / no está", con letras repetidas bien contadas. */
export function score(guess: string, answer: string): Mark[] {
  const g = [...guess];
  const a = [...answer];
  const marks: Mark[] = g.map(() => 'miss');
  const left = new Map<string, number>();
  a.forEach((ch, i) => {
    if (g[i] === ch) marks[i] = 'ok';
    else left.set(ch, (left.get(ch) ?? 0) + 1);
  });
  g.forEach((ch, i) => {
    if (marks[i] === 'ok') return;
    const n = left.get(ch) ?? 0;
    if (n > 0) {
      marks[i] = 'near';
      left.set(ch, n - 1);
    }
  });
  return marks;
}

/** Mejor estado conocido de cada letra, para pintar el teclado. */
export function keyStates(guesses: string[], answer: string): Map<string, Mark> {
  const rank: Record<Mark, number> = { miss: 0, near: 1, ok: 2 };
  const out = new Map<string, Mark>();
  for (const g of guesses) {
    score(g, answer).forEach((m, i) => {
      const ch = [...g][i];
      const prev = out.get(ch);
      if (!prev || rank[m] > rank[prev]) out.set(ch, m);
    });
  }
  return out;
}

/** La frase de ejemplo con la palabra tapada (▢ por letra). */
export function maskedExample(p: Palabra): string {
  const re = new RegExp(p.palabra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  return p.ejemplo.replace(re, (m) => '▢'.repeat([...m].length));
}

/** Largo en letras (la ñ cuenta como una). */
export const wordLength = (w: string) => [...normalize(w)].length;

// ---------- validación del catálogo ----------
export interface CatalogCheck {
  errors: string[];
  words: Palabra[];
}

export function validateCatalog(source: unknown): CatalogCheck {
  const errors: string[] = [];
  const words: Palabra[] = [];
  if (!Array.isArray(source)) return { errors: ['data/palabras.json debe ser una lista'], words };
  const seen = new Set<string>();
  source.forEach((raw: Partial<Palabra>, i) => {
    const where = `palabra ${i + 1}${raw?.palabra ? ` (${raw.palabra})` : ''}`;
    if (!raw || typeof raw.palabra !== 'string') return void errors.push(`${where}: falta "palabra"`);
    const id = normalize(raw.palabra.trim());
    if (!VALID_WORD.test(id)) errors.push(`${where}: solo letras, sin espacios`);
    const len = [...id].length;
    if (len < MIN_LEN || len > MAX_LEN) errors.push(`${where}: debe tener entre ${MIN_LEN} y ${MAX_LEN} letras (tiene ${len})`);
    if (seen.has(id)) errors.push(`${where}: repetida`);
    seen.add(id);
    for (const f of ['categoria', 'significado', 'ejemplo'] as const) {
      if (typeof raw[f] !== 'string' || !raw[f]!.trim()) errors.push(`${where}: falta "${f}"`);
    }
    if (typeof raw.ejemplo === 'string' && !raw.ejemplo.toLowerCase().includes(raw.palabra.toLowerCase())) {
      errors.push(`${where}: el ejemplo debe contener la palabra tal cual ("${raw.palabra}")`);
    }
    words.push({
      palabra: raw.palabra.trim().toLowerCase(),
      categoria: String(raw.categoria ?? '').trim(),
      significado: String(raw.significado ?? '').trim(),
      ejemplo: String(raw.ejemplo ?? '').trim(),
      ...(raw.dificil === true ? { dificil: true } : {}),
    });
  });
  return { errors, words };
}

// ---------- schedule ----------
/** El domingo (calendario de Santiago) toca palabra difícil. */
export const isHardDay = (day: number) => new Date(`${dateForDay(CACHAI_EPOCH, day)}T12:00:00Z`).getUTCDay() === 0;

/**
 * Un día = el id de una palabra. Lunes a sábado salen palabras conocidas y el
 * domingo una difícil; dentro de cada grupo no se repite hasta agotarlo.
 */
export function generateCachaiDay(words: Palabra[]) {
  const easy = words.filter((w) => !w.dificil).map(wordId);
  const hard = words.filter((w) => w.dificil).map(wordId);
  return (day: number, ctx: GenerateContext): string[] => {
    const pool = isHardDay(day) && hard.length ? hard : easy.length ? easy : hard;
    return [pickNoRepeat(pool, ctx.history, ctx.rng)];
  };
}

// ---------- compartir ----------
const EMOJI: Record<Mark, string> = { ok: '🟩', near: '🟨', miss: '⬛' };

export function buildCachaiShare(opts: { number: number; guesses: string[]; answer: string; won: boolean; hint: boolean }): string {
  const rows = opts.guesses.map((g) => score(g, opts.answer).map((m) => EMOJI[m]).join(''));
  const head = `Cachai #${opts.number} 🇨🇱 ${opts.won ? opts.guesses.length : 'X'}/${MAX_TRIES}${opts.hint ? ' (con pista)' : ''}`;
  return [head, ...rows, shareUrl(GAMES.cachai.path)].join('\n');
}
