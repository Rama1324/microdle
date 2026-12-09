import '../shared/base.css';
import './anden.css';
import {
  ANDEN_EPOCH,
  ANDEN_SALT,
  buildAndenShare,
  feedback,
  focusFor,
  fold,
  formatKm,
  MAX_TRIES,
  search,
  ZOOMS,
  type Station,
} from './game';
import { ANDEN_STATS, loadAndenDaily, loadSeenHelp, saveAndenDaily, saveSeenHelp, type AndenDaily } from './state';
import { entryForDay, type ScheduleFile } from '../shared/schedule';
import { dateForDay, dayIndex, formatCountdown, msUntilNextDay, puzzleNumber } from '../shared/time';
import { hashString, mulberry32 } from '../shared/rng';
import { getStats, recordResult } from '../shared/stats';
import { recordDailyPlayed } from '../shared/activity';
import { shareResult } from '../shared/share';
import { bindThemeRadios, initTheme } from '../shared/theme';
import { openDialog, renderStats, setupDialogs } from '../shared/ui/dialogs';
import { announce, startCountdown, toast } from '../shared/ui/toast';
import { icons } from '../shared/ui/icons';
import { haptic, HAPTIC, hapticsEnabled, reducedMotion, setHapticsEnabled } from '../shared/ui/haptics';

type Mode = 'daily' | 'practice';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- estado ----------
const params = new URLSearchParams(location.search);
if (params.has('hoy')) history.replaceState(null, '', location.pathname);
const today = dayIndex(ANDEN_EPOCH);
let mode: Mode = params.get('modo') === 'practica' ? 'practice' : 'daily';

let stations: Station[] = [];
let byId = new Map<string, Station>();
let dailyAnswer: Station | null = null;
let daily: AndenDaily = loadAndenDaily(today);
let practice: { answer: Station; guesses: string[]; status: AndenDaily['status']; seed: number } | null = null;
let active = -1; // sugerencia resaltada

/** Colores de identificación de cada línea (texto con contraste suficiente). */
const LINE_COLORS: Record<string, [bg: string, fg: string]> = {
  '1': ['#e2231a', '#fff'],
  '2': ['#fcb813', '#17191b'],
  '3': ['#8b5a2b', '#fff'],
  '4': ['#1e5aa8', '#fff'],
  '4A': ['#36a9e1', '#17191b'],
  '5': ['#1b9e44', '#fff'],
  '6': ['#8c4799', '#fff'],
  '7': ['#6d6e71', '#fff'],
};

// ---------- DOM fijo ----------
$('btn-home').innerHTML = icons.home;
$('btn-help').innerHTML = icons.help;
$('btn-stats').innerHTML = icons.stats;
$('btn-settings').innerHTML = icons.settings;
setupDialogs();
initTheme();
bindThemeRadios();
const hapt = $<HTMLInputElement>('opt-haptics');
hapt.checked = hapticsEnabled();
hapt.addEventListener('change', () => setHapticsEnabled(hapt.checked));

// ---------- partida actual ----------
interface Game {
  answer: Station;
  guesses: string[];
  status: AndenDaily['status'];
  focus: { x: number; y: number };
}

function current(): Game | null {
  if (mode === 'daily') {
    if (!dailyAnswer) return null;
    return { answer: dailyAnswer, guesses: daily.guesses, status: daily.status, focus: dailyAnswer.foco ?? focusFor(today, dailyAnswer.id) };
  }
  if (!practice) return null;
  return { answer: practice.answer, guesses: practice.guesses, status: practice.status, focus: practice.answer.foco ?? focusFor(practice.seed, practice.answer.id) };
}

function update(patch: Partial<Pick<Game, 'guesses' | 'status'>>) {
  if (mode === 'daily') {
    daily = { ...daily, ...patch };
    saveAndenDaily(daily);
  } else if (practice) practice = { ...practice, ...patch };
}

// ---------- render ----------
const lineChip = (l: string, ok = false) => {
  const [bg, fg] = LINE_COLORS[l] ?? ['#6d6e71', '#fff'];
  return `<span class="line-chip${ok ? ' is-shared' : ''}" style="--lc:${bg};--lf:${fg}" title="Línea ${l}${ok ? ' (compartida)' : ''}">L${l}${ok ? ' ✓' : ''}</span>`;
};

