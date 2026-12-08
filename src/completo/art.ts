/**
 * Ilustraciones de Rumbo al Paine (SVG propio, sin imágenes externas).
 *
 * El mundo es un mapa vertical de Chile visto desde arriba: océano a la
 * izquierda, cordillera a la derecha y la Ruta 5 al medio. Ir al sur es bajar.
 * Cada parada queda a la altura de su km real (latitud, ver public/paine/paradas.json).
 * Todo el paisaje sale de un PRNG con semilla fija: siempre se dibuja igual.
 */
import type { Parada } from './game';

export const WORLD_W = 600;
export const TOP = 170; // espacio arriba de Santiago
export const PX_PER_KM = 2;
export const BOTTOM = 460; // las Torres del Paine, abajo de todo
export const yFor = (km: number) => TOP + km * PX_PER_KM;
export const worldH = (goalKm: number) => yFor(goalKm) + BOTTOM;

/** La ruta serpentea un poco: x del camino a una altura y. */
export const roadX = (y: number) => 300 + 34 * Math.sin(y / 190) + 14 * Math.sin(y / 61);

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

interface Zone {
  land: string;
  /** colores de parcelas de cultivo */
  fields: string[];
  /** verdes de copas de árboles */
  trees: string[];
  /** densidad de bosque (0–1) y de campos */
  forest: number;
  farm: number;
}

const ZONE: Record<string, Zone> = {
  centro: { land: '#cdbb7e', fields: ['#c4b06a', '#b9a25e', '#a7a35a', '#d6c48a', '#93a05a'], trees: ['#6f8f45', '#5d7d3a'], forest: 0.12, farm: 1 },
  sur: { land: '#86b25f', fields: ['#9cc46e', '#b8c972', '#7fa855', '#cfc77e'], trees: ['#3f7a3a', '#4c8a41', '#2f6532'], forest: 0.55, farm: 0.6 },
  lagos: { land: '#5f9a52', fields: ['#7fb062', '#93bb6b'], trees: ['#2d6a35', '#3a7a3c', '#24592c'], forest: 0.85, farm: 0.25 },
  chiloe: { land: '#6aa25b', fields: ['#86b866', '#a3c174'], trees: ['#2f6b36', '#3c7b3f'], forest: 0.7, farm: 0.35 },
  austral: { land: '#4c8656', fields: ['#6a9e62'], trees: ['#1f5a35', '#2b6a3d', '#356f3a'], forest: 1, farm: 0.05 },
  patagonia: { land: '#c6b986', fields: ['#b8aa74', '#d1c491'], trees: ['#5d7a45', '#6b8550'], forest: 0.12, farm: 0 },
};

/** Costa: x de la línea de costa a una altura y (se acerca a la ruta hacia el sur, con fiordos). */
function coastX(y: number, H: number): number {
  const south = y / H;
  const base = 120 + south * 40;
  const fjord = south > 0.52 ? Math.max(0, Math.sin(y / 23) * 40 * (south - 0.5) * 2.2) : 0;
  return base + 14 * Math.sin(y / 47) + 8 * Math.sin(y / 13) + fjord;
}
const andesX = (y: number) => 470 + 22 * Math.sin(y / 120);

function zoneAt(paradas: Parada[], y: number): Zone {
  let z = paradas[0].zona;
  for (const p of paradas) if (yFor(p.km) <= y) z = p.zona;
  return ZONE[z] ?? ZONE.centro;
}

