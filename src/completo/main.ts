import '../shared/base.css';
import '../hub/hub.css';
import './completo.css';
import {
  buildCompletoShare,
  COMPLETO_EPOCH,
  COMPLETO_SALT,
  fmtKm,
  GOAL_KM,
  kmFor,
  lastStop,
  match,
  suggest,
  autocorrect,
  type Answer,
  ROUNDS,
  SECONDS,
  TIER_KM,
  TIER_LABEL,
  totalKm,
  type Parada,
  type Played,
  type Question,
} from './game';
import { BUCKET_LABELS, bucketFor, COMPLETO_STATS, loadCompletoDaily, loadSeenHelp, saveCompletoDaily, saveSeenHelp, type CompletoDaily } from './state';
import { busSvg, cloudsHtml, roadX, WORLD_W, worldH, worldSvg, yFor } from './art';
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
import { gameCards } from '../hub/cards';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const wait = (ms: number) => new Promise((r) => setTimeout(r, reducedMotion() ? 0 : ms));
const TRAVEL_MS = 1800; // lo que tarda la micro en avanzar (la pantalla baja con ella)

// ---------- estado ----------
const params = new URLSearchParams(location.search);
if (params.has('hoy')) history.replaceState(null, '', location.pathname);
const today = dayIndex(COMPLETO_EPOCH);
let daily: CompletoDaily = loadCompletoDaily(today);
let questions: Question[] = [];
let paradas: Parada[] = [];
let shownKm = 0;
let timer = 0;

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
$('bus').innerHTML = busSvg();

const input = $<HTMLInputElement>('answer');
const save = () => saveCompletoDaily(daily);
const currentQ = () => questions[daily.played.length];

// ---------- cámara: el mapa se desplaza hacia el sur siguiendo a la micro ----------
function place(km: number, animate: boolean) {
  const scene = $('scene');
  const world = $('world');
  const bus = $('bus');
  const s = Math.min(1.6, scene.clientWidth / WORLD_W);
  const y = yFor(km);
  // La micro va bajo la tarjeta de la pregunta; al terminar, arriba del boleto
  const wide = scene.clientWidth >= 800; // en pantallas anchas la pregunta va al costado
  // Centro del mar en pantalla (entre el borde izquierdo y la costa): ahí va la tarjeta de la pregunta
  const coastScreen = scene.clientWidth / 2 + (125 - WORLD_W / 2) * s;
  document.documentElement.style.setProperty('--sea-x', `${Math.max(170, coastScreen / 2)}px`);
  const anchor = daily.status === 'done' ? 0.3 : wide ? 0.45 : 0.64;
  const camY = Math.max(0, y * s - scene.clientHeight * anchor);
  for (const el of [world, bus]) el.classList.toggle('no-anim', !animate || reducedMotion());
  world.style.transform = `translate(-50%, ${-camY}px) scale(${s})`;
  bus.style.transform = `translate(${roadX(y) - 32}px, ${y - 75}px)`;
  // mini recorrido a la derecha
  $('rm-dot').style.top = `${(Math.min(km, GOAL_KM) / GOAL_KM) * 100}%`;
  const next = paradas.find((p) => p.km > km);
  $('next-stop').textContent = next ? `Próxima parada: ${next.nombre} · ${fmtKm(next.km - km)} km` : '¡Llegaste a Torres del Paine!';
  scene.classList.toggle('is-goal', km >= GOAL_KM);
}

