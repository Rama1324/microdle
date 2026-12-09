/**
 * Estado persistido de Tócate Una (namespace tocateuna:), validado con esquemas.
 */
import { createStore } from '../shared/store';
import type { StatsConfig } from '../shared/stats';
import { arr, bool, int, obj, oneOf, optional, str } from '../shared/schema';
import { estadoDe, MAX_TRIES, type Estado, type Intento } from './game';

export const tocateStore = createStore('tocateuna');

/** dist[i] = ganadas en el corte i (1, 2, 4, 7, 11 o 16 s); racha de días ganados. */
export const TOCATE_STATS: StatsConfig = { store: tocateStore, buckets: MAX_TRIES, streak: 'win' };

export interface TocateDaily {
  day: number;
  intentos: Intento[];
  status: Estado;
}

export interface TocateSettings {
  seenHelp: boolean;
}

const INTENTO = obj({ t: oneOf('pasa', 'error', 'acierto'), id: optional(str) });
const DAILY_SCHEMA = obj({ day: int(), intentos: arr(INTENTO), status: oneOf('playing', 'won', 'lost') });
const SETTINGS_SCHEMA = obj({ seenHelp: optional(bool) });

export function loadTocateDaily(day: number): TocateDaily {
  const d = tocateStore.loadValid<TocateDaily | null>('daily', DAILY_SCHEMA, null);
  if (d && d.day === day && d.intentos.length <= MAX_TRIES) {
    // El estado se recalcula desde los intentos: un guardado a medias no puede contradecirlos
    const intentos = d.intentos.filter((i) => i.t === 'pasa' || typeof i.id === 'string');
    return { day, intentos, status: estadoDe(intentos) };
  }
  return { day, intentos: [], status: 'playing' };
}

export function saveTocateDaily(d: TocateDaily) {
  tocateStore.save('daily', d);
}

export function loadTocateSettings(): TocateSettings {
  return { seenHelp: !!tocateStore.loadValid<Partial<TocateSettings>>('settings', SETTINGS_SCHEMA, {}).seenHelp };
}

export function saveTocateSettings(s: TocateSettings) {
  tocateStore.save('settings', s);
}
