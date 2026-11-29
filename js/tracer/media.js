// Video-Werkzeuge für den Shot-Tracer: Treffmoment per Ton, Ball-Verfolgung per Bilddifferenz,
// Tracer zeichnen, Video mit eingebrannter Linie exportieren, Demo-Schlag erzeugen.
import { pathPoints, easeFlight, segments, defaultTracer } from './shape.js';

const GOLD = '#E5C158';

/** Bevorzugtes Aufnahmeformat (Safari: MP4, Chrome/Firefox: WebM). */
export function pickMime() {
  const opts = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return opts.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) ?? '';
}

/** Chrome-WebM-Aufnahmen haben keine Dauer im Header → Dauer erzwingen, sonst funktioniert Spulen nicht. */
export async function ensureDuration(video) {
  if (video.readyState < 1) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  if (Number.isFinite(video.duration)) return video.duration;
  await new Promise((r) => {
    video.addEventListener('durationchange', function onChange() {
      if (Number.isFinite(video.duration)) { video.removeEventListener('durationchange', onChange); r(); }
    });
    video.currentTime = 1e6;
  });
  video.currentTime = 0;
  return video.duration;
}

export function seek(video, t) {
  return new Promise((resolve) => {
    const done = () => { video.removeEventListener('seeked', done); resolve(); };
    video.addEventListener('seeked', done);
    video.currentTime = Math.max(0, t);
  });
}

/** Treffmoment = lautester kurzer Knall in der Tonspur. confidence: Verhältnis Spitze zu typischer Lautstärke. */
export async function detectImpact(blob) {
  let ac;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ac.decodeAudioData(await blob.arrayBuffer());
    const data = buf.getChannelData(0);
    const win = Math.max(1, Math.round(buf.sampleRate * 0.01));
    const energies = [];
    for (let i = 0; i + win <= data.length; i += win) {
      let e = 0;
      for (let j = 0; j < win; j++) e += data[i + j] * data[i + j];
      energies.push(e);
    }
    if (!energies.length) return null;
    let best = 0;
    for (let i = 1; i < energies.length; i++) if (energies[i] > energies[best]) best = i;
    const sorted = [...energies].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] || 1e-9;
    return { time: (best * win) / buf.sampleRate, confidence: Math.min(1000, energies[best] / median) };
  } catch {
    return null;
  } finally {
    ac?.close?.();
  }
}

/**
 * Verfolgt den Ball ab dem Treffmoment: helle Pixel, die sich gegenüber dem Vorbild stark verändert haben,
 * in einem Suchfenster um die vorhergesagte Position. Experimentell – funktioniert am besten vor dunklem
 * Hintergrund (Bäume, Abendhimmel, Halle) und mit 60 fps.
 */
