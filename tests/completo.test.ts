import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  BASE_KM,
  GOAL_KM,
  lastStop,
  buildCompletoShare,
  COMPLETO_EPOCH,
  COMPLETO_SALT,
  generateCompletoDay,
  match,
  ROUNDS,
  tierFor,
  totalKm,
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

test('km: lo que avanza cada pedido; el tiempo agotado no suma; nunca pasa de Torres del Paine', () => {
  assert.equal(totalKm([]), BASE_KM);
  assert.equal(totalKm([{ q: 'a', ans: 'x', t: 2 }, { q: 'b', timeout: true }, { q: 'c', ans: 'y', t: 4 }]), BASE_KM + 260 + 420);
  assert.equal(totalKm(Array.from({ length: 7 }, (_, i) => ({ q: `q${i}`, ans: 'x', t: 4 as const }))), GOAL_KM);
});

test('paradas reales: van hacia el sur y la última es Torres del Paine', () => {
  const { paradas } = JSON.parse(readFileSync('public/paine/paradas.json', 'utf8'));
  for (let i = 1; i < paradas.length; i++) assert.ok(paradas[i].km > paradas[i - 1].km, paradas[i].nombre);
  assert.equal(paradas[0].nombre, 'Santiago');
  assert.equal(paradas.at(-1).nombre, 'Torres del Paine');
  assert.equal(paradas.at(-1).km, GOAL_KM);
  assert.equal(lastStop(paradas, 900).nombre, 'Puerto Montt');
  assert.equal(lastStop(paradas, 50).nombre, 'Santiago');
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
  const text = buildCompletoShare({ number: 1, played: [{ q: 'a', ans: 'Osorno', t: 3 }, { q: 'b', timeout: true }, { q: 'c', ans: 'Maipú', t: 0 }], parada: 'Talca' });
  assert.equal(text, 'Rumbo al Paine #1 🚌 440 km · llegué a Talca\n🟥⬛🟫\nlaonce.cl/paine');
});

test('datos reales: cada pregunta tiene suficientes respuestas y el día de hoy existe', { skip: !existsSync('public/paine/preguntas.json') }, () => {
  const data: { preguntas: Question[] } = JSON.parse(readFileSync('public/paine/preguntas.json', 'utf8'));
  assert.ok(data.preguntas.length >= 14);
  for (const q of data.preguntas) {
    assert.ok(q.r.length >= 10, `${q.id}: solo ${q.r.length} respuestas`);
    assert.ok(q.r.some((r) => r.t >= 3), `${q.id}: sin respuestas raras`);
  }
  const metro = data.preguntas.find((q) => q.id === 'metro-l1')!;
  assert.ok(match(metro, 'Baquedano'), 'Baquedano es de la L1');
  assert.ok(match(metro, 'los heroes'), 'Los Héroes es de la L1');
  assert.equal(match(metro, 'Plaza Egaña'), null, 'Plaza Egaña no es de la L1');
  const s: ScheduleFile = JSON.parse(readFileSync('public/paine/schedule.json', 'utf8'));
  assert.equal(entryForDay(s, dayIndex(COMPLETO_EPOCH), COMPLETO_SALT)?.length, ROUNDS);
});

test('suggest: corrige errores de tipeo grandes y no inventa con basura', async () => {
  const { suggest } = await import('../src/completo/game');
  const q = {
    id: 'x',
    grupo: 'g',
    texto: '',
    r: [
      { n: 'Plaza de Armas', t: 0 as const, a: [] },
      { n: 'Plaza de Maipú', t: 1 as const, a: [] },
      { n: 'Baquedano', t: 0 as const, a: [] },
    ],
  };
  assert.equal(suggest(q, 'plaza de aramdawd')[0]?.n, 'Plaza de Armas');
  assert.equal(suggest(q, 'armas')[0]?.n, 'Plaza de Armas');
  assert.equal(suggest(q, 'baquedanno')[0]?.n, 'Baquedano');
  assert.deepEqual(suggest(q, 'xyzzy qwerty'), []);
  assert.deepEqual(suggest(q, 'pla'), []);
  assert.equal(suggest(q, 'plaz').length, 2);
});

test('autocorrect: solo con el nombre completo, no con un comienzo', async () => {
  const { autocorrect } = await import('../src/completo/game');
  const q = {
    id: 'x',
    grupo: 'g',
    texto: '',
    r: [
      { n: 'Plaza de Armas', t: 0 as const, a: [] },
      { n: 'Plaza de Maipú', t: 1 as const, a: [] },
      { n: 'Baquedano', t: 0 as const, a: [] },
    ],
  };
  assert.equal(autocorrect(q, 'plaza de aramdawd')?.n, 'Plaza de Armas');
  assert.equal(autocorrect(q, 'plaza de armaz')?.n, 'Plaza de Armas');
  assert.equal(autocorrect(q, 'plaza d'), null);
  assert.equal(autocorrect(q, 'plaza de'), null);
  assert.equal(autocorrect(q, 'baquedanno')?.n, 'Baquedano');
  assert.equal(autocorrect(q, 'xyzzy qwerty'), null);
});

test('complete: Enter completa lo escrito a medias, sin adivinar si hay dos posibles', async () => {
  const { complete } = await import('../src/completo/game');
  const q = {
    id: 'x',
    grupo: 'g',
    texto: '',
    r: [
      { n: 'Plaza de Armas', t: 0 as const, a: [] },
      { n: 'Plaza de Maipú', t: 1 as const, a: [] },
      { n: 'Baquedano', t: 0 as const, a: [] },
    ],
  };
  const n = (x: ReturnType<typeof complete>) => (x && x !== 'varias' ? x.n : x);
  assert.equal(n(complete(q, 'plaza de arm')), 'Plaza de Armas');
  assert.equal(n(complete(q, 'Plaza de Ma')), 'Plaza de Maipú');
  assert.equal(n(complete(q, 'baqued')), 'Baquedano');
  assert.equal(n(complete(q, 'plaza de')), 'varias');
  assert.equal(n(complete(q, 'plaz')), 'varias');
  assert.equal(n(complete(q, 'a')), null);
  assert.equal(n(complete(q, 'pla')), null);
  assert.equal(n(complete(q, 'xyzzy')), null);
});
