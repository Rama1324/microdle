/**
 * Configuración central del hub. ÚNICO lugar donde se define el nombre, dominio
 * y descripción del sitio: los HTML los reciben vía el plugin de vite.config.ts
 * (placeholders %SITE_NAME%, %SITE_DOMAIN%, %SITE_DESCRIPTION%) y el código TS los importa.
 */
export const HUB = {
  /** Nombre visible del hub */
  name: 'La Once',
  /** Dominio público sin protocolo ni barra final (se usa en metatags y textos para compartir) */
  domain: 'laonce.cl',
  /** Descripción corta para la home y metatags */
  description: 'Juegos diarios chilenos: adivina la micro, la estación de Metro, la palabra chilena del día, qué sale más caro, la canción chilena en 1 segundo y lleva la micro hasta Torres del Paine.',
} as const;

export const SITE_URL = `https://${HUB.domain}`;

/** Juegos del hub. `path` sin barra final. */
export const GAMES = {
  micro: {
    id: 'micro',
    path: '/micro',
    title: 'Microdle',
    tagline: 'Adivina la micro del día por su trazado',
    accent: '#6AAA64',
    /** Fecha del puzzle #1 (calendario de Santiago) */
    epoch: '2026-11-09',
  },
  caro: {
    id: 'caro',
    path: '/caro',
    title: '¿Qué sale más caro?',
    tagline: 'Más caro o más barato: precios de cosas en Chile',
    accent: '#E07A3F',
    epoch: '2026-11-11',
  },
  cachai: {
    id: 'cachai',
    path: '/cachai',
    title: 'Cachai',
    tagline: 'La palabra chilena del día',
    accent: '#5B8FD1',
    epoch: '2026-12-07',
  },
  anden: {
    id: 'anden',
    path: '/anden',
    title: 'Andén',
    tagline: '¿En qué estación de Metro estás?',
    accent: '#D9534A',
    epoch: '2026-12-07',
  },
  /** Id interno "completo" (así se llamaba antes: se conserva para no perder datos guardados) */
  completo: {
    id: 'completo',
    path: '/paine',
    title: 'Rumbo al Paine',
    tagline: 'Mientras más rara tu respuesta, más al sur llega la micro',
    accent: '#E5483B',
    epoch: '2026-12-07',
  },
  tocateuna: {
    id: 'tocateuna',
    path: '/tocateuna',
    title: 'Tócate Una',
    tagline: '¿Sacas la canción chilena en 1 segundo?',
    accent: '#8B2635',
    epoch: '2026-12-09',
  },
} as const;

export type GameId = keyof typeof GAMES;
