/**
 * Estado persistido de Andén (namespace anden:), validado con esquemas.
 */
import { createStore } from '../shared/store';
import type { StatsConfig } from '../shared/stats';
import { arr, bool, int, obj, oneOf, optional, str } from '../shared/schema';
import { MAX_TRIES } from './game';

export const andenStore = createStore('anden');

/** dist[i] = ganadas en i+1 intentos; racha de días ganados. */
export const ANDEN_STATS: StatsConfig = { store: andenStore, buckets: MAX_TRIES, streak: 'win' };

export interface AndenDaily {
  day: number;
  /** ids de las estaciones intentadas */
  guesses: string[];
  status: 'playing' | 'won' | 'lost';
}

const DAILY_SCHEMA = obj({ day: int(), guesses: arr(str), status: oneOf('playing', 'won', 'lost') });
const SETTINGS_SCHEMA = obj({ seenHelp: optional(bool) });

export function loadAndenDaily(day: number): AndenDaily {
  const d = andenStore.loadValid<AndenDaily | null>('daily', DAILY_SCHEMA, null);
  if (d && d.day === day && d.guesses.length <= MAX_TRIES) return d;
  return { day, guesses: [], status: 'playing' };
}

export function saveAndenDaily(d: AndenDaily) {
  andenStore.save('daily', d);
}

export function loadSeenHelp(): boolean {
  return !!andenStore.loadValid<{ seenHelp?: boolean }>('settings', SETTINGS_SCHEMA, {}).seenHelp;
}

export function saveSeenHelp() {
  andenStore.save('settings', { seenHelp: true });
}
