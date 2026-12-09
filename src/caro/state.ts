/**
 * Estado persistido de "¿Qué sale más caro?" (namespace caro:), validado con esquemas.
 */
import { createStore } from '../shared/store';
import type { StatsConfig } from '../shared/stats';
import { arr, bool, int, nullable, obj, oneOf, optional, str } from '../shared/schema';
import { DAILY_ROUNDS, type CaroItem } from './types';

export const caroStore = createStore('caro');

/** Diario: distribución de puntajes 0..10, racha de días jugados. */
export const CARO_STATS: StatsConfig = { store: caroStore, buckets: DAILY_ROUNDS + 1, streak: 'play' };

export interface CaroDaily {
  day: number;
  /** Resultado de cada comparación jugada (true = acierto) */
  results: boolean[];
  status: 'playing' | 'done';
  /**
   * Los 11 ítems del día tal como se mostraron (nombre, precio, fuente, foto). Se
   * guardan al empezar: si después se actualiza el catálogo, la partida empezada
   * sigue con las mismas cosas y el mismo puntaje.
   */
  items?: CaroItem[];
}

/** Partida de infinito en curso (sobrevive a una recarga). */
export interface CaroInfinite {
  a: CaroItem;
  b: CaroItem;
  /** Ítems ya mostrados en la partida (para no repetir) */
  used: string[];
  score: number;
  over: boolean;
}

export interface CaroSettings {
  seenHelp: boolean;
}

/** Lo mínimo para mostrar un ítem guardado (los demás campos son opcionales). */
const ITEM_SCHEMA = obj({ id: str, item: str, precio: int(1), categoria: str, fuente: str, fuenteUrl: str, fechaPrecio: str, imagen: str });
const DAILY_SCHEMA = obj({
  day: int(),
  results: arr(bool),
  status: oneOf('playing', 'done'),
  items: optional(arr(ITEM_SCHEMA, { len: DAILY_ROUNDS + 1 })),
});
const INF_SCHEMA = obj({ a: ITEM_SCHEMA, b: ITEM_SCHEMA, used: arr(str), score: int(0), over: bool });
const RECORD_SCHEMA = obj({ record: int(0) });
const SETTINGS_SCHEMA = obj({ seenHelp: optional(bool) });

export function loadCaroDaily(day: number): CaroDaily {
  const d = caroStore.loadValid<CaroDaily | null>('daily', DAILY_SCHEMA, null);
  if (d && d.day === day && d.results.length <= DAILY_ROUNDS) return d;
  return { day, results: [], status: 'playing' };
}

export function saveCaroDaily(d: CaroDaily) {
  caroStore.save('daily', d);
}

export function loadInfinite(): CaroInfinite | null {
  return caroStore.loadValid<CaroInfinite | null>('run', nullable(INF_SCHEMA), null);
}

export function saveInfinite(r: CaroInfinite | null) {
  caroStore.save('run', r);
}

export function loadRecord(): number {
  return caroStore.loadValid<{ record: number }>('infinite', RECORD_SCHEMA, { record: 0 }).record;
}

export function saveRecord(record: number) {
  caroStore.save('infinite', { record });
}

export function loadCaroSettings(): CaroSettings {
  return { seenHelp: !!caroStore.loadValid<Partial<CaroSettings>>('settings', SETTINGS_SCHEMA, {}).seenHelp };
}

export function saveCaroSettings(s: CaroSettings) {
  caroStore.save('settings', s);
}
