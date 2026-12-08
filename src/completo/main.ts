import '../shared/base.css';
import '../hub/hub.css';
import './completo.css';
import {
  buildCompletoShare,
  COMPLETO_EPOCH,
  COMPLETO_SALT,
  GOAL_M,
  match,
  mFor,
  ROUNDS,
  SECONDS,
  TIER_LABEL,
  TIER_M,
  totalM,
  type Played,
  type Question,
} from './game';
import { BUCKET_LABELS, bucketFor, COMPLETO_STATS, loadCompletoDaily, loadSeenHelp, saveCompletoDaily, saveSeenHelp, type CompletoDaily } from './state';
import { andesSvg, cerroSvg, citySvg, cloudsSvg, tioSvg } from './art';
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

// ---------- mundo (unidades = px a escala 1) ----------
const PLATE = 80; // el completo se apoya en el plato, sobre la barra
const BASE_H = 110; // completo recién servido
const PX_PER_M = 1.6; // 500 m → la cumbre de la cordillera
const FOCUS_X = 880; // centro entre el tío y el completo (el mundo mide 1800 de ancho)
const completoH = (m: number) => BASE_H + m * PX_PER_M;

// ---------- estado ----------
const params = new URLSearchParams(location.search);
if (params.has('hoy')) history.replaceState(null, '', location.pathname);
const today = dayIndex(COMPLETO_EPOCH);
let daily: CompletoDaily = loadCompletoDaily(today);
let questions: Question[] = [];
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

$('tio').innerHTML = tioSvg();
$('andes').innerHTML = andesSvg();
$('cerro').innerHTML = cerroSvg();
$('city').innerHTML = citySvg() + citySvg();
$('clouds').innerHTML = cloudsSvg();
$('ruler-v').innerHTML = Array.from({ length: 15 }, (_, i) => {
  const m = (i + 1) * 50;
  return `<span class="rv-tick${m % 100 ? '' : ' big'}" style="bottom:${m * PX_PER_M}px">${m % 100 ? '' : `${m} m`}</span>`;
}).join('');
$<HTMLElement>('goal-line').style.bottom = `${PLATE + completoH(GOAL_M)}px`;

const input = $<HTMLInputElement>('answer');
const save = () => saveCompletoDaily(daily);
const currentQ = () => questions[daily.played.length];
const tio = $('tio');

// ---------- cámara y completo ----------
function setHeight(m: number, animate = true) {
  const scene = $('scene');
  const h = completoH(m);
  const need = Math.max(440, PLATE + h + 90);
  const s = Math.min(1, scene.clientHeight / need);
  const world = $('world');
  const c = $('completo');
  for (const el of [world, c]) el.classList.toggle('no-anim', !animate || reducedMotion());
  world.style.transform = `scale(${s})`;
  world.style.transformOrigin = `${FOCUS_X}px 100%`;
  c.style.height = `${h}px`;
  $('height').textContent = `${m} m`;
  scene.classList.toggle('is-goal', m >= GOAL_M);
}

