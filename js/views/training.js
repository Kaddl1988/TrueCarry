// Training – Drill-Bibliothek, Routinen, eigene Drills, Live-Tracking mit Ziel-Grafik, Auswertung.
// Ein laufender Drill wird nach jedem Schlag gespeichert und übersteht Neuladen / App-Wechsel.
import * as store from '../store.js';
import { CATEGORIES, RESULT_LABELS, TARGETS, TARGET_LABELS, ROUTINES } from '../data.js';
import { allDrills, findDrill } from '../drills.js';
import { weaknessRadar, radarSvg, suggestDrill, sessionIndex, benchmarkFor, aggregate } from '../analytics.js';
import { targetSvg, classify, zonePoint } from '../target.js';
import { esc, icon, pct, uid, toast, openModal } from '../ui.js';

const filter = { minutes: 0, category: 'all' };
const shortDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function render(root, params) {
  const [sub, id, flag] = params;
  if (sub === 'run' && id) return renderRun(root, id);
  if (sub === 'session' && id) return renderSession(root, id, flag === 'new');
  if (sub === 'routine') return renderRoutine(root);
  return renderLibrary(root);
}

/** Hinweis-Banner für laufenden Drill / laufende Routine (auch auf Home genutzt). */
export function resumeBanners() {
  const s = store.get();
  const out = [];
  const ar = s.activeRun;
  if (ar?.shots?.length) {
    const d = findDrill(ar.drillId);
    if (d) out.push(`<a class="resume" href="#/training/run/${esc(d.id)}">${icon('play', 18)}<span><strong>${esc(d.name)} fortsetzen</strong><small>${ar.shots.length} Schläge erfasst · nichts geht verloren</small></span>${icon('chevron', 18)}</a>`);
  }
  const rt = s.activeRoutine && ROUTINES.find((r) => r.id === s.activeRoutine.id);
  if (rt && !(ar?.shots?.length)) {
    out.push(`<a class="resume" href="#/training/routine">${icon('routine', 18)}<span><strong>${esc(rt.name)} läuft</strong><small>${Math.min(s.activeRoutine.index, rt.sequence.length)} von ${rt.sequence.length} Drills erledigt</small></span>${icon('chevron', 18)}</a>`);
  }
  return out.join('');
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
  const drills = allDrills().filter((d) => (!filter.minutes || d.minutes <= filter.minutes) && (filter.category === 'all' || d.category === filter.category));
  const routines = filter.category === 'all' && (!filter.minutes || filter.minutes >= 60) ? ROUTINES : [];

  root.innerHTML = `
    <header class="page-head page-head-row">
      <div>
        <p class="eyebrow">Training</p>
        <h1>Drills & Range</h1>
        <p class="lead">Gezielt statt planlos: messbare Drills mit Zielzonen. Jeder Schlag per 1-Tap auf die Ziel-Grafik.</p>
      </div>
      <button class="btn btn-ghost" data-action="new-drill">${icon('plus', 16)} Eigener Drill</button>
    </header>
    ${resumeBanners()}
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
        ${routines.map((r) => `
          <article class="card routine-card">
            <div class="drill-tags"><span class="badge badge-gold">Routine</span></div>
            <h3>${esc(r.name)}</h3>
            <p class="meta">${icon('clock', 14)} ${r.minutes} Min · ${r.sequence.length} Drills</p>
            <p class="muted">${esc(r.summary)}</p>
            <ol class="routine-steps">${r.sequence.map((id) => `<li>${esc(findDrill(id)?.name ?? id)}</li>`).join('')}</ol>
            <button class="btn btn-gold btn-sm" data-routine="${r.id}">${icon('play', 14)} Routine starten</button>
          </article>`).join('')}
        ${drills.map((d) => `
          <article class="card drill-card${d.id === sug.drill.id ? ' is-suggested' : ''}">
            <div class="drill-art">${targetSvg(d.target, [], { label: `Zielgrafik ${d.name}`, slice: true })}</div>
            <div class="drill-body">
              <div class="drill-tags"><span class="badge cat-${d.category}">${CATEGORIES[d.category].label}</span>${d.id === sug.drill.id ? '<span class="badge badge-gold">Empfohlen</span>' : ''}${d.custom ? '<span class="badge">Eigener</span>' : ''}</div>
              <h3>${esc(d.name)}</h3>
              <p class="meta">${icon('clock', 14)} ${d.minutes} Min · ${ballCount(d, s.clubs)} · Richtwert ${d.benchmark} %</p>
              <p class="muted">${esc(d.summary)}</p>
              <div class="btn-row">
                <a class="btn btn-primary btn-sm" href="#/training/run/${esc(d.id)}">${icon('play', 14)} Starten</a>
                ${d.custom ? `<button class="btn btn-ghost btn-sm" data-edit-drill="${esc(d.id)}">${icon('edit', 14)} Bearbeiten</button>` : ''}
              </div>
            </div>
          </article>`).join('') || '<p class="muted">Keine Drills für diesen Filter.</p>'}
      </div>
      <aside class="stack">
        <section class="card">
          <div class="card-head"><h2>Schwächen-Radar</h2><span class="muted small">Index · 4 Wochen</span></div>
          ${radarSvg(radar)}
          <p class="small">${esc(sug.reason)} <a class="link" href="#/training/run/${sug.drill.id}">${esc(sug.drill.name)} starten</a></p>
        </section>
        <section class="card">
          <div class="card-head"><h2>Verlauf</h2><span class="muted small">${s.sessions.length} Einheiten</span></div>
          ${s.sessions.length
            ? `<ul class="session-list">${s.sessions.slice(0, 8).map((x) => `<li><a href="#/training/session/${x.id}"><span class="sl-date">${shortDate.format(x.date)}</span><span class="sl-name">${esc(findDrill(x.drillId)?.name ?? x.drillName ?? 'Drill')}</span><span class="sl-rate">${pct(x.hits, x.total) ?? 0} %</span></a></li>`).join('')}</ul>`
            : '<p class="muted">Deine Einheiten erscheinen hier.</p>'}
        </section>
      </aside>
    </div>`;

  root.onclick = (e) => {
    const m = e.target.closest('[data-minutes]');
    const c = e.target.closest('[data-category]');
    if (m) filter.minutes = Number(m.dataset.minutes);
    if (c) filter.category = c.dataset.category;
    if (m || c) { renderLibrary(root); return; }
    const r = e.target.closest('[data-routine]');
    if (r) { startRoutine(r.dataset.routine); return; }
    const ed = e.target.closest('[data-edit-drill]');
    if (ed) { editCustomDrill(ed.dataset.editDrill, () => renderLibrary(root)); return; }
    if (e.target.closest('[data-action="new-drill"]')) editCustomDrill(null, () => renderLibrary(root));
  };
}

