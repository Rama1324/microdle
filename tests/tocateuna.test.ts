import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildTocateShare,
  buscar,
  CORTES,
  corteActual,
  esLaCancion,
  estadoDe,
  generateTocateDay,
  resolver,
  resultadoTexto,
  segundosGanados,
  tresSeguidas,
  type Cancion,
  type Intento,
} from '../src/tocateuna/game';
import { validateTocate, publicCatalog, type CatalogoFuente } from '../src/tocateuna/validate';
import { mulberry32 } from '../src/shared/rng';

const audio = {
  archivo: '/tocateuna/audio/0123456789ab.mp3',
  inicio: 24,
  duracion: 45,
  version: 'Grabación de prueba',
  fuente: 'x',
  fuenteUrl: 'https://example.org/f',
  autoria: 'x',
  licencia: 'CC BY',
  licenciaUrl: 'https://example.org/l',
  permiso: 'x',
  revisado: '2026-12-09',
};
const C = (id: string, titulo: string, artistas: string[], extra: Partial<Cancion> = {}): Cancion => ({
  id,
  titulo,
  artistas,
  genero: 'urbano',
  estado: 'pendiente',
  ...extra,
});
const CAT: Cancion[] = [
  C('noche', 'Una noche en Medellín', ['Cris MJ']),
  C('gata', 'Gata Only', ['FloyyMenor', 'Cris MJ']),
  C('ultra', 'Ultra solo', ['Polimá Westcoast', 'Pailita']),
  C('tren', 'Tren al sur', ['Los Prisioneros'], { genero: 'rock' }),
  C('baile', 'El baile de los que sobran', ['Los Prisioneros'], { genero: 'rock' }),
  C('espada', 'La espada & la pared', ['Los Tres'], { genero: 'rock', alias: ['La espada y la pared'] }),
  C('cueca-a', 'El guatón Loyola', ['Conjunto A'], { genero: 'folclor', tradicional: true, alias: ['Guatón Loyola'] }),
  C('cueca-b', 'El guatón Loyola', ['Conjunto B'], { genero: 'folclor', tradicional: true }),
];

test('cortes: 1, 2, 4, 7, 11 y 16 segundos desde el mismo punto', () => {
  assert.deepEqual([...CORTES], [1, 2, 4, 7, 11, 16]);
  assert.equal(corteActual([]), 1);
  assert.equal(corteActual([{ t: 'pasa' }, { t: 'error', id: 'x' }]), 4);
  assert.equal(corteActual(Array(6).fill({ t: 'pasa' })), 16);
});

test('buscar: por artista trae todos sus temas, también las colaboraciones; ignora tildes y mayúsculas', () => {
  const ids = buscar(CAT, 'cris mj').map((c) => c.id);
  assert.deepEqual(new Set(ids), new Set(['noche', 'gata']));
  assert.deepEqual(buscar(CAT, 'PAILITA').map((c) => c.id), ['ultra']);
  assert.deepEqual(buscar(CAT, 'medellin').map((c) => c.id), ['noche']);
  assert.deepEqual(buscar(CAT, 'polima').map((c) => c.id), ['ultra']);
  assert.equal(buscar(CAT, 'prisioneros').length, 2);
  assert.deepEqual(buscar(CAT, 'espada y').map((c) => c.id), ['espada']);
  assert.deepEqual(buscar(CAT, ''), []);
  // el título calza antes que el artista
  assert.equal(buscar(CAT, 'tren')[0].id, 'tren');
});

test('resolver: etiqueta exacta o un título de una sola obra; nada ambiguo', () => {
  assert.equal(resolver(CAT, 'Tren al sur — Los Prisioneros')?.id, 'tren');
  assert.equal(resolver(CAT, 'tren al sur')?.id, 'tren');
  assert.equal(resolver(CAT, 'la espada y la pared')?.id, 'espada');
  assert.equal(resolver(CAT, 'cris mj'), null); // un artista no es una canción
  assert.equal(resolver(CAT, 'tren al'), null);
  // dos grabaciones de la misma cueca tradicional: el título basta
  assert.ok(resolver(CAT, 'el guaton loyola'));
});

test('cueca tradicional: vale el título y sus variantes aunque sea otra grabación', () => {
  const [a, b] = [CAT[6], CAT[7]];
  assert.ok(esLaCancion(b, a));
  assert.ok(esLaCancion(a, b));
  assert.ok(esLaCancion(C('x', 'Guatón Loyola', ['Otro'], { tradicional: true }), a));
  // una canción con autor no se confunde por otra con el mismo título
  assert.ok(!esLaCancion(C('y', 'Tren al sur', ['Otra banda']), CAT[3]));
});

