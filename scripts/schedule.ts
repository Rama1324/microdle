/**
 * Genera/extiende el schedule append-only de cada juego. El resultado se COMMITEA.
 *
 *   npm run schedule                 # todos los juegos
 *   npm run schedule -- --game micro
 *
 * Días pasados, hoy y mañana quedan congelados: se copian del schedule anterior.
 * Solo se recalculan los días futuros (por eso agregar o quitar ítems nunca cambia
 * un puzzle ya publicado).
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { extendSchedule, type ScheduleFile } from '../src/shared/schedule';
import { santiagoISO } from '../src/shared/time';
import { MICRO_EPOCH, MICRO_SALT, answerPool, generateMicroDay, microDayIndex } from '../src/micro/game/daily';
import { legacyAnswerForDay, MICRO_LEGACY_UNTIL } from '../src/micro/game/legacy';
import type { RoutesFile } from '../src/micro/types';
import { CARO_EPOCH, CARO_SALT, duelosFrom, generateCaroDay, pricedPool } from '../src/caro/game';
import type { CaroItemsFile } from '../src/caro/types';
import { dayIndex } from '../src/shared/time';
import { COMPLETO_EPOCH, COMPLETO_SALT, generateCompletoDay, type Question } from '../src/completo/game';
import { ANDEN_EPOCH, ANDEN_SALT, answerPool as andenPool, generateAndenDay, type Station } from '../src/anden/game';
import { CACHAI_EPOCH, CACHAI_SALT, generateCachaiDay, wordId, type Palabra } from '../src/cachai/game';
import { TOCATE_EPOCH, TOCATE_SALT, generateTocateDay, publicadas, type Cancion } from '../src/tocateuna/game';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function readJSON<T>(path: string): T | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
}

function write(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 0).replace(/","/g, '",\n"') + '\n');
}

function scheduleMicro() {
  const routesPath = resolve('public/micro/routes.json');
  const outPath = resolve('public/micro/schedule.json');
  const data = readJSON<RoutesFile>(routesPath);
  if (!data) throw new Error(`No existe ${routesPath}. Corre "npm run data" primero.`);
  const prev = readJSON<ScheduleFile>(outPath);
  const pool = answerPool(data.routes);
  const today = Number(arg('today') ?? microDayIndex());

  const res = extendSchedule({
    prev,
    game: 'micro',
    epoch: MICRO_EPOCH,
    salt: MICRO_SALT,
    today,
    bootstrap: (d) => (d <= MICRO_LEGACY_UNTIL ? [legacyAnswerForDay(data.routes, d)] : null),
    generate: generateMicroDay(pool),
    generatedOn: santiagoISO(),
  });
  write(outPath, res.file);
  console.log(
    `micro: ${res.file.days.length} días (hasta el ${res.file.days.length - 1}), congelados 0..${res.file.frozenThrough}` +
      ` · ${res.kept} copiados sin cambios · ${res.newlyFrozen} congelados nuevos · pool ${pool.length}`,
  );
}

/**
 * Caro: cada día son 11 ítems (10 comparaciones) con su precio congelado
 * ("id@precio"): si después se actualiza un precio, los días publicados no cambian.
 */
function scheduleCaro() {
  const itemsPath = resolve('public/caro/items.json');
  const outPath = resolve('public/caro/schedule.json');
  const data = readJSON<CaroItemsFile>(itemsPath);
  if (!data) throw new Error(`No existe ${itemsPath}. Corre "npm run caro" (valida data/caro.json) primero.`);
  const prev = readJSON<ScheduleFile>(outPath);
  const today = Number(arg('today') ?? dayIndex(CARO_EPOCH));
  const res = extendSchedule({
    prev,
    game: 'caro',
    epoch: CARO_EPOCH,
    salt: CARO_SALT,
    today,
    generate: generateCaroDay(pricedPool(data.items), duelosFrom({ duelos: data.duelos ?? [], vetados: data.vetados })),
    generatedOn: santiagoISO(),
  });
  write(outPath, res.file);
  console.log(
    `caro: ${res.file.days.length} días, congelados 0..${res.file.frozenThrough} · ${res.kept} copiados sin cambios · ${data.items.length} ítems`,
  );
}

