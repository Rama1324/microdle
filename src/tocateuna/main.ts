import '../shared/base.css';
import './tocateuna.css';
import {
  buildTocateShare,
  buscar,
  CORTES,
  corteActual,
  esLaCancion,
  estadoDe,
  etiqueta,
  fmtSeg,
  MAX_TRIES,
  mismoArtista,
  resolver,
  resultadoTexto,
  segundosGanados,
  TOCATE_EPOCH,
  TOCATE_SALT,
  type Cancion,
  type Intento,
} from './game';
import {
  loadTocateDaily,
  loadTocatePractica,
  loadTocateSettings,
  saveTocateDaily,
  saveTocatePractica,
  saveTocateSettings,
  TOCATE_STATS,
  type TocateDaily,
} from './state';
import { Cortes } from './player';
import { entryForDay, type ScheduleFile } from '../shared/schedule';
import { dateForDay, dayIndex, formatCountdown, msUntilNextDay, puzzleNumber } from '../shared/time';
import { getStats, recordResult } from '../shared/stats';
import { recordDailyPlayed } from '../shared/activity';
import { shareResult } from '../shared/share';
import { bindThemeRadios, initTheme } from '../shared/theme';
import { openDialog, renderStats, setupDialogs } from '../shared/ui/dialogs';
import { announce, startCountdown, toast } from '../shared/ui/toast';
import { icons } from '../shared/ui/icons';
import { haptic, HAPTIC, hapticsEnabled, reducedMotion, setHapticsEnabled } from '../shared/ui/haptics';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => n.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// ---------- estado ----------
const params = new URLSearchParams(location.search);
if (params.has('hoy')) history.replaceState(null, '', location.pathname);
/** Día de esta sesión: no cambia aunque pase la medianoche */
const today = dayIndex(TOCATE_EPOCH);
const settings = loadTocateSettings();
let catalogo: Cancion[] = [];
let respuesta: Cancion | null = null;
/** La partida en pantalla: la del día o, en modo «Otra canción», la de práctica */
let daily: TocateDaily = loadTocateDaily(today);
let modo: 'dia' | 'practica' = 'dia';
/** La canción del día (null si hoy no hay una autorizada) */
let hoy: Cancion | null = null;
let practica = loadTocatePractica();
const player = new Cortes();
let raf = 0;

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
const input = $<HTMLInputElement>('q');
const playBtn = $<HTMLButtonElement>('btn-play');

// La franja: seis tramos, cada uno tan ancho como los segundos que agrega (1+1+2+3+4+5 = 16)
const TOTAL = CORTES[CORTES.length - 1];
$('cortes').innerHTML =
  CORTES.map((c, i) => `<span class="corte" data-i="${i}" style="flex:${c - (CORTES[i - 1] ?? 0)}"><i class="lleno"></i></span>`).join('') +
  '<span class="cabezal" id="cabezal"></span>';
/** Como la duración de un tema en el reverso de un LP: 0:01, 0:02 … 0:16 */
const dur = (s: number) => `0:${String(s).padStart(2, '0')}`;

// ---------- render ----------
const jugando = () => daily.status === 'playing';

