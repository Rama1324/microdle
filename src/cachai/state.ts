/**
 * Estado persistido de Cachai (namespace cachai:), validado con esquemas.
 */
import { createStore } from '../shared/store';
import type { StatsConfig } from '../shared/stats';
import { arr, bool, int, obj, oneOf, optional, str } from '../shared/schema';
import { MAX_TRIES } from './game';

export const cachaiStore = createStore('cachai');

/** dist[i] = ganadas en i+1 intentos; racha de días ganados. */
export const CACHAI_STATS: StatsConfig = { store: cachaiStore, buckets: MAX_TRIES, streak: 'win' };

export interface CachaiDaily {
  day: number;
  guesses: string[];
  status: 'playing' | 'won' | 'lost';
  /** Si abrió la pista (la frase con la palabra tapada) */
  hint: boolean;
}

export interface CachaiSettings {
  seenHelp: boolean;
}

const DAILY_SCHEMA = obj({ day: int(), guesses: arr(str), status: oneOf('playing', 'won', 'lost'), hint: optional(bool) });
const SETTINGS_SCHEMA = obj({ seenHelp: optional(bool) });

export function loadCachaiDaily(day: number): CachaiDaily {
  const d = cachaiStore.loadValid<CachaiDaily | null>('daily', DAILY_SCHEMA, null);
  if (d && d.day === day && d.guesses.length <= MAX_TRIES) return { ...d, hint: !!d.hint };
  return { day, guesses: [], status: 'playing', hint: false };
}

export function saveCachaiDaily(d: CachaiDaily) {
  cachaiStore.save('daily', d);
}

export function loadCachaiSettings(): CachaiSettings {
  return { seenHelp: !!cachaiStore.loadValid<Partial<CachaiSettings>>('settings', SETTINGS_SCHEMA, {}).seenHelp };
}

export function saveCachaiSettings(s: CachaiSettings) {
  cachaiStore.save('settings', s);
}
