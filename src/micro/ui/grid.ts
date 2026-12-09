import type { Feedback, Level3 } from '../types';
import { MAX_GUESSES } from '../types';
import { formatKm, overlapLevel } from '../game/feedback';

type CellState = Level3 | 'neutral';

interface Cell {
  main: string;
  sub?: string;
  state: CellState;
  label: string;
}

/** Símbolo además del color (accesibilidad para daltónicos). */
const MARK: Record<CellState, string> = { all: '✓', some: '≈', none: '✗', neutral: '' };

export const COLUMNS = ['Micro', 'Coincide', 'Distancia', 'Comunas', 'Zona'];

/** Duración del flip por celda y desfase entre celdas (ms). Deben calzar con --flip-ms y --flip-stagger de tokens.css. */
export const FLIP_MS = 450;
export const FLIP_STAGGER = 180;
const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** Espera hasta que termina de voltearse la fila. Con movimiento reducido no hay espera. */
export const rowRevealMs = () => (reduced() ? 0 : FLIP_STAGGER * (COLUMNS.length - 1) + FLIP_MS);

/**
 * Flecha dibujada (la misma de Andén), no un carácter: en algunos sistemas la
 * tipografía no trae ↗ y la celda mostraba un rectángulo vacío.
 */
const ARROW_DEG: Record<string, number> = { '↑': 0, '↗': 45, '→': 90, '↘': 135, '↓': 180, '↙': 225, '←': 270, '↖': 315 };
function arrowSvg(arrow: string): string {
  const deg = ARROW_DEG[arrow];
  if (deg == null) {
    // mismo centro (o acierto): un blanco dibujado
    return '<svg class="dir-arrow" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>';
  }
  return `<svg class="dir-arrow" viewBox="0 0 24 24" style="transform:rotate(${deg}deg)"><path d="M12 3 L19 12 H14.5 V21 H9.5 V12 H5 Z"/></svg>`;
}

function cellsFor(f: Feedback): Cell[] {
  const ov = f.correct ? 'all' : overlapLevel(f.overlap);
  const distState: CellState = f.correct ? 'all' : f.distKm <= 5 ? 'some' : 'none';
  const zonaState: CellState = f.sameZona ? 'all' : 'none';
  const comunasTxt = { all: 'todas en común', some: 'algunas en común', none: 'ninguna en común' }[f.comunas];
  return [
    {
      main: f.id,
      state: f.correct ? 'all' : 'neutral',
      label: `Micro ${f.id}${f.correct ? ', correcta' : ''}`,
    },
    { main: `${f.overlap}%`, state: ov, label: `El trazado coincide un ${f.overlap} por ciento` },
    {
      main: arrowSvg(f.correct ? '◎' : f.arrow),
      sub: f.correct ? '0km' : formatKm(f.distKm),
      state: distState,
      label: f.correct
        ? 'Distancia 0 kilómetros'
        : `Distancia ${formatKm(f.distKm).replace('km', ' kilómetros')} hacia el ${f.arrowLabel}`,
    },
    {
      main: String(f.comunasShared),
      state: f.comunas,
      label: `Comunas: ${f.comunasShared} ${f.comunasShared === 1 ? 'comuna' : 'comunas'}, ${comunasTxt}`,
    },
    { main: f.sameZona ? 'Misma' : 'Otra', state: zonaState, label: f.sameZona ? 'Misma zona' : 'Otra zona' },
  ];
}

export function renderGrid(root: HTMLElement, feedback: Feedback[], animateIndex: number | null) {
  root.innerHTML = '';
  root.setAttribute('role', 'table');
  root.setAttribute('aria-label', 'Intentos');

  const head = document.createElement('div');
  head.className = 'grid-row grid-head';
  head.setAttribute('role', 'row');
  for (const c of COLUMNS) {
    const h = document.createElement('div');
    h.className = 'grid-label';
    h.setAttribute('role', 'columnheader');
    h.textContent = c;
    head.appendChild(h);
  }
  root.appendChild(head);

  for (let r = 0; r < MAX_GUESSES; r++) {
    const row = document.createElement('div');
    row.className = 'grid-row';
    row.setAttribute('role', 'row');
    const f = feedback[r];
    if (!f) {
      if (r === feedback.length) row.classList.add('is-next');
      row.setAttribute('aria-label', `Intento ${r + 1}, vacío`);
      for (let c = 0; c < COLUMNS.length; c++) {
        const cell = document.createElement('div');
        cell.className = 'cell empty';
        cell.setAttribute('role', 'cell');
        cell.setAttribute('aria-hidden', 'true');
        row.appendChild(cell);
      }
    } else {
      const animate = r === animateIndex;
      cellsFor(f).forEach((c, i) => {
        const cell = document.createElement('div');
        cell.className = `cell s-${c.state}${animate ? ' flip' : ''}`;
        cell.style.setProperty('--i', String(i));
        cell.setAttribute('role', 'cell');
        cell.setAttribute('aria-label', c.label);
        cell.innerHTML =
          `<span class="cell-main" aria-hidden="true">${c.main}</span>` +
          (c.sub ? `<span class="cell-sub" aria-hidden="true">${c.sub}</span>` : '') +
          (MARK[c.state] ? `<span class="cell-mark" aria-hidden="true">${MARK[c.state]}</span>` : '');
        row.appendChild(cell);
      });
    }
    root.appendChild(row);
  }
}

/** Una frase que explica el último intento, debajo de la grilla. */
export function summaryText(f: Feedback): string {
  if (f.correct) return '';
  const where =
    f.distKm < 0.05
      ? 'El centro de la micro buscada está en el mismo lugar que el de la tuya'
      : `El centro de la micro buscada queda ${formatKm(f.distKm).replace('km', ' km')} al ${f.arrowLabel} del de la ${f.id}`;
  const coincide = f.overlap > 0 ? `Sus recorridos coinciden en un ${f.overlap} %` : 'Sus recorridos no se tocan';
  const comunas =
    f.comunasShared === 0
      ? 'no comparten comunas'
      : f.comunas === 'all'
        ? 'pasan por las mismas comunas'
        : `comparten ${f.comunasShared} ${f.comunasShared === 1 ? 'comuna' : 'comunas'}`;
  const zona = f.sameZona ? 'Es de la misma zona.' : 'Es de otra zona.';
  return `${where}. ${coincide} y ${comunas}. ${zona}`;
}

/** Resumen hablado para lectores de pantalla. */
export function announceText(f: Feedback): string {
  if (f.correct) return `¡Correcto! Era la ${f.id}.`;
  return cellsFor(f)
    .map((c) => c.label)
    .join('. ');
}
