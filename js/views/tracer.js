// Shot-Tracer – Aufnahme (Kamera mit Ton-Auslöser), Video-Import, Demo-Schlag, Analyse mit
// Auto-Tracking und verschiebbarer Tracer-Linie, Flugkurven-Erkennung, Clip-Archiv und Export.
import * as store from '../store.js';
import { defaultTracer, classify, tracerFromTrack } from '../tracer/shape.js';
import { ensureDuration, seek, detectImpact, autoTrack, drawTracer, makeThumb, exportWithTracer, makeDemoClip, pickMime, tracerSvgPath } from '../tracer/media.js';
import { saveClip, listClips, getClip, deleteClip, storageInfo } from '../tracer/clips.js';
import { esc, icon, toast, uid } from '../ui.js';

let current = null; // Clip in Bearbeitung (nur im Speicher, bis er gespeichert wird)
const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function render(root, params) {
  const [sub, id] = params;
  if (sub === 'live') return renderLive(root);
  if (sub === 'analyze') return renderAnalyze(root);
  if (sub === 'clip' && id) return renderClip(root, id);
  return renderHome(root);
}

function startAnalysis(blob, { impact = null, source, editId = null, tracer = null, flight = null, clubId = null } = {}) {
  if (current?.url) URL.revokeObjectURL(current.url);
  current = { blob, url: URL.createObjectURL(blob), impact, source, editId, tracer, flight: flight ?? 2.4, clubId, tracked: [], impactConfidence: impact != null ? 99 : null };
  location.hash = '#/tracer/analyze';
}

/* ---------- Start & Archiv ---------- */