function render() {
  const n = daily.intentos.length;
  const disp = corteActual(daily.intentos);
  const fin = !jugando();
  $('edicion').textContent = modo === 'dia' ? `#${puzzleNumber(today)}` : 'Otra canción';
  $('intento-n').textContent = fin ? (daily.status === 'won' ? ' · resuelta' : ' · revelada') : ` · intento ${n + 1} de ${MAX_TRIES}`;
  // Al terminar se puede escuchar el fragmento completo de 16 s
  const sec = fin ? TOTAL : disp;
  $('preg-seg').textContent = fmtSeg(fin ? CORTES[0] : disp);
  playBtn.setAttribute('aria-label', `${player.playing ? 'Detener' : 'Escuchar'} ${fmtSeg(sec)}`);
  playBtn.disabled = !respuesta || !player.ready;
  [...$('cortes').children].forEach((el) => {
    const i = Number((el as HTMLElement).dataset.i);
    if (Number.isNaN(i)) return;
    el.classList.toggle('abierto', fin || CORTES[i] <= disp);
    el.classList.toggle('actual', !fin && CORTES[i] === disp);
  });
  // Marca sobre la franja: hasta dónde está desbloqueado
  const marca = $('marca');
  marca.style.left = `${(sec / TOTAL) * 100}%`;
  marca.classList.toggle('al-final', sec === TOTAL);
  marca.hidden = fin;
  $('marca-txt').textContent = `${sec} s`;
  if (!player.playing) paintTime(0, sec);
  const ultimo = n === MAX_TRIES - 1;
  $('btn-mas').innerHTML = ultimo ? 'No la sé' : `Saltar <span class="num">+${CORTES[n + 1] - CORTES[n]} s</span>`;
  $('form').hidden = fin;
  renderHistorial();
  renderReveal();
}

function paintTime(t: number, sec: number) {
  const tiempo = $('tiempo');
  if (!player.ready) return;
  tiempo.innerHTML = `<span class="num">${num(t)}</span> <span class="muted">/ ${sec} s</span>`;
  // Cabezal: lo que ya sonó queda oscuro, lo que falta del corte queda claro
  $('cabezal').style.width = `${(t / TOTAL) * 100}%`;
}

function renderHistorial() {
  const byId = new Map(catalogo.map((c) => [c.id, c]));
  const rows: string[] = [];
  const actual = jugando() ? daily.intentos.length : -1;
  for (let i = 0; i < MAX_TRIES; i++) {
    const it: Intento | undefined = daily.intentos[i];
    const n = `<span class="h-n num">${i + 1}</span>`;
    const d = `<span class="h-d num">${dur(CORTES[i])}</span>`;
    if (!it) {
      const txt = i === actual ? `Intento ${i + 1} de ${MAX_TRIES}` : '';
      rows.push(`<li class="h-vacio${i === actual ? ' h-actual' : ''}">${n}<span class="h-txt">${txt}</span><span class="h-mark"></span>${d}</li>`);
      continue;
    }
    if (it.t === 'pasa') {
      rows.push(`<li class="h-pasa">${n}<span class="h-txt">Saltaste</span><span class="h-mark" aria-hidden="true">»</span>${d}</li>`);
      continue;
    }
    const c = byId.get(it.id);
    const name = c ? etiqueta(c) : it.id;
    if (it.t === 'acierto') {
      rows.push(`<li class="h-ok">${n}<span class="h-txt">${esc(name)}</span><span class="h-mark" aria-label="correcta">✓</span>${d}</li>`);
    } else {
      const casi = c && respuesta && mismoArtista(c, respuesta);
      rows.push(
        `<li class="h-error${casi ? ' h-casi' : ''}">${n}<span class="h-txt">${esc(name)}${casi ? ' <small>· mismo artista</small>' : ''}</span><span class="h-mark" aria-label="incorrecta">✗</span>${d}</li>`,
      );
    }
  }
  $('historial').innerHTML = rows.join('');
}

