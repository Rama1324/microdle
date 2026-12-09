import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildCaroShare,
  buildChain,
  CARO_EPOCH,
  CARO_SALT,
  chileanDuels,
  decodeRef,
  dificultad,
  duelosFrom,
  farEnough,
  formatCLP,
  generateCaroDay,
  isCorrect,
  MIN_CHILENOS,
  nextInfinite,
  parKey,
  pctMore,
  pricedPool,
  resolveDaily,
  revealPhrase,
} from '../src/caro/game';
import { validateCaro } from '../src/caro/validate';
import { entryForDay, extendSchedule, type ScheduleFile } from '../src/shared/schedule';
import { mulberry32 } from '../src/shared/rng';
import { dayIndex } from '../src/shared/time';
import type { CaroItemsFile, PricedRef } from '../src/caro/types';

const items: CaroItemsFile = JSON.parse(readFileSync('public/caro/items.json', 'utf8'));
const schedule: ScheduleFile = JSON.parse(readFileSync('public/caro/schedule.json', 'utf8'));
const pool = pricedPool(items.items);
const duelos = duelosFrom({ duelos: items.duelos ?? [], vetados: items.vetados });
const byId = new Map(items.items.map((i) => [i.id, i]));
const GLOBALES = new Set(['Tecnología', 'Suscripciones']);

// ---------- reglas ----------
test('comparación: más caro / más barato y empates', () => {
  assert.equal(isCorrect(1000, 2000, 'higher'), true);
  assert.equal(isCorrect(1000, 2000, 'lower'), false);
  assert.equal(isCorrect(2000, 1000, 'lower'), true);
  assert.equal(isCorrect(1500, 1500, 'higher'), true, 'empate: cualquier respuesta vale');
  assert.equal(isCorrect(1500, 1500, 'lower'), true, 'empate: cualquier respuesta vale');
});

test('diferencia mínima de 10%', () => {
  assert.equal(farEnough(1000, 1100), true);
  assert.equal(farEnough(1000, 1099), false);
  assert.equal(farEnough(2090, 2190), false, 'marraqueta Jumbo vs Santa Isabel: muy parejos');
  assert.equal(farEnough(1500, 1500), false);
});

test('formato chileno de precios', () => {
  assert.equal(formatCLP(1299990), '$1.299.990');
  assert.equal(formatCLP(895), '$895');
  assert.equal(formatCLP(9468300), '$9.468.300');
});

test('frase del resultado: la diferencia en pesos, con artículo', () => {
  const completo = { item: 'Completo italiano en Dominó', frase: 'el completo italiano', precio: 4950 };
  const mote = { item: 'Mote', frase: 'el mote con huesillo envasado', precio: 2690 };
  assert.equal(revealPhrase(mote, completo), 'El completo italiano cuesta $2.260 más que el mote con huesillo envasado.');
  assert.equal(revealPhrase(completo, mote), 'El completo italiano cuesta $2.260 más que el mote con huesillo envasado.');
  assert.match(revealPhrase(completo, { ...mote, precio: 4950 }), /exactamente lo mismo/);
  // Sin frase, usa el nombre
  assert.equal(revealPhrase({ item: 'A', precio: 1000 }, { item: 'B', precio: 1300 }), 'B cuesta $300 más que A.');
  assert.equal(pctMore(1000, 1300), '30% más');
  assert.equal(pctMore(1000, 12500), '12 veces más');
  assert.equal(pctMore(1000, 1000), '');
});

test('texto para compartir sin spoilers', () => {
  const t = buildCaroShare({ number: 15, results: [true, true, true, false, true, true, true, true, false, true] });
  assert.equal(t, '¿Qué sale más caro? #15 💸 8/10\n🟩🟩🟩🟥🟩🟩🟩🟩🟥🟩\nlaonce.cl/caro');
  for (const it of items.items) assert.ok(!t.includes(it.item), 'no incluye nombres de ítems');
});

