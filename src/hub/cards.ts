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
import { totalM } from '../completo/game';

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
        <span class="receipt-row"><span>Esto</span><span>?</span></span>
        <span class="receipt-row"><span>¿O esto?</span><span>?</span></span>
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
  if (d?.status === 'done') status = `✓ #${n} · ${totalM(d.played)} m`;
  else if (d?.played.length) status = `#${n} · pedido ${d.played.length + 1} de 7`;
  return `
    <li class="card card-completo">
      <a class="card-link" href="${g.path}/">
        <span class="mini-tray" aria-hidden="true">${miniCompleto()}</span>
        <span class="card-body">
          <span class="card-title">${g.title}</span>
          <span class="card-tag">${g.tagline}</span>
          <span class="card-status label">${status}</span>
        </span>
      </a>
    </li>`;
}

/** Miniatura: completo italiano tan largo que una punta se sale de la bandeja. */
function miniCompleto(): string {
  return `<svg viewBox="0 0 140 90" width="140" height="90" overflow="visible">
    <ellipse cx="58" cy="46" rx="54" ry="34" fill="#c9ced2" stroke="#17191b" stroke-width="2.5"/>
    <ellipse cx="58" cy="46" rx="44" ry="25" fill="#f3e7c8"/>
    <g transform="rotate(-14 70 46)">
      <rect x="2" y="34" width="150" height="24" rx="12" fill="#d9a35b" stroke="#17191b" stroke-width="2.5"/>
      <rect x="6" y="38" width="142" height="9" rx="4.5" fill="#b4472f"/>
      ${Array.from({ length: 9 }, (_, i) => `<rect x="${10 + i * 15}" y="${36 + (i % 2) * 3}" width="6" height="6" rx="1" fill="#e5483b"/>`).join('')}
      ${Array.from({ length: 8 }, (_, i) => `<rect x="${17 + i * 15}" y="${40 - (i % 2) * 2}" width="8" height="6" rx="2" fill="#7aa83f"/>`).join('')}
      <path d="M8 44 q6 -6 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0" fill="none" stroke="#fffaf0" stroke-width="2.5" stroke-linecap="round"/>
    </g>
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
