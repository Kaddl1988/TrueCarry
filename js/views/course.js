// Platz-GPS – Distanzen zum Grün (vorne/Mitte/hinten), Hindernisse, Lochskizze mit Layup-Messung,
// Schlaglängen messen. Platzdaten aus OpenStreetMap, einmal geladen auch offline nutzbar.
import * as store from '../store.js';
import { fetchOSM, courseChoices, buildCourse, greenDistances, hazardsAhead, centroid, distToPolyline, haversine, projector } from '../geo.js';
import { recommend } from '../calc.js';
import { esc, icon, toast } from '../ui.js';
import { d, fmt, getUnit } from '../units.js';

let raw = null; // alle Plätze der letzten Abfrage (nur im Speicher)
let tapPoint = null;

export function caddieTabs(active) {
  return `<div class="seg caddie-tabs" role="tablist" aria-label="Caddie-Modus">
    <a class="seg-btn${active === 'gps' ? ' is-active' : ''}" role="tab" aria-selected="${active === 'gps'}" href="#/caddie/gps">${icon('locate', 16)} Platz-GPS</a>
    <a class="seg-btn${active === 'calc' ? ' is-active' : ''}" role="tab" aria-selected="${active === 'calc'}" href="#/caddie">${icon('caddie', 16)} Plays-Like-Rechner</a>
  </div>`;
}

function holeList(course) {
  if (course.holes.length) return course.holes;
  // Ohne Loch-Daten: jedes Grün als Ziel.
  return course.greens.map((g, i) => ({ id: g.id, ref: null, par: null, name: `Grün ${i + 1}`, line: null, greenId: g.id }));
}

const greenOf = (course, hole) => course.greens.find((g) => g.id === hole?.greenId) ?? null;
const holeLabel = (h) => (h.ref ? `Loch ${esc(h.ref)}` : esc(h.name ?? 'Ziel'));

function nearestHoleIdx(course, player) {
  const list = holeList(course);
  let best = 0;
  let bd = Infinity;
  list.forEach((h, i) => {
    const dist = h.line ? distToPolyline(player, h.line) : haversine(player, centroid(greenOf(course, h).poly));
    if (dist < bd) { bd = dist; best = i; }
  });
  return best;
}

