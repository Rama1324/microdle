import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summaryText } from '../src/micro/ui/grid';

test('frase bajo la grilla: explica el intento en palabras', () => {
  const base = { id: '506', correct: false, overlap: 0, distKm: 10.2, arrow: '↖', arrowLabel: 'noroeste', comunasShared: 0, comunas: 'none' as const, sameZona: false };
  assert.equal(summaryText(base), 'El centro de la micro buscada queda 10 km al noroeste del de la 506. Sus recorridos no se tocan y no comparten comunas. Es de otra zona.');
  const s2 = summaryText({ ...base, overlap: 42, comunasShared: 2, comunas: 'some', sameZona: true });
  assert.match(s2, /coinciden en un 42 %/);
  assert.match(s2, /comparten 2 comunas/);
  assert.match(s2, /misma zona/);
  assert.equal(summaryText({ ...base, correct: true }), '');
});
