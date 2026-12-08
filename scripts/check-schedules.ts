/**
 * Corre antes de cada build (prebuild). Falla si:
 *  - falta el schedule de un juego o no cubre al menos MIN_DAYS días desde hoy,
 *  - un día congelado apunta a un ítem que ya no está en los datos publicados.
 * Avisa (sin fallar) si quedan menos de WARN_DAYS días cubiertos.
 *
 * NO regenera nada: el schedule se genera con `npm run schedule` y se commitea.
 */
import { existsSync, readFileSync } from 'node:fs';
import { entryForDay, type ScheduleFile } from '../src/shared/schedule';
import { MICRO_SALT, microDayIndex } from '../src/micro/game/daily';
import type { RoutesFile } from '../src/micro/types';
import { CARO_EPOCH, CARO_SALT, decodeRef } from '../src/caro/game';
import type { CaroItemsFile } from '../src/caro/types';
import { dayIndex } from '../src/shared/time';
import { COMPLETO_EPOCH, COMPLETO_SALT, ROUNDS, type Question } from '../src/completo/game';
import { ANDEN_EPOCH, ANDEN_SALT, type Station } from '../src/anden/game';
import { CACHAI_EPOCH, CACHAI_SALT, wordId, type Palabra } from '../src/cachai/game';

const MIN_DAYS = 14;
const WARN_DAYS = 60;
let failed = false;

const fail = (msg: string) => {
  console.error(`✖ ${msg}`);
  failed = true;
};

function checkMicro() {
  const sPath = 'public/micro/schedule.json';
  const rPath = 'public/micro/routes.json';
  if (!existsSync(sPath)) return fail(`Falta ${sPath}. Corre "npm run schedule".`);
  const s: ScheduleFile = JSON.parse(readFileSync(sPath, 'utf8'));
  const routes: RoutesFile = JSON.parse(readFileSync(rPath, 'utf8'));
  const ids = new Set(routes.routes.map((r) => r.id));
  const today = microDayIndex();
  const left = s.days.length - 1 - today;
  if (left < MIN_DAYS) fail(`micro: el schedule solo cubre ${left} días desde hoy (mínimo ${MIN_DAYS}). Corre "npm run schedule".`);
  else if (left < WARN_DAYS) console.warn(`⚠ micro: quedan ${left} días de schedule. Corre "npm run schedule" pronto.`);
  // Todo día congelado debe poder jugarse con los datos publicados
  for (let d = 0; d <= Math.min(s.frozenThrough, s.days.length - 1); d++) {
    for (const id of entryForDay(s, d, MICRO_SALT) ?? []) {
      if (!ids.has(id)) fail(`micro: el día ${d} usa "${id}", que no está en routes.json (¿se perdió un histórico?)`);
    }
  }
  if (!failed) console.log(`✓ micro: schedule OK (${left} días por delante, congelado hasta el día ${s.frozenThrough})`);
}

function checkCaro() {
  const sPath = 'public/caro/schedule.json';
  const iPath = 'public/caro/items.json';
  if (!existsSync(sPath)) return fail(`Falta ${sPath}. Corre "npm run caro".`);
  const s: ScheduleFile = JSON.parse(readFileSync(sPath, 'utf8'));
  const items: CaroItemsFile = JSON.parse(readFileSync(iPath, 'utf8'));
  const ids = new Set(items.items.map((i) => i.id));
  const today = dayIndex(CARO_EPOCH);
  const left = s.days.length - 1 - today;
  if (left < MIN_DAYS) fail(`caro: el schedule solo cubre ${left} días desde hoy (mínimo ${MIN_DAYS}). Corre "npm run caro".`);
  else if (left < WARN_DAYS) console.warn(`⚠ caro: quedan ${left} días de schedule. Corre "npm run caro" pronto.`);
  for (let d = 0; d <= Math.min(s.frozenThrough, s.days.length - 1); d++) {
    for (const ref of entryForDay(s, d, CARO_SALT) ?? []) {
      const { id } = decodeRef(ref);
      if (!ids.has(id)) fail(`caro: el día ${d} usa "${id}", que ya no está publicado (no lo des de baja mientras esté en un día congelado)`);
    }
  }
  if (!failed) console.log(`✓ caro: schedule OK (${left} días por delante, congelado hasta el día ${s.frozenThrough})`);
}

