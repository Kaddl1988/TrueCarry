// Shot-Tracer – Vorschau auf Phase 2: TV-Tracer-Linie, Flugkurven-Typen, Kamera-Ausrichtungshilfe.
import { icon } from '../ui.js';

const SHAPES = [
  { id: 'straight', label: 'Gerade', d: 'M200 392 C 200 170, 203 70, 206 182', start: 'Zentral', curve: 'Keine', height: 'Mittel' },
  { id: 'draw', label: 'Draw', d: 'M200 392 C 222 170, 214 62, 172 184', start: 'Leicht rechts', curve: 'Rechts → links', height: 'Mittel' },
  { id: 'fade', label: 'Fade', d: 'M200 392 C 178 170, 186 62, 230 184', start: 'Leicht links', curve: 'Links → rechts', height: 'Hoch' },
  { id: 'push', label: 'Push', d: 'M200 392 C 222 180, 240 76, 252 184', start: 'Rechts', curve: 'Keine', height: 'Mittel' },
  { id: 'pull', label: 'Pull', d: 'M200 392 C 178 180, 160 76, 148 184', start: 'Links', curve: 'Keine', height: 'Mittel' },
  { id: 'slice', label: 'Slice', d: 'M200 392 C 186 170, 200 66, 300 196', start: 'Leicht links', curve: 'Stark nach rechts', height: 'Hoch' },
  { id: 'hook', label: 'Hook', d: 'M200 392 C 214 180, 196 80, 100 196', start: 'Leicht rechts', curve: 'Stark nach links', height: 'Flach' },
];

let current = 'draw';
let stream = null;

function scene(shape) {
  return `
  <svg viewBox="0 0 400 400" class="tracer-scene" role="img" aria-label="Simulierte Tracer-Linie: ${shape.label}">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0E2A20"/><stop offset=".55" stop-color="#2B5A44"/><stop offset="1" stop-color="#6E8F6A"/></linearGradient>
      <linearGradient id="turf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3F7A45"/><stop offset="1" stop-color="#1F4A2B"/></linearGradient>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
    </defs>
    <rect width="400" height="200" fill="url(#sky)"/>
    <path d="M0 190 Q 60 172 120 182 T 250 176 T 400 184 V200 H0z" fill="#21422F"/>
    <rect y="196" width="400" height="204" fill="url(#turf)"/>
    <path d="M150 400 L192 196 H208 L250 400z" fill="rgba(255,255,255,.05)"/>
    ${[150, 175, 205, 240].map((y, i) => `<line x1="${120 - i * 30}" y1="${y + 60}" x2="${280 + i * 30}" y2="${y + 60}" stroke="rgba(255,255,255,.06)"/>`).join('')}
    <g opacity=".85"><line x1="206" y1="198" x2="206" y2="178" stroke="#F7F5EE" stroke-width="1.2"/><path d="M206 178 l9 3 -9 3z" fill="#D4AF37"/></g>
    <path id="tr-glow" d="${shape.d}" class="tr-glow" filter="url(#glow)"/>
    <path id="tr-line" d="${shape.d}" class="tr-line"/>
    <g id="tr-apex" class="tr-marker"><circle r="4"/><text y="-10" text-anchor="middle">Apex</text></g>
    <g id="tr-land" class="tr-marker"><circle r="5"/><ellipse rx="14" ry="4" class="tr-land-ring"/></g>
    <circle cx="200" cy="392" r="5" fill="#fff"/>
  </svg>`;
}

function animate(root) {
  const line = root.querySelector('#tr-line');
  const glow = root.querySelector('#tr-glow');
  if (!line) return;
  const len = line.getTotalLength();
  let apex = { x: 0, y: Infinity };
  for (let i = 0; i <= 60; i++) {
    const p = line.getPointAtLength((len * i) / 60);
    if (p.y < apex.y) apex = p;
  }
  const end = line.getPointAtLength(len);
  root.querySelector('#tr-apex').setAttribute('transform', `translate(${apex.x} ${apex.y})`);
  root.querySelector('#tr-land').setAttribute('transform', `translate(${end.x} ${end.y})`);
  for (const el of [line, glow]) {
    el.style.strokeDasharray = len;
    el.style.strokeDashoffset = len;
    el.getBoundingClientRect();
    el.style.transition = 'stroke-dashoffset 2.2s cubic-bezier(.25,.6,.35,1)';
    el.style.strokeDashoffset = 0;
  }
  root.querySelectorAll('.tr-marker').forEach((m) => { m.classList.remove('is-in'); setTimeout(() => m.classList.add('is-in'), 1900); });
}