function renderReveal() {
  const el = $('reveal');
  if (jugando() || !respuesta) {
    el.hidden = true;
    return;
  }
  const r = respuesta;
  const a = r.audio!;
  const won = daily.status === 'won';
  el.hidden = false;
  el.innerHTML = `
    <p class="r-head">${resultadoTexto(daily.intentos)}</p>
    <div class="r-disco">
      <p class="r-titulo">${esc(r.titulo)}</p>
      <p class="r-artista">${esc(r.artistas.join(', '))}</p>
      ${r.creditos ? `<p class="r-creditos">${esc(r.creditos)}</p>` : ''}
    </div>
    <p class="r-version"><span class="label">Escuchaste</span> ${esc(a.version)}${r.tradicional ? ' <span class="muted">(obra con muchas versiones: valía el título)</span>' : ''}</p>
    ${r.escuchar ? `<p><a class="r-link" href="${esc(r.escuchar.url)}" target="_blank" rel="noopener noreferrer">${esc(r.escuchar.texto)} ↗</a></p>` : ''}
    <p class="r-lic small muted">Audio: ${esc(a.autoria)} · <a href="${esc(a.licenciaUrl)}" target="_blank" rel="noopener noreferrer">${esc(a.licencia)}</a> · <a href="${esc(a.fuenteUrl)}" target="_blank" rel="noopener noreferrer">fuente</a>. Recortado para el juego.</p>
    ${
      modo === 'dia'
        ? `<div class="r-actions">
      <button type="button" class="btn btn-primary" id="btn-share">${icons.share}<span>Compartir</span></button>
      <div class="countdown-box"><span class="stat-l">${proximaLabel()}</span><span class="countdown" data-countdown>--:--:--</span></div>
    </div>`
        : ''
    }
    ${botonesOtra()}`;
  el.classList.toggle('is-won', won);
  $('btn-share')?.addEventListener('click', doShare);
  bindOtra(el);
  tick();
}

// ---------- audio ----------
function frame() {
  const sec = jugando() ? corteActual(daily.intentos) : TOTAL;
  paintTime(player.elapsed(), sec);
  if (player.playing) raf = requestAnimationFrame(frame);
}

function stopAudio() {
  player.stop();
  cancelAnimationFrame(raf);
  document.body.classList.remove('is-playing');
  render();
}

async function togglePlay() {
  if (!respuesta?.audio || !player.ready) return;
  if (player.playing) return stopAudio();
  const sec = jugando() ? corteActual(daily.intentos) : TOTAL;
  try {
    await player.play(respuesta.audio.inicio, sec, () => {
      cancelAnimationFrame(raf);
      document.body.classList.remove('is-playing');
      paintTime(sec, sec);
      render();
    });
  } catch {
    $('audio-error').hidden = false;
    return;
  }
  document.body.classList.add('is-playing');
  render();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(frame);
}

async function loadAudio() {
  if (!respuesta?.audio) return;
  $('audio-error').hidden = true;
  $('tiempo').textContent = 'Cargando audio…';
  try {
    await player.load(respuesta.audio.archivo);
  } catch {
    // Sin audio no se puede jugar, pero no se gasta nada: el intento queda igual
    $('audio-error').hidden = false;
    $('tiempo').textContent = 'Sin audio';
  }
  render();
}

// ---------- sugerencias ----------
let sugs: Cancion[] = [];
let sel = -1;
function showSugs(list: Cancion[], s = -1) {
  sugs = list;
  sel = s;
  const ul = $('sugs');
  ul.hidden = !list.length;
  input.setAttribute('aria-expanded', String(list.length > 0));
  ul.innerHTML = list
    .map(
      (c, i) =>
        `<li role="option" id="sug-${i}" data-i="${i}" aria-selected="${i === s}" class="${i === s ? 'is-sel' : ''}"><span class="s-t">${esc(c.titulo)}</span> <span class="s-a">— ${esc(c.artistas.join(', '))}</span></li>`,
    )
    .join('');
  if (s >= 0) input.setAttribute('aria-activedescendant', `sug-${s}`);
  else input.removeAttribute('aria-activedescendant');
}

function elegir(i: number) {
  const c = sugs[i];
  if (!c) return;
  input.value = etiqueta(c);
  showSugs([]);
  input.focus();
}

input.addEventListener('input', () => {
  $('msg').textContent = '';
  showSugs(buscar(catalogo, input.value));
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!sugs.length) return;
    e.preventDefault();
    const n = sugs.length + 1; // -1 = ninguna
    showSugs(sugs, ((sel + 1 + (e.key === 'ArrowDown' ? 1 : -1) + n) % n) - 1);
  } else if (e.key === 'Enter' && sel >= 0) {
    // Enter sobre una sugerencia la elige; el siguiente Enter prueba
    e.preventDefault();
    elegir(sel);
  } else if (e.key === 'Escape') showSugs([]);
});
$('sugs').addEventListener('pointerdown', (e) => {
  const li = (e.target as HTMLElement).closest('li');
  if (!li) return;
  e.preventDefault(); // el campo no pierde el foco (en celular no se cierra el teclado)
  elegir(Number(li.dataset.i));
});
input.addEventListener('blur', () => setTimeout(() => showSugs([]), 120));

