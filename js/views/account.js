// Konto – Anmelden, Registrieren, Passwort vergessen / neu setzen, Profil, Cloud-Sync, Konto löschen.
import * as auth from '../auth.js';
import * as sync from '../sync.js';
import { esc, icon, toast, openModal } from '../ui.js';
import { DEMO_ACCOUNTS } from '../demo-accounts.js';

const demoBanner = () => (auth.isDemo()
  ? `<p class="demo-banner">${icon('alert', 16)}<span><b>Demo-Modus ohne Backend:</b> Konten und Daten liegen nur in diesem Browser. Nicht für echte Daten verwenden.</span></p>`
  : '');

const dateTime = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const field = (name, label, { type = 'text', autocomplete = 'off', value = '', error = '', hint = '' } = {}) => `
  <label class="field${error ? ' has-error' : ''}">
    <span>${label}</span>
    <input name="${name}" type="${type}" autocomplete="${autocomplete}" value="${esc(value)}" ${error ? `aria-invalid="true" aria-describedby="err-${name}"` : ''}>
    ${error ? `<small class="field-error" id="err-${name}">${esc(error)}</small>` : hint ? `<small class="muted">${esc(hint)}</small>` : ''}
  </label>`;

const showPw = `<label class="check small"><input type="checkbox" data-toggle-pw> Passwort anzeigen</label>`;

function privacyText() {
  return `
    <details class="privacy">
      <summary>Datenschutzhinweise</summary>
      <p>Für dein Konto speichern wir <b>Vorname, Nachname, E-Mail-Adresse</b> und dein Passwort (nur verschlüsselt als Hash – niemand kann es lesen). Angemeldet werden zusätzlich deine <b>App-Daten</b> (Bag, Trainingseinheiten, Caddie-Einstellungen, geladener Platz) gespeichert, damit du sie auf allen Geräten hast. Shot-Tracer-Videos bleiben immer auf deinem Gerät.</p>
      <p>Die Daten liegen beim Dienst Supabase (Serverstandort EU). Sie werden nicht weitergegeben und nicht für Werbung genutzt. E-Mails bekommst du nur zur Bestätigung der Adresse und zum Zurücksetzen des Passworts.</p>
      <p>Du kannst dein Konto samt allen Cloud-Daten jederzeit selbst unter „Konto löschen“ entfernen. Die App funktioniert auch ganz ohne Konto – dann bleibt alles nur auf diesem Gerät.</p>
    </details>`;
}

