/**
 * Tócate Una: valida data/tocateuna.json y publica
 *   public/tocateuna/canciones.json   catálogo para el buscador y el audio autorizado
 *   public/tocateuna/creditos.html    créditos y licencias de cada audio (contiene respuestas)
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { publicCatalog, validateTocate, type CatalogoFuente } from '../src/tocateuna/validate';
import { etiqueta } from '../src/tocateuna/game';

const SRC = resolve('data/tocateuna.json');
const OUT = resolve('public/tocateuna');
const data = JSON.parse(readFileSync(SRC, 'utf8')) as CatalogoFuente;
const errors = validateTocate(data, (ruta) => existsSync(resolve('public' + ruta)));
if (errors.length) {
  for (const e of errors) console.error(`✖ ${e}`);
  console.error(`✖ data/tocateuna.json tiene ${errors.length} error(es).`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
const canciones = publicCatalog(data);
const json = JSON.stringify({ canciones }, null, 0).replace(/\},\{"id"/g, '},\n{"id"') + '\n';
const write = (f: string, s: string) => {
  const p = resolve(OUT, f);
  if (!existsSync(p) || readFileSync(p, 'utf8') !== s) writeFileSync(p, s);
};
write('canciones.json', json);

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const pub = canciones.filter((c) => c.estado === 'publicada');
const items = pub
  .map((c) => {
    const a = c.audio!;
    return `<li><strong>${esc(etiqueta(c))}</strong><br>${esc(a.version)}<br>Audio: ${esc(a.autoria)} · <a href="${esc(a.licenciaUrl)}">${esc(a.licencia)}</a> · <a href="${esc(a.fuenteUrl)}">fuente</a><br><small>${esc(a.permiso)}</small></li>`;
  })
  .join('\n');
write(
  'creditos.html',
  `<!doctype html>
<html lang="es-CL"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Créditos de audio · Tócate Una</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:2rem auto;padding:0 1rem;background:#f4f1ea;color:#17191b}a{color:#8b2635}li{margin-bottom:1rem}small{color:#555}</style></head>
<body><p><a href="/tocateuna/">← Tócate Una</a></p><h1>Créditos de audio</h1>
<p><strong>Ojo: esta página contiene las respuestas.</strong> Solo usamos grabaciones con licencia o autorización compatible con el juego. Cada fragmento se recorta para jugar, desde el segundo indicado.</p>
<ol>
${items}
</ol></body></html>
`,
);
console.log(`✓ tocateuna: ${canciones.length} canciones en el buscador · ${pub.length} con audio autorizado · ${canciones.length - pub.length} pendientes`);