function renderPhoto() {
  const g = current();
  const box = $('photo-img');
  if (!g) return;
  const src = `/anden/img/${g.answer.id}.webp`;
  let img = box.querySelector('img');
  if (!img || img.dataset.src !== src) {
    box.innerHTML = `<img alt="" decoding="async" draggable="false" />`;
    img = box.querySelector('img')!;
    img.dataset.src = src;
    img.src = src;
  }
  const done = g.status !== 'playing';
  const zoom = done ? 1 : ZOOMS[Math.min(g.guesses.length, ZOOMS.length - 1)];
  img.style.transformOrigin = `${g.focus.x}% ${g.focus.y}%`;
  img.style.transform = `scale(${zoom})`;
  $('photo').classList.toggle('is-done', done);
  $('photo-tag').textContent = done ? g.answer.nombre : `Zoom ${zoom.toLocaleString('es-CL')}× · intento ${g.guesses.length + 1} de ${MAX_TRIES}`;
}

const DIR_ABBR: Record<string, string> = { norte: 'N', noreste: 'NE', este: 'E', sureste: 'SE', sur: 'S', suroeste: 'SO', oeste: 'O', noroeste: 'NO' };

function renderTries() {
  const g = current();
  if (!g) return;
  $('tries').innerHTML = g.guesses
    .map((id) => {
      const s = byId.get(id);
      if (!s) return '';
      const f = feedback(s, g.answer);
      const lines = s.lineas.map((l) => lineChip(l, f.shared.includes(l))).join('');
      return `<li class="try${f.correct ? ' is-correct' : ''}">
        <span class="try-name">${esc(s.nombre)}</span>
        <span class="try-lines"><span class="sr-only">Líneas de tu estación:</span>${lines}<span class="try-shared">${
          f.correct ? '' : f.shared.length ? `comparte ${f.shared.join(', ')}` : 'sin línea en común'
        }</span></span>
        <span class="try-km num">${f.correct ? '¡Es esta!' : formatKm(f.km)}</span>
        <span class="try-dir" aria-label="${f.correct ? 'correcta' : `hacia el ${f.dirLabel}`}">${
          f.correct
            ? '<span class="dir-ok" aria-hidden="true">✓</span>'
            : `<svg class="dir-arrow" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${f.deg}deg)"><path d="M12 3 L19 12 H14.5 V21 H9.5 V12 H5 Z"/></svg><span class="dir-txt" aria-hidden="true">${DIR_ABBR[f.dirLabel] ?? ''}</span>`
        }</span>
      </li>`;
    })
    .join('');
}

function renderTop() {
  $('progress').textContent = mode === 'daily' ? `#${puzzleNumber(today)}` : 'Práctica';
  $('tab-daily').setAttribute('aria-selected', String(mode === 'daily'));
  $('tab-practice').setAttribute('aria-selected', String(mode === 'practice'));
  const g = current();
  const playing = !!g && g.status === 'playing';
  $('guess-form').hidden = !playing;
}

