// Logo von „Tops“: Blick auf die Doppel 20 oben am Board, ein Dart steckt drin
const RED = '#d42b22', RED2 = '#ec4a3f', GREEN = '#1d9c57', CREAM = '#f2e7ca', BG = '#0e0f0d';
const CX = 256, CY = 780;
const P = (r, a) => { const t = (a - 90) * Math.PI / 180; return [(CX + r * Math.cos(t)).toFixed(1), (CY + r * Math.sin(t)).toFixed(1)]; };
function seg(r1, r2, a1, a2, fill, extra = '') {
  const [x1, y1] = P(r2, a1), [x2, y2] = P(r2, a2), [x3, y3] = P(r1, a2), [x4, y4] = P(r1, a1);
  return `<path d="M${x1} ${y1}A${r2} ${r2} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r1} ${r1} 0 0 0 ${x4} ${y4}Z" fill="${fill}" ${extra}/>`;
}

// Ganzes Symbol als SVG; id macht die Verläufe eindeutig, wenn es mehrmals auf der Seite steht
export function logoSVG(id = 'tops') {
  const ro = 590, ri = 518, si = 330;
  let s = `<defs><radialGradient id="${id}-bg" cx="50%" cy="34%" r="58%"><stop offset="0" stop-color="#272a22"/><stop offset="1" stop-color="${BG}"/></radialGradient>
    <filter id="${id}-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    <rect width="512" height="512" fill="url(#${id}-bg)"/>`;
  for (let k = -3; k <= 3; k++) {
    const a1 = k * 18 - 9, a2 = a1 + 18, light = Math.abs(k) % 2 === 1;
    s += seg(si, ri, a1, a2, light ? '#d6c9a6' : '#1c1e1a');
    if (k !== 0) s += seg(ri, ro, a1, a2, light ? GREEN : RED, 'opacity=".92"');
  }
  s += seg(ri, ro, -9, 9, RED2, `filter="url(#${id}-glow)"`);
  for (let k = -4; k <= 4; k++) {
    const a = k * 18 - 9, [x1, y1] = P(si, a), [x2, y2] = P(ro, a);
    s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#bdb39a" stroke-width="4"/>`;
  }
  for (const r of [ro, ri]) s += `<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="#bdb39a" stroke-width="4"/>`;
  s += `<text x="256" y="168" text-anchor="middle" font-family="'Barlow Condensed', 'Arial Narrow', sans-serif" font-weight="700" font-size="92" fill="${CREAM}">20</text>`;
  s += `<g transform="translate(262 226) rotate(28)">
    <path d="M0 0 L-5 34 L5 34 Z" fill="#cfc8b6"/>
    <rect x="-13" y="32" width="26" height="92" rx="9" fill="${CREAM}"/>
    <path d="M-13 52h26M-13 64h26M-13 76h26M-13 88h26" stroke="#9e967f" stroke-width="3"/>
    <rect x="-5" y="122" width="10" height="44" rx="4" fill="#3a3d36"/>
    <path d="M0 150 L-34 214 L0 200 L34 214 Z" fill="${GREEN}"/>
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${s}</svg>`;
}

// Kleines Symbol mit runden Ecken, z. B. für die Kopfzeile
export const LOGO_MARK = `<span class="logo-mark" aria-hidden="true">${logoSVG('tops-hd')}</span>`;
