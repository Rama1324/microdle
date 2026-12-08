import '../shared/base.css';
import './hub.css';
import { globalStreak } from '../shared/activity';
import { getThemeSetting, initTheme, setThemeSetting, type ThemeSetting } from '../shared/theme';
import { santiagoISO } from '../shared/time';
import { gameCards } from './cards';
import { icons } from '../shared/ui/icons';

const $ = (id: string) => document.getElementById(id)!;

// ---------- tema: botón que rota auto → claro → oscuro ----------
const NEXT: Record<ThemeSetting, ThemeSetting> = { auto: 'light', light: 'dark', dark: 'auto' };
const LABEL: Record<ThemeSetting, string> = { auto: 'Tema automático', light: 'Tema claro', dark: 'Tema oscuro' };
function paintThemeBtn() {
  const t = getThemeSetting();
  const b = $('btn-theme');
  b.innerHTML = icons[t === 'auto' ? 'auto' : t === 'light' ? 'sun' : 'moon'];
  b.setAttribute('aria-label', `${LABEL[t]}. Cambiar tema`);
  b.title = LABEL[t];
}
initTheme();
paintThemeBtn();
$('btn-theme').addEventListener('click', () => {
  setThemeSetting(NEXT[getThemeSetting()]);
  paintThemeBtn();
});

// ---------- franja: fecha y racha ----------
const fecha = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  .format(new Date(`${santiagoISO()}T12:00:00Z`))
  .replace(/\./g, '')
  .toUpperCase();
$('today').textContent = fecha;
const streak = globalStreak();
$('hub-streak').textContent = streak > 0 ? `${streak} ${streak === 1 ? 'día seguido' : 'días seguidos'}` : 'Empieza tu racha hoy';

$('hub-cards').innerHTML = gameCards();
