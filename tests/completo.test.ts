import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  BASE_M,
  buildCompletoShare,
  COMPLETO_EPOCH,
  COMPLETO_SALT,
  generateCompletoDay,
  match,
  ROUNDS,
  tierFor,
  totalM,
  type Question,
} from '../src/completo/game';
import { entryForDay, extendSchedule, type ScheduleFile } from '../src/shared/schedule';
import { dayIndex } from '../src/shared/time';

const toy: Question = {
  id: 'volcan',
  grupo: 'naturaleza',
  texto: 'Nombra un volcán de Chile',
  r: [
    { n: 'Volcán Villarrica', t: 0, a: ['villarrica'] },
    { n: 'Volcán Osorno', t: 1, a: ['osorno'] },
    { n: 'Volcán Lonquimay', t: 3, a: ['lonquimay'] },
  ],
};

test('match: sin tildes, sin prefijo, con errores chicos', () => {
  assert.equal(match(toy, 'volcan osorno')?.n, 'Volcán Osorno');
  assert.equal(match(toy, 'Osorno')?.n, 'Volcán Osorno');
  assert.equal(match(toy, '  OSORNO!! ')?.n, 'Volcán Osorno');
  assert.equal(match(toy, 'villarica')?.n, 'Volcán Villarrica'); // falta una r
  assert.equal(match(toy, 'lonquimai')?.n, 'Volcán Lonquimay');
  assert.equal(match(toy, 'Aconcagua'), null);
  assert.equal(match(toy, 'os'), null);
});

test('rareza: el ranking de visitas define el tramo', () => {
  assert.equal(tierFor(0, 100), 0);
  assert.equal(tierFor(15, 100), 1);
  assert.equal(tierFor(45, 100), 2);
  assert.equal(tierFor(98, 100), 3);
  assert.equal(tierFor(99, 100), 4); // la menos vista es única
});

test('metros: lo que suma cada pedido; el tiempo agotado no suma', () => {
  assert.equal(totalM([]), BASE_M);
  assert.equal(totalM([{ q: 'a', ans: 'x', t: 2 }, { q: 'b', timeout: true }, { q: 'c', ans: 'y', t: 4 }]), BASE_M + 50 + 100);
});

test('schedule: 7 preguntas distintas, una por grupo, append-only', () => {
  const qs: Question[] = Array.from({ length: 16 }, (_, i) => ({ id: `q${i}`, grupo: `g${i % 9}`, texto: '', r: [] }));
  const a = extendSchedule({ prev: null, game: 'completo', epoch: COMPLETO_EPOCH, salt: COMPLETO_SALT, today: 0, horizon: 40, generate: generateCompletoDay(qs), generatedOn: 'x' });
  for (let d = 0; d < 40; d++) {
    const ids = entryForDay(a.file, d, COMPLETO_SALT)!;
    assert.equal(ids.length, ROUNDS);
    assert.equal(new Set(ids).size, ROUNDS);
    const groups = ids.map((id) => qs.find((q) => q.id === id)!.grupo);
    assert.equal(new Set(groups).size, ROUNDS, `día ${d}: grupos repetidos`);
  }
  const b = extendSchedule({ prev: a.file, game: 'completo', epoch: COMPLETO_EPOCH, salt: COMPLETO_SALT, today: 5, horizon: 40, generate: generateCompletoDay([...qs, { id: 'nueva', grupo: 'g0', texto: '', r: [] }]), generatedOn: 'y' });
  for (let d = 0; d <= 6; d++) assert.deepEqual(entryForDay(b.file, d, COMPLETO_SALT), entryForDay(a.file, d, COMPLETO_SALT));
});

test('compartir: largo, cuadritos y sin respuestas', () => {
  const text = buildCompletoShare({ number: 1, played: [{ q: 'a', ans: 'Osorno', t: 3 }, { q: 'b', timeout: true }, { q: 'c', ans: 'Maipú', t: 0 }] });
  assert.equal(text, 'Completo XL #1 🌭 90 m\n🟥⬛🟫\nlaonce.cl/completo-xl');
});

test('datos reales: cada pregunta tiene suficientes respuestas y el día de hoy existe', { skip: !existsSync('public/completo-xl/preguntas.json') }, () => {
  const data: { preguntas: Question[] } = JSON.parse(readFileSync('public/completo-xl/preguntas.json', 'utf8'));
  assert.ok(data.preguntas.length >= 14);
  for (const q of data.preguntas) {
    assert.ok(q.r.length >= 10, `${q.id}: solo ${q.r.length} respuestas`);
    assert.ok(q.r.some((r) => r.t >= 3), `${q.id}: sin respuestas raras`);
  }
  const metro = data.preguntas.find((q) => q.id === 'metro-l1')!;
  assert.ok(match(metro, 'Baquedano'), 'Baquedano es de la L1');
  assert.ok(match(metro, 'los heroes'), 'Los Héroes es de la L1');
  assert.equal(match(metro, 'Plaza Egaña'), null, 'Plaza Egaña no es de la L1');
  const s: ScheduleFile = JSON.parse(readFileSync('public/completo-xl/schedule.json', 'utf8'));
  assert.equal(entryForDay(s, dayIndex(COMPLETO_EPOCH), COMPLETO_SALT)?.length, ROUNDS);
});
