/**
 * Validación del catálogo editorial (data/tocateuna.json). La usan el script de
 * publicación y los tests: ninguna canción entra al calendario sin su permiso.
 */
import { fold, MAX_SEGUNDOS, tresSeguidas, type Cancion, type Genero } from './game';

const GENEROS: Genero[] = ['himno', 'folclor', 'nueva-cancion', 'rock', 'pop', 'cumbia', 'urbano'];
const AUDIO_TEXTO = ['archivo', 'version', 'fuente', 'fuenteUrl', 'autoria', 'licencia', 'licenciaUrl', 'permiso', 'revisado'] as const;

export interface CatalogoFuente {
  canciones: (Cancion & { pendiente?: string; verificacion?: { fuente: string; grabacion: string; revisado: string } })[];
  semanaMuestra?: { ids: string[] };
}

export function validateTocate(data: CatalogoFuente, fileExists: (ruta: string) => boolean = () => true): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const etiquetas = new Set<string>();
  for (const c of data.canciones ?? []) {
    const w = `canción "${c.id}"`;
    if (!/^[a-z0-9-]+$/.test(c.id ?? '')) errors.push(`${w}: id inválido`);
    if (ids.has(c.id)) errors.push(`${w}: id repetido`);
    ids.add(c.id);
    if (!c.titulo?.trim()) errors.push(`${w}: falta el título`);
    if (!Array.isArray(c.artistas) || !c.artistas.length || c.artistas.some((a) => !a?.trim())) errors.push(`${w}: faltan los artistas`);
    if (!GENEROS.includes(c.genero)) errors.push(`${w}: género "${c.genero}" no válido`);
    const et = fold(`${c.titulo} ${c.artistas?.join(' ')}`);
    if (etiquetas.has(et)) errors.push(`${w}: título y artistas repetidos`);
    etiquetas.add(et);
    if (c.estado === 'publicada') {
      const a = c.audio;
      if (!a) {
        errors.push(`${w}: publicada sin audio`);
        continue;
      }
      for (const k of AUDIO_TEXTO) if (typeof a[k] !== 'string' || !a[k].trim()) errors.push(`${w}: audio.${k} vacío`);
      if (!/^\/tocateuna\/audio\/[a-f0-9]{8,}\.(mp3|ogg|m4a)$/.test(a.archivo ?? '')) errors.push(`${w}: el archivo debe tener nombre opaco en /tocateuna/audio/`);
      else if (!fileExists(a.archivo)) errors.push(`${w}: no existe public${a.archivo}`);
      if (!(a.inicio >= 0)) errors.push(`${w}: falta el segundo de inicio`);
      if (!(a.duracion >= a.inicio + MAX_SEGUNDOS)) errors.push(`${w}: el archivo (${a.duracion} s) no alcanza inicio + ${MAX_SEGUNDOS} s`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.revisado ?? '')) errors.push(`${w}: audio.revisado debe ser una fecha`);
      if (!/^https:\/\//.test(a.licenciaUrl ?? '') || !/^https:\/\//.test(a.fuenteUrl ?? '')) errors.push(`${w}: licencia y fuente deben tener enlace`);
    } else if (c.estado === 'pendiente') {
      if (c.audio) errors.push(`${w}: una pendiente no puede tener audio publicado`);
      if (!c.verificacion?.grabacion) errors.push(`${w}: falta la verificación de créditos`);
    } else errors.push(`${w}: estado "${c.estado}" no válido`);
  }
  const semana = data.semanaMuestra?.ids ?? [];
  const byId = new Map((data.canciones ?? []).map((c) => [c.id, c]));
  for (const id of semana) if (!byId.has(id)) errors.push(`semanaMuestra: "${id}" no está en el catálogo`);
  if (semana.length && tresSeguidas(semana.map((id) => byId.get(id)?.genero ?? 'pop'))) errors.push('semanaMuestra: hay tres seguidas del mismo género');
  return errors;
}

/** Lo que se publica: sin notas internas (permiso y fuente se muestran al revelar). */
export function publicCatalog(data: CatalogoFuente): Cancion[] {
  return data.canciones.map((c) => {
    const out: Cancion = { id: c.id, titulo: c.titulo, artistas: c.artistas, genero: c.genero, estado: c.estado };
    if (c.alias?.length) out.alias = c.alias;
    if (c.tradicional) out.tradicional = true;
    if (c.estado === 'publicada') {
      out.audio = c.audio;
      if (c.escuchar) out.escuchar = c.escuchar;
      if (c.creditos) out.creditos = c.creditos;
    }
    return out;
  });
}