// ---------- jugar ----------
function avanzar(it: Intento) {
  stopAudio();
  const intentos = [...daily.intentos, it];
  daily = { ...daily, intentos, status: estadoDe(intentos) };
  guardar();
  if (daily.status !== 'playing') finish();
  input.value = '';
  showSugs([]);
  render();
}

function probar() {
  if (!respuesta || !jugando()) return;
  const c = resolver(catalogo, input.value);
  if (!c) {
    $('msg').textContent = input.value.trim() ? 'Elige una canción de la lista.' : 'Escribe un título o un artista.';
    haptic(HAPTIC.bad);
    return;
  }
  if (daily.intentos.some((i) => i.t !== 'pasa' && i.id === c.id)) {
    $('msg').textContent = 'Ya probaste esa. Elige otra.';
    return;
  }
  $('msg').textContent = '';
  const ok = esLaCancion(c, respuesta);
  haptic(ok ? HAPTIC.ok : HAPTIC.bad);
  avanzar(ok ? { t: 'acierto', id: c.id } : { t: 'error', id: c.id });
  if (ok) announce(`${resultadoTexto(daily.intentos)}. Era ${etiqueta(respuesta)}.`);
  else if (jugando()) announce(`No es ${c.titulo}. Ahora tienes ${fmtSeg(corteActual(daily.intentos))}.`);
  else announce(`Se acabaron los intentos. Era ${etiqueta(respuesta)}.`);
}

function escucharMas() {
  if (!respuesta || !jugando()) return;
  avanzar({ t: 'pasa' });
  if (jugando()) announce(`Ahora tienes ${fmtSeg(corteActual(daily.intentos))}.`);
  else announce(`Era ${etiqueta(respuesta)}.`);
}

function guardar() {
  if (modo === 'dia') return saveTocateDaily(daily);
  practica = { ...practica, intentos: daily.intentos, status: daily.status };
  if (practica.status !== 'playing' && practica.id && !practica.jugadas.includes(practica.id)) practica.jugadas = [...practica.jugadas, practica.id];
  saveTocatePractica(practica);
}