// ---------- secuencias ----------
test('cadena diaria: 11 ítems distintos y cada par difiere ≥10%', () => {
  for (let seed = 0; seed < 200; seed++) {
    const c = buildChain(pool, 11, mulberry32(seed))!;
    assert.ok(c, `semilla ${seed}`);
    assert.equal(new Set(c.map((r) => r.id)).size, 11, 'sin repetidos');
    for (let i = 1; i < c.length; i++) assert.ok(farEnough(c[i - 1].precio, c[i].precio), `par ${i} con semilla ${seed}`);
  }
});

test('la dirección no es predecible: alternar ↑/↓ no es una estrategia ganadora', () => {
  let changes = 0;
  let pairs = 0;
  let up = 0;
  let steps = 0;
  for (let seed = 0; seed < 500; seed++) {
    const c = buildChain(pool, 11, mulberry32(seed))!;
    const dirs = c.slice(1).map((r, i) => r.precio > c[i].precio);
    dirs.forEach((d, i) => {
      steps++;
      if (d) up++;
      if (i > 0) {
        pairs++;
        if (d !== dirs[i - 1]) changes++;
      }
    });
  }
  const alterna = changes / pairs;
  const sube = up / steps;
  console.log(`  cambios de dirección: ${(alterna * 100).toFixed(1)}% · subidas: ${(sube * 100).toFixed(1)}%`);
  assert.ok(alterna < 0.62, `alternar acertaría ${(alterna * 100).toFixed(1)}% de las veces`);
  assert.ok(sube > 0.38 && sube < 0.62, `"siempre más caro" acertaría ${(sube * 100).toFixed(1)}%`);
});

test('diario: al menos 8 de 10 duelos chilenos, dificultad alternada y variedad', () => {
  const niveles = { facil: 0, media: 0, ajustada: 0 };
  let tresIguales = 0;
  let curados = 0;
  for (let seed = 0; seed < 120; seed++) {
    const c = buildChain(pool, 11, mulberry32(seed), new Set(), duelos)!;
    assert.ok(chileanDuels(c) >= MIN_CHILENOS, `semilla ${seed}: ${chileanDuels(c)} duelos chilenos`);
    assert.ok(c.filter((r) => GLOBALES.has(r.cat ?? '')).length <= 2, `semilla ${seed}: más de 2 cosas globales`);
    for (let i = 2; i < c.length; i++) {
      assert.ok(!(c[i].cat === c[i - 1].cat && c[i].cat === c[i - 2].cat), `semilla ${seed}: 3 seguidos de ${c[i].cat}`);
    }
    const lv = c.slice(1).map((r, i) => dificultad(c[i].precio, r.precio));
    lv.forEach((l) => niveles[l]++);
    for (let i = 2; i < lv.length; i++) if (lv[i] === lv[i - 1] && lv[i] === lv[i - 2]) tresIguales++;
    for (let i = 1; i < c.length; i++) {
      assert.ok(!duelos.vetados.has(parKey(c[i - 1].id, c[i].id)), `semilla ${seed}: armó el par vetado de la portada`);
      if (duelos.pares.get(c[i - 1].id)?.has(c[i].id)) curados++;
    }
  }
  console.log(`  niveles: ${JSON.stringify(niveles)} · rachas de 3 iguales: ${tresIguales} · duelos curados: ${curados} en 120 días`);
  for (const n of Object.values(niveles)) assert.ok(n > 120 * 10 * 0.15, 'los tres niveles aparecen seguido');
  assert.ok(tresIguales < 120, 'casi nunca tres duelos seguidos del mismo nivel');
  assert.ok(curados >= 120, 'en promedio al menos un duelo curado por día');
});

test('partida empezada: conserva sus ítems aunque cambie o se achique el catálogo', () => {
  const refs = entryForDay(schedule, dayIndex(CARO_EPOCH), CARO_SALT)!.map(decodeRef);
  const first = resolveDaily(undefined, refs, byId)!;
  assert.equal(first.length, 11);
  // El catálogo se actualiza: un precio cambia y otro ítem desaparece
  const changed = new Map(byId);
  changed.set(refs[0].id, { ...byId.get(refs[0].id)!, precio: byId.get(refs[0].id)!.precio * 2, item: 'Otro nombre' });
  changed.delete(refs[1].id);
  assert.equal(resolveDaily(undefined, refs, changed), null, 'sin la partida guardada, faltaría un ítem');
  assert.deepEqual(resolveDaily(first, refs, changed), first, 'con la partida guardada, todo sigue igual');
});

