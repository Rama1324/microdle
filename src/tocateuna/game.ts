/**
 * Tócate Una: la canción chilena del día por fragmentos cada vez más largos.
 * Lógica pura (sin DOM): la usan el cliente, los scripts y los tests.
 */
import { GAMES } from '../shared/config';
import type { GenerateContext } from '../shared/schedule';
import { shareUrl } from '../shared/share';

export const TOCATE_EPOCH = GAMES.tocateuna.epoch;
export const TOCATE_SALT = 'tocateuna-cl';

/** Segundos que se escuchan en cada intento, todos desde el mismo punto editorial. */
export const CORTES = [1, 2, 4, 7, 11, 16] as const;
export const MAX_TRIES = CORTES.length;
/** El archivo debe durar al menos inicio + último corte. */
export const MAX_SEGUNDOS = CORTES[CORTES.length - 1];

export type Genero = 'himno' | 'folclor' | 'nueva-cancion' | 'rock' | 'pop' | 'cumbia' | 'urbano';

export interface AudioPista {
  /** Ruta pública del archivo (nombre opaco: no delata la canción) */
  archivo: string;
  /** Segundo del archivo donde parte el primer corte */
  inicio: number;
  /** Duración del archivo publicado (debe alcanzar inicio + 16 s) */
  duracion: number;
  /** Qué grabación es (se muestra al revelar) */
  version: string;
  fuente: string;
  fuenteUrl: string;
  autoria: string;
  licencia: string;
  licenciaUrl: string;
  /** Por qué se puede usar en el juego */
  permiso: string;
  revisado: string;
}

export interface Cancion {
  id: string;
  titulo: string;
  /** Todos los intérpretes acreditados (en una colaboración, todos se pueden buscar) */
  artistas: string[];
  /** Títulos alternativos conocidos */
  alias?: string[];
  genero: Genero;
  /**
   * Obra tradicional con muchas versiones (cueca, himno): se acepta el título o
   * cualquiera de sus variantes sin importar la grabación que conozca el jugador.
   */
  tradicional?: boolean;
  estado: 'publicada' | 'pendiente';
  audio?: AudioPista | null;
  escuchar?: { texto: string; url: string } | null;
  creditos?: string;
}

export type Intento = { t: 'pasa' } | { t: 'error'; id: string } | { t: 'acierto'; id: string };