function checkCachai() {
  const sPath = 'public/cachai/schedule.json';
  const dPath = 'public/cachai/palabras.json';
  if (!existsSync(sPath)) return fail(`Falta ${sPath}. Corre "npm run cachai".`);
  const s: ScheduleFile = JSON.parse(readFileSync(sPath, 'utf8'));
  const data: { palabras: Palabra[] } = JSON.parse(readFileSync(dPath, 'utf8'));
  const ids = new Set(data.palabras.map(wordId));
  const today = dayIndex(CACHAI_EPOCH);
  const left = s.days.length - 1 - today;
  if (left < MIN_DAYS) fail(`cachai: el schedule solo cubre ${left} días desde hoy (mínimo ${MIN_DAYS}). Corre "npm run cachai".`);
  else if (left < WARN_DAYS) console.warn(`⚠ cachai: quedan ${left} días de schedule. Corre "npm run cachai" pronto.`);
  for (let d = 0; d <= Math.min(s.frozenThrough, s.days.length - 1); d++) {
    for (const id of entryForDay(s, d, CACHAI_SALT) ?? []) {
      if (!ids.has(id)) fail(`cachai: el día ${d} usa "${id}", que ya no está en data/palabras.json (no la borres mientras esté en un día congelado)`);
    }
  }
  if (!failed) console.log(`✓ cachai: schedule OK (${left} días por delante, congelado hasta el día ${s.frozenThrough})`);
}

function checkAnden() {
  const sPath = 'public/anden/schedule.json';
  const dPath = 'public/anden/estaciones.json';
  if (!existsSync(sPath)) return fail(`Falta ${sPath}. Corre "npm run anden".`);
  const s: ScheduleFile = JSON.parse(readFileSync(sPath, 'utf8'));
  const data: { estaciones: Station[] } = JSON.parse(readFileSync(dPath, 'utf8'));
  const ok = new Set(data.estaciones.filter((e) => e.foto && existsSync(`public/anden/img/${e.id}.webp`)).map((e) => e.id));
  const today = dayIndex(ANDEN_EPOCH);
  const left = s.days.length - 1 - today;
  if (left < MIN_DAYS) fail(`anden: el schedule solo cubre ${left} días desde hoy (mínimo ${MIN_DAYS}). Corre "npm run anden".`);
  else if (left < WARN_DAYS) console.warn(`⚠ anden: quedan ${left} días de schedule. Corre "npm run anden" pronto.`);
  for (let d = 0; d <= Math.min(s.frozenThrough, s.days.length - 1); d++) {
    for (const id of entryForDay(s, d, ANDEN_SALT) ?? []) {
      if (!ok.has(id)) fail(`anden: el día ${d} usa "${id}", que ya no tiene foto o no existe`);
    }
  }
  if (!failed) console.log(`✓ anden: schedule OK (${left} días por delante, congelado hasta el día ${s.frozenThrough})`);
}

checkMicro();
checkCaro();
checkCachai();
checkAnden();
checkCompleto();

function checkCompleto() {
  const sPath = 'public/completo-xl/schedule.json';
  const dPath = 'public/completo-xl/preguntas.json';
  if (!existsSync(sPath)) return fail(`Falta ${sPath}. Corre "npm run completo".`);
  const s: ScheduleFile = JSON.parse(readFileSync(sPath, 'utf8'));
  const data: { preguntas: Question[] } = JSON.parse(readFileSync(dPath, 'utf8'));
  const ids = new Set(data.preguntas.map((q) => q.id));
  const today = dayIndex(COMPLETO_EPOCH);
  const left = s.days.length - 1 - today;
  if (left < MIN_DAYS) fail(`completo: el schedule solo cubre ${left} días desde hoy (mínimo ${MIN_DAYS}). Corre "npm run completo".`);
  else if (left < WARN_DAYS) console.warn(`⚠ completo: quedan ${left} días de schedule. Corre "npm run completo" pronto.`);
  for (let d = 0; d <= Math.min(s.frozenThrough, s.days.length - 1); d++) {
    const e = entryForDay(s, d, COMPLETO_SALT) ?? [];
    if (e.length !== ROUNDS) fail(`completo: el día ${d} no tiene ${ROUNDS} preguntas`);
    for (const id of e) if (!ids.has(id)) fail(`completo: el día ${d} usa la pregunta "${id}", que ya no existe`);
  }
  if (!failed) console.log(`✓ completo: schedule OK (${left} días por delante, congelado hasta el día ${s.frozenThrough})`);
}

if (failed) process.exit(1);