function startRoutine(id) {
  const routine = ROUTINES.find((r) => r.id === id);
  const s = store.get();
  if (s.activeRoutine && s.activeRoutine.id !== id && !confirm('Eine andere Routine läuft noch. Abbrechen und neu starten?')) return;
  store.update((st) => { st.activeRoutine = { id, index: 0, sessionIds: [], started: Date.now() }; });
  location.hash = `#/training/run/${routine.sequence[0]}`;
}

/* ---------- Routine-Übersicht ---------- */

function renderRoutine(root) {
  const s = store.get();
  const ar = s.activeRoutine;
  const routine = ar && ROUTINES.find((r) => r.id === ar.id);
  if (!routine) { location.hash = '#/training'; return; }
  const done = ar.index >= routine.sequence.length;
  const sessions = ar.sessionIds.map((id) => s.sessions.find((x) => x.id === id)).filter(Boolean);
  const agg = aggregate(sessions);
  const next = findDrill(routine.sequence[ar.index]);

  root.innerHTML = `
    <header class="run-head">
      <a class="icon-btn" href="#/training" aria-label="Zur Bibliothek">${icon('back')}</a>
      <div><p class="eyebrow">Routine · ${routine.minutes} Min</p><h1 class="run-title">${esc(routine.name)}</h1></div>
    </header>
    <section class="hero hero-compact">
      <div class="hero-main">
        <p class="eyebrow on-dark">${done ? 'Routine geschafft' : `Drill ${ar.index + 1} von ${routine.sequence.length}`}</p>
        <div class="hero-num">${agg.rate ?? '–'}<span>%</span></div>
        <p class="hero-sub">${agg.total ? `${agg.hits} von ${agg.total} im Ziel · Index ${agg.index}` : 'Noch keine Schläge'}</p>
      </div>
    </section>
    <section class="card">
      <ol class="routine-list">
        ${routine.sequence.map((id, i) => {
          const d = findDrill(id);
          const sess = sessions[i];
          const state = i < ar.index ? 'done' : i === ar.index ? 'next' : 'pending';
          return `<li class="rl-${state}">
            <span class="rl-mark">${state === 'done' ? icon('check', 16) : i + 1}</span>
            <span class="rl-name"><strong>${esc(d?.name ?? id)}</strong><small>${d ? `${d.minutes} Min · ${esc(CATEGORIES[d.category].label)}` : ''}</small></span>
            <span class="rl-val">${sess ? `${pct(sess.hits, sess.total)} %` : state === 'next' ? 'Als Nächstes' : ''}</span>
          </li>`;
        }).join('')}
      </ol>
      <div class="btn-row">
        ${done
          ? '<button class="btn btn-gold" data-action="complete">Routine abschließen</button>'
          : `<a class="btn btn-gold" href="#/training/run/${esc(next?.id ?? '')}">${icon('play', 16)} Weiter: ${esc(next?.name ?? '')}</a><button class="btn btn-ghost" data-action="cancel">Routine abbrechen</button>`}
      </div>
    </section>`;

  root.onclick = (e) => {
    const a = e.target.closest('[data-action]')?.dataset.action;
    if (a === 'complete' || (a === 'cancel' && confirm('Routine abbrechen? Bereits gespeicherte Einheiten bleiben erhalten.'))) {
      store.update((st) => { st.activeRoutine = null; });
      if (a === 'complete') toast('Routine abgeschlossen', 'ok');
      location.hash = '#/training';
    }
  };
}