function renderReveal() {
  const g = current();
  const el = $('reveal');
  if (!g || g.status === 'playing') {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const won = g.status === 'won';
  const n = g.guesses.length;
  const head = won ? ['¡A la primera! Conoces el Metro.', '¡En 2! Bien ahí.', '¡En 3!', '¡En 4!', '¡En 5!', '¡En la última!'][n - 1] : 'Esta vez no. Era:';
  const foto = g.answer.foto;
  const actions =
    mode === 'daily'
      ? `<div class="reveal-actions">
          <button type="button" class="btn btn-primary" id="btn-share">${icons.share}<span>Compartir</span></button>
          <div class="countdown-box"><span class="stat-l">Próxima estación en</span><span class="countdown" data-countdown>--:--:--</span></div>
        </div>
        <button type="button" class="btn btn-block" id="btn-go-practice">Seguir practicando</button>`
      : `<div class="reveal-actions"><button type="button" class="btn btn-primary" id="btn-again">Otra estación</button></div>`;
  el.innerHTML = `
    <p class="reveal-head">${head}</p>
    <p class="reveal-name">${esc(g.answer.nombre)}</p>
    <p class="reveal-lines">${g.answer.lineas.map((l) => lineChip(l)).join('')}</p>
    ${actions}
    ${foto ? `<p class="reveal-credit muted small">Foto: <a href="${esc(foto.url)}" target="_blank" rel="noopener noreferrer">${esc(foto.autor)}</a>, ${esc(foto.licencia)}, vía Wikimedia Commons.</p>` : ''}`;
  $('btn-share')?.addEventListener('click', doShare);
  $('btn-go-practice')?.addEventListener('click', () => setMode('practice'));
  $('btn-again')?.addEventListener('click', () => {
    startPractice();
    render();
  });
  tick();
}

function render() {
  renderTop();
  renderPhoto();
  renderTries();
  renderReveal();
}

// ---------- sugerencias ----------
const input = $<HTMLInputElement>('guess-input');

function renderSuggest() {
  const list = $('suggest');
  const g = current();
  const tried = new Set(g?.guesses ?? []);
  const res = search(stations, input.value).filter((s) => !tried.has(s.id));
  if (!res.length || !input.value.trim()) {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    active = -1;
    return;
  }
  active = Math.min(Math.max(active, 0), res.length - 1);
  list.innerHTML = res
    .map(
      (s, i) =>
        `<li role="option" id="opt-${s.id}" data-id="${s.id}" aria-selected="${i === active}" class="${i === active ? 'is-active' : ''}">
          <span>${esc(s.nombre)}</span><span class="opt-lines">${s.lineas.map((l) => lineChip(l)).join('')}</span></li>`,
    )
    .join('');
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-activedescendant', `opt-${res[active].id}`);
}

function resolveInput(): Station | null {
  const list = $('suggest');
  const act = list.hidden ? null : list.querySelector<HTMLElement>('li.is-active');
  if (act) return byId.get(act.dataset.id!) ?? null;
  const f = fold(input.value);
  return stations.find((s) => fold(s.nombre) === f) ?? null;
}

// ---------- jugar ----------
function submit(s: Station | null) {
  const g = current();
  if (!g || g.status !== 'playing') return;
  if (!s) {
    toast('Elige una estación de la lista.');
    haptic(HAPTIC.bad);
    return;
  }
  if (g.guesses.includes(s.id)) {
    toast('Esa ya la probaste.');
    return;
  }
  const guesses = [...g.guesses, s.id];
  const won = s.id === g.answer.id;
  const status: AndenDaily['status'] = won ? 'won' : guesses.length >= MAX_TRIES ? 'lost' : 'playing';
  update({ guesses, status });
  if (mode === 'daily' && status !== 'playing') {
    recordResult(ANDEN_STATS, today, { won, bucket: won ? guesses.length - 1 : null, score: won ? guesses.length : 0 });
    recordDailyPlayed('anden', dateForDay(ANDEN_EPOCH, today));
  }
  input.value = '';
  renderSuggest();
  render();
  const f = feedback(s, g.answer);
  haptic(won ? HAPTIC.ok : HAPTIC.bad);
  announce(
    won
      ? `¡Correcto! Es ${g.answer.nombre}.`
      : `${s.nombre}: a ${formatKm(f.km)} hacia el ${f.dirLabel}${f.shared.length ? `, comparte la línea ${f.shared.join(' y ')}` : ''}.` +
          (status === 'lost' ? ` Era ${g.answer.nombre}.` : ''),
  );
  if (status !== 'playing') $('reveal').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
  else input.focus({ preventScroll: true });
}

function startPractice() {
  const pool = stations.filter((s) => s.foto && s.id !== dailyAnswer?.id);
  const answer = pool[Math.floor(Math.random() * pool.length)];
  practice = { answer, guesses: [], status: 'playing', seed: Math.floor(Math.random() * 1e6) };
}

function setMode(m: Mode) {
  if (m === mode) return;
  mode = m;
  if (mode === 'practice' && (!practice || practice.status !== 'playing')) startPractice();
  input.value = '';
  renderSuggest();
  render();
}

async function doShare() {
  if (!dailyAnswer) return;
  const fbs = daily.guesses.map((id) => feedback(byId.get(id)!, dailyAnswer!));
  const r = await shareResult(buildAndenShare({ number: puzzleNumber(today), feedbacks: fbs, won: daily.status === 'won' }));
  if (r === 'copied') toast('Copiado. Pégalo donde quieras.');
  else if (r === 'failed') toast('No se pudo copiar.');
}

function showStats() {
  const s = getStats(ANDEN_STATS, today);
  const pct = s.played ? Math.round((s.wins / s.played) * 100) : 0;
  const done = daily.status !== 'playing';
  renderStats($('stats-body'), {
    numbers: [
      [s.played, 'Jugadas'],
      [`${pct}%`, 'Ganadas'],
      [s.currentStreak, 'Racha'],
      [s.maxStreak, 'Mejor racha'],
    ],
    dist: {
      title: 'Intentos para adivinar',
      labels: ['1', '2', '3', '4', '5', '6'],
      values: s.dist,
      highlight: daily.status === 'won' ? daily.guesses.length - 1 : null,
      aria: (n, l) => `${n} ${n === 1 ? 'vez' : 'veces'} en ${l} ${l === '1' ? 'intento' : 'intentos'}`,
    },
    footer: done ? { countdown: true, share: true, countdownLabel: 'Próxima estación en' } : { note: 'Termina la estación de hoy para compartir tu resultado.' },
  });
  $('stats-body').querySelector('[data-share]')?.addEventListener('click', doShare);
  tick();
  openDialog('dlg-stats');
}

// ---------- reloj (nunca recarga sola) ----------
const newDay = () => dayIndex(ANDEN_EPOCH) !== today;
const tick = startCountdown(
  () => (newDay() ? '00:00:00' : formatCountdown(msUntilNextDay())),
  newDay,
  () => {
    const el = $('new-day');
    if (el.hidden) {
      el.hidden = false;
      announce('Ya hay estación nueva');
    }
  },
);

// ---------- eventos ----------
input.addEventListener('input', () => {
  active = 0;
  renderSuggest();
});
input.addEventListener('keydown', (e) => {
  const list = $('suggest');
  const n = list.hidden ? 0 : list.children.length;
  if (e.key === 'ArrowDown' && n) {
    e.preventDefault();
    active = (active + 1) % n;
    renderSuggest();
  } else if (e.key === 'ArrowUp' && n) {
    e.preventDefault();
    active = (active - 1 + n) % n;
    renderSuggest();
  } else if (e.key === 'Escape') {
    list.hidden = true;
  }
});
$('suggest').addEventListener('pointerdown', (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-id]');
  if (!li) return;
  e.preventDefault(); // que el input no pierda el foco
  // Clic selecciona; "Probar" (o Enter) confirma. Igual que en Microdle.
  const st = byId.get(li.dataset.id!);
  if (!st) return;
  input.value = st.nombre;
  const list = $('suggest');
  list.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
  active = -1;
  input.focus();
});
$('guess-form').addEventListener('submit', (e) => {
  e.preventDefault();
  submit(resolveInput());
});
$('btn-help').addEventListener('click', () => openDialog('dlg-help'));
$('btn-stats').addEventListener('click', showStats);
$('btn-settings').addEventListener('click', () => openDialog('dlg-settings'));
$('dlg-help').addEventListener('close', saveSeenHelp);
$('tab-daily').addEventListener('click', () => setMode('daily'));
$('tab-practice').addEventListener('click', () => setMode('practice'));