/** Pone al tío en una pose; las animaciones viven en completo.css. */
function pose(p: 'idle' | 'bite' | 'sad' | 'party') {
  tio.classList.remove('idle', 'bite', 'sad', 'party');
  void tio.offsetWidth; // reinicia la animación aunque se repita la misma pose
  tio.classList.add(p);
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

// ---------- reloj de cada pedido ----------
const remaining = () => (daily.startedAt == null ? SECONDS : Math.max(0, SECONDS - (Date.now() - daily.startedAt) / 1000));

function paintTime() {
  const s = remaining();
  $('time').textContent = `${Math.ceil(s)} s`;
  $('timebar').style.transform = `scaleX(${s / SECONDS})`;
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
  $('order-n').textContent = `Pedido ${Math.min(n, ROUNDS)}/${ROUNDS}`;
  $('question').textContent = v === 'done' ? '¡Listo el pedido!' : (q?.texto ?? '');
  $('answer-form').hidden = v !== 'ask';
  $('btn-start').hidden = v !== 'start';
  $('btn-next').hidden = v !== 'result';
  $('panel').hidden = v === 'done';
  $('final').hidden = v !== 'done';
  document.body.classList.toggle('is-done', v === 'done');
  if (v === 'ask') startTimer();
  else {
    stopTimer();
    paintTime();
  }
  if (v === 'result' && last) {
    $('msg').innerHTML =
      'timeout' in last
        ? '<strong>Se acabó el tiempo.</strong> Este pedido no suma.'
        : `<strong class="tier t${last.t}">${TIER_LABEL[last.t]} +${TIER_M[last.t]} m</strong> ${esc(last.ans)}`;
    $('btn-next').textContent = daily.played.length >= ROUNDS ? 'Ver la boleta →' : 'Siguiente pedido →';
  } else if (v !== 'ask') $('msg').textContent = '';
  if (v === 'done') {
    renderBoleta();
    pose('party');
  }
  setHeight(totalM(daily.played), false);
}

function renderBoleta() {
  const m = totalM(daily.played);
  const lines = daily.played
    .map((p) => {
      const q = questions.find((x) => x.id === p.q);
      const what = 'timeout' in p ? '<em>Se acabó el tiempo</em>' : esc(p.ans);
      return `<li><span class="b-q">${esc(q?.texto.replace(/^Nombra\s+/, '') ?? p.q)}</span><span class="b-a">${what}</span><span class="b-m num">+${mFor(p)} m</span></li>`;
    })
    .join('');
  $('boleta').innerHTML = `
    <div class="boleta-head label"><span>Fuente de soda La Once</span><span>N° ${String(puzzleNumber(today)).padStart(4, '0')}</span></div>
    <ol class="boleta-lines">${lines}</ol>
    <p class="boleta-total"><span>Tu completo de hoy:</span> <strong class="num">${m} m</strong></p>
    <p class="boleta-note">${m >= GOAL_M ? '¡Llegó a la cordillera! Completo histórico.' : `Le faltaron ${GOAL_M - m} m para llegar a la cordillera.`}</p>
    <div class="boleta-actions">
      <button type="button" class="btn btn-tomato" id="btn-share">${icons.share}<span>Compartir resultado</span></button>
      <a class="btn" href="/">Ver más juegos</a>
    </div>
    <p class="boleta-next muted">Pedidos nuevos en <span class="countdown" data-countdown>--:--:--</span></p>`;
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
  const ans = match(q, raw);
  if (!ans) {
    $('msg').innerHTML = '<strong>No sale en la carta.</strong> Revisa cómo se escribe o prueba otra.';
    haptic(HAPTIC.bad);
    const f = $('answer-form');
    f.classList.remove('shake');
    void f.offsetWidth;
    f.classList.add('shake');
    input.select();
    return;
  }
  const before = totalM(daily.played);
  // Se guarda antes de animar: recargar a mitad de la animación no permite repetir
  daily = { ...daily, played: [...daily.played, { q: q.id, ans: ans.n, t: ans.t }], startedAt: null };
  save();
  input.blur();
  render();
  setHeight(before, false);
  const after = totalM(daily.played);
  haptic(ans.t >= 2 ? HAPTIC.ok : HAPTIC.tap);
  // El tío le pega un mordisco… y el completo crece igual
  pose('bite');
  await wait(650);
  setHeight(after);
  bubble(`<strong class="tier t${ans.t}">${TIER_LABEL[ans.t]}</strong> <span class="num">+${TIER_M[ans.t]} m</span>`);
  announce(`${ans.n}: ${TIER_LABEL[ans.t]}, más ${TIER_M[ans.t]} metros. Tu completo mide ${after} metros.`);
  await wait(900);
  pose('idle');
}

function timeOut() {
  const q = currentQ();
  if (!q || daily.startedAt == null) return;
  daily = { ...daily, played: [...daily.played, { q: q.id, timeout: true } as Played], startedAt: null };
  save();
  input.blur();
  render();
  pose('sad');
  bubble('<strong>Se acabó el tiempo</strong>');
  haptic(HAPTIC.bad);
  announce('Se acabó el tiempo. Este pedido no suma.');
}

function next() {
  bubble(null);
  if (daily.played.length >= ROUNDS) {
    daily = { ...daily, status: 'done', startedAt: null };
    save();
    const m = totalM(daily.played);
    recordResult(COMPLETO_STATS, today, { won: m >= GOAL_M, bucket: bucketFor(m), score: m });
    recordDailyPlayed('completo', dateForDay(COMPLETO_EPOCH, today));
    render();
    $('final').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    return;
  }
  pose('idle');
  daily = { ...daily, startedAt: Date.now() };
  save();
  render();
  input.value = '';
  input.focus();
}

async function doShare() {
  const r = await shareResult(buildCompletoShare({ number: puzzleNumber(today), played: daily.played }));
  if (r === 'copied') toast('Copiado. Pégalo donde quieras.');
  else if (r === 'failed') toast('No se pudo copiar.');
}

function showStats() {
  const s = getStats(COMPLETO_STATS, today);
  const avg = s.played ? Math.round(s.totalScore / s.played) : 0;
  const done = daily.status === 'done';
  renderStats($('stats-body'), {
    numbers: [
      [s.played, 'Jugadas'],
      [`${avg} m`, 'Promedio'],
      [s.wins, 'A la cordillera'],
      [s.currentStreak, 'Racha'],
    ],
    dist: {
      title: 'Alto de tus completos (m)',
      labels: BUCKET_LABELS,
      values: s.dist,
      highlight: done ? bucketFor(totalM(daily.played)) : null,
      aria: (n, l) => `${n} ${n === 1 ? 'día' : 'días'} con ${l} m`,
    },
    footer: done ? { countdown: true, share: true, countdownLabel: 'Pedidos nuevos en' } : { note: 'Termina los 7 pedidos de hoy para compartir tu completo.' },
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
      announce('Ya hay pedidos nuevos');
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
input.addEventListener('input', () => {
  if ($('msg').textContent) $('msg').textContent = '';
});
$('btn-help').addEventListener('click', () => openDialog('dlg-help'));
$('btn-stats').addEventListener('click', showStats);
$('btn-settings').addEventListener('click', () => openDialog('dlg-settings'));
$('dlg-help').addEventListener('close', saveSeenHelp);
// Al abrir el teclado la escena se achica; la cámara se reajusta
window.visualViewport?.addEventListener('resize', () => setHeight(totalM(daily.played), false));
window.addEventListener('resize', () => setHeight(totalM(daily.played), false));

// ---------- arranque ----------
async function init() {
  setHeight(totalM(daily.played), false);
  try {
    const [dataRes, schedRes] = await Promise.all([
      fetch('/completo-xl/preguntas.json', { cache: 'no-cache' }),
      fetch('/completo-xl/schedule.json', { cache: 'no-cache' }).catch(() => null),
    ]);
    if (!dataRes.ok) throw new Error(String(dataRes.status));
    const all = ((await dataRes.json()) as { preguntas: Question[] }).preguntas;
    const byId = new Map(all.map((q) => [q.id, q]));
    const sched: ScheduleFile | null = schedRes && schedRes.ok ? await schedRes.json() : null;
    const ids = sched ? entryForDay(sched, today, COMPLETO_SALT) : null;
    questions = (ids ?? []).map((id) => byId.get(id)).filter((q): q is Question => !!q);
    if (questions.length < ROUNDS) {
      console.warn('[completo] El schedule no cubre hoy: usando respaldo determinístico.');
      const r = mulberry32(hashString(`${COMPLETO_SALT}:fallback:${today}`));
      questions = [...all].sort(() => r() - 0.5).slice(0, ROUNDS);
    }
  } catch {
    $('question').textContent = 'No se pudo cargar la carta. Revisa tu conexión y recarga.';
    return;
  }
  // Si recargó a mitad de un pedido y ya se le acabó el tiempo, cuenta como agotado
  if (view() === 'ask' && remaining() <= 0) timeOut();
  render();
  if (!loadSeenHelp() && daily.status === 'idle') openDialog('dlg-help');
}

init();
