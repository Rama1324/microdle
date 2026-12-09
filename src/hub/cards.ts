/**
 * Tarjetas de los juegos (portada y pantalla final de cada juego).
 * Cada tarjeta muestra el estado del día leído de localStorage.
 */
import { GAMES, type GameId } from '../shared/config';
import { dayIndex, puzzleNumber } from '../shared/time';
import { loadDaily } from '../micro/state';
import { loadCaroDaily } from '../caro/state';
import { DAILY_ROUNDS } from '../caro/types';
import { loadCachaiDaily } from '../cachai/state';
import { loadAndenDaily } from '../anden/state';
import { loadCompletoDaily } from '../completo/state';
import { fmtKm, totalKm } from '../completo/game';

// ---------- tarjetas ----------
/** Estado del día; si algo falla al leer, la tarjeta igual se muestra (sin estado). */
function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (e) {
    console.warn('[la-once] No se pudo leer el estado de un juego', e);
    return fallback;
  }
}

function microCard(): string {
  const g = GAMES.micro;
  const day = dayIndex(g.epoch);
  const n = puzzleNumber(day);
  const d = safe(() => loadDaily(day), null);
  let status = `#${n} · por jugar`;
  if (d?.status === 'won') status = `✓ #${n} · resuelto en ${d.guesses.length}/6`;
  else if (d?.status === 'lost') status = `✓ #${n} · jugado`;
  else if (d?.guesses.length) status = `#${n} · en curso ${d.guesses.length}/6`;
  return `
    <li class="card card-micro">
      <a class="card-link" href="${g.path}/">
        <span class="plate" aria-hidden="true"><span class="plate-n">#${n}</span><span class="plate-k">MICRO</span></span>
        <span class="card-body">
          <span class="card-title">${g.title}</span>
          <span class="card-tag">¿Qué micro hace este recorrido?</span>
          <span class="card-status label">${status}</span>
        </span>
      </a>
    </li>`;
}

/**
 * Tarjeta de Caro: un ejemplo chileno fijo. Ese par está vetado en el generador
 * (data/caro-duelos.json → "vetados"), así que nunca adelanta un duelo del diario.
 */
function caroCard(): string {
  const g = GAMES.caro;
  const day = dayIndex(g.epoch);
  const n = puzzleNumber(day);
  const d = safe(() => loadCaroDaily(day), null);
  const score = d ? d.results.filter(Boolean).length : 0;
  const done = d?.status === 'done';
  const playing = !done && (d?.results.length ?? 0) > 0;
  const status = done ? `✓ #${n} · ${score}/${DAILY_ROUNDS}` : playing ? `#${n} · en curso ${d!.results.length}/${DAILY_ROUNDS}` : `#${n} · por jugar`;
  return `
    <li class="card card-caro">
      <a class="card-link receipt" href="${g.path}/">
        <span class="receipt-top label"><span>${g.title}</span><span>N° ${String(n).padStart(4, '0')}</span></span>
        <span class="receipt-row"><span>Completo italiano</span><span>$ ?</span></span>
        <span class="receipt-row"><span>¿O el bus a Valparaíso?</span><span>$ ?</span></span>
        <span class="receipt-total"><span class="card-status label">${status}</span><span class="receipt-amt">$ ???</span></span>
      </a>
    </li>`;
}

function cachaiCard(): string {
  const g = GAMES.cachai;
  const day = dayIndex(g.epoch);
  const n = puzzleNumber(day);
  const d = safe(() => loadCachaiDaily(day), null);
  let status = `#${n} · por jugar`;
  if (d?.status === 'won') status = `✓ #${n} · adivinada en ${d.guesses.length}/6`;
  else if (d?.status === 'lost') status = `✓ #${n} · jugada`;
  else if (d?.guesses.length) status = `#${n} · en curso ${d.guesses.length}/6`;
  return `
    <li class="card card-cachai">
      <a class="card-link" href="${g.path}/">
        <span class="word-tiles" aria-hidden="true"><span class="t-ok">C</span><span class="t-near">A</span><span>C</span><span class="t-ok">H</span><span>A</span><span class="t-ok">I</span></span>
        <span class="card-body">
          <span class="card-title">${g.title}</span>
          <span class="card-tag">${g.tagline}: completo, pololo, cahuín…</span>
          <span class="card-status label">${status}</span>
        </span>
      </a>
    </li>`;
}