/** Avanza la micro de `from` a `to` km; cuenta los km en el chip mientras viaja. */
async function travel(from: number, to: number) {
  const bus = $('bus');
  bus.classList.add('driving');
  place(to, true);
  const t0 = performance.now();
  const ms = reducedMotion() ? 0 : TRAVEL_MS;
  await new Promise<void>((done) => {
    const step = (t: number) => {
      const k = ms ? Math.min(1, (t - t0) / ms) : 1;
      const eased = 1 - Math.pow(1 - k, 3);
      $('height').textContent = `${fmtKm(Math.round(from + (to - from) * eased))} km`;
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
  bus.classList.remove('driving');
  shownKm = to;
  // ¿pasó por alguna parada en este tramo?
  const passed = paradas.filter((p) => p.km > from && p.km <= to);
  if (passed.length) {
    const p = passed[passed.length - 1];
    flashStop(p.km >= GOAL_KM ? '¡Llegaste a Torres del Paine! 🏔️' : `Parada: ${p.nombre}`);
  }
}

function flashStop(text: string) {
  const el = $('next-stop');
  el.textContent = text;
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
}

function bubble(html: string | null) {
  const b = $('bubble');
  if (!html) {
    b.hidden = true;
    return;
  }
  b.innerHTML = html;
  b.hidden = false;
  b.classList.remove('pop');
  void b.offsetWidth;
  b.classList.add('pop');
}

/** Nombre de la categoría que se muestra antes de partir (sin revelar la pregunta). */
const CATEGORIA: Record<string, string> = {
  metro: 'Metro de Santiago',
  comuna: 'Comunas',
  region: 'Regiones',
  ciudades: 'Ciudades',
  historia: 'Historia',
  naturaleza: 'Naturaleza',
  parques: 'Parques',
  comida: 'Comida',
  futbol: 'Fútbol',
  cultura: 'Cultura',
};

/** "Pasaste Rancagua · faltan 122 km para Talca" */
function tramo(km: number): string {
  if (!paradas.length || km <= 0) return '';
  if (km >= GOAL_KM) return '<span class="tramo">¡Llegaste a Torres del Paine!</span>';
  const past = lastStop(paradas, km);
  const nxt = paradas.find((p) => p.km > km);
  const a = past.km > 0 ? `Pasaste ${esc(past.nombre)}` : 'Saliste de Santiago';
  return `<span class="tramo">${a}${nxt ? ` · faltan ${fmtKm(nxt.km - km)} km para ${esc(nxt.nombre)}` : ''}</span>`;
}

// ---------- reloj de cada pregunta ----------
/** Segundos que quedaban al responder (o 0 si se acabó): el reloj queda congelado hasta la pregunta siguiente. */
let frozenLeft: number | null = null;
const remaining = () => {
  if (daily.startedAt != null) return Math.max(0, SECONDS - (Date.now() - daily.startedAt) / 1000);
  if (view() === 'result') {
    const last = daily.played.at(-1);
    if (last && 'timeout' in last) return 0;
    return frozenLeft ?? 0;
  }
  return SECONDS;
};

/**
 * Reloj de la pregunta. Solo toca el DOM cuando algo cambia: la barra corre como UNA
 * transición hasta cero (la anima el navegador solo) y el número cambia una vez por
 * segundo. Antes se reescribían cada 200 ms y el mapa se recomponía todo el rato,
 * lo que en celulares hacía que la micro bajara a tirones.
 */
function paintTime() {
  const s = remaining();
  const txt = `${Math.ceil(s)} s`;
  if ($('time').textContent !== txt) $('time').textContent = txt;
  const bar = $('timebar');
  const running = daily.startedAt != null && s > 0;
  const mode = running ? `run:${daily.startedAt}` : `stop:${s.toFixed(2)}`;
  if (bar.dataset.mode !== mode) {
    bar.dataset.mode = mode;
    bar.style.transition = 'none';
    bar.style.transform = `scaleX(${s / SECONDS})`;
    if (running && !reducedMotion()) {
      void bar.offsetWidth;
      bar.style.transition = `transform ${s}s linear`;
      bar.style.transform = 'scaleX(0)';
    }
  }
  if (running && reducedMotion()) bar.style.transform = `scaleX(${s / SECONDS})`;
  $('panel').classList.toggle('is-hurry', s <= 5 && daily.startedAt != null);
}

function startTimer() {
  stopTimer();
  timer = window.setInterval(() => {
    paintTime();
    if (daily.startedAt != null && remaining() <= 0) timeOut();
  }, 200);
  paintTime();
}

function stopTimer() {
  window.clearInterval(timer);
  timer = 0;
}

// ---------- vistas ----------
type View = 'start' | 'ask' | 'result' | 'done';

function view(): View {
  if (daily.status === 'done') return 'done';
  if (daily.status === 'idle') return 'start';
  return daily.startedAt != null ? 'ask' : 'result';
}

function render() {
  const v = view();
  const last = daily.played.at(-1);
  const n = v === 'result' || v === 'done' ? daily.played.length : daily.played.length + 1;
  const q = v === 'result' ? questions.find((x) => x.id === last!.q) : currentQ();
  $('order-n').textContent = `Pregunta ${Math.min(n, ROUNDS)}/${ROUNDS}`;
  // Encabezado de la tarjeta: número de pregunta, casillas con la rareza de cada respuesta y km
  const km = totalKm(daily.played);
  const cells = Array.from({ length: ROUNDS }, (_, i) => {
    const p = daily.played[i];
    const cls = p ? ('timeout' in p ? 'c-timeout' : `c-t${p.t}`) : i === daily.played.length && (v === 'ask' || v === 'start') ? 'c-now' : '';
    return `<span class="cell ${cls}"></span>`;
  }).join('');
  $('hud-top').innerHTML = `
    <span class="label hud-n">Pregunta ${Math.min(n, ROUNDS)} de ${ROUNDS}</span>
    <span class="cells">${cells}</span>
    <span class="hud-km"><strong class="num">${fmtKm(km)} km</strong> recorridos · faltan ${fmtKm(Math.max(0, GOAL_KM - km))}</span>`;
  $('question').textContent =
    v === 'done' ? '¡Fin del viaje!' : v === 'start' ? `Primera categoría: ${CATEGORIA[q?.grupo ?? ''] ?? 'Chile'}` : (q?.texto ?? '');
  $('answer-form').hidden = v !== 'ask';
  $('btn-start').hidden = v !== 'start';
  $('btn-next').hidden = v !== 'result';
  $('panel').hidden = v === 'done';
  $('final').hidden = v !== 'done';
  document.body.classList.toggle('is-done', v === 'done');
  document.body.classList.toggle('is-locked', v !== 'done');
  if (v !== 'done') window.scrollTo(0, 0);
  if (v === 'ask') startTimer();
  else {
    stopTimer();
    paintTime();
  }
  if (v === 'result' && last) {
    $('msg').innerHTML =
      'timeout' in last
        ? '<strong>Se acabó el tiempo.</strong> La micro no avanza en este tramo.'
        : `<strong class="tier t${last.t}">${TIER_LABEL[last.t]} +${fmtKm(TIER_KM[last.t])} km</strong> ${esc(last.ans)}`;
    $('msg').innerHTML += tramo(km);
    $('btn-next').textContent = daily.played.length >= ROUNDS ? 'Ver el boleto →' : 'Siguiente pregunta →';
  } else if (v !== 'ask') $('msg').textContent = '';
  if (v === 'done') {
    renderBoleto();
    place(shownKm, false);
  }
}

function renderBoleto() {
  const km = totalKm(daily.played);
  const stop = paradas.length ? lastStop(paradas, km) : null;
  const lines = daily.played
    .map((p) => {
      const q = questions.find((x) => x.id === p.q);
      const what = 'timeout' in p ? '<em>Se acabó el tiempo</em>' : esc(p.ans);
      return `<li><span class="b-q">${esc(q?.texto.replace(/^Nombra\s+/, '') ?? p.q)}</span><span class="b-a">${what}</span><span class="b-m num">+${fmtKm(kmFor(p))}</span></li>`;
    })
    .join('');
  const arrived = km >= GOAL_KM;
  $('boleta').innerHTML = `
    <div class="boleta-head label"><span>Buses La Once · Pasaje</span><span>N° ${String(puzzleNumber(today)).padStart(4, '0')}</span></div>
    <p class="boleto-route"><span>Santiago</span><span class="arrow">→</span><span>${esc(stop?.nombre ?? 'Santiago')}</span></p>
    <ol class="boleta-lines">${lines}</ol>
    <p class="boleta-total"><span>Recorrido de hoy:</span> <strong class="num">${fmtKm(km)} km</strong></p>
    <p class="boleta-note">${arrived ? '¡Llegaste a Torres del Paine! Viaje completo.' : `Te bajaste en ${esc(stop?.nombre ?? 'Santiago')}. Faltaron ${fmtKm(GOAL_KM - km)} km para Torres del Paine.`}</p>
    <div class="boleta-actions">
      <button type="button" class="btn btn-tomato" id="btn-share">${icons.share}<span>Compartir resultado</span></button>
      <a class="btn" href="/">Ver más juegos</a>
    </div>
    <p class="boleta-next muted">Nuevo viaje en <span class="countdown" data-countdown>--:--:--</span></p>`;
  $('btn-share').addEventListener('click', doShare);
  $('other-cards').innerHTML = gameCards(['completo']);
  tick();
}

// ---------- jugar ----------
function start() {
  daily = { ...daily, status: 'playing', startedAt: Date.now() };
  save();
  bubble(null);
  render();
  input.value = '';
  input.focus();
}

async function submit() {
  const q = currentQ();
  if (!q || view() !== 'ask') return;
  if (remaining() <= 0) return timeOut();
  const raw = input.value.trim();
  if (!raw) return;
  const leftNow = remaining();
  // Si no calza exacto, se queda con la sugerencia más parecida ("plaza de aramdawd" → Plaza de Armas)
  const ans = (sugSel >= 0 ? sugs[sugSel] : null) ?? match(q, raw) ?? autocorrect(q, raw);
  showSugs([]);
  if (!ans) {
    $('msg').innerHTML = '<strong>Esa no vale.</strong> Revisa cómo se escribe o prueba otra.';
    haptic(HAPTIC.bad);
    const f = $('answer-form');
    f.classList.remove('shake');
    void f.offsetWidth;
    f.classList.add('shake');
    input.select();
    return;
  }
  const before = totalKm(daily.played);
  // Se guarda antes de animar: recargar a mitad del viaje no permite repetir
  frozenLeft = leftNow;
  daily = { ...daily, played: [...daily.played, { q: q.id, ans: ans.n, t: ans.t }], startedAt: null };
  save();
  input.blur();
  render();
  const after = totalKm(daily.played);
  haptic(ans.t >= 2 ? HAPTIC.ok : HAPTIC.tap);
  bubble(`<strong class="tier t${ans.t}">${TIER_LABEL[ans.t]}</strong> <span class="num">+${fmtKm(TIER_KM[ans.t])} km</span>`);
  announce(`${ans.n}: ${TIER_LABEL[ans.t]}, la micro avanza ${TIER_KM[ans.t]} kilómetros. Llevas ${after} kilómetros.`);
  await wait(250);
  await travel(before, after);
}

function timeOut() {
  showSugs([]);
  const q = currentQ();
  if (!q || daily.startedAt == null) return;
  frozenLeft = 0;
  daily = { ...daily, played: [...daily.played, { q: q.id, timeout: true } as Played], startedAt: null };
  save();
  input.blur();
  render();
  bubble('<strong>Se acabó el tiempo</strong> · la micro no avanza');
  const bus = $('bus');
  bus.classList.remove('stuck');
  void bus.offsetWidth;
  bus.classList.add('stuck');
  haptic(HAPTIC.bad);
  announce('Se acabó el tiempo. La micro no avanza en este tramo.');
}

function next() {
  bubble(null);
  showSugs([]);
  if (daily.played.length >= ROUNDS) {
    daily = { ...daily, status: 'done', startedAt: null };
    save();
    const km = totalKm(daily.played);
    recordResult(COMPLETO_STATS, today, { won: km >= GOAL_KM, bucket: bucketFor(km), score: km });
    recordDailyPlayed('completo', dateForDay(COMPLETO_EPOCH, today));
    render();
    $('final').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    return;
  }
  frozenLeft = null;
  daily = { ...daily, startedAt: Date.now() };
  save();
  $('msg').textContent = '';
  render();
  input.value = '';
  input.focus();
}

async function doShare() {
  const km = totalKm(daily.played);
  const parada = paradas.length ? lastStop(paradas, km).nombre : undefined;
  const r = await shareResult(buildCompletoShare({ number: puzzleNumber(today), played: daily.played, parada }));
  if (r === 'copied') toast('Copiado. Pégalo donde quieras.');
  else if (r === 'failed') toast('No se pudo copiar.');
}

function showStats() {
  const s = getStats(COMPLETO_STATS, today);
  const avg = s.played ? Math.round(s.totalScore / s.played) : 0;
  const done = daily.status === 'done';
  renderStats($('stats-body'), {
    numbers: [
      [s.played, 'Viajes'],
      [`${fmtKm(avg)} km`, 'Promedio'],
      [s.wins, 'Al Paine'],
      [s.currentStreak, 'Racha'],
    ],
    dist: {
      title: 'Hasta dónde llegaste (km)',
      labels: BUCKET_LABELS,
      values: s.dist,
      highlight: done ? bucketFor(totalKm(daily.played)) : null,
      aria: (n, l) => `${n} ${n === 1 ? 'viaje' : 'viajes'} con ${l} km`,
    },
    footer: done ? { countdown: true, share: true, countdownLabel: 'Nuevo viaje en' } : { note: 'Termina el viaje de hoy para compartir tu recorrido.' },
  });
  $('stats-body').querySelector('[data-share]')?.addEventListener('click', doShare);
  tick();
  openDialog('dlg-stats');
}

// ---------- reloj del día (nunca recarga sola) ----------
const newDay = () => dayIndex(COMPLETO_EPOCH) !== today;
const tick = startCountdown(
  () => (newDay() ? '00:00:00' : formatCountdown(msUntilNextDay())),
  newDay,
  () => {
    const el = $('new-day');
    if (el.hidden) {
      el.hidden = false;
      announce('Ya hay un viaje nuevo');
    }
  },
);

// ---------- eventos ----------
$('btn-start').addEventListener('click', start);
$('btn-next').addEventListener('click', next);
$('answer-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void submit();
});
// ---------- ayuda al escribir: sugerencias que corrigen errores de tipeo ----------
let sugs: Answer[] = [];
let sugSel = -1;
function showSugs(list: Answer[], sel = -1) {
  sugs = list;
  sugSel = sel;
  const ul = $('sugs');
  ul.hidden = list.length === 0;
  input.setAttribute('aria-expanded', String(list.length > 0));
  ul.innerHTML = list
    .map((a, i) => `<li role="option" id="sug-${i}" aria-selected="${i === sel}" class="${i === sel ? 'is-sel' : ''}" data-i="${i}">${esc(a.n)}</li>`)
    .join('');
  if (sel >= 0) input.setAttribute('aria-activedescendant', `sug-${sel}`);
  else input.removeAttribute('aria-activedescendant');
}
function pickSug(i: number) {
  const a = sugs[i];
  if (!a) return;
  input.value = a.n;
  showSugs([]);
  void submit();
}
input.addEventListener('input', () => {
  if ($('msg').textContent) $('msg').textContent = '';
  const q = currentQ();
  showSugs(q && view() === 'ask' ? suggest(q, input.value) : []);
});
input.addEventListener('keydown', (e) => {
  if (!sugs.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const d = e.key === 'ArrowDown' ? 1 : -1;
    const n = sugs.length + 1; // -1 = ninguna elegida
    showSugs(sugs, ((sugSel + 1 + d + n) % n) - 1);
  } else if (e.key === 'Escape') showSugs([]);
});
$('sugs').addEventListener('pointerdown', (e) => {
  const li = (e.target as HTMLElement).closest('li');
  if (!li) return;
  e.preventDefault(); // que el campo no pierda el foco (en celular se cerraría el teclado)
  pickSug(Number(li.dataset.i));
});
$('btn-help').addEventListener('click', () => openDialog('dlg-help'));
$('btn-stats').addEventListener('click', showStats);
$('btn-settings').addEventListener('click', () => openDialog('dlg-settings'));
$('dlg-help').addEventListener('close', saveSeenHelp);
// Mientras se juega, nada se mueve a mano: ni rueda, ni arrastrar, ni teclas de scroll
const locked = () => document.body.classList.contains('is-locked');
window.addEventListener('wheel', (e) => locked() && !(e.target as HTMLElement).closest('dialog') && e.preventDefault(), { passive: false });
window.addEventListener(
  'touchmove',
  (e) => {
    if (locked() && !(e.target as HTMLElement).closest('dialog')) e.preventDefault();
  },
  { passive: false },
);
window.addEventListener('keydown', (e) => {
  if (!locked() || (e.target as HTMLElement).closest('input, textarea, dialog')) return;
  if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End', ' '].includes(e.key)) e.preventDefault();
});
// Al abrir el teclado la escena se achica: la cámara se reajusta
const refit = () => place(shownKm, false);
window.visualViewport?.addEventListener('resize', refit);
window.addEventListener('resize', refit);

// ---------- arranque ----------
async function init() {
  try {
    const [dataRes, schedRes, stopsRes] = await Promise.all([
      fetch('/paine/preguntas.json', { cache: 'no-cache' }),
      fetch('/paine/schedule.json', { cache: 'no-cache' }).catch(() => null),
      fetch('/paine/paradas.json', { cache: 'no-cache' }),
    ]);
    if (!dataRes.ok || !stopsRes.ok) throw new Error('datos');
    const all = ((await dataRes.json()) as { preguntas: Question[] }).preguntas;
    paradas = ((await stopsRes.json()) as { paradas: Parada[] }).paradas;
    const byId = new Map(all.map((q) => [q.id, q]));
    const sched: ScheduleFile | null = schedRes && schedRes.ok ? await schedRes.json() : null;
    const ids = sched ? entryForDay(sched, today, COMPLETO_SALT) : null;
    questions = (ids ?? []).map((id) => byId.get(id)).filter((q): q is Question => !!q);
    if (questions.length < ROUNDS) {
      console.warn('[paine] El schedule no cubre hoy: usando respaldo determinístico.');
      const r = mulberry32(hashString(`${COMPLETO_SALT}:fallback:${today}`));
      questions = [...all].sort(() => r() - 0.5).slice(0, ROUNDS);
    }
  } catch {
    $('question').textContent = 'No se pudo cargar el viaje. Revisa tu conexión y recarga.';
    return;
  }
  const map = $('map');
  map.innerHTML = worldSvg(paradas, GOAL_KM);
  map.style.height = `${worldH(GOAL_KM)}px`;
  $('clouds').innerHTML = cloudsHtml(GOAL_KM);
  // Si recargó a mitad de una pregunta y ya se le acabó el tiempo, cuenta como agotado
  if (view() === 'ask' && remaining() <= 0) timeOut();
  shownKm = totalKm(daily.played);
  render();
  place(shownKm, false);
  $('height').textContent = `${fmtKm(shownKm)} km`;
  if (!loadSeenHelp() && daily.status === 'idle') openDialog('dlg-help');
}

init();
