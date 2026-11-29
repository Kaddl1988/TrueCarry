// Verwaltung (nur Admins): Konten ansehen, anlegen, Rolle ändern, sperren, Passwort zurücksetzen, löschen.
import * as auth from '../auth.js';
import { esc, icon, toast, openModal } from '../ui.js';

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
const dateTime = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const DAY = 864e5;

export function render(root) {
  const head = `
    <header class="page-head">
      <p class="eyebrow">Admin</p>
      <h1>Verwaltung</h1>
    </header>`;
  root.innerHTML = `${head}<p class="loading">Lade Konten …</p>`;

  async function draw() {
    await auth.init().catch(() => {});
    const me = auth.getUser();
    if (!me || !auth.isAdmin(me)) {
      root.innerHTML = `${head}<section class="card"><h2>${icon('alert', 20)} Kein Zugriff</h2><p>Dieser Bereich ist nur für Admins.</p><a class="btn btn-ghost" href="#/account">${me ? 'Zum Konto' : 'Anmelden'}</a></section>`;
      return;
    }
    const api = await auth.adminApi();
    if (!api) {
      root.innerHTML = `${head}<section class="card"><h2>Verwaltung im Supabase-Dashboard</h2><p>Mit echtem Backend verwaltest du Konten unter <i>Authentication → Users</i>. Admin-Rechte vergibst du dort per SQL (siehe README).</p></section>`;
      return;
    }
    let users;
    try { users = await api.listUsers(); } catch (err) { toast(auth.friendlyError(err), 'error'); return; }
    const admins = users.filter((u) => u.role === 'admin').length;
    const active7 = users.filter((u) => u.lastLogin && Date.now() - u.lastLogin < 7 * DAY).length;

    root.innerHTML = `
      ${head}
      ${auth.isDemo() ? `<p class="demo-banner">${icon('alert', 16)}<span><b>Demo-Modus:</b> Diese Konten existieren nur in diesem Browser.</span></p>` : ''}
      <dl class="admin-stats">
        <div><dt>Konten</dt><dd>${users.length}</dd></div>
        <div><dt>Mitglieder</dt><dd>${users.length - admins}</dd></div>
        <div><dt>Admins</dt><dd>${admins}</dd></div>
        <div><dt>Aktiv (7 Tage)</dt><dd>${active7}</dd></div>
      </dl>
      <section class="card">
        <div class="card-head"><h2>Konten</h2><button class="btn btn-primary btn-sm" data-action="new">${icon('plus', 14)} Konto anlegen</button></div>
        <ul class="user-list">
          ${users.map((u) => {
            const name = auth.fullName(u) || '—';
            const self = u.id === me.id;
            return `<li class="${u.disabled ? 'is-disabled' : ''}">
              <div class="ul-main">
                <span class="avatar ${u.role === 'admin' ? 'is-admin' : ''}" aria-hidden="true">${esc((u.user_metadata.first_name || u.email)[0].toUpperCase())}</span>
                <div class="ul-info">
                  <strong>${esc(name)}${self ? ' <small class="muted">(du)</small>' : ''}</strong>
                  <small>${esc(u.email)}</small>
                  <small class="muted">Seit ${dateFmt.format(u.createdAt)} · ${u.lastLogin ? `zuletzt ${dateTime.format(u.lastLogin)}` : 'noch nie angemeldet'} · ${u.sessions} Einheiten</small>
                </div>
                <div class="ul-tags">
                  <span class="badge ${u.role === 'admin' ? 'badge-gold' : ''}">${auth.ROLE_LABELS[u.role]}</span>
                  ${u.disabled ? '<span class="badge badge-danger">Gesperrt</span>' : ''}
                </div>
              </div>
              <div class="ul-actions">
                <label class="sr-only" for="role-${esc(u.id)}">Rolle von ${esc(name)}</label>
                <select id="role-${esc(u.id)}" data-role="${esc(u.id)}" class="role-select">
                  ${Object.entries(auth.ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${k === u.role ? 'selected' : ''}>${v}</option>`).join('')}
                </select>
                <button class="btn btn-ghost btn-sm" data-pw="${esc(u.id)}">Passwort setzen</button>
                ${self ? '' : `<button class="btn btn-ghost btn-sm" data-disable="${esc(u.id)}" data-state="${u.disabled ? '0' : '1'}">${u.disabled ? 'Entsperren' : 'Sperren'}</button>
                <button class="btn btn-link btn-sm danger" data-delete="${esc(u.id)}">Löschen</button>`}
              </div>
            </li>`;
          }).join('')}
        </ul>
      </section>`;

    const byId = (id) => users.find((u) => u.id === id);
    const act = async (fn, okMsg) => {
      try { await fn(); if (okMsg) toast(okMsg, 'ok'); } catch (err) { toast(auth.friendlyError(err), 'error'); }
      draw();
    };

    root.onchange = (e) => {
      const sel = e.target.closest('[data-role]');
      if (sel) act(() => api.setRole(sel.dataset.role, sel.value), `Rolle geändert: ${auth.ROLE_LABELS[sel.value]}`);
    };
    root.onclick = (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.action === 'new') { newUserDialog(api, draw); return; }
      if (t.dataset.disable) {
        const u = byId(t.dataset.disable);
        const lock = t.dataset.state === '1';
        if (lock && !confirm(`${u.email} sperren? Das Konto kann sich dann nicht mehr anmelden.`)) return;
        act(() => api.setDisabled(u.id, lock), lock ? 'Konto gesperrt' : 'Konto entsperrt');
      }
      if (t.dataset.delete) {
        const u = byId(t.dataset.delete);
        if (confirm(`Konto ${u.email} und alle zugehörigen Daten endgültig löschen?`)) act(() => api.deleteUser(u.id), 'Konto gelöscht');
      }
      if (t.dataset.pw) passwordDialog(api, byId(t.dataset.pw), draw);
    };
  }

  draw();
  const off = auth.onAuthChange((event) => { if (event === 'SIGNED_OUT') draw(); });
  return () => off();
}

function newUserDialog(api, done) {
  openModal({
    title: 'Konto anlegen',
    body: `
      <form id="new-user" class="form-grid" novalidate>
        <label>Vorname<input name="firstName" autocomplete="off" required></label>
        <label>Nachname<input name="lastName" autocomplete="off" required></label>
        <label class="span-2">E-Mail<input name="email" type="email" autocomplete="off" required></label>
        <label>Start-Passwort<input name="password" type="text" autocomplete="new-password" required></label>
        <label>Rolle<select name="role">${Object.entries(auth.ROLE_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <p class="muted small span-2">Das Start-Passwort teilst du dem Mitglied mit; es kann es danach im Profil ändern.</p>
        <div class="btn-row span-2"><button class="btn btn-primary" type="submit">${icon('check', 16)} Anlegen</button></div>
      </form>`,
    onMount(modal, close) {
      modal.querySelector('#new-user').addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.target));
        const errs = auth.validateRegistration({ ...v, password2: v.password, consent: true });
        if (Object.keys(errs).length) { toast(Object.values(errs)[0], 'error'); return; }
        try {
          await api.createUser(v);
          close();
          toast(`Konto für ${v.email} angelegt`, 'ok');
          done();
        } catch (err) { toast(auth.friendlyError(err), 'error'); }
      });
    },
  });
}

function passwordDialog(api, user, done) {
  openModal({
    title: 'Passwort setzen',
    body: `
      <p>Neues Passwort für <b>${esc(user.email)}</b>. Teile es der Person mit – sie kann es danach im Profil ändern.</p>
      <form id="set-pw" novalidate>
        <label class="field"><span>Neues Passwort</span><input name="password" type="text" autocomplete="new-password"></label>
        <button class="btn btn-primary" type="submit">Speichern</button>
      </form>`,
    onMount(modal, close) {
      modal.querySelector('#set-pw').addEventListener('submit', async (e) => {
        e.preventDefault();
        const pw = e.target.password.value;
        const errs = auth.validatePassword(pw);
        if (errs.password) { toast(errs.password, 'error'); return; }
        try { await api.resetPassword(user.id, pw); close(); toast('Passwort gesetzt', 'ok'); done(); } catch (err) { toast(auth.friendlyError(err), 'error'); }
      });
    },
  });
}