/** Schematische Lochskizze: Abschlag → Grün zeigt nach oben. Antippen misst Layup-Distanzen. */
function holeMap(course, hole, player, hazards) {
  const green = greenOf(course, hole);
  if (!green) return '';
  const gC = centroid(green.poly);
  const origin = hole.line?.[0] ?? player ?? gC;
  const pr = projector(origin);
  const axis = pr.toXY(gC);
  const ang = Math.atan2(axis.x, axis.y);
  const cs = Math.cos(ang);
  const sn = Math.sin(ang);
  const rot = (p) => { const q = pr.toXY(p); return { x: q.x * cs - q.y * sn, y: q.x * sn + q.y * cs }; };
  const pts = [...(hole.line ?? [origin]), ...green.poly, ...(player ? [player] : []), ...hazards.flatMap((h) => h.poly)].map(rot);
  const minX = Math.min(...pts.map((p) => p.x)) - 25;
  const maxX = Math.max(...pts.map((p) => p.x)) + 25;
  const minY = Math.min(...pts.map((p) => p.y)) - 20;
  const maxY = Math.max(...pts.map((p) => p.y)) + 20;
  const W = 220;
  const H = 340;
  const scale = Math.min(W / (maxX - minX), H / (maxY - minY));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  const sx = (p) => ox + (p.x - minX) * scale;
  const sy = (p) => H - oy - (p.y - minY) * scale;
  const path = (poly) => poly.map(rot).map((p, i) => `${i ? 'L' : 'M'}${sx(p).toFixed(1)} ${sy(p).toFixed(1)}`).join(' ') + 'Z';
  const P = (p) => { const r = rot(p); return { x: sx(r), y: sy(r) }; };

  let svg = '';
  if (hole.line) {
    const line = hole.line.map(P).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    svg += `<path d="${line}" class="hm-fairway" style="stroke-width:${Math.max(10, 32 * scale)}"/>`;
    svg += `<path d="${line}" class="hm-line"/>`;
    const tee = P(hole.line[0]);
    svg += `<rect x="${tee.x - 5}" y="${tee.y - 4}" width="10" height="8" rx="2" class="hm-tee"/>`;
  }
  for (const h of hazards) svg += `<path d="${path(h.poly)}" class="hm-${h.type}"/>`;
  svg += `<path d="${path(green.poly)}" class="hm-green"/>`;
  const gp = P(gC);
  svg += `<line x1="${gp.x}" y1="${gp.y}" x2="${gp.x}" y2="${gp.y - 18}" class="hm-pin"/><path d="M${gp.x} ${gp.y - 18} l9 3 -9 3z" class="hm-flag"/>`;
  if (player) {
    const pp = P(player);
    const inView = pp.x > -10 && pp.x < W + 10 && pp.y > -10 && pp.y < H + 10;
    if (inView) {
      svg += `<line x1="${pp.x}" y1="${pp.y}" x2="${gp.x}" y2="${gp.y}" class="hm-aim"/>`;
      svg += `<circle cx="${pp.x}" cy="${pp.y}" r="7" class="hm-me-halo"/><circle cx="${pp.x}" cy="${pp.y}" r="4.5" class="hm-me"/>`;
    }
  }
  if (tapPoint) {
    const tp = P(tapPoint);
    const toGreen = haversine(tapPoint, gC);
    const fromMe = player ? haversine(player, tapPoint) : null;
    if (player) { const pp = P(player); svg += `<line x1="${pp.x}" y1="${pp.y}" x2="${tp.x}" y2="${tp.y}" class="hm-tapline"/>`; }
    svg += `<line x1="${tp.x}" y1="${tp.y}" x2="${gp.x}" y2="${gp.y}" class="hm-tapline"/><circle cx="${tp.x}" cy="${tp.y}" r="6" class="hm-tap"/>`;
    const lx = tp.x > W - 70 ? tp.x - 8 : tp.x + 10;
    const anchor = tp.x > W - 70 ? 'end' : 'start';
    svg += `<text x="${lx}" y="${tp.y - 4}" text-anchor="${anchor}" class="hm-label">${fromMe != null ? `↑ ${fmt(fromMe)}` : ''}</text><text x="${lx}" y="${tp.y + 11}" text-anchor="${anchor}" class="hm-label">⚑ ${fmt(toGreen)}</text>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="hole-map" role="img" aria-label="Lochskizze – antippen, um Layup-Distanzen zu messen"
    data-ang="${ang}" data-minx="${minX}" data-miny="${minY}" data-scale="${scale}" data-ox="${ox}" data-oy="${oy}" data-h="${H}"
    data-olat="${origin.lat}" data-olon="${origin.lon}">${svg}</svg>`;
}

export function render(root) {
  let watchId = null;
  let wakeLock = null;
  let player = null;
  let accuracy = null;
  let gpsError = null;
  let loading = null;

  function draw() {
    const s = store.get();
    const course = s.course;
    const u = getUnit();

    let body = '';
    if (!course) {
      const choices = raw && player ? courseChoices(raw, player) : [];
      body = `
        <section class="card">
          <h2>${icon('flag', 20)} Platz laden</h2>
          <p>TrueCarry sucht per GPS den Golfplatz in deiner Nähe und lädt Grüns, Bahnen, Bunker und Wasser aus OpenStreetMap. Einmal geladen, funktioniert alles auch ohne Netz.</p>
          ${loading ? `<p class="loading">${esc(loading)}</p>` : `<button class="btn btn-gold" data-action="load">${icon('locate', 16)} Platz in der Nähe laden</button>`}
          <p class="muted small">Dein Standort (auf ~100 m gerundet) wird nur für die Kartenabfrage an den OpenStreetMap-Dienst Overpass gesendet. Tipp: im Clubhaus mit WLAN laden.</p>
          ${choices.length > 1 ? `<div class="course-choices"><p class="field-label">Mehrere Plätze gefunden:</p>${choices.map((c) => `<button class="choice" data-course="${esc(c.id)}"><strong>${esc(c.name)}</strong><small>${c.holes ? `${c.holes} Löcher` : 'nur Grüns'} · ${fmt(c.dist)} entfernt</small></button>`).join('')}</div>` : ''}
          ${raw && !choices.length && !loading ? '<p class="rec-warn">Keine Golf-Daten in OpenStreetMap für diesen Ort gefunden. Die Schlagmessung unten funktioniert trotzdem.</p>' : ''}
        </section>`;
    } else {
      const list = holeList(course);
      const idx = Math.min(s.round.holeIdx, list.length - 1);
      const hole = list[idx];
      const green = greenOf(course, hole);
      let dist = null;
      let hazards = [];
      let rec = null;
      if (green && player) {
        dist = greenDistances(player, green.poly);
        hazards = hazardsAhead(player, centroid(green.poly), [...course.bunkers, ...course.water], hole.line);
        rec = recommend(s.clubs, { ...s.caddie, distance: dist.center });
      }
      const mapHazards = green ? hazardsAhead(hole.line?.[0] ?? player ?? centroid(green.poly), centroid(green.poly), [...course.bunkers, ...course.water], hole.line) : [];
      body = `
        <section class="card gps-card" aria-live="polite">
          <div class="hole-nav">
            <button class="icon-btn" data-hole="-1" aria-label="Vorheriges Loch">${icon('back')}</button>
            <div class="hole-title">
              <strong>${holeLabel(hole)}${hole.par ? ` · Par ${hole.par}` : ''}</strong>
              <small>${esc(course.name)}${hole.length ? ` · ${fmt(hole.length)}` : ''}${hole.hcp ? ` · Hcp ${hole.hcp}` : ''}</small>
            </div>
            <button class="icon-btn" data-hole="1" aria-label="Nächstes Loch">${icon('chevron')}</button>
          </div>
          <button class="chip auto-chip${s.round.auto ? ' is-active' : ''}" data-action="auto" aria-pressed="${s.round.auto}">${icon('locate', 14)} Loch automatisch wählen</button>
          ${dist
            ? `<div class="green-dist">
                <div><span>Vorne</span><b>${d(dist.front)}</b></div>
                <div class="center"><span>Mitte</span><b>${d(dist.center)}</b><small>${u}</small></div>
                <div><span>Hinten</span><b>${d(dist.back)}</b></div>
              </div>`
            : `<p class="loading">${gpsError ? esc(gpsError) : 'Warte auf GPS-Signal …'}</p>`}
          ${accuracy != null ? `<p class="gps-acc ${accuracy > 20 ? 'is-poor' : ''}">GPS-Genauigkeit ±${fmt(accuracy)}${accuracy > 20 ? ' – Distanzen ungenau, kurz warten oder freie Sicht zum Himmel' : ''}</p>` : ''}
          ${rec ? `<div class="gps-rec"><span>${icon('caddie', 16)} <b>${esc(rec.best.club.name)}</b> · ${esc(rec.best.swing)} · spielt sich wie ${fmt(rec.pl.playsLike)}</span><a class="link" href="#/caddie" data-action="to-caddie">Wind & Höhe anpassen ${icon('chevron', 14)}</a></div>` : ''}
        </section>
        <div class="grid-2">
          <section class="card map-card">
            <div class="card-head"><h2>Lochskizze</h2><span class="muted small">Antippen = Layup messen</span></div>
            ${holeMap(course, hole, player, mapHazards)}
            ${tapPoint ? '<button class="btn btn-link btn-sm" data-action="clear-tap">Messpunkt entfernen</button>' : ''}
          </section>
          <div class="stack">
            <section class="card">
              <h2>Hindernisse</h2>
              ${!player ? '<p class="muted">Erscheinen, sobald GPS verfügbar ist.</p>' : hazards.length
                ? `<ul class="hazard-list">${hazards.slice(0, 6).map((h) => `<li><span class="hz-dot hz-${h.type}"></span><span>${h.type === 'water' ? 'Wasser' : 'Bunker'} ${h.side}</span><b>${d(h.reach)}</b><span class="muted">/</span><b>${d(h.carry)}</b></li>`).join('')}</ul><p class="muted small">Erste Zahl: bis zum Hindernis · zweite: um es zu überspielen (${u}).</p>`
                : '<p class="muted">Keine Bunker oder Wasser zwischen dir und dem Grün erfasst.</p>'}
            </section>
            ${shotCard(s)}
          </div>
        </div>
        <section class="card">
          <h2>Optionen</h2>
          <div class="btn-row">
            ${'wakeLock' in navigator ? `<button class="btn btn-ghost btn-sm" data-action="wake">${wakeLock ? 'Bildschirm-Sperre wieder erlauben' : 'Bildschirm anlassen'}</button>` : ''}
            <button class="btn btn-ghost btn-sm" data-action="reload">Anderen Platz laden</button>
            <button class="btn btn-link danger btn-sm" data-action="remove">Platzdaten entfernen</button>
          </div>
          <p class="muted small">Platzdaten © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a> (ODbL). Geladen am ${new Date(course.fetchedAt).toLocaleDateString('de-DE')}. Fehlt etwas? Auf openstreetmap.org kann jeder Grüns und Bunker ergänzen.</p>
        </section>`;
    }

    root.innerHTML = `
      <header class="page-head">
        <p class="eyebrow">Caddie</p>
        <h1>Platz-GPS</h1>
        ${caddieTabs('gps')}
      </header>
      ${body}
      ${!course ? shotCard(store.get()) : ''}`;
  }

  function shotCard(s) {
    const start = s.round.shotStart;
    const live = start && player ? haversine(start, player) : null;
    const clubs = s.clubs.filter((c) => c.type !== 'putter');
    const byClub = {};
    for (const shot of s.gpsShots.slice(0, 200)) (byClub[shot.clubId] ??= []).push(shot.distance);
    const stats = Object.entries(byClub).map(([id, arr]) => ({ club: s.clubs.find((c) => c.id === id), n: arr.length, avg: arr.slice(0, 10).reduce((a, b) => a + b, 0) / Math.min(arr.length, 10) })).filter((x) => x.club);
    return `
      <section class="card">
        <h2>${icon('target', 20)} Schlag messen</h2>
        ${start
          ? `<div class="shot-live"><span>Seit Startpunkt</span><b>${live != null ? fmt(live) : '…'}</b></div>
             <div class="form-grid">
               <label class="span-2">Schläger<select id="shot-club">${clubs.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
             </div>
             <div class="btn-row"><button class="btn btn-primary btn-sm" data-action="shot-save" ${live == null ? 'disabled' : ''}>${icon('check', 14)} Schlag speichern</button><button class="btn btn-ghost btn-sm" data-action="shot-cancel">Abbrechen</button></div>`
          : `<p class="muted">Am Ball „Start“ tippen, zum Ball gehen – die Schlaglänge (Gesamt inkl. Ausrollen) wird live angezeigt.</p>
             <button class="btn btn-ghost btn-sm" data-action="shot-start" ${player ? '' : 'disabled'}>${icon('locate', 14)} Startpunkt hier setzen</button>`}
        ${stats.length ? `<ul class="history-list gps-stats">${stats.map((x) => `<li><span>${esc(x.club.short)}</span><span>${x.n} Schläge</span><b>Ø ${fmt(x.avg)}</b></li>`).join('')}</ul>` : ''}
      </section>`;
  }

  function startWatch() {
    if (!navigator.geolocation) { gpsError = 'GPS wird von diesem Gerät nicht unterstützt.'; draw(); return; }
    watchId = navigator.geolocation.watchPosition((pos) => {
      player = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      accuracy = pos.coords.accuracy;
      gpsError = null;
      const s = store.get();
      if (s.course && s.round.auto) {
        const idx = nearestHoleIdx(s.course, player);
        if (idx !== s.round.holeIdx) store.update((st) => { st.round.holeIdx = idx; });
      }
      draw();
    }, (err) => {
      gpsError = err.code === 1 ? 'Standortzugriff verweigert – in den Browser-Einstellungen erlauben.' : 'Kein GPS-Signal.';
      draw();
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  }

  async function loadCourse() {
    loading = 'Standort wird bestimmt …';
    draw();
    try {
      if (!player) {
        const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000 }));
        player = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        accuracy = pos.coords.accuracy;
      }
      loading = 'Platzdaten werden geladen (kann bis zu 30 s dauern) …';
      draw();
      raw = await fetchOSM(player, (msg) => { loading = msg; draw(); });
      loading = null;
      const choices = courseChoices(raw, player);
      if (choices.length === 1) pickCourse(choices[0].id);
      else draw();
    } catch (err) {
      loading = null;
      toast(err.code === 1 ? 'Standortzugriff verweigert.' : err.code ? 'Standort nicht ermittelbar.' : err.message, 'error');
      draw();
    }
  }

  function pickCourse(id) {
    const course = buildCourse(raw, id, player);
    store.update((s) => {
      s.course = course;
      s.round = { holeIdx: player ? nearestHoleIdx(course, player) : 0, auto: true, shotStart: null };
    });
    raw = null;
    tapPoint = null;
    toast(`${course.name} geladen – ${course.holes.length || course.greens.length} Ziele`, 'ok');
    draw();
  }

  root.onclick = async (e) => {
    const h = e.target.closest('[data-hole]');
    if (h) {
      const list = holeList(store.get().course);
      store.update((s) => { s.round.holeIdx = (s.round.holeIdx + Number(h.dataset.hole) + list.length) % list.length; s.round.auto = false; });
      tapPoint = null;
      draw();
      return;
    }
    const c = e.target.closest('[data-course]');
    if (c) { pickCourse(c.dataset.course); return; }
    const map = e.target.closest('svg.hole-map');
    if (map) {
      const b = map.getBoundingClientRect();
      const ds = map.dataset;
      const vx = ((e.clientX - b.left) / b.width) * 220;
      const vy = ((e.clientY - b.top) / b.height) * Number(ds.h);
      const rx = (vx - Number(ds.ox)) / Number(ds.scale) + Number(ds.minx);
      const ry = (Number(ds.h) - Number(ds.oy) - vy) / Number(ds.scale) + Number(ds.miny);
      const ang = Number(ds.ang);
      const x = rx * Math.cos(ang) + ry * Math.sin(ang);
      const y = -rx * Math.sin(ang) + ry * Math.cos(ang);
      tapPoint = projector({ lat: Number(ds.olat), lon: Number(ds.olon) }).toLL({ x, y });
      draw();
      return;
    }
    const a = e.target.closest('[data-action]')?.dataset.action;
    switch (a) {
      case 'load': loadCourse(); break;
      case 'auto':
        store.update((s) => { s.round.auto = !s.round.auto; if (s.round.auto && player) s.round.holeIdx = nearestHoleIdx(s.course, player); });
        draw();
        break;
      case 'clear-tap': tapPoint = null; draw(); break;
      case 'to-caddie': {
        const s = store.get();
        const green = greenOf(s.course, holeList(s.course)[s.round.holeIdx]);
        if (green && player) store.update((st) => { st.caddie.distance = Math.round(haversine(player, centroid(green.poly))); });
        break;
      }
      case 'reload':
        store.update((s) => { s.course = null; });
        raw = null;
        loadCourse();
        break;
      case 'remove':
        if (confirm('Platzdaten von diesem Gerät entfernen?')) { store.update((s) => { s.course = null; }); raw = null; draw(); }
        break;
      case 'wake':
        try {
          if (wakeLock) { await wakeLock.release(); wakeLock = null; } else { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
        } catch { toast('Bildschirm-Sperre lässt sich hier nicht abschalten.', 'error'); }
        draw();
        break;
      case 'shot-start':
        store.update((s) => { s.round.shotStart = { ...player, at: Date.now() }; });
        draw();
        break;
      case 'shot-cancel':
        store.update((s) => { s.round.shotStart = null; });
        draw();
        break;
      case 'shot-save': {
        const clubId = root.querySelector('#shot-club').value;
        const distance = Math.round(haversine(store.get().round.shotStart, player));
        store.update((s) => { s.gpsShots.unshift({ date: Date.now(), clubId, distance }); s.round.shotStart = null; });
        toast(`Schlag gespeichert: ${fmt(distance)}`, 'ok');
        draw();
        break;
      }
      default:
    }
  };

  draw();
  startWatch();
  return () => {
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    wakeLock?.release().catch(() => {});
  };
}