/* ---------- Live-Tracking ---------- */

function derive(drill, r) {
  const st = { stepIndex: 0, inStep: 0, streak: 0, bestStreak: 0 };
  for (const shot of r.shots) {
    if (drill.streak) {
      st.streak = shot.result === 'hit' ? st.streak + 1 : 0;
      st.bestStreak = Math.max(st.bestStreak, st.streak);
    } else {
      st.inStep++;
      if (st.inStep >= r.steps[st.stepIndex].balls) { st.inStep = 0; st.stepIndex++; }
    }
  }
  return st;
}

function renderRun(root, id) {
  const drill = findDrill(id);
  if (!drill) { location.hash = '#/training'; return; }
  const saved = store.get().activeRun;
  if (saved && saved.drillId !== id && saved.shots.length) {
    const other = findDrill(saved.drillId);
    if (!confirm(`„${other?.name ?? 'Drill'}“ läuft noch (${saved.shots.length} Schläge). Verwerfen und „${drill.name}“ starten?`)) {
      location.hash = `#/training/run/${saved.drillId}`;
      return;
    }
  }
  if (!saved || saved.drillId !== id) {
    store.update((s) => {
      s.activeRun = {
        drillId: id,
        steps: drill.resolve(s.clubs).map((st) => ({ ...st, balls: Number.isFinite(st.balls) ? st.balls : null })),
        shots: [],
        started: Date.now(),
      };
    });
  }
  const r = store.get().activeRun;
  const t = TARGETS[drill.target];
  const totalBalls = drill.streak ? null : r.steps.reduce((a, s) => a + s.balls, 0);
  const ar = store.get().activeRoutine;
  const routine = ar && ROUTINES.find((x) => x.id === ar.id);
  const inRoutine = routine && routine.sequence[ar.index] === id;

  function draw() {
    const st = derive(drill, r);
    const step = r.steps[Math.min(st.stepIndex, r.steps.length - 1)];
    const hits = r.shots.filter((x) => x.result === 'hit').length;
    const stepShots = drill.streak ? r.shots.slice(-12) : r.shots.filter((x) => x.step === st.stepIndex);
    const progress = drill.streak ? (st.streak / drill.streak) * 100 : (r.shots.length / totalBalls) * 100;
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
          <p class="eyebrow">${inRoutine ? `${esc(routine.name)} · ${ar.index + 1}/${routine.sequence.length}` : esc(CATEGORIES[drill.category].label)}</p>
          <h1 class="run-title">${esc(drill.name)}</h1>
        </div>
        <button class="icon-btn" data-action="undo" aria-label="Letzten Schlag rückgängig" ${r.shots.length ? '' : 'disabled'}>${icon('undo')}</button>
      </header>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress)}"><span style="width:${progress}%"></span></div>
      <div class="run-layout">
        <section class="run-target">
          <div class="step-card">
            <div>
              <strong class="step-label">${esc(step.label)}</strong>
              <span class="step-sub">${esc(step.sub ?? '')}</span>
            </div>
            <div class="step-count" aria-live="polite">
              ${drill.streak
                ? `<span class="streak">${Array.from({ length: drill.streak }, (_, i) => `<i class="${i < st.streak ? 'on' : ''}"></i>`).join('')}</span><small>Serie ${st.streak}/${drill.streak}</small>`
                : `<b>${st.inStep + 1}</b><small>/ ${step.balls} · Ziel ${st.stepIndex + 1}/${r.steps.length}</small>`}
            </div>
          </div>
          ${targetSvg(drill.target, stepShots, { interactive: true, highlightLast: true, label: 'Ziel-Grafik: tippe, wo der Ball gelandet ist' })}
          <p class="muted small center">Tippe auf die Landestelle – oder nutze die 1-Tap-Knöpfe.</p>
        </section>
        <section class="run-side">
          ${pad}
          <p class="kbd-hint small muted">Tastatur: <kbd>Leertaste</kbd> Treffer · <kbd>←</kbd><kbd>→</kbd>${drill.target === 'fairway' ? '' : '<kbd>↑</kbd> lang <kbd>↓</kbd> kurz'} · <kbd>⌫</kbd> rückgängig</p>
          <dl class="run-stats">
            <div><dt>Treffer</dt><dd>${hits}<small>/${r.shots.length}</small></dd></div>
            <div><dt>Quote</dt><dd>${pct(hits, r.shots.length) ?? '–'}<small>${r.shots.length ? ' %' : ''}</small></dd></div>
            ${drill.streak ? `<div><dt>Beste Serie</dt><dd>${st.bestStreak}</dd></div>` : `<div><dt>Bälle</dt><dd>${r.shots.length}<small>/${totalBalls}</small></dd></div>`}
          </dl>
          <p class="muted small">${esc(drill.description ?? '')} Richtwert: ${drill.benchmark} % Treffer.</p>
          ${r.shots.length ? '<button class="btn btn-ghost btn-sm" data-action="finish">Vorzeitig beenden & speichern</button>' : ''}
        </section>
      </div>`;
  }

  function log(result, x, y) {
    const before = derive(drill, r);
    r.shots.push({ x, y, result, step: before.stepIndex });
    store.save();
    const st = derive(drill, r);
    if (drill.streak && st.streak >= drill.streak) {
      navigator.vibrate?.([80, 60, 80, 60, 200]);
      finish();
      return;
    }
    if (!drill.streak && st.stepIndex >= r.steps.length) { finish(); return; }
    if (!drill.streak && st.inStep === 0) navigator.vibrate?.(40);
    draw();
  }

  function undo() {
    if (!r.shots.length) return;
    r.shots.pop();
    store.save();
    draw();
  }

  function finish() {
    const st = derive(drill, r);
    const hits = r.shots.filter((x) => x.result === 'hit').length;
    const session = {
      id: uid(),
      drillId: drill.id,
      drillName: drill.name,
      category: drill.category,
      target: drill.target,
      date: Date.now(),
      duration: Date.now() - r.started,
      shots: r.shots,
      steps: r.steps.map(({ label, sub }) => ({ label, sub })),
      hits,
      total: r.shots.length,
      bestStreak: drill.streak ? st.bestStreak : undefined,
      completed: drill.streak ? st.streak >= drill.streak : st.stepIndex >= r.steps.length,
    };
    store.update((s) => {
      s.sessions.unshift(session);
      s.activeRun = null;
      if (inRoutine) { s.activeRoutine.sessionIds.push(session.id); s.activeRoutine.index++; }
    });
    location.hash = inRoutine ? '#/training/routine' : `#/training/session/${session.id}/new`;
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
      const b = svg.getBoundingClientRect();
      const x = Math.max(-0.96, Math.min(0.96, ((e.clientX - b.left) / b.width) * 2 - 1));
      const y = Math.max(-0.96, Math.min(0.96, ((e.clientY - b.top) / b.height) * 2 - 1));
      log(classify(drill.target, x, y), x, y);
      return;
    }
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'undo') undo();
    if (action === 'finish') finish();
    if (action === 'abort') {
      if (!r.shots.length || confirm('Drill abbrechen? Die bisherigen Schläge werden verworfen.')) {
        store.update((s) => { s.activeRun = null; });
        location.hash = inRoutine ? '#/training/routine' : '#/training';
      }
    }
  };

  // Tastatur: Pfeile = Fehlschlag-Richtung, Leertaste/Enter = Treffer, Backspace = rückgängig.
  const onKey = (e) => {
    if (document.getElementById('modal-root').children.length) return;
    const el = e.target instanceof Element ? e.target : document.body;
    if (el.closest('input, textarea, select') || e.altKey || e.ctrlKey || e.metaKey) return;
    const onButton = el.closest('button, a');
    const map = { ArrowLeft: 'left', ArrowRight: 'right' };
    if (drill.target !== 'fairway') { map.ArrowUp = 'long'; map.ArrowDown = 'short'; }
    let result = map[e.key];
    if (!result && (e.key === ' ' || e.key === 'Enter') && !onButton) result = 'hit';
    if (result) {
      e.preventDefault();
      const p = zonePoint(drill.target, result);
      log(result, p.x, p.y);
      root.querySelector(`[data-result="${result}"]`)?.classList.add('is-pressed');
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      undo();
    }
  };

  document.addEventListener('keydown', onKey);
  draw();
  return () => document.removeEventListener('keydown', onKey);
}

