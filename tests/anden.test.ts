import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  ANDEN_EPOCH,
  ANDEN_SALT,
  answerPool,
  buildAndenShare,
  feedback,
  focusFor,
  fold,
  search,
  slugStation,
  ZOOMS,
  type Station,
} from '../src/anden/game';
import { entryForDay, type ScheduleFile } from '../src/shared/schedule';
import { dayIndex } from '../src/shared/time';

const data: { estaciones: Station[] } = JSON.parse(readFileSync('public/anden/estaciones.json', 'utf8'));
const st = (nombre: string) => data.estaciones.find((s) => s.nombre === nombre)!;

test('datos: estaciones dentro de Santiago, con línea y foto existente', () => {
  assert.ok(data.estaciones.length >= 120, `hay ${data.estaciones.length} estaciones`);
  const ids = new Set<string>();
  for (const s of data.estaciones) {
    assert.ok(!ids.has(s.id), `id repetido ${s.id}`);
    ids.add(s.id);
    assert.ok(s.lat > -33.75 && s.lat < -33.3 && s.lng > -70.85 && s.lng < -70.45, `${s.nombre} fuera de Santiago`);
    assert.ok(s.lineas.length >= 1, `${s.nombre} sin línea`);
    if (s.foto) {
      assert.ok(existsSync(`public/anden/img/${s.id}.webp`), `${s.nombre}: falta la foto`);
      assert.ok(s.foto.autor && s.foto.licencia && s.foto.url.startsWith('https://'), `${s.nombre}: crédito incompleto`);
    }
  }
});

test('combinaciones conocidas tienen varias líneas', () => {
  assert.deepEqual(st('Baquedano').lineas, ['1', '5']);
  assert.deepEqual(st('Los Héroes').lineas, ['1', '2']);
  assert.ok(st('Tobalaba').lineas.includes('4'));
});

test('feedback: acierto, distancia, dirección y líneas compartidas', () => {
  const ok = feedback(st('Baquedano'), st('Baquedano'));
  assert.equal(ok.correct, true);
  assert.equal(ok.km, 0);
  const f = feedback(st('Los Héroes'), st('Baquedano'));
  assert.equal(f.correct, false);
  assert.ok(f.km > 1.5 && f.km < 4, `Los Héroes → Baquedano: ${f.km} km`);
  assert.equal(f.arrow, '→'); // Baquedano queda al este de Los Héroes
  assert.deepEqual(f.shared, ['1']);
});

test('búsqueda sin tildes y por palabra', () => {
  assert.equal(search(data.estaciones, 'nunoa')[0].nombre, 'Ñuñoa');
  assert.equal(search(data.estaciones, 'heroes')[0].nombre, 'Los Héroes');
  assert.ok(search(data.estaciones, 'parque').length >= 3);
  assert.equal(fold('Ñuble'), 'nuble');
  assert.equal(slugStation("Parque O'Higgins"), 'parque-o-higgins');
});

test('zoom: empieza muy de cerca y se va alejando', () => {
  for (let i = 1; i < ZOOMS.length; i++) assert.ok(ZOOMS[i] < ZOOMS[i - 1]);
  assert.ok(ZOOMS[0] >= 5);
});

test('punto de zoom: determinístico, lejos del borde', () => {
  for (let d = 0; d < 200; d++) {
    const a = focusFor(d, 'baquedano');
    assert.deepEqual(a, focusFor(d, 'baquedano'));
    for (const v of [a.x, a.y]) assert.ok(v >= 15 && v <= 85, `día ${d}: ${v}%`);
  }
});

test('schedule: hoy existe, solo estaciones con foto, sin repetir en el primer ciclo', () => {
  const s: ScheduleFile = JSON.parse(readFileSync('public/anden/schedule.json', 'utf8'));
  const pool = new Set(answerPool(data.estaciones));
  const today = dayIndex(ANDEN_EPOCH);
  assert.ok(entryForDay(s, today, ANDEN_SALT));
  const first = Array.from({ length: pool.size }, (_, d) => entryForDay(s, d, ANDEN_SALT)![0]);
  for (const id of first) assert.ok(pool.has(id), id);
  assert.equal(new Set(first).size, pool.size);
});

test('compartir: cuadritos por cercanía y sin nombres', () => {
  const fbs = [feedback(st('Pudahuel'), st('Baquedano')), feedback(st('Universidad de Chile'), st('Baquedano')), feedback(st('Baquedano'), st('Baquedano'))];
  const text = buildAndenShare({ number: 2, feedbacks: fbs, won: true });
  assert.equal(text, 'Andén #2 🚇 3/6\n🟥🟨🟩\nlaonce.cl/anden');
});

test('cada foto tiene un foco elegido para el primer zoom', () => {
  const d = JSON.parse(readFileSync('public/anden/estaciones.json', 'utf8')) as { estaciones: Station[] };
  const conFoto = d.estaciones.filter((s) => s.foto);
  assert.ok(conFoto.length > 100);
  for (const s of conFoto) {
    assert.ok(s.foco, `${s.id} sin foco`);
    assert.ok(s.foco.x >= 0 && s.foco.x <= 100 && s.foco.y >= 0 && s.foco.y <= 100, `${s.id} foco fuera de la foto`);
  }
});