function andenCard(): string {
  const g = GAMES.anden;
  const day = dayIndex(g.epoch);
  const n = puzzleNumber(day);
  const d = safe(() => loadAndenDaily(day), null);
  let status = `#${n} · por jugar`;
  if (d?.status === 'won') status = `✓ #${n} · adivinada en ${d.guesses.length}/6`;
  else if (d?.status === 'lost') status = `✓ #${n} · jugada`;
  else if (d?.guesses.length) status = `#${n} · en curso ${d.guesses.length}/6`;
  return `
    <li class="card card-anden">
      <a class="card-link" href="${g.path}/">
        <span class="metro-sign" aria-hidden="true"><span class="metro-m">M</span><span class="metro-q">¿?</span></span>
        <span class="card-body">
          <span class="card-title">${g.title}</span>
          <span class="card-tag">${g.tagline} Una foto que se va alejando.</span>
          <span class="card-status label">${status}</span>
        </span>
      </a>
    </li>`;
}


function completoCard(): string {
  const g = GAMES.completo;
  const day = dayIndex(g.epoch);
  const n = puzzleNumber(day);
  const d = safe(() => loadCompletoDaily(day), null);
  let status = `#${n} · por jugar`;
  if (d?.status === 'done') status = `✓ #${n} · ${fmtKm(totalKm(d.played))} km`;
  else if (d?.played.length) status = `#${n} · en viaje: ${fmtKm(totalKm(d.played))} km`;
  return `
    <li class="card card-completo">
      <a class="card-link" href="${g.path}/">
        <span class="mini-map" aria-hidden="true">${miniRuta()}</span>
        <span class="card-body">
          <span class="card-title">${g.title}</span>
          <span class="card-tag">${g.tagline}</span>
          <span class="card-status label">${status}</span>
        </span>
      </a>
    </li>`;
}

/** Miniatura: franja de Chile con la ruta, la micro a medio camino y las Torres abajo. */
function miniRuta(): string {
  return `<svg viewBox="0 0 80 120" width="80" height="120" preserveAspectRatio="xMidYMid slice">
    <rect width="80" height="120" fill="#2d6c9c"/>
    <path d="M22 0 Q16 30 24 60 Q30 90 30 120 L80 120 L80 0 Z" fill="#8fbf6a"/>
    <path d="M30 120 Q32 100 34 92 L80 92 L80 120 Z" fill="#cbbf8f"/>
    <path d="M62 10 l8 -10 l8 10 z M60 40 l9 -12 l9 12 z M62 70 l8 -11 l8 11 z" fill="#8c86ad"/>
    <path d="M46 0 Q38 30 46 60 Q54 90 46 106" fill="none" stroke="#3b3b3f" stroke-width="7" stroke-linecap="round"/>
    <path d="M46 0 Q38 30 46 60 Q54 90 46 106" fill="none" stroke="#f2c230" stroke-width="1.2" stroke-dasharray="4 4"/>
    <g transform="translate(37 34)"><rect width="14" height="26" rx="3" fill="#f2c230" stroke="#2a211b" stroke-width="1.5"/><rect x="2" y="20" width="10" height="4" rx="1" fill="#3d5a73"/></g>
    <path d="M34 120 L37 100 L40 120 Z M41 120 L44 96 L47 120 Z M48 120 L51 102 L54 120 Z" fill="#d8c8b0" stroke="#6f5f4c" stroke-width="1"/>
  </svg>`;
}

const RENDER: Record<GameId, () => string> = {
  micro: microCard,
  caro: caroCard,
  cachai: cachaiCard,
  anden: andenCard,
  completo: completoCard,
};

/** HTML de las tarjetas, en el orden de la portada, sin las de `except`. */
export function gameCards(except: GameId[] = []): string {
  return (Object.keys(RENDER) as GameId[])
    .filter((id) => !except.includes(id))
    .map((id) => RENDER[id]())
    .join('');
}
