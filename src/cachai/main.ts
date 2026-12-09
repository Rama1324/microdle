import '../shared/base.css';
import './cachai.css';
import {
  buildCachaiShare,
  CACHAI_EPOCH,
  CACHAI_SALT,
  keyStates,
  maskedExample,
  MAX_TRIES,
  normalize,
  score,
  wordId,
  type Mark,
  type Palabra,
} from './game';
import {
  CACHAI_STATS,
  loadCachaiDaily,
  loadCachaiSettings,
  saveCachaiDaily,
  saveCachaiSettings,
  type CachaiDaily,
} from './state';
import { entryForDay, type ScheduleFile } from '../shared/schedule';
import { dateForDay, dayIndex, formatCountdown, msUntilNextDay, puzzleNumber } from '../shared/time';
import { hashString, mulberry32 } from '../shared/rng';
import { getStats, recordResult } from '../shared/stats';
import { recordDailyPlayed } from '../shared/activity';
import { shareResult } from '../shared/share';
import { bindThemeRadios, initTheme } from '../shared/theme';
import { openDialog, renderStats, setupDialogs } from '../shared/ui/dialogs';
import { announce, clearToast, startCountdown, toast } from '../shared/ui/toast';
import { icons } from '../shared/ui/icons';
import { haptic, HAPTIC, hapticsEnabled, reducedMotion, setHapticsEnabled } from '../shared/ui/haptics';

type Mode = 'daily' | 'practice';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- estado ----------
const params = new URLSearchParams(location.search);
if (params.has('hoy')) history.replaceState(null, '', location.pathname);
/** Día del puzzle de esta sesión: no cambia aunque pase la medianoche */
const today = dayIndex(CACHAI_EPOCH);
const settings = loadCachaiSettings();
let mode: Mode = params.get('modo') === 'practica' ? 'practice' : 'daily';

let catalog: Palabra[] = [];
let dailyWord: Palabra | null = null;
let daily: CachaiDaily = loadCachaiDaily(today);
/** Práctica: solo en memoria */
let practice: { word: Palabra; guesses: string[]; status: CachaiDaily['status']; hint: boolean } | null = null;

let typed = '';
let busy = false;
const dicts = new Map<number, Promise<Set<string>>>();

const FLIP_MS = 300;
const FLIP_STAGGER = 120;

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
  word: Palabra;
  answer: string;
  guesses: string[];
  status: CachaiDaily['status'];
  hint: boolean;
}

function current(): Game | null {
  if (mode === 'daily') {
    if (!dailyWord) return null;
    return { word: dailyWord, answer: wordId(dailyWord), guesses: daily.guesses, status: daily.status, hint: daily.hint };
  }
  if (!practice) return null;
  return { word: practice.word, answer: wordId(practice.word), guesses: practice.guesses, status: practice.status, hint: practice.hint };
}

function update(patch: Partial<Pick<Game, 'guesses' | 'status' | 'hint'>>) {
  if (mode === 'daily') {
    daily = { ...daily, ...patch };
    saveCachaiDaily(daily);
  } else if (practice) {
    practice = { ...practice, ...patch };
  }
}

const letters = (s: string) => [...s];

// ---------- diccionario (se carga por largo, solo el que se necesita) ----------
function dictFor(len: number): Promise<Set<string>> {
  let p = dicts.get(len);
  if (!p) {
    p = fetch(`/cachai/dict/${len}.txt`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => new Set(t.split('\n')))
      .catch(() => new Set<string>()); // sin diccionario: se acepta cualquier palabra
    dicts.set(len, p);
  }
  return p;
}

// ---------- render ----------
const MARK_LABEL: Record<Mark, string> = { ok: 'en su lugar', near: 'en otro lugar', miss: 'no está' };