/* ---------- Auswertung ---------- */

function renderSession(root, id, isNew) {
  const s = store.get();
  const session = s.sessions.find((x) => x.id === id);
  if (!session) { location.hash = '#/training'; return; }
  const drill = findDrill(session.drillId);
  const name = drill?.name ?? session.drillName ?? 'Drill';
  const rate = pct(session.hits, session.total) ?? 0;
  const index = sessionIndex(session);
  const misses = { short: 0, long: 0, left: 0, right: 0 };
  for (const shot of session.shots) if (shot.result !== 'hit') misses[shot.result]++;
  const missTotal = Object.values(misses).reduce((a, b) => a + b, 0);
  const target = session.target ?? drill?.target ?? 'green';
  const keys = target === 'fairway' ? ['left', 'right'] : ['short', 'long', 'left', 'right'];
  const worst = keys.reduce((a, b) => (misses[b] > misses[a] ? b : a));
  const tendency = missTotal ? `Häufigster Fehlschlag: ${RESULT_LABELS[worst]} (${pct(misses[worst], missTotal)} % deiner Fehlschläge)` : 'Kein einziger Fehlschlag – stark!';
  const prev = s.sessions.filter((x) => x.drillId === session.drillId && x.date < session.date)[0];
  const prevRate = prev ? pct(prev.hits, prev.total) : null;
  const minutes = Math.max(1, Math.round((session.duration ?? 0) / 60000));
  const streakDrill = session.bestStreak != null;
  const stepRates = (session.steps ?? []).map((st, i) => {
    const sh = session.shots.filter((x) => x.step === i);
    return { ...st, hits: sh.filter((x) => x.result === 'hit').length, total: sh.length };
  }).filter((x) => x.total);

  root.innerHTML = `
    <header class="run-head">
      <a class="icon-btn" href="#/training" aria-label="Zur Bibliothek">${icon('back')}</a>
      <div>
        <p class="eyebrow">${isNew ? 'Gespeichert' : shortDate.format(session.date)} · ${esc(CATEGORIES[session.category]?.label ?? '')}</p>
        <h1 class="run-title">${esc(name)}</h1>
      </div>
      <button class="icon-btn" data-action="delete" aria-label="Einheit löschen">${icon('trash')}</button>
    </header>
    <section class="hero hero-compact">
      <div class="hero-main">
        <p class="eyebrow on-dark">${streakDrill ? (session.completed ? 'Serie geschafft' : 'Serie nicht beendet') : 'Trefferquote'}</p>
        <div class="hero-num">${rate}<span>%</span></div>
        <p class="hero-sub">${session.hits} von ${session.total} im Ziel · ${minutes} Min${prevRate != null ? ` · Vorher ${prevRate} %` : ''}</p>
      </div>
      <dl class="hero-stats">
        <div><dt>Index</dt><dd>${index ?? '–'}<small> / 100</small></dd></div>
        ${streakDrill ? `<div><dt>Beste Serie</dt><dd>${session.bestStreak}</dd></div>` : `<div><dt>Fehlschläge</dt><dd>${missTotal}</dd></div>`}
      </dl>
    </section>
    <div class="grid-2">
      <section class="card">
        <div class="card-head"><h2>Treffbild</h2><span class="muted small">Richtwert ${benchmarkFor(session.drillId)} %</span></div>
        <div class="target-wrap">${targetSvg(target, session.shots, { label: 'Treffbild aller Schläge' })}</div>
      </section>
      <div class="stack">
        <section class="card">
          <h2>Fehlschlag-Analyse</h2>
          <p>${esc(tendency)}</p>
          <ul class="bars">${keys.map((k) => `<li><span>${RESULT_LABELS[k]}</span><div class="bar"><i style="width:${missTotal ? (misses[k] / missTotal) * 100 : 0}%"></i></div><b>${misses[k]}</b></li>`).join('')}</ul>
        </section>
        ${stepRates.length > 1 ? `<section class="card"><h2>Je Ziel</h2><ul class="bars">${stepRates.map((st) => `<li><span>${esc(st.label)}</span><div class="bar"><i class="gold" style="width:${pct(st.hits, st.total)}%"></i></div><b>${st.hits}/${st.total}</b></li>`).join('')}</ul></section>` : ''}
        <div class="btn-row">
          ${drill ? `<a class="btn btn-primary" href="#/training/run/${esc(session.drillId)}">${icon('play', 16)} Nochmal</a>` : ''}
          <a class="btn btn-ghost" href="#/training">Zur Bibliothek</a>
        </div>
      </div>
    </div>`;

  if (isNew) toast(streakDrill && session.completed ? 'Serie geschafft – Einheit gespeichert' : 'Einheit gespeichert', 'ok');

  root.onclick = (e) => {
    if (e.target.closest('[data-action="delete"]') && confirm('Diese Einheit endgültig löschen?')) {
      store.update((st) => { st.sessions = st.sessions.filter((x) => x.id !== id); });
      location.hash = '#/training';
    }
  };
}