/** Cachai: cada día es una palabra del catálogo (sin repetir hasta agotarlo). */
function scheduleCachai() {
  const dataPath = resolve('public/cachai/palabras.json');
  const outPath = resolve('public/cachai/schedule.json');
  const data = readJSON<{ palabras: Palabra[] }>(dataPath);
  if (!data) throw new Error(`No existe ${dataPath}. Corre "npm run cachai" primero.`);
  const prev = readJSON<ScheduleFile>(outPath);
  const today = Number(arg('today') ?? dayIndex(CACHAI_EPOCH));
  const ids = data.palabras.map(wordId);
  const res = extendSchedule({
    prev,
    game: 'cachai',
    epoch: CACHAI_EPOCH,
    salt: CACHAI_SALT,
    today,
    generate: generateCachaiDay(data.palabras),
    generatedOn: santiagoISO(),
  });
  write(outPath, res.file);
  console.log(`cachai: ${res.file.days.length} días, congelados 0..${res.file.frozenThrough} · ${res.kept} copiados sin cambios · ${ids.length} palabras`);
}

/** Andén: cada día es una estación con foto (sin repetir hasta agotarlas). */
function scheduleAnden() {
  const dataPath = resolve('public/anden/estaciones.json');
  const outPath = resolve('public/anden/schedule.json');
  const data = readJSON<{ estaciones: Station[] }>(dataPath);
  if (!data) throw new Error(`No existe ${dataPath}. Corre "npm run anden" primero.`);
  const prev = readJSON<ScheduleFile>(outPath);
  const today = Number(arg('today') ?? dayIndex(ANDEN_EPOCH));
  const ids = andenPool(data.estaciones);
  const res = extendSchedule({ prev, game: 'anden', epoch: ANDEN_EPOCH, salt: ANDEN_SALT, today, generate: generateAndenDay(ids), generatedOn: santiagoISO() });
  write(outPath, res.file);
  console.log(`anden: ${res.file.days.length} días, congelados 0..${res.file.frozenThrough} · ${res.kept} copiados sin cambios · ${ids.length} estaciones con foto`);
}

/** Completo XL: 7 preguntas por día (una por grupo). */
function scheduleCompleto() {
  const dataPath = resolve('public/paine/preguntas.json');
  const outPath = resolve('public/paine/schedule.json');
  const data = readJSON<{ preguntas: Question[] }>(dataPath);
  if (!data) throw new Error(`No existe ${dataPath}. Corre "npm run completo" primero.`);
  const prev = readJSON<ScheduleFile>(outPath);
  const today = Number(arg('today') ?? dayIndex(COMPLETO_EPOCH));
  const res = extendSchedule({ prev, game: 'completo', epoch: COMPLETO_EPOCH, salt: COMPLETO_SALT, today, generate: generateCompletoDay(data.preguntas), generatedOn: santiagoISO() });
  write(outPath, res.file);
  console.log(`completo: ${res.file.days.length} días, congelados 0..${res.file.frozenThrough} · ${res.kept} copiados sin cambios · ${data.preguntas.length} preguntas`);
}

/** Tócate Una: una canción autorizada por día, sin repetir; si se acaban, el día queda vacío. */
function scheduleTocate() {
  const dataPath = resolve('public/tocateuna/canciones.json');
  const outPath = resolve('public/tocateuna/schedule.json');
  const data = readJSON<{ canciones: Cancion[] }>(dataPath);
  if (!data) throw new Error(`No existe ${dataPath}. Corre "npm run tocateuna" primero.`);
  const prev = readJSON<ScheduleFile>(outPath);
  const today = Number(arg('today') ?? dayIndex(TOCATE_EPOCH));
  const res = extendSchedule({ prev, game: 'tocateuna', epoch: TOCATE_EPOCH, salt: TOCATE_SALT, today, generate: generateTocateDay(data.canciones), generatedOn: santiagoISO() });
  write(outPath, res.file);
  const conCancion = res.file.days.filter(Boolean).length;
  console.log(`tocateuna: ${res.file.days.length} días, congelados 0..${res.file.frozenThrough} · ${conCancion} con canción · ${publicadas(data.canciones).length} canciones autorizadas`);
}

const game = arg('game') ?? 'all';
if (game === 'micro' || game === 'all') scheduleMicro();
if (game === 'caro' || game === 'all') scheduleCaro();
if (game === 'cachai' || game === 'all') scheduleCachai();
if (game === 'anden' || game === 'all') scheduleAnden();
if (game === 'completo' || game === 'all') scheduleCompleto();
if (game === 'tocateuna' || game === 'all') scheduleTocate();