function renderBoard(opts: { flipRow?: number } = {}) {
  const g = current();
  const board = $('board');
  if (!g) {
    board.innerHTML = '';
    return;
  }
  const len = letters(g.answer).length;
  board.style.setProperty('--len', String(len));
  const rows: string[] = [];
  for (let r = 0; r < MAX_TRIES; r++) {
    const guess = g.guesses[r];
    const isTyping = !guess && r === g.guesses.length && g.status === 'playing';
    const chars = guess ? letters(guess) : isTyping ? letters(typed) : [];
    const marks = guess ? score(guess, g.answer) : null;
    const cells = Array.from({ length: len }, (_, i) => {
      const ch = chars[i] ?? '';
      const m = marks?.[i];
      const flip = opts.flipRow === r && !reducedMotion();
      const cls = ['tile', m ?? '', ch && !m ? 'filled' : '', flip ? 'flip' : ''].join(' ');
      const style = flip ? ` style="animation-delay:${i * FLIP_STAGGER}ms"` : '';
      const aria = ch ? `${ch.toUpperCase()}${m ? `, ${MARK_LABEL[m]}` : ''}` : 'vacía';
      return `<div class="${cls}" role="gridcell" aria-label="${aria}"${style}>${ch.toUpperCase()}</div>`;
    }).join('');
    rows.push(`<div class="row${isTyping ? ' is-current' : ''}" role="row">${cells}</div>`);
  }
  board.innerHTML = rows.join('');
}

const KB_ROWS = ['qwertyuiop', 'asdfghjklñ', '>zxcvbnm<'];

function renderKeyboard() {
  const g = current();
  const states = g ? keyStates(g.guesses, g.answer) : new Map<string, Mark>();
  $('kb').innerHTML = KB_ROWS.map(
    (row) =>
      `<div class="kb-row">${[...row]
        .map((k) => {
          if (k === '>') return `<button type="button" class="key key-wide" data-key="Enter" aria-label="Enviar"><span class="kw-long">ENVIAR</span><span class="kw-short" aria-hidden="true">↵</span></button>`;
          if (k === '<') return `<button type="button" class="key key-wide" data-key="Backspace" aria-label="Borrar">⌫</button>`;
          const s = states.get(k);
          return `<button type="button" class="key${s ? ` ${s}` : ''}" data-key="${k}" aria-label="${k.toUpperCase()}${s ? `, ${MARK_LABEL[s]}` : ''}">${k.toUpperCase()}</button>`;
        })
        .join('')}</div>`,
  ).join('');
}

function renderTop() {
  const g = current();
  const p = $('progress');
  p.textContent = mode === 'daily' ? `#${puzzleNumber(today)}` : 'Práctica';
  $('tab-daily').setAttribute('aria-selected', String(mode === 'daily'));
  $('tab-practice').setAttribute('aria-selected', String(mode === 'practice'));
  if (!g) return;
  const len = letters(g.answer).length;
  $('clue-len').textContent = `Chilenismo de ${len} letras${g.word.dificil ? ' · difícil' : ''}`;
  const canHint = g.status === 'playing' && g.guesses.length >= 2;
  $('btn-hint').hidden = !canHint || g.hint;
  const ht = $('hint-text');
  ht.hidden = !g.hint || g.status !== 'playing';
  if (g.hint) ht.innerHTML = `<span class="label">Pista · ${esc(g.word.categoria)}</span><span>«${esc(maskedExample(g.word))}»</span>`;
}

function renderReveal() {
  const g = current();
  const el = $('reveal');
  if (!g || g.status === 'playing') {
    el.hidden = true;
    $('kb').hidden = false;
    return;
  }
  el.hidden = false;
  $('kb').hidden = true;
  const won = g.status === 'won';
  const head = won ? cheer(g.guesses.length) : 'Esta vez no. Era:';
  const actions =
    mode === 'daily'
      ? `<div class="reveal-actions">
          <button type="button" class="btn btn-primary" id="btn-share">${icons.share}<span>Compartir</span></button>
          <div class="countdown-box"><span class="stat-l">Próxima palabra en</span><span class="countdown" data-countdown>--:--:--</span></div>
        </div>
        <button type="button" class="btn btn-block" id="btn-go-practice">Seguir practicando</button>`
      : `<div class="reveal-actions"><button type="button" class="btn btn-primary" id="btn-again">Otra palabra</button></div>`;
  el.innerHTML = `
    <p class="reveal-head">${head}</p>
    <p class="reveal-word">${esc(g.word.palabra)}</p>
    <p class="reveal-cat label">${esc(g.word.categoria)}</p>
    <p class="reveal-def">${esc(g.word.significado)}</p>
    <p class="reveal-ex">«${esc(g.word.ejemplo)}»</p>
    ${actions}`;
  $('btn-share')?.addEventListener('click', doShare);
  $('btn-go-practice')?.addEventListener('click', () => setMode('practice'));
  $('btn-again')?.addEventListener('click', () => {
    startPractice();
    render();
  });
  tick();
}