function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

export function render(root) {
  const draw = () => {
    const shape = SHAPES.find((s) => s.id === current);
    root.innerHTML = `
      <header class="page-head">
        <p class="eyebrow">Shot-Tracer <span class="badge badge-gold">Phase 2</span></p>
        <h1>Ballflug sichtbar machen</h1>
        <p class="lead">Der Kamera-Shot-Tracer verfolgt deinen Ball ohne Radar-Box und zeichnet die Flugbahn wie im TV ein. Hier eine Vorschau der Tracer-Darstellung.</p>
      </header>
      <div class="grid-2 tracer-grid">
        <section class="card tracer-card">
          <div class="tracer-stage">${scene(shape)}
            <div class="tracer-hud">
              <span>${icon('tracer', 14)} ${shape.label}</span>
              <button class="hud-btn" data-action="replay" aria-label="Erneut abspielen">${icon('undo', 16)} Replay</button>
            </div>
          </div>
          <div class="chips shape-chips" role="group" aria-label="Flugkurve wählen">
            ${SHAPES.map((s) => `<button class="chip${s.id === current ? ' is-active' : ''}" data-shape="${s.id}" aria-pressed="${s.id === current}">${s.label}</button>`).join('')}
          </div>
          <dl class="tracer-stats">
            <div><dt>Startrichtung</dt><dd>${shape.start}</dd></div>
            <div><dt>Kurve</dt><dd>${shape.curve}</dd></div>
            <div><dt>Flughöhe</dt><dd>${shape.height}</dd></div>
          </dl>
        </section>
        <div class="stack">
          <section class="card">
            <h2>So wird es funktionieren</h2>
            <ol class="steps">
              <li><b>Aufstellen.</b> Handy per Bag-Clip oder Stativ hinter dir platzieren – die Ausrichtungshilfe im Sucher zeigt Ziellinie und Ballposition.</li>
              <li><b>Schlagen.</b> On-Device Computer Vision erkennt den Treffmoment akustisch und visuell – ohne Internet.</li>
              <li><b>Sehen.</b> Gold-weiße Tracer-Linie mit Apex und Landepunkt live über dem Kamerabild.</li>
              <li><b>Behalten.</b> 4-Sekunden-Clips der besten Schläge landen im Archiv und fließen in Drills & Bag-Analyse ein.</li>
            </ol>
          </section>
          <section class="card">
            <h2>Kamera-Ausrichtung testen</h2>
            <p class="muted">Prüfe schon jetzt, ob dein Handy-Setup passt. Es wird nichts aufgezeichnet oder hochgeladen.</p>
            <div class="cam-box" id="cam-box" hidden>
              <video id="cam" playsinline muted autoplay></video>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="cam-overlay" aria-hidden="true">
                <line x1="50" y1="100" x2="50" y2="20" stroke="#E5C158" stroke-width=".5" stroke-dasharray="2 2"/>
                <rect x="42" y="78" width="16" height="12" fill="none" stroke="#F7F5EE" stroke-width=".5"/>
                <line x1="0" y1="33" x2="100" y2="33" stroke="rgba(255,255,255,.25)" stroke-width=".3"/>
              </svg>
              <p class="cam-hint">Ball ins Kästchen · gelbe Linie aufs Ziel</p>
            </div>
            <button class="btn btn-ghost" data-action="camera">${icon('camera', 16)} <span>${stream ? 'Kamera stoppen' : 'Kamera starten'}</span></button>
          </section>
          <section class="card">
            <h2>Clip-Archiv</h2>
            <p class="muted">Noch keine Clips. Mit dem Shot-Tracer gespeicherte Schläge erscheinen hier – im Browser später auch im Split-Screen-Vergleich.</p>
          </section>
        </div>
      </div>`;
    requestAnimationFrame(() => animate(root));
    if (stream) attachStream();
  };

  function attachStream() {
    const box = root.querySelector('#cam-box');
    box.hidden = false;
    root.querySelector('#cam').srcObject = stream;
  }

  root.onclick = async (e) => {
    const sh = e.target.closest('[data-shape]');
    if (sh) { current = sh.dataset.shape; draw(); return; }
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'replay') animate(root);
    if (action === 'camera') {
      if (stream) { stopCamera(); draw(); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        draw();
      } catch {
        alert('Kamera nicht verfügbar oder Zugriff verweigert.');
      }
    }
  };

  draw();
  return stopCamera;
}