// ---------- arranque ----------
async function init() {
  try {
    const [dataRes, schedRes] = await Promise.all([
      fetch('/anden/estaciones.json', { cache: 'no-cache' }),
      fetch('/anden/schedule.json', { cache: 'no-cache' }).catch(() => null),
    ]);
    if (!dataRes.ok) throw new Error(String(dataRes.status));
    stations = ((await dataRes.json()) as { estaciones: Station[] }).estaciones;
    byId = new Map(stations.map((s) => [s.id, s]));
    const sched: ScheduleFile | null = schedRes && schedRes.ok ? await schedRes.json() : null;
    const id = sched ? entryForDay(sched, today, ANDEN_SALT)?.[0] : undefined;
    dailyAnswer = (id && byId.get(id)) || null;
    if (!dailyAnswer) {
      console.warn('[anden] El schedule no cubre hoy: usando respaldo determinístico.');
      const withPhoto = stations.filter((s) => s.foto);
      dailyAnswer = withPhoto[Math.floor(mulberry32(hashString(`${ANDEN_SALT}:fallback:${today}`))() * withPhoto.length)];
    }
    $('data-version').textContent = `${stations.length} estaciones · ${stations.filter((s) => s.foto).length} con foto.`;
  } catch {
    $('photo-tag').textContent = 'No se pudo cargar la estación. Revisa tu conexión y recarga.';
    return;
  }
  if (mode === 'practice') startPractice();
  render();
  if (!loadSeenHelp()) openDialog('dlg-help');
}

init();