function cheer(n: number): string {
  return ['¡A la primera! Bacán.', '¡En 2! Filete.', '¡En 3! Pulento.', '¡En 4! Bien ahí.', '¡En 5! Justo.', '¡En la última! Por un pelo.'][n - 1] ?? '¡Bien!';
}

function render(opts: { flipRow?: number } = {}) {
  renderTop();
  renderBoard(opts);
  renderKeyboard();
  renderReveal();
}

/** Repinta solo la fila que se está escribiendo (sin tocar teclado ni pistas). */
function renderTyping() {
  const g = current();
  if (!g) return;
  const row = $('board').children[g.guesses.length] as HTMLElement | undefined;
  if (!row) return;
  const chars = letters(typed);
  [...row.children].forEach((cell, i) => {
    const ch = chars[i] ?? '';
    cell.textContent = ch.toUpperCase();
    cell.classList.toggle('filled', !!ch);
    cell.setAttribute('aria-label', ch ? ch.toUpperCase() : 'vacía');
  });
}

function shake(msg: string) {
  toast(msg);
  haptic(HAPTIC.bad);
  const g = current();
  const row = g && ($('board').children[g.guesses.length] as HTMLElement | undefined);
  if (!row || reducedMotion()) return;
  row.classList.remove('shake');
  void row.offsetWidth;
  row.classList.add('shake');
}

// ---------- jugar ----------
/** Teclas escritas mientras se revela una fila: se aplican en orden al terminar (no se pierde ninguna). */
let queued: string[] = [];
function press(key: string) {
  const g = current();
  if (!g || g.status !== 'playing') return;
  if (busy) {
    if (queued.length < 12) queued.push(key);
    return;
  }
  const len = letters(g.answer).length;
  if (key === 'Enter') return void submit();
  if (key === 'Backspace') {
    typed = letters(typed).slice(0, -1).join('');
    return renderTyping();
  }
  const k = normalize(key);
  if (!/^[a-zñ]$/.test(k) || letters(typed).length >= len) return;
  typed += k;
  haptic(HAPTIC.tap);
  renderTyping();
}

async function submit() {
  const g = current();
  if (!g || busy) return;
  const len = letters(g.answer).length;
  if (letters(typed).length < len) return shake('Faltan letras.');
  busy = true;
  const guess = typed;
  const dict = await dictFor(len);
  const known = dict.size === 0 || dict.has(guess) || catalog.some((p) => wordId(p) === guess);
  if (!known) {
    busy = false;
    queued = [];
    return shake('Esa palabra no está en el diccionario.');
  }
  clearToast(); // un intento válido borra el aviso anterior
  const guesses = [...g.guesses, guess];
  const won = guess === g.answer;
  const status: CachaiDaily['status'] = won ? 'won' : guesses.length >= MAX_TRIES ? 'lost' : 'playing';
  typed = '';
  // Se guarda antes de animar: recargar a mitad de la animación no permite repetir
  update({ guesses, status });
  if (mode === 'daily' && status !== 'playing') finishDaily(status === 'won', guesses.length);

  const row = guesses.length - 1;
  renderTop();
  renderBoard({ flipRow: row });
  const wait = reducedMotion() ? 0 : FLIP_MS + FLIP_STAGGER * (len - 1);
  await new Promise((r) => setTimeout(r, wait));
  renderKeyboard();
  const marks = score(guess, g.answer);
  announce(`${guess.toUpperCase()}: ${marks.map((m, i) => `${letters(guess)[i].toUpperCase()} ${MARK_LABEL[m]}`).join(', ')}`);
  if (won) haptic(HAPTIC.ok);
  if (status !== 'playing') {
    if (!won) haptic(HAPTIC.bad);
    renderReveal();
    $('reveal').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
  }
  busy = false;
  const pending = queued;
  queued = [];
  for (const k of pending) {
    if (busy) {
      queued.push(k);
      continue;
    }
    press(k);
  }
}

function finishDaily(won: boolean, tries: number) {
  recordResult(CACHAI_STATS, today, { won, bucket: won ? tries - 1 : null, score: won ? tries : 0 });
  recordDailyPlayed('cachai', dateForDay(CACHAI_EPOCH, today));
}

function showHint() {
  update({ hint: true });
  renderTop();
  announce(`Pista: ${maskedExample(current()!.word)}`);
}

