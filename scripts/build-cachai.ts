/**
 * Cachai: valida data/palabras.json y publica
 *   public/cachai/palabras.json   catálogo (se commitea)
 *   public/cachai/dict/<n>.txt    palabras válidas para intentar, por largo (se genera en cada build)
 *
 * El diccionario sale de "an-array-of-spanish-words" (MIT) más todas las palabras del
 * catálogo (muchos chilenismos no están en un diccionario general).
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MAX_LEN, MIN_LEN, normalize, validateCatalog, VALID_WORD } from '../src/cachai/game';

const require = createRequire(import.meta.url);
const SRC = resolve('data/palabras.json');
const OUT = resolve('public/cachai');

const { errors, words } = validateCatalog(JSON.parse(readFileSync(SRC, 'utf8')));
if (errors.length) {
  for (const e of errors) console.error(`✖ ${e}`);
  console.error(`✖ data/palabras.json tiene ${errors.length} error(es).`);
  process.exit(1);
}

mkdirSync(resolve(OUT, 'dict'), { recursive: true });
const catalog = JSON.stringify({ palabras: words }, null, 0).replace(/\},\{/g, '},\n{') + '\n';
let prev = '';
try {
  prev = readFileSync(resolve(OUT, 'palabras.json'), 'utf8');
} catch {
  /* primera vez */
}
if (prev !== catalog) writeFileSync(resolve(OUT, 'palabras.json'), catalog);

const all: string[] = require('an-array-of-spanish-words');
const byLen = new Map<number, Set<string>>();
for (let n = MIN_LEN; n <= MAX_LEN; n++) byLen.set(n, new Set());
for (const w of [...all, ...words.map((p) => p.palabra)]) {
  const n = normalize(w);
  const len = [...n].length;
  if (len >= MIN_LEN && len <= MAX_LEN && VALID_WORD.test(n)) byLen.get(len)!.add(n);
}
let total = 0;
for (const [n, set] of byLen) {
  const list = [...set].sort();
  total += list.length;
  writeFileSync(resolve(OUT, 'dict', `${n}.txt`), list.join('\n'));
}
console.log(`✓ cachai: ${words.length} palabras chilenas · diccionario de ${total} palabras (${MIN_LEN}–${MAX_LEN} letras)`);