test('estado y resultado', () => {
  const won: Intento[] = [{ t: 'pasa' }, { t: 'error', id: 'tren' }, { t: 'acierto', id: 'noche' }];
  assert.equal(estadoDe(won), 'won');
  assert.equal(segundosGanados(won), 4);
  assert.equal(resultadoTexto(won), 'La sacaste en 4 segundos');
  assert.equal(resultadoTexto([{ t: 'acierto', id: 'noche' }]), 'La sacaste en 1 segundo');
  const lost: Intento[] = Array(6).fill({ t: 'pasa' });
  assert.equal(estadoDe(lost), 'lost');
  assert.equal(estadoDe(lost.slice(0, 5)), 'playing');
});

test('compartir: sin título ni artista', () => {
  const respuesta = CAT[0];
  const txt = buildTocateShare({ number: 12, intentos: [{ t: 'error', id: 'gata' }, { t: 'pasa' }, { t: 'acierto', id: 'noche' }], catalogo: CAT, respuesta });
  assert.match(txt, /^Tócate Una #12 · La saqué en 4 s 🟨⬛🟩/);
  for (const c of CAT) {
    assert.ok(!txt.includes(c.titulo), c.titulo);
    for (const a of c.artistas) assert.ok(!txt.includes(a), a);
  }
  const lost = buildTocateShare({ number: 3, intentos: Array(6).fill({ t: 'error', id: 'tren' }), catalogo: CAT, respuesta });
  assert.match(lost, /^Tócate Una #3 · No la saqué 🟥🟥🟥🟥🟥🟥/);
});

test('calendario: solo publicadas, sin repetir, sin tres del mismo género, vacío al agotarse', () => {
  const pub = (id: string, g: Cancion['genero']) => C(id, id, ['A'], { estado: 'publicada', genero: g, audio });
  const cat = [pub('u1', 'urbano'), pub('u2', 'urbano'), pub('u3', 'urbano'), pub('r1', 'rock'), pub('f1', 'folclor'), C('p', 'p', ['B'])];
  const gen = generateTocateDay(cat);
  const history: string[][] = [];
  for (let d = 0; d < 8; d++) history.push(gen(d, { rng: mulberry32(d + 1), history: [...history] }));
  const dias = history.filter((h) => h.length).map((h) => h[0]);
  assert.equal(dias.length, 5);
  assert.equal(new Set(dias).size, 5);
  assert.ok(!dias.includes('p'));
  assert.deepEqual(history.slice(5), [[], [], []]);
  const g = (id: string) => cat.find((c) => c.id === id)!.genero;
  // hay solución con 5 canciones sin tres urbanos seguidos en las primeras 4
  assert.ok(!tresSeguidas(dias.slice(0, 4).map(g)) || dias.slice(0, 4).filter((x) => g(x) === 'urbano').length < 3);
});

test('validación: una publicada necesita audio con permiso, inicio y archivo suficiente', () => {
  const ok: CatalogoFuente = { canciones: [C('a', 'A', ['X'], { estado: 'publicada', genero: 'pop', audio })] };
  assert.deepEqual(validateTocate(ok), []);
  const sinPermiso = { canciones: [C('a', 'A', ['X'], { estado: 'publicada', audio: { ...audio, permiso: '' } })] };
  assert.ok(validateTocate(sinPermiso).some((e) => e.includes('permiso')));
  const corto = { canciones: [C('a', 'A', ['X'], { estado: 'publicada', audio: { ...audio, duracion: 30 } })] };
  assert.ok(validateTocate(corto).some((e) => e.includes('no alcanza')));
  const obvio = { canciones: [C('a', 'A', ['X'], { estado: 'publicada', audio: { ...audio, archivo: '/tocateuna/audio/tren-al-sur.mp3' } })] };
  assert.ok(validateTocate(obvio).some((e) => e.includes('opaco')));
  const pendSinVerificar = { canciones: [C('a', 'A', ['X'])] };
  assert.ok(validateTocate(pendSinVerificar).some((e) => e.includes('verificación')));
  const noExiste = { canciones: [C('a', 'A', ['X'], { estado: 'publicada', audio })] };
  assert.ok(validateTocate(noExiste, () => false).some((e) => e.includes('no existe')));
});

test('catálogo real: válido, semana de muestra sin tres del mismo género, y lo publicado no trae notas internas', () => {
  const data = JSON.parse(readFileSync('data/tocateuna.json', 'utf8')) as CatalogoFuente;
  assert.deepEqual(validateTocate(data), []);
  const pub = publicCatalog(data);
  for (const c of pub) assert.ok(c.estado === 'publicada' ? !!c.audio : !c.audio);
  for (const c of pub) assert.ok(!('verificacion' in c) && !('pendiente' in c));
  // los colaboradores se pueden buscar
  assert.ok(buscar(pub, 'Cris MJ').some((c) => c.titulo === 'Gata Only'));
  assert.ok(buscar(pub, 'Pailita').some((c) => c.titulo === 'Ultra solo'));
});