// ---------- texto ----------
/** Para comparar: minúsculas, sin tildes, sin signos; "&" vale "y". */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' y ')
    .replace(/['’`´]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

/** "Título — Artista, Artista" (así se muestra en las sugerencias y en el historial). */
export const etiqueta = (c: Cancion) => `${c.titulo} — ${c.artistas.join(', ')}`;

const titulos = (c: Cancion) => [c.titulo, ...(c.alias ?? [])].map(fold);

/**
 * Sugerencias por título o artista. Cada palabra escrita debe calzar con el
 * comienzo de alguna palabra del título, de un alias o de un artista
 * ("cris mj" → todos sus temas, incluidas las colaboraciones).
 */
export function buscar(catalogo: Cancion[], q: string, limit = 8): Cancion[] {
  const f = fold(q);
  if (!f) return [];
  const qw = f.split(' ');
  const out: { c: Cancion; s: number }[] = [];
  for (const c of catalogo) {
    const ts = titulos(c);
    const as = c.artistas.map(fold);
    const words = [...ts, ...as].join(' ').split(' ');
    if (!qw.every((w) => words.some((x) => x.startsWith(w)))) continue;
    // primero lo que empieza igual que el título o un artista, después lo demás
    let s = 3;
    if (ts.some((t) => t === f)) s = 0;
    else if (ts.some((t) => t.startsWith(f))) s = 1;
    else if (as.some((a) => a.startsWith(f) || f.startsWith(a))) s = 2;
    out.push({ c, s });
  }
  out.sort((a, b) => a.s - b.s || a.c.titulo.localeCompare(b.c.titulo, 'es'));
  return out.slice(0, limit).map((o) => o.c);
}

/**
 * Lo escrito en el campo → canción, sin adivinar: vale la etiqueta exacta
 * ("Tren al sur — Los Prisioneros") o un título/alias que sea de una sola obra.
 */
export function resolver(catalogo: Cancion[], texto: string): Cancion | null {
  const f = fold(texto);
  if (!f) return null;
  const exacta = catalogo.find((c) => fold(etiqueta(c)) === f);
  if (exacta) return exacta;
  const porTitulo = catalogo.filter((c) => titulos(c).includes(f));
  if (!porTitulo.length) return null;
  // Varias grabaciones de una misma obra tradicional cuentan como una sola
  const obras = new Set(porTitulo.map(obraKey));
  return obras.size === 1 ? porTitulo[0] : null;
}

/** Clave de la obra: en las tradicionales, el título (cualquier versión vale). */
const obraKey = (c: Cancion) => (c.tradicional ? `obra:${fold(c.titulo)}` : `id:${c.id}`);

/** ¿El intento cuenta como la canción del día? */
export function esLaCancion(intento: Cancion, respuesta: Cancion): boolean {
  if (intento.id === respuesta.id) return true;
  if (!respuesta.tradicional) return false;
  const r = titulos(respuesta);
  return titulos(intento).some((t) => r.includes(t));
}

/** Comparten algún intérprete (para el cuadrado amarillo al compartir). */
export const mismoArtista = (a: Cancion, b: Cancion) => a.artistas.some((x) => b.artistas.map(fold).includes(fold(x)));

// ---------- partida ----------
export type Estado = 'playing' | 'won' | 'lost';

export function estadoDe(intentos: Intento[]): Estado {
  if (intentos.some((i) => i.t === 'acierto')) return 'won';
  return intentos.length >= MAX_TRIES ? 'lost' : 'playing';
}

/** Segundos disponibles ahora (el corte del intento en curso). */
export function corteActual(intentos: Intento[]): number {
  return CORTES[Math.min(intentos.length, MAX_TRIES - 1)];
}

/** Segundos con que la sacó (el corte del intento ganador). */
export function segundosGanados(intentos: Intento[]): number | null {
  const i = intentos.findIndex((x) => x.t === 'acierto');
  return i < 0 ? null : CORTES[i];
}

export const fmtSeg = (n: number) => `${n} ${n === 1 ? 'segundo' : 'segundos'}`;

export function resultadoTexto(intentos: Intento[]): string {
  const s = segundosGanados(intentos);
  return s == null ? 'Esta vez no la sacaste' : `La sacaste en ${fmtSeg(s)}`;
}

/** Texto para compartir, sin título ni artista. */
export function buildTocateShare(opts: { number: number; intentos: Intento[]; catalogo: Cancion[]; respuesta: Cancion }): string {
  const byId = new Map(opts.catalogo.map((c) => [c.id, c]));
  const squares = opts.intentos
    .map((i) => {
      if (i.t === 'acierto') return '🟩';
      if (i.t === 'pasa') return '⬛';
      const c = byId.get(i.id);
      return c && mismoArtista(c, opts.respuesta) ? '🟨' : '🟥';
    })
    .join('');
  const s = segundosGanados(opts.intentos);
  const head = s == null ? `Tócate Una #${opts.number} · No la saqué` : `Tócate Una #${opts.number} · La saqué en ${s} s`;
  return [`${head} ${squares}`, shareUrl(GAMES.tocateuna.path)].join('\n');
}

// ---------- calendario ----------
/** Los géneros no se repiten tres días seguidos (nada de tres urbanos o tres rock). */
const familia = (g: Genero) => g;

/** Solo entran las publicadas con audio. */
export const publicadas = (catalogo: Cancion[]) => catalogo.filter((c) => c.estado === 'publicada' && c.audio);

/**
 * Una canción por día, sin repetir nunca. Evita tres días seguidos de la misma
 * familia (tres urbanos, tres rock). Si ya no quedan canciones autorizadas sin
 * usar, el día queda vacío: el juego avisa en vez de repetir.
 */
export function generateTocateDay(catalogo: Cancion[]) {
  const pool = publicadas(catalogo);
  const byId = new Map(pool.map((c) => [c.id, c]));
  return (_day: number, ctx: GenerateContext): string[] => {
    const usadas = new Set(ctx.history.flat());
    const libres = pool.filter((c) => !usadas.has(c.id));
    if (!libres.length) return [];
    const prev = ctx.history.slice(-2).map((h) => byId.get(h[0] ?? ''));
    const bloqueada = prev.length === 2 && prev[0] && prev[1] && familia(prev[0].genero) === familia(prev[1].genero) ? familia(prev[0].genero) : null;
    const ok = libres.filter((c) => familia(c.genero) !== bloqueada);
    const lista = ok.length ? ok : libres;
    return [lista[Math.floor(ctx.rng() * lista.length)].id];
  };
}

/** ¿Una secuencia tiene tres seguidas de la misma familia? (para validar la semana editorial) */
export function tresSeguidas(generos: Genero[]): boolean {
  for (let i = 2; i < generos.length; i++) {
    const f = familia(generos[i]);
    if (f === familia(generos[i - 1]) && f === familia(generos[i - 2])) return true;
  }
  return false;
}
