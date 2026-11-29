// Stilisierte Ziel-Grafiken (Grün mit Fahne, Fairway-Korridor, Loch, Lag-Zone) + 1-Tap-Klassifikation.
import { TARGETS } from './data.js';

const flag = (x, y) => `
  <g class="tg-flag">
    <ellipse cx="${x}" cy="${y + 1}" rx="7" ry="3" fill="rgba(0,0,0,.35)"/>
    <line x1="${x}" y1="${y}" x2="${x}" y2="${y - 46}" stroke="#F7F5EE" stroke-width="2.2"/>
    <path d="M${x} ${y - 46} l20 7 -20 7z" fill="#D4AF37"/>
  </g>`;

const cup = `<circle cx="150" cy="150" r="8" fill="#0d1a14" stroke="#F7F5EE" stroke-width="1.5"/>`;

function background(type) {
  const r = TARGETS[type].r;
  const stripes = Array.from({ length: 6 }, (_, i) => `<rect x="0" y="${i * 50}" width="300" height="25" fill="rgba(255,255,255,.04)"/>`).join('');
  switch (type) {
    case 'fairway':
      return `<rect width="300" height="300" fill="var(--rough)"/>
        <rect x="${150 - r}" y="0" width="${r * 2}" height="300" fill="var(--fairway)"/>
        ${stripes}
        <path d="M150 0V300" stroke="var(--line)" stroke-width="1.5" stroke-dasharray="6 8"/>
        <path d="M${150 - r} 0V300M${150 + r} 0V300" stroke="#D4AF37" stroke-width="2" stroke-dasharray="4 6"/>`;
    case 'hole':
    case 'lag':
      return `<rect width="300" height="300" fill="var(--putting)"/>
        <g fill="none" stroke="rgba(255,255,255,.12)" stroke-width="1.2">
          <ellipse cx="160" cy="140" rx="130" ry="110"/><ellipse cx="158" cy="144" rx="95" ry="80"/><ellipse cx="155" cy="148" rx="60" ry="52"/>
        </g>
        <circle cx="150" cy="150" r="${r}" fill="rgba(255,255,255,.1)" stroke="#D4AF37" stroke-width="2" stroke-dasharray="5 5"/>
        ${cup}${type === 'hole' ? '' : flag(150, 150)}`;
    default:
      return `<rect width="300" height="300" fill="var(--rough)"/>${stripes}
        <ellipse cx="150" cy="150" rx="122" ry="108" fill="var(--fairway)"/>
        <ellipse cx="152" cy="148" rx="98" ry="86" fill="var(--putting)"/>
        <circle cx="150" cy="150" r="${r}" fill="rgba(255,255,255,.1)" stroke="#D4AF37" stroke-width="2" stroke-dasharray="5 5"/>
        ${flag(150, 150)}`;
  }
}

function labels(type) {
  const t = (x, y, s, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}" class="tg-label">${s}</text>`;
  if (type === 'fairway') return t(22, 155, 'Links', 'start') + t(278, 155, 'Rechts', 'end') + t(150, 20, 'Ziel-Fenster');
  return t(150, 20, 'Lang') + t(150, 290, 'Kurz') + t(14, 155, 'Links', 'start') + t(286, 155, 'Rechts', 'end');
}

export function targetSvg(type, shots = [], { interactive = false, highlightLast = false, label = 'Zielgrafik', slice = false } = {}) {
  const dots = shots.map((s, i) => {
    const last = highlightLast && i === shots.length - 1;
    return `<circle cx="${150 + s.x * 150}" cy="${150 + s.y * 150}" r="${last ? 8 : 6}" class="dot ${s.result === 'hit' ? 'dot-hit' : 'dot-miss'}${last ? ' dot-last' : ''}"/>`;
  }).join('');
  return `<svg viewBox="0 0 300 300"${slice ? ' preserveAspectRatio="xMidYMid slice"' : ''} class="target${interactive ? ' is-interactive' : ''}" data-target="${type}"
    ${interactive ? 'role="button" tabindex="0"' : 'role="img"'} aria-label="${label}">
    ${background(type)}${labels(type)}<g class="dots">${dots}</g></svg>`;
}

/** x, y ∈ [-1, 1] relativ zur Zielmitte; y < 0 = über das Ziel hinaus (lang). */
export function classify(type, x, y) {
  const r = TARGETS[type].r / 150;
  if (type === 'fairway') return Math.abs(x) <= r ? 'hit' : x < 0 ? 'left' : 'right';
  if (Math.hypot(x, y) <= r) return 'hit';
  return Math.abs(y) >= Math.abs(x) ? (y < 0 ? 'long' : 'short') : x < 0 ? 'left' : 'right';
}

const clamp = (v) => Math.max(-0.94, Math.min(0.94, v));

/** Zufälliger, plausibler Punkt für einen per 1-Tap-Knopf geloggten Schlag. */
export function zonePoint(type, result) {
  const r = TARGETS[type].r / 150;
  const j = () => Math.random() - 0.5;
  const out = () => r + 0.07 + Math.random() * 0.3;
  if (type === 'fairway') {
    if (result === 'hit') return { x: j() * r * 1.6, y: clamp(j() * 1.4) };
    return { x: clamp((result === 'left' ? -1 : 1) * out()), y: clamp(j() * 1.4) };
  }
  switch (result) {
    case 'hit': {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r * 0.8;
      return { x: Math.cos(a) * d, y: Math.sin(a) * d };
    }
    case 'long': return { x: clamp(j() * r * 1.5), y: clamp(-out()) };
    case 'short': return { x: clamp(j() * r * 1.5), y: clamp(out()) };
    case 'left': return { x: clamp(-out()), y: clamp(j() * r * 1.5) };
    default: return { x: clamp(out()), y: clamp(j() * r * 1.5) };
  }
}
