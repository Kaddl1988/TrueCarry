// Training – Drill-Bibliothek, Live-Tracking mit Ziel-Grafik, Auswertung.
import * as store from '../store.js';
import { CATEGORIES, DRILLS, RESULT_LABELS, TARGETS } from '../data.js';
import { weaknessRadar, radarSvg, suggestDrill } from '../analytics.js';
import { targetSvg, classify, zonePoint } from '../target.js';
import { esc, icon, pct, uid, toast } from '../ui.js';

const filter = { minutes: 0, category: 'all' };
let run = null;
const shortDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function render(root, params) {
  const [sub, id, flag] = params;
  if (sub === 'run' && id) return renderRun(root, id);
  if (sub === 'session' && id) return renderSession(root, id, flag === 'new');
  return renderLibrary(root);
}

/* ---------- Bibliothek ---------- */

function ballCount(drill, clubs) {
  if (drill.streak) return `${drill.streak} in Folge`;
  return `${drill.resolve(clubs).reduce((a, s) => a + s.balls, 0)} Bälle`;
}

function renderLibrary(root) {
  const s = store.get();
  const radar = weaknessRadar(s.sessions);
  const sug = suggestDrill(s.sessions);
  const drills = DRILLS.filter((d) => (!filter.minutes || d.minutes <= filter.minutes) && (filter.category === 'all' || d.category === filter.category));

  root.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Training</p>
      <h1>Drills & Range</h1>
      <p class="lead">Gezielt statt planlos: messbare Drills mit Zielzonen. Jeder Schlag per 1-Tap auf die Ziel-Grafik.</p>
    </header>
    <div class="filters">
      <div class="seg" role="group" aria-label="Zeitbudget">
        ${[0, 15, 30, 60].map((m) => `<button class="seg-btn${filter.minutes === m ? ' is-active' : ''}" data-minutes="${m}" aria-pressed="${filter.minutes === m}">${m ? `${m} Min` : 'Alle'}</button>`).join('')}
      </div>
      <div class="chips" role="group" aria-label="Bereich">
        ${['all', ...Object.keys(CATEGORIES)].map((k) => `<button class="chip${filter.category === k ? ' is-active' : ''}" data-category="${k}" aria-pressed="${filter.category === k}">${k === 'all' ? 'Alle Bereiche' : CATEGORIES[k].label}</button>`).join('')}
      </div>
    </div>
    <div class="main-side">
      <div class="drill-grid">
        ${drills.map((d) => `
          <article class="card drill-card${d.id === sug.drill.id ? ' is-suggested' : ''}">
            <div class="drill-art">${targetSvg(d.target, [], { label: `Zielgrafik ${d.name}`, slice: true })}</div>
            <div class="drill-body">
              <div class="drill-tags"><span class="badge cat-${d.category}">${CATEGORIES[d.category].label}</span>${d.id === sug.drill.id ? '<span class="badge badge-gold">Empfohlen</span>' : ''}</div>
              <h3>${esc(d.name)}</h3>
              <p class="meta">${icon('clock', 14)} ${d.minutes} Min · ${ballCount(d, s.clubs)}</p>
              <p class="muted">${esc(d.summary)}</p>
              <a class="btn btn-primary btn-sm" href="#/training/run/${d.id}">${icon('play', 14)} Starten</a>
            </div>
          </article>`).join('') || '<p class="muted">Keine Drills für diesen Filter.</p>'}
      </div>
      <aside class="stack">
        <section class="card">
          <div class="card-head"><h2>Schwächen-Radar</h2></div>
          ${radarSvg(radar)}
          <p class="small">${esc(sug.reason)} <a class="link" href="#/training/run/${sug.drill.id}">${esc(sug.drill.name)} starten</a></p>
        </section>
        <section class="card">
          <div class="card-head"><h2>Verlauf</h2><span class="muted small">${s.sessions.length} Einheiten</span></div>
          ${s.sessions.length
            ? `<ul class="session-list">${s.sessions.slice(0, 8).map((x) => {
                const d = DRILLS.find((dd) => dd.id === x.drillId);
                return `<li><a href="#/training/session/${x.id}"><span class="sl-date">${shortDate.format(x.date)}</span><span class="sl-name">${esc(d?.name ?? 'Drill')}</span><span class="sl-rate">${pct(x.hits, x.total) ?? 0} %</span></a></li>`;
              }).join('')}</ul>`
            : '<p class="muted">Deine Einheiten erscheinen hier.</p>'}
        </section>
      </aside>
    </div>`;

  root.onclick = (e) => {
    const m = e.target.closest('[data-minutes]');
    const c = e.target.closest('[data-category]');
    if (m) filter.minutes = Number(m.dataset.minutes);
    if (c) filter.category = c.dataset.category;
    if (m || c) renderLibrary(root);
  };
}

/* ---------- Live-Tracking ---------- */

function replay(r) {
  r.stepIndex = 0;
  r.inStep = 0;
  r.streak = 0;
  r.bestStreak = 0;
  for (const shot of r.shots) {
    if (r.drill.streak) {
      r.streak = shot.result === 'hit' ? r.streak + 1 : 0;
      r.bestStreak = Math.max(r.bestStreak, r.streak);
    } else {
      r.inStep++;
      if (r.inStep >= r.steps[r.stepIndex].balls) { r.inStep = 0; r.stepIndex++; }
    }
  }
}

function renderRun(root, id) {
  const drill = DRILLS.find((d) => d.id === id);
  if (!drill) { location.hash = '#/training'; return; }
  if (!run || run.drill.id !== id) {
    run = { drill, steps: drill.resolve(store.get().clubs), shots: [], started: Date.now() };
    replay(run);
  }
  const t = TARGETS[drill.target];
  const totalBalls = drill.streak ? null : run.steps.reduce((a, s) => a + s.balls, 0);

  function draw() {
    const step = run.steps[Math.min(run.stepIndex, run.steps.length - 1)];
    const hits = run.shots.filter((x) => x.result === 'hit').length;
    const stepShots = drill.streak ? run.shots.slice(-12) : run.shots.filter((x) => x.step === run.stepIndex);
    const progress = drill.streak ? (run.streak / drill.streak) * 100 : (run.shots.length / totalBalls) * 100;
    const pad = drill.target === 'fairway'
      ? `<div class="pad pad-row">
          <button class="pad-btn miss" data-result="left">${icon('back', 18)} Links</button>
          <button class="pad-btn hit" data-result="hit">${icon('check', 18)} ${t.hitLabel}</button>
          <button class="pad-btn miss" data-result="right">Rechts ${icon('chevron', 18)}</button>
        </div>`
      : `<div class="pad pad-cross">
          <button class="pad-btn miss" data-result="long" style="grid-area:long">Lang</button>
          <button class="pad-btn miss" data-result="left" style="grid-area:left">Links</button>
          <button class="pad-btn hit" data-result="hit" style="grid-area:hit">${icon('check', 18)} ${t.hitLabel}</button>
          <button class="pad-btn miss" data-result="right" style="grid-area:right">Rechts</button>
          <button class="pad-btn miss" data-result="short" style="grid-area:short">Kurz</button>
        </div>`;

    root.innerHTML = `
      <header class="run-head">
        <button class="icon-btn" data-action="abort" aria-label="Drill abbrechen">${icon('back')}</button>
        <div>
          <p class="eyebrow">${esc(CATEGORIES[drill.category].label)}</p>
          <h1 class="run-title">${esc(drill.name)}</h1>
        </div>
        <button class="icon-btn" data-action="undo" aria-label="Letzten Schlag rückgängig" ${run.shots.length ? '' : 'disabled'}>${icon('undo')}</button>
      </header>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress)}"><span style="width:${progress}%"></span></div>
      <div class="run-layout">
        <section class="run-target">
          <div class="step-card">
            <div>
              <strong class="step-label">${esc(step.label)}</strong>
              <span class="step-sub">${esc(step.sub ?? '')}</span>
            </div>
            <div class="step-count">
              ${drill.streak
                ? `<span class="streak">${Array.from({ length: drill.streak }, (_, i) => `<i class="${i < run.streak ? 'on' : ''}"></i>`).join('')}</span><small>Serie ${run.streak}/${drill.streak}</small>`
                : `<b>${run.inStep + 1}</b><small>/ ${step.balls} · Ziel ${run.stepIndex + 1}/${run.steps.length}</small>`}
            </div>
          </div>
          ${targetSvg(drill.target, stepShots, { interactive: true, highlightLast: true, label: 'Ziel-Grafik: tippe, wo der Ball gelandet ist' })}
          <p class="muted small center">Tippe auf die Landestelle – oder nutze die 1-Tap-Knöpfe.</p>
        </section>
        <section class="run-side">
          ${pad}
          <dl class="run-stats">
            <div><dt>Treffer</dt><dd>${hits}<small>/${run.shots.length}</small></dd></div>
            <div><dt>Quote</dt><dd>${pct(hits, run.shots.length) ?? '–'}<small>${run.shots.length ? ' %' : ''}</small></dd></div>
            ${drill.streak ? `<div><dt>Beste Serie</dt><dd>${run.bestStreak}</dd></div>` : `<div><dt>Bälle</dt><dd>${run.shots.length}<small>/${totalBalls}</small></dd></div>`}
          </dl>
          <p class="muted small">${esc(drill.description)}</p>
          ${run.shots.length ? '<button class="btn btn-ghost btn-sm" data-action="finish">Vorzeitig beenden & speichern</button>' : ''}
        </section>
      </div>`;
  }

  function log(result, x, y) {
    run.shots.push({ x, y, result, step: run.stepIndex });
    replay(run);
    if (drill.streak && run.streak >= drill.streak) {
      navigator.vibrate?.([80, 60, 80, 60, 200]);
      finish();
      return;
    }
    if (!drill.streak && run.stepIndex >= run.steps.length) { finish(); return; }
    if (!drill.streak && run.inStep === 0) navigator.vibrate?.(40);
    draw();
  }

  function finish() {
    const hits = run.shots.filter((x) => x.result === 'hit').length;
    const session = {
      id: uid(),
      drillId: drill.id,
      category: drill.category,
      target: drill.target,
      date: Date.now(),
      duration: Date.now() - run.started,
      shots: run.shots,
      steps: run.steps.map(({ label, sub }) => ({ label, sub })),
      hits,
      total: run.shots.length,
      bestStreak: drill.streak ? run.bestStreak : undefined,
      completed: drill.streak ? run.streak >= drill.streak : run.stepIndex >= run.steps.length,
    };
    store.update((s) => { s.sessions.unshift(session); });
    run = null;
    location.hash = `#/training/session/${session.id}/new`;
  }

  root.onclick = (e) => {
    const btn = e.target.closest('[data-result]');
    if (btn) {
      const p = zonePoint(drill.target, btn.dataset.result);
      log(btn.dataset.result, p.x, p.y);
      return;
    }
    const svg = e.target.closest('svg.target.is-interactive');
    if (svg) {
      const r = svg.getBoundingClientRect();
      const x = Math.max(-0.96, Math.min(0.96, ((e.clientX - r.left) / r.width) * 2 - 1));
      const y = Math.max(-0.96, Math.min(0.96, ((e.clientY - r.top) / r.height) * 2 - 1));
      log(classify(drill.target, x, y), x, y);
      return;
    }
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'undo' && run.shots.length) { run.shots.pop(); replay(run); draw(); }
    if (action === 'finish') finish();
    if (action === 'abort') {
      if (!run.shots.length || confirm('Drill abbrechen? Die bisherigen Schläge werden verworfen.')) {
        run = null;
        location.hash = '#/training';
      }
    }
  };

  draw();
}

