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
/** El mapa se dibuja más ancho que la franja jugable: océano a la izquierda y cordillera a la derecha llenan los costados. */
export const X0 = -440;
export const FULL_W = WORLD_W - 2 * X0;
const XR = WORLD_W - X0; // borde derecho del dibujo
export const TOP = 420; // mapa arriba de Santiago (para que la micro parta bajo la tarjeta de la pregunta)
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
  // copa redonda (coihue, roble), araucaria (copa en paraguas) y lenga baja
  defs.push(`<symbol id="t-round" viewBox="-12 -12 24 24" overflow="visible"><ellipse cx="3" cy="4" rx="10" ry="8" fill="#000" opacity=".22"/><circle r="9" fill="currentColor"/></symbol>`);
  defs.push(`<symbol id="t-arau" viewBox="-12 -12 24 24" overflow="visible"><ellipse cx="3" cy="4" rx="11" ry="7" fill="#000" opacity=".22"/>${[0, 60, 120, 180, 240, 300].map((a) => `<ellipse rx="10" ry="3.2" transform="rotate(${a})" fill="currentColor"/>`).join('')}<circle r="3.5" fill="#2a4a2a"/></symbol>`);
  defs.push(`<symbol id="t-shrub" viewBox="-6 -6 12 12" overflow="visible"><ellipse cx="1.5" cy="2" rx="5" ry="3.5" fill="#000" opacity=".18"/><circle r="4.2" fill="currentColor"/></symbol>`);

  // ---------- océano con oleaje ----------
  out.push(`<rect x="${X0}" width="${FULL_W}" height="${H}" fill="url(#sea)"/>`);
  out.push(`<rect x="${X0}" width="${FULL_W}" height="${H}" filter="url(#seaGrain)"/>`);

  // ---------- tierra ----------
  const coastPts: string[] = [];
  for (let y = 0; y <= H; y += 12) coastPts.push(`${coastX(y, H).toFixed(1)},${y}`);
  const landD = `M${coastPts.join(' L')} L${XR},${H} L${XR},0 Z`;
  defs.push(`<clipPath id="landClip"><path d="${landD}"/></clipPath>`);
  // agua baja y espuma junto a la costa
  out.push(`<path d="M${coastPts.join(' L')}" fill="none" stroke="#7fc0dc" stroke-width="26" stroke-opacity=".45"/>`);
  out.push(`<path d="M${coastPts.join(' L')}" fill="none" stroke="#ffffff" stroke-width="9" stroke-opacity=".55" stroke-dasharray="6 9"/>`);
  out.push(`<path d="${landD}" fill="url(#land)"/>`);
  out.push(`<rect x="${X0}" width="${FULL_W}" height="${H}" filter="url(#grain)" clip-path="url(#landClip)"/>`);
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
    const x = coastX(y, H) + 10 + r() * (XR - coastX(y, H) - 20);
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

  // ---------- cordillera de los Andes ----------
  // Cuatro siluetas largas e irregulares que corren de norte a sur. Las del fondo
  // (más al este) son más claras y apagadas; la nieve aparece solo en algunas cumbres.
  // Se dibujan de oeste a este: cada una rellena hasta el borde y deja ver la anterior.
  const RANGES = [
    { off: 0, fill: '#6f6a85', amp: 38 },
    { off: 150, fill: '#8e89a3', amp: 46 },
    { off: 290, fill: '#aeaabd', amp: 40 },
    { off: 430, fill: '#c9c6d2', amp: 34 },
  ];
  const snow: string[] = [];
  RANGES.forEach((rg, li) => {
    const pts: string[] = [];
    const relief: string[] = [];
    // espolones: crestas que bajan hacia el valle cada 70-160 px, de largo distinto
    let next = -Infinity;
    let spurY = 0;
    let spurLen = 0;
    let spurDepth = 0;
    let tipDone = false;
    for (let y = -20; y <= H + 20; y += 10) {
      if (y >= next) {
        spurY = y;
        spurLen = 70 + r() * 90;
        spurDepth = rg.amp * (0.4 + r() * 0.9);
        next = y + spurLen;
        tipDone = false;
      }
      const t = (y - spurY) / spurLen; // 0..1 dentro del espolón
      const spur = Math.sin(Math.PI * t) ** 2 * spurDepth;
      const x = andesX(y) + rg.off - 10 + 9 * Math.sin(y / 53 + li * 1.7) - spur + (r() - 0.5) * 6;
      pts.push(`${x.toFixed(1)},${y}`);
      if (!tipDone && t >= 0.5) {
        tipDone = true;
        // cresta del espolón hacia la cumbre (al este). La ladera norte recibe el sol.
        const len = spurDepth * 1.3 + 40;
        const ex = x + len;
        const ey = y + (r() - 0.5) * 16;
        relief.push(
          `<path d="M${x.toFixed(1)} ${y} Q${(x + len * 0.35).toFixed(1)} ${(y - spurLen * 0.42).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)} Q${(x + len * 0.5).toFixed(1)} ${(y + 4).toFixed(1)} ${x.toFixed(1)} ${y} Z" fill="#fff" opacity=".09"/>` +
            `<path d="M${x.toFixed(1)} ${y} Q${(x + len * 0.5).toFixed(1)} ${(y + 4).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="2" stroke-linecap="round"/>`,
        );
        // nieve solo en algunas cumbres de las dos siluetas del fondo, más seguido hacia el sur
        if (li >= 2 && r() < 0.12 + (y / H) * 0.45) {
          const w = 9 + r() * 9;
          snow.push(`<path d="M${(ex - w).toFixed(1)} ${ey.toFixed(1)} l${(w * 0.6).toFixed(1)} ${(-w * 0.5).toFixed(1)} l${(w * 0.5).toFixed(1)} ${(w * 0.15).toFixed(1)} l${(w * 0.7).toFixed(1)} ${(-w * 0.2).toFixed(1)} l${(w * 0.4).toFixed(1)} ${(w * 0.6).toFixed(1)} l${(-w * 0.9).toFixed(1)} ${(w * 0.25).toFixed(1)} z" fill="#f4f2f6"/>`);
        }
      }
    }
    out.push(`<path d="M${pts.join(' L')} L${XR},${H + 20} L${XR},-20 Z" fill="${rg.fill}"/>`);
    out.push(relief.join(''));
  });
  out.push(snow.join(''));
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

  // ---------- cosas típicas chilenas a lo largo del viaje ----------
  const at = (n: string) => {
    const q = paradas.find((x) => x.nombre === n);
    return q ? yFor(q.km) : null;
  };
  const flag = (x: number, y: number, k = 1) =>
    `<g transform="translate(${x} ${y}) scale(${k})"><line x1="0" y1="0" x2="0" y2="-26" stroke="#6b6f74" stroke-width="2"/><g transform="translate(0 -26)"><rect width="18" height="12" fill="#d52b1e"/><rect width="18" height="6" fill="#fff"/><rect width="6" height="6" fill="#0039a6"/><path d="M3 1.4 l.7 1.7 h1.8 l-1.5 1 .6 1.7 -1.6 -1.1 -1.6 1.1 .6 -1.7 -1.5 -1 h1.8 z" fill="#fff"/></g></g>`;
  const extra: string[] = [];
  // Santiago: bandera grande y volantines
  const sy = at('Santiago');
  if (sy != null) {
    extra.push(flag(roadX(sy) + 70, sy - 40, 1.6));
    for (const [kx, ky, c] of [[200, sy - 120, '#e5483b'], [390, sy - 140, '#f2c230'], [250, sy - 90, '#0039a6']] as const) {
      extra.push(`<g class="kite"><path d="M${kx} ${ky} q30 40 ${roadX(sy) - kx} ${sy - ky + 20}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1"/><path d="M${kx} ${ky - 14} l10 14 l-10 14 l-10 -14 z" fill="${c}" stroke="#1d1c13" stroke-width="1.2"/><path d="M${kx} ${ky - 14} v28 M${kx - 10} ${ky} h20" stroke="#1d1c13" stroke-width=".8"/><path d="M${kx} ${ky + 14} q4 8 -2 14" fill="none" stroke="#1d1c13" stroke-width="1"/></g>`);
    }
  }
  // Rancagua: medialuna de rodeo
  const ry0 = at('Rancagua');
  if (ry0 != null) {
    const x = roadX(ry0) - 95;
    const y = ry0 + 40;
    extra.push(`<g transform="translate(${x} ${y})"><ellipse cx="3" cy="4" rx="38" ry="30" fill="#000" opacity=".2"/><ellipse rx="38" ry="30" fill="#8a5a2b"/><ellipse rx="31" ry="23" fill="#d09a5c"/><path d="M-31 0 a31 23 0 0 1 20 -21" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="3 3"/><rect x="24" y="-6" width="16" height="12" fill="#a86d36"/><circle cx="-6" cy="4" r="3" fill="#4a2f1a"/><circle cx="4" cy="-2" r="3" fill="#2a1a10"/><circle cx="10" cy="8" r="2.6" fill="#f2f2f2"/></g>`);
    extra.push(flag(x + 46, y - 18));
  }
  // Talca: ramada con banderitas
  const ty0 = at('Talca');
  if (ty0 != null) {
    const x = roadX(ty0) + 70;
    const y = ty0 + 70;
    extra.push(`<g transform="translate(${x} ${y})"><rect x="3" y="4" width="64" height="38" fill="#000" opacity=".2"/><rect width="64" height="38" fill="#7d8f3a"/><g stroke="#56632a" stroke-width="2">${[6, 14, 22, 30].map((yy) => `<line x1="0" y1="${yy}" x2="64" y2="${yy}"/>`).join('')}</g><path d="M-6 -6 L70 -6" stroke="#6b6f74" stroke-width="1"/>${Array.from({ length: 10 }, (_, i) => `<path d="M${-4 + i * 7.6} -6 l3.8 7 l3.8 -7 z" fill="${['#d52b1e', '#fff', '#0039a6'][i % 3]}"/>`).join('')}</g>`);
    extra.push(flag(x - 8, y + 10));
  }
  // Temuco: rukas mapuche
  const tmy = at('Temuco');
  if (tmy != null) {
    for (const [dx, dy] of [[-110, 30], [-84, 52], [-124, 64]]) {
      const x = roadX(tmy) + dx;
      const y = tmy + dy;
      extra.push(`<g transform="translate(${x} ${y})"><ellipse cx="3" cy="4" rx="15" ry="13" fill="#000" opacity=".22"/><circle r="14" fill="#b8975a"/>${Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="0" x2="${(14 * Math.cos((i * Math.PI) / 6)).toFixed(1)}" y2="${(14 * Math.sin((i * Math.PI) / 6)).toFixed(1)}" stroke="#8e7240" stroke-width="1.5"/>`).join('')}<circle r="3" fill="#5c4728"/><path d="M-4 12 h8 v4 h-8 z" fill="#3b2c18"/></g>`);
    }
  }
  // Puerto Montt: lanchas de Angelmó
  const pmy = at('Puerto Montt');
  if (pmy != null) {
    for (let i = 0; i < 6; i++) {
      const y = pmy + 10 + i * 16;
      const x = coastX(y, H) - 26 - (i % 3) * 18;
      extra.push(`<g transform="translate(${x} ${y}) rotate(${i % 2 ? 12 : -18})"><ellipse rx="11" ry="4.5" fill="${['#e5483b', '#2f6f9e', '#f2c230', '#2e8b57'][i % 4]}" stroke="#1d1c13" stroke-width="1"/><rect x="-3" y="-2.5" width="6" height="5" fill="#fff"/></g>`);
    }
  }
  // Castro: palafitos de colores e iglesia de madera
  const cy0 = at('Castro');
  if (cy0 != null) {
    const x0 = 118;
    const y0 = cy0 + 10;
    const cols = ['#e5483b', '#f2c230', '#2f8fbf', '#7aa83f', '#c46aa8', '#f08a3c'];
    for (let i = 0; i < 6; i++) {
      const x = x0 - 30 + i * 13;
      extra.push(`<g stroke="#5b4630" stroke-width="1.2">${[2, 6, 10].map((sx) => `<line x1="${x + sx}" y1="${y0 + 12}" x2="${x + sx}" y2="${y0 + 20}"/>`).join('')}</g><rect x="${x}" y="${y0}" width="12" height="13" fill="${cols[i]}" stroke="#1d1c13" stroke-width="1"/><path d="M${x} ${y0} l6 -5 l6 5 z" fill="#5b5f66"/>`);
    }
    extra.push(`<g transform="translate(${x0 - 20} ${y0 - 46})"><rect x="3" y="3" width="22" height="36" fill="#000" opacity=".2"/><rect width="22" height="36" fill="#e9d36a" stroke="#1d1c13" stroke-width="1.2"/><rect x="0" y="0" width="22" height="36" fill="none" stroke="#8a5a2b" stroke-width="1" stroke-dasharray="2 3"/><rect x="6" y="36" width="10" height="12" fill="#c9a24c" stroke="#1d1c13" stroke-width="1.2"/><path d="M6 36 l5 -6 l5 6" fill="#7a5a3a"/><path d="M11 40 v6 M8 43 h6" stroke="#fff" stroke-width="1.4"/></g>`);
    // ballena jorobada en el mar de Chiloé
    extra.push(`<g transform="translate(20 ${cy0 - 40})"><ellipse cx="0" cy="0" rx="30" ry="9" fill="#33424f"/><path d="M28 0 l16 -9 l-4 9 l4 9 z" fill="#33424f"/><ellipse cx="-6" cy="3" rx="16" ry="4" fill="#5a6e7d"/><path d="M-22 -6 q-4 -14 -10 -18 M-22 -6 q2 -15 8 -18" fill="none" stroke="#e6f3fa" stroke-width="2.4" stroke-linecap="round"/></g>`);
  }
  // Coyhaique: huemul
  const coy = at('Coyhaique');
  if (coy != null) {
    const x = roadX(coy) + 90;
    const y = coy + 60;
    extra.push(`<g transform="translate(${x} ${y})"><ellipse cx="2" cy="16" rx="14" ry="3" fill="#000" opacity=".22"/><g fill="#8a6a45"><ellipse rx="13" ry="6"/><rect x="9" y="-14" width="4" height="12" rx="2"/><ellipse cx="13" cy="-15" rx="5" ry="3.5"/><rect x="-9" y="4" width="2.6" height="11"/><rect x="6" y="4" width="2.6" height="11"/></g><path d="M12 -18 l-3 -8 m3 8 l3 -9 m-6 1 l-3 -3 m9 2 l3 -3" stroke="#5a4028" stroke-width="1.4" fill="none"/><ellipse cx="14" cy="-13" rx="2" ry="1.4" fill="#2a1d12"/></g>`);
  }
  // Patagonia: estancia con ovejas
  const coch = at('Cochrane');
  if (coch != null) {
    const y = coch + 220;
    const x = roadX(y) + 80;
    extra.push(`<g transform="translate(${x} ${y})"><rect x="3" y="3" width="34" height="22" fill="#000" opacity=".2"/><rect width="34" height="22" fill="#efe9dc" stroke="#1d1c13" stroke-width="1"/><path d="M-3 0 h40 l-6 -10 h-28 z" fill="#b5523b" stroke="#1d1c13" stroke-width="1"/></g>`);
    for (let i = 0; i < 16; i++) {
      const sx = x - 60 + r() * 120;
      const sy = y + 34 + r() * 60;
      extra.push(`<g transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)})"><ellipse cx="1" cy="2" rx="5" ry="3" fill="#000" opacity=".18"/><ellipse rx="5" ry="3.6" fill="#fbfaf6"/><circle cx="5" cy="-1" r="1.8" fill="#2a2a2a"/></g>`);
    }
  }
  // Banderas en cada pueblo
  for (const q of paradas.slice(1, -1)) {
    const y = yFor(q.km);
    extra.push(flag(roadX(y) + (roadX(y) > 300 ? -40 : 40), y + 34, 0.9));
  }
  // Barcos y botes en el océano (también en los costados anchos)
  for (let y = 300; y < H - 200; y += 220 + r() * 200) {
    const x = X0 + 40 + r() * (coastX(y, H) - X0 - 120);
    if (r() < 0.35) {
      extra.push(`<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${(r() * 30 - 15).toFixed(0)})"><path d="M-34 -9 h56 l12 9 l-12 9 h-56 z" fill="#b33a2e" stroke="#1d1c13" stroke-width="1.2"/>${[0, 1, 2, 3].map((i) => `<rect x="${-28 + i * 12}" y="-6" width="10" height="12" fill="${['#2f6f9e', '#f2c230', '#7aa83f', '#e5e5e5'][i]}"/>`).join('')}<rect x="14" y="-6" width="8" height="12" fill="#fff"/><path d="M-34 0 h-30" stroke="#fff" stroke-opacity=".5" stroke-width="5" stroke-linecap="round"/></g>`);
    } else {
      extra.push(`<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${(r() * 60 - 30).toFixed(0)})"><ellipse rx="9" ry="3.6" fill="#f2efe6" stroke="#1d1c13" stroke-width="1"/><path d="M-1 -1 l0 -10 l7 8 z" fill="#fff" stroke="#1d1c13" stroke-width=".8"/><path d="M-9 0 h-14" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/></g>`);
    }
  }
  // Camiones y autos en la pista contraria (van al norte)
  const vcols = ['#e5483b', '#2f6f9e', '#f2f2f2', '#2e8b57', '#f2c230', '#6b6f74'];
  for (let y = TOP + 160; y < endY - 40; y += 150 + r() * 180) {
    const x = roadX(y) - 7;
    const truck = r() < 0.4;
    const c = vcols[Math.floor(r() * vcols.length)];
    extra.push(
      truck
        ? `<g transform="translate(${x.toFixed(1)} ${y.toFixed(0)})"><rect x="-5" y="-24" width="10" height="34" rx="1.5" fill="#e6e1d6" stroke="#1d1c13" stroke-width="1"/><rect x="-5" y="-31" width="10" height="7" rx="2" fill="${c}" stroke="#1d1c13" stroke-width="1"/></g>`
        : `<g transform="translate(${x.toFixed(1)} ${y.toFixed(0)})"><rect x="-4" y="-8" width="8" height="15" rx="3" fill="${c}" stroke="#1d1c13" stroke-width="1"/><rect x="-3" y="-6" width="6" height="3" rx="1" fill="#3b5a76"/></g>`,
    );
  }
  out.push(extra.join(''));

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

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${X0} 0 ${FULL_W} ${H}" width="${FULL_W}" height="${H}"><defs>${defs.join('')}</defs>${out.join('')}</svg>`;
}

