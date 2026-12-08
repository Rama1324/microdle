/**
 * Ilustraciones de Rumbo al Paine (SVG propio, sin imágenes externas).
 *
 * El mundo es un mapa vertical de Chile: océano a la izquierda, cordillera a la
 * derecha y la Ruta 5 al medio. Ir al sur es bajar. Cada parada queda a la
 * altura de su km real (latitud, ver public/paine/paradas.json).
 */
import type { Parada } from './game';

export const WORLD_W = 600;
export const TOP = 170; // espacio arriba de Santiago
export const PX_PER_KM = 2;
export const BOTTOM = 420; // las Torres del Paine, abajo de todo
export const yFor = (km: number) => TOP + km * PX_PER_KM;
export const worldH = (goalKm: number) => yFor(goalKm) + BOTTOM;

/** La ruta serpentea un poco: x del camino a una altura y. */
export const roadX = (y: number) => 300 + 34 * Math.sin(y / 190) + 14 * Math.sin(y / 61);

/** PRNG chico y determinístico para el paisaje (siempre igual). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ZONE: Record<string, { land: string; land2: string }> = {
  centro: { land: '#d9c98f', land2: '#c7b574' }, // valle central seco, viñas
  sur: { land: '#8fbf6a', land2: '#74a854' }, // campos y bosques
  lagos: { land: '#5f9f58', land2: '#4c8a47' }, // selva húmeda, lagos y volcanes
  chiloe: { land: '#6aa35e', land2: '#558c4b' },
  austral: { land: '#4f8a5a', land2: '#3e7449' }, // fiordos y bosque austral
  patagonia: { land: '#cbbf8f', land2: '#b6a874' }, // estepa
};

export function worldSvg(paradas: Parada[], goalKm: number): string {
  const H = worldH(goalKm);
  const r = rng(7);
  const out: string[] = [];
  // Zonas de tierra entre paradas (degradado suave de una zona a la siguiente)
  const defs: string[] = [];
  const stops = paradas.map((p, i) => {
    const z = ZONE[p.zona] ?? ZONE.centro;
    return `<stop offset="${(yFor(p.km) / H).toFixed(4)}" stop-color="${z.land}"/>${i === 0 ? `<stop offset="0" stop-color="${z.land}"/>` : ''}`;
  });
  defs.push(`<linearGradient id="land" x1="0" y1="0" x2="0" y2="1">${stops.join('')}<stop offset="1" stop-color="${ZONE.patagonia.land}"/></linearGradient>`);
  defs.push(`<linearGradient id="sea" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2d6c9c"/><stop offset="1" stop-color="#4f97c4"/></linearGradient>`);
  defs.push(`<pattern id="waves" width="40" height="22" patternUnits="userSpaceOnUse"><path d="M2 12 q8 -7 16 0 t16 0" fill="none" stroke="#ffffff" stroke-opacity=".28" stroke-width="2"/></pattern>`);

  // Océano Pacífico (todo el fondo) y tierra con costa irregular que se angosta al sur
  out.push(`<rect width="${WORLD_W}" height="${H}" fill="url(#sea)"/><rect width="${WORLD_W}" height="${H}" fill="url(#waves)"/>`);
  const coast: string[] = [];
  for (let y = 0; y <= H; y += 24) {
    const south = y / H;
    const base = 120 + south * 40; // la costa se acerca a la ruta hacia el sur
    const fjord = south > 0.52 ? Math.max(0, Math.sin(y / 23) * 40 * (south - 0.5) * 2.2) : 0; // fiordos australes
    coast.push(`${(base + 14 * Math.sin(y / 47) + 8 * Math.sin(y / 13) + fjord).toFixed(1)},${y}`);
  }
  out.push(`<path d="M${coast.join(' L')} L${WORLD_W},${H} L${WORLD_W},0 Z" fill="url(#land)"/>`);
  out.push(`<path d="M${coast.join(' L')}" fill="none" stroke="#f3e9c6" stroke-width="5" stroke-opacity=".8"/>`);

  // Chiloé: isla al oeste, entre Puerto Montt y Chaitén
  const pm = paradas.find((p) => p.nombre === 'Puerto Montt');
  const ch = paradas.find((p) => p.nombre === 'Chaitén');
  if (pm && ch) {
    const y0 = yFor(pm.km) + 40;
    const y1 = yFor(ch.km) + 30;
    out.push(`<path d="M150 ${y0} q-70 ${(y1 - y0) * 0.3} -40 ${y1 - y0} q60 10 90 -30 q20 ${-(y1 - y0) * 0.6} -50 ${-(y1 - y0) + 30} z" fill="${ZONE.chiloe.land}" stroke="#f3e9c6" stroke-width="4"/>`);
  }

  // Detalles por zona: viñas, árboles, lagos, volcanes, estepa
  for (let i = 0; i < paradas.length - 1; i++) {
    const a = yFor(paradas[i].km);
    const b = yFor(paradas[i + 1].km);
    const zona = paradas[i].zona;
    const z = ZONE[zona] ?? ZONE.centro;
    const n = Math.round((b - a) / 26);
    for (let k = 0; k < n; k++) {
      const y = a + r() * (b - a);
      const side = r() < 0.5 ? -1 : 1;
      const x = roadX(y) + side * (40 + r() * 90);
      if (x < 170 || x > 470) continue;
      if (zona === 'centro') {
        out.push(`<g stroke="${z.land2}" stroke-width="3" stroke-linecap="round">${[0, 1, 2, 3].map((j) => `<line x1="${x - 18}" y1="${y + j * 7}" x2="${x + 18}" y2="${y + j * 7}"/>`).join('')}</g>`);
        for (let j = 0; j < 4; j++) out.push(`<circle cx="${x - 14 + j * 9}" cy="${y + 3 + (j % 2) * 7}" r="2.2" fill="#7d3c5a"/>`);
      } else if (zona === 'patagonia') {
        out.push(`<path d="M${x - 8} ${y} q8 -10 16 0" fill="#9e9361"/>`);
      } else {
        // árboles (araucarias y coigües estilizados)
        const t = r() < 0.4;
        out.push(
          t
            ? `<g transform="translate(${x} ${y})"><rect x="-1.5" y="0" width="3" height="10" fill="#5b3b24"/><path d="M-11 2 h22 M-8 -4 h16 M-5 -9 h10" stroke="#2f5d33" stroke-width="5" stroke-linecap="round"/></g>`
            : `<g transform="translate(${x} ${y})"><circle r="9" fill="${z.land2}" stroke="#2f5d33" stroke-width="2"/><circle cx="-3" cy="-3" r="3" fill="#ffffff" opacity=".18"/></g>`,
        );
      }
      if ((zona === 'lagos' || zona === 'sur') && r() < 0.07) {
        out.push(`<ellipse cx="${x}" cy="${y + 20}" rx="${26 + r() * 20}" ry="${12 + r() * 8}" fill="#4f97c4" stroke="#f3e9c6" stroke-width="3"/>`);
      }
    }
  }

  // Cordillera de los Andes, siempre a la derecha (con volcanes en la zona de los lagos)
  for (let y = 40; y < H - 60; y += 46) {
    const x = 500 + 22 * Math.sin(y / 120) + (r() - 0.5) * 18;
    const h = 46 + r() * 34;
    out.push(`<path d="M${x - 46} ${y + h / 2} L${x} ${y - h / 2} L${x + 46} ${y + h / 2} Z" fill="#8c86ad" stroke="#5f5a80" stroke-width="2"/>`);
    out.push(`<path d="M${x - 15} ${y - h / 2 + h * 0.33} L${x} ${y - h / 2} L${x + 15} ${y - h / 2 + h * 0.33} q-8 6 -15 0 q-7 6 -15 0 z" fill="#ffffff"/>`);
  }
  const vol = (y: number, x: number) =>
    `<g transform="translate(${x} ${y})"><path d="M-40 34 L-8 -30 h16 L40 34 Z" fill="#7a6f8f" stroke="#4d4562" stroke-width="2"/><path d="M-14 -18 L-8 -30 h16 L14 -18 q-7 6 -14 0 q-7 6 -14 0 z" fill="#fff"/><path d="M-2 -34 q-8 -14 4 -22 q-4 10 6 14" fill="none" stroke="#d9d2e6" stroke-width="4" stroke-linecap="round"/></g>`;
  const tem = paradas.find((p) => p.nombre === 'Valdivia');
  if (tem) out.push(vol(yFor(tem.km) - 30, 430));
  if (pm) out.push(vol(yFor(pm.km) - 70, 440));

  // Ruta 5: asfalto con línea central segmentada
  const road: string[] = [];
  for (let y = TOP - 60; y <= yFor(paradas[paradas.length - 1].km) + 10; y += 10) road.push(`${roadX(y).toFixed(1)},${y}`);
  const pathD = `M${road.join(' L')}`;
  out.push(`<path d="${pathD}" fill="none" stroke="#3b3b3f" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>`);
  out.push(`<path d="${pathD}" fill="none" stroke="#4a4a50" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>`);
  out.push(`<path d="${pathD}" fill="none" stroke="#f2c230" stroke-width="2.5" stroke-dasharray="12 12"/>`);

  // Santiago (arriba): edificios
  const sy = yFor(0);
  for (let i = 0; i < 9; i++) {
    const x = 200 + i * 24;
    const h = 30 + ((i * 37) % 50);
    out.push(`<rect x="${x}" y="${sy - h - 26}" width="20" height="${h}" fill="${i === 4 ? '#8ea3b8' : '#b7a896'}" stroke="#6f6356" stroke-width="1.5"/>`);
  }

  // Torres del Paine (abajo): las tres torres de granito, lago y guanacos
  const py = yFor(goalKm);
  out.push(`<ellipse cx="300" cy="${py + 300}" rx="230" ry="60" fill="#5fb3c9" stroke="#f3e9c6" stroke-width="4"/>`);
  out.push(`<g transform="translate(300 ${py + 230})">
    <path d="M-200 40 L-120 -70 L-60 0 L0 -40 L70 10 L140 -60 L210 40 Z" fill="#6d6a82"/>
    <path d="M-62 40 L-56 -150 L-38 -176 L-26 -150 L-22 40 Z" fill="#c9b9a2" stroke="#6f5f4c" stroke-width="3"/>
    <path d="M-18 40 L-10 -178 L4 -204 L18 -178 L24 40 Z" fill="#d8c8b0" stroke="#6f5f4c" stroke-width="3"/>
    <path d="M30 40 L36 -140 L50 -164 L62 -140 L68 40 Z" fill="#c4b39b" stroke="#6f5f4c" stroke-width="3"/>
    <path d="M-60 -140 l6 -12 l8 10 z M-12 -168 l8 -14 l10 12 z M38 -128 l6 -12 l8 10 z" fill="#fff"/>
  </g>`);
  for (const gx of [150, 430, 470]) {
    out.push(`<g transform="translate(${gx} ${py + 120})" fill="#b07a45"><ellipse cx="0" cy="0" rx="14" ry="7"/><rect x="10" y="-18" width="5" height="18" rx="2"/><circle cx="14" cy="-20" r="5"/><rect x="-10" y="4" width="3" height="12"/><rect x="7" y="4" width="3" height="12"/></g>`);
  }

  // Letreros de cada parada (verde, como los de carretera)
  for (const p of paradas) {
    const y = yFor(p.km);
    const x = roadX(y);
    const left = x > 300;
    const sx = left ? x - 150 : x + 30;
    const w = 120;
    out.push(`<g class="stop" data-km="${p.km}">
      <rect x="${left ? sx + w - 4 : sx}" y="${y - 2}" width="4" height="26" fill="#7d8790"/>
      <rect x="${sx}" y="${y - 34}" width="${w}" height="34" rx="4" fill="#1f7a3f" stroke="#ffffff" stroke-width="2.5"/>
      <text x="${sx + w / 2}" y="${y - 19}" text-anchor="middle" font-family="Chivo, Arial, sans-serif" font-weight="800" font-size="13" fill="#fff">${p.nombre}</text>
      <text x="${sx + w / 2}" y="${y - 6}" text-anchor="middle" font-family="'Chivo Mono', monospace" font-weight="700" font-size="10" fill="#d6f0dc">${p.km.toLocaleString('es-CL')} km</text>
      <circle cx="${x}" cy="${y}" r="6" fill="#fff" stroke="#1f7a3f" stroke-width="3"/>
    </g>`);
  }

  // Regla de km al borde derecho
  for (let km = 100; km < goalKm; km += 100) {
    const y = yFor(km);
    out.push(`<line x1="${WORLD_W - 16}" y1="${y}" x2="${WORLD_W}" y2="${y}" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>`);
    if (km % 500 === 0) out.push(`<text x="${WORLD_W - 20}" y="${y + 4}" text-anchor="end" font-family="'Chivo Mono', monospace" font-weight="700" font-size="12" fill="#fff">${km.toLocaleString('es-CL')} km</text>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORLD_W} ${H}" width="${WORLD_W}" height="${H}"><defs>${defs.join('')}</defs>${out.join('')}</svg>`;
}

/** La micro vista desde arriba, avanzando hacia abajo (el frente mira al sur). */
export function busSvg(): string {
  return `<svg viewBox="0 0 60 120" class="bus-svg" role="presentation">
  <g class="b-smoke"><circle cx="22" cy="-6" r="5" fill="#d9d9d9"/><circle cx="16" cy="-16" r="7" fill="#e6e6e6"/><circle cx="24" cy="-28" r="9" fill="#efefef"/></g>
  <rect x="4" y="2" width="52" height="114" rx="10" fill="#f2c230" stroke="#2a211b" stroke-width="3"/>
  <rect x="9" y="10" width="42" height="86" rx="5" fill="#f7d65c"/>
  <rect x="14" y="20" width="32" height="10" rx="2" fill="#e1aa1a"/>
  <rect x="14" y="40" width="32" height="10" rx="2" fill="#e1aa1a"/>
  <rect x="14" y="60" width="32" height="10" rx="2" fill="#e1aa1a"/>
  <rect x="8" y="96" width="44" height="14" rx="4" fill="#3d5a73" stroke="#2a211b" stroke-width="2"/>
  <rect x="11" y="98" width="18" height="4" rx="2" fill="#a8c7dd" opacity=".8"/>
  <rect x="18" y="3" width="24" height="6" rx="2" fill="#2a211b"/>
  <text x="30" y="8" text-anchor="middle" font-family="'Chivo Mono', monospace" font-weight="700" font-size="5" fill="#f2c230">PAINE</text>
  <rect x="0" y="18" width="5" height="14" rx="2" fill="#2a211b"/><rect x="55" y="18" width="5" height="14" rx="2" fill="#2a211b"/>
  <rect x="0" y="84" width="5" height="14" rx="2" fill="#2a211b"/><rect x="55" y="84" width="5" height="14" rx="2" fill="#2a211b"/>
  <circle cx="12" cy="113" r="2.6" fill="#fff8c4"/><circle cx="48" cy="113" r="2.6" fill="#fff8c4"/>
  <path class="b-lights" d="M8 118 L0 150 L24 150 Z M52 118 L36 150 L60 150 Z" fill="#fff8c4" opacity=".35"/>
</svg>`;
}
