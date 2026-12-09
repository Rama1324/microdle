/** Ítem tal como se publica en public/caro/items.json (solo verificados). */
export interface CaroItem {
  id: string;
  item: string;
  /** CLP, entero */
  precio: number;
  categoria: string;
  fuente: string;
  fuenteUrl: string;
  /** YYYY-MM-DD */
  fechaPrecio: string;
  /** Concepto de la foto de fondo (public/caro/img/<imagen>.webp) o '' */
  imagen: string;
  /** Precios anteriores: los días ya programados guardan el precio de entonces y muestran su fecha y fuente */
  historial?: PrecioAnterior[];
  /** Ya no se vende: se publica solo para los días ya programados; no entra en partidas nuevas */
  retirado?: boolean;
}

export interface PrecioAnterior {
  precio: number;
  fecha: string;
  fuente: string;
  fuenteUrl: string;
}

export interface ImageCredit {
  autor: string;
  licencia: string;
  /** Página del archivo en Wikimedia Commons */
  url: string;
  /** Es un logo: se muestra entero sobre fondo blanco, no como foto de fondo */
  logo?: boolean;
}

export interface CaroItemsFile {
  generado: string;
  items: CaroItem[];
  /** concepto de imagen → crédito de la foto (public/caro/img/<concepto>.webp) */
  creditos?: Record<string, ImageCredit>;
}

/** Ítem como se escribe en data/caro.json (fuente de verdad, incluye no verificados). */
export interface CaroSourceItem extends Omit<CaroItem, 'precio'> {
  precio: number | null;
  unidad: string;
  verificado: boolean;
}

export type Guess = 'higher' | 'lower';

/** Un ítem con el precio congelado para un día del schedule. */
export interface PricedRef {
  id: string;
  precio: number;
  /** Categoría (solo al generar: se prefieren pares de la misma categoría) */
  cat?: string;
}

/** Comparaciones del diario. */
export const DAILY_ROUNDS = 10;