test('cadena imposible → null (no inventa)', () => {
  const tiny: PricedRef[] = [
    { id: 'a', precio: 1000 },
    { id: 'b', precio: 1010 },
    { id: 'c', precio: 1020 },
  ];
  assert.equal(buildChain(tiny, 3, mulberry32(1)), null);
});

test('infinito: el siguiente siempre difiere ≥10% y no repite mientras haya opciones', () => {
  const rng = mulberry32(7);
  let cur = pool[0];
  const used = new Set([cur.id]);
  let chilenos = 0;
  for (let i = 0; i < 25; i++) {
    const n = nextInfinite(pool, cur, used, rng, i, duelos)!;
    if (n.cl && cur.cl) chilenos++;
    assert.ok(farEnough(cur.precio, n.precio));
    assert.ok(!used.has(n.id) || used.size >= pool.length - 5);
    used.add(n.id);
    cur = n;
  }
  assert.ok(chilenos >= 15, `infinito: ${chilenos} de 25 duelos chilenos`);
});

// ---------- schedule (datos reales) ----------
test('schedule de Caro: hoy existe y todos los días cumplen las reglas', () => {
  const today = dayIndex(CARO_EPOCH);
  const ids = new Set(items.items.map((i) => i.id));
  for (let d = 0; d <= today + 30; d++) {
    const refs = entryForDay(schedule, d, CARO_SALT)!.map(decodeRef);
    assert.equal(refs.length, 11, `día ${d}`);
    assert.equal(new Set(refs.map((r) => r.id)).size, 11, `día ${d} sin repetidos`);
    for (const r of refs) assert.ok(ids.has(r.id), `día ${d}: ${r.id} publicado`);
    for (let i = 1; i < refs.length; i++) assert.ok(farEnough(refs[i - 1].precio, refs[i].precio), `día ${d} par ${i}`);
  }
});

test('schedule de Caro: los días nuevos (desde pasado mañana) cumplen los 8 duelos chilenos', () => {
  const today = dayIndex(CARO_EPOCH);
  const cl = new Map(pool.map((p) => [p.id, p]));
  for (let d = today + 2; d <= today + 30; d++) {
    const refs = entryForDay(schedule, d, CARO_SALT)!.map((s) => cl.get(decodeRef(s).id) ?? decodeRef(s));
    assert.ok(chileanDuels(refs) >= MIN_CHILENOS, `día ${d}: ${chileanDuels(refs)} duelos chilenos`);
  }
});

test('schedule de Caro: agregar 10 ítems o cambiar un precio no altera días congelados', () => {
  const today = dayIndex(CARO_EPOCH);
  const extra: PricedRef[] = Array.from({ length: 10 }, (_, i) => ({ id: `nuevo-${i}`, precio: 5000 * (i + 1) }));
  // además, un ítem cambia de precio
  const changed = pool.map((p, i) => (i === 0 ? { ...p, precio: p.precio * 3 } : p));
  const next = extendSchedule({
    prev: schedule,
    game: 'caro',
    epoch: CARO_EPOCH,
    salt: CARO_SALT,
    today,
    generate: generateCaroDay([...changed, ...extra].sort((a, b) => (a.id < b.id ? -1 : 1))),
    generatedOn: 'test',
  }).file;
  for (let d = 0; d <= schedule.frozenThrough; d++) {
    assert.equal(next.days[d], schedule.days[d], `día ${d} intacto (con su precio congelado)`);
  }
});

test('el precio de cada día queda congelado en el schedule', () => {
  const refs = entryForDay(schedule, 0, CARO_SALT)!.map(decodeRef);
  for (const r of refs) assert.ok(Number.isInteger(r.precio) && r.precio > 0);
});