/* ---------- Auswertung ---------- */

function renderSession(root, id, isNew) {
  const s = store.get();
  const session = s.sessions.find((x) => x.id === id);
  if (!session) { location.hash = '#/training'; return; }
  const drill = DRILLS.find((d) => d.id === session.drillId);
  const rate = pct(session.hits, session.total) ?? 0;
  const misses = { short: 0, long: 0, left: 0, right: 0 };
  for (const shot of session.shots) if (shot.result !== 'hit') misses[shot.result]++;
  const missTotal = Object.values(misses).reduce((a, b) => a + b, 0);
  const keys = drill?.target === 'fairway' ? ['left', 'right'] : ['short', 'long', 'left', 'right'];
  const worst = keys.reduce((a, b) => (misses[b] > misses[a] ? b : a));
  const tendency = missTotal ? `Häufigster Fehlschlag: ${RESULT_LABELS[worst]} (${pct(misses[worst], missTotal)} % deiner Fehlschläge)` : 'Kein einziger Fehlschlag – stark!';
  const prev = s.sessions.filter((x) => x.drillId === session.drillId && x.date < session.date)[0];
  const prevRate = prev ? pct(prev.hits, prev.total) : null;
  const minutes = Math.max(1, Math.round((session.duration ?? 0) / 60000));
  const stepRates = (session.steps ?? []).map((st, i) => {
    const sh = session.shots.filter((x) => x.step === i);
    return { ...st, hits: sh.filter((x) => x.result === 'hit').length, total: sh.length };
  }).filter((x) => x.total);

  root.innerHTML = `
    <header class="run-head">
      <a class="icon-btn" href="#/training" aria-label="Zur Bibliothek">${icon('back')}</a>
      <div>
        <p class="eyebrow">${isNew ? 'Gespeichert' : shortDate.format(session.date)} · ${esc(CATEGORIES[session.category].label)}</p>
        <h1 class="run-title">${esc(drill?.name ?? 'Drill')}</h1>
      </div>
      <button class="icon-btn" data-action="delete" aria-label="Einheit löschen">${icon('trash')}</button>
    </header>
    <section class="hero hero-compact">
      <div class="hero-main">
        <p class="eyebrow on-dark">${drill?.streak ? (session.completed ? 'Serie geschafft' : 'Serie nicht beendet') : 'Trefferquote'}</p>
        <div class="hero-num">${rate}<span>%</span></div>
        <p class="hero-sub">${session.hits} von ${session.total} im Ziel · ${minutes} Min${prevRate != null ? ` · Vorher ${prevRate} %` : ''}</p>
      </div>
      <dl class="hero-stats">
        ${drill?.streak ? `<div><dt>Beste Serie</dt><dd>${session.bestStreak}</dd></div><div><dt>Versuche</dt><dd>${session.total}</dd></div>` : `<div><dt>Treffer</dt><dd>${session.hits}</dd></div><div><dt>Fehlschläge</dt><dd>${missTotal}</dd></div>`}
      </dl>
    </section>
    <div class="grid-2">
      <section class="card">
        <div class="card-head"><h2>Treffbild</h2></div>
        <div class="target-wrap">${targetSvg(session.target ?? drill?.target ?? 'green', session.shots, { label: 'Treffbild aller Schläge' })}</div>
      </section>
      <div class="stack">
        <section class="card">
          <h2>Fehlschlag-Analyse</h2>
          <p>${esc(tendency)}</p>
          <ul class="bars">${keys.map((k) => `<li><span>${RESULT_LABELS[k]}</span><div class="bar"><i style="width:${missTotal ? (misses[k] / missTotal) * 100 : 0}%"></i></div><b>${misses[k]}</b></li>`).join('')}</ul>
        </section>
        ${stepRates.length > 1 ? `<section class="card"><h2>Je Ziel</h2><ul class="bars">${stepRates.map((st) => `<li><span>${esc(st.label)}</span><div class="bar"><i class="gold" style="width:${pct(st.hits, st.total)}%"></i></div><b>${st.hits}/${st.total}</b></li>`).join('')}</ul></section>` : ''}
        <div class="btn-row">
          <a class="btn btn-primary" href="#/training/run/${session.drillId}">${icon('play', 16)} Nochmal</a>
          <a class="btn btn-ghost" href="#/training">Zur Bibliothek</a>
        </div>
      </div>
    </div>`;

  if (isNew) toast(drill?.streak && session.completed ? 'Serie geschafft – Einheit gespeichert' : 'Einheit gespeichert', 'ok');

  root.onclick = (e) => {
    if (e.target.closest('[data-action="delete"]') && confirm('Diese Einheit endgültig löschen?')) {
      store.update((st) => { st.sessions = st.sessions.filter((x) => x.id !== id); });
      location.hash = '#/training';
    }
  };
}
