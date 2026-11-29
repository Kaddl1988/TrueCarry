// Home – Clubhouse-Dashboard.
import * as store from '../store.js';
import { CATEGORIES } from '../data.js';
import { allDrills, findDrill } from '../drills.js';
import { analyzeGaps } from '../calc.js';
import { formQuote, weaknessRadar, radarSvg, suggestDrill } from '../analytics.js';
import { downloadBackup } from '../settings.js';
import { resumeBanners } from './training.js';
import { esc, icon, signed } from '../ui.js';
import { listClips } from '../tracer/clips.js';

const DAY = 864e5;

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
}

const dateFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });

export function render(root) {
  const s = store.get();
  const form = formQuote(s.sessions);
  const radar = weaknessRadar(s.sessions);
  const sug = suggestDrill(s.sessions);
  const issues = analyzeGaps(s.clubs).filter((g) => g.level !== 'ok');
  const recent = s.sessions.slice(0, 4);
  const deltaText = form.delta == null
    ? (form.total ? `${form.hits} von ${form.total} Schlägen im Ziel` : 'Starte eine Einheit, um deine Form zu messen.')
    : `${signed(form.delta)} Prozentpunkte zur Vorwoche`;
  const needsBackup = s.sessions.length >= 3 && (!s.lastBackup || Date.now() - s.lastBackup > 30 * DAY);

  root.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Clubhouse · ${dateFmt.format(new Date())}</p>
      <h1>${greeting()}.</h1>
    </header>

    ${resumeBanners()}

    <section class="hero" aria-label="Form-Quote">
      <div class="hero-main">
        <p class="eyebrow on-dark">Form-Quote · letzte 7 Tage</p>
        <div class="hero-num">${form.rate ?? '–'}<span>%</span></div>
        <p class="hero-sub">${esc(deltaText)}</p>
      </div>
      <dl class="hero-stats">
        <div><dt>Index</dt><dd>${form.index ?? '–'}</dd></div>
        <div><dt>Einheiten</dt><dd>${form.sessions}</dd></div>
        <div><dt>Schläge</dt><dd>${form.total}</dd></div>
      </dl>
    </section>

    ${needsBackup ? `<div class="notice">${icon('alert', 18)}<span>Deine Daten liegen nur auf diesem Gerät. ${s.lastBackup ? 'Dein letztes Backup ist über 30 Tage alt.' : 'Du hast noch kein Backup erstellt.'}</span><button class="btn btn-sm btn-primary" data-action="backup">${icon('download', 14)} Backup</button></div>` : ''}

    <nav class="quick-grid" aria-label="Schnellstart">
      <a class="quick" href="#/tracer">${icon('tracer', 26)}<span><strong>Shot-Tracer</strong><small>Ballflug sichtbar machen</small></span>${icon('chevron', 18)}</a>
      <a class="quick" href="#/training">${icon('flag', 26)}<span><strong>Range-Training</strong><small>${allDrills().length} Drills mit Zielzonen</small></span>${icon('chevron', 18)}</a>
      <a class="quick" href="#/caddie">${icon('caddie', 26)}<span><strong>Caddie</strong><small>Plays-Like & Schlägerwahl</small></span>${icon('chevron', 18)}</a>
    </nav>

    <div class="grid-2">
      <section class="card card-accent">
        <p class="eyebrow">Empfohlener Tages-Drill</p>
        <h2>${esc(sug.drill.name)}</h2>
        <p class="meta">${icon('clock', 15)} ${sug.drill.minutes} Min · ${esc(CATEGORIES[sug.drill.category].label)}</p>
        <p>${esc(sug.reason)}</p>
        <p class="muted">${esc(sug.drill.summary)}</p>
        <a class="btn btn-gold" href="#/training/run/${sug.drill.id}">${icon('play', 16)} Drill starten</a>
      </section>
      <section class="card">
        <div class="card-head"><h2>Schwächen-Radar</h2><span class="muted small">Index · 4 Wochen</span></div>
        ${radarSvg(radar)}
      </section>
    </div>

    <div class="grid-2">
      <section class="card">
        <div class="card-head"><h2>Bag-Status</h2><a class="link" href="#/bag">Zum Bag ${icon('chevron', 14)}</a></div>
        ${issues.length
          ? `<ul class="issue-list">${issues.slice(0, 3).map((g) => `<li class="issue level-${g.level}">${icon('alert', 18)}<span>${esc(g.message)}</span></li>`).join('')}</ul>`
          : `<p class="ok-line">${icon('check', 18)} Keine kritischen Distanzlücken im Bag.</p>`}
      </section>
      <section class="card">
        <div class="card-head"><h2>Letzte Einheiten</h2><a class="link" href="#/training">Alle ${icon('chevron', 14)}</a></div>
        ${recent.length
          ? `<ul class="session-list">${recent.map((x) => {
              const r = x.total ? Math.round((x.hits / x.total) * 100) : 0;
              return `<li><a href="#/training/session/${x.id}"><span class="sl-date">${shortDate.format(x.date)}</span><span class="sl-name">${esc(findDrill(x.drillId)?.name ?? x.drillName ?? 'Drill')}</span><span class="sl-rate">${r} %</span></a></li>`;
            }).join('')}</ul>`
          : `<p class="muted">Noch keine Einheiten gespeichert.</p>`}
      </section>
    </div>

    <section class="card tracer-teaser">
      <div>
        <p class="eyebrow">Shot-Tracer-Highlights</p>
        <h2 id="hl-title">Mach deinen Ballflug sichtbar</h2>
        <p class="muted" id="hl-text">Handy hinter dich stellen, schlagen – die Tracer-Linie erscheint wie im TV.</p>
        <div class="hl-clips" id="hl-clips"></div>
        <a class="btn btn-ghost" href="#/tracer">${icon('camera', 16)} Shot-Tracer öffnen</a>
      </div>
      <svg viewBox="0 0 220 120" class="teaser-art" aria-hidden="true">
        <path d="M20 112 C 70 10, 150 0, 196 64" fill="none" stroke="#E5C158" stroke-width="5" stroke-linecap="round" opacity=".35"/>
        <path d="M20 112 C 70 10, 150 0, 196 64" fill="none" stroke="#FFF6D8" stroke-width="2" stroke-linecap="round"/>
        <circle cx="196" cy="64" r="5" fill="#D4AF37"/>
      </svg>
    </section>`;

  root.onclick = (e) => {
    if (e.target.closest('[data-action="backup"]')) { downloadBackup(); render(root); }
  };

  // Letzte Tracer-Clips nachladen (IndexedDB ist asynchron).
  listClips().then((clips) => {
    const box = root.querySelector('#hl-clips');
    if (!box || !clips.length) return;
    root.querySelector('#hl-title').textContent = 'Deine letzten Ballflüge';
    root.querySelector('#hl-text').textContent = `${clips.length} Clip${clips.length > 1 ? 's' : ''} im Archiv`;
    box.innerHTML = clips.slice(0, 4).map((c) => `<a href="#/tracer/clip/${esc(c.id)}" title="${esc(c.result.label)}"><img src="${c.thumb}" alt="${esc(c.result.label)}, ${esc(c.clubName ?? '')}"><span>${esc(c.result.label)}</span></a>`).join('');
  }).catch(() => {});
}