function finish() {
  if (modo === 'practica') {
    // La práctica no suma racha ni estadísticas
    requestAnimationFrame(() => $('reveal').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' }));
    return;
  }
  const s = segundosGanados(daily.intentos);
  const won = s != null;
  const idx = won ? CORTES.indexOf(s as (typeof CORTES)[number]) : null;
  recordResult(TOCATE_STATS, today, { won, bucket: idx, score: won ? idx! + 1 : 0 });
  recordDailyPlayed('tocateuna', dateForDay(TOCATE_EPOCH, today));
  requestAnimationFrame(() => $('reveal').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' }));
}

/** La partida del día, aunque en pantalla esté la de práctica */
const delDia = () => (modo === 'dia' ? daily : loadTocateDaily(today));

async function doShare() {
  if (!hoy) return;
  const text = buildTocateShare({ number: puzzleNumber(today), intentos: delDia().intentos, catalogo, respuesta: hoy });
  const r = await shareResult(text);
  if (r === 'copied') toast('Copiado. Pégalo donde quieras.');
  else if (r === 'failed') toast('No se pudo copiar.');
}

function showStats() {
  const s = getStats(TOCATE_STATS, today);
  const pct = s.played ? Math.round((s.wins / s.played) * 100) : 0;
  const dia = delDia();
  const done = !!hoy && dia.status !== 'playing';
  const g = segundosGanados(dia.intentos);
  renderStats($('stats-body'), {
    numbers: [
      [s.played, 'Jugadas'],
      [`${pct}%`, 'Sacadas'],
      [s.currentStreak, 'Racha'],
      [s.maxStreak, 'Mejor racha'],
    ],
    dist: {
      title: 'Segundos que necesitaste',
      labels: CORTES.map((c) => `${c} s`),
      values: s.dist,
      highlight: g != null ? CORTES.indexOf(g as (typeof CORTES)[number]) : null,
      aria: (n, l) => `${n} ${n === 1 ? 'vez' : 'veces'} en ${l}`,
    },
    footer: done ? { countdown: true, share: true, countdownLabel: proximaLabel() } : { note: 'Termina la canción de hoy para compartir tu resultado.' },
  });
  $('stats-body').querySelector('[data-share]')?.addEventListener('click', doShare);
  tick();
  openDialog('dlg-stats');
}

// ---------- reloj (nunca recarga sola) ----------
const newDay = () => dayIndex(TOCATE_EPOCH) !== today;
const tick = startCountdown(
  () => (newDay() ? '00:00:00' : formatCountdown(msUntilNextDay())),
  newDay,
  () => {
    const el = $('new-day');
    if (el.hidden) {
      el.hidden = false;
      announce('Ya hay canción nueva');
    }
  },
);

// ---------- eventos ----------
playBtn.addEventListener('click', () => void togglePlay());
$('btn-mas').addEventListener('click', escucharMas);
$('btn-retry').addEventListener('click', () => void loadAudio());
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  probar();
});
// Espacio = play/stop cuando no se está escribiendo
document.addEventListener('keydown', (e) => {
  if (e.key !== ' ' || document.querySelector('dialog[open]')) return;
  if ((e.target as HTMLElement).closest('input, textarea, button, a, select')) return;
  e.preventDefault();
  void togglePlay();
});
// Al salir de la pestaña o de la página, el audio se detiene
document.addEventListener('visibilitychange', () => document.hidden && player.playing && stopAudio());
window.addEventListener('pagehide', () => player.stop());
$('btn-help').addEventListener('click', () => openDialog('dlg-help'));
$('btn-stats').addEventListener('click', showStats);
$('btn-settings').addEventListener('click', () => openDialog('dlg-settings'));
$('dlg-help').addEventListener('close', () => {
  settings.seenHelp = true;
  saveTocateSettings(settings);
});

// ---------- varias canciones: «Otra canción» ----------
/** Canciones autorizadas que no son la del día */
const otras = () => catalogo.filter((c) => c.audio && c.id !== hoy?.id);
const practicaEnCurso = () => {
  const c = practica.id ? otras().find((x) => x.id === practica.id) : undefined;
  return c && practica.status === 'playing' ? c : null;
};

/** Las que aún no jugaste en práctica (sin repetir) */
const libres = () => otras().filter((c) => c.id !== practica.id && !practica.jugadas.includes(c.id));

function botonesOtra() {
  if (!otras().length) return '';
  const b: string[] = [];
  const seguir = modo === 'dia' && practicaEnCurso();
  const quedan = libres().length;
  if (seguir) b.push('<button type="button" class="btn" data-otra>Seguir con la otra canción</button>');
  else if (quedan) b.push(`<button type="button" class="btn ${modo === 'practica' ? 'btn-primary' : ''}" data-otra>Otra canción <span class="num">· quedan ${quedan}</span></button>`);
  if (modo === 'practica' && hoy) b.push('<button type="button" class="btn" data-dia>Volver a la del día</button>');
  const nota =
    seguir || quedan
      ? modo === 'dia'
        ? '¿Quieres seguir? Hay más canciones para jugar, sin que cuenten para tu racha.'
        : ''
      : 'Ya jugaste todas las canciones disponibles por ahora.';
  return `<div class="r-otra">${nota ? `<p class="small muted">${nota}</p>` : ''}${b.length ? `<div class="r-otra-btns">${b.join('')}</div>` : ''}</div>`;
}

