/**
 * Ilustraciones de Completo XL (SVG propio, sin imágenes externas).
 * El tío de la fuente de soda está armado por partes para animarlo con CSS:
 * respira, pestañea, se inclina a morder, mastica, se desanima y celebra.
 */

const SKIN = '#f2c49b';
const SKIN_D = '#dfa57a';
const HAIR = '#3b2a20';
const SHIRT = '#d52b1e';
const SHIRT_D = '#a91f15';
const PANTS = '#1f3a93';
const INK = '#2a211b';

export function tioSvg(): string {
  return `<svg viewBox="0 0 220 280" class="tio-svg" role="presentation">
  <defs>
    <radialGradient id="belly" cx="0.42" cy="0.38" r="0.7">
      <stop offset="0" stop-color="#ef4a3c"/><stop offset="0.7" stop-color="${SHIRT}"/><stop offset="1" stop-color="${SHIRT_D}"/>
    </radialGradient>
    <radialGradient id="face" cx="0.45" cy="0.35" r="0.75">
      <stop offset="0" stop-color="#f8d3ad"/><stop offset="0.75" stop-color="${SKIN}"/><stop offset="1" stop-color="${SKIN_D}"/>
    </radialGradient>
  </defs>
  <g class="t-all">
    <!-- piso de la barra -->
    <g class="t-stool">
      <rect x="92" y="236" width="10" height="44" fill="#9aa3aa" stroke="${INK}" stroke-width="2"/>
      <ellipse cx="97" cy="279" rx="30" ry="4" fill="#6f7a82"/>
      <ellipse cx="97" cy="232" rx="48" ry="11" fill="#c6362b" stroke="${INK}" stroke-width="3"/>
    </g>
    <g class="t-body">
      <!-- piernas: sentado, rodillas hacia la barra -->
      <path d="M84 206 q30 -8 70 4 q14 4 12 18 l-4 34 q-1 8 -10 8 h-6 q-8 0 -8 -8 l2 -24 q-30 0 -54 -4 z" fill="${PANTS}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
      <ellipse cx="152" cy="271" rx="18" ry="8" fill="#1c1612"/>
      <!-- brazo de atrás -->
      <g class="t-arm-back">
        <path d="M52 132 q-20 30 -10 64 q4 10 16 6 q-6 -30 10 -58 z" fill="${SHIRT_D}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="50" cy="200" r="11" fill="${SKIN}" stroke="${INK}" stroke-width="2.5"/>
      </g>
      <!-- guata (camiseta roja) -->
      <ellipse class="t-belly" cx="104" cy="166" rx="72" ry="66" fill="url(#belly)" stroke="${INK}" stroke-width="3.5"/>
      <path d="M58 150 q46 26 94 2" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="10" stroke-linecap="round"/>
      <ellipse cx="80" cy="138" rx="16" ry="22" fill="#ffffff" opacity="0.12"/>
      <!-- servilleta al cuello -->
      <path d="M92 104 h40 l-20 44 z" fill="#fffdf6" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M98 112 l14 30 M126 112 l-14 30" stroke="#d9d2c0" stroke-width="1.5"/>
      <!-- cabeza -->
      <g class="t-head">
        <ellipse cx="112" cy="108" rx="30" ry="12" fill="${SKIN_D}" stroke="${INK}" stroke-width="3"/>
        <circle cx="74" cy="74" r="10" fill="${SKIN}" stroke="${INK}" stroke-width="3"/>
        <circle cx="112" cy="70" r="42" fill="url(#face)" stroke="${INK}" stroke-width="3.5"/>
        <!-- pelo: pelado arriba, chasquilla a los lados -->
        <path d="M72 66 q-4 -30 20 -40 q-14 14 -10 40 z" fill="${HAIR}"/>
        <path d="M78 52 q6 -20 26 -24" fill="none" stroke="${HAIR}" stroke-width="5" stroke-linecap="round"/>
        <ellipse cx="116" cy="38" rx="14" ry="6" fill="#ffffff" opacity="0.5"/>
        <!-- cejas -->
        <g class="t-brows">
          <path d="M98 50 q9 -6 18 -1" fill="none" stroke="${HAIR}" stroke-width="6" stroke-linecap="round"/>
          <path d="M124 49 q9 -5 17 1" fill="none" stroke="${HAIR}" stroke-width="6" stroke-linecap="round"/>
        </g>
        <!-- ojos -->
        <g class="t-eyes">
          <ellipse cx="108" cy="62" rx="7" ry="8" fill="#fff" stroke="${INK}" stroke-width="2"/>
          <ellipse cx="132" cy="62" rx="7" ry="8" fill="#fff" stroke="${INK}" stroke-width="2"/>
          <circle class="t-pupil" cx="111" cy="63" r="3.6" fill="${INK}"/>
          <circle class="t-pupil" cx="135" cy="63" r="3.6" fill="${INK}"/>
          <circle cx="112" cy="61.5" r="1.1" fill="#fff"/>
          <circle cx="136" cy="61.5" r="1.1" fill="#fff"/>
        </g>
        <g class="t-lids">
          <rect x="100" y="53" width="16" height="18" rx="6" fill="${SKIN}" stroke="${INK}" stroke-width="2"/>
          <rect x="124" y="53" width="16" height="18" rx="6" fill="${SKIN}" stroke="${INK}" stroke-width="2"/>
        </g>
        <!-- mejillas -->
        <g class="t-cheeks">
          <circle cx="98" cy="84" r="8" fill="#e8846b" opacity="0.55"/>
          <circle cx="146" cy="82" r="7" fill="#e8846b" opacity="0.55"/>
        </g>
        <!-- nariz y bigote -->
        <ellipse cx="141" cy="74" rx="8" ry="7" fill="#eaa27c" stroke="${INK}" stroke-width="2.5"/>
        <!-- boca -->
        <path class="t-mouth-c" d="M122 95 q11 9 24 -1" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
        <g class="t-mouth-o">
          <ellipse cx="135" cy="96" rx="11" ry="9" fill="#5a1d14" stroke="${INK}" stroke-width="2.5"/>
          <ellipse cx="135" cy="101" rx="6" ry="3.5" fill="#e0675c"/>
        </g>
        <path class="t-stache" d="M118 88 q8 -8 18 -4 q10 -4 18 4 q-6 6 -14 2 q-4 4 -8 0 q-8 4 -14 -2 z" fill="${HAIR}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
        <!-- gota de sudor (cuando se acaba el tiempo) -->
        <path class="t-sweat" d="M86 40 q-6 10 0 14 q6 -4 0 -14 z" fill="#8fd3ff" stroke="${INK}" stroke-width="1.5"/>
      </g>
      <!-- brazo de adelante (el que agarra el completo) -->
      <g class="t-arm-front">
        <path d="M150 128 q30 18 28 56 q-2 10 -14 8 q0 -30 -24 -48 z" fill="${SHIRT}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="168" cy="194" r="12" fill="${SKIN}" stroke="${INK}" stroke-width="2.5"/>
        <path d="M160 190 q8 -4 16 0" fill="none" stroke="${INK}" stroke-width="1.5"/>
      </g>
    </g>
    <!-- migas que saltan al morder -->
    <g class="t-crumbs">
      <circle cx="160" cy="98" r="3" fill="#d79a52"/><circle cx="168" cy="104" r="2.5" fill="#e5483b"/>
      <circle cx="156" cy="108" r="2.5" fill="#7aa83f"/><circle cx="172" cy="94" r="2" fill="#d79a52"/>
      <circle cx="164" cy="112" r="2" fill="#fffaf0"/>
    </g>
  </g>
</svg>`;
}

