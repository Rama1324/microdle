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
import { GOAL_KM, fmtKm, totalKm } from '../completo/game';
import { loadTocateDaily } from '../tocateuna/state';
import { CORTES, segundosGanados } from '../tocateuna/game';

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
  if (d?.status === 'won') status = `✓ #${n} · resuelto&nbsp;·&nbsp;${d.guesses.length}/6`;
  else if (d?.status === 'lost') status = `✓ #${n} · jugado`;
  else if (d?.guesses.length) status = `#${n} · en curso&nbsp;${d.guesses.length}/6`;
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
  const status = done ? `✓ #${n} · aciertos` : playing ? `#${n} · en curso&nbsp;${d!.results.length}/${DAILY_ROUNDS}` : `#${n} · por jugar`;
  // Terminada, la cifra grande es el puntaje; antes, el precio por descubrir
  const amt = done ? `${score}/${DAILY_ROUNDS}` : '$ ???';
  return `
    <li class="card card-caro">
      <a class="card-link receipt" href="${g.path}/">
        <span class="receipt-top label"><span>${g.title}</span><span>N° ${String(n).padStart(4, '0')}</span></span>
        <span class="receipt-row"><span>Completo italiano</span><span>$ ?</span></span>
        <span class="receipt-row"><span>¿O el bus a Valparaíso?</span><span>$ ?</span></span>
        <span class="receipt-total"><span class="card-status label">${status}</span><span class="receipt-amt">${amt}</span></span>
      </a>
    </li>`;
}

function cachaiCard(): string {
  const g = GAMES.cachai;
  const day = dayIndex(g.epoch);
  const n = puzzleNumber(day);
  const d = safe(() => loadCachaiDaily(day), null);
  let status = `#${n} · por jugar`;
  if (d?.status === 'won') status = `✓ #${n} · resuelto&nbsp;·&nbsp;${d.guesses.length}/6`;
  else if (d?.status === 'lost') status = `✓ #${n} · jugada`;
  else if (d?.guesses.length) status = `#${n} · en curso&nbsp;${d.guesses.length}/6`;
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
  if (d?.status === 'won') status = `✓ #${n} · resuelto&nbsp;·&nbsp;${d.guesses.length}/6`;
  else if (d?.status === 'lost') status = `✓ #${n} · jugada`;
  else if (d?.guesses.length) status = `#${n} · en curso&nbsp;${d.guesses.length}/6`;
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
        <span class="card-body">
          <span class="card-title">${g.title}</span>
          <span class="card-tag">${g.tagline}</span>
          <span class="card-status label">${status}</span>
        </span>
        <span class="road" aria-hidden="true">${carretera()}</span>
      </a>
    </li>`;
}

/**
 * Ilustración horizontal: la micro por la Ruta 5 pasando junto a un letrero
 * verde de carretera. Pocas formas planas, un solo trazo de tinta; las Torres
 * aparecen una vez, al fondo, como destino.
 */
function carretera(): string {
  const INK = '#17191b';
  return `<svg viewBox="0 0 480 150" preserveAspectRatio="xMidYMax slice">
    <rect width="480" height="150" fill="#cfe3ec"/>
    <path d="M300 104 L322 52 L330 64 L338 40 L348 62 L356 46 L380 104 Z" fill="#8c86ad"/>
    <path d="M330 64 L338 40 L346 58 L341 54 L336 62 Z M348 62 L356 46 L362 58 L357 56 Z" fill="#f4f1ea"/>
    <rect y="100" width="480" height="50" fill="#a9c47f"/>
    <rect y="112" width="480" height="26" fill="#3b3b3f"/>
    <path d="M0 125 H480" stroke="#f2c230" stroke-width="2.5" stroke-dasharray="18 14"/>
    <g transform="translate(378 34)">
      <rect x="20" y="40" width="5" height="40" fill="${INK}"/><rect x="58" y="40" width="5" height="40" fill="${INK}"/>
      <rect width="84" height="48" rx="4" fill="#1f6b3e" stroke="#fff" stroke-width="2"/>
      <text x="42" y="19" text-anchor="middle" font-family="Chivo, Arial, sans-serif" font-size="12" font-weight="700" fill="#fff">T. del Paine</text>
      <text x="42" y="37" text-anchor="middle" font-family="Chivo Mono, monospace" font-size="13" font-weight="700" fill="#fff">${fmtKm(GOAL_KM)} km</text>
    </g>
    <g transform="translate(150 78)">
      <rect x="0" y="0" width="120" height="42" rx="6" fill="#f2c230" stroke="${INK}" stroke-width="3"/>
      <rect x="10" y="7" width="20" height="14" rx="2" fill="#3d5a73"/><rect x="36" y="7" width="20" height="14" rx="2" fill="#3d5a73"/>
      <rect x="62" y="7" width="20" height="14" rx="2" fill="#3d5a73"/><rect x="88" y="7" width="24" height="22" rx="2" fill="#3d5a73"/>
      <circle cx="26" cy="42" r="8" fill="${INK}"/><circle cx="96" cy="42" r="8" fill="${INK}"/>
      <circle cx="26" cy="42" r="3" fill="#bbb"/><circle cx="96" cy="42" r="3" fill="#bbb"/>
    </g>
  </svg>`;
}

/** Tócate Una: etiqueta de disco y la franja de seis cortes, con el primero sonando. */
function tocateCard(): string {
  const g = GAMES.tocateuna;
  const day = dayIndex(g.epoch);
  const n = puzzleNumber(day);
  const d = safe(() => loadTocateDaily(day), null);
  let status = `#${n} · por jugar`;
  const s = d ? segundosGanados(d.intentos) : null;
  if (d?.status === 'won') status = `✓ #${n} · la sacó en&nbsp;${s}&nbsp;s`;
  else if (d?.status === 'lost') status = `✓ #${n} · completado`;
  else if (d?.intentos.length) status = `#${n} · en curso&nbsp;${d.intentos.length}/6`;
  const total = CORTES[CORTES.length - 1];
  const franja = CORTES.map((c, i) => `<i style="flex:${c - (CORTES[i - 1] ?? 0)}"${i === 0 ? ' class="on"' : ''}></i>`).join('');
  return `
    <li class="card card-tocate">
      <a class="card-link" href="${g.path}/">
        <span class="disc" aria-hidden="true"><span class="disc-l">1 s</span></span>
        <span class="card-body">
          <span class="card-title">${g.title}</span>
          <span class="card-tag">${g.tagline}</span>
          <span class="mini-franja" aria-hidden="true" data-total="${total}">${franja}</span>
          <span class="card-status label">${status}</span>
        </span>
      </a>
    </li>`;
}

const RENDER: Record<GameId, () => string> = {
  micro: microCard,
  caro: caroCard,
  cachai: cachaiCard,
  anden: andenCard,
  completo: completoCard,
  tocateuna: tocateCard,
};

/** HTML de las tarjetas, en el orden de la portada, sin las de `except`. */
export function gameCards(except: GameId[] = []): string {
  return (Object.keys(RENDER) as GameId[])
    .filter((id) => !except.includes(id))
    .map((id) => RENDER[id]())
    .join('');
}