export function render(root, params = []) {
  const sub = params[0] ?? '';
  let offStatus = null;
  let offAuth = null;

  const shell = (title, body, back = null) => {
    root.innerHTML = `
      <header class="page-head">
        <p class="eyebrow">Konto</p>
        <h1>${title}</h1>
      </header>
      <div class="account-wrap">
        ${demoBanner()}
        ${back ? `<a class="link back-link" href="${back}">${icon('back', 14)} Zurück</a>` : ''}
        ${body}
      </div>`;
  };

  if (!auth.isConfigured()) {
    shell('Konto', `
      <section class="card">
        <h2>${icon('alert', 20)} Noch nicht eingerichtet</h2>
        <p>Für Konten braucht TrueCarry einen Server, der Zugangsdaten sicher speichert und E-Mails verschickt. Dafür wird ein kostenloses <b>Supabase</b>-Projekt verbunden.</p>
        <ol class="steps small">
          <li>Auf supabase.com ein Projekt anlegen (Region: <b>Frankfurt</b>).</li>
          <li>Im SQL-Editor <code>supabase/setup.sql</code> aus dem Repository ausführen.</li>
          <li>Unter <i>Authentication → URL Configuration</i> die App-Adresse als Site-URL eintragen.</li>
          <li>Project-URL und „anon public“-Schlüssel in <code>js/config.js</code> eintragen.</li>
        </ol>
        <p class="muted small">Details stehen in der README. Bis dahin funktioniert die App wie gewohnt – deine Daten bleiben auf diesem Gerät.</p>
      </section>`);
    return;
  }

  const loading = (msg = 'Verbinde mit deinem Konto …') => shell('Konto', `<section class="card"><p class="loading">${esc(msg)}</p></section>`);

  function bindPwToggles() {
    root.querySelectorAll('[data-toggle-pw]').forEach((cb) => cb.addEventListener('change', () => {
      cb.closest('form').querySelectorAll('input[name^="password"]').forEach((i) => { i.type = cb.checked ? 'text' : 'password'; });
    }));
  }

  /** Formular absenden mit Ladezustand und Fehlermeldung. */
  function handle(form, action) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type="submit"]');
      const label = btn.innerHTML;
      btn.disabled = true;
      btn.textContent = 'Einen Moment …';
      form.querySelector('.form-error')?.remove();
      try {
        await action(Object.fromEntries(new FormData(form)));
      } catch (err) {
        btn.disabled = false;
        btn.innerHTML = label;
        form.insertAdjacentHTML('afterbegin', `<p class="form-error" role="alert">${icon('alert', 16)} ${esc(err.message)}</p>`);
      }
    });
  }

  /* ---------- Anmelden ---------- */
  function viewLogin(values = {}, errors = {}) {
    shell('Anmelden', `
      <section class="card">
        <form id="login" novalidate>
          ${field('email', 'E-Mail', { type: 'email', autocomplete: 'email', value: values.email, error: errors.email })}
          ${field('password', 'Passwort', { type: 'password', autocomplete: 'current-password', error: errors.password })}
          <div class="form-row">${showPw}<a class="link small" href="#/account/forgot">Passwort vergessen?</a></div>
          <button class="btn btn-gold btn-block" type="submit">${icon('check', 16)} Anmelden</button>
        </form>
        <p class="center small">Noch kein Konto? <a class="link" href="#/account/register">Jetzt registrieren</a></p>
      </section>
      ${auth.isDemo() ? `<section class="card demo-logins">
        <h2>${icon('user', 18)} Test-Zugänge</h2>
        <p class="muted small">Füllt das Formular mit einem der Test-Konten aus <code>js/demo-accounts.js</code>.</p>
        <div class="btn-row">${DEMO_ACCOUNTS.map((a, i) => `<button class="btn btn-ghost btn-sm" type="button" data-demo-login="${i}">Als ${auth.ROLE_LABELS[a.role]} anmelden</button>`).join('')}</div>
      </section>` : ''}
      <p class="muted small center">Ohne Konto bleibt alles nur auf diesem Gerät. Mit Konto hast du Bag und Training auf Handy, Tablet und Computer.</p>`);
    bindPwToggles();
    root.querySelectorAll('[data-demo-login]').forEach((b) => b.addEventListener('click', () => {
      const a = DEMO_ACCOUNTS[Number(b.dataset.demoLogin)];
      const f = root.querySelector('#login');
      f.querySelector('[name="email"]').value = a.email;
      f.querySelector('[name="password"]').value = a.password;
      f.requestSubmit();
    }));
    handle(root.querySelector('#login'), async (v) => {
      const errs = { ...auth.validateEmail(v.email), ...(v.password ? {} : { password: 'Bitte gib dein Passwort ein.' }) };
      if (Object.keys(errs).length) { viewLogin(v, errs); return; }
      await auth.signIn(v);
      toast('Willkommen zurück!', 'ok');
      go('#/account');
    });
  }

  /* ---------- Registrieren ---------- */
  function viewRegister(values = {}, errors = {}) {
    shell('Registrieren', `
      <section class="card">
        <form id="register" novalidate>
          <div class="form-grid">
            ${field('firstName', 'Vorname', { autocomplete: 'given-name', value: values.firstName, error: errors.firstName })}
            ${field('lastName', 'Nachname', { autocomplete: 'family-name', value: values.lastName, error: errors.lastName })}
          </div>
          ${field('email', 'E-Mail', { type: 'email', autocomplete: 'email', value: values.email, error: errors.email })}
          ${field('password', 'Passwort', { type: 'password', autocomplete: 'new-password', error: errors.password, hint: 'Mindestens 8 Zeichen mit Buchstaben und einer Zahl.' })}
          ${field('password2', 'Passwort wiederholen', { type: 'password', autocomplete: 'new-password', error: errors.password2 })}
          ${showPw}
          <label class="check${errors.consent ? ' has-error' : ''}"><input type="checkbox" name="consent" ${values.consent ? 'checked' : ''}> Ich habe die Datenschutzhinweise gelesen und bin einverstanden.</label>
          ${errors.consent ? `<small class="field-error">${esc(errors.consent)}</small>` : ''}
          ${privacyText()}
          <button class="btn btn-gold btn-block" type="submit">${icon('check', 16)} Konto erstellen</button>
        </form>
        <p class="center small">Schon registriert? <a class="link" href="#/account">Anmelden</a></p>
      </section>`, '#/account');
    bindPwToggles();
    handle(root.querySelector('#register'), async (v) => {
      v.consent = Boolean(v.consent);
      const errs = auth.validateRegistration(v);
      if (Object.keys(errs).length) { viewRegister(v, errs); return; }
      const data = await auth.signUp(v);
      if (data?.session) { toast('Konto erstellt – willkommen!', 'ok'); go('#/account'); return; }
      shell('Fast geschafft', `
        <section class="card center">
          <div class="big-icon">${icon('check', 40)}</div>
          <h2 class="center-h">Bitte bestätige deine E-Mail</h2>
          <p>Wir haben eine E-Mail an <b>${esc(v.email)}</b> geschickt. Tippe auf den Link darin – danach bist du angemeldet.</p>
          <p class="muted small">Nichts angekommen? Schau im Spam-Ordner nach. Der Link ist 24 Stunden gültig.</p>
        </section>`);
    });
  }

  /* ---------- Passwort vergessen ---------- */
  function viewForgot(values = {}, errors = {}) {
    shell('Passwort vergessen', `
      <section class="card">
        <p>Gib die E-Mail-Adresse deines Kontos ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst.</p>
        <form id="forgot" novalidate>
          ${field('email', 'E-Mail', { type: 'email', autocomplete: 'email', value: values.email, error: errors.email })}
          <button class="btn btn-gold btn-block" type="submit">Link zum Zurücksetzen senden</button>
        </form>
      </section>`, '#/account');
    handle(root.querySelector('#forgot'), async (v) => {
      const errs = auth.validateEmail(v.email);
      if (Object.keys(errs).length) { viewForgot(v, errs); return; }
      await auth.requestPasswordReset(v.email);
      shell('E-Mail ist unterwegs', `
        <section class="card center">
          <div class="big-icon">${icon('check', 40)}</div>
          <p>Falls es ein Konto mit <b>${esc(v.email)}</b> gibt, haben wir dir gerade einen Link geschickt. Öffne ihn auf diesem oder einem anderen Gerät, um ein neues Passwort festzulegen.</p>
          <p class="muted small">Der Link ist eine Stunde gültig. Nichts angekommen? Spam-Ordner prüfen oder in ein paar Minuten erneut anfordern.</p>
          <a class="btn btn-ghost" href="#/account">Zur Anmeldung</a>
        </section>
        ${auth.isDemo() ? `<section class="card demo-logins">
          <p class="small"><b>Demo-Modus:</b> Es wird keine echte E-Mail verschickt. Dieser Knopf macht dasselbe wie der Link in der E-Mail.</p>
          <button class="btn btn-gold btn-sm" data-demo-recovery>Link aus der E-Mail öffnen</button>
        </section>` : ''}`);
      root.querySelector('[data-demo-recovery]')?.addEventListener('click', async () => {
        try { await auth.openDemoRecovery(v.email); go('#/account/reset'); } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  /* ---------- Neues Passwort (nach Klick auf den Link) ---------- */
  function viewReset(errors = {}) {
    shell('Neues Passwort', `
      <section class="card">
        <p>Lege ein neues Passwort für <b>${esc(auth.getUser()?.email ?? '')}</b> fest.</p>
        <form id="reset" novalidate>
          ${field('password', 'Neues Passwort', { type: 'password', autocomplete: 'new-password', error: errors.password, hint: 'Mindestens 8 Zeichen mit Buchstaben und einer Zahl.' })}
          ${field('password2', 'Neues Passwort wiederholen', { type: 'password', autocomplete: 'new-password', error: errors.password2 })}
          ${showPw}
          <button class="btn btn-gold btn-block" type="submit">${icon('check', 16)} Passwort speichern</button>
        </form>
      </section>`);
    bindPwToggles();
    handle(root.querySelector('#reset'), async (v) => {
      const errs = auth.validatePassword(v.password, v.password2);
      if (Object.keys(errs).length) { viewReset(errs); return; }
      await auth.updatePassword(v.password);
      toast('Neues Passwort gespeichert', 'ok');
      go('#/account');
    });
  }

  /* ---------- Profil ---------- */
  function statusLine(st) {
    if (st.state === 'syncing') return `<span class="sync-dot is-busy"></span> Synchronisiere …`;
    if (st.state === 'error') return `<span class="sync-dot is-error"></span> Sync fehlgeschlagen – wird beim nächsten Speichern erneut versucht.`;
    if (st.state === 'offline') return `<span class="sync-dot is-off"></span> Offline – wird nachgeholt, sobald du wieder online bist.`;
    return st.lastSync ? `<span class="sync-dot is-ok"></span> Synchronisiert am ${dateTime.format(st.lastSync)}` : `<span class="sync-dot"></span> Noch nicht synchronisiert`;
  }

  function viewProfile() {
    const user = auth.getUser();
    const md = user.user_metadata ?? {};
    const role = auth.getRole(user);
    shell(`Hallo, ${esc(md.first_name || 'Golfer')}!`, `
      <p class="role-line"><span class="badge ${role === 'admin' ? 'badge-gold' : ''}">${auth.ROLE_LABELS[role]}</span> <span class="muted small">${esc(user.email)}</span></p>
      ${role === 'admin' ? `<a class="card admin-teaser" href="#/admin">${icon('gear', 22)}<span><strong>Verwaltung</strong><small>Konten, Rollen und Zugänge verwalten</small></span>${icon('chevron', 18)}</a>` : ''}
      <section class="card">
        <div class="card-head"><h2>${icon('check', 20)} Deine Daten in der Cloud</h2></div>
        <p class="sync-line" id="sync-line">${statusLine(sync.getStatus())}</p>
        <p class="muted small">Bag, Training, Caddie-Einstellungen und Platzdaten werden automatisch gesichert und sind auf jedem Gerät verfügbar, auf dem du dich anmeldest. Shot-Tracer-Videos bleiben auf dem Gerät.</p>
        <button class="btn btn-ghost btn-sm" data-action="sync">Jetzt synchronisieren</button>
      </section>
      <section class="card">
        <h2>Profil</h2>
        <form id="profile" novalidate>
          <div class="form-grid">
            ${field('firstName', 'Vorname', { autocomplete: 'given-name', value: md.first_name ?? '' })}
            ${field('lastName', 'Nachname', { autocomplete: 'family-name', value: md.last_name ?? '' })}
          </div>
          <label class="field"><span>E-Mail</span><input type="email" value="${esc(user.email)}" disabled></label>
          <button class="btn btn-primary btn-sm" type="submit">Profil speichern</button>
        </form>
      </section>
      <section class="card">
        <h2>Sicherheit</h2>
        <form id="pw" novalidate>
          ${field('password', 'Neues Passwort', { type: 'password', autocomplete: 'new-password', hint: 'Mindestens 8 Zeichen mit Buchstaben und einer Zahl.' })}
          ${field('password2', 'Neues Passwort wiederholen', { type: 'password', autocomplete: 'new-password' })}
          ${showPw}
          <button class="btn btn-ghost btn-sm" type="submit">Passwort ändern</button>
        </form>
      </section>
      <section class="card">
        <div class="btn-row">
          <button class="btn btn-ghost" data-action="logout">Abmelden</button>
          <button class="btn btn-link danger" data-action="delete">Konto löschen</button>
        </div>
        ${privacyText()}
      </section>`);
    bindPwToggles();
    handle(root.querySelector('#profile'), async (v) => {
      if (!v.firstName.trim() || !v.lastName.trim()) throw new Error('Vor- und Nachname dürfen nicht leer sein.');
      await auth.updateProfile(v);
      toast('Profil gespeichert', 'ok');
      viewProfile();
    });
    handle(root.querySelector('#pw'), async (v) => {
      const errs = auth.validatePassword(v.password, v.password2);
      if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
      await auth.updatePassword(v.password);
      toast('Passwort geändert', 'ok');
      viewProfile();
    });
    root.onclick = async (e) => {
      const a = e.target.closest('[data-action]')?.dataset.action;
      if (a === 'sync') {
        try { await sync.push(); toast('Synchronisiert', 'ok'); } catch { toast('Synchronisieren fehlgeschlagen', 'error'); }
      }
      if (a === 'logout') {
        await auth.signOut().catch(() => {});
        sync.stop();
        toast('Abgemeldet – deine Daten bleiben auf diesem Gerät.');
        go('#/account');
      }
      if (a === 'delete') confirmDelete(user.email);
    };
  }

  function confirmDelete(email) {
    openModal({
      title: 'Konto löschen',
      body: `
        <p>Dein Konto und <b>alle Daten in der Cloud</b> werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.</p>
        <p class="muted small">Die Daten auf diesem Gerät bleiben erhalten – lade vorher in den Einstellungen ein Backup herunter, wenn du sie behalten willst.</p>
        <form id="del" novalidate>
          ${field('confirm', `Zur Bestätigung deine E-Mail eingeben`, { type: 'email', autocomplete: 'off' })}
          <div class="btn-row"><button class="btn btn-primary danger-bg" type="submit">Endgültig löschen</button><button class="btn btn-ghost" type="button" data-close>Abbrechen</button></div>
        </form>`,
      onMount(modal, close) {
        modal.querySelector('#del').addEventListener('submit', async (e) => {
          e.preventDefault();
          const v = modal.querySelector('[name="confirm"]').value.trim().toLowerCase();
          if (v !== email.toLowerCase()) { toast('Die E-Mail stimmt nicht überein.', 'error'); return; }
          try {
            await auth.deleteAccount();
            sync.stop();
            close();
            toast('Konto gelöscht', 'ok');
            go('#/account');
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      },
    });
  }

  // Gleiche Adresse löst kein hashchange aus → dann direkt neu zeichnen.
  function go(hash) { if (location.hash === hash) show(); else location.hash = hash; }

  /* ---------- Routing ---------- */
  function show() {
    const user = auth.getUser();
    if (sub === 'reset') { if (user) viewReset(); else viewForgot(); return; }
    if (user) { viewProfile(); return; }
    if (sub === 'register') viewRegister();
    else if (sub === 'forgot') viewForgot();
    else viewLogin();
  }

  loading();
  auth.init().then(() => {
    show();
    offAuth = auth.onAuthChange((event) => { if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') show(); });
    offStatus = sync.onStatus((st) => { const el = root.querySelector('#sync-line'); if (el) el.innerHTML = statusLine(st); });
  }).catch((err) => {
    shell('Konto', `<section class="card"><p class="rec-warn">${icon('alert', 16)} ${esc(auth.friendlyError(err))}</p><p class="muted small">Die App funktioniert auch offline – deine Daten bleiben auf diesem Gerät.</p></section>`);
  });

  return () => { offStatus?.(); offAuth?.(); };
}
