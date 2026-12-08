/**
 * Estado persistido de Completo XL (namespace completo:), validado con esquemas.
 */
import { createStore } from '../shared/store';
import type { StatsConfig } from '../shared/stats';
import { arr, bool, int, nullable, obj, oneOf, optional, str, type Schema } from '../shared/schema';
import type { Played } from './game';

export const completoStore = createStore('completo');

/**
 * Buckets por km recorridos: <500, 500–999, 1.000–1.499, 1.500–1.947, Torres del Paine.
 * "Ganar" = llegar a Torres del Paine; la racha cuenta días jugados.
 * (Los datos guardados de cuando el juego era "Completo XL" siguen siendo válidos.)
 */
export const COMPLETO_STATS: StatsConfig = { store: completoStore, buckets: 5, streak: 'play' };
export const bucketFor = (km: number) => (km < 500 ? 0 : km < 1000 ? 1 : km < 1500 ? 2 : km < 1948 ? 3 : 4);
export const BUCKET_LABELS = ['<500', '500+', '1.000+', '1.500+', 'Paine'];

export interface CompletoDaily {
  day: number;
  played: Played[];
  status: 'idle' | 'playing' | 'done';
  /** Hora (ms) en que empezó el pedido actual: recargar no reinicia el reloj */
  startedAt: number | null;
}

const PLAYED: Schema = (v, p = '') => {
  if (!v || typeof v !== 'object') return `se esperaba un pedido${p}`;
  const o = v as Record<string, unknown>;
  if (typeof o.q !== 'string') return `falta la pregunta${p}`;
  if (o.timeout === true) return null;
  return typeof o.ans === 'string' && [0, 1, 2, 3, 4].includes(o.t as number) ? null : `pedido inválido${p}`;
};

const DAILY_SCHEMA = obj({ day: int(), played: arr(PLAYED), status: oneOf('idle', 'playing', 'done'), startedAt: nullable(int()) });
const SETTINGS_SCHEMA = obj({ seenHelp: optional(bool), last: optional(str) });

export function loadCompletoDaily(day: number): CompletoDaily {
  const d = completoStore.loadValid<CompletoDaily | null>('daily', DAILY_SCHEMA, null);
  if (d && d.day === day && d.played.length <= 7) return d;
  return { day, played: [], status: 'idle', startedAt: null };
}

export function saveCompletoDaily(d: CompletoDaily) {
  completoStore.save('daily', d);
}

export function loadSeenHelp(): boolean {
  return !!completoStore.loadValid<{ seenHelp?: boolean }>('settings', SETTINGS_SCHEMA, {}).seenHelp;
}

export function saveSeenHelp() {
  completoStore.save('settings', { seenHelp: true });
}