export async function autoTrack(video, { t0, start, duration = 2.6, fps = 30, onProgress = () => {} }) {
  const W = 240;
  const H = Math.round((W * video.videoHeight) / video.videoWidth) || 427;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const lum = () => {
    ctx.drawImage(video, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    const g = new Uint8ClampedArray(W * H);
    for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
    return g;
  };
  video.pause();
  await seek(video, t0);
  let prev = lum();
  const sx = start.x * W;
  const sy = start.y * H;
  let last = { x: sx, y: sy };
  let vel = { x: 0, y: -H * 0.035 };
  let acc = { x: 0, y: 0 }; // Schwerkraft + Kurve im Bild
  let seen = { x: sx, y: sy }; // zuletzt tatsächlich gesehene Position
  let lost = 0;
  const pts = [];
  const steps = Math.round(duration * fps);
  for (let i = 1; i <= steps; i++) {
    const t = t0 + i / fps;
    if (t >= video.duration - 0.02) break;
    await seek(video, t);
    const cur = lum();
    const pred = { x: last.x + vel.x + acc.x, y: last.y + vel.y + acc.y };
    // Suchfenster wächst, solange der Ball verloren ist (z. B. Richtungswechsel am Apex).
    const r = pts.length ? Math.max(8, Math.hypot(vel.x, vel.y) * 1.4 + 5) * (1 + lost * 0.6) : H * 0.14;
    let best = null;
    let bestScore = 0;
    const x0 = Math.max(1, Math.floor(pred.x - r));
    const x1 = Math.min(W - 2, Math.ceil(pred.x + r));
    const y0 = Math.max(1, Math.floor(pred.y - r));
    const y1 = Math.min(H - 2, Math.ceil(pred.y + r));
    for (let y = y0; y <= y1; y++) {
      if (y > sy - 3) continue; // Ball muss über der Startposition sein (Schläger/Spieler ignorieren)
      for (let x = x0; x <= x1; x++) {
        const idx = y * W + x;
        const diff = cur[idx] - prev[idx];
        if (diff > 28 && cur[idx] > 150) {
          const score = diff - Math.hypot(x - pred.x, y - pred.y) * 1.2;
          if (score > bestScore) { bestScore = score; best = { x, y }; }
        }
      }
    }
    if (best) {
      let cx = 0; let cy = 0; let n = 0;
      for (let y = Math.max(0, best.y - 4); y <= Math.min(H - 1, best.y + 4); y++) {
        for (let x = Math.max(0, best.x - 4); x <= Math.min(W - 1, best.x + 4); x++) {
          const idx = y * W + x;
          if (cur[idx] - prev[idx] > 20 && cur[idx] > 130) { cx += x; cy += y; n++; }
        }
      }
      const p = n ? { x: cx / n, y: cy / n } : best;
      const steps = lost + 1;
      const nv = { x: (p.x - seen.x) / steps, y: (p.y - seen.y) / steps };
      if (pts.length) {
        acc = { x: acc.x * 0.5 + (nv.x - vel.x) * 0.5, y: acc.y * 0.5 + (nv.y - vel.y) * 0.5 };
        vel = nv;
      } else vel = { x: p.x - sx, y: p.y - sy };
      last = p;
      seen = p;
      pts.push({ t: t - t0, x: p.x / W, y: p.y / H });
      lost = 0;
    } else {
      lost++;
      last = pred;
      vel = { x: vel.x + acc.x, y: vel.y + acc.y };
      if ((pts.length && lost > 6) || lost > 12) break;
    }
    prev = cur;
    onProgress(i / steps);
  }
  return pts;
}

/** Tracer ins Bild zeichnen. progress 0..1 = Anteil der Flugzeit. */
export function drawTracer(ctx, w, h, tracer, progress = 1, { markers = true, handles = false } = {}) {
  if (!tracer || progress <= 0) return;
  const pts = pathPoints(tracer, 90);
  const n = Math.max(2, Math.round(easeFlight(progress) * (pts.length - 1)) + 1);
  const scale = Math.min(w, h);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const stroke = (width, color, blur) => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x * w, pts[0].y * h);
    for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x * w, pts[i].y * h);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.shadowColor = GOLD;
    ctx.shadowBlur = blur;
    ctx.stroke();
  };
  stroke(scale * 0.022, 'rgba(229,193,88,.45)', scale * 0.04);
  stroke(scale * 0.009, '#FFF4CF', scale * 0.015);
  ctx.shadowBlur = 0;
  const head = pts[n - 1];
  if (progress < 1) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(head.x * w, head.y * h, scale * 0.008, 0, Math.PI * 2);
    ctx.fill();
  }
  if (markers && progress >= 1) {
    const A = tracer.A;
    const L = tracer.L;
    ctx.fillStyle = '#D4AF37';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = scale * 0.004;
    ctx.beginPath(); ctx.arc(A.x * w, A.y * h, scale * 0.011, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(L.x * w, L.y * h, scale * 0.03, scale * 0.01, 0, 0, Math.PI * 2); ctx.strokeStyle = GOLD; ctx.stroke();
    ctx.beginPath(); ctx.arc(L.x * w, L.y * h, scale * 0.009, 0, Math.PI * 2); ctx.fill();
    ctx.font = `700 ${Math.round(scale * 0.03)}px system-ui, sans-serif`;
    ctx.fillStyle = '#FFF4CF';
    ctx.textAlign = 'center';
    ctx.fillText('APEX', A.x * w, A.y * h - scale * 0.025);
  }
  if (handles) {
    for (const [p, label] of [[tracer.A, 'A'], [tracer.L, 'L'], [tracer.S, '']]) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, scale * 0.035, 0, Math.PI * 2);
      ctx.fillStyle = label ? 'rgba(19,59,42,.55)' : 'rgba(255,255,255,.15)';
      ctx.fill();
      ctx.lineWidth = scale * 0.005;
      ctx.strokeStyle = label ? GOLD : '#fff';
      ctx.stroke();
      if (label) {
        ctx.fillStyle = '#fff';
        ctx.font = `800 ${Math.round(scale * 0.032)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, p.x * w, p.y * h);
        ctx.textBaseline = 'alphabetic';
      }
    }
  }
  ctx.restore();
}

/** Mini-Tracer als SVG-Pfad (für Vorschaubilder im Archiv). */
export function tracerSvgPath(tracer, w = 100, h = 178) {
  return pathPoints(tracer, 40).map((p, i) => `${i ? 'L' : 'M'}${(p.x * w).toFixed(1)} ${(p.y * h).toFixed(1)}`).join(' ');
}

/** Standbild mit Tracer als JPEG (Vorschaubild). */
export async function makeThumb(video, tracer, t) {
  await seek(video, t);
  const w = 240;
  const h = Math.round((w * video.videoHeight) / video.videoWidth) || 427;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.drawImage(video, 0, 0, w, h);
  drawTracer(ctx, w, h, tracer, 1, { markers: true });
  return cv.toDataURL('image/jpeg', 0.72);
}

/** Exportiert das Video mit eingebrannter Tracer-Linie (läuft in Echtzeit, also wenige Sekunden). */
export async function exportWithTracer(blob, { tracer, impact, flight }, onProgress = () => {}) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.src = url;
  v.playsInline = true;
  v.muted = true;
  await ensureDuration(v);
  const long = Math.max(v.videoWidth, v.videoHeight);
  const k = long > 1920 ? 1920 / long : 1;
  const cv = document.createElement('canvas');
  cv.width = Math.round(v.videoWidth * k);
  cv.height = Math.round(v.videoHeight * k);
  const ctx = cv.getContext('2d');
  const stream = cv.captureStream(30);
  let ac = null;
  try {
    // Ton übernehmen, ohne ihn über die Lautsprecher abzuspielen.
    ac = new (window.AudioContext || window.webkitAudioContext)();
    await ac.resume();
    if (ac.state !== 'running') throw new Error('audio suspended');
    const src = ac.createMediaElementSource(v);
    const dest = ac.createMediaStreamDestination();
    src.connect(dest);
    v.muted = false;
    dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
  } catch { /* ohne Ton exportieren */ }
  const mimeType = pickMime();
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8e6 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((r) => { rec.onstop = r; });
  await seek(v, 0);
  rec.start();
  await v.play();
  await new Promise((resolve) => {
    const frame = () => {
      ctx.drawImage(v, 0, 0, cv.width, cv.height);
      drawTracer(ctx, cv.width, cv.height, tracer, (v.currentTime - impact) / flight);
      ctx.font = `700 ${Math.round(cv.width * 0.035)}px Georgia, serif`;
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.textAlign = 'right';
      ctx.fillText('TrueCarry', cv.width * 0.96, cv.height * 0.05);
      onProgress(v.currentTime / v.duration);
      if (v.ended || v.currentTime >= v.duration - 0.03) resolve(); else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  rec.stop();
  await done;
  v.pause();
  URL.revokeObjectURL(url);
  ac?.close?.();
  return new Blob(chunks, { type: mimeType.split(';')[0] || 'video/webm' });
}

/**
 * Demo-Schlag: zeichnet eine kleine Range-Szene mit fliegendem Ball und Treffgeräusch und nimmt sie
 * als echtes Video auf. Dient zum Ausprobieren ohne Kamera – und als Test für die Ball-Verfolgung.
 */
export async function makeDemoClip(variant = null) {
  const W = 360;
  const H = 640;
  const fps = 30;
  const impact = 1.0;
  const flight = 2.3;
  const total = 4.2;
  const S = { x: 0.5, y: 0.86 };
  const shapes = [
    { name: 'Draw', bias: 0, A: { x: 0.5, y: 0.25 }, L: { x: 0.42, y: 0.45 } },
    { name: 'Fade', bias: 0, A: { x: 0.5, y: 0.22 }, L: { x: 0.58, y: 0.45 } },
    { name: 'Gerade', bias: 0, A: { x: 0.5, y: 0.24 }, L: { x: 0.505, y: 0.45 } },
    { name: 'Slice', bias: -0.06, A: { x: 0.5, y: 0.26 }, L: { x: 0.72, y: 0.47 } },
  ];
  const shape = variant ?? shapes[Math.floor(Math.random() * shapes.length)];
  const truth = { ...defaultTracer(S), bias: shape.bias, A: shape.A, L: shape.L };
  const path = pathPoints(truth, 120);

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const stream = cv.captureStream(fps);
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  await ac.resume().catch(() => {});
  const dest = ac.createMediaStreamDestination();
  // Pausierter Ton (Autoplay-Sperre ohne Tippen) würde die Aufnahme blockieren → dann ohne Ton.
  if (ac.state === 'running') dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  const mimeType = pickMime();
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4e6 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => { rec.onstop = r; });

  const scene = (t) => {
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.45);
    sky.addColorStop(0, '#0d2a20');
    sky.addColorStop(1, '#2c5a45');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.45);
    ctx.fillStyle = '#1b3d2a';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.44);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, H * 0.44 - 10 - 8 * Math.sin(x / 37));
    ctx.lineTo(W, H * 0.46);
    ctx.lineTo(0, H * 0.46);
    ctx.fill();
    const turf = ctx.createLinearGradient(0, H * 0.45, 0, H);
    turf.addColorStop(0, '#3f7a45');
    turf.addColorStop(1, '#214a2c');
    ctx.fillStyle = turf;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);
    ctx.strokeStyle = '#f7f5ee';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(W * 0.505, H * 0.455); ctx.lineTo(W * 0.505, H * 0.425); ctx.stroke();
    ctx.fillStyle = '#D4AF37';
    ctx.beginPath(); ctx.moveTo(W * 0.505, H * 0.425); ctx.lineTo(W * 0.53, H * 0.432); ctx.lineTo(W * 0.505, H * 0.44); ctx.fill();
    // Spieler (Silhouette von hinten) mit Schwung zum Treffmoment
    const swing = Math.max(-1, Math.min(1, (t - impact) * 4));
    ctx.fillStyle = '#10241a';
    ctx.beginPath(); ctx.ellipse(W * 0.38, H * 0.74, W * 0.06, H * 0.08, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(W * 0.38, H * 0.63, W * 0.035, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(W * 0.34, H * 0.8, W * 0.025, H * 0.12);
    ctx.fillRect(W * 0.395, H * 0.8, W * 0.025, H * 0.12);
    ctx.strokeStyle = '#6b7a72';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(W * 0.4, H * 0.73);
    ctx.lineTo(W * (0.49 + 0.12 * swing), H * (0.86 - 0.18 * Math.abs(swing)));
    ctx.stroke();
    // Ball
    let bx = S.x;
    let by = S.y;
    let r = 3.6;
    if (t >= impact) {
      const p = (t - impact) / flight;
      if (p <= 1) {
        const pt = path[Math.round(easeFlight(p) * (path.length - 1))];
        bx = pt.x; by = pt.y; r = 3.6 - 2.2 * p;
      } else {
        bx = -1;
      }
    }
    if (bx >= 0) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(bx * W, by * H, Math.max(1.3, r), 0, Math.PI * 2); ctx.fill();
    }
  };

  scene(0);
  rec.start();
  // Treffgeräusch: kurzer Rausch-Knall
  const len = Math.round(ac.sampleRate * 0.04);
  const noise = ac.createBuffer(1, len, ac.sampleRate);
  const ch = noise.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = ac.createBufferSource();
  src.buffer = noise;
  src.connect(dest);
  src.start(ac.currentTime + impact);

  const t0 = performance.now();
  await new Promise((resolve) => {
    const id = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      scene(t);
      if (t >= total) { clearInterval(id); resolve(); }
    }, 1000 / fps);
  });
  rec.stop();
  await stopped;
  ac.close();
  return { blob: new Blob(chunks, { type: mimeType.split(';')[0] || 'video/webm' }), truth, shape: shape.name, impact };
}

export { segments };
