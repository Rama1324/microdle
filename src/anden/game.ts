/**
 * Andén: adivina la estación de Metro por una foto que se va alejando.
 * Lógica pura (sin DOM): la usan el cliente, los scripts y los tests.
 */
import { GAMES } from '../shared/config';
import type { GenerateContext } from '../shared/schedule';
import { pickNoRepeat } from '../shared/schedule';
import { shareUrl } from '../shared/share';
import { hashString, mulberry32 } from '../shared/rng';
import { arrowFor, bearing, haversineKm } from '../micro/game/geo';

export const ANDEN_EPOCH = GAMES.anden.epoch;
export const ANDEN_SALT = 'anden-scl';
export const MAX_TRIES = 6;

/**
 * Zoom de la foto en cada intento: parte muy cerca de un detalle y se aleja
 * con cada error. Al terminar se muestra entera (1×).
 */
export const ZOOMS = [6, 4, 2.8, 2, 1.45, 1.15] as const;

export interface PhotoCredit {
  archivo: string;
  autor: string;
  licencia: string;
  url: string;
}

export interface Station {
  id: string;
  nombre: string;
  lat: number;
  lng: number;
  /** Códigos de línea: "1", "2", "4A"… */
  lineas: string[];
  foto: PhotoCredit | null;
  /** Punto (en %) donde empieza el zoom: la zona con algo reconocible (scripts/focus-anden.ts) */
  foco?: { x: number; y: number };
}

export interface Feedback {
  km: number;
  arrow: string;
  dirLabel: string;
  /** Rumbo en grados (0 = norte) desde la estación intentada hacia la respuesta */
  deg: number;
  /** Líneas de la estación intentada que también pasan por la respuesta */
  shared: string[];
  correct: boolean;
}

/** Minúsculas, sin tildes, para comparar y buscar. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\u0001/g, 'n')
    .trim();
}

export const slugStation = (nombre: string) =>
  fold(nombre)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function feedback(guess: Station, answer: Station): Feedback {
  const correct = guess.id === answer.id;
  const km = correct ? 0 : haversineKm([guess.lat, guess.lng], [answer.lat, answer.lng]);
  const deg = correct ? 0 : bearing([guess.lat, guess.lng], [answer.lat, answer.lng]);
  const { arrow, label } = correct ? { arrow: '✓', label: 'es esta' } : arrowFor(deg);
  return { km, arrow, dirLabel: label, deg: correct ? 0 : Math.round(deg / 45) * 45, shared: guess.lineas.filter((l) => answer.lineas.includes(l)), correct };
}

/** Busca estaciones por texto (sin tildes, por inicio de palabra primero). */
export function search(stations: Station[], q: string, limit = 8): Station[] {
  const f = fold(q);
  if (!f) return [];
  const starts = stations.filter((s) => fold(s.nombre).startsWith(f));
  const words = stations.filter((s) => !starts.includes(s) && fold(s.nombre).split(/[\s-]+/).some((w) => w.startsWith(f)));
  const inner = stations.filter((s) => !starts.includes(s) && !words.includes(s) && fold(s.nombre).includes(f));
  return [...starts, ...words, ...inner].slice(0, limit);
}

/**
 * Punto de la foto donde empieza el zoom (en %), determinístico por día. Se
 * evita el borde (ahí suele haber cielo o piso) y el centro exacto.
 */
export function focusFor(day: number, id: string): { x: number; y: number } {
  const r = mulberry32(hashString(`${ANDEN_SALT}:focus:${day}:${id}`));
  const pick = () => {
    const v = 25 + r() * 50; // 25%..75%
    return Math.abs(v - 50) < 8 ? v + (v < 50 ? -10 : 10) : v;
  };
  return { x: Math.round(pick()), y: Math.round(pick()) };
}

/** Estaciones que pueden ser respuesta: necesitan foto. */
export const answerPool = (stations: Station[]) => stations.filter((s) => s.foto).map((s) => s.id);

export function generateAndenDay(ids: string[]) {
  return (_day: number, ctx: GenerateContext): string[] => [pickNoRepeat(ids, ctx.history, ctx.rng)];
}

/** Cuadrito por cercanía: 🟩 acierto, 🟨 < 2 km, 🟧 < 6 km, 🟥 más lejos. */
export function square(f: Feedback): string {
  if (f.correct) return '🟩';
  if (f.km < 2) return '🟨';
  if (f.km < 6) return '🟧';
  return '🟥';
}

export function buildAndenShare(opts: { number: number; feedbacks: Feedback[]; won: boolean }): string {
  const head = `Andén #${opts.number} 🚇 ${opts.won ? opts.feedbacks.length : 'X'}/${MAX_TRIES}`;
  const row = opts.feedbacks.map(square).join('');
  return [head, row, shareUrl(GAMES.anden.path)].join('\n');
}

export function formatKm(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;
}
