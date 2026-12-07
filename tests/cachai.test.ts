import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildCachaiShare,
  CACHAI_EPOCH,
  CACHAI_SALT,
  generateCachaiDay,
  isHardDay,
  keyStates,
  maskedExample,
  normalize,
  score,
  validateCatalog,
  wordId,
} from '../src/cachai/game';
import { entryForDay, extendSchedule } from '../src/shared/schedule';

test('normalize: quita tildes y diéresis pero mantiene la ñ', () => {
  assert.equal(normalize('Bacán'), 'bacan');
  assert.equal(normalize('ÑOÑO'), 'ñoño');
  assert.equal(normalize('guagüero'), 'guaguero');
  assert.equal(normalize('cahuín'), 'cahuin');
});

test('score: letras en su lugar, en otro lugar y que no están', () => {
  assert.deepEqual(score('pelar', 'pololo'.slice(0, 5)), ['ok', 'miss', 'ok', 'miss', 'miss']);
  assert.deepEqual(score('cachai', 'cachai'), Array(6).fill('ok'));
});

test('score: letras repetidas no se cuentan de más', () => {
  // respuesta con una sola "o": solo la primera o extra queda amarilla
  assert.deepEqual(score('ooxxx', 'xxoyy'), ['near', 'miss', 'near', 'near', 'miss']);
  // "guagua" tiene dos g y dos a
  // a-g-a-g-a-a contra g-u-a-g-u-a: 3 verdes; quedan g,u,u → solo la g de la posición 2 es amarilla
  assert.deepEqual(score('agagaa', 'guagua'), ['miss', 'near', 'ok', 'ok', 'miss', 'ok']);
  // la verde tiene prioridad sobre la amarilla
  assert.deepEqual(score('lolo', 'polo'), ['miss', 'ok', 'ok', 'ok']);
});

test('keyStates: guarda el mejor estado de cada letra', () => {
  const s = keyStates(['pelar', 'polar'], 'polla');
  assert.equal(s.get('p'), 'ok');
  assert.equal(s.get('o'), 'ok');
  assert.equal(s.get('r'), 'miss');
});

test('maskedExample tapa la palabra sin importar mayúsculas', () => {
  const p = { palabra: 'pucha', categoria: 'x', significado: 'x', ejemplo: 'Pucha, se me olvidó.' };
  assert.equal(maskedExample(p), '▢▢▢▢▢, se me olvidó.');
});

test('el catálogo real es válido (largo, ejemplos, sin repetidas)', () => {
  const { errors, words } = validateCatalog(JSON.parse(readFileSync('data/palabras.json', 'utf8')));
  assert.deepEqual(errors, []);
  assert.ok(words.length >= 200, `el catálogo tiene ${words.length} palabras`);
  for (const w of words) assert.notEqual(maskedExample(w), w.ejemplo, `${w.palabra}: la pista no tapa nada`);
});

test('el validador detecta errores', () => {
  const { errors } = validateCatalog([
    { palabra: 'al tiro', categoria: 'x', significado: 'x', ejemplo: 'al tiro' },
    { palabra: 'fome', categoria: 'x', significado: 'x', ejemplo: 'no aparece' },
    { palabra: 'fome', categoria: 'x', significado: 'x', ejemplo: 'fome' },
    { palabra: 'paraguas', categoria: 'x', significado: 'x', ejemplo: 'paraguas' },
    { palabra: 'achoclonarse', categoria: 'x', significado: 'x', ejemplo: 'achoclonarse' },
  ]);
  assert.ok(errors.some((e) => e.includes('al tiro')));
  assert.ok(errors.some((e) => e.includes('el ejemplo debe contener')));
  assert.ok(errors.some((e) => e.includes('repetida')));
  assert.ok(errors.some((e) => e.includes('achoclonarse')));
  assert.ok(!errors.some((e) => e.includes('paraguas')));
});

const fake = (n: number, dificil: boolean) =>
  Array.from({ length: n }, (_, i) => ({ palabra: `${dificil ? 'dura' : 'facil'}${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${i}`, categoria: '', significado: '', ejemplo: '', dificil }));

test('schedule: domingos difíciles, sin repetir hasta agotar, append-only', () => {
  const words = [...fake(40, false), ...fake(10, true)];
  const a = extendSchedule({ prev: null, game: 'cachai', epoch: CACHAI_EPOCH, salt: CACHAI_SALT, today: 0, horizon: 60, generate: generateCachaiDay(words), generatedOn: 'x' });
  const days = Array.from({ length: 35 }, (_, d) => entryForDay(a.file, d, CACHAI_SALT)![0]);
  days.forEach((id, d) => assert.equal(id.startsWith('dura'), isHardDay(d), `día ${d}: ${id}`));
  assert.equal(new Set(days).size, 35);
  assert.equal(isHardDay(6), true); // 2026-12-13 es domingo
  assert.equal(isHardDay(0), false); // 2026-12-07 es lunes
  // Agregar palabras no cambia los días congelados
  const b = extendSchedule({ prev: a.file, game: 'cachai', epoch: CACHAI_EPOCH, salt: CACHAI_SALT, today: 10, horizon: 60, generate: generateCachaiDay([...words, ...fake(3, false)]), generatedOn: 'y' });
  for (let d = 0; d <= 11; d++) assert.deepEqual(entryForDay(b.file, d, CACHAI_SALT), entryForDay(a.file, d, CACHAI_SALT));
});

test('compartir: sin letras, con la grilla y la pista marcada', () => {
  const text = buildCachaiShare({ number: 3, guesses: ['pelar', 'polla'], answer: 'polla', won: true, hint: true });
  assert.equal(text.split('\n')[0], 'Cachai #3 🇨🇱 2/6 (con pista)');
  assert.ok(!/pelar|polla/i.test(text));
  assert.ok(text.endsWith('laonce.cl/cachai'));
  assert.equal(wordId({ palabra: 'Bacán', categoria: '', significado: '', ejemplo: '' }), 'bacan');
});