/* ---------- Eigene Drills ---------- */

function stepRow(step = {}, streak = false) {
  return `<div class="step-row">
    <input name="label" placeholder="Ziel, z. B. Eisen 8 auf 120 m" value="${esc(step.label ?? '')}" maxlength="40" aria-label="Ziel-Beschreibung">
    <input name="sub" placeholder="Hinweis (optional)" value="${esc(step.sub ?? '')}" maxlength="40" aria-label="Hinweis">
    <input name="balls" type="number" min="1" max="50" value="${step.balls ?? 5}" aria-label="Bälle" class="balls-input"${streak ? ' hidden' : ''}>
    <button type="button" class="icon-btn" data-remove-step aria-label="Ziel entfernen">${icon('x', 16)}</button>
  </div>`;
}

function editCustomDrill(id, done) {
  const existing = id ? store.get().customDrills.find((d) => d.id === id) : null;
  const d = existing ?? { name: '', category: 'iron', target: 'green', minutes: 15, benchmark: 50, steps: [{ label: '', balls: 10 }] };
  const isStreak = Boolean(d.streak);
  openModal({
    title: existing ? 'Drill bearbeiten' : 'Eigener Drill',
    body: `
      <form class="form-grid" id="drill-form">
        <label class="span-2">Name<input name="name" required maxlength="40" value="${esc(d.name)}" placeholder="z. B. Hybrid-Startlinie"></label>
        <label>Bereich<select name="category">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}" ${k === d.category ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <label>Zielgrafik<select name="target">${Object.entries(TARGET_LABELS).map(([k, v]) => `<option value="${k}" ${k === d.target ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Dauer<select name="minutes">${[10, 15, 20, 30, 45, 60].map((m) => `<option value="${m}" ${m === d.minutes ? 'selected' : ''}>${m} Min</option>`).join('')}</select></label>
        <label>Richtwert (% Treffer)<input name="benchmark" type="number" min="5" max="100" value="${d.benchmark}" required></label>
        <fieldset class="span-2 mode">
          <legend>Modus</legend>
          <label><input type="radio" name="mode" value="balls" ${isStreak ? '' : 'checked'}> Bälle pro Ziel</label>
          <label><input type="radio" name="mode" value="streak" ${isStreak ? 'checked' : ''}> Serie: <input name="streak" type="number" min="2" max="20" value="${d.streak ?? 5}" class="inline-num"> Treffer in Folge</label>
        </fieldset>
        <div class="span-2">
          <p class="field-label">Ziele</p>
          <div id="steps">${d.steps.map((st) => stepRow(st, isStreak)).join('')}</div>
          <button type="button" class="btn btn-link" data-add-step>${icon('plus', 14)} Ziel hinzufügen</button>
        </div>
        <div class="btn-row span-2">
          <button class="btn btn-primary" type="submit">${icon('check', 16)} Speichern</button>
          ${existing ? `<button class="btn btn-ghost danger" type="button" data-delete-drill>${icon('trash', 16)} Löschen</button>` : ''}
        </div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('#drill-form');
      const stepsEl = modal.querySelector('#steps');
      const streakMode = () => form.querySelector('[name="mode"]:checked').value === 'streak';
      const syncMode = () => {
        const sm = streakMode();
        stepsEl.querySelectorAll('.balls-input').forEach((el) => { el.hidden = sm; });
        // Bei Serie gibt es genau ein Ziel.
        stepsEl.querySelectorAll('.step-row').forEach((row, i) => { row.hidden = sm && i > 0; });
        modal.querySelector('[data-add-step]').hidden = sm;
      };
      form.addEventListener('change', (e) => { if (e.target.name === 'mode') syncMode(); });
      syncMode();
      modal.addEventListener('click', (e) => {
        if (e.target.closest('[data-add-step]') && stepsEl.children.length < 12) {
          stepsEl.insertAdjacentHTML('beforeend', stepRow({}, streakMode()));
          stepsEl.lastElementChild.querySelector('input').focus();
        }
        const rm = e.target.closest('[data-remove-step]');
        if (rm && stepsEl.children.length > 1) rm.closest('.step-row').remove();
        if (e.target.closest('[data-delete-drill]') && confirm(`„${existing.name}“ löschen? Gespeicherte Einheiten bleiben erhalten.`)) {
          store.update((s) => {
            s.customDrills = s.customDrills.filter((x) => x.id !== existing.id);
            if (s.activeRun?.drillId === existing.id) s.activeRun = null;
          });
          close();
          done();
        }
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = new FormData(form);
        const sm = streakMode();
        const rows = [...stepsEl.querySelectorAll('.step-row')].filter((row) => !row.hidden);
        const steps = rows.map((row) => ({
          label: row.querySelector('[name="label"]').value.trim(),
          sub: row.querySelector('[name="sub"]').value.trim(),
          balls: Math.max(1, Math.min(50, Number(row.querySelector('[name="balls"]').value) || 1)),
        })).filter((st) => st.label);
        if (!steps.length) { toast('Mindestens ein Ziel mit Beschreibung angeben.', 'error'); return; }
        const drill = {
          id: existing?.id ?? `custom-${uid()}`,
          name: String(f.get('name')).trim(),
          category: f.get('category'),
          target: f.get('target'),
          minutes: Number(f.get('minutes')),
          benchmark: Math.max(5, Math.min(100, Number(f.get('benchmark')) || 50)),
          streak: sm ? Math.max(2, Math.min(20, Number(f.get('streak')) || 5)) : undefined,
          steps: sm ? steps.slice(0, 1) : steps,
        };
        const balls = drill.steps.reduce((a, st) => a + st.balls, 0);
        drill.summary = sm ? `${drill.streak} Treffer in Folge auf „${drill.steps[0].label}“.` : `${drill.steps.length} Ziel${drill.steps.length > 1 ? 'e' : ''} · ${balls} Bälle · eigener Drill.`;
        drill.description = 'Eigener Drill.';
        store.update((s) => {
          const i = s.customDrills.findIndex((x) => x.id === drill.id);
          if (i >= 0) s.customDrills[i] = drill; else s.customDrills.push(drill);
          if (s.activeRun?.drillId === drill.id && !s.activeRun.shots.length) s.activeRun = null;
        });
        close();
        toast(existing ? 'Drill gespeichert' : 'Drill angelegt', 'ok');
        done();
      });
    },
  });
}
