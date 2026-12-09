/**
 * Estado persistido de Tócate Una (namespace tocateuna:), validado con esquemas.
 */
import { createStore } from '../shared/store';
import type { StatsConfig } from '../shared/stats';
import { arr, bool, int, nullable, obj, oneOf, optional, str } from '../shared/schema';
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

/** Modo «Otra canción»: una partida aparte, sin racha ni estadísticas. */
export interface TocatePractica {
  id: string | null;
  intentos: Intento[];
  status: Estado;
  /** Canciones ya jugadas en práctica, para no repetirlas hasta agotar las disponibles */
  jugadas: string[];
}
const PRACTICA_SCHEMA = obj({ id: nullable(str), intentos: arr(INTENTO), status: oneOf('playing', 'won', 'lost'), jugadas: arr(str) });

export function loadTocatePractica(): TocatePractica {
  const p = tocateStore.loadValid<TocatePractica | null>('practica', PRACTICA_SCHEMA, null);
  if (!p || p.intentos.length > MAX_TRIES) return { id: null, intentos: [], status: 'playing', jugadas: [] };
  const intentos = p.intentos.filter((i) => i.t === 'pasa' || typeof i.id === 'string');
  return { id: p.id ?? null, intentos, status: estadoDe(intentos), jugadas: p.jugadas };
}

export function saveTocatePractica(p: TocatePractica) {
  tocateStore.save('practica', p);
}

export function loadTocateSettings(): TocateSettings {
  return { seenHelp: !!tocateStore.loadValid<Partial<TocateSettings>>('settings', SETTINGS_SCHEMA, {}).seenHelp };
}

export function saveTocateSettings(s: TocateSettings) {
  tocateStore.save('settings', s);
}