/** Cordillera de los Andes nevada al fondo: sus cumbres marcan la meta (500 m). */
export function andesSvg(): string {
  return `<svg viewBox="0 0 900 910" preserveAspectRatio="none">
  <path d="M0 910 L0 520 L70 430 L120 470 L190 300 L250 380 L330 160 L400 260 L470 60 L540 190 L600 0 L680 170 L740 110 L820 280 L900 220 L900 910 Z" fill="#8f8cb8"/>
  <path d="M0 910 L0 640 L90 560 L170 610 L260 470 L360 560 L460 420 L560 520 L660 380 L770 500 L900 430 L900 910 Z" fill="#7a78a6"/>
  <path d="M190 300 L215 335 L200 330 L188 350 L172 330 Z M330 160 L360 214 L342 206 L328 230 L310 205 Z M470 60 L505 125 L486 116 L470 146 L450 116 L436 118 Z M600 0 L640 85 L618 76 L600 110 L582 80 L560 88 Z M740 110 L768 158 L750 152 L738 172 L722 150 Z" fill="#fbfbff"/>
</svg>`;
}

/** Cerro con la Virgen en la cumbre (silueta). */
export function cerroSvg(): string {
  return `<svg viewBox="0 0 420 400" preserveAspectRatio="none">
  <path d="M0 400 L0 250 Q90 150 170 90 Q200 66 230 80 Q300 130 420 300 L420 400 Z" fill="#7d8f5f"/>
  <path d="M0 400 L0 300 Q100 230 200 220 Q300 230 420 330 L420 400 Z" fill="#6b7c50"/>
  <rect x="190" y="58" width="22" height="26" fill="#e9e4d8"/>
  <path d="M201 12 q8 0 8 9 l5 37 h-26 l5 -37 q0 -9 8 -9 z" fill="#fbf8f0"/>
  <circle cx="201" cy="10" r="6" fill="#fbf8f0"/>
</svg>`;
}