// ---------- validador ----------
const base = {
  id: 'x',
  item: 'Algo',
  precio: 1000,
  unidad: 'CLP',
  categoria: 'Supermercado',
  fuente: 'Tienda',
  fuenteUrl: 'https://ejemplo.cl/x',
  fechaPrecio: '2026-11-01',
  imagen: '',
  verificado: true,
  corto: 'Algo',
  frase: 'el algo',
  lugar: 'Santiago',
  detalle: '1 unidad',
  chile: true,
};

test('validador: lo publicado necesita nombre corto, lugar, detalle y si es chileno', () => {
  for (const campo of ['corto', 'frase', 'lugar', 'detalle', 'chile']) {
    const { [campo as 'corto']: _quitado, ...sin } = base;
    assert.equal(validateCaro([sin], '2026-11-11').errors.length, 1, campo);
  }
});

test('validador: una cuota debe ser el total dividido', () => {
  const cuota = { total: 37000, entre: 14, concepto: 'arriendo de 1 hora de futbolito' };
  assert.deepEqual(validateCaro([{ ...base, precio: 2643, cuota }], '2026-11-11').errors, []);
  assert.equal(validateCaro([{ ...base, precio: 2600, cuota }], '2026-11-11').errors.length, 1);
  assert.equal(validateCaro([{ ...base, precio: 2643, cuota: { ...cuota, entre: 1 } }], '2026-11-11').errors.length, 1);
});

test('validador: un ítem verificado sin precio, fuente, url o fecha hace fallar', () => {
  for (const [campo, valor] of [
    ['precio', null],
    ['precio', 0],
    ['precio', 12.5],
    ['fuente', ''],
    ['fuenteUrl', 'no-es-url'],
    ['fechaPrecio', ''],
    ['fechaPrecio', '2026-02-30'],
  ] as const) {
    const r = validateCaro([{ ...base, [campo]: valor }], '2026-11-11');
    assert.equal(r.errors.length, 1, `${campo}=${valor}`);
    assert.equal(r.published.length, 0);
  }
});

test('validador: los no verificados se excluyen sin error', () => {
  const r = validateCaro([{ ...base, verificado: false, precio: null, fuente: '' }, { ...base, id: 'y' }], '2026-11-11');
  assert.deepEqual(r.errors, []);
  assert.equal(r.excluded, 1);
  assert.deepEqual(
    r.published.map((p) => p.id),
    ['y'],
  );
});

test('validador: avisa (sin fallar) si el precio tiene más de 12 meses', () => {
  const r = validateCaro([{ ...base, fechaPrecio: '2025-10-01' }], '2026-11-11');
  assert.equal(r.errors.length, 0);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.published.length, 1);
});

test('validador: fecha futura e ids duplicados son error', () => {
  assert.equal(validateCaro([{ ...base, fechaPrecio: '2027-01-01' }], '2026-11-11').errors.length, 1);
  assert.equal(validateCaro([base, { ...base }], '2026-11-11').errors.length, 1);
});

test('validador: data/caro.json real pasa y publica exactamente items.json', () => {
  const src = JSON.parse(readFileSync('data/caro.json', 'utf8'));
  const r = validateCaro(src, items.generado);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.published, items.items);
});

test('caro: lo retirado no entra en partidas nuevas y el historial se publica', async () => {
  const { pricedPool } = await import('../src/caro/game');
  const { validateCaro } = await import('../src/caro/validate');
  const base = { unidad: 'CLP', categoria: 'X', fuente: 'Tienda', fuenteUrl: 'https://ejemplo.cl/p', fechaPrecio: '2026-12-01', imagen: '', verificado: true, corto: 'A', frase: 'la A', lugar: 'Chile', detalle: '1', chile: true };
  const { errors, published } = validateCaro(
    [
      { ...base, id: 'a', item: 'A', precio: 100, historial: [{ precio: 90, fecha: '2026-11-01', fuente: 'Tienda', fuenteUrl: 'https://ejemplo.cl/s' }] },
      { ...base, id: 'b', item: 'B', precio: 200, retirado: true },
    ],
    '2026-12-09',
  );
  assert.deepEqual(errors, []);
  assert.equal(published.find((x) => x.id === 'a')?.historial?.[0].precio, 90);
  assert.deepEqual(pricedPool(published).map((r) => r.id), ['a']);
});