function renderHome(root) {
  root.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Shot-Tracer</p>
      <h1>Ballflug sichtbar machen</h1>
      <p class="lead">Handy hinter dir auf die Ziellinie stellen, schlagen – TrueCarry erkennt den Treffmoment am Ton und zeichnet die Flugbahn wie im TV ein.</p>
    </header>
    <div class="tracer-actions">
      <a class="tracer-action primary" href="#/tracer/live">${icon('camera', 28)}<span><strong>Kamera starten</strong><small>Aufnahme startet automatisch beim Schlag</small></span></a>
      <label class="tracer-action">${icon('upload', 28)}<span><strong>Video importieren</strong><small>Clip aus der Galerie analysieren</small></span><input type="file" accept="video/*" class="sr-only" id="import-video"></label>
      <button class="tracer-action" data-action="demo">${icon('play', 28)}<span><strong>Demo-Schlag</strong><small>Ausprobieren ohne Kamera</small></span></button>
    </div>
    <div class="main-side">
      <section class="card">
        <div class="card-head"><h2>Clip-Archiv</h2><span class="muted small" id="storage"></span></div>
        <div id="archive"><p class="loading">Lade Clips …</p></div>
      </section>
      <aside class="stack">
        <section class="card">
          <h2>Flugkurven je Schläger</h2>
          <div id="shape-stats"><p class="muted">Erscheint, sobald Clips gespeichert sind.</p></div>
        </section>
        <section class="card">
          <h2>So klappt's am besten</h2>
          <ol class="steps small">
            <li>Handy 2–3 m <b>hinter dir</b> auf Hüfthöhe, genau auf der Ziellinie (Bag-Clip oder Stativ).</li>
            <li>Ball ins Kästchen der Ausrichtungshilfe, gelbe Linie aufs Ziel.</li>
            <li>Dunkler Hintergrund (Bäume, Abend, Halle) und 60 fps verbessern das Auto-Tracking.</li>
            <li>Erkennt das Auto-Tracking den Ball nicht, ziehst du Apex und Landepunkt einfach selbst.</li>
          </ol>
        </section>
      </aside>
    </div>`;

  root.querySelector('#import-video').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) startAnalysis(file, { source: 'Import' });
  });
  root.onclick = async (e) => {
    const btn = e.target.closest('[data-action="demo"]');
    if (!btn) return;
    if (!window.MediaRecorder) { toast('Dein Browser kann keine Videos aufnehmen.', 'error'); return; }
    btn.disabled = true;
    btn.querySelector('small').textContent = 'Demo wird aufgenommen (4 s) …';
    try {
      const demo = await makeDemoClip();
      startAnalysis(demo.blob, { source: `Demo (${demo.shape})`, impact: demo.impact });
    } catch {
      toast('Demo konnte nicht erzeugt werden.', 'error');
      btn.disabled = false;
    }
  };

  (async () => { try {
    const [clips, info] = await Promise.all([listClips(), storageInfo()]);
    if (info) root.querySelector('#storage').textContent = `${clips.length} Clips · ${info.usageMB} MB belegt`;
    const archive = root.querySelector('#archive');
    if (!archive) return;
    archive.innerHTML = clips.length
      ? `<div class="clip-grid">${clips.map((c) => `
          <a class="clip-card" href="#/tracer/clip/${esc(c.id)}">
            <img src="${c.thumb}" alt="" loading="lazy">
            <span class="clip-shape">${esc(c.result.label)}</span>
            <span class="clip-meta"><strong>${esc(c.clubName ?? 'Schläger?')}</strong><small>${dateFmt.format(c.date)}</small></span>
          </a>`).join('')}</div>`
      : `<div class="empty">
          <svg viewBox="0 0 100 120" width="70" aria-hidden="true"><path d="M50 110 C 52 50, 60 20, 72 44" fill="none" stroke="#E5C158" stroke-width="4" stroke-linecap="round" opacity=".5"/><circle cx="50" cy="110" r="4" fill="#D4AF37"/></svg>
          <p>Noch keine Clips. Starte die Kamera oder probiere den Demo-Schlag.</p></div>`;
    const byClub = {};
    for (const c of clips) {
      const key = c.clubName ?? 'Ohne Schläger';
      (byClub[key] ??= {})[c.result.family] = ((byClub[key] ??= {})[c.result.family] ?? 0) + 1;
    }
    const statsEl = root.querySelector('#shape-stats');
    if (clips.length && statsEl) {
      statsEl.innerHTML = `<ul class="shape-stats">${Object.entries(byClub).map(([club, fam]) => {
        const total = Object.values(fam).reduce((a, b) => a + b, 0);
        const top = Object.entries(fam).sort((a, b) => b[1] - a[1]);
        return `<li><strong>${esc(club)}</strong><span>${top.map(([f, n]) => `${esc(f)} ${Math.round((n / total) * 100)} %`).join(' · ')}</span><small>${total} Clip${total > 1 ? 's' : ''}</small></li>`;
      }).join('')}</ul>`;
    }
  } catch {
    const archive = root.querySelector('#archive');
    if (archive) archive.innerHTML = '<p class="rec-warn">Das Clip-Archiv ist in diesem Browser nicht verfügbar (privater Modus?).</p>';
  } })();
}

/* ---------- Kamera ---------- */

function renderLive(root) {
  let stream = null;
  let recorder = null;
  let ac = null;
  let raf = 0;
  let cycleTimer = 0;
  let mode = 'auto';
  let state = 'idle'; // idle | armed | recording | finishing
  let recStart = 0;
  let impactAt = null;
  let baseline = 0.01;

  root.innerHTML = `
    <header class="run-head">
      <a class="icon-btn" href="#/tracer" aria-label="Zurück">${icon('back')}</a>
      <div><p class="eyebrow">Shot-Tracer</p><h1 class="run-title">Aufnahme</h1></div>
    </header>
    <div class="live-layout">
      <div class="cam-box live-cam">
        <video id="cam" playsinline muted autoplay></video>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="cam-overlay" aria-hidden="true">
          <line x1="50" y1="100" x2="50" y2="18" stroke="#E5C158" stroke-width=".5" stroke-dasharray="2 2"/>
          <rect x="43" y="80" width="14" height="11" rx="1.5" fill="none" stroke="#F7F5EE" stroke-width=".5"/>
          <line x1="0" y1="45" x2="100" y2="45" stroke="rgba(255,255,255,.25)" stroke-width=".3"/>
        </svg>
        <div class="live-status" id="live-status">Kamera wird gestartet …</div>
        <div class="level" aria-hidden="true"><i id="level"></i></div>
      </div>
      <section class="card live-panel">
        <div class="seg" role="radiogroup" aria-label="Auslöser">
          <button class="seg-btn is-active" data-mode="auto" role="radio" aria-checked="true">Auto (Ton)</button>
          <button class="seg-btn" data-mode="manual" role="radio" aria-checked="false">Manuell</button>
        </div>
        <p class="muted small" id="mode-hint">Bereit machen, dann „Scharf schalten“. Der Treffgeräusch-Knall startet die Analyse automatisch.</p>
        <button class="rec-btn" id="rec-btn" disabled><span></span><b>Scharf schalten</b></button>
        <p class="muted small">Ball ins Kästchen, gelbe Linie aufs Ziel. Nichts wird hochgeladen – Clips bleiben auf dem Gerät.</p>
      </section>
    </div>`;

  const statusEl = root.querySelector('#live-status');
  const btn = root.querySelector('#rec-btn');
  const setStatus = (t) => { statusEl.textContent = t; };
  const setBtn = (label, rec = false) => { btn.querySelector('b').textContent = label; btn.classList.toggle('is-rec', rec); };

  function newRecorder() {
    const mimeType = pickMime();
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8e6 });
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      if (rec.discard) return;
      const blob = new Blob(chunks, { type: mimeType.split(';')[0] || 'video/webm' });
      startAnalysis(blob, { source: 'Kamera', impact: impactAt != null ? Math.max(0, impactAt - 0.03) : null });
    };
    return rec;
  }

  function arm() {
    impactAt = null;
    recorder = newRecorder();
    recorder.start(250);
    recStart = performance.now();
    state = mode === 'auto' ? 'armed' : 'recording';
    if (mode === 'auto') {
      setStatus('Scharf – warte auf Schlag …');
      setBtn('Abbrechen', true);
      // Ohne Schlag nach 20 s neu starten, damit die Aufnahme klein bleibt.
      clearTimeout(cycleTimer);
      cycleTimer = setTimeout(() => { if (state === 'armed') { recorder.discard = true; recorder.stop(); arm(); } }, 20000);
    } else {
      setStatus('Aufnahme läuft …');
      setBtn('Stopp & analysieren', true);
    }
  }

  function finish() {
    state = 'finishing';
    clearTimeout(cycleTimer);
    setStatus('Schlag erkannt – Analyse startet …');
    navigator.vibrate?.(60);
    setTimeout(() => recorder?.state === 'recording' && recorder.stop(), 3500);
  }

  function meter(analyser) {
    const data = new Float32Array(analyser.fftSize);
    const tick = () => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      const rms = Math.sqrt(sum / data.length);
      root.querySelector('#level')?.style.setProperty('width', `${Math.min(100, rms * 400)}%`);
      if (state === 'armed' && performance.now() - recStart > 600 && rms > Math.max(0.12, baseline * 7)) {
        impactAt = (performance.now() - recStart) / 1000;
        finish();
      }
      baseline = baseline * 0.97 + rms * 0.03;
      raf = requestAnimationFrame(tick);
    };
    tick();
  }

  (async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { setStatus('Kamera-Aufnahme wird von diesem Browser nicht unterstützt.'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } },
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        mode = 'manual';
        toast('Kein Mikrofon – nur manuelle Aufnahme möglich.', 'error');
      } catch {
        setStatus('Kein Kamerazugriff. Erlaube Kamera (und Mikrofon) in den Browser-Einstellungen.');
        return;
      }
    }
    root.querySelector('#cam').srcObject = stream;
    if (stream.getAudioTracks().length) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      await ac.resume().catch(() => {});
      const analyser = ac.createAnalyser();
      analyser.fftSize = 1024;
      ac.createMediaStreamSource(stream).connect(analyser);
      meter(analyser);
    }
    btn.disabled = false;
    syncMode();
    setStatus(mode === 'auto' ? 'Bereit' : 'Bereit für manuelle Aufnahme');
  })();

  function syncMode() {
    root.querySelectorAll('[data-mode]').forEach((b) => { const on = b.dataset.mode === mode; b.classList.toggle('is-active', on); b.setAttribute('aria-checked', on); });
    root.querySelector('#mode-hint').textContent = mode === 'auto'
      ? 'Bereit machen, dann „Scharf schalten“. Das Treffgeräusch startet die Analyse automatisch.'
      : 'Aufnahme selbst starten und nach dem Schlag stoppen. Der Treffmoment wird danach aus dem Ton gesucht.';
    setBtn(mode === 'auto' ? 'Scharf schalten' : 'Aufnahme starten');
  }

  root.onclick = (e) => {
    const m = e.target.closest('[data-mode]');
    if (m && state === 'idle') { mode = m.dataset.mode; syncMode(); return; }
    if (!e.target.closest('#rec-btn') || !stream) return;
    if (state === 'idle') arm();
    else if (state === 'armed') { recorder.discard = true; recorder.stop(); state = 'idle'; clearTimeout(cycleTimer); syncMode(); setStatus('Bereit'); }
    else if (state === 'recording') { state = 'finishing'; recorder.stop(); }
  };

  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(cycleTimer);
    if (recorder?.state === 'recording' && state !== 'finishing') { recorder.discard = true; recorder.stop(); }
    stream?.getTracks().forEach((t) => t.stop());
    ac?.close?.();
  };
}

/* ---------- Analyse ---------- */

function renderAnalyze(root) {
  if (!current) { location.hash = '#/tracer'; return; }
  const c = current;
  const clubs = store.get().clubs.filter((x) => x.type !== 'putter');
  let raf = 0;
  let dragging = null;
  let placing = !c.tracer; // erster Schritt: Ball antippen
  let aspect = 9 / 16;
  let tracking = false;

  root.innerHTML = `
    <header class="run-head">
      <button class="icon-btn" data-action="discard" aria-label="Verwerfen">${icon('back')}</button>
      <div><p class="eyebrow">Shot-Tracer · ${esc(c.source)}</p><h1 class="run-title">Analyse</h1></div>
    </header>
    <div class="analyze-layout">
      <div class="clip-col">
        <div class="clip-stage" id="stage">
          <video id="clip" playsinline muted preload="auto" src="${c.url}"></video>
          <canvas id="overlay"></canvas>
          <div class="stage-hint" id="stage-hint"></div>
        </div>
        <div class="player-bar">
          <button class="icon-btn" data-action="play" aria-label="Abspielen">${icon('play', 18)}</button>
          <button class="icon-btn" data-action="frame-back" aria-label="Ein Bild zurück">${icon('back', 18)}</button>
          <input type="range" id="scrub" min="0" max="1000" value="0" aria-label="Zeitpunkt">
          <button class="icon-btn" data-action="frame-fwd" aria-label="Ein Bild vor">${icon('chevron', 18)}</button>
        </div>
        <p class="muted small center" id="time-info"></p>
      </div>
      <div class="stack">
        <section class="card">
          <ol class="tracer-steps">
            <li id="st-impact"><b>Treffmoment</b><span id="impact-text">wird aus dem Ton gesucht …</span><button class="btn btn-link btn-sm" data-action="set-impact">Aktuelles Bild ist der Treffmoment</button></li>
            <li id="st-ball"><b>Ball antippen</b><span>Tippe im Bild auf den Ball vor dem Schlag.</span></li>
            <li id="st-track"><b>Auto-Tracer</b><span id="track-text">Verfolgt den Ball automatisch (experimentell).</span><button class="btn btn-primary btn-sm" data-action="track" disabled>${icon('tracer', 14)} Auto-Tracer starten</button></li>
            <li id="st-edit"><b>Feinjustieren</b><span>Ziehe <b>A</b> (Apex) und <b>L</b> (Landepunkt) an die richtige Stelle.</span>
              <label class="bias">Startrichtung <input type="range" id="bias" min="-60" max="60" value="0"> </label></li>
          </ol>
        </section>
        <section class="card result" id="result"></section>
      </div>
    </div>`;

  const video = root.querySelector('#clip');
  const canvas = root.querySelector('#overlay');
  const ctx = canvas.getContext('2d');
  const scrub = root.querySelector('#scrub');
  const hint = root.querySelector('#stage-hint');

  function sizeCanvas() {
    const r = video.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
  }

  function drawOverlay() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const w = canvas.width;
    const h = canvas.height;
    if (c.tracked.length) {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (const p of c.tracked) { ctx.beginPath(); ctx.arc(p.x * w, p.y * h, Math.max(2, w * 0.006), 0, Math.PI * 2); ctx.fill(); }
    }
    if (!c.tracer) return;
    if (!video.paused && c.impact != null) {
      drawTracer(ctx, w, h, c.tracer, (video.currentTime - c.impact) / c.flight);
    } else {
      drawTracer(ctx, w, h, c.tracer, 1, { markers: false, handles: true });
    }
  }

  function loop() {
    if (!video.paused) {
      scrub.value = Math.round((video.currentTime / video.duration) * 1000);
      drawOverlay();
    }
    raf = requestAnimationFrame(loop);
  }

  function updateSteps() {
    const done = (id, ok) => root.querySelector(id).classList.toggle('is-done', ok);
    done('#st-impact', c.impact != null);
    done('#st-ball', Boolean(c.tracer));
    done('#st-track', c.tracked.length > 0);
    root.querySelector('#st-ball').classList.toggle('is-current', placing);
    root.querySelector('[data-action="track"]').disabled = !c.tracer || c.impact == null || tracking;
    root.querySelector('#impact-text').textContent = c.impact == null ? 'Nicht erkannt – spule zum Treffmoment und tippe unten.' : `bei ${c.impact.toFixed(2)} s${c.impactConfidence != null && c.impactConfidence < 15 ? ' (unsicher – bitte prüfen)' : ''}`;
    hint.textContent = placing ? 'Tippe auf den Ball' : '';
    hint.hidden = !placing;
    if (c.tracer) root.querySelector('#bias').value = Math.round(c.tracer.bias * 100);
    renderResult();
  }

  function renderResult() {
    const el = root.querySelector('#result');
    if (!c.tracer) { el.innerHTML = '<p class="muted">Das Ergebnis erscheint, sobald der Ball markiert ist.</p>'; return; }
    const r = classify(c.tracer, aspect);
    const lastClub = c.clubId ?? store.get().lastTracerClub ?? 'i7';
    el.innerHTML = `
      <p class="eyebrow">Flugkurve</p>
      <div class="result-shape">${esc(r.label)}</div>
      <dl class="tracer-stats">
        <div><dt>Start</dt><dd>${esc(r.startText)}</dd></div>
        <div><dt>Kurve</dt><dd>${esc(r.curveText)}</dd></div>
        <div><dt>Höhe</dt><dd>${esc(r.height)}</dd></div>
      </dl>
      <p class="${r.inCorridor ? 'ok-line' : 'muted'} small">${r.inCorridor ? `${icon('check', 16)} Im Zielkorridor gelandet` : 'Außerhalb des Zielkorridors gelandet'}</p>
      <label class="field-label" for="clip-club">Schläger</label>
      <select id="clip-club">${clubs.map((x) => `<option value="${esc(x.id)}" ${x.id === lastClub ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn btn-gold" data-action="save">${icon('check', 16)} ${c.editId ? 'Änderungen speichern' : 'Clip speichern'}</button>
        <button class="btn btn-ghost" data-action="play">${icon('play', 16)} Ansehen</button>
      </div>`;
  }

  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!video.paused) video.pause();
    const p = point(e);
    if (placing) {
      c.tracer = defaultTracer(p);
      c.tracked = [];
      placing = false;
      updateSteps();
      drawOverlay();
      return;
    }
    if (!c.tracer) return;
    const near = (q) => Math.hypot((q.x - p.x) * aspect, q.y - p.y) < 0.06;
    dragging = near(c.tracer.A) ? 'A' : near(c.tracer.L) ? 'L' : near(c.tracer.S) ? 'S' : null;
    if (dragging) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const p = point(e);
    if (dragging === 'A') p.y = Math.min(p.y, c.tracer.S.y - 0.08);
    c.tracer[dragging] = p;
    drawOverlay();
  });
  const endDrag = () => { if (dragging) { dragging = null; renderResult(); } };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  root.oninput = (e) => {
    if (e.target.id === 'scrub' && Number.isFinite(video.duration)) {
      video.pause();
      video.currentTime = (Number(e.target.value) / 1000) * video.duration;
    }
    if (e.target.id === 'bias' && c.tracer) {
      c.tracer.bias = Number(e.target.value) / 100;
      drawOverlay();
      renderResult();
    }
  };

  video.addEventListener('seeked', () => {
    root.querySelector('#time-info').textContent = `${video.currentTime.toFixed(2)} s von ${video.duration.toFixed(1)} s`;
    if (video.paused) drawOverlay();
  });
  video.addEventListener('pause', drawOverlay);

  root.onclick = async (e) => {
    const a = e.target.closest('[data-action]')?.dataset.action;
    if (!a) return;
    const fps = 30;
    switch (a) {
      case 'play':
        if (video.paused) {
          const from = c.impact != null ? Math.max(0, c.impact - 0.6) : 0;
          if (video.currentTime >= video.duration - 0.05 || Math.abs(video.currentTime - from) > 0.01) await seek(video, from);
          video.play();
        } else video.pause();
        break;
      case 'frame-back': video.pause(); await seek(video, video.currentTime - 1 / fps); break;
      case 'frame-fwd': video.pause(); await seek(video, video.currentTime + 1 / fps); break;
      case 'set-impact': c.impact = video.currentTime; c.impactConfidence = 99; updateSteps(); break;
      case 'track': {
        tracking = true;
        updateSteps();
        const text = root.querySelector('#track-text');
        const res = await autoTrack(video, { t0: c.impact, start: c.tracer.S, onProgress: (p) => { text.textContent = `Analysiere Bilder … ${Math.round(p * 100)} %`; } });
        c.tracked = res;
        const fit = tracerFromTrack(res, c.tracer.S, c.tracer);
        c.tracer = fit.tracer;
        c.flight = fit.flight;
        tracking = false;
        text.textContent = fit.quality === 'good' ? `Ball in ${res.length} Bildern gefunden – Flugbahn berechnet. Bitte kurz prüfen.`
          : fit.quality === 'partial' ? `Abflug erkannt (${res.length} Bilder) – Startrichtung übernommen. Apex & Landepunkt bitte ziehen.`
            : 'Ball nicht gefunden – setze Apex & Landepunkt per Hand.';
        await seek(video, c.impact);
        updateSteps();
        drawOverlay();
        break;
      }
      case 'save': {
        const btn = e.target.closest('button');
        btn.disabled = true;
        const club = clubs.find((x) => x.id === root.querySelector('#clip-club').value);
        try {
          const thumb = await makeThumb(video, c.tracer, Math.max(0, (c.impact ?? 0) + 0.05));
          const meta = {
            id: c.editId ?? uid(),
            date: c.date ?? Date.now(),
            clubId: club?.id ?? null,
            clubName: club?.name ?? null,
            tracer: c.tracer,
            flight: c.flight,
            impact: c.impact ?? 0,
            aspect,
            result: classify(c.tracer, aspect),
            thumb,
            source: c.source,
            mime: c.blob.type,
          };
          await saveClip(meta, c.editId ? null : c.blob);
          store.update((s) => { s.lastTracerClub = club?.id; });
          toast('Clip gespeichert', 'ok');
          URL.revokeObjectURL(c.url);
          current = null;
          location.hash = `#/tracer/clip/${meta.id}`;
        } catch (err) {
          btn.disabled = false;
          toast(err.message || 'Speichern fehlgeschlagen', 'error');
        }
        break;
      }
      case 'discard':
        if (c.editId || confirm('Analyse verwerfen? Der Clip wird nicht gespeichert.')) {
          URL.revokeObjectURL(c.url);
          current = null;
          location.hash = c.editId ? `#/tracer/clip/${c.editId}` : '#/tracer';
        }
        break;
      default:
    }
  };

  (async () => {
    try {
      await ensureDuration(video);
    } catch {
      toast('Video konnte nicht geladen werden.', 'error');
      return;
    }
    aspect = video.videoWidth / video.videoHeight || aspect;
    const stage = root.querySelector('#stage');
    stage.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
    // Bühne exakt so groß wie das Video (keine schwarzen Ränder) – sonst stimmen Tipp-Koordinaten nicht.
    stage.style.width = `min(100%, calc(74vh * ${aspect}))`;
    sizeCanvas();
    if (c.impact == null) {
      const imp = await detectImpact(c.blob);
      if (imp && imp.confidence > 6) { c.impact = imp.time; c.impactConfidence = imp.confidence; }
    }
    await seek(video, c.impact != null ? Math.max(0, c.impact - 0.05) : 0);
    updateSteps();
    drawOverlay();
    loop();
  })();
  const onResize = () => { sizeCanvas(); drawOverlay(); };
  window.addEventListener('resize', onResize);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    video.pause();
  };
}