/** Edificios genéricos de Santiago, con ventanas encendidas al atardecer. */
export function citySvg(): string {
  const b: string[] = [];
  const blocks: [number, number, number, string][] = [
    [0, 60, 150, '#c9b6a2'], [62, 46, 210, '#b9a894'], [110, 70, 170, '#d4c3b0'], [182, 40, 250, '#a99a8a'],
    [224, 64, 190, '#c4b19c'], [560, 60, 230, '#b6a592'], [622, 50, 300, '#a6998c'], [774, 56, 260, '#bcaa96'], [832, 68, 180, '#cdbba7'],
  ];
  for (const [x, w, h, c] of blocks) {
    b.push(`<rect x="${x}" y="${440 - h}" width="${w}" height="${h}" fill="${c}"/>`);
    for (let yy = 440 - h + 14; yy < 430; yy += 22)
      for (let xx = x + 8; xx < x + w - 8; xx += 14) b.push(`<rect x="${xx}" y="${yy}" width="6" height="9" fill="${(xx + yy) % 3 ? '#ffe3a3' : '#8f8172'}" opacity="0.85"/>`);
  }
  // torre de vidrio alta (genérica) y una torre con antena
  b.push(`<path d="M676 440 L680 70 L712 40 L744 70 L748 440 Z" fill="#8ea3b8"/><path d="M712 40 L712 440" stroke="#b9c9d8" stroke-width="3"/>`);
  for (let y = 90; y < 440; y += 26) b.push(`<path d="M682 ${y} L746 ${y}" stroke="#a9bccd" stroke-width="2"/>`);
  b.push(`<rect x="470" y="180" width="70" height="260" fill="#9f9488"/><rect x="500" y="120" width="10" height="60" fill="#9f9488"/><rect x="503" y="80" width="4" height="40" fill="#6d6259"/>`);
  return `<svg viewBox="0 0 900 440" preserveAspectRatio="none">${b.join('')}</svg>`;
}

/** Nubes y un cóndor allá arriba. */
export function cloudsSvg(): string {
  const cloud = (x: number, y: number, s: number) =>
    `<g transform="translate(${x} ${y}) scale(${s})" fill="#fffaf2" opacity="0.92"><ellipse cx="0" cy="0" rx="46" ry="18"/><ellipse cx="-30" cy="6" rx="30" ry="14"/><ellipse cx="34" cy="6" rx="34" ry="14"/><ellipse cx="6" cy="-12" rx="26" ry="16"/></g>`;
  return `<svg viewBox="0 0 900 500" preserveAspectRatio="none">
  ${cloud(120, 380, 1.1)}${cloud(760, 300, 1.3)}${cloud(420, 200, 0.9)}${cloud(640, 460, 0.8)}
  <path class="condor" d="M300 90 q-40 -26 -80 -6 q30 -2 50 12 q-10 2 -16 8 q14 -2 26 2 l20 4 l20 -4 q12 -4 26 -2 q-6 -6 -16 -8 q20 -14 50 -12 q-40 -20 -80 6 z" fill="#2b2b33"/>
  <path d="M296 92 h8 v6 h-8 z" fill="#fffaf2"/>
</svg>`;
}
