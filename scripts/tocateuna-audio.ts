/**
 * Agrega el audio autorizado de una canción del catálogo de Tócate Una.
 *
 *   npm run tocateuna:audio -- --id tren-al-sur-los-prisioneros --archivo "C:/ruta/tema.mp3" \
 *     --inicio 42.5 --version "Versión de estudio, álbum Corazones (1990)" \
 *     --fuente "Sello X" --fuente-url https://… --autoria "Los Prisioneros" \
 *     --licencia "Autorización escrita" --licencia-url https://… \
 *     --permiso "Correo de Sello X del 2026-12-10 que autoriza fragmentos de 16 s en el juego" \
 *     [--escuchar-url https://… --escuchar-texto "Escúchala completa en …"]
 *
 * Recorta 17,5 s desde el segundo indicado (con un fundido al final), lo guarda con
 * nombre opaco en public/tocateuna/audio/ y marca la canción como publicada. Después
 * corre `npm run tocateuna` para validar y programar el calendario.
 *
 * Usa solo grabaciones propias, con licencia o con autorización escrita para el juego.
 * Requiere ffmpeg y ffprobe instalados (solo en tu computador, no en el build).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TOCATE_SALT } from '../src/tocateuna/game';

const args = process.argv.slice(2);
const arg = (k: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const need = (k: string) => {
  const v = arg(k)?.trim();
  if (!v) {
    console.error(`Falta --${k}. Mira el ejemplo al principio de scripts/tocateuna-audio.ts.`);
    process.exit(1);
  }
  return v;
};

const id = need('id');
const archivo = resolve(need('archivo'));
const inicio = Number(need('inicio'));
const meta = {
  version: need('version'),
  fuente: need('fuente'),
  fuenteUrl: need('fuente-url'),
  autoria: need('autoria'),
  licencia: need('licencia'),
  licenciaUrl: need('licencia-url'),
  permiso: need('permiso'),
};
if (!existsSync(archivo)) throw new Error(`No existe ${archivo}`);
if (!Number.isFinite(inicio) || inicio < 0) throw new Error('--inicio debe ser un número de segundos ≥ 0');
for (const k of ['fuenteUrl', 'licenciaUrl'] as const) if (!/^https:\/\//.test(meta[k])) throw new Error(`${k} debe ser un enlace https`);

const dataPath = resolve('data/tocateuna.json');
const data = JSON.parse(readFileSync(dataPath, 'utf8'));
const c = data.canciones.find((x: { id: string }) => x.id === id);
if (!c) throw new Error(`No hay una canción con id «${id}» en data/tocateuna.json`);

const total = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', archivo]).toString().trim());
// Se deja un respiro de 0,3 s antes del inicio para que el primer corte no parta en el borde del archivo
const pre = Math.min(0.3, inicio);
const desde = inicio - pre;
const LARGO = 17.5;
if (desde + LARGO > total + 0.01) throw new Error(`El archivo dura ${total.toFixed(1)} s: desde ${inicio} s no alcanzan los 16 s del último corte.`);

const nombre = createHash('sha256').update(`${TOCATE_SALT}:${id}`).digest('hex').slice(0, 12);
const outDir = resolve('public/tocateuna/audio');
mkdirSync(outDir, { recursive: true });
const out = resolve(outDir, `${nombre}.mp3`);
execFileSync('ffmpeg', [
  '-loglevel', 'error', '-y', '-ss', String(desde), '-t', String(LARGO), '-i', archivo,
  '-af', `afade=t=out:st=${LARGO - 0.5}:d=0.5`, '-map_metadata', '-1', '-vn', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', out,
]);
const duracion = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]).toString().trim());

const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
c.estado = 'publicada';
delete c.pendiente;
c.audio = { archivo: `/tocateuna/audio/${nombre}.mp3`, inicio: Number(pre.toFixed(2)), duracion: Number(duracion.toFixed(2)), ...meta, revisado: hoy };
c.inicio = inicio;
const eu = arg('escuchar-url');
if (eu) c.escuchar = { texto: arg('escuchar-texto') ?? 'Escúchala completa', url: eu };
writeFileSync(dataPath, JSON.stringify(data, null, 2) + '\n');
console.log(`✓ ${c.titulo} — ${c.artistas.join(', ')}: ${LARGO} s desde el segundo ${inicio} → ${c.audio.archivo}`);
console.log('  Ahora corre: npm run tocateuna');