/**
 * Nubes y cóndores que pasan sobre el mapa. Cada uno es un elemento aparte que CSS
 * mueve con `transform`: así el navegador los desplaza sin repintar nada. (Animarlos
 * dentro de un solo SVG del alto del mapa obligaba a repintarlo entero en cada cuadro
 * y la micro bajaba a tirones.)
 */
export function cloudsHtml(goalKm: number): string {
  const H = worldH(goalKm);
  const r = rng(5);
  const c: string[] = ['<svg width="0" height="0" style="position:absolute"><filter id="cblur"><feGaussianBlur stdDeviation="6"/></filter></svg>'];
  const CLOUD = '<ellipse rx="54" ry="20"/><ellipse cx="-34" cy="8" rx="34" ry="15"/><ellipse cx="38" cy="6" rx="38" ry="16"/>';
  for (let y = 120; y < H; y += 150 + r() * 140) {
    const x = X0 + r() * FULL_W;
    const s = 0.8 + r() * 0.9;
    // caja del dibujo: x −80..150, y −40..110 (incluye la sombra corrida)
    c.push(`<div class="cloud" style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;animation-delay:-${(r() * 40).toFixed(1)}s">
      <svg viewBox="-80 -40 230 150" width="${(230 * s).toFixed(0)}" height="${(150 * s).toFixed(0)}" style="left:${(-80 * s).toFixed(0)}px;top:${(-40 * s).toFixed(0)}px">
      <g transform="translate(40 60)" fill="#000" opacity=".14" filter="url(#cblur)">${CLOUD}</g>
      <g fill="#fff" opacity=".86">${CLOUD}<ellipse cx="6" cy="-12" rx="30" ry="18"/></g></svg>
    </div>`);
  }
  const WING = 'M0 0 q-28 -16 -58 -4 q24 0 36 10 q-8 2 -12 6 q10 -2 20 2 l14 4 l14 -4 q10 -4 20 -2 q-4 -4 -12 -6 q12 -10 36 -10 q-30 -12 -58 4 z';
  for (let y = 500; y < H - 300; y += 600 + r() * 400) {
    const x = X0 + 200 + r() * (FULL_W - 400);
    // caja del dibujo: x −70..100, y −30..70
    c.push(`<div class="condor" style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;animation-delay:-${(r() * 20).toFixed(1)}s">
      <svg viewBox="-70 -30 170 100" width="170" height="100" style="left:-70px;top:-30px">
      <path transform="translate(26 40)" d="${WING}" fill="#000" opacity=".16" filter="url(#cblur)"/>
      <path d="${WING}" fill="#22232a"/>
      <path d="M-4 2 h8 v5 h-8 z" fill="#f4f1ea"/>
      <path d="M-50 -6 q8 2 14 8 M50 -6 q-8 2 -14 8" stroke="#f4f1ea" stroke-width="2" fill="none" opacity=".8"/></svg>
    </div>`);
  }
  return c.join('');
}

/**
 * La micro vista desde arriba, avanzando hacia abajo (el frente mira al sur):
 * carrocería blanca con franja roja, ventanas a los costados, aire acondicionado
 * en el techo, parabrisas con reflejo, espejos y letrero de destino.
 */
export function busSvg(): string {
  // El humo va fuera del SVG: como elementos HTML, el navegador lo anima sin repintar la micro
  const puff = (x: number, y: number, r: number, c: string) =>
    `<i style="left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r}px;background:${c}"></i>`;
  return `<span class="b-smoke">${puff(20, -4, 5, '#cfcfcf')}${puff(14, -15, 7, '#dcdcdc')}${puff(22, -28, 9, '#e9e9e9')}</span><svg viewBox="0 0 64 150" class="bus-svg" role="presentation">
  <defs>
    <linearGradient id="roof" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfe3e6"/><stop offset=".25" stop-color="#ffffff"/><stop offset=".75" stop-color="#f4f6f7"/><stop offset="1" stop-color="#cfd5d9"/></linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2b3a"/><stop offset="1" stop-color="#3b5a76"/></linearGradient>
  </defs>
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