/* ---------- Clip-Ansicht ---------- */

function renderClip(root, id) {
  let raf = 0;
  let url = null;
  root.innerHTML = '<p class="loading">Lade Clip …</p>';

  (async () => {
    const { meta, blob } = await getClip(id).catch(() => ({}));
    if (!meta || !blob) { location.hash = '#/tracer'; return; }
    url = URL.createObjectURL(blob);
    const r = meta.result;
    root.innerHTML = `
      <header class="run-head">
        <a class="icon-btn" href="#/tracer" aria-label="Zum Archiv">${icon('back')}</a>
        <div><p class="eyebrow">${dateFmt.format(meta.date)} · ${esc(meta.source ?? '')}</p><h1 class="run-title">${esc(meta.clubName ?? 'Clip')}</h1></div>
        <button class="icon-btn" data-action="delete" aria-label="Clip löschen">${icon('trash')}</button>
      </header>
      <div class="analyze-layout">
        <div class="clip-col">
          <div class="clip-stage" style="aspect-ratio:${meta.aspect}; width:min(100%, calc(74vh * ${meta.aspect}))">
            <video id="clip" playsinline muted loop autoplay src="${url}"></video>
            <canvas id="overlay"></canvas>
          </div>
        </div>
        <div class="stack">
          <section class="card result">
            <p class="eyebrow">Flugkurve</p>
            <div class="result-shape">${esc(r.label)}</div>
            <dl class="tracer-stats">
              <div><dt>Start</dt><dd>${esc(r.startText)}</dd></div>
              <div><dt>Kurve</dt><dd>${esc(r.curveText)}</dd></div>
              <div><dt>Höhe</dt><dd>${esc(r.height)}</dd></div>
            </dl>
            <p class="${r.inCorridor ? 'ok-line' : 'muted'} small">${r.inCorridor ? `${icon('check', 16)} Im Zielkorridor gelandet` : 'Außerhalb des Zielkorridors'}</p>
          </section>
          <section class="card">
            <h2>Teilen & Bearbeiten</h2>
            <p class="muted small">Export als Video mit eingebrannter Tracer-Linie – z. B. für deinen Golf-Pro.</p>
            <div class="btn-row">
              <button class="btn btn-primary" data-action="export">${icon('download', 16)} Video exportieren</button>
              <button class="btn btn-ghost" data-action="edit">${icon('edit', 16)} Tracer bearbeiten</button>
            </div>
            <p class="small muted" id="export-status"></p>
          </section>
        </div>
      </div>`;

    const video = root.querySelector('#clip');
    const canvas = root.querySelector('#overlay');
    const ctx = canvas.getContext('2d');
    await ensureDuration(video).catch(() => {});
    video.play().catch(() => {});
    const loop = () => {
      const rect = video.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(rect.width * dpr)) { canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr); }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawTracer(ctx, canvas.width, canvas.height, meta.tracer, (video.currentTime - meta.impact) / meta.flight);
      raf = requestAnimationFrame(loop);
    };
    loop();

    root.onclick = async (e) => {
      const a = e.target.closest('[data-action]')?.dataset.action;
      if (a === 'delete' && confirm('Clip endgültig löschen?')) {
        await deleteClip(id);
        toast('Clip gelöscht');
        location.hash = '#/tracer';
      }
      if (a === 'edit') {
        startAnalysis(blob, { source: meta.source, editId: meta.id, impact: meta.impact, tracer: structuredClone(meta.tracer), flight: meta.flight, clubId: meta.clubId });
        current.date = meta.date;
      }
      if (a === 'export') {
        const btn = e.target.closest('button');
        const status = root.querySelector('#export-status');
        btn.disabled = true;
        try {
          const out = await exportWithTracer(blob, meta, (p) => { status.textContent = `Rendere Video … ${Math.round(p * 100)} %`; });
          const ext = out.type.includes('mp4') ? 'mp4' : 'webm';
          const file = new File([out], `truecarry-${(meta.clubName ?? 'schlag').toLowerCase().replace(/\s+/g, '-')}-${r.label.toLowerCase()}.${ext}`, { type: out.type });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], title: `TrueCarry – ${r.label}` }).catch(() => {});
          } else {
            const a2 = document.createElement('a');
            a2.href = URL.createObjectURL(file);
            a2.download = file.name;
            a2.click();
            setTimeout(() => URL.revokeObjectURL(a2.href), 2000);
          }
          status.textContent = `Fertig: ${file.name} (${(out.size / 1048576).toFixed(1)} MB)`;
        } catch {
          status.textContent = 'Export in diesem Browser nicht möglich.';
        }
        btn.disabled = false;
      }
    };
  })();

  return () => {
    cancelAnimationFrame(raf);
    if (url) URL.revokeObjectURL(url);
  };
}

export { tracerSvgPath };