function bindOtra(root: HTMLElement) {
  root.querySelector('[data-otra]')?.addEventListener('click', jugarOtra);
  root.querySelector('[data-dia]')?.addEventListener('click', volverAlDia);
}

function jugarOtra() {
  const enCurso = practicaEnCurso();
  if (enCurso && modo === 'dia') return entrar('practica', enCurso);
  const l = libres();
  if (!l.length) return;
  const c = l[Math.floor(Math.random() * l.length)];
  // Si se abandona una a medias, igual cuenta como vista: no vuelve a salir
  const jugadas = practica.id && !practica.jugadas.includes(practica.id) ? [...practica.jugadas, practica.id] : practica.jugadas;
  practica = { id: c.id, intentos: [], status: 'playing', jugadas };
  saveTocatePractica(practica);
  entrar('practica', c);
}

function volverAlDia() {
  if (!hoy) return;
  entrar('dia', hoy);
}

function entrar(m: 'dia' | 'practica', c: Cancion) {
  player.stop();
  cancelAnimationFrame(raf);
  document.body.classList.remove('is-playing');
  modo = m;
  respuesta = c;
  daily = m === 'dia' ? loadTocateDaily(today) : { day: today, intentos: practica.intentos, status: practica.status };
  $('linea').hidden = false;
  $('tiempo').hidden = false;
  $('historial').hidden = false;
  $('player').classList.remove('sin');
  $('sin-cancion').hidden = true;
  input.value = '';
  $('msg').textContent = '';
  showSugs([]);
  render();
  window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  void loadAudio();
}

// ---------- arranque ----------
let hayManana = false;
/** Solo prometemos «próxima canción» si mañana ya hay un audio autorizado en el calendario. */
function proximaLabel() {
  return hayManana ? 'Próxima canción en' : 'Mañana aún sin canción · cambio de día en';
}

function sinCancion() {
  $('linea').hidden = true;
  $('tiempo').hidden = true;
  $('form').hidden = true;
  $('historial').hidden = true;
  $('player').classList.add('sin');
  playBtn.disabled = true;
  playBtn.setAttribute('aria-label', 'Hoy no hay canción');
  const el = $('sin-cancion');
  el.hidden = false;
  el.innerHTML = `
    <p class="r-head">Hoy no hay canción.</p>
    <p>Solo ponemos canciones cuando tenemos una grabación con licencia o autorización para usarla en el juego, y todavía no hay una para hoy.</p>
    ${otras().length ? botonesOtra() : '<p><a class="btn" href="/">Ver los otros juegos</a></p>'}`;
  bindOtra(el);
  $('edicion').textContent = `#${puzzleNumber(today)}`;
}

async function init() {
  try {
    const [dataRes, schedRes] = await Promise.all([
      fetch('/tocateuna/canciones.json', { cache: 'no-cache' }),
      fetch('/tocateuna/schedule.json', { cache: 'no-cache' }).catch(() => null),
    ]);
    if (!dataRes.ok) throw new Error(String(dataRes.status));
    catalogo = ((await dataRes.json()) as { canciones: Cancion[] }).canciones;
    const sched: ScheduleFile | null = schedRes && schedRes.ok ? await schedRes.json() : null;
    const id = sched ? entryForDay(sched, today, TOCATE_SALT)?.[0] : undefined;
    hayManana = !!(sched && entryForDay(sched, today + 1, TOCATE_SALT)?.[0]);
    respuesta = hoy = catalogo.find((c) => c.id === id && c.audio) ?? null;
    $('data-version').textContent = `${catalogo.length} canciones en el buscador.`;
  } catch {
    $('tiempo').textContent = 'No se pudo cargar el juego. Revisa tu conexión y recarga.';
    return;
  }
  if (!respuesta) return sinCancion();
  render();
  await loadAudio();
  if (!settings.seenHelp) openDialog('dlg-help');
}

init();