export function worldSvg(paradas: Parada[], goalKm: number): string {
  const H = worldH(goalKm);
  const r = rng(11);
  const defs: string[] = [];
  const out: string[] = [];
  const endY = yFor(paradas[paradas.length - 1].km);

  // ---------- definiciones: degradados, textura y árboles reutilizables ----------
  const stops = paradas.map((p) => `<stop offset="${(yFor(p.km) / H).toFixed(4)}" stop-color="${(ZONE[p.zona] ?? ZONE.centro).land}"/>`);
  defs.push(`<linearGradient id="land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ZONE.centro.land}"/>${stops.join('')}<stop offset="1" stop-color="${ZONE.patagonia.land}"/></linearGradient>`);
  defs.push(`<linearGradient id="sea" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1d4f7a"/><stop offset=".7" stop-color="#2f6f9e"/><stop offset="1" stop-color="#4c93bf"/></linearGradient>`);
  defs.push(`<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 .12  0 0 0 0 .14  0 0 0 0 .05  0 0 0 .55 -.18"/></filter>`);
  defs.push(`<filter id="seaGrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .06" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .35 -.12"/></filter>`);
  defs.push(`<filter id="soft"><feGaussianBlur stdDeviation="2.2"/></filter>`);
  defs.push(`<radialGradient id="canopy" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ffffff" stop-opacity=".28"/><stop offset=".55" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity=".25"/></radialGradient>`);
  // copa redonda (coihue, roble), araucaria (copa en paraguas) y lenga baja
  defs.push(`<symbol id="t-round" viewBox="-12 -12 24 24" overflow="visible"><ellipse cx="3" cy="4" rx="10" ry="8" fill="#000" opacity=".22"/><circle r="9" fill="currentColor"/><circle r="9" fill="url(#canopy)"/></symbol>`);
  defs.push(`<symbol id="t-arau" viewBox="-12 -12 24 24" overflow="visible"><ellipse cx="3" cy="4" rx="11" ry="7" fill="#000" opacity=".22"/>${[0, 60, 120, 180, 240, 300].map((a) => `<ellipse rx="10" ry="3.2" transform="rotate(${a})" fill="currentColor"/>`).join('')}<circle r="3.5" fill="#2a4a2a"/></symbol>`);
  defs.push(`<symbol id="t-shrub" viewBox="-6 -6 12 12" overflow="visible"><ellipse cx="1.5" cy="2" rx="5" ry="3.5" fill="#000" opacity=".18"/><circle r="4.2" fill="currentColor"/><circle r="4.2" fill="url(#canopy)"/></symbol>`);

  // ---------- océano con oleaje ----------
  out.push(`<rect width="${WORLD_W}" height="${H}" fill="url(#sea)"/>`);
  out.push(`<rect width="${WORLD_W}" height="${H}" filter="url(#seaGrain)"/>`);

  // ---------- tierra ----------
  const coastPts: string[] = [];
  for (let y = 0; y <= H; y += 12) coastPts.push(`${coastX(y, H).toFixed(1)},${y}`);
  const landD = `M${coastPts.join(' L')} L${WORLD_W},${H} L${WORLD_W},0 Z`;
  defs.push(`<clipPath id="landClip"><path d="${landD}"/></clipPath>`);
  // agua baja y espuma junto a la costa
  out.push(`<path d="M${coastPts.join(' L')}" fill="none" stroke="#7fc0dc" stroke-width="26" stroke-opacity=".45"/>`);
  out.push(`<path d="M${coastPts.join(' L')}" fill="none" stroke="#ffffff" stroke-width="9" stroke-opacity=".55" stroke-dasharray="6 9"/>`);
  out.push(`<path d="${landD}" fill="url(#land)"/>`);
  out.push(`<rect width="${WORLD_W}" height="${H}" filter="url(#grain)" clip-path="url(#landClip)"/>`);
  out.push(`<path d="M${coastPts.join(' L')}" fill="none" stroke="#efe3bd" stroke-width="4"/>`);

  // Chiloé: isla al oeste, entre Puerto Montt y Chaitén
  const pm = paradas.find((p) => p.nombre === 'Puerto Montt');
  const ch = paradas.find((p) => p.nombre === 'Chaitén');
  if (pm && ch) {
    const y0 = yFor(pm.km) + 40;
    const y1 = yFor(ch.km) + 30;
    const isl = `M150 ${y0} q-70 ${(y1 - y0) * 0.3} -40 ${y1 - y0} q60 10 90 -30 q20 ${-(y1 - y0) * 0.6} -50 ${-(y1 - y0) + 30} z`;
    out.push(`<path d="${isl}" fill="none" stroke="#7fc0dc" stroke-width="18" stroke-opacity=".45"/><path d="${isl}" fill="${ZONE.chiloe.land}" stroke="#efe3bd" stroke-width="3"/>`);
  }

  // ---------- campos de cultivo (parcelas) y viñas ----------
  for (let y = 40; y < endY; y += 14) {
    const z = zoneAt(paradas, y);
    if (r() > z.farm) continue;
    const x = coastX(y, H) + 18 + r() * (andesX(y) - coastX(y, H) - 50);
    if (Math.abs(x - roadX(y)) < 34) continue;
    const w = 26 + r() * 46;
    const h = 16 + r() * 22;
    const c = z.fields[Math.floor(r() * z.fields.length)];
    const rot = (r() - 0.5) * 24;
    out.push(`<rect x="${(x - w / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${c}" opacity=".85" transform="rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" stroke="#00000018" stroke-width="1"/>`);
    if (z === ZONE.centro && r() < 0.35) {
      const rows = Array.from({ length: Math.floor(h / 5) }, (_, i) => `M${(x - w / 2 + 3).toFixed(1)} ${(y + 3 + i * 5).toFixed(1)} h${(w - 6).toFixed(1)}`).join(' ');
      out.push(`<path d="${rows}" stroke="#5e7a35" stroke-width="2" stroke-linecap="round" opacity=".8" transform="rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`);
    }
  }

  // ---------- ríos: bajan de la cordillera al mar ----------
  const rivers: number[] = [];
  for (let i = 0; i < paradas.length - 1; i++) {
    const a = yFor(paradas[i].km);
    const b = yFor(paradas[i + 1].km);
    if (b - a > 120) rivers.push(a + (b - a) * (0.35 + r() * 0.3));
  }
  for (const ry of rivers) {
    const pts: string[] = [];
    let y = ry;
    for (let x = andesX(ry) - 10; x > coastX(ry, H) - 6; x -= 14) {
      y += (r() - 0.45) * 12;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const d = `M${pts.join(' L')}`;
    out.push(`<path d="${d}" fill="none" stroke="#2f6f9e" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#6fb3d6" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`);
  }

  // ---------- lagos del sur ----------
  for (const p of paradas.filter((q) => q.zona === 'lagos' || q.zona === 'sur')) {
    const y = yFor(p.km) + 40 + r() * 50;
    const x = andesX(y) - 50 - r() * 30;
    const rx = 22 + r() * 18;
    const ry = 12 + r() * 10;
    out.push(`<ellipse cx="${x}" cy="${y}" rx="${rx + 4}" ry="${ry + 4}" fill="#e9dfb7"/><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#3a85b5"/><ellipse cx="${x - rx * 0.3}" cy="${y - ry * 0.3}" rx="${rx * 0.4}" ry="${ry * 0.25}" fill="#fff" opacity=".18"/>`);
  }

  // ---------- bosques: grupos de árboles con sombra ----------
  const trees: string[] = [];
  for (let y = 60; y < endY + 120; y += 9) {
    const z = zoneAt(paradas, y);
    if (r() > z.forest) continue;
    const cx = coastX(y, H) + 10 + r() * (andesX(y) - coastX(y, H) - 10);
    const n = 3 + Math.floor(r() * 7);
    for (let k = 0; k < n; k++) {
      const x = cx + (r() - 0.5) * 34;
      const ty = y + (r() - 0.5) * 22;
      if (Math.abs(x - roadX(ty)) < 22 || x < coastX(ty, H) + 6) continue;
      const c = z.trees[Math.floor(r() * z.trees.length)];
      const s = 0.7 + r() * 0.7;
      const kind = (z === ZONE.sur || z === ZONE.lagos) && r() < 0.22 ? 't-arau' : z === ZONE.patagonia ? 't-shrub' : 't-round';
      trees.push(`<use href="#${kind}" x="${(x - 12 * s).toFixed(1)}" y="${(ty - 12 * s).toFixed(1)}" width="${(24 * s).toFixed(1)}" height="${(24 * s).toFixed(1)}" color="${c}"/>`);
    }
  }
  // matorrales de la estepa patagónica
  for (let y = yFor(paradas.find((p) => p.zona === 'patagonia')?.km ?? endY) - 200; y < H - 80; y += 7) {
    const x = coastX(y, H) + 10 + r() * (WORLD_W - coastX(y, H) - 20);
    trees.push(`<use href="#t-shrub" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="10" height="10" color="${r() < 0.5 ? '#a59a5c' : '#8f8a4f'}"/>`);
  }
  trees.sort((a, b) => Number(a.match(/y="([\d.]+)"/)![1]) - Number(b.match(/y="([\d.]+)"/)![1]));
  out.push(trees.join(''));

  // ---------- pueblos y ciudades (techos vistos desde arriba) ----------
  const roofs = ['#b5523b', '#c46a4a', '#8a8f96', '#d9d2c3', '#a64434', '#e6e0d2'];
  for (const p of paradas.slice(0, -1)) {
    const y0 = yFor(p.km);
    const n = p.nombre === 'Santiago' ? 70 : 18;
    const spread = p.nombre === 'Santiago' ? 90 : 46;
    for (let k = 0; k < n; k++) {
      const y = y0 - spread * 0.6 + r() * spread * 1.2;
      const x = roadX(y) + (r() < 0.5 ? -1 : 1) * (22 + r() * spread);
      const w = 6 + r() * 10;
      const h = 6 + r() * 8;
      out.push(`<rect x="${(x + 2).toFixed(1)}" y="${(y + 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#000" opacity=".18"/><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${roofs[Math.floor(r() * roofs.length)]}" stroke="#00000030" stroke-width=".8"/>`);
    }
  }

  // ---------- cordillera de los Andes con luz y sombra ----------
  out.push(`<path d="M${Array.from({ length: Math.ceil(H / 12) + 1 }, (_, i) => `${(andesX(i * 12) - 20).toFixed(1)},${i * 12}`).join(' L')} L${WORLD_W},${H} L${WORLD_W},0 Z" fill="#7d7a8f" opacity=".55"/>`);
  const peaks: string[] = [];
  for (let y = 20; y < H - 60; y += 30) {
    for (const off of [0, 44, 88]) {
      const x = andesX(y) + off - 10 + (r() - 0.5) * 20;
      if (x > WORLD_W + 20) continue;
      const h = 40 + r() * 36 - off * 0.1;
      const w = 34 + r() * 16;
      const top = y - h / 2;
      peaks.push(
        `<path d="M${x - w} ${y + h / 2} L${x} ${top} L${x + w} ${y + h / 2} Z" fill="#6e6a86"/>` +
          `<path d="M${x - w} ${y + h / 2} L${x} ${top} L${x + w * 0.1} ${y + h / 2} Z" fill="#9893b2"/>` +
          `<path d="M${x - w * 0.34} ${top + h * 0.36} L${x} ${top} L${x + w * 0.34} ${top + h * 0.36} l-${(w * 0.17).toFixed(1)} -4 l-${(w * 0.17).toFixed(1)} 5 l-${(w * 0.17).toFixed(1)} -5 z" fill="#ffffff"/>`,
      );
    }
  }
  out.push(peaks.join(''));
  const volcano = (y: number, x: number) =>
    `<g transform="translate(${x} ${y})"><ellipse cx="6" cy="40" rx="46" ry="10" fill="#000" opacity=".2"/><path d="M-44 36 L-8 -30 h16 L44 36 Z" fill="#5f5873"/><path d="M-44 36 L-8 -30 h8 L-6 36 Z" fill="#8a84a2"/><path d="M-16 -15 L-8 -30 h16 L16 -15 l-6 4 l-5 -5 l-5 5 l-5 -5 l-6 5 z" fill="#fff"/><g class="fumarola"><circle cx="0" cy="-40" r="7" fill="#e7e3ee" opacity=".8"/><circle cx="7" cy="-52" r="9" fill="#eeeaf3" opacity=".6"/><circle cx="16" cy="-66" r="11" fill="#f3f0f7" opacity=".4"/></g></g>`;
  const vy = paradas.find((p) => p.nombre === 'Valdivia');
  if (vy) out.push(volcano(yFor(vy.km) - 40, 440));
  if (pm) out.push(volcano(yFor(pm.km) - 80, 445));

  // ---------- Ruta 5 con berma, línea central y puentes ----------
  const road: string[] = [];
  for (let y = 0; y <= endY + 10; y += 8) road.push(`${roadX(y).toFixed(1)},${y}`);
  const pathD = `M${road.join(' L')}`;
  out.push(`<path d="${pathD}" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="38" stroke-linecap="round" transform="translate(3 4)"/>`);
  out.push(`<path d="${pathD}" fill="none" stroke="#d8d3c4" stroke-width="34" stroke-linecap="round"/>`);
  out.push(`<path d="${pathD}" fill="none" stroke="#45464c" stroke-width="28" stroke-linecap="round"/>`);
  out.push(`<path d="${pathD}" fill="none" stroke="#ffffff" stroke-width="22" stroke-opacity=".12"/>`);
  out.push(`<path d="${pathD}" fill="none" stroke="#f2c230" stroke-width="2.4" stroke-dasharray="14 12"/>`);
  for (const ry of rivers) {
    const x = roadX(ry);
    out.push(`<g stroke="#9aa0a6" stroke-width="3"><line x1="${x - 18}" y1="${ry - 9}" x2="${x + 18}" y2="${ry - 9}"/><line x1="${x - 18}" y1="${ry + 9}" x2="${x + 18}" y2="${ry + 9}"/></g>`);
  }

  // ---------- Torres del Paine (abajo): lago, macizo, las tres torres y guanacos ----------
  const py = yFor(goalKm);
  out.push(`<ellipse cx="300" cy="${py + 320}" rx="240" ry="64" fill="#3fa1bd" stroke="#e9dfb7" stroke-width="5"/>`);
  out.push(`<ellipse cx="260" cy="${py + 305}" rx="90" ry="14" fill="#fff" opacity=".18"/>`);
  out.push(`<g transform="translate(300 ${py + 250})">
    <ellipse cx="10" cy="46" rx="230" ry="16" fill="#000" opacity=".18"/>
    <path d="M-210 40 L-130 -80 L-70 -10 L0 -50 L70 0 L140 -70 L220 40 Z" fill="#5e5a74"/>
    <path d="M-210 40 L-130 -80 L-110 40 Z M0 -50 L-20 40 L-60 40 Z M140 -70 L120 40 L90 40 Z" fill="#7f7a97"/>
    <path d="M-64 40 L-58 -160 L-40 -188 L-28 -160 L-24 40 Z" fill="#b9a68b"/><path d="M-64 40 L-58 -160 L-40 -188 L-44 40 Z" fill="#d6c6ad"/>
    <path d="M-18 40 L-10 -192 L4 -220 L18 -192 L24 40 Z" fill="#c4b298"/><path d="M-18 40 L-10 -192 L4 -220 L2 40 Z" fill="#e0d2bb"/>
    <path d="M30 40 L36 -148 L50 -174 L62 -148 L68 40 Z" fill="#b29f84"/><path d="M30 40 L36 -148 L50 -174 L48 40 Z" fill="#d1c1a8"/>
    <path d="M-60 -150 l8 -14 l10 12 z M-12 -182 l10 -16 l12 14 z M38 -138 l8 -14 l10 12 z" fill="#fff"/>
  </g>`);
  for (const [gx, gy] of [[150, 130], [430, 150], [470, 110], [200, 170]]) {
    out.push(`<g transform="translate(${gx} ${py + gy})"><ellipse cx="2" cy="14" rx="14" ry="3" fill="#000" opacity=".2"/><g fill="#b07a45"><ellipse cx="0" cy="0" rx="14" ry="7"/><rect x="10" y="-18" width="5" height="18" rx="2"/><circle cx="14" cy="-20" r="5"/><rect x="-10" y="4" width="3" height="12"/><rect x="7" y="4" width="3" height="12"/></g><ellipse cx="-2" cy="2" rx="9" ry="4" fill="#f0dcc0"/></g>`);
  }

  // ---------- letreros de cada parada (verdes, como los de carretera) ----------
  for (const p of paradas) {
    const y = yFor(p.km);
    const x = roadX(y);
    const left = x > 300;
    const w = 124;
    const sx = left ? x - w - 30 : x + 30;
    out.push(`<g>
      <rect x="${left ? sx + w - 4 : sx}" y="${y - 2}" width="4" height="26" fill="#7d8790"/>
      <rect x="${sx + 3}" y="${y - 31}" width="${w}" height="34" rx="4" fill="#000" opacity=".25"/>
      <rect x="${sx}" y="${y - 34}" width="${w}" height="34" rx="4" fill="#1d7240" stroke="#ffffff" stroke-width="2.5"/>
      <text x="${sx + w / 2}" y="${y - 19}" text-anchor="middle" font-family="Chivo, Arial, sans-serif" font-weight="800" font-size="13" fill="#fff">${p.nombre}</text>
      <text x="${sx + w / 2}" y="${y - 6}" text-anchor="middle" font-family="'Chivo Mono', monospace" font-weight="700" font-size="10" fill="#d6f0dc">${p.km.toLocaleString('es-CL')} km</text>
      <circle cx="${x}" cy="${y}" r="6" fill="#fff" stroke="#1d7240" stroke-width="3"/>
    </g>`);
  }

  // ---------- regla de km en el borde ----------
  for (let km = 100; km < goalKm; km += 100) {
    const y = yFor(km);
    out.push(`<line x1="${WORLD_W - 14}" y1="${y}" x2="${WORLD_W}" y2="${y}" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORLD_W} ${H}" width="${WORLD_W}" height="${H}"><defs>${defs.join('')}</defs>${out.join('')}</svg>`;
}

/** Nubes que pasan sobre el mapa (capa aparte, se mueven con CSS). */
export function cloudsSvg(goalKm: number): string {
  const H = worldH(goalKm);
  const r = rng(5);
  const c: string[] = [];
  for (let y = 120; y < H; y += 260 + r() * 200) {
    const x = r() * WORLD_W;
    const s = 0.8 + r() * 0.9;
    c.push(`<g class="cloud" style="animation-delay:-${(r() * 40).toFixed(1)}s" transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${s.toFixed(2)})">
      <g transform="translate(40 60)" fill="#000" opacity=".14" filter="url(#cblur)"><ellipse rx="54" ry="20"/><ellipse cx="-34" cy="8" rx="34" ry="15"/><ellipse cx="38" cy="6" rx="38" ry="16"/></g>
      <g fill="#fff" opacity=".86"><ellipse rx="54" ry="20"/><ellipse cx="-34" cy="8" rx="34" ry="15"/><ellipse cx="38" cy="6" rx="38" ry="16"/><ellipse cx="6" cy="-12" rx="30" ry="18"/></g>
    </g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORLD_W} ${H}" width="${WORLD_W}" height="${H}" overflow="visible"><defs><filter id="cblur"><feGaussianBlur stdDeviation="6"/></filter></defs>${c.join('')}</svg>`;
}

/**
 * La micro vista desde arriba, avanzando hacia abajo (el frente mira al sur):
 * carrocería blanca con franja roja, ventanas a los costados, aire acondicionado
 * en el techo, parabrisas con reflejo, espejos y letrero de destino.
 */
export function busSvg(): string {
  return `<svg viewBox="0 0 64 150" class="bus-svg" role="presentation">
  <defs>
    <linearGradient id="roof" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfe3e6"/><stop offset=".25" stop-color="#ffffff"/><stop offset=".75" stop-color="#f4f6f7"/><stop offset="1" stop-color="#cfd5d9"/></linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2b3a"/><stop offset="1" stop-color="#3b5a76"/></linearGradient>
  </defs>
  <g class="b-smoke"><circle cx="20" cy="-4" r="5" fill="#cfcfcf"/><circle cx="14" cy="-15" r="7" fill="#dcdcdc"/><circle cx="22" cy="-28" r="9" fill="#e9e9e9"/></g>
  <rect x="0" y="112" width="6" height="10" rx="2" fill="#1d1f22"/><rect x="58" y="112" width="6" height="10" rx="2" fill="#1d1f22"/>
  <rect x="5" y="2" width="54" height="142" rx="9" fill="url(#roof)" stroke="#2a2f35" stroke-width="2.5"/>
  <rect x="5" y="16" width="5" height="96" fill="url(#glass)"/><rect x="54" y="16" width="5" height="96" fill="url(#glass)"/>
  <rect x="5" y="60" width="5" height="2" fill="#dfe3e6"/><rect x="54" y="60" width="5" height="2" fill="#dfe3e6"/>
  <rect x="5" y="88" width="5" height="2" fill="#dfe3e6"/><rect x="54" y="88" width="5" height="2" fill="#dfe3e6"/>
  <rect x="10" y="10" width="4" height="108" fill="#d52b1e"/><rect x="50" y="10" width="4" height="108" fill="#d52b1e"/>
  <rect x="18" y="22" width="28" height="30" rx="4" fill="#c9cfd4" stroke="#9aa3ab" stroke-width="1.5"/>
  <g stroke="#9aa3ab" stroke-width="1">${[0, 1, 2, 3, 4].map((i) => `<line x1="21" y1="${26 + i * 5}" x2="43" y2="${26 + i * 5}"/>`).join('')}</g>
  <rect x="22" y="66" width="20" height="12" rx="2" fill="#e3e7ea" stroke="#9aa3ab" stroke-width="1.2"/>
  <rect x="22" y="88" width="20" height="12" rx="2" fill="#e3e7ea" stroke="#9aa3ab" stroke-width="1.2"/>
  <rect x="9" y="118" width="46" height="20" rx="5" fill="url(#glass)" stroke="#2a2f35" stroke-width="1.5"/>
  <path d="M13 121 L26 121 L19 134 L13 134 Z" fill="#fff" opacity=".22"/>
  <rect x="16" y="113" width="32" height="5" rx="1.5" fill="#1d1f22"/>
  <text x="32" y="117" text-anchor="middle" font-family="'Chivo Mono', monospace" font-weight="700" font-size="4.6" fill="#ffb020">PAINE</text>
  <rect x="14" y="3" width="36" height="4" rx="1.5" fill="#d52b1e"/>
  <circle cx="11" cy="141" r="2.4" fill="#fff8c4"/><circle cx="53" cy="141" r="2.4" fill="#fff8c4"/>
  <path class="b-lights" d="M9 144 L-2 186 L26 186 Z M55 144 L38 186 L66 186 Z" fill="#fff8c4"/>
</svg>`;
}