function startPractice() {
  const pool = catalog.filter((p) => !dailyWord || wordId(p) !== wordId(dailyWord));
  const word = pool[Math.floor(Math.random() * pool.length)];
  practice = { word, guesses: [], status: 'playing', hint: false };
  typed = '';
  void dictFor(letters(wordId(word)).length);
}

function setMode(m: Mode) {
  if (busy || m === mode) return;
  mode = m;
  typed = '';
  if (mode === 'practice' && (!practice || practice.status !== 'playing')) startPractice();
  render();
}

async function doShare() {
  if (!dailyWord) return;
  const text = buildCachaiShare({
    number: puzzleNumber(today),
    guesses: daily.guesses,
    answer: wordId(dailyWord),
    won: daily.status === 'won',
    hint: daily.hint,
  });
  const r = await shareResult(text);
  if (r === 'copied') toast('Copiado. Pégalo donde quieras.');
  else if (r === 'failed') toast('No se pudo copiar.');
}

function showStats() {
  const s = getStats(CACHAI_STATS, today);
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
    footer: done ? { countdown: true, share: true, countdownLabel: 'Próxima palabra en' } : { note: 'Termina la palabra de hoy para compartir tu resultado.' },
  });
  $('stats-body').querySelector('[data-share]')?.addEventListener('click', doShare);
  tick();
  openDialog('dlg-stats');
}

// ---------- reloj (nunca recarga sola) ----------
const newDay = () => dayIndex(CACHAI_EPOCH) !== today;
const tick = startCountdown(
  () => (newDay() ? '00:00:00' : formatCountdown(msUntilNextDay())),
  newDay,
  () => {
    const el = $('new-day');
    if (el.hidden) {
      el.hidden = false;
      announce('Ya hay palabra nueva');
    }
  },
);

// ---------- eventos ----------
$('kb').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-key]');
  if (b) press(b.dataset.key!);
});
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
  if ((e.target as HTMLElement).closest('button, a, input') && (e.key === 'Enter' || e.key === ' ')) return;
  if (e.key === 'Enter' || e.key === 'Backspace' || /^[a-zA-ZñÑáéíóúÁÉÍÓÚüÜ]$/.test(e.key)) {
    e.preventDefault();
    press(e.key);
  }
});
$('btn-hint').addEventListener('click', showHint);
$('btn-help').addEventListener('click', () => openDialog('dlg-help'));
$('btn-stats').addEventListener('click', showStats);
$('btn-settings').addEventListener('click', () => openDialog('dlg-settings'));
$('dlg-help').addEventListener('close', () => {
  settings.seenHelp = true;
  saveCachaiSettings(settings);
});
$('tab-daily').addEventListener('click', () => setMode('daily'));
$('tab-practice').addEventListener('click', () => setMode('practice'));

// ---------- arranque ----------
async function init() {
  try {
    const [dataRes, schedRes] = await Promise.all([
      fetch('/cachai/palabras.json', { cache: 'no-cache' }),
      fetch('/cachai/schedule.json', { cache: 'no-cache' }).catch(() => null),
    ]);
    if (!dataRes.ok) throw new Error(String(dataRes.status));
    catalog = ((await dataRes.json()) as { palabras: Palabra[] }).palabras;
    const sched: ScheduleFile | null = schedRes && schedRes.ok ? await schedRes.json() : null;
    const byId = new Map(catalog.map((p) => [wordId(p), p]));
    const id = sched ? entryForDay(sched, today, CACHAI_SALT)?.[0] : undefined;
    dailyWord = (id && byId.get(id)) || null;
    if (!dailyWord) {
      // Respaldo si el schedule no cubre hoy (no debería pasar: prebuild lo verifica)
      console.warn('[cachai] El schedule no cubre hoy: usando respaldo determinístico.');
      const r = mulberry32(hashString(`${CACHAI_SALT}:fallback:${today}`));
      dailyWord = catalog[Math.floor(r() * catalog.length)];
    }
    $('data-version').textContent = `${catalog.length} palabras chilenas en el catálogo.`;
  } catch {
    $('clue-len').textContent = 'No se pudo cargar la palabra. Revisa tu conexión y recarga.';
    return;
  }
  if (mode === 'practice') startPractice();
  const g = current();
  if (g) void dictFor(letters(g.answer).length);
  render();
  if (!settings.seenHelp) openDialog('dlg-help');
}

init();
